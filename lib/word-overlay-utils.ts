import type {
  ReportCardTemplateConfig,
  WordCustomElementBlock,
  WordTextWrapMode,
} from '@/lib/report-card-template';
import { stripRichHtmlToPlainText } from '@/lib/studio-pro-engine';

export interface WordTemplateMatchResult {
  matchCount: number;
  nextTemplate: ReportCardTemplateConfig;
}

export const WORD_WRAP_OPTIONS: Array<{
  id: WordTextWrapMode;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  { id: 'inline', label: 'In Line with Text', shortLabel: 'In Line', desc: 'Stays inline inside document flow' },
  { id: 'square-left', label: 'Square (Float Left)', shortLabel: 'Square Left', desc: 'Text wraps neatly on the right' },
  { id: 'square-right', label: 'Square (Float Right)', shortLabel: 'Square Right', desc: 'Text wraps neatly on the left' },
  { id: 'top-bottom', label: 'Top and Bottom', shortLabel: 'Top & Bottom', desc: 'Separates text above and below' },
  { id: 'behind-text', label: 'Behind Text', shortLabel: 'Behind Text', desc: 'Free drag anywhere behind text' },
  { id: 'in-front-of-text', label: 'In Front of Text', shortLabel: 'In Front', desc: 'Free drag anywhere over text' },
];

const escapeRegExp = (str: string): string => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const countWordsInText = (value: string | undefined | null): number => {
  if (!value) return 0;
  const plain = value.includes('<') ? stripRichHtmlToPlainText(value) : value;
  return plain
    .replace(/\{\{[^}]+\}\}/g, ' token ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
};

export function countTemplateWords(template: ReportCardTemplateConfig): number {
  let total =
    countWordsInText(template.pageSetup?.headerText) +
    countWordsInText(template.pageSetup?.footerText);

  if (template.pageSetup?.documentFlowMode === 'continuous-word') {
    return total + countWordsInText(template.pageSetup.continuousDocumentHtml);
  }

  const sh = template.schoolHeader;
  const tb = template.titleBlock;
  const sr = template.summaryAndRemarks;
  const p2 = template.page2;

  for (const field of [
    sh?.schoolName,
    sh?.affiliationLine,
    sh?.addressLine,
    sh?.emailLine,
    tb?.reportTitle,
    tb?.examHeadingTemplate,
    tb?.subtitleText,
    sr?.remarksLabel,
    sr?.customParagraphBeforeTables,
    sr?.customParagraphAfterTables,
    p2?.gradingTableTitle,
    p2?.customNoteParagraph,
    p2?.leftSignatureTop,
    p2?.centerSignatureTop,
    p2?.rightSignatureTop,
  ]) {
    total += countWordsInText(field);
  }

  for (const blk of template.customBlocks || []) {
    total += countWordsInText(blk.title) + countWordsInText(blk.richHtml || blk.contentTemplate);
    if (blk.tableRows) {
      for (const row of blk.tableRows) {
        for (const cell of row.cells) total += countWordsInText(cell);
      }
    }
  }
  return total;
}

