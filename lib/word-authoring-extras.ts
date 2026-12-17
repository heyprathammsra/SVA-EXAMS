import type {
  ReportCardTemplateConfig,
  WordCustomElementBlock,
  WordCustomStyleDefinition,
  WordIndexEntry,
} from './report-card-template';
import type { CanvaImageCropSettings } from './studio-pro-engine';

// ============================================================================
// 1. Canonical MS Word 365 Built-In Style Gallery (13 Official Styles)
// ============================================================================

export const BUILTIN_WORD_STYLES: WordCustomStyleDefinition[] = [
  {
    id: 'builtin-normal',
    name: 'Normal',
    fontFamily: 'Calibri',
    fontSizePx: 11,
    textColor: '#0F172A',
    backgroundColor: 'transparent',
    bold: false,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.4,
  },
  {
    id: 'builtin-no-spacing',
    name: 'No Spacing',
    fontFamily: 'Calibri',
    fontSizePx: 11,
    textColor: '#0F172A',
    backgroundColor: 'transparent',
    bold: false,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.15,
  },
  {
    id: 'builtin-heading-1',
    name: 'Heading 1',
    fontFamily: 'Calibri Light',
    fontSizePx: 18,
    textColor: '#185ABD',
    backgroundColor: 'transparent',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.25,
  },
  {
    id: 'builtin-heading-2',
    name: 'Heading 2',
    fontFamily: 'Calibri Light',
    fontSizePx: 14,
    textColor: '#1E3A8A',
    backgroundColor: 'transparent',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.3,
  },
  {
    id: 'builtin-heading-3',
    name: 'Heading 3',
    fontFamily: 'Calibri',
    fontSizePx: 12,
    textColor: '#1F4E79',
    backgroundColor: 'transparent',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.3,
  },
  {
    id: 'builtin-title',
    name: 'Title',
    fontFamily: 'Georgia',
    fontSizePx: 22,
    textColor: '#0F172A',
    backgroundColor: 'transparent',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'center',
    lineHeight: 1.2,
  },
  {
    id: 'builtin-subtitle',
    name: 'Subtitle',
    fontFamily: 'Calibri',
    fontSizePx: 13,
    textColor: '#475569',
    backgroundColor: 'transparent',
    bold: false,
    italic: true,
    underline: false,
    alignment: 'center',
    lineHeight: 1.35,
  },
  {
    id: 'builtin-quote',
    name: 'Quote',
    fontFamily: 'Georgia',
    fontSizePx: 12,
    textColor: '#334155',
    backgroundColor: '#F8FAFC',
    bold: false,
    italic: true,
    underline: false,
    alignment: 'center',
    lineHeight: 1.5,
  },
  {
    id: 'builtin-intense-quote',
    name: 'Intense Quote',
    fontFamily: 'Georgia',
    fontSizePx: 12,
    textColor: '#185ABD',
    backgroundColor: '#EFF6FC',
    bold: true,
    italic: true,
    underline: false,
    alignment: 'center',
    lineHeight: 1.5,
  },
  {
    id: 'builtin-strong',
    name: 'Strong',
    fontFamily: 'Calibri',
    fontSizePx: 12,
    textColor: '#0F172A',
    backgroundColor: 'transparent',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'left',
    lineHeight: 1.35,
  },
  {
    id: 'builtin-emphasis',
    name: 'Emphasis',
    fontFamily: 'Calibri',
    fontSizePx: 11,
    textColor: '#334155',
    backgroundColor: 'transparent',
    bold: false,
    italic: true,
    underline: false,
    alignment: 'left',
    lineHeight: 1.35,
  },
  {
    id: 'builtin-sva-section',
    name: 'SVA Section Header',
    fontFamily: 'Montserrat',
    fontSizePx: 13,
    textColor: '#1E3A8A',
    backgroundColor: '#EFF6FF',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'center',
    lineHeight: 1.3,
  },
  {
    id: 'builtin-marathi-sub',
    name: 'Marathi Subheader',
    fontFamily: 'Noto Sans Devanagari',
    fontSizePx: 13,
    textColor: '#7C2D12',
    backgroundColor: '#FFFBEB',
    bold: true,
    italic: false,
    underline: false,
    alignment: 'center',
    lineHeight: 1.45,
  },
];

