import JSZip from 'jszip';
import {
  getPaperDimensionsMm,
  ReportCardTemplateConfig,
  resolveMailMergeText,
  SVA_EXAM_INFO,
  WordCustomElementBlock,
  buildMailMergeTokenMap,
  type WordPageOrientation,
  type WordPaperSize,
} from './report-card-template';
import type { ComputedStudentResult, ExamConfig } from './report-card-types';
import { sanitizeRichHtml } from './studio-pro-engine';
import type { SchoolDocumentPageSetup } from './school-documents';

const MAX_DOCX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_DOCX_ENTRIES = 500;
const MAX_DOCX_XML_CHARS = 12 * 1024 * 1024;

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return String(value || '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripTagsToPlain(raw: string): string {
  return unescapeXml(
    String(raw || '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mmToTwips(mm: number): number {
  return Math.max(120, Math.round((mm / 25.4) * 1440));
}

function twipsToMm(twips: number, fallback: number): number {
  if (!Number.isFinite(twips) || twips <= 0) return fallback;
  return Math.max(5, Math.min(45, Math.round((twips / 1440) * 25.4 * 10) / 10));
}

function cleanFontName(fontStack?: string): string {
  const first = (fontStack || 'Calibri').split(',')[0] || 'Calibri';
  return first.replace(/["']/g, '').trim() || 'Calibri';
}

function normalizeCssColorToHex6(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'auto' || trimmed === 'inherit') {
    return null;
  }
  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase();
    }
    return h.toUpperCase();
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Math.min(255, Number(rgbMatch[1])).toString(16).padStart(2, '0');
    const g = Math.min(255, Number(rgbMatch[2])).toString(16).padStart(2, '0');
    const b = Math.min(255, Number(rgbMatch[3])).toString(16).padStart(2, '0');
    return `${r}${g}${b}`.toUpperCase();
  }
  return null;
}

function parseCssFontSizePt(raw?: string): number | null {
  if (!raw) return null;
  const ptMatch = raw.match(/([\d.]+)\s*pt/i);
  if (ptMatch) return Math.max(7, Math.min(72, Math.round(Number(ptMatch[1]) * 2) / 2));
  const pxMatch = raw.match(/([\d.]+)\s*px/i);
  if (pxMatch) return Math.max(7, Math.min(72, Math.round(Number(pxMatch[1]) * 0.75 * 2) / 2));
  return null;
}

function extractInlineStyleMap(attrText: string): Record<string, string> {
  const m = attrText.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleStr = m ? m[1] ?? m[2] ?? '' : '';
  const map: Record<string, string> = {};
  for (const part of styleStr.split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim().toLowerCase();
    const v = part.slice(idx + 1).trim();
    if (k && v) map[k] = v;
  }
  return map;
}

function extractAttrValue(attrText: string, name: string): string {
  const regex = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrText.match(regex);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

interface RunStyleState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sub?: boolean;
  sup?: boolean;
  colorHex?: string;
  bgHex?: string;
  fontFamily?: string;
  fontSizePt?: number;
}

interface MediaPackageCollector {
  items: Array<{
    rId: string;
    fileName: string;
    ext: string;
    mimeType: string;
    bytes: Uint8Array;
    widthEmu: number;
    heightEmu: number;
  }>;
  nextId: number;
}

function buildRunXml(text: string, style: RunStyleState, defaultFont: string, defaultSizePt: number): string {
  if (!text) return '';
  const font = escapeXml(cleanFontName(style.fontFamily || defaultFont));
  const szHalfPt = Math.max(14, Math.round((style.fontSizePt ?? defaultSizePt) * 2));
  const colorHex = (style.colorHex || '0F172A').replace('#', '').toUpperCase().slice(0, 6);
  const parts: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`,
    style.bold ? '<w:b/>' : '',
    style.italic ? '<w:i/>' : '',
    style.underline ? '<w:u w:val="single"/>' : '',
    style.strike ? '<w:strike/>' : '',
    style.sup ? '<w:vertAlign w:val="superscript"/>' : '',
    style.sub ? '<w:vertAlign w:val="subscript"/>' : '',
    `<w:color w:val="${colorHex}"/>`,
    style.bgHex ? `<w:shd w:val="clear" w:color="auto" w:fill="${style.bgHex}"/>` : '',
    `<w:sz w:val="${szHalfPt}"/><w:szCs w:val="${szHalfPt}"/>`,
  ];
  return `<w:r><w:rPr>${parts.join('')}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function buildImageDrawingXml(rId: string, docPrId: number, widthEmu: number, heightEmu: number, name: string): string {
  const safeName = escapeXml(name || `Picture ${docPrId}`);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${widthEmu}" cy="${heightEmu}"/><wp:docPr id="${docPrId}" name="${safeName}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${safeName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function resolveImageSrcToBytes(
  src: string
): Promise<{ bytes: Uint8Array; mimeType: string; ext: string } | null> {
  const trimmed = (src || '').trim();
  if (!trimmed) return null;

  const dataMatch = trimmed.match(/^data:(image\/(png|jpeg|jpg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataMatch) {
    const mimeType = dataMatch[1].toLowerCase();
    const rawExt = dataMatch[2].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    try {
      return { bytes: base64ToUint8Array(dataMatch[3].replace(/\s+/g, '')), mimeType, ext };
    } catch {
      return null;
    }
  }

  // Same-origin school media asset fetch in browser runtime
  if (typeof window !== 'undefined' && typeof fetch === 'function' && trimmed.startsWith('/')) {
    try {
      const resp = await fetch(trimmed, { credentials: 'include' });
      if (!resp.ok) return null;
      const mimeType = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim().toLowerCase();
      if (!mimeType.startsWith('image/')) return null;
      const buf = await resp.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > 8 * 1024 * 1024) return null;
      const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
        ? 'jpg'
        : mimeType.includes('webp')
        ? 'webp'
        : mimeType.includes('gif')
        ? 'gif'
        : 'png';
      return { bytes: new Uint8Array(buf), mimeType, ext };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Converts rich inline HTML inside a paragraph or table cell into authentic OOXML <w:r> runs,
 * preserving nested bold, italic, underline, strike, colors, highlights, fonts, sizes, sub/sup,
 * line breaks, and inline images.
 */
async function convertInlineHtmlToRunsXml(
  innerHtml: string,
  baseStyle: RunStyleState,
  defaultFont: string,
  defaultSizePt: number,
  mediaCollector: MediaPackageCollector
): Promise<string> {
  const runs: string[] = [];
  const stack: RunStyleState[] = [{ ...baseStyle }];
  const tokenRegex = /(<\/?[a-zA-Z0-9]+(?:\s[^>]*)?\/?>)|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(innerHtml)) !== null) {
    const tagToken = match[1];
    const textToken = match[2];

    if (textToken !== undefined) {
      const decoded = unescapeXml(textToken).replace(/\r?\n/g, ' ');
      if (decoded.length > 0) {
        runs.push(buildRunXml(decoded, stack[stack.length - 1], defaultFont, defaultSizePt));
      }
      continue;
    }

    if (!tagToken) continue;

    // Closing tag
    if (tagToken.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const nameMatch = tagToken.match(/^<([a-zA-Z0-9]+)/);
    if (!nameMatch) continue;
    const tagName = nameMatch[1].toLowerCase();
    const isSelfClosing = tagToken.endsWith('/>') || tagName === 'br' || tagName === 'img';

    if (tagName === 'br') {
      runs.push('<w:r><w:br/></w:r>');
      continue;
    }

    if (tagName === 'img') {
      const src = extractAttrValue(tagToken, 'src');
      const alt = extractAttrValue(tagToken, 'alt') || 'Image';
      const widthAttr = Number(extractAttrValue(tagToken, 'width'));
      const heightAttr = Number(extractAttrValue(tagToken, 'height'));
      const resolved = await resolveImageSrcToBytes(src);
      if (resolved) {
        const idx = mediaCollector.nextId++;
        const rId = `rIdImg${idx}`;
        const widthPx = Number.isFinite(widthAttr) && widthAttr > 16 ? Math.min(620, widthAttr) : 260;
        const heightPx = Number.isFinite(heightAttr) && heightAttr > 16 ? Math.min(720, heightAttr) : Math.round(widthPx * 0.65);
        const widthEmu = Math.round(widthPx * 9525);
        const heightEmu = Math.round(heightPx * 9525);
        mediaCollector.items.push({
          rId,
          fileName: `image${idx}.${resolved.ext}`,
          ext: resolved.ext,
          mimeType: resolved.mimeType,
          bytes: resolved.bytes,
          widthEmu,
          heightEmu,
        });
        runs.push(buildImageDrawingXml(rId, idx, widthEmu, heightEmu, alt));
      }
      continue;
    }

    const parent = stack[stack.length - 1];
    const next: RunStyleState = { ...parent };
    const styles = extractInlineStyleMap(tagToken);

    if (tagName === 'strong' || tagName === 'b') next.bold = true;
    if (tagName === 'em' || tagName === 'i') next.italic = true;
    if (tagName === 'u') next.underline = true;
    if (tagName === 's' || tagName === 'del' || tagName === 'strike') next.strike = true;
    if (tagName === 'sup') next.sup = true;
    if (tagName === 'sub') next.sub = true;
    if (tagName === 'mark') {
      next.bgHex = normalizeCssColorToHex6(extractAttrValue(tagToken, 'data-color')) || 'FEF08A';
    }
    if (tagName === 'a') {
      next.colorHex = '185ABD';
      next.underline = true;
    }

    if (styles['font-weight'] && (styles['font-weight'] === 'bold' || Number(styles['font-weight']) >= 600)) {
      next.bold = true;
    }
    if (styles['font-style'] === 'italic') next.italic = true;
    if (styles['text-decoration']?.includes('underline')) next.underline = true;
    if (styles['text-decoration']?.includes('line-through')) next.strike = true;
    const colHex = normalizeCssColorToHex6(styles.color);
    if (colHex) next.colorHex = colHex;
    const bgHex = normalizeCssColorToHex6(styles['background-color']);
    if (bgHex) next.bgHex = bgHex;
    if (styles['font-family']) next.fontFamily = styles['font-family'];
    const pt = parseCssFontSizePt(styles['font-size']);
    if (pt) next.fontSizePt = pt;

    if (!isSelfClosing) {
      stack.push(next);
    }
  }

  return runs.join('');
}

function buildParagraphXml(
  text: string,
  options?: {
    bold?: boolean;
    italic?: boolean;
    fontSizePt?: number;
    align?: 'left' | 'center' | 'right' | 'both';
    colorHex?: string;
    fontFamily?: string;
    spaceAfterTwips?: number;
    pStyle?: string;
    numId?: number;
    ilvl?: number;
    leftBorder?: boolean;
  }
): string {
  const lines = String(text || '').split(/\r?\n/);
  const szHalfPt = Math.max(16, Math.round((options?.fontSizePt ?? 11) * 2));
  const jc =
    options?.align === 'center'
      ? 'center'
      : options?.align === 'right'
      ? 'right'
      : options?.align === 'both'
      ? 'both'
      : 'left';
  const color = (options?.colorHex || '#111827').replace('#', '').toUpperCase().slice(0, 6) || '111827';
  const font = escapeXml(cleanFontName(options?.fontFamily));
  const spaceAfter = options?.spaceAfterTwips ?? 80;

  return lines
    .map((line) => {
      const pPr = [
        options?.pStyle ? `<w:pStyle w:val="${options.pStyle}"/>` : '',
        options?.numId
          ? `<w:numPr><w:ilvl w:val="${options.ilvl ?? 0}"/><w:numId w:val="${options.numId}"/></w:numPr>`
          : '',
        options?.leftBorder
          ? '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="94A3B8"/></w:pBdr><w:ind w:left="360"/>'
          : '',
        `<w:spacing w:after="${spaceAfter}"/>`,
        `<w:jc w:val="${jc}"/>`,
      ].join('');
      const rPr = [
        `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`,
        options?.bold ? '<w:b/>' : '',
        options?.italic ? '<w:i/>' : '',
        `<w:color w:val="${color}"/>`,
        `<w:sz w:val="${szHalfPt}"/><w:szCs w:val="${szHalfPt}"/>`,
      ].join('');
      return `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
    })
    .join('');
}

function buildTableXml(
  rows: string[][],
  options?: {
    headerBgHex?: string;
    headerTextHex?: string;
    fontFamily?: string;
    fontSizePt?: number;
    hasHeaderRow?: boolean;
  }
): string {
  if (!rows || rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  const colWidthTwips = Math.floor(9600 / colCount);
  const headerFill = (options?.headerBgHex || 'EFF6FF').replace('#', '').toUpperCase().slice(0, 6);
  const headerText = (options?.headerTextHex || '1E293B').replace('#', '').toUpperCase().slice(0, 6);

  const tblBorders = `
    <w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:left w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:right w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="64748B"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="64748B"/>
    </w:tblBorders>`;

  const gridCols = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidthTwips}"/>`)
    .join('');

  const rowsXml = rows
    .map((cells, rIdx) => {
      const isHeader = Boolean(options?.hasHeaderRow && rIdx === 0);
      const trPr = isHeader ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>';
      const cellsXml = Array.from({ length: colCount })
        .map((_, cIdx) => {
          const text = cells[cIdx] ?? '';
          const shading = isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${headerFill}"/>` : '';
          return `<w:tc><w:tcPr><w:tcW w:w="${colWidthTwips}" w:type="dxa"/>${shading}<w:tcMar><w:top w:w="60" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>${buildParagraphXml(
            text,
            {
              bold: isHeader,
              fontSizePt: options?.fontSizePt ?? 10,
              colorHex: isHeader ? headerText : '0F172A',
              fontFamily: options?.fontFamily,
              spaceAfterTwips: 20,
            }
          )}</w:tc>`;
        })
        .join('');
      return `<w:tr>${trPr}${cellsXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/>${tblBorders}</w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

/**
 * Converts a rich HTML <table> with colspan, rowspan, cell background shading, header rows,
 * and nested formatted runs into authentic OOXML <w:tbl>.
 */
async function convertHtmlTableToOoxml(
  tableHtml: string,
  defaultFont: string,
  defaultSizePt: number,
  mediaCollector: MediaPackageCollector
): Promise<string> {
  const trMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  if (trMatches.length === 0) return '';

  const tableOpenMatch = tableHtml.match(/^<table(\b[^>]*)>/i);
  const tableAttrs = tableOpenMatch?.[1] || '';
  const borderStylePreset = (extractAttrValue(tableAttrs, 'data-border-style') || 'single').toLowerCase();

  interface ParsedCell {
    isHeader: boolean;
    colspan: number;
    rowspan: number;
    bgHex: string | null;
    hAlign?: 'left' | 'center' | 'right' | 'both';
    vAlign?: 'top' | 'center' | 'bottom';
    innerHtml: string;
    vMergeContinue?: boolean;
  }

  const grid: ParsedCell[][] = [];
  const occupied: Array<Array<{ bgHex: string | null; colspan: number; remaining: number } | undefined>> = [];

  for (let rIdx = 0; rIdx < trMatches.length; rIdx++) {
    const trHtml = trMatches[rIdx];
    const cellRegex = /<(th|td)(\b[^>]*)>([\s\S]*?)<\/\1>/gi;
    const rowCells: ParsedCell[] = [];
    if (!occupied[rIdx]) occupied[rIdx] = [];

    let colCursor = 0;
    const pushContinuations = () => {
      while (occupied[rIdx][colCursor]) {
        const cont = occupied[rIdx][colCursor]!;
        rowCells.push({
          isHeader: false,
          colspan: cont.colspan,
          rowspan: 1,
          bgHex: cont.bgHex,
          innerHtml: '',
          vMergeContinue: true,
        });
        colCursor += cont.colspan;
      }
    };

    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRegex.exec(trHtml)) !== null) {
      pushContinuations();
      const tag = cMatch[1].toLowerCase();
      const attrs = cMatch[2] || '';
      const inner = cMatch[3] || '';
      const styles = extractInlineStyleMap(attrs);
      const colspan = Math.max(1, Math.min(24, Number(extractAttrValue(attrs, 'colspan')) || 1));
      const rowspan = Math.max(1, Math.min(50, Number(extractAttrValue(attrs, 'rowspan')) || 1));
      const bgHex =
        normalizeCssColorToHex6(styles['background-color']) ||
        normalizeCssColorToHex6(extractAttrValue(attrs, 'data-bg')) ||
        (tag === 'th' ? 'F1F5F9' : null);
      const hAlign: ParsedCell['hAlign'] =
        styles['text-align'] === 'center'
          ? 'center'
          : styles['text-align'] === 'right'
          ? 'right'
          : styles['text-align'] === 'justify'
          ? 'both'
          : styles['text-align'] === 'left'
          ? 'left'
          : undefined;
      const vAlignRaw = (styles['vertical-align'] || '').toLowerCase();
      const vAlign: ParsedCell['vAlign'] =
        vAlignRaw === 'top'
          ? 'top'
          : vAlignRaw === 'bottom'
          ? 'bottom'
          : vAlignRaw === 'middle'
          ? 'center'
          : undefined;

      rowCells.push({
        isHeader: tag === 'th',
        colspan,
        rowspan,
        bgHex,
        hAlign,
        vAlign,
        innerHtml: inner,
      });

      if (rowspan > 1) {
        for (let offset = 1; offset < rowspan; offset++) {
          const targetRow = rIdx + offset;
          if (!occupied[targetRow]) occupied[targetRow] = [];
          occupied[targetRow][colCursor] = {
            bgHex,
            colspan,
            remaining: rowspan - offset,
          };
        }
      }
      colCursor += colspan;
    }
    pushContinuations();
    if (rowCells.length > 0) grid.push(rowCells);
  }

  if (grid.length === 0) return '';

  const totalCols = Math.max(
    1,
    ...grid.map((row) => row.reduce((acc, c) => acc + c.colspan, 0))
  );
  const colWidthTwips = Math.floor(9600 / totalCols);
  const gridColsXml = Array.from({ length: totalCols })
    .map(() => `<w:gridCol w:w="${colWidthTwips}"/>`)
    .join('');

  const rowsXmlParts: string[] = [];
  for (let rIdx = 0; rIdx < grid.length; rIdx++) {
    const row = grid[rIdx];
    const rowHasHeaders = rIdx === 0 && row.every((c) => c.isHeader);
    const trPr = rowHasHeaders
      ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>'
      : '<w:trPr><w:cantSplit/></w:trPr>';

    const cellsXml: string[] = [];
    for (const cell of row) {
      const tcPrParts: string[] = [
        `<w:tcW w:w="${colWidthTwips * cell.colspan}" w:type="dxa"/>`,
        cell.colspan > 1 ? `<w:gridSpan w:val="${cell.colspan}"/>` : '',
        cell.vMergeContinue
          ? '<w:vMerge/>'
          : cell.rowspan > 1
          ? '<w:vMerge w:val="restart"/>'
          : '',
        cell.bgHex ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.bgHex}"/>` : '',
        cell.vAlign ? `<w:vAlign w:val="${cell.vAlign}"/>` : '',
        borderStylePreset === 'header-accent' && rIdx === 0
          ? '<w:tcBorders><w:bottom w:val="single" w:sz="12" w:space="0" w:color="3730A3"/></w:tcBorders>'
          : '',
        '<w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar>',
      ];

      let cellBodyXml = '<w:p/>';
      if (!cell.vMergeContinue) {
        const innerPs = cell.innerHtml.match(/<(?:p|h[1-6]|li)\b[^>]*>[\s\S]*?<\/(?:p|h[1-6]|li)>/gi);
        if (innerPs && innerPs.length > 0) {
          const pParts: string[] = [];
          for (const pFrag of innerPs) {
            const pOpen = pFrag.match(/^<([a-z0-9]+)(\b[^>]*)>/i);
            const pAttrs = pOpen?.[2] || '';
            const pStyles = extractInlineStyleMap(pAttrs);
            const pInner = pFrag.replace(/^<[^>]+>|<\/[^>]+>$/g, '');
            const jc =
              pStyles['text-align'] === 'center'
                ? 'center'
                : pStyles['text-align'] === 'right'
                ? 'right'
                : pStyles['text-align'] === 'justify'
                ? 'both'
                : cell.hAlign || 'left';
            const runsXml = await convertInlineHtmlToRunsXml(
              pInner,
              { bold: cell.isHeader },
              defaultFont,
              Math.max(9.5, defaultSizePt - 0.5),
              mediaCollector
            );
            pParts.push(`<w:p><w:pPr><w:spacing w:after="20"/><w:jc w:val="${jc}"/></w:pPr>${runsXml}</w:p>`);
          }
          cellBodyXml = pParts.join('');
        } else {
          const runsXml = await convertInlineHtmlToRunsXml(
            cell.innerHtml,
            { bold: cell.isHeader },
            defaultFont,
            Math.max(9.5, defaultSizePt - 0.5),
            mediaCollector
          );
          const jcTag = cell.hAlign ? `<w:jc w:val="${cell.hAlign}"/>` : '';
          cellBodyXml = `<w:p><w:pPr><w:spacing w:after="20"/>${jcTag}</w:pPr>${runsXml}</w:p>`;
        }
      }

      cellsXml.push(`<w:tc><w:tcPr>${tcPrParts.join('')}</w:tcPr>${cellBodyXml}</w:tc>`);
    }
    rowsXmlParts.push(`<w:tr>${trPr}${cellsXml.join('')}</w:tr>`);
  }

  const tblBorders =
    borderStylePreset === 'none'
      ? `<w:tblBorders>
      <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    </w:tblBorders>`
      : borderStylePreset === 'modern-horizontal' || borderStylePreset === 'header-accent'
      ? `<w:tblBorders>
      <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
      <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    </w:tblBorders>`
      : borderStylePreset === 'outer-frame'
      ? `<w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    </w:tblBorders>`
      : borderStylePreset === 'soft-grid'
      ? `<w:tblBorders>
      <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
    </w:tblBorders>`
      : borderStylePreset === 'dashed'
      ? `<w:tblBorders>
      <w:top w:val="dashed" w:sz="6" w:space="0" w:color="64748B"/>
      <w:left w:val="dashed" w:sz="6" w:space="0" w:color="64748B"/>
      <w:bottom w:val="dashed" w:sz="6" w:space="0" w:color="64748B"/>
      <w:right w:val="dashed" w:sz="6" w:space="0" w:color="64748B"/>
      <w:insideH w:val="dashed" w:sz="4" w:space="0" w:color="94A3B8"/>
      <w:insideV w:val="dashed" w:sz="4" w:space="0" w:color="94A3B8"/>
    </w:tblBorders>`
      : borderStylePreset === 'double'
      ? `<w:tblBorders>
      <w:top w:val="double" w:sz="6" w:space="0" w:color="1E293B"/>
      <w:left w:val="double" w:sz="6" w:space="0" w:color="1E293B"/>
      <w:bottom w:val="double" w:sz="6" w:space="0" w:color="1E293B"/>
      <w:right w:val="double" w:sz="6" w:space="0" w:color="1E293B"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="64748B"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="64748B"/>
    </w:tblBorders>`
      : `<w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:left w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:right w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>
    </w:tblBorders>`;

  return `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/>${tblBorders}</w:tblPr><w:tblGrid>${gridColsXml}</w:tblGrid>${rowsXmlParts.join('')}</w:tbl>`;
}

/**
 * Converts rich Continuous Word HTML into full OOXML body XML (headings, rich runs,
 * bullet & numbered lists, merged tables, images, blockquotes, and explicit page breaks).
 */
async function convertRichHtmlToOoxmlBodyParts(
  rawHtml: string,
  defaultFont: string,
  defaultSizePt: number,
  mediaCollector: MediaPackageCollector
): Promise<string[]> {
  const bodyParts: string[] = [];
  const blockRegex =
    /<table\b[^>]*>[\s\S]*?<\/table>|<ul\b[^>]*>[\s\S]*?<\/ul>|<ol\b[^>]*>[\s\S]*?<\/ol>|<hr\b[^>]*\/?>|<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>|<blockquote\b([^>]*)>([\s\S]*?)<\/blockquote>|<p\b([^>]*)>([\s\S]*?)<\/p>/gi;

  let matchedAny = false;
  let m: RegExpExecArray | null;

  while ((m = blockRegex.exec(rawHtml)) !== null) {
    matchedAny = true;
    const full = m[0];

    if (/^<table\b/i.test(full)) {
      const tblXml = await convertHtmlTableToOoxml(full, defaultFont, defaultSizePt, mediaCollector);
      if (tblXml) {
        bodyParts.push(tblXml);
        bodyParts.push('<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>');
      }
      continue;
    }

    if (/^<(ul|ol)\b/i.test(full)) {
      const isOrdered = /^<ol\b/i.test(full);
      const numId = isOrdered ? 2 : 1;
      const liMatches = full.match(/<li\b[^>]*>[\s\S]*?<\/li>/gi) || [];
      for (const liFrag of liMatches) {
        const inner = liFrag
          .replace(/^<li\b[^>]*>/i, '')
          .replace(/<\/li>$/i, '')
          .replace(/^<p\b[^>]*>|<\/p>$/gi, '');
        const runsXml = await convertInlineHtmlToRunsXml(
          inner,
          {},
          defaultFont,
          defaultSizePt,
          mediaCollector
        );
        bodyParts.push(
          `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr><w:spacing w:after="60"/></w:pPr>${runsXml}</w:p>`
        );
      }
      continue;
    }

    if (/^<hr\b/i.test(full)) {
      if (/data-word-page-break\s*=\s*["']true["']/i.test(full)) {
        bodyParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      } else {
        bodyParts.push(
          '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD5E1"/></w:pBdr><w:spacing w:after="100"/></w:pPr></w:p>'
        );
      }
      continue;
    }

    if (m[1]) {
      // Heading 1..6
      const level = Math.min(4, Math.max(1, Number(m[1])));
      const attrs = m[2] || '';
      const inner = m[3] || '';
      const styles = extractInlineStyleMap(attrs);
      const jc =
        styles['text-align'] === 'center'
          ? 'center'
          : styles['text-align'] === 'right'
          ? 'right'
          : styles['text-align'] === 'justify'
          ? 'both'
          : 'left';
      const headingSize = level === 1 ? 18 : level === 2 ? 14.5 : level === 3 ? 12.5 : 11.5;
      const headingColor = level <= 2 ? '0F172A' : '1E293B';
      const runsXml = await convertInlineHtmlToRunsXml(
        inner,
        { bold: true, fontSizePt: headingSize, colorHex: headingColor },
        defaultFont,
        headingSize,
        mediaCollector
      );
      bodyParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading${level}"/><w:keepNext/><w:spacing w:before="${
          level === 1 ? 180 : 120
        }" w:after="80"/><w:jc w:val="${jc}"/></w:pPr>${runsXml}</w:p>`
      );
      continue;
    }

    if (m[5] !== undefined) {
      // Blockquote
      const inner = m[5].replace(/^<p\b[^>]*>|<\/p>$/gi, '');
      const runsXml = await convertInlineHtmlToRunsXml(
        inner,
        { italic: true, colorHex: '475569' },
        defaultFont,
        defaultSizePt,
        mediaCollector
      );
      bodyParts.push(
        `<w:p><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="94A3B8"/></w:pBdr><w:ind w:left="360"/><w:spacing w:after="100"/></w:pPr>${runsXml}</w:p>`
      );
      continue;
    }

    if (m[7] !== undefined) {
      // Paragraph
      const attrs = m[6] || '';
      const inner = m[7] || '';
      const styles = extractInlineStyleMap(attrs);
      const jc =
        styles['text-align'] === 'center'
          ? 'center'
          : styles['text-align'] === 'right'
          ? 'right'
          : styles['text-align'] === 'justify'
          ? 'both'
          : 'left';
      const runsXml = await convertInlineHtmlToRunsXml(
        inner,
        {},
        defaultFont,
        defaultSizePt,
        mediaCollector
      );
      bodyParts.push(
        `<w:p><w:pPr><w:spacing w:after="90"/><w:jc w:val="${jc}"/></w:pPr>${runsXml}</w:p>`
      );
    }
  }

  if (!matchedAny) {
    const fallbackPlain = stripTagsToPlain(rawHtml);
    if (fallbackPlain) {
      bodyParts.push(
        buildParagraphXml(fallbackPlain, { fontFamily: defaultFont, fontSizePt: defaultSizePt })
      );
    }
  }

  return bodyParts;
}

function buildOoxmlPackageZip(params: {
  bodyParts: string[];
  widthMm: number;
  heightMm: number;
  orientation: WordPageOrientation;
  margins: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
  bodyFont: string;
  headerText?: string;
  footerText?: string;
  showPageNumbers?: boolean;
  mediaCollector: MediaPackageCollector;
}): Promise<Blob> {
  const {
    bodyParts,
    widthMm,
    heightMm,
    orientation,
    margins,
    bodyFont,
    headerText,
    footerText,
    showPageNumbers,
    mediaCollector,
  } = params;

  const fontClean = escapeXml(cleanFontName(bodyFont));
  const hasHeader = Boolean(headerText?.trim());
  const hasFooter = Boolean(footerText?.trim() || showPageNumbers);

  const relEntries: string[] = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
  ];
  const contentTypeOverrides: string[] = [
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>',
  ];

  const sectRefs: string[] = [];
  if (hasHeader) {
    relEntries.push(
      '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'
    );
    contentTypeOverrides.push(
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
    );
    sectRefs.push('<w:headerReference w:type="default" r:id="rIdHeader1"/>');
  }
  if (hasFooter) {
    relEntries.push(
      '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
    );
    contentTypeOverrides.push(
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    );
    sectRefs.push('<w:footerReference w:type="default" r:id="rIdFooter1"/>');
  }

  const imageExts = new Set<string>();
  for (const item of mediaCollector.items) {
    imageExts.add(item.ext);
    relEntries.push(
      `<Relationship Id="${item.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${item.fileName}"/>`
    );
  }

  const imageDefaultsXml = Array.from(imageExts)
    .map((ext) => {
      const mime =
        ext === 'jpg'
          ? 'image/jpeg'
          : ext === 'gif'
          ? 'image/gif'
          : ext === 'webp'
          ? 'image/webp'
          : 'image/png';
      return `<Default Extension="${ext}" ContentType="${mime}"/>`;
    })
    .join('\n  ');

  const sectPr = `<w:sectPr>
    ${sectRefs.join('\n    ')}
    <w:pgSz w:w="${mmToTwips(widthMm)}" w:h="${mmToTwips(heightMm)}"${
      orientation === 'landscape' ? ' w:orient="landscape"' : ''
    }/>
    <w:pgMar w:top="${mmToTwips(margins.topMm)}" w:right="${mmToTwips(
      margins.rightMm
    )}" w:bottom="${mmToTwips(margins.bottomMm)}" w:left="${mmToTwips(
      margins.leftMm
    )}" w:header="480" w:footer="480"/>
  </w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join('\n    ')}
    ${sectPr}
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="${fontClean}" w:hAnsi="${fontClean}" w:cs="${fontClean}"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="140" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="29"/><w:szCs w:val="29"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="100" w:after="50"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1E293B"/><w:sz w:val="25"/><w:szCs w:val="25"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading4">
    <w:name w:val="heading 4"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="80" w:after="40"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="334155"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr>
  </w:style>
</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  ${buildParagraphXml(headerText || '', {
    fontSizePt: 9,
    align: 'center',
    colorHex: '64748B',
    fontFamily: bodyFont,
    spaceAfterTwips: 20,
  })}
</w:hdr>`;

  const footerPageFieldXml = showPageNumbers
    ? `<w:r><w:rPr><w:rFonts w:ascii="${fontClean}" w:hAnsi="${fontClean}"/><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${
        footerText?.trim() ? '   ·   Page ' : 'Page '
      }</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`
    : '';
  const footerTextRun = footerText?.trim()
    ? `<w:r><w:rPr><w:rFonts w:ascii="${fontClean}" w:hAnsi="${fontClean}"/><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escapeXml(
        footerText.trim()
      )}</w:t></w:r>`
    : '';
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr>${footerTextRun}${footerPageFieldXml}</w:p>
</w:ftr>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaultsXml}
  ${contentTypeOverrides.join('\n  ')}
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const wordRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relEntries.join('\n  ')}
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', relsXml);
  const wordDir = zip.folder('word');
  wordDir?.file('document.xml', documentXml);
  wordDir?.file('styles.xml', stylesXml);
  wordDir?.file('numbering.xml', numberingXml);
  if (hasHeader) wordDir?.file('header1.xml', headerXml);
  if (hasFooter) wordDir?.file('footer1.xml', footerXml);
  wordDir?.folder('_rels')?.file('document.xml.rels', wordRelsXml);

  if (mediaCollector.items.length > 0) {
    const mediaDir = wordDir?.folder('media');
    for (const item of mediaCollector.items) {
      mediaDir?.file(item.fileName, item.bytes);
    }
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

/**
 * Exports a standalone Saved School Document (rich HTML + pageSetup) into a genuine
 * Microsoft Word `.docx` archive with styles, lists, merged tables, images, headers & footers.
 */
export async function exportSchoolDocumentToDocxBlob(params: {
  htmlContent: string;
  pageSetup: SchoolDocumentPageSetup;
}): Promise<Blob> {
  const { htmlContent, pageSetup } = params;
  const dims = getPaperDimensionsMm({
    paperSize: pageSetup.paperSize || 'A4',
    orientation: pageSetup.orientation || 'portrait',
  });
  const mediaCollector: MediaPackageCollector = { items: [], nextId: 1 };
  const bodySizePt = Math.max(9, Math.round((pageSetup.bodySizePx || 13) * 0.75 * 2) / 2);
  const bodyParts = await convertRichHtmlToOoxmlBodyParts(
    htmlContent || '<p></p>',
    pageSetup.bodyFont || 'Calibri',
    bodySizePt,
    mediaCollector
  );

  return buildOoxmlPackageZip({
    bodyParts,
    widthMm: dims.widthMm,
    heightMm: dims.heightMm,
    orientation: pageSetup.orientation || 'portrait',
    margins: pageSetup.margins,
    bodyFont: pageSetup.bodyFont || 'Calibri',
    headerText: pageSetup.headerText,
    footerText: pageSetup.footerText,
    showPageNumbers: pageSetup.showPageNumbers,
    mediaCollector,
  });
}

/**
 * Generates an authentic binary OOXML (.docx) ZIP archive compatible with Microsoft Word 365,
 * Google Docs, and LibreOffice Writer — supporting both rich Continuous Word documents and
 * structured Report Card templates with mail-merge data.
 */
export async function exportReportCardTemplateToDocxBlob(params: {
  template: ReportCardTemplateConfig;
  result?: ComputedStudentResult | null;
  examId: string;
  examConfig?: ExamConfig;
  previewMode?: 'merged' | 'tags';
}): Promise<Blob> {
  const { template, result, examId, examConfig, previewMode = 'merged' } = params;
  const tokenMap = result
    ? buildMailMergeTokenMap({ result, examId, examConfig, examInfo: SVA_EXAM_INFO })
    : {};
  const resolve = (raw: string) =>
    result ? resolveMailMergeText(raw || '', tokenMap, previewMode) : raw || '';

  const dims = getPaperDimensionsMm(template.pageSetup);
  const mediaCollector: MediaPackageCollector = { items: [], nextId: 1 };
  let bodyParts: string[] = [];

  if (template.pageSetup.documentFlowMode === 'continuous-word') {
    const rawHtml = resolve(template.pageSetup.continuousDocumentHtml || '');
    const bodySizePt = Math.max(
      9,
      Math.round((template.typography.bodySizePx || 13) * 0.75 * 2) / 2
    );
    bodyParts = await convertRichHtmlToOoxmlBodyParts(
      rawHtml,
      template.typography.bodyFont || 'Calibri',
      bodySizePt,
      mediaCollector
    );
  } else {
    if (template.schoolHeader.visible !== false) {
      bodyParts.push(
        buildParagraphXml(resolve(template.schoolHeader.schoolName), {
          bold: true,
          fontSizePt: Math.round((template.typography.schoolNameSizePx || 24) * 0.75),
          align:
            template.schoolHeader.alignment === 'right'
              ? 'right'
              : template.schoolHeader.alignment === 'left'
              ? 'left'
              : 'center',
          colorHex: template.typography.schoolNameColor || '1E3A8A',
          fontFamily: template.typography.schoolNameFont,
          spaceAfterTwips: 40,
        })
      );
      if (template.schoolHeader.affiliationLine?.trim()) {
        bodyParts.push(
          buildParagraphXml(resolve(template.schoolHeader.affiliationLine), {
            bold: true,
            fontSizePt: 10,
            align: 'center',
            colorHex: '1E293B',
            fontFamily: template.typography.affiliationFont,
            spaceAfterTwips: 30,
          })
        );
      }
      if (template.schoolHeader.addressLine?.trim()) {
        bodyParts.push(
          buildParagraphXml(resolve(template.schoolHeader.addressLine), {
            fontSizePt: 9,
            align: 'center',
            colorHex: '475569',
            fontFamily: template.typography.bodyFont,
            spaceAfterTwips: 100,
          })
        );
      }
    }

    if (template.titleBlock.visible !== false) {
      bodyParts.push(
        buildParagraphXml(resolve(template.titleBlock.examHeadingTemplate), {
          bold: true,
          fontSizePt: 13,
          align: 'center',
          colorHex: template.typography.schoolNameColor || '1E3A8A',
          fontFamily: template.typography.schoolNameFont,
          spaceAfterTwips: 120,
        })
      );
    }

    if (template.studentTable.visible !== false && result) {
      const studentRows: string[][] = [
        ['Student Name', result.student.name, 'Roll No.', result.student.rollNo],
        ['Class / Section', result.student.section, 'Father Name', result.student.fatherName || '—'],
        ['Mother Name', result.student.motherName || '—', 'House', result.student.house || '—'],
      ];
      bodyParts.push(
        buildTableXml(studentRows, {
          hasHeaderRow: false,
          fontFamily: template.typography.bodyFont,
          fontSizePt: 9.5,
        })
      );
      bodyParts.push(buildParagraphXml('', { spaceAfterTwips: 80 }));
    }

    if (template.subjectsTable.visible !== false && result) {
      const subjectRows: string[][] = [['Subject', 'Max Marks', 'Obtained', 'Grade']];
      for (const s of result.subjectDetails) {
        subjectRows.push([
          s.name,
          String(s.maxMarks),
          s.obtained === null || s.obtained === undefined ? '—' : String(s.obtained),
          s.grade || '—',
        ]);
      }
      bodyParts.push(
        buildTableXml(subjectRows, {
          hasHeaderRow: true,
          headerBgHex: template.subjectsTable.headerShading || 'EFF6FF',
          headerTextHex: '#0F172A',
          fontFamily: template.typography.bodyFont,
          fontSizePt: 10,
        })
      );
      bodyParts.push(buildParagraphXml('', { spaceAfterTwips: 80 }));
    }

    if (template.summaryAndRemarks.showSummaryTable !== false && result) {
      bodyParts.push(
        buildTableXml(
          [
            [
              'Total Obtained',
              `${result.totalObtained} / ${result.totalMax}`,
              'Percentage',
              `${result.percentage.toFixed(2)}%`,
            ],
            ['Overall Grade', result.grade, 'Result', result.status],
          ],
          {
            hasHeaderRow: false,
            fontFamily: template.typography.bodyFont,
            fontSizePt: 10,
          }
        )
      );
      const resolvedRemarks = resolve(template.summaryAndRemarks.remarksValueTemplate || '');
      if (template.summaryAndRemarks.showRemarksTable && resolvedRemarks.trim()) {
        bodyParts.push(
          buildParagraphXml(`Remarks: ${resolvedRemarks}`, {
            italic: true,
            fontSizePt: 10,
            fontFamily: template.typography.bodyFont,
            spaceAfterTwips: 100,
          })
        );
      }
    }

    for (const blk of template.customBlocks || []) {
      if (blk.kind === 'table' && blk.tableRows && blk.tableRows.length > 0) {
        if (blk.title?.trim()) {
          bodyParts.push(
            buildParagraphXml(resolve(blk.title), {
              bold: true,
              fontSizePt: 10.5,
              fontFamily: template.typography.bodyFont,
              spaceAfterTwips: 40,
            })
          );
        }
        bodyParts.push(
          buildTableXml(
            blk.tableRows.map((r) => r.cells.map((c) => resolve(c))),
            {
              hasHeaderRow: true,
              headerBgHex: blk.tableHeaderShading || 'EFF6FF',
              headerTextHex: blk.tableHeaderTextColor || '#1E293B',
              fontFamily: template.typography.bodyFont,
              fontSizePt: 9.5,
            }
          )
        );
        bodyParts.push(buildParagraphXml('', { spaceAfterTwips: 60 }));
      } else if (blk.contentTemplate?.trim()) {
        bodyParts.push(
          buildParagraphXml(resolve(blk.contentTemplate), {
            bold: blk.bold,
            fontSizePt: 10,
            align:
              blk.alignment === 'center'
                ? 'center'
                : blk.alignment === 'right'
                ? 'right'
                : 'left',
            fontFamily: template.typography.bodyFont,
            spaceAfterTwips: 80,
          })
        );
      }
    }

    if (template.pageSetup.showPage2GradingAndSignatures) {
      bodyParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      bodyParts.push(
        buildParagraphXml(
          resolve(template.page2.gradingTableTitle || 'GRADING SCALE & SIGNATURES'),
          {
            bold: true,
            fontSizePt: 12,
            align: 'center',
            fontFamily: template.typography.schoolNameFont,
            spaceAfterTwips: 100,
          }
        )
      );
      bodyParts.push(
        buildTableXml(
          [
            [
              template.page2.leftSignatureBottom || 'Class Teacher',
              template.page2.centerSignatureBottom || 'Parent / Guardian',
              template.page2.rightSignatureBottom || 'Principal',
            ],
            ['', '', ''],
          ],
          {
            hasHeaderRow: true,
            fontFamily: template.typography.bodyFont,
            fontSizePt: 10,
          }
        )
      );
    }
  }

  return buildOoxmlPackageZip({
    bodyParts,
    widthMm: dims.widthMm,
    heightMm: dims.heightMm,
    orientation: template.pageSetup.orientation || 'portrait',
    margins: template.pageSetup.margins,
    bodyFont: template.typography.bodyFont || 'Calibri',
    headerText: resolve(template.pageSetup.headerText || ''),
    footerText: resolve(template.pageSetup.footerText || ''),
    showPageNumbers: Boolean(template.pageSetup.showPageNumbers),
    mediaCollector,
  });
}

/* ============================================================================
   HIGH-FIDELITY .DOCX IMPORTER (Rich Formatting, Lists, Merged Tables, Images)
   ============================================================================ */

export interface ImportedRichDocxResult {
  title: string;
  htmlContent: string;
  headerText: string;
  footerText: string;
  pageSetup: Partial<SchoolDocumentPageSetup>;
  extractedImagesCount: number;
}

function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  if (entryPath.includes('..') || entryPath.includes('\0')) return false;
  return true;
}

function extractTextFromWordParagraphXml(pXml: string): string {
  const parts: string[] = [];
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(pXml)) !== null) {
    if (m[0].startsWith('<w:tab')) parts.push('\t');
    else if (m[0].startsWith('<w:br')) parts.push('\n');
    else parts.push(unescapeXml(m[1] || ''));
  }
  return parts.join('').trim();
}

function mapHighlightNameToHex(name: string): string | null {
  const map: Record<string, string> = {
    yellow: '#FEF08A',
    green: '#BBF7D0',
    cyan: '#BAE6FD',
    magenta: '#F5D0FE',
    blue: '#BFDBFE',
    red: '#FECACA',
    darkyellow: '#FDE047',
    lightgray: '#E2E8F0',
  };
  return map[name.toLowerCase()] || null;
}

function detectPaperSizeFromTwips(wTwips: number, hTwips: number): {
  paperSize: WordPaperSize;
  orientation: WordPageOrientation;
} {
  const orientation: WordPageOrientation = wTwips > hTwips ? 'landscape' : 'portrait';
  const shortMm = (Math.min(wTwips, hTwips) / 1440) * 25.4;
  const longMm = (Math.max(wTwips, hTwips) / 1440) * 25.4;
  if (shortMm <= 165 && longMm <= 225) return { paperSize: 'A5', orientation };
  if (longMm >= 335) return { paperSize: 'LEGAL', orientation };
  if (shortMm >= 213 && longMm <= 285) return { paperSize: 'LETTER', orientation };
  return { paperSize: 'A4', orientation };
}

/**
 * Parses a real `.docx` binary archive into rich, sanitized HTML ready for the
 * Continuous Word Editor and Saved Documents library.
 * Preserves headings, inline runs (bold/italic/underline/strike/colors/highlights/fonts/sizes/sub/sup),
 * bullet & numbered lists, full merged tables (colspan/rowspan/cell shading), page breaks,
 * running headers/footers, page dimensions/margins, and embedded images.
 */
export async function parseDocxArrayBufferToRichDocument(
  buffer: ArrayBuffer,
  fileName: string = 'document.docx',
  options?: {
    onExtractImage?: (blob: Blob, imageName: string, mimeType: string) => Promise<string | null>;
  }
): Promise<ImportedRichDocxResult> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Selected file is empty.');
  }
  if (buffer.byteLength > MAX_DOCX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 15 MB limit for Word import.');
  }

  const baseTitle =
    fileName.replace(/\.(docx|doc|html|htm|txt)$/i, '').replace(/[_]+/g, ' ').trim() ||
    'Imported Document';

  const bytes = new Uint8Array(buffer);
  const isZipMagic = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (!isZipMagic) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const raw = decoder.decode(buffer).slice(0, 600_000);
    const plain = stripTagsToPlain(
      raw.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')
    );
    const html = plain
      .split(/\n{2,}/)
      .filter(Boolean)
      .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br />')}</p>`)
      .join('');
    return {
      title: baseTitle,
      htmlContent: sanitizeRichHtml(html || '<p></p>'),
      headerText: '',
      footerText: '',
      pageSetup: {},
      extractedImagesCount: 0,
    };
  }

  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);
  if (entryNames.length > MAX_DOCX_ENTRIES) {
    throw new Error('Archive contains too many entries to import safely.');
  }
  for (const name of entryNames) {
    if (!isSafeZipEntryPath(name)) {
      throw new Error('Archive contains an unsafe file path.');
    }
  }

  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Selected .docx archive does not contain word/document.xml.');
  }
  const docXml = await docEntry.async('string');
  if (docXml.length > MAX_DOCX_XML_CHARS) {
    throw new Error('Document XML is too large to import safely.');
  }

  // Parse relationships (images, hyperlinks, headers, footers)
  const relMap = new Map<string, { target: string; type: string }>();
  const relsEntry = zip.file('word/_rels/document.xml.rels');
  if (relsEntry) {
    const relsXml = await relsEntry.async('string');
    const relRegex = /<Relationship\b([^>]+)\/?>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = relRegex.exec(relsXml)) !== null) {
      const attrs = rm[1];
      const id = extractAttrValue(attrs, 'Id');
      const target = extractAttrValue(attrs, 'Target');
      const type = extractAttrValue(attrs, 'Type');
      if (id && target) relMap.set(id, { target, type });
    }
  }

  // Parse numbering.xml to distinguish bullet vs ordered lists
  const numIdToOrdered = new Map<string, boolean>();
  const numberingEntry = zip.file('word/numbering.xml');
  if (numberingEntry) {
    const numXml = await numberingEntry.async('string');
    const abstractMap = new Map<string, boolean>();
    const absRegex = /<w:abstractNum\b[^>]*w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/gi;
    let am: RegExpExecArray | null;
    while ((am = absRegex.exec(numXml)) !== null) {
      const fmtMatch = am[2].match(/<w:numFmt\b[^>]*w:val="([^"]+)"/i);
      const fmt = (fmtMatch?.[1] || 'bullet').toLowerCase();
      abstractMap.set(am[1], fmt !== 'bullet' && fmt !== 'none');
    }
    const numRegex = /<w:num\b[^>]*w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/gi;
    let nm: RegExpExecArray | null;
    while ((nm = numRegex.exec(numXml)) !== null) {
      const refMatch = nm[2].match(/<w:abstractNumId\b[^>]*w:val="([^"]+)"/i);
      if (refMatch) {
        numIdToOrdered.set(nm[1], Boolean(abstractMap.get(refMatch[1])));
      }
    }
  }

  // Extract header & footer text if present
  let headerText = '';
  let footerText = '';
  for (const [, rel] of relMap) {
    const normalizedTarget = rel.target.replace(/^\/?word\//i, 'word/').startsWith('word/')
      ? rel.target.replace(/^\//, '')
      : `word/${rel.target.replace(/^\.?\//, '')}`;
    if (!headerText && rel.type.includes('/header')) {
      const hdrFile = zip.file(normalizedTarget);
      if (hdrFile) {
        const hdrXml = await hdrFile.async('string');
        const ps = hdrXml.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
        headerText = ps.map(extractTextFromWordParagraphXml).filter(Boolean).join(' · ').slice(0, 180);
      }
    }
    if (!footerText && rel.type.includes('/footer')) {
      const ftrFile = zip.file(normalizedTarget);
      if (ftrFile) {
        const ftrXml = await ftrFile.async('string');
        const ps = ftrXml.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
        footerText = ps.map(extractTextFromWordParagraphXml).filter(Boolean).join(' · ').slice(0, 180);
      }
    }
  }

  // Extract page geometry from <w:sectPr>
  const pageSetup: Partial<SchoolDocumentPageSetup> = {};
  const sectMatch = docXml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/i);
  if (sectMatch) {
    const sectXml = sectMatch[0];
    const pgSz = sectXml.match(/<w:pgSz\b([^>]+)\/?>/i);
    if (pgSz) {
      const w = Number(extractAttrValue(pgSz[1], 'w:w'));
      const h = Number(extractAttrValue(pgSz[1], 'w:h'));
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        const detected = detectPaperSizeFromTwips(w, h);
        pageSetup.paperSize = detected.paperSize;
        pageSetup.orientation = detected.orientation;
      }
    }
    const pgMar = sectXml.match(/<w:pgMar\b([^>]+)\/?>/i);
    if (pgMar) {
      pageSetup.margins = {
        topMm: twipsToMm(Number(extractAttrValue(pgMar[1], 'w:top')), 18),
        rightMm: twipsToMm(Number(extractAttrValue(pgMar[1], 'w:right')), 18),
        bottomMm: twipsToMm(Number(extractAttrValue(pgMar[1], 'w:bottom')), 18),
        leftMm: twipsToMm(Number(extractAttrValue(pgMar[1], 'w:left')), 18),
      };
    }
  }

  // Cache extracted embedded images
  const resolvedImageUrls = new Map<string, string>();
  let extractedImagesCount = 0;

  const resolveRelImageUrl = async (rId: string): Promise<string | null> => {
    if (resolvedImageUrls.has(rId)) return resolvedImageUrls.get(rId) || null;
    const rel = relMap.get(rId);
    if (!rel || !rel.type.includes('/image')) return null;
    const normalizedPath = rel.target.startsWith('word/')
      ? rel.target
      : `word/${rel.target.replace(/^\.?\//, '')}`;
    if (!isSafeZipEntryPath(normalizedPath)) return null;
    const mediaFile = zip.file(normalizedPath);
    if (!mediaFile) return null;
    const imgBytes = await mediaFile.async('uint8array');
    if (imgBytes.byteLength === 0 || imgBytes.byteLength > 6 * 1024 * 1024) return null;
    const ext = normalizedPath.split('.').pop()?.toLowerCase() || 'png';
    const mimeType =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'gif'
        ? 'image/gif'
        : ext === 'webp'
        ? 'image/webp'
        : 'image/png';
    const imgName = normalizedPath.split('/').pop() || `docx-image.${ext}`;
    let finalUrl: string | null = null;
    if (options?.onExtractImage) {
      try {
        const blob = new Blob([imgBytes.slice().buffer as ArrayBuffer], { type: mimeType });
        finalUrl = await options.onExtractImage(blob, imgName, mimeType);
      } catch {
        finalUrl = null;
      }
    }
    if (!finalUrl && imgBytes.byteLength <= 750_000) {
      finalUrl = `data:${mimeType};base64,${uint8ArrayToBase64(imgBytes)}`;
    }
    if (finalUrl) {
      resolvedImageUrls.set(rId, finalUrl);
      extractedImagesCount += 1;
    }
    return finalUrl;
  };

  const convertRunXmlToHtml = async (rXml: string): Promise<{ html: string; hasPageBreak: boolean }> => {
    let hasPageBreak = /<w:br\b[^>]*w:type="page"/i.test(rXml);
    const rPrMatch = rXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
    const rPr = rPrMatch ? rPrMatch[1] : '';

    const isBold = /<w:b(?:\s*\/|(?:\s+w:val="(?:true|1)"))/i.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/i.test(rPr);
    const isItalic = /<w:i(?:\s*\/|(?:\s+w:val="(?:true|1)"))/i.test(rPr) && !/<w:i\s+w:val="(?:false|0)"/i.test(rPr);
    const isUnderline = /<w:u\b/i.test(rPr) && !/<w:u\b[^>]*w:val="none"/i.test(rPr);
    const isStrike = /<w:strike(?:\s*\/|(?:\s+w:val="(?:true|1)"))/i.test(rPr);
    const vertMatch = rPr.match(/<w:vertAlign\b[^>]*w:val="([^"]+)"/i);
    const colorMatch = rPr.match(/<w:color\b[^>]*w:val="([0-9A-Fa-f]{6})"/i);
    const hlMatch = rPr.match(/<w:highlight\b[^>]*w:val="([^"]+)"/i);
    const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill="([0-9A-Fa-f]{6})"/i);
    const szMatch = rPr.match(/<w:sz\b[^>]*w:val="(\d+)"/i);
    const fontMatch = rPr.match(/<w:rFonts\b[^>]*w:ascii="([^"]+)"/i);

    let inner = '';

    // Check embedded images inside drawing/pict
    const blipMatch = rXml.match(/<a:blip\b[^>]*r:embed="([^"]+)"/i);
    if (blipMatch) {
      const imgUrl = await resolveRelImageUrl(blipMatch[1]);
      if (imgUrl) {
        const extMatch = rXml.match(/<wp:extent\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/i);
        const wPx = extMatch ? Math.max(48, Math.min(620, Math.round(Number(extMatch[1]) / 9525))) : 280;
        inner += `<img src="${escapeHtml(imgUrl)}" width="${wPx}" alt="Imported image" />`;
      }
    }

    const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b([^>]*)\/>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tokenRegex.exec(rXml)) !== null) {
      if (tm[0].startsWith('<w:tab')) {
        inner += '&nbsp;&nbsp;&nbsp;&nbsp;';
      } else if (tm[0].startsWith('<w:br')) {
        if (/w:type="page"/i.test(tm[2] || '')) {
          hasPageBreak = true;
        } else {
          inner += '<br />';
        }
      } else {
        inner += escapeHtml(unescapeXml(tm[1] || ''));
      }
    }

    if (!inner) return { html: '', hasPageBreak };

    const styles: string[] = [];
    if (colorMatch && colorMatch[1].toUpperCase() !== '000000' && colorMatch[1].toUpperCase() !== '0F172A') {
      styles.push(`color: #${colorMatch[1].toUpperCase()}`);
    }
    const bgHex =
      (hlMatch ? mapHighlightNameToHex(hlMatch[1]) : null) ||
      (shdMatch && shdMatch[1].toUpperCase() !== 'FFFFFF' ? `#${shdMatch[1].toUpperCase()}` : null);
    if (bgHex) styles.push(`background-color: ${bgHex}`);
    if (szMatch) {
      const pt = Number(szMatch[1]) / 2;
      if (Number.isFinite(pt) && pt >= 7 && pt <= 72 && Math.abs(pt - 11) >= 1) {
        styles.push(`font-size: ${Math.round(pt * 1.333)}px`);
      }
    }
    if (fontMatch && fontMatch[1]) {
      styles.push(`font-family: ${escapeHtml(fontMatch[1])}`);
    }

    let wrapped = inner;
    if (styles.length > 0) wrapped = `<span style="${styles.join('; ')}">${wrapped}</span>`;
    if (isBold) wrapped = `<strong>${wrapped}</strong>`;
    if (isItalic) wrapped = `<em>${wrapped}</em>`;
    if (isUnderline) wrapped = `<u>${wrapped}</u>`;
    if (isStrike) wrapped = `<s>${wrapped}</s>`;
    if (vertMatch?.[1] === 'superscript') wrapped = `<sup>${wrapped}</sup>`;
    if (vertMatch?.[1] === 'subscript') wrapped = `<sub>${wrapped}</sub>`;

    return { html: wrapped, hasPageBreak };
  };

  const convertParagraphXmlToHtml = async (
    pXml: string
  ): Promise<{
    html: string;
    listKind: 'ul' | 'ol' | null;
    hasPageBreakBefore: boolean;
    hasPageBreakAfter: boolean;
  }> => {
    const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
    const pPr = pPrMatch ? pPrMatch[1] : '';
    const hasPageBreakBefore = /<w:pageBreakBefore(?:\s*\/|(?:\s+w:val="(?:true|1)"))/i.test(pPr);

    const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
    const styleVal = (styleMatch?.[1] || '').toLowerCase();
    const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/i);
    const jcVal = (jcMatch?.[1] || '').toLowerCase();
    const alignCss =
      jcVal === 'center'
        ? 'center'
        : jcVal === 'right'
        ? 'right'
        : jcVal === 'both' || jcVal === 'distribute'
        ? 'justify'
        : '';

    const numMatch = pPr.match(/<w:numId\b[^>]*w:val="(\d+)"/i);
    let listKind: 'ul' | 'ol' | null = null;
    if (numMatch && numMatch[1] !== '0') {
      listKind = numIdToOrdered.get(numMatch[1]) ? 'ol' : 'ul';
    }

    // Parse runs and hyperlinks in order
    const runOrLinkRegex = /<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>|<w:r\b[^>]*>[\s\S]*?<\/w:r>/gi;
    const innerParts: string[] = [];
    let hasPageBreakAfter = false;
    let m: RegExpExecArray | null;

    while ((m = runOrLinkRegex.exec(pXml)) !== null) {
      if (m[0].startsWith('<w:hyperlink')) {
        const hAttrs = m[1] || '';
        const hInner = m[2] || '';
        const rId = extractAttrValue(hAttrs, 'r:id');
        const targetHref = rId ? relMap.get(rId)?.target || '' : '';
        const subRuns = hInner.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/gi) || [];
        let linkHtml = '';
        for (const sr of subRuns) {
          const rRes = await convertRunXmlToHtml(sr);
          linkHtml += rRes.html;
          if (rRes.hasPageBreak) hasPageBreakAfter = true;
        }
        if (linkHtml) {
          const safeHref = /^https?:\/\/|^mailto:|^tel:/i.test(targetHref) ? targetHref : '';
          innerParts.push(
            safeHref ? `<a href="${escapeHtml(safeHref)}">${linkHtml}</a>` : linkHtml
          );
        }
      } else {
        const rRes = await convertRunXmlToHtml(m[0]);
        if (rRes.html) innerParts.push(rRes.html);
        if (rRes.hasPageBreak) hasPageBreakAfter = true;
      }
    }

    const content = innerParts.join('');
    if (!content && !hasPageBreakBefore && !hasPageBreakAfter) {
      return { html: '<p></p>', listKind: null, hasPageBreakBefore: false, hasPageBreakAfter: false };
    }

    if (listKind) {
      return {
        html: `<li>${content || '&nbsp;'}</li>`,
        listKind,
        hasPageBreakBefore,
        hasPageBreakAfter,
      };
    }

    let tag = 'p';
    if (styleVal === 'heading1' || styleVal === 'title' || styleVal === '1') tag = 'h1';
    else if (styleVal === 'heading2' || styleVal === 'subtitle' || styleVal === '2') tag = 'h2';
    else if (styleVal === 'heading3' || styleVal === '3') tag = 'h3';
    else if (styleVal === 'heading4' || styleVal === '4') tag = 'h4';

    const styleAttr = alignCss ? ` style="text-align: ${alignCss}"` : '';
    return {
      html: content ? `<${tag}${styleAttr}>${content}</${tag}>` : '',
      listKind: null,
      hasPageBreakBefore,
      hasPageBreakAfter,
    };
  };

  const convertTableXmlToHtml = async (tblXml: string): Promise<string> => {
    const trMatches = (tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/gi) || []).slice(0, 300);
    if (trMatches.length === 0) return '';

    interface CellNode {
      isHeader: boolean;
      colspan: number;
      rowspan: number;
      bgHex: string | null;
      html: string;
      skip?: boolean;
    }

    const matrix: CellNode[][] = [];

    for (let rIdx = 0; rIdx < trMatches.length; rIdx++) {
      const trXml = trMatches[rIdx];
      const isTblHeader = /<w:tblHeader\b/i.test(trXml);
      const tcMatches = (trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/gi) || []).slice(0, 30);
      const rowNodes: CellNode[] = [];

      for (const tcXml of tcMatches) {
        const tcPrMatch = tcXml.match(/<w:tcPr\b[^>]*>([\s\S]*?)<\/w:tcPr>/i);
        const tcPr = tcPrMatch ? tcPrMatch[1] : '';
        const gridSpanMatch = tcPr.match(/<w:gridSpan\b[^>]*w:val="(\d+)"/i);
        const colspan = Math.max(1, Math.min(30, Number(gridSpanMatch?.[1]) || 1));
        const hasVMerge = /<w:vMerge\b/i.test(tcPr);
        const isVMergeRestart = /<w:vMerge\b[^>]*w:val="restart"/i.test(tcPr);
        const isVMergeCont = hasVMerge && !isVMergeRestart;
        const shdMatch = tcPr.match(/<w:shd\b[^>]*w:fill="([0-9A-Fa-f]{6})"/i);
        const bgHex =
          shdMatch && shdMatch[1].toUpperCase() !== 'FFFFFF' && shdMatch[1].toUpperCase() !== 'AUTO'
            ? `#${shdMatch[1].toUpperCase()}`
            : null;

        const pMatches = tcXml.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
        const pHtmlParts: string[] = [];
        for (const pXml of pMatches) {
          const pRes = await convertParagraphXmlToHtml(pXml);
          if (pRes.html) pHtmlParts.push(pRes.html);
        }

        rowNodes.push({
          isHeader: isTblHeader || (rIdx === 0 && Boolean(bgHex)),
          colspan,
          rowspan: 1,
          bgHex,
          html: pHtmlParts.join('') || '<p></p>',
          skip: isVMergeCont,
        });
      }
      matrix.push(rowNodes);
    }

    // Resolve vertical merge rowspans cleanly
    for (let r = 0; r < matrix.length; r++) {
      let col = 0;
      for (let c = 0; c < matrix[r].length; c++) {
        const cell = matrix[r][c];
        if (cell.skip && r > 0) {
          // Find the origin cell directly above at matching column index
          for (let up = r - 1; up >= 0; up--) {
            let upCol = 0;
            let found = false;
            for (const upCell of matrix[up]) {
              if (upCol === col && !upCell.skip) {
                upCell.rowspan += 1;
                found = true;
                break;
              }
              upCol += upCell.colspan;
            }
            if (found) break;
          }
        }
        col += cell.colspan;
      }
    }

    const rowsHtml = matrix
      .map((row) => {
        const cellsHtml = row
          .filter((c) => !c.skip)
          .map((c) => {
            const tag = c.isHeader ? 'th' : 'td';
            const attrs: string[] = [];
            if (c.colspan > 1) attrs.push(`colspan="${c.colspan}"`);
            if (c.rowspan > 1) attrs.push(`rowspan="${c.rowspan}"`);
            if (c.bgHex) attrs.push(`style="background-color: ${c.bgHex}"`);
            return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>${c.html}</${tag}>`;
          })
          .join('');
        return `<tr>${cellsHtml}</tr>`;
      })
      .join('');

    return `<table><tbody>${rowsHtml}</tbody></table>`;
  };

  const bodyMatch = docXml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : docXml;

  const htmlParts: string[] = [];
  let activeListKind: 'ul' | 'ol' | null = null;
  const closeListIfOpen = () => {
    if (activeListKind) {
      htmlParts.push(`</${activeListKind}>`);
      activeListKind = null;
    }
  };

  const tblSplitRegex = /(<w:tbl\b[\s\S]*?<\/w:tbl>)/gi;
  const segments = bodyContent.split(tblSplitRegex);

  for (const seg of segments) {
    if (!seg.trim()) continue;
    if (/^<w:tbl\b/i.test(seg.trim())) {
      closeListIfOpen();
      const tblHtml = await convertTableXmlToHtml(seg);
      if (tblHtml) htmlParts.push(tblHtml);
    } else {
      const pMatches = seg.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
      for (const pXml of pMatches) {
        const pRes = await convertParagraphXmlToHtml(pXml);
        if (pRes.hasPageBreakBefore) {
          closeListIfOpen();
          htmlParts.push('<hr data-word-page-break="true" />');
        }
        if (pRes.listKind) {
          if (activeListKind !== pRes.listKind) {
            closeListIfOpen();
            activeListKind = pRes.listKind;
            htmlParts.push(`<${activeListKind}>`);
          }
          htmlParts.push(pRes.html);
        } else {
          closeListIfOpen();
          if (pRes.html) htmlParts.push(pRes.html);
        }
        if (pRes.hasPageBreakAfter) {
          closeListIfOpen();
          htmlParts.push('<hr data-word-page-break="true" />');
        }
      }
    }
  }
  closeListIfOpen();

  const finalHtml = sanitizeRichHtml(htmlParts.join('') || '<p></p>');

  return {
    title: baseTitle,
    htmlContent: finalHtml,
    headerText,
    footerText,
    pageSetup: {
      ...pageSetup,
      headerText,
      footerText,
    },
    extractedImagesCount,
  };
}

/**
 * Unzips a real binary `.docx` ArrayBuffer (or parses `.doc`/`.html`/`.txt` fallback),
 * extracting top-level tables (`<w:tbl>`) and paragraphs (`<w:p>`) into editable Word custom blocks
 * for Report Card template mode.
 */
export async function parseDocxArrayBufferToWordBlocks(
  buffer: ArrayBuffer,
  fileName: string = 'document.docx'
): Promise<WordCustomElementBlock[]> {
  const uid = Date.now().toString(36);
  const bytes = new Uint8Array(buffer);
  const isZipMagic = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (!isZipMagic) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const raw = decoder.decode(buffer);
    const cleanText = stripTagsToPlain(
      raw.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')
    )
      .replace(/[^\x20-\x7E\u0900-\u097F\r\n]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 4800);
    return [
      {
        id: `docx-txt-${uid}`,
        kind: 'text',
        page: 1,
        placement: 'afterRemarksTable',
        title: `Imported Document (${fileName})`,
        contentTemplate:
          cleanText ||
          `Imported from ${fileName}. Click to edit text or insert {{Student_Name}} fields.`,
        borderStyle: 'single',
        borderColor: '#CBD5E1',
        alignment: 'left',
        bold: false,
        backgroundColor: '#FFFFFF',
        paddingSize: 'normal',
        widthPercent: 100,
        layoutMode: 'flow',
      },
    ];
  }

  const zip = await JSZip.loadAsync(buffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Selected archive does not contain word/document.xml');
  }
  const xml = await docEntry.async('string');
  const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : xml;

  const blocks: WordCustomElementBlock[] = [];
  const paragraphLinesBuffer: string[] = [];

  const flushParagraphBuffer = () => {
    const joined = paragraphLinesBuffer.join('\n').trim();
    paragraphLinesBuffer.length = 0;
    if (!joined) return;
    blocks.push({
      id: `docx-p-${uid}-${blocks.length + 1}`,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      title: blocks.length === 0 ? `Imported (${fileName})` : '',
      contentTemplate: joined.slice(0, 4800),
      borderStyle: 'single',
      borderColor: '#CBD5E1',
      alignment: 'left',
      bold: false,
      backgroundColor: '#FFFFFF',
      paddingSize: 'normal',
      widthPercent: 100,
      layoutMode: 'flow',
    });
  };

  const tblSplitRegex = /(<w:tbl\b[\s\S]*?<\/w:tbl>)/gi;
  const segments = bodyContent.split(tblSplitRegex);

  for (const seg of segments) {
    if (!seg.trim()) continue;
    if (/^<w:tbl\b/i.test(seg.trim())) {
      flushParagraphBuffer();
      const rowMatches = seg.match(/<w:tr\b[\s\S]*?<\/w:tr>/gi) || [];
      const tableRows: Array<{ id: string; cells: string[] }> = [];
      rowMatches.slice(0, 60).forEach((trXml, rIdx) => {
        const cellMatches = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/gi) || [];
        const cells = cellMatches.slice(0, 16).map((tcXml) => {
          const pMatches = tcXml.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
          return pMatches.map(extractTextFromWordParagraphXml).filter(Boolean).join(' ') || '';
        });
        if (cells.length > 0) {
          tableRows.push({ id: `docx-tr-${rIdx}`, cells });
        }
      });
      if (tableRows.length > 0) {
        const maxCols = Math.max(...tableRows.map((r) => r.cells.length));
        const normalizedRows = tableRows.map((r) => ({
          ...r,
          cells: Array.from({ length: maxCols }, (_, i) => r.cells[i] || ''),
        }));
        blocks.push({
          id: `docx-tbl-${uid}-${blocks.length + 1}`,
          kind: 'table',
          page: 1,
          placement: 'afterRemarksTable',
          title: `Imported Table (${fileName})`,
          contentTemplate: '',
          borderStyle: 'single',
          borderColor: '#334155',
          backgroundColor: '#FFFFFF',
          tableHeaderShading: '#EFF6FF',
          tableHeaderTextColor: '#1E293B',
          paddingSize: 'normal',
          widthPercent: 100,
          layoutMode: 'flow',
          tableRows: normalizedRows,
        });
      }
    } else {
      const pMatches = seg.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
      for (const pXml of pMatches) {
        const txt = extractTextFromWordParagraphXml(pXml);
        if (txt) paragraphLinesBuffer.push(txt);
      }
    }
  }
  flushParagraphBuffer();

  if (blocks.length === 0) {
    blocks.push({
      id: `docx-empty-${uid}`,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      title: `Imported Document (${fileName})`,
      contentTemplate: 'Imported .docx file contained no readable paragraphs.',
      borderStyle: 'single',
      borderColor: '#CBD5E1',
      alignment: 'left',
      bold: false,
      backgroundColor: '#FFFFFF',
      paddingSize: 'normal',
      widthPercent: 100,
      layoutMode: 'flow',
    });
  }

  return blocks;
}
