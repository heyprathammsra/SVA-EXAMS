/**
 * Clipboard HTML normalizer & document metric calculator for the School ERP Word Editor.
 * Cleans Microsoft Word, Google Docs, and browser clipboard HTML while preserving
 * rich typography, headings, lists, colors, alignment, and merged tables.
 */

export interface WordDocumentStats {
  words: number;
  characters: number;
  paragraphs: number;
  tables: number;
  images: number;
  explicitPageBreaks: number;
}

const SAFE_CSS_PROPS = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'line-height',
  'vertical-align',
  'width',
]);

function filterSafeInlineStyle(rawStyle: string): string {
  const kept: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;
    if (prop.startsWith('mso-') || prop.startsWith('-webkit-') || prop.startsWith('-moz-')) {
      continue;
    }
    if (!SAFE_CSS_PROPS.has(prop)) continue;
    // Block url(...) or expression(...) in inline CSS
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;
    // Drop default black-on-transparent noise from Word
    if (prop === 'background-color' && /^(transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))$/i.test(val)) {
      continue;
    }
    kept.push(`${prop}: ${val}`);
  }
  return kept.join('; ');
}

/**
 * Normalizes pasted HTML from Microsoft Word / Google Docs / web pages into
 * clean semantic HTML ready for ProseMirror / Tiptap.
 */
export function cleanPastedWordHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let html = rawHtml;

  // 1. Strip Word conditional comments, XML islands, style/script/meta/link/title blocks
  html = html
    .replace(/<!--\[if[\s\S]*?endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<xml[\s\S]*?<\/xml>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<\/?(meta|link|title|o:p|w:[^>]+|v:[^>]+|st1:[^>]+)[^>]*>/gi, '');

  // 2. Unwrap Google Docs outer bold wrapper (<b id="docs-internal-guid-..." style="font-weight:normal;">)
  html = html.replace(
    /<b\b[^>]*id=["']docs-internal-guid-[^"']*["'][^>]*>([\s\S]*?)<\/b>/gi,
    '$1'
  );

  // 3. Convert Word manual page-break divs/spans into our canonical page break marker
  html = html.replace(
    /<(?:br|div|p|span)[^>]*style=["'][^"']*page-break-before\s*:\s*always[^"']*["'][^>]*>(?:&nbsp;|\s)*<\/(?:div|p|span)>|<br[^>]*style=["'][^"']*page-break-before\s*:\s*always[^"']*["'][^>]*\/?>/gi,
    '<hr data-word-page-break="true" />'
  );

  // 4. Strip inline event handlers and unsafe protocols
  html = html
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi, '$1="#"');

  // 5. Filter inline style attributes to safe typographic properties only
  html = html.replace(/\sstyle\s*=\s*"([^"]*)"/gi, (_m, styleVal: string) => {
    const cleaned = filterSafeInlineStyle(styleVal);
    return cleaned ? ` style="${cleaned}"` : '';
  });
  html = html.replace(/\sstyle\s*=\s*'([^']*)'/gi, (_m, styleVal: string) => {
    const cleaned = filterSafeInlineStyle(styleVal);
    return cleaned ? ` style="${cleaned}"` : '';
  });

  // 6. Remove Mso* class attributes and lang attributes that clutter ProseMirror nodes
  html = html
    .replace(/\sclass\s*=\s*(?:"[^"]*Mso[^"]*"|'[^']*Mso[^']*')/gi, '')
    .replace(/\slang\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');

  // 7. Collapse empty redundant spans
  html = html.replace(/<span\s*>([\s\S]*?)<\/span>/gi, '$1');

  return html.trim();
}

/**
 * Computes live document writing statistics from HTML content.
 */
export function computeWordDocumentStats(html: string): WordDocumentStats {
  const raw = String(html || '');
  const explicitPageBreaks = (raw.match(/data-word-page-break\s*=\s*["']true["']/gi) || []).length;
  const tables = (raw.match(/<table\b/gi) || []).length;
  const images = (raw.match(/<img\b/gi) || []).length;
  const paragraphs = Math.max(
    1,
    (raw.match(/<(?:p|h[1-6]|li|blockquote)\b/gi) || []).length
  );

  const plain = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|h[1-6]|td|th|tr|blockquote)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  const characters = plain.length;

  return {
    words,
    characters,
    paragraphs,
    tables,
    images,
    explicitPageBreaks,
  };
}