export function applyWordStyleToBlock(
  block: WordCustomElementBlock,
  style: WordCustomStyleDefinition
): WordCustomElementBlock {
  return {
    ...block,
    fontFamily: style.fontFamily,
    fontSizePx: style.fontSizePx,
    textColor: style.textColor,
    backgroundColor: style.backgroundColor ?? block.backgroundColor,
    bold: Boolean(style.bold),
    italic: Boolean(style.italic),
    underline: Boolean(style.underline),
    alignment: style.alignment || block.alignment || 'left',
    lineHeight: style.lineHeight || block.lineHeight || 1.35,
  };
}

// ============================================================================
// 2. Bilingual Date & Time Catalog (English, Marathi Devanagari, Hindi)
// ============================================================================

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function toDevanagariDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => DEVANAGARI_DIGITS[Number(d)] ?? d);
}

const MARATHI_MONTHS = [
  'जानेवारी',
  'फेब्रुवारी',
  'मार्च',
  'एप्रिल',
  'मे',
  'जून',
  'जुलै',
  'ऑगस्ट',
  'सप्टेंबर',
  'ऑक्टोबर',
  'नोव्हेंबर',
  'डिसेंबर',
];

const MARATHI_DAYS = [
  'रविवार',
  'सोमवार',
  'मंगळवार',
  'बुधवार',
  'गुरुवार',
  'शुक्रवार',
  'शनिवार',
];

const HINDI_MONTHS = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];