export function findAndReplaceInTemplate(
  template: ReportCardTemplateConfig,
  query: string,
  replacement: string,
  caseSensitive = false
): WordTemplateMatchResult {
  if (!query) return { matchCount: 0, nextTemplate: template };
  const rx = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi');
  let matchCount = 0;

  const replaceStr = (val: string | undefined): string => {
    if (!val) return val ?? '';
    const matches = val.match(rx);
    if (!matches) return val;
    matchCount += matches.length;
    return val.replace(rx, replacement);
  };

  const replaceHtmlTextNodes = (html: string | undefined): string | undefined => {
    if (!html) return html;
    return html.replace(/(>|^)([^<]+)(<|$)/g, (_full, open, text, close) => {
      const m = text.match(rx);
      if (m) matchCount += m.length;
      return `${open}${text.replace(rx, replacement)}${close}`;
    });
  };

  const nextCustomBlocks: WordCustomElementBlock[] = (template.customBlocks || []).map((blk) => ({
    ...blk,
    title: blk.title ? replaceStr(blk.title) : blk.title,
    contentTemplate: blk.contentTemplate ? replaceStr(blk.contentTemplate) : blk.contentTemplate,
    richHtml: blk.richHtml ? replaceHtmlTextNodes(blk.richHtml) : blk.richHtml,
    tableRows: blk.tableRows
      ? blk.tableRows.map((row) => ({ ...row, cells: row.cells.map((cell) => replaceStr(cell)) }))
      : blk.tableRows,
    tableCellMeta: blk.tableCellMeta
      ? Object.fromEntries(
          Object.entries(blk.tableCellMeta).map(([k, meta]) => [
            k,
            meta.richHtml ? { ...meta, richHtml: replaceHtmlTextNodes(meta.richHtml) } : meta,
          ])
        )
      : blk.tableCellMeta,
  }));

  const nextPageSetup = {
    ...template.pageSetup,
    headerText: replaceStr(template.pageSetup.headerText),
    headerRichHtml: replaceHtmlTextNodes(template.pageSetup.headerRichHtml),
    footerText: replaceStr(template.pageSetup.footerText),
    footerRichHtml: replaceHtmlTextNodes(template.pageSetup.footerRichHtml),
    continuousDocumentHtml: replaceHtmlTextNodes(template.pageSetup.continuousDocumentHtml),
  };

  if (template.pageSetup?.documentFlowMode === 'continuous-word') {
    return {
      matchCount,
      nextTemplate: { ...template, pageSetup: nextPageSetup, customBlocks: nextCustomBlocks },
    };
  }

  return {
    matchCount,
    nextTemplate: {
      ...template,
      schoolHeader: {
        ...template.schoolHeader,
        schoolName: replaceStr(template.schoolHeader.schoolName),
        affiliationLine: replaceStr(template.schoolHeader.affiliationLine),
        addressLine: replaceStr(template.schoolHeader.addressLine),
        emailLine: replaceStr(template.schoolHeader.emailLine),
      },
      titleBlock: {
        ...template.titleBlock,
        reportTitle: replaceStr(template.titleBlock.reportTitle),
        examHeadingTemplate: replaceStr(template.titleBlock.examHeadingTemplate),
        subtitleText: replaceStr(template.titleBlock.subtitleText),
      },
      pageSetup: nextPageSetup,
      summaryAndRemarks: {
        ...template.summaryAndRemarks,
        remarksLabel: replaceStr(template.summaryAndRemarks.remarksLabel),
        customParagraphBeforeTables: replaceStr(template.summaryAndRemarks.customParagraphBeforeTables),
        customParagraphAfterTables: replaceStr(template.summaryAndRemarks.customParagraphAfterTables),
      },
      page2: {
        ...template.page2,
        gradingTableTitle: replaceStr(template.page2.gradingTableTitle),
        customNoteParagraph: replaceStr(template.page2.customNoteParagraph),
        leftSignatureTop: replaceStr(template.page2.leftSignatureTop),
        leftSignatureBottom: replaceStr(template.page2.leftSignatureBottom),
        centerSignatureTop: replaceStr(template.page2.centerSignatureTop),
        centerSignatureBottom: replaceStr(template.page2.centerSignatureBottom),
        rightSignatureTop: replaceStr(template.page2.rightSignatureTop),
        rightSignatureBottom: replaceStr(template.page2.rightSignatureBottom),
      },
      customBlocks: nextCustomBlocks,
    },
  };
}

export function buildHtmlTableFromTsv(rawTsv: string): string | null {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = rawTsv
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => line.split('\t'));
  if (rows.length === 0) return null;
  const maxCols = Math.max(...rows.map((r) => r.length));
  if (maxCols < 2 && rows.length < 2) return null;
  const bodyRows = rows
    .slice(0, 60)
    .map((cols, rIdx) => {
      const cells = Array.from({ length: maxCols }, (_, cIdx) => {
        const tag = rIdx === 0 ? 'th' : 'td';
        return `<${tag}><p>${esc((cols[cIdx] ?? '').trim())}</p></${tag}>`;
      }).join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  return `<table><tbody>${bodyRows}</tbody></table>`;
}