const HINDI_DAYS = [
  'रविवार',
  'सोमवार',
  'मंगलवार',
  'बुधवार',
  'गुरुवार',
  'शुक्रवार',
  'शनिवार',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const EN_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface WordDateTimePreset {
  id: string;
  language: 'English' | 'Marathi' | 'Hindi' | 'Dynamic Field';
  label: string;
  value: string;
}

export function getWordDateTimePresets(now: Date = new Date()): WordDateTimePreset[] {
  const dd = String(now.getDate()).padStart(2, '0');
  const d = now.getDate();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const dayIdx = now.getDay();
  const monthIdx = now.getMonth();
  const hours24 = now.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const mins = String(now.getMinutes()).padStart(2, '0');

  return [
    {
      id: 'dt-en-long',
      language: 'English',
      label: 'Long Date',
      value: `${d} ${EN_MONTHS[monthIdx]} ${yyyy}`,
    },
    {
      id: 'dt-en-full',
      language: 'English',
      label: 'Day & Full Date',
      value: `${EN_DAYS[dayIdx]}, ${d} ${EN_MONTHS[monthIdx]} ${yyyy}`,
    },
    {
      id: 'dt-en-short',
      language: 'English',
      label: 'DD/MM/YYYY',
      value: `${dd}/${mm}/${yyyy}`,
    },
    {
      id: 'dt-en-time',
      language: 'English',
      label: 'Date & Time',
      value: `${dd}/${mm}/${yyyy} ${hours12}:${mins} ${ampm}`,
    },
    {
      id: 'dt-mr-date',
      language: 'Marathi',
      label: 'मराठी दिनांक',
      value: `${toDevanagariDigits(dd)} ${MARATHI_MONTHS[monthIdx]} ${toDevanagariDigits(yyyy)}`,
    },
    {
      id: 'dt-mr-full',
      language: 'Marathi',
      label: 'वार व दिनांक (मराठी)',
      value: `${MARATHI_DAYS[dayIdx]}, ${toDevanagariDigits(dd)} ${MARATHI_MONTHS[monthIdx]} ${toDevanagariDigits(yyyy)}`,
    },
    {
      id: 'dt-hi-date',
      language: 'Hindi',
      label: 'हिंदी दिनांक',
      value: `${toDevanagariDigits(dd)} ${HINDI_MONTHS[monthIdx]} ${toDevanagariDigits(yyyy)}`,
    },
    {
      id: 'dt-hi-full',
      language: 'Hindi',
      label: 'दिन व दिनांक (हिंदी)',
      value: `${HINDI_DAYS[dayIdx]}, ${toDevanagariDigits(dd)} ${HINDI_MONTHS[monthIdx]} ${toDevanagariDigits(yyyy)}`,
    },
    {
      id: 'dt-merge-today',
      language: 'Dynamic Field',
      label: 'Auto-Updating Date Token',
      value: '{{Current_Date}}',
    },
    {
      id: 'dt-merge-session',
      language: 'Dynamic Field',
      label: 'Academic Session Token',
      value: 'Academic Session {{Session}}',
    },
  ];
}

// ============================================================================
// 3. References: Table of Figures, Cross-Reference & Alphabetical Index
// ============================================================================

export function buildTableOfFiguresBlock(
  template: ReportCardTemplateConfig,
  page: 1 | 2 = 2
): WordCustomElementBlock {
  const lines: string[] = [];
  let figNum = 1;
  let tblNum = 1;

  if (template.studentTable.visible) {
    lines.push(`Table ${tblNum++}: Student Profile & Attendance Summary ......................... 1`);
  }
  if (template.subjectsTable.visible) {
    lines.push(`Table ${tblNum++}: Scholastic Subject Marks & Grades ............................. 1`);
  }
  if (template.schoolHeader.showLogo) {
    lines.push(`Figure ${figNum++}: Saraswati Vidya Academy Official Crest ......................... 1`);
  }

  for (const blk of template.customBlocks || []) {
    const pg = blk.pageNumber || blk.page || 1;
    const label = (blk.title || blk.kind.toUpperCase()).trim().slice(0, 46);
    if (blk.kind === 'table') {
      lines.push(`Table ${tblNum++}: ${label} ..................................... ${pg}`);
    } else if (
      blk.kind === 'image' ||
      blk.kind === 'photo' ||
      blk.kind === 'chart' ||
      blk.kind === 'smartart' ||
      blk.kind === 'shape'
    ) {
      lines.push(`Figure ${figNum++}: ${label} .................................... ${pg}`);
    }
  }

  if (lines.length === 0) {
    lines.push('No figures or tables detected yet. Insert a chart, image, or table and regenerate.');
  }

  return {
    id: `tof-${Date.now().toString(36)}`,
    kind: 'text',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterRemarksTable',
    layoutMode: 'flow',
    title: 'TABLE OF FIGURES & TABLES',
    contentTemplate: lines.join('\n'),
    fontFamily: template.typography.bodyFont || 'Calibri',
    fontSizePx: 10,
    textColor: '#1E293B',
    backgroundColor: '#F8FAFC',
    borderStyle: 'single',
    borderColor: '#CBD5E1',
    borderWidthPx: 1,
    paddingSize: 'normal',
    alignment: 'left',
    lineHeight: 1.5,
  };
}

export function buildAlphabeticalIndexBlock(
  entries: WordIndexEntry[],
  page: 1 | 2 = 2
): WordCustomElementBlock {
  const sorted = [...entries].sort((a, b) =>
    a.term.localeCompare(b.term, 'en', { sensitivity: 'base' })
  );

  const lines: string[] = [];
  let currentLetter = '';
  for (const entry of sorted) {
    const letter = (entry.term.trim()[0] || '#').toUpperCase();
    if (letter !== currentLetter) {
      if (lines.length > 0) lines.push('');
      lines.push(`[ ${letter} ]`);
      currentLetter = letter;
    }
    const label = entry.subEntry ? `${entry.term} — ${entry.subEntry}` : entry.term;
    lines.push(`  ${label} ....................................... p. ${entry.pageNumber}`);
  }

  if (lines.length === 0) {
    lines.push('No index entries marked yet. Use References → Mark Entry to index key terms.');
  }

  return {
    id: `index-${Date.now().toString(36)}`,
    kind: 'text',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterRemarksTable',
    layoutMode: 'flow',
    title: 'DOCUMENT INDEX',
    contentTemplate: lines.join('\n'),
    fontFamily: 'Calibri',
    fontSizePx: 10,
    textColor: '#0F172A',
    backgroundColor: '#FFFFFF',
    borderStyle: 'single',
    borderColor: '#CBD5E1',
    borderWidthPx: 1,
    paddingSize: 'normal',
    alignment: 'left',
    columnsCount: sorted.length >= 6 ? 2 : 1,
    lineHeight: 1.45,
  };
}

export function buildCrossReferenceText(
  targetLabel: string,
  targetType: 'bookmark' | 'table' | 'figure' | 'heading',
  pageNumber: number
): string {
  const prefix =
    targetType === 'bookmark'
      ? 'Bookmark'
      : targetType === 'table'
      ? 'Table'
      : targetType === 'figure'
      ? 'Figure'
      : 'Section';
  return `(See ${prefix}: ${targetLabel}, Page ${pageNumber})`;
}

// ============================================================================
// 4. Picture Format Artistic Filter & Corrections Presets
// ============================================================================

export interface WordPictureFilterPreset {
  id: string;
  label: string;
  settings: Partial<CanvaImageCropSettings>;
}

export const WORD_PICTURE_FILTER_PRESETS: WordPictureFilterPreset[] = [
  {
    id: 'original',
    label: 'Original',
    settings: { brightness: 100, contrast: 100, grayscale: false, sepia: 0, saturate: 100 },
  },
  {
    id: 'print-crisp',
    label: 'Crisp Print',
    settings: { brightness: 105, contrast: 118, grayscale: false, sepia: 0, saturate: 110 },
  },
  {
    id: 'bw-exam',
    label: 'B&W Exam',
    settings: { brightness: 104, contrast: 122, grayscale: true, sepia: 0, saturate: 100 },
  },
  {
    id: 'archival',
    label: 'Warm Seal',
    settings: { brightness: 102, contrast: 108, grayscale: false, sepia: 45, saturate: 95 },
  },
  {
    id: 'vivid-crest',
    label: 'Vivid Crest',
    settings: { brightness: 104, contrast: 112, grayscale: false, sepia: 0, saturate: 145 },
  },
  {
    id: 'soft-wash',
    label: 'Watermark Soft',
    settings: { brightness: 125, contrast: 85, grayscale: false, sepia: 0, saturate: 75 },
  },
];

// ============================================================================
// 5. Paste Special Content Transformer
// ============================================================================

export type WordPasteSpecialMode = 'keep-source' | 'merge-formatting' | 'keep-text-only';

export function transformPastedContent(raw: string, mode: WordPasteSpecialMode): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (mode === 'keep-text-only') {
    return trimmed
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  if (mode === 'merge-formatting') {
    return trimmed
      .replace(/\sstyle="[^"]*"/gi, '')
      .replace(/\sclass="[^"]*"/gi, '')
      .trim();
  }
  return trimmed;
}

// ============================================================================
// 6. Document Version History Snapshots (Local Persistence per Template ID)
// ============================================================================

export interface WordVersionSnapshot {
  id: string;
  templateId: string;
  label: string;
  savedAtIso: string;
  savedAtDisplay: string;
  blockCount: number;
  pageCount: number;
  snapshot: ReportCardTemplateConfig;
}

const SNAPSHOT_KEY_PREFIX = 'sva_word_snapshots_v1_';

export function loadTemplateSnapshots(templateId: string): WordVersionSnapshot[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_KEY_PREFIX}${templateId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WordVersionSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function saveTemplateSnapshot(
  template: ReportCardTemplateConfig,
  label?: string
): WordVersionSnapshot[] {
  const now = new Date();
  const pageCount =
    (template.pageSetup.showPage2GradingAndSignatures ? 2 : 1) +
    (template.pageSetup.extraPages?.length || 0);
  const newSnap: WordVersionSnapshot = {
    id: `snap-${Date.now().toString(36)}`,
    templateId: template.id,
    label: (label || '').trim() || `Checkpoint · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    savedAtIso: now.toISOString(),
    savedAtDisplay: `${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    blockCount: (template.customBlocks || []).length,
    pageCount,
    snapshot: JSON.parse(JSON.stringify(template)) as ReportCardTemplateConfig,
  };
  const existing = loadTemplateSnapshots(template.id);
  const next = [newSnap, ...existing].slice(0, 12);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(`${SNAPSHOT_KEY_PREFIX}${template.id}`, JSON.stringify(next));
    } catch {
      // Gracefully keep fewer snapshots if localStorage quota is tight
      try {
        window.localStorage.setItem(
          `${SNAPSHOT_KEY_PREFIX}${template.id}`,
          JSON.stringify(next.slice(0, 4))
        );
      } catch {
        // Ignore storage quota error
      }
    }
  }
  return next;
}

export function deleteTemplateSnapshot(
  templateId: string,
  snapshotId: string
): WordVersionSnapshot[] {
  const next = loadTemplateSnapshots(templateId).filter((s) => s.id !== snapshotId);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(`${SNAPSHOT_KEY_PREFIX}${templateId}`, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

// ============================================================================
// 7. Microsoft Word 365 Keyboard Shortcuts Catalog (Help Tab)
// ============================================================================

export interface WordShortcutEntry {
  category: 'Formatting' | 'Clipboard & Document' | 'Navigation & Find' | 'Insert & Layout';
  keys: string;
  action: string;
}

export const WORD_KEYBOARD_SHORTCUTS_CATALOG: WordShortcutEntry[] = [
  { category: 'Formatting', keys: 'Ctrl + B', action: 'Toggle Bold text' },
  { category: 'Formatting', keys: 'Ctrl + I', action: 'Toggle Italic text' },
  { category: 'Formatting', keys: 'Ctrl + U', action: 'Toggle Underline' },
  { category: 'Formatting', keys: 'Ctrl + L / E / R', action: 'Align Left, Center, or Right' },
  { category: 'Formatting', keys: 'Ctrl + Shift + > / <', action: 'Grow or Shrink font size' },
  { category: 'Clipboard & Document', keys: 'Ctrl + S', action: 'Save template to SVA ERP' },
  { category: 'Clipboard & Document', keys: 'Ctrl + Z / Ctrl + Y', action: 'Undo / Redo edit' },
  { category: 'Clipboard & Document', keys: 'Ctrl + C / X / V', action: 'Copy / Cut / Paste selected block' },
  { category: 'Clipboard & Document', keys: 'Ctrl + D', action: 'Duplicate selected block' },
  { category: 'Clipboard & Document', keys: 'Ctrl + G / Ctrl+Shift+G', action: 'Group / Ungroup selected blocks' },
  { category: 'Navigation & Find', keys: 'Ctrl + F', action: 'Open Find text search' },
  { category: 'Navigation & Find', keys: 'Ctrl + H', action: 'Open Find & Replace' },
  { category: 'Navigation & Find', keys: 'Esc', action: 'Close Header & Footer editing or active modal' },
  { category: 'Navigation & Find', keys: 'Delete / Backspace', action: 'Delete selected floating or custom block' },
  { category: 'Insert & Layout', keys: 'Ctrl + K', action: 'Insert or edit Hyperlink on selected block' },
  { category: 'Insert & Layout', keys: 'Double-Click Margin', action: 'Enter Header & Footer editing mode' },
  { category: 'Insert & Layout', keys: 'Shift + Click', action: 'Multi-select blocks for align or group' },
  { category: 'Insert & Layout', keys: 'Arrow Keys', action: 'Nudge free-positioned floating block by 1mm' },
];
