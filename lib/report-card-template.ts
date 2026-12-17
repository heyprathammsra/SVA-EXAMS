import QRCode from 'qrcode';
import {
  computeGrade,
  ComputedStudentResult,
  ExamConfig,
  ExamInfo,
  formatPtPercentage,
  getEffectiveExamConfigForClass,
  getPtExamHeading,
  getPtSubjectDisplayName,
  getStudentPtProfile,
  isPtExam,
  REPORT_CARD_GRADING_SYSTEM,
} from './report-card-types';
import { getDefaultClassTeacherRemark, getDefaultSubjectRemark } from './remarks-utils';
import {
  sanitizeRichHtml,
  type CanvaImageCropSettings,
  type CanvaPhotoMaskId,
  type CanvaTextEffectId,
  type CanvaVectorGraphicId,
  type StudioCustomPageConfig,
  type Word24ShapePresetId,
  type WordAdvancedTableCellMeta,
  type WordChartConfig,
  type WordDocumentComment,
  type WordFootnoteEntry,
  type WordInkStroke,
  type WordSmartArtConfig,
  type WordTrackedRevision,
} from './studio-pro-engine';

export const SVA_EXAM_INFO: ExamInfo = {
  schoolName: 'Saraswati Vidya Academy',
  schoolAddress: 'Village Shilatne, Maval Dist. Pune, Maharashtra 410405',
  schoolCode: '31572',
  affiliationNo: '1131575',
  udiseNo: '2724100374',
  schoolEmail: 'principal@saraswatividya.academy',
  examName: 'Annual Examination',
  academicSession: '2025-2026',
  principalName: 'Dr. Ramesh Chandra Sharma',
  classTeacherName: 'Mrs. S. Sen',
};

export type WordBorderStyle = 'double' | 'single' | 'thick' | 'dashed' | 'none';
export type WordPageOrientation = 'portrait' | 'landscape';
export type WordPaperSize = 'A4' | 'LETTER' | 'LEGAL' | 'A5';
export type WordTextAlignment = 'left' | 'center' | 'right';
export type WordBlockTextAlignment = WordTextAlignment | 'justify';
export type WordTextTransform = 'none' | 'uppercase' | 'capitalize' | 'lowercase';
export type WordListStyle =
  | 'none'
  | 'disc'
  | 'decimal'
  | 'roman'
  | 'alpha'
  | 'devanagari-num'
  | 'devanagari-alpha';
export type WordUnderlineStyle = 'solid' | 'double' | 'dotted' | 'dashed' | 'wavy';
export type CanvaShapeType = 'rectangle' | 'rounded' | 'pill' | 'circle' | 'ribbon' | 'accent-bar';
export type WordTableDensity = 'compact' | 'normal' | 'spacious';
export type WordBlockLayoutMode = 'flow' | 'free';

export const PAPER_SIZE_SPECS: Record<
  WordPaperSize,
  { label: string; shortLabel: string; widthMm: number; heightMm: number }
> = {
  A4: { label: 'A4 (210 × 297 mm)', shortLabel: 'A4', widthMm: 210, heightMm: 297 },
  LETTER: { label: 'US Letter (216 × 279 mm)', shortLabel: 'Letter', widthMm: 215.9, heightMm: 279.4 },
  LEGAL: { label: 'US Legal (216 × 356 mm)', shortLabel: 'Legal', widthMm: 215.9, heightMm: 355.6 },
  A5: { label: 'A5 Compact (148 × 210 mm)', shortLabel: 'A5', widthMm: 148, heightMm: 210 },
};

export function getPaperDimensionsMm(pageSetup?: {
  paperSize?: WordPaperSize;
  orientation?: WordPageOrientation;
}): {
  paperSize: WordPaperSize;
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  label: string;
} {
  const sizeKey: WordPaperSize =
    pageSetup?.paperSize && pageSetup.paperSize in PAPER_SIZE_SPECS
      ? pageSetup.paperSize
      : 'A4';
  const spec = PAPER_SIZE_SPECS[sizeKey];
  const isLandscape = pageSetup?.orientation === 'landscape';
  const widthMm = isLandscape ? spec.heightMm : spec.widthMm;
  const heightMm = isLandscape ? spec.widthMm : spec.heightMm;
  const MM_TO_PX = 3.7795275591;
  return {
    paperSize: sizeKey,
    widthMm,
    heightMm,
    widthPx: Math.round(widthMm * MM_TO_PX),
    heightPx: Math.round(heightMm * MM_TO_PX),
    label: `${spec.shortLabel} ${isLandscape ? 'Landscape' : 'Portrait'} (${Math.round(widthMm)}×${Math.round(heightMm)}mm)`,
  };
}

export interface CustomFontAsset {
  id: string;
  familyName: string;
  sourceType: 'google' | 'stylesheet' | 'upload';
  cssUrl?: string;
  dataUrl?: string;
  format?: 'woff2' | 'woff' | 'truetype' | 'opentype';
  fallbackStack?: string;
}

export type WordCustomElementKind =
  | 'text'
  | 'banner'
  | 'table'
  | 'divider'
  | 'image'
  | 'photo'
  | 'qr'
  | 'shape'
  | 'chart'
  | 'smartart';

export type WordBlockHorizontalAlign =
  | 'left'
  | 'center'
  | 'right'
  | 'inline-row'
  | 'inline-3col';

export type WordTableColumnRatioPreset =
  | 'equal'
  | 'subject-wide'
  | 'label-value'
  | 'profile-4col';

export interface WordTableCellStyle {
  bold?: boolean;
  align?: WordTextAlignment;
  bgColor?: string;
  textColor?: string;
}

export type WordBlockShadow = 'none' | 'sm' | 'md';

export interface WordCustomElementBlock {
  id: string;
  kind: WordCustomElementKind;
  page: 1 | 2;
  placement: 'beforeStudentTable' | 'afterStudentTable' | 'afterSubjectsTable' | 'afterRemarksTable' | 'page2Bottom';
  title: string;
  contentTemplate: string;
  fontFamily?: string;
  fontSizePx?: number;
  textColor?: string;
  backgroundColor?: string;
  borderStyle?: WordBorderStyle;
  borderColor?: string;
  borderWidthPx?: number;
  borderRadiusPx?: number;
  shadow?: WordBlockShadow;
  zIndex?: number;
  alignment?: WordBlockTextAlignment;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  underlineStyle?: WordUnderlineStyle;
  underlineColor?: string;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  smallCaps?: boolean;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  repeatHeaderRows?: boolean;
  textTransform?: WordTextTransform;
  lineHeight?: number;
  letterSpacingPx?: number;
  opacity?: number;
  rotationDeg?: number;
  listStyle?: WordListStyle;
  shapeType?: CanvaShapeType;
  paddingSize?: WordTableDensity;
  imageUrl?: string;
  imageHeightPx?: number;
  showBannerLogo?: boolean;
  bannerLogoSizePx?: number;
  locked?: boolean;
  layoutMode?: WordBlockLayoutMode;
  wrapMode?: WordTextWrapMode;
  blockAlign?: WordBlockHorizontalAlign;
  xMm?: number;
  yMm?: number;
  widthPercent?: number;
  minHeightPx?: number;
  tableHeaderShading?: string;
  tableHeaderTextColor?: string;
  tableZebraColor?: string;
  tableColumnRatioPreset?: WordTableColumnRatioPreset;
  highlightLastRow?: boolean;
  firstRowMergedBanner?: boolean;
  cellStyles?: Record<string, WordTableCellStyle>;
  tableRows?: Array<{
    id: string;
    cells: string[];
  }>;
  // Studio Pro MS Word + Canva Pro extensions
  richHtml?: string;
  richTitleHtml?: string;
  backgroundGradient?: string;
  textEffect?: CanvaTextEffectId;
  textEffectColor?: string;
  curveAngleDeg?: number;
  vectorGraphicId?: CanvaVectorGraphicId;
  imageMask?: CanvaPhotoMaskId;
  imageCrop?: CanvaImageCropSettings;
  groupId?: string;
  pageNumber?: number;
  columnsCount?: 1 | 2 | 3;
  tableCellMeta?: Record<string, WordAdvancedTableCellMeta>;
  tableColumnWidthsPct?: number[];
  tableRowHeightsPx?: Record<string, number>;
  tabStopsMm?: number[];
  wordShapePreset?: Word24ShapePresetId;
  chartConfig?: WordChartConfig;
  smartArtConfig?: WordSmartArtConfig;
  dropCap?: 'none' | 'dropped' | 'margin';
  hyperlinkUrl?: string;
  mailMergeRule?: WordMailMergeRule;
  breakKind?: 'column-break' | 'section-next-page' | 'section-continuous' | 'page-break';
  firstLineIndentMm?: number;
}

export interface WordMailMergeRule {
  field: 'percentage' | 'grade' | 'status' | 'house';
  operator: 'gte' | 'lte' | 'eq' | 'neq' | 'contains';
  compareValue: string;
  trueText: string;
  falseText: string;
}

export interface WordCustomStyleDefinition {
  id: string;
  name: string;
  fontFamily: string;
  fontSizePx: number;
  textColor: string;
  backgroundColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  alignment?: WordBlockTextAlignment;
  lineHeight?: number;
}

export interface WordBookmarkItem {
  id: string;
  name: string;
  targetSection: string;
  pageNumber: number;
  createdAt: string;
}

export interface WordIndexEntry {
  id: string;
  term: string;
  subEntry?: string;
  pageNumber: number;
}

export type WordTextWrapMode =
  | 'inline'
  | 'square-left'
  | 'square-right'
  | 'top-bottom'
  | 'behind-text'
  | 'in-front-of-text';

export interface WordPageMargins {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

export interface WordTemplateWatermark {
  enabled: boolean;
  mode: 'crest' | 'text';
  text: string;
  opacity: number;
  sizePx: number;
  rotationDeg: number;
}

export type WordPage1SectionId = 'studentTable' | 'subjectsTable' | 'summary' | 'remarks';

export const DEFAULT_PAGE1_SECTION_ORDER: WordPage1SectionId[] = [
  'studentTable',
  'subjectsTable',
  'summary',
  'remarks',
];

export interface WordTemplateVerificationQr {
  enabled: boolean;
  placement: 'page1BottomRight' | 'page2BottomRight';
  sizePx: number;
  caption: string;
}

export type CanvaVisualLayoutStyle =
  | 'classic'
  | 'sleek-pill-bar'
  | 'minimal-duo-line'
  | 'studio-floating-card'
  | 'hero-banner'
  | 'diagonal-wave'
  | 'sidebar-accent'
  | 'executive-dark'
  | 'heritage-gold'
  | 'montessori-fun'
  | 'editorial-swiss'
  | 'ribbon-shield'
  | 'stem-tech';

export interface WordTemplatePageSetup {
  paperSize?: WordPaperSize;
  orientation: WordPageOrientation;
  margins: WordPageMargins;
  showPage2GradingAndSignatures: boolean;
  headerText: string;
  headerRichHtml?: string;
  footerText: string;
  footerRichHtml?: string;
  showPageNumbers?: boolean;
  pageBorderStyle?: WordBorderStyle;
  pageBorderColor?: string;
  pageBorderPreset?:
    | 'none'
    | 'classic-double'
    | 'certificate-gold'
    | 'royal-corner'
    | 'modern-minimal';
  canvaLayoutStyle?: CanvaVisualLayoutStyle;
  canvaSecondaryColor?: string;
  pageBackgroundTint?: string;
  pageBackgroundGradient?: string;
  columnsCount?: 1 | 2 | 3;
  extraPages?: StudioCustomPageConfig[];
  tabStopsMm?: number[];
  firstLineIndentMm?: number;
  hangingIndentMm?: number;
  rightIndentMm?: number;
  differentFirstPageHeaderFooter?: boolean;
  headerDistanceMm?: number;
  footerDistanceMm?: number;
  inkStrokes?: WordInkStroke[];
  comments?: WordDocumentComment[];
  trackChangesEnabled?: boolean;
  trackedRevisions?: WordTrackedRevision[];
  footnotes?: WordFootnoteEntry[];
  restrictEditingMode?: 'none' | 'read-only' | 'comments-only' | 'remarks-only';
  showFormattingMarks?: boolean;
  markupMode?: 'all' | 'simple' | 'none';
  lineNumbersMode?: 'none' | 'continuous' | 'restart-page';
  hyphenationMode?: 'none' | 'auto';
  highlightMergeFields?: boolean;
  darkCanvasMode?: boolean;
  pageMovementMode?: 'single' | 'side-by-side';
  printMarkup?: boolean;
  customStyles?: WordCustomStyleDefinition[];
  bookmarks?: WordBookmarkItem[];
  indexEntries?: WordIndexEntry[];
  watermark?: WordTemplateWatermark;
  sectionOrder?: WordPage1SectionId[];
  verificationQr?: WordTemplateVerificationQr;
  documentFlowMode?: 'report-card' | 'continuous-word';
  continuousDocumentHtml?: string;
}

export interface WordTemplateTypography {
  schoolNameFont: string;
  schoolNameSizePx: number;
  schoolNameColor: string;
  affiliationFont: string;
  affiliationSizePx: number;
  addressFont: string;
  addressSizePx: number;
  bodyFont: string;
  bodySizePx: number;
  subjectTableSizePx: number;
  reportTitleSizePx: number;
  examHeadingSizePx: number;
  boldTableText: boolean;
}

export interface WordTemplateSchoolHeader {
  visible?: boolean;
  showLogo: boolean;
  logoUrl: string;
  logoSizePx: number;
  logoXMm?: number;
  logoYMm?: number;
  logoWrapMode?: WordTextWrapMode;
  logoRotationDeg?: number;
  logoOpacity?: number;
  logoLocked?: boolean;
  schoolName: string;
  affiliationLine: string;
  addressLine: string;
  emailLine: string;
  showBottomRule: boolean;
  alignment: WordTextAlignment;
  showStudentPhotoBox?: boolean;
  studentPhotoLabel?: string;
  studentPhotoXMm?: number;
  studentPhotoYMm?: number;
  studentPhotoWidthPx?: number;
  studentPhotoHeightPx?: number;
  studentPhotoShape?: 'rect' | 'rounded' | 'circle' | 'oval';
  studentPhotoBorderColor?: string;
  studentPhotoBorderWidthPx?: number;
  studentPhotoRotationDeg?: number;
  studentPhotoLocked?: boolean;
  studentPhotoFit?: 'cover' | 'contain';
  letterheadPreset?:
    | 'classic'
    | 'centered-crest'
    | 'split-left-logo'
    | 'soft-accent-band'
    | 'editorial-minimal';
}

export interface WordTemplateTitleBlock {
  visible?: boolean;
  reportTitle: string;
  examHeadingTemplate: string;
  subtitleText: string;
  alignment: WordTextAlignment;
  badgeBanner?: boolean;
}

export interface WordStudentParticularCell {
  id: string;
  label: string;
  valueTemplate: string;
  visible: boolean;
}

export interface WordTemplateStudentTable {
  visible: boolean;
  borderStyle: WordBorderStyle;
  headerShading: string;
  cellDensity: WordTableDensity;
  fields: {
    rollNoLabel: string;
    rollNoTemplate: string;
    classSectionLabel: string;
    classSectionTemplate: string;
    dobLabel: string;
    dobTemplate: string;
    studentNameLabel: string;
    studentNameTemplate: string;
    fatherNameLabel: string;
    fatherNameTemplate: string;
    motherNameLabel: string;
    motherNameTemplate: string;
    houseLabel: string;
    houseTemplate: string;
    heightLabel: string;
    heightTemplate: string;
    weightLabel: string;
    weightTemplate: string;
    attendanceLabel: string;
    attendanceTemplate: string;
  };
  customExtraRows: Array<{
    id: string;
    label: string;
    valueTemplate: string;
  }>;
}

export interface WordTemplateSubjectsTable {
  visible: boolean;
  borderStyle: WordBorderStyle;
  headerShading: string;
  zebraStripeColor?: string;
  subjectNameAlign?: WordTextAlignment;
  cellDensity: WordTableDensity;
  showSlNo: boolean;
  showInternalExamBreakdown: 'auto' | 'always' | 'never';
  showMaxMarks: boolean;
  showObtainedMarks: boolean;
  showGrade: boolean;
  showRemarks: boolean;
  softGradeHighlights?: boolean;
  showPerformanceBars?: boolean;
  columnHeaders: {
    slNo: string;
    subjectName: string;
    internal: string;
    exam: string;
    maxMarks: string;
    obtainedMarks: string;
    grade: string;
    remarks: string;
  };
}

export interface WordTemplateSummaryAndRemarks {
  showSummaryTable: boolean;
  summaryBorderStyle: WordBorderStyle;
  summaryShading: string;
  totalLabel: string;
  totalValueTemplate: string;
  percentageLabel: string;
  percentageValueTemplate: string;
  gradeLabel: string;
  gradeValueTemplate: string;
  showRemarksTable: boolean;
  remarksBorderStyle: WordBorderStyle;
  remarksLabel: string;
  remarksValueTemplate: string;
  customParagraphBeforeTables: string;
  customParagraphAfterTables: string;
}

export interface WordGradingScaleRow {
  id: string;
  range: string;
  grade: string;
}

export interface WordTemplatePage2Config {
  showGradingTable: boolean;
  gradingTableTitle: string;
  rangeColumnHeader: string;
  gradeColumnHeader: string;
  gradingBorderStyle: WordBorderStyle;
  customGradingRows?: WordGradingScaleRow[];
  customNoteParagraph: string;
  showSignatures: boolean;
  leftSignatureTop: string;
  leftSignatureBottom: string;
  leftSignatureImageUrl?: string;
  centerSignatureTop: string;
  centerSignatureBottom: string;
  centerSignatureImageUrl?: string;
  rightSignatureTop: string;
  rightSignatureBottom: string;
  rightSignatureImageUrl?: string;
}

export interface WordCumulativeExamTerm {
  examId: string;
  label: string;
  weightPercent: number;
}

export interface WordTemplateCumulativeConfig {
  enabled: boolean;
  terms: WordCumulativeExamTerm[];
  showWeightedFinalColumn: boolean;
  showPromotionLine: boolean;
  promotionTemplate: string;
}

export type OfficialExactReportCardLayout = 'sva-sa-book' | 'sva-pt-card';

export interface ReportCardTemplateConfig {
  id: string;
  name: string;
  description: string;
  basedOnPreset: 'official-sva' | 'official-pt' | 'official-sa' | 'custom';
  officialExactLayout?: OfficialExactReportCardLayout;
  updatedAt: number;
  pageSetup: WordTemplatePageSetup;
  typography: WordTemplateTypography;
  schoolHeader: WordTemplateSchoolHeader;
  titleBlock: WordTemplateTitleBlock;
  studentTable: WordTemplateStudentTable;
  subjectsTable: WordTemplateSubjectsTable;
  summaryAndRemarks: WordTemplateSummaryAndRemarks;
  page2: WordTemplatePage2Config;
  cumulative?: WordTemplateCumulativeConfig;
  customFonts?: CustomFontAsset[];
  customBlocks?: WordCustomElementBlock[];
}

export type ExamTemplateAssignmentMap = Record<string, string>;

export interface MailMergeFieldDefinition {
  token: string;
  label: string;
  category: 'Student Profile' | 'Exam & Result' | 'Subject Scores' | 'School Identity';
  sampleValue: string;
  description: string;
}

export const OFFICIAL_TEMPLATE_ID = 'builtin-official';
export const DEFAULT_CUSTOM_PT_TEMPLATE_ID = 'sva-official-pt-word';
export const DEFAULT_CUSTOM_SA_TEMPLATE_ID = 'sva-official-sa-word';

export type CuratedFontCategory =
  | 'Office Classic'
  | 'Sans-Serif'
  | 'Serif'
  | 'Display'
  | 'Handwriting & Script'
  | 'Monospace'
  | 'Hindi & Marathi (Devanagari)';

export interface CuratedWebFontPreset {
  familyName: string;
  category: CuratedFontCategory;
  cssUrl: string;
  fontStack: string;
  script?: 'latin' | 'devanagari';
}

export function buildGoogleFontCssUrl(familyName: string): string {
  const clean = familyName.trim().replace(/\s+/g, '+');
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean).replace(/%2B/g, '+')}:wght@400;600;700;800&display=swap`;
}

const SYSTEM_ONLY_FONT_FAMILIES = new Set<string>([
  'Calibri',
  'Calibri Light',
  'Aptos',
  'Aptos Display',
  'Aptos Serif',
  'Cambria',
  'Times New Roman',
  'Arial',
  'Arial Black',
  'Arial Narrow',
  'Rockwell Extra Bold',
  'Rockwell',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Georgia',
  'Garamond',
  'Century Gothic',
  'Segoe UI',
  'Baskerville',
  'Book Antiqua',
  'Palatino Linotype',
  'Century Schoolbook',
  'Franklin Gothic Medium',
  'Gill Sans MT',
  'Candara',
  'Corbel',
  'Constantia',
  'Impact',
  'Copperplate Gothic Bold',
  'Haettenschweiler',
  'Comic Sans MS',
  'Brush Script MT',
  'Lucida Handwriting',
  'Consolas',
  'Courier New',
  'Lucida Console',
  'Mangal',
  'Nirmala UI',
  'Aparajita',
  'Kokila',
  'Utsaah',
  'Sanskrit Text',
  'Shivaji01',
  'Kruti Dev 010',
]);

function makeFontPreset(
  familyName: string,
  category: CuratedFontCategory,
  fallback: string,
  script: 'latin' | 'devanagari' = 'latin'
): CuratedWebFontPreset {
  const isSystem = SYSTEM_ONLY_FONT_FAMILIES.has(familyName);
  return {
    familyName,
    category,
    cssUrl: isSystem ? '' : buildGoogleFontCssUrl(familyName),
    fontStack: `'${familyName}', ${fallback}`,
    script,
  };
}

/**
 * Master 120-Font Catalog:
 * - 100 Most-Used English Fonts (Office Classics, Academic Serifs, Corporate Sans-Serifs, Display & Certificate, Handwriting & Script, Monospace)
 * - 20 Most-Used Hindi & Marathi (Devanagari) Fonts
 */
export const CURATED_GOOGLE_WEBFONTS: CuratedWebFontPreset[] = [
  // =========================================================================
  // PART A: 20 MOST-USED HINDI & MARATHI (DEVANAGARI) FONTS (1–20)
  // =========================================================================
  makeFontPreset('Noto Sans Devanagari', 'Hindi & Marathi (Devanagari)', "'Mangal', 'Nirmala UI', sans-serif", 'devanagari'),
  makeFontPreset('Noto Serif Devanagari', 'Hindi & Marathi (Devanagari)', "'Kokila', 'Mangal', serif", 'devanagari'),
  makeFontPreset('Tiro Devanagari Marathi', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', 'Mangal', serif", 'devanagari'),
  makeFontPreset('Tiro Devanagari Hindi', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', 'Mangal', serif", 'devanagari'),
  makeFontPreset('Mukta', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', 'Nirmala UI', sans-serif", 'devanagari'),
  makeFontPreset('Hind', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', 'Nirmala UI', sans-serif", 'devanagari'),
  makeFontPreset('Kalam', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', cursive", 'devanagari'),
  makeFontPreset('Karma', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', serif", 'devanagari'),
  makeFontPreset('Rajdhani', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', sans-serif", 'devanagari'),
  makeFontPreset('Khand', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', sans-serif", 'devanagari'),
  makeFontPreset('Teko', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', sans-serif", 'devanagari'),
  makeFontPreset('Rozha One', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', serif", 'devanagari'),
  makeFontPreset('Yatra One', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', display", 'devanagari'),
  makeFontPreset('Martel', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', serif", 'devanagari'),
  makeFontPreset('Eczar', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', serif", 'devanagari'),
  makeFontPreset('Sahitya', 'Hindi & Marathi (Devanagari)', "'Noto Serif Devanagari', serif", 'devanagari'),
  makeFontPreset('Arya', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', sans-serif", 'devanagari'),
  makeFontPreset('Baloo 2', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', sans-serif", 'devanagari'),
  makeFontPreset('Modak', 'Hindi & Marathi (Devanagari)', "'Noto Sans Devanagari', display", 'devanagari'),
  makeFontPreset('Mangal', 'Hindi & Marathi (Devanagari)', "'Nirmala UI', 'Noto Sans Devanagari', sans-serif", 'devanagari'),

  // =========================================================================
  // PART B: 100 MOST-USED ENGLISH FONTS (1–100)
  // =========================================================================
  // 1. SVA Official & Microsoft Office Core Classics (1–20)
  makeFontPreset('Calibri', 'Office Classic', "'Aptos', 'Segoe UI', sans-serif"),
  makeFontPreset('Calibri Light', 'Office Classic', "'Calibri', 'Aptos', sans-serif"),
  makeFontPreset('Aptos', 'Office Classic', "'Calibri', 'Segoe UI', sans-serif"),
  makeFontPreset('Aptos Display', 'Office Classic', "'Aptos', 'Calibri', sans-serif"),
  makeFontPreset('Aptos Serif', 'Office Classic', "'Cambria', Georgia, serif"),
  makeFontPreset('Cambria', 'Office Classic', "Georgia, 'Times New Roman', serif"),
  makeFontPreset('Times New Roman', 'Office Classic', 'Times, Georgia, serif'),
  makeFontPreset('Arial', 'Office Classic', 'Helvetica, sans-serif'),
  makeFontPreset('Arial Black', 'Office Classic', "'Arial', sans-serif"),
  makeFontPreset('Arial Narrow', 'Office Classic', "'Arial', sans-serif"),
  makeFontPreset('Rockwell Extra Bold', 'Office Classic', "'Rockwell', Georgia, serif"),
  makeFontPreset('Rockwell', 'Office Classic', 'Georgia, serif'),
  makeFontPreset('Montserrat', 'Office Classic', "'Aptos', 'Calibri', sans-serif"),
  makeFontPreset('Verdana', 'Office Classic', 'Geneva, sans-serif'),
  makeFontPreset('Tahoma', 'Office Classic', 'Geneva, sans-serif'),
  makeFontPreset('Trebuchet MS', 'Office Classic', 'Helvetica, sans-serif'),
  makeFontPreset('Georgia', 'Office Classic', "'Times New Roman', serif"),
  makeFontPreset('Garamond', 'Office Classic', 'Georgia, serif'),
  makeFontPreset('Century Gothic', 'Office Classic', "'Poppins', sans-serif"),
  makeFontPreset('Segoe UI', 'Office Classic', "'Calibri', sans-serif"),

  // 2. Classic Editorial & Academic Serifs (21–43)
  makeFontPreset('Baskerville', 'Serif', 'Georgia, serif'),
  makeFontPreset('Libre Baskerville', 'Serif', 'Georgia, serif'),
  makeFontPreset('Book Antiqua', 'Serif', 'Palatino, Georgia, serif'),
  makeFontPreset('Palatino Linotype', 'Serif', "'Book Antiqua', Georgia, serif"),
  makeFontPreset('Century Schoolbook', 'Serif', 'Georgia, serif'),
  makeFontPreset('Merriweather', 'Serif', 'Georgia, serif'),
  makeFontPreset('Playfair Display', 'Serif', 'Georgia, serif'),
  makeFontPreset('Lora', 'Serif', 'Georgia, serif'),
  makeFontPreset('PT Serif', 'Serif', 'Georgia, serif'),
  makeFontPreset('Source Serif 4', 'Serif', 'Georgia, serif'),
  makeFontPreset('Crimson Text', 'Serif', 'Georgia, serif'),
  makeFontPreset('Crimson Pro', 'Serif', 'Georgia, serif'),
  makeFontPreset('EB Garamond', 'Serif', 'Garamond, Georgia, serif'),
  makeFontPreset('Cormorant Garamond', 'Serif', 'Garamond, Georgia, serif'),
  makeFontPreset('Bodoni Moda', 'Serif', 'Georgia, serif'),
  makeFontPreset('Fraunces', 'Serif', 'Georgia, serif'),
  makeFontPreset('Spectral', 'Serif', 'Georgia, serif'),
  makeFontPreset('Vollkorn', 'Serif', 'Georgia, serif'),
  makeFontPreset('Alegreya', 'Serif', 'Georgia, serif'),
  makeFontPreset('Domine', 'Serif', 'Georgia, serif'),
  makeFontPreset('Bitter', 'Serif', 'Georgia, serif'),
  makeFontPreset('Arvo', 'Serif', 'Georgia, serif'),
  makeFontPreset('Zilla Slab', 'Serif', 'Georgia, serif'),

  // 3. Modern Corporate & UI Sans-Serifs (44–72)
  makeFontPreset('Franklin Gothic Medium', 'Sans-Serif', "'Arial', sans-serif"),
  makeFontPreset('Gill Sans MT', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Candara', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Corbel', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Constantia', 'Serif', 'Georgia, serif'),
  makeFontPreset('Poppins', 'Sans-Serif', "'Aptos', sans-serif"),
  makeFontPreset('Open Sans', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Lato', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Raleway', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Nunito', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Nunito Sans', 'Sans-Serif', "'Calibri', sans-serif"),
  makeFontPreset('Ubuntu', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Rubik', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Work Sans', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Fira Sans', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Quicksand', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Mulish', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Josefin Sans', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Cabin', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Karla', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Barlow', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Barlow Condensed', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('DM Sans', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Plus Jakarta Sans', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Manrope', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Outfit', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Urbanist', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Lexend', 'Sans-Serif', 'sans-serif'),
  makeFontPreset('Public Sans', 'Sans-Serif', 'sans-serif'),

  // 4. Display, Headlines, Certificates & Posters (73–85)
  makeFontPreset('Impact', 'Display', "'Arial Black', sans-serif"),
  makeFontPreset('Copperplate Gothic Bold', 'Display', 'Georgia, serif'),
  makeFontPreset('Haettenschweiler', 'Display', "'Impact', sans-serif"),
  makeFontPreset('Oswald', 'Display', "'Arial Narrow', sans-serif"),
  makeFontPreset('Bebas Neue', 'Display', "'Impact', sans-serif"),
  makeFontPreset('Anton', 'Display', "'Impact', sans-serif"),
  makeFontPreset('Archivo Black', 'Display', "'Arial Black', sans-serif"),
  makeFontPreset('Righteous', 'Display', 'sans-serif'),
  makeFontPreset('Cinzel', 'Display', 'Georgia, serif'),
  makeFontPreset('Cinzel Decorative', 'Display', "'Cinzel', Georgia, serif"),
  makeFontPreset('Abril Fatface', 'Display', 'Georgia, serif'),
  makeFontPreset('Alfa Slab One', 'Display', "'Rockwell', serif"),
  makeFontPreset('Comfortaa', 'Display', 'sans-serif'),

  // 5. Handwriting, Calligraphy & Signature Scripts (86–95)
  makeFontPreset('Comic Sans MS', 'Handwriting & Script', 'cursive, sans-serif'),
  makeFontPreset('Brush Script MT', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Lucida Handwriting', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Pacifico', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Dancing Script', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Great Vibes', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Sacramento', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Satisfy', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Caveat', 'Handwriting & Script', 'cursive'),
  makeFontPreset('Kaushan Script', 'Handwriting & Script', 'cursive'),

  // 6. Monospace, Tabular Marks & Technical (96–100)
  makeFontPreset('Consolas', 'Monospace', "'Courier New', monospace"),
  makeFontPreset('Courier New', 'Monospace', 'Courier, monospace'),
  makeFontPreset('JetBrains Mono', 'Monospace', "'Consolas', monospace"),
  makeFontPreset('Fira Code', 'Monospace', "'Consolas', monospace"),
  makeFontPreset('IBM Plex Mono', 'Monospace', "'Consolas', monospace"),
];

const SAFE_FONT_FORMATS = new Set(['truetype', 'opentype', 'woff', 'woff2']);

export function buildCustomFontCssRules(customFonts?: CustomFontAsset[]): string {
  if (!customFonts || customFonts.length === 0) return '';
  const imports: string[] = [];
  const faces: string[] = [];

  for (const font of customFonts) {
    if (!font || !font.familyName) continue;
    const safeFamily = font.familyName.replace(/["'\\{};<>`\r\n]/g, '').trim().slice(0, 100);
    if (!safeFamily) continue;

    if ((font.sourceType === 'google' || font.sourceType === 'stylesheet') && font.cssUrl) {
      const safeUrl = font.cssUrl.replace(/["'()<>\\{}`\r\n]/g, '').trim();
      if (safeUrl.startsWith('https://') || safeUrl.startsWith('http://')) {
        imports.push(`@import url('${safeUrl}');`);
      }
    } else if (font.sourceType === 'upload' && font.dataUrl) {
      const safeDataUrl = font.dataUrl.trim();
      const isValidFontDataUrl =
        /^data:[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(safeDataUrl);
      const isValidAssetUrl = /^\/api\/assets\/[a-zA-Z0-9_-]{8,64}$/.test(safeDataUrl);
      if (isValidFontDataUrl || isValidAssetUrl) {
        const fmt = font.format && SAFE_FONT_FORMATS.has(font.format) ? font.format : 'truetype';
        faces.push(
          `@font-face { font-family: '${safeFamily}'; src: url('${safeDataUrl}') format('${fmt}'); font-weight: 100 900; font-style: normal; font-display: swap; }`
        );
      }
    }
  }

  return [...imports, ...faces].join('\n');
}

/**
 * Collects unique Google WebFont CSS <link> URLs for every curated English + Hindi/Marathi
 * font actively referenced anywhere in the template (plus pre-selected custom fonts) so
 * preview and print sheets render genuine typography rather than system fallbacks.
 */
export function collectTemplateGoogleFontUrls(template: {
  typography: {
    schoolNameFont?: string;
    affiliationFont?: string;
    addressFont?: string;
    bodyFont?: string;
  };
  customFonts?: CustomFontAsset[];
  customBlocks?: Array<{ fontFamily?: string }>;
}): string[] {
  const urls = new Set<string>();
  const fontStrings: string[] = [
    template.typography?.schoolNameFont || '',
    template.typography?.affiliationFont || '',
    template.typography?.addressFont || '',
    template.typography?.bodyFont || '',
    ...(template.customBlocks || []).map((b) => b.fontFamily || ''),
  ];

  for (const fontAsset of template.customFonts || []) {
    if (fontAsset?.cssUrl && (fontAsset.cssUrl.startsWith('https://') || fontAsset.cssUrl.startsWith('http://'))) {
      urls.add(fontAsset.cssUrl);
    }
  }

  const combinedLower = fontStrings.join(' | ').toLowerCase();
  for (const preset of CURATED_GOOGLE_WEBFONTS) {
    if (!preset.cssUrl) continue;
    if (combinedLower.includes(preset.familyName.toLowerCase())) {
      urls.add(preset.cssUrl);
    }
  }

  return Array.from(urls);
}

export const MAIL_MERGE_FIELD_CATALOG: MailMergeFieldDefinition[] = [
  {
    token: '{{Student_Name}}',
    label: 'Student Name',
    category: 'Student Profile',
    sampleValue: 'Aayush Satish Nalawade',
    description: 'Full name of the student',
  },
  {
    token: '{{Roll_No}}',
    label: 'Roll No.',
    category: 'Student Profile',
    sampleValue: '1',
    description: 'Class roll number',
  },
  {
    token: '{{Class_Section}}',
    label: 'Class & Section',
    category: 'Student Profile',
    sampleValue: '6th - Diamond',
    description: 'Formatted class and division',
  },
  {
    token: '{{Class_Grade}}',
    label: 'Class Grade',
    category: 'Student Profile',
    sampleValue: 'Class 6',
    description: 'Class level (e.g., Class 6)',
  },
  {
    token: '{{Section}}',
    label: 'Division / Section',
    category: 'Student Profile',
    sampleValue: 'Diamond',
    description: 'Section name (e.g., Diamond)',
  },
  {
    token: '{{DOB}}',
    label: 'Date of Birth',
    category: 'Student Profile',
    sampleValue: '14-05-2014',
    description: 'Formatted Date of Birth (DD-MM-YYYY)',
  },
  {
    token: '{{Father_Name}}',
    label: "Father's Name",
    category: 'Student Profile',
    sampleValue: 'Satish Nalawade',
    description: "Student's father name",
  },
  {
    token: '{{Mother_Name}}',
    label: "Mother's Name",
    category: 'Student Profile',
    sampleValue: 'Sunita Nalawade',
    description: "Student's mother name",
  },
  {
    token: '{{House}}',
    label: 'House',
    category: 'Student Profile',
    sampleValue: 'Sinhagad',
    description: 'School house allocation (Sinhagad, Shivneri, Torna, Raigad)',
  },
  {
    token: '{{Height}}',
    label: 'Height (cm)',
    category: 'Student Profile',
    sampleValue: '148',
    description: 'Student height in cm',
  },
  {
    token: '{{Weight}}',
    label: 'Weight (kg)',
    category: 'Student Profile',
    sampleValue: '36',
    description: 'Student weight in kg',
  },
  {
    token: '{{Attendance}}',
    label: 'Attendance',
    category: 'Student Profile',
    sampleValue: '31/31',
    description: 'Student attendance ratio',
  },
  {
    token: '{{Admission_No}}',
    label: 'Admission No.',
    category: 'Student Profile',
    sampleValue: 'SVA-2026-031',
    description: 'Student admission number',
  },
  {
    token: '{{Exam_Heading}}',
    label: 'Exam Heading',
    category: 'Exam & Result',
    sampleValue: 'PERIODIC TEST - III (2025-26)',
    description: 'Uppercase official exam heading',
  },
  {
    token: '{{Exam_Code}}',
    label: 'Exam Code',
    category: 'Exam & Result',
    sampleValue: 'PT-3',
    description: 'Short exam code (e.g., PT-3, SA-1)',
  },
  {
    token: '{{Total_Obtained}}',
    label: 'Marks Obtained',
    category: 'Exam & Result',
    sampleValue: '168',
    description: 'Total marks scored across subjects',
  },
  {
    token: '{{Total_Max}}',
    label: 'Maximum Marks',
    category: 'Exam & Result',
    sampleValue: '175',
    description: 'Total maximum marks across subjects',
  },
  {
    token: '{{Total_Marks}}',
    label: 'Total Ratio (Obtained/Max)',
    category: 'Exam & Result',
    sampleValue: '168/175',
    description: 'Combined total marks string',
  },
  {
    token: '{{Percentage}}',
    label: 'Percentage',
    category: 'Exam & Result',
    sampleValue: '96.00',
    description: 'Formatted percentage value',
  },
  {
    token: '{{Grade}}',
    label: 'Overall Grade',
    category: 'Exam & Result',
    sampleValue: 'A1',
    description: 'Overall CBSE grade',
  },
  {
    token: '{{Result_Status}}',
    label: 'Result Status',
    category: 'Exam & Result',
    sampleValue: 'PASS',
    description: 'PASS / COMPARTMENT / FAIL status',
  },
  {
    token: '{{Class_Teacher_Remark}}',
    label: 'Class Teacher Remark',
    category: 'Exam & Result',
    sampleValue: 'Excellent and consistent performance with strong understanding and commendable effort.',
    description: 'Overall Class Teacher remark for the student',
  },
  {
    token: '{{Academic_Session}}',
    label: 'Academic Session',
    category: 'School Identity',
    sampleValue: '2025-26',
    description: 'Current academic session',
  },
  {
    token: '{{School_Name}}',
    label: 'School Name',
    category: 'School Identity',
    sampleValue: SVA_EXAM_INFO.schoolName,
    description: 'Official school name',
  },
  {
    token: '{{Affiliation_No}}',
    label: 'CBSE Affiliation No.',
    category: 'School Identity',
    sampleValue: SVA_EXAM_INFO.affiliationNo,
    description: 'CBSE affiliation number',
  },
  {
    token: '{{School_Code}}',
    label: 'School Code',
    category: 'School Identity',
    sampleValue: SVA_EXAM_INFO.schoolCode,
    description: 'CBSE school code',
  },
  {
    token: '{{UDISE_No}}',
    label: 'UDISE No.',
    category: 'School Identity',
    sampleValue: SVA_EXAM_INFO.udiseNo || '27250507414',
    description: 'School UDISE number',
  },
  {
    token: '{{CoScholastic_WorkEd}}',
    label: 'Work Education Grade',
    category: 'Student Profile',
    sampleValue: 'A',
    description: 'Per-student Co-Scholastic Work Education grade',
  },
  {
    token: '{{CoScholastic_Art}}',
    label: 'Art Education Grade',
    category: 'Student Profile',
    sampleValue: 'A',
    description: 'Per-student Co-Scholastic Art Education grade',
  },
  {
    token: '{{CoScholastic_PE}}',
    label: 'Health & PE Grade',
    category: 'Student Profile',
    sampleValue: 'A',
    description: 'Per-student Co-Scholastic Health & Physical Education grade',
  },
  {
    token: '{{CoScholastic_Discipline}}',
    label: 'Discipline Grade',
    category: 'Student Profile',
    sampleValue: 'A',
    description: 'Per-student Co-Scholastic Discipline & Values grade',
  },
  {
    token: '{{Promotion_Status}}',
    label: 'Promotion Status',
    category: 'Exam & Result',
    sampleValue: 'Promoted to Next Class',
    description: 'Annual promotion status derived from pass/fail result',
  },
  {
    token: '{{Verification_Code}}',
    label: 'Verification Hash',
    category: 'School Identity',
    sampleValue: 'VER-4A9F2C',
    description: 'Tamper-evident digital report card verification code',
  },
  {
    token: '{{Class_Rank}}',
    label: 'Class Rank',
    category: 'Exam & Result',
    sampleValue: '1',
    description: 'Student rank in their class section',
  },
  {
    token: '{{Subject_English_Obtained}}',
    label: 'English Marks',
    category: 'Subject Scores',
    sampleValue: '24',
    description: 'Marks obtained in English',
  },
  {
    token: '{{Subject_English_Grade}}',
    label: 'English Grade',
    category: 'Subject Scores',
    sampleValue: 'A1',
    description: 'CBSE grade in English',
  },
  {
    token: '{{Subject_Hindi_Obtained}}',
    label: 'Hindi Marks',
    category: 'Subject Scores',
    sampleValue: '23',
    description: 'Marks obtained in Hindi',
  },
  {
    token: '{{Subject_Marathi_Obtained}}',
    label: 'Marathi Marks',
    category: 'Subject Scores',
    sampleValue: '24',
    description: 'Marks obtained in Marathi',
  },
  {
    token: '{{Subject_Maths_Obtained}}',
    label: 'Maths Marks',
    category: 'Subject Scores',
    sampleValue: '25',
    description: 'Marks obtained in Mathematics',
  },
  {
    token: '{{Subject_Maths_Grade}}',
    label: 'Maths Grade',
    category: 'Subject Scores',
    sampleValue: 'A1',
    description: 'CBSE grade in Mathematics',
  },
  {
    token: '{{Subject_Science_Obtained}}',
    label: 'Science Marks',
    category: 'Subject Scores',
    sampleValue: '24',
    description: 'Marks obtained in Science',
  },
  {
    token: '{{Subject_Social_Science_Obtained}}',
    label: 'Social Science Marks',
    category: 'Subject Scores',
    sampleValue: '23',
    description: 'Marks obtained in Social Science',
  },
  {
    token: '{{Subject_Computer_Science_Obtained}}',
    label: 'Computer Science Marks',
    category: 'Subject Scores',
    sampleValue: '25',
    description: 'Marks obtained in Computer Science',
  },
];

export function createOfficialSvaReportCardTemplate(params?: {
  id?: string;
  name?: string;
  preset?: 'official-sva' | 'official-pt' | 'official-sa' | 'custom';
  officialExactLayout?: OfficialExactReportCardLayout;
  logoUrl?: string;
}): ReportCardTemplateConfig {
  const preset = params?.preset || 'official-sva';
  const id =
    params?.id ||
    (preset === 'official-pt'
      ? DEFAULT_CUSTOM_PT_TEMPLATE_ID
      : preset === 'official-sa'
      ? DEFAULT_CUSTOM_SA_TEMPLATE_ID
      : OFFICIAL_TEMPLATE_ID);

  const name =
    params?.name ||
    (preset === 'official-pt'
      ? 'Official SVA Periodic Test (PT) Template'
      : preset === 'official-sa'
      ? 'Official SVA Summative Assessment (SA) Template'
      : 'Official SVA Standard Template');

  return {
    id,
    name,
    description:
      params?.officialExactLayout === 'sva-sa-book'
        ? 'Exact 3-page Saraswati Vidya Academy Summative Assessment Report Book (SA-1 & SA-2) with centered crest cover, Baumans headings, 10-track scholastic breakdown, and Page 3 Co-Scholastic Descriptive Indicators.'
        : 'Official Saraswati Vidya Academy A4 report card layout with exact Rockwell Extra Bold, Montserrat, Calibri, and Aptos typography and crisp 2-line MS Word double borders.',
    basedOnPreset: preset,
    ...(params?.officialExactLayout ? { officialExactLayout: params.officialExactLayout } : {}),
    updatedAt: Date.now(),
    pageSetup: {
      orientation: 'portrait',
      margins: {
        topMm: 12,
        rightMm: 15,
        bottomMm: 16,
        leftMm: 15,
      },
      showPage2GradingAndSignatures: true,
      headerText: '',
      footerText: '',
      pageBorderStyle: 'none',
      pageBackgroundTint: '#FFFFFF',
      watermark: {
        enabled: false,
        mode: 'crest',
        text: '{{School_Name}}',
        opacity: 0.08,
        sizePx: 260,
        rotationDeg: -24,
      },
      sectionOrder: [...DEFAULT_PAGE1_SECTION_ORDER],
    },
    typography: {
      schoolNameFont: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
      schoolNameSizePx: 33.5,
      schoolNameColor: '#27457B',
      affiliationFont: "'Montserrat', 'Aptos', 'Calibri', sans-serif",
      affiliationSizePx: 11.25,
      addressFont: "'Calibri', 'Aptos', sans-serif",
      addressSizePx: 14.5,
      bodyFont: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
      bodySizePx: 14.5,
      subjectTableSizePx: 13.5,
      reportTitleSizePx: 15,
      examHeadingSizePx: 20,
      boldTableText: true,
    },
    schoolHeader: {
      visible: true,
      showLogo: true,
      logoUrl: params?.logoUrl || '/school_logo.png',
      logoSizePx: 54,
      schoolName: SVA_EXAM_INFO.schoolName,
      affiliationLine: `CBSE Affiliation No. ${SVA_EXAM_INFO.affiliationNo}, School Code. ${SVA_EXAM_INFO.schoolCode}, UDISE No. ${SVA_EXAM_INFO.udiseNo}`,
      addressLine: `Address: ${SVA_EXAM_INFO.schoolAddress}`,
      emailLine: SVA_EXAM_INFO.schoolEmail || 'principal@saraswatividya.academy',
      showBottomRule: true,
      alignment: 'center',
      showStudentPhotoBox: false,
      studentPhotoLabel: 'Paste Student Photo',
    },
    titleBlock: {
      visible: true,
      reportTitle: 'REPORT CARD',
      examHeadingTemplate: '{{Exam_Heading}}',
      subtitleText: '',
      alignment: 'center',
    },
    studentTable: {
      visible: true,
      borderStyle: 'double',
      headerShading: '#FFFFFF',
      cellDensity: 'normal',
      fields: {
        rollNoLabel: 'Roll No.',
        rollNoTemplate: '{{Roll_No}}',
        classSectionLabel: 'Class & Section:',
        classSectionTemplate: '{{Class_Section}}',
        dobLabel: 'DOB:',
        dobTemplate: '{{DOB}}',
        studentNameLabel: 'Name of the Student:',
        studentNameTemplate: '{{Student_Name}}',
        fatherNameLabel: 'Father’s Name:',
        fatherNameTemplate: '{{Father_Name}}',
        motherNameLabel: 'Mother’s Name:',
        motherNameTemplate: '{{Mother_Name}}',
        houseLabel: 'House:',
        houseTemplate: '{{House}}',
        heightLabel: 'Height:',
        heightTemplate: '{{Height}}',
        weightLabel: 'Weight:',
        weightTemplate: '{{Weight}}',
        attendanceLabel: 'Attendance:',
        attendanceTemplate: '{{Attendance}}',
      },
      customExtraRows: [],
    },
    subjectsTable: {
      visible: true,
      borderStyle: 'double',
      headerShading: '#FFFFFF',
      zebraStripeColor: '#FFFFFF',
      subjectNameAlign: 'center',
      cellDensity: 'normal',
      showSlNo: true,
      showInternalExamBreakdown:
        preset === 'official-pt'
          ? 'never'
          : preset === 'official-sa'
          ? 'always'
          : 'auto',
      showMaxMarks: true,
      showObtainedMarks: true,
      showGrade: true,
      showRemarks: true,
      columnHeaders: {
        slNo: 'SL. NO.',
        subjectName: 'NAME OF THE SUBJECT',
        internal: 'INTERNAL',
        exam: 'EXAM',
        maxMarks: 'MAX',
        obtainedMarks: 'OBTAINED',
        grade: 'GRADE',
        remarks: 'REMARKS',
      },
    },
    summaryAndRemarks: {
      showSummaryTable: true,
      summaryBorderStyle: 'double',
      summaryShading: '#FFFFFF',
      totalLabel: 'TOTAL:',
      totalValueTemplate: '{{Total_Marks}}',
      percentageLabel: 'PERCENTAGE:',
      percentageValueTemplate: '{{Percentage}}',
      gradeLabel: 'GRADE:',
      gradeValueTemplate: '{{Grade}}',
      showRemarksTable: true,
      remarksBorderStyle: 'double',
      remarksLabel: 'CLASS TEACHER’S REMARKS:',
      remarksValueTemplate: '{{Class_Teacher_Remark}}',
      customParagraphBeforeTables: '',
      customParagraphAfterTables: '',
    },
    page2: {
      showGradingTable: true,
      gradingTableTitle: 'Grading System',
      rangeColumnHeader: 'Range of Marks',
      gradeColumnHeader: 'Grade',
      gradingBorderStyle: 'single',
      customNoteParagraph: '',
      showSignatures: true,
      leftSignatureTop: 'Signature of',
      leftSignatureBottom: 'Class Teacher',
      centerSignatureTop: 'Signature of',
      centerSignatureBottom: 'Principal with Seal',
      rightSignatureTop: 'Signature of',
      rightSignatureBottom: 'Parent / Guardian',
    },
    customFonts: [],
    customBlocks: [],
  };
}

export function getDefaultReportCardTemplates(logoUrl?: string): ReportCardTemplateConfig[] {
  return [
    createOfficialSvaReportCardTemplate({
      id: DEFAULT_CUSTOM_PT_TEMPLATE_ID,
      name: 'SVA Official PT Report Card (PT-1 to PT-4)',
      preset: 'official-pt',
      officialExactLayout: 'sva-pt-card',
      logoUrl,
    }),
    createOfficialSvaReportCardTemplate({
      id: DEFAULT_CUSTOM_SA_TEMPLATE_ID,
      name: 'SVA Official SA Report Book (SA-1 & SA-2)',
      preset: 'official-sa',
      officialExactLayout: 'sva-sa-book',
      logoUrl,
    }),
  ];
}

export function buildMailMergeTokenMap(params: {
  result: ComputedStudentResult;
  examId: string;
  examConfig?: ExamConfig;
  examInfo?: Partial<ExamInfo>;
}): Record<string, string> {
  const { result, examId, examConfig, examInfo } = params;
  const student = result.student;
  const profile = getStudentPtProfile(student);
  const pctStr = formatPtPercentage(result.totalObtained, result.totalMax);
  const hasAnyMarks = result.subjectDetails.some(
    (s) => s.obtained !== null && s.obtained !== undefined
  );
  const resolvedRemark =
    student.customRemarks && student.customRemarks.trim().length > 0
      ? student.customRemarks.trim()
      : hasAnyMarks
      ? getDefaultClassTeacherRemark(result.percentage, result.status)
      : '';

  const examCode = examConfig?.code || examId;
  const isPt = isPtExam(examCode);
  const rawHeading = isPt
    ? getPtExamHeading(examId)
    : (examConfig?.name || getPtExamHeading(examId)).toUpperCase();

  const promotionStatus =
    result.status === 'PASS'
      ? 'Promoted to Next Class'
      : result.status === 'ABSENT'
      ? 'Result Withheld (Absent)'
      : 'Needs Improvement / Compartment';

  const verificationCode = buildReportCardVerificationPayload({
    examId,
    examInfo,
    result,
  }).code;

  const tokenMap: Record<string, string> = {
    '{{Student_Name}}': student.name || '-',
    '{{Roll_No}}': profile.rollNoDisplay,
    '{{Class_Section}}': profile.classSectionDisplay,
    '{{Class_Grade}}': student.class || '-',
    '{{Section}}': student.section || '-',
    '{{DOB}}': profile.dobDisplay,
    '{{Father_Name}}': profile.fatherNameDisplay,
    '{{Mother_Name}}': profile.motherNameDisplay,
    '{{House}}': profile.house,
    '{{Height}}': profile.height,
    '{{Weight}}': profile.weight,
    '{{Attendance}}': profile.attendance,
    '{{Admission_No}}': student.admissionNo || student.id || '-',
    '{{Exam_Heading}}': rawHeading,
    '{{Exam_Code}}': examCode,
    '{{Total_Obtained}}': String(result.totalObtained),
    '{{Total_Max}}': String(result.totalMax),
    '{{Total_Marks}}': `${result.totalObtained}/${result.totalMax}`,
    '{{Percentage}}': pctStr,
    '{{Grade}}': result.grade || '-',
    '{{Result_Status}}': result.status || 'PASS',
    '{{Class_Rank}}': result.rank ? String(result.rank) : '-',
    '{{Class_Teacher_Remark}}': resolvedRemark,
    '{{Academic_Session}}': examInfo?.academicSession || SVA_EXAM_INFO.academicSession || '2025-26',
    '{{School_Name}}': examInfo?.schoolName || SVA_EXAM_INFO.schoolName,
    '{{Affiliation_No}}': examInfo?.affiliationNo || SVA_EXAM_INFO.affiliationNo,
    '{{School_Code}}': examInfo?.schoolCode || SVA_EXAM_INFO.schoolCode,
    '{{UDISE_No}}': examInfo?.udiseNo || SVA_EXAM_INFO.udiseNo || '27250507414',
    '{{CoScholastic_WorkEd}}': student.coScholastic?.workEd?.trim() || 'A',
    '{{CoScholastic_Art}}': student.coScholastic?.artEd?.trim() || 'A',
    '{{CoScholastic_PE}}': student.coScholastic?.healthPe?.trim() || 'A',
    '{{CoScholastic_Discipline}}': student.coScholastic?.discipline?.trim() || 'A',
    '{{Promotion_Status}}': promotionStatus,
    '{{Verification_Code}}': verificationCode,
  };

  // Pre-seed standard SVA subjects so blank-canvas subject chips resolve cleanly even if not in current class
  const standardSubjectAliases = [
    'English',
    'Hindi',
    'Marathi',
    'Maths',
    'Mathematics',
    'Science',
    'Social_Science',
    'Computer_Science',
  ];
  for (const alias of standardSubjectAliases) {
    tokenMap[`{{Subject_${alias}_Obtained}}`] = '-';
    tokenMap[`{{Subject_${alias}_Max}}`] = '-';
    tokenMap[`{{Subject_${alias}_Grade}}`] = '-';
    tokenMap[`{{Subject_${alias}_Internal}}`] = '-';
    tokenMap[`{{Subject_${alias}_Exam}}`] = '-';
    tokenMap[`{{Subject_${alias}_Remark}}`] = '-';
    tokenMap[`{{Subject_${alias}_Remarks}}`] = '-';
  }

  for (let slot = 1; slot <= 15; slot++) {
    tokenMap[`{{Subject_${slot}_Name}}`] = '-';
    tokenMap[`{{Subject_${slot}_Obtained}}`] = '-';
    tokenMap[`{{Subject_${slot}_Max}}`] = '-';
    tokenMap[`{{Subject_${slot}_Grade}}`] = '-';
    tokenMap[`{{Subject_${slot}_Internal}}`] = '-';
    tokenMap[`{{Subject_${slot}_Exam}}`] = '-';
    tokenMap[`{{Subject_${slot}_Remark}}`] = '-';
    tokenMap[`{{Subject_${slot}_Remarks}}`] = '-';
  }

  result.subjectDetails.forEach((sub, idx) => {
    const safeKey = sub.name
      .trim()
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const obtStr =
      sub.obtained === 'AB'
        ? 'AB'
        : sub.obtained !== null && sub.obtained !== undefined
        ? String(sub.obtained)
        : '-';
    const maxStr = String(sub.maxMarks || 0);
    const gradeStr = sub.grade || '-';
    const autoSplitInternal =
      typeof sub.obtained === 'number' && !isPt
        ? Math.round(sub.obtained * 0.2)
        : undefined;
    const autoSplitMain =
      typeof sub.obtained === 'number' && typeof autoSplitInternal === 'number'
        ? sub.obtained - autoSplitInternal
        : undefined;
    const intStr =
      sub.internalObtained !== undefined && sub.internalObtained !== '-'
        ? String(sub.internalObtained)
        : autoSplitInternal !== undefined
        ? String(autoSplitInternal)
        : '-';
    const mainStr =
      sub.mainObtained !== undefined && sub.mainObtained !== '-'
        ? String(sub.mainObtained)
        : autoSplitMain !== undefined
        ? String(autoSplitMain)
        : obtStr;
    const remStr =
      sub.remark && sub.remark.trim()
        ? sub.remark.trim()
        : getDefaultSubjectRemark(sub.obtained, sub.maxMarks);

    const registerSubjectKey = (k: string) => {
      tokenMap[`{{Subject_${k}_Obtained}}`] = obtStr;
      tokenMap[`{{Subject_${k}_Max}}`] = maxStr;
      tokenMap[`{{Subject_${k}_Grade}}`] = gradeStr;
      tokenMap[`{{Subject_${k}_Internal}}`] = intStr;
      tokenMap[`{{Subject_${k}_Exam}}`] = mainStr;
      tokenMap[`{{Subject_${k}_Remark}}`] = remStr;
      tokenMap[`{{Subject_${k}_Remarks}}`] = remStr;
    };

    if (safeKey) {
      registerSubjectKey(safeKey);
      if (safeKey.toLowerCase() === 'maths') registerSubjectKey('Mathematics');
      if (safeKey.toLowerCase() === 'mathematics') registerSubjectKey('Maths');
      if (safeKey.toLowerCase() === 'ss') registerSubjectKey('Social_Science');
      if (safeKey.toLowerCase() === 'cs') registerSubjectKey('Computer_Science');
    }

    const pos = idx + 1;
    tokenMap[`{{Subject_${pos}_Name}}`] = sub.name;
    tokenMap[`{{Subject_${pos}_Obtained}}`] = obtStr;
    tokenMap[`{{Subject_${pos}_Max}}`] = maxStr;
    tokenMap[`{{Subject_${pos}_Grade}}`] = gradeStr;
    tokenMap[`{{Subject_${pos}_Internal}}`] = intStr;
    tokenMap[`{{Subject_${pos}_Exam}}`] = mainStr;
    tokenMap[`{{Subject_${pos}_Remark}}`] = remStr;
    tokenMap[`{{Subject_${pos}_Remarks}}`] = remStr;
  });

  return tokenMap;
}

export function resolveMailMergeText(
  templateText: string,
  tokenMap: Record<string, string>,
  mode: 'merged' | 'tags' = 'merged'
): string {
  if (!templateText) return '';
  if (mode === 'tags') return templateText;

  return templateText.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (fullMatch, innerName: string) => {
    const normalizedKey = `{{${innerName}}}`;
    if (normalizedKey in tokenMap) {
      return tokenMap[normalizedKey];
    }
    const caseInsensitiveEntry = Object.entries(tokenMap).find(
      ([k]) => k.toLowerCase() === normalizedKey.toLowerCase()
    );
    return caseInsensitiveEntry ? caseInsensitiveEntry[1] : fullMatch;
  });
}

export function getWordTableBorderClasses(borderStyle: WordBorderStyle): {
  tableClassName: string;
  cellClassName: string;
} {
  switch (borderStyle) {
    case 'double':
      return {
        tableClassName: 'rc-word-double-table',
        cellClassName: '',
      };
    case 'single':
      return {
        tableClassName: 'w-full border border-black border-collapse',
        cellClassName: 'border border-black',
      };
    case 'thick':
      return {
        tableClassName: 'w-full border-[2.5px] border-black border-collapse',
        cellClassName: 'border border-black',
      };
    case 'dashed':
      return {
        tableClassName: 'w-full border border-dashed border-black border-collapse',
        cellClassName: 'border border-dashed border-black',
      };
    case 'none':
      return {
        tableClassName: 'w-full border-collapse',
        cellClassName: 'border border-transparent',
      };
    default:
      return {
        tableClassName: 'rc-word-double-table',
        cellClassName: '',
      };
  }
}

export function getWordCellPaddingClass(density: WordTableDensity): string {
  switch (density) {
    case 'compact':
      return 'px-2 py-1';
    case 'spacious':
      return 'px-3 py-2.5';
    case 'normal':
    default:
      return 'px-2.5 py-1.5';
  }
}

export function sanitizeReportCardTemplate(raw: unknown): ReportCardTemplateConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ReportCardTemplateConfig>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  if (!id) return null;

  const fallback = createOfficialSvaReportCardTemplate({
    id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 120) : 'Custom Report Card Template',
    preset:
      obj.basedOnPreset === 'official-pt' ||
      obj.basedOnPreset === 'official-sa' ||
      obj.basedOnPreset === 'custom'
        ? obj.basedOnPreset
        : 'official-sva',
  });

  const cleanStr = (val: unknown, def: string, maxLen = 400): string => {
    if (typeof val !== 'string') return def;
    return val.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').slice(0, maxLen);
  };

  const cleanNum = (val: unknown, def: number, min: number, max: number): number => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };

  const cleanBorder = (val: unknown, def: WordBorderStyle): WordBorderStyle => {
    if (val === 'double' || val === 'single' || val === 'thick' || val === 'dashed' || val === 'none') {
      return val;
    }
    return def;
  };

  const cleanDensity = (val: unknown, def: WordTableDensity): WordTableDensity => {
    if (val === 'compact' || val === 'normal' || val === 'spacious') return val;
    return def;
  };

  const cleanAlign = (val: unknown, def: WordTextAlignment): WordTextAlignment => {
    if (val === 'left' || val === 'center' || val === 'right') return val;
    return def;
  };

  const cleanBlockAlign = (val: unknown, def: WordBlockTextAlignment): WordBlockTextAlignment => {
    if (val === 'left' || val === 'center' || val === 'right' || val === 'justify') return val;
    return def;
  };

  const extraRows = Array.isArray(obj.studentTable?.customExtraRows)
    ? obj.studentTable!.customExtraRows
        .filter((r) => r && typeof r === 'object')
        .slice(0, 8)
        .map((r, idx) => ({
          id: cleanStr(r.id, `extra-${idx}`, 40),
          label: cleanStr(r.label, 'Custom Field:', 80),
          valueTemplate: cleanStr(r.valueTemplate, '-', 200),
        }))
    : [];

  const customFonts: CustomFontAsset[] = Array.isArray(obj.customFonts)
    ? obj.customFonts
        .filter((f) => f && typeof f === 'object' && typeof f.familyName === 'string' && f.familyName.trim())
        .slice(0, 60)
        .map((f, idx) => ({
          id: cleanStr(f.id, `font-${idx}`, 60),
          familyName: cleanStr(f.familyName, 'CustomFont', 80),
          sourceType:
            f.sourceType === 'upload' || f.sourceType === 'stylesheet' ? f.sourceType : 'google',
          cssUrl: f.cssUrl ? cleanStr(f.cssUrl, '', 500) : undefined,
          dataUrl: f.dataUrl ? cleanStr(f.dataUrl, '', 600000) : undefined,
          format:
            f.format === 'woff2' || f.format === 'woff' || f.format === 'opentype'
              ? f.format
              : 'truetype',
          fallbackStack: f.fallbackStack ? cleanStr(f.fallbackStack, 'sans-serif', 120) : 'sans-serif',
        }))
    : [];

  const customBlocks: WordCustomElementBlock[] = Array.isArray(obj.customBlocks)
    ? obj.customBlocks
        .filter((b) => b && typeof b === 'object')
        .slice(0, 64)
        .map((b, idx) => ({
          id: cleanStr(b.id, `block-${idx}`, 60),
          kind:
            b.kind === 'banner' ||
            b.kind === 'table' ||
            b.kind === 'divider' ||
            b.kind === 'image' ||
            b.kind === 'photo' ||
            b.kind === 'qr' ||
            b.kind === 'shape' ||
            b.kind === 'chart' ||
            b.kind === 'smartart'
              ? b.kind
              : 'text',
          page: b.page === 2 ? 2 : 1,
          placement:
            b.placement === 'beforeStudentTable' ||
            b.placement === 'afterStudentTable' ||
            b.placement === 'afterSubjectsTable' ||
            b.placement === 'page2Bottom'
              ? b.placement
              : 'afterRemarksTable',
          title: cleanStr(b.title, '', 160),
          contentTemplate: cleanStr(b.contentTemplate, '', 1200),
          fontFamily: b.fontFamily ? cleanStr(b.fontFamily, fallback.typography.bodyFont, 140) : undefined,
          fontSizePx: b.fontSizePx ? cleanNum(b.fontSizePx, 14, 8, 56) : undefined,
          textColor: b.textColor ? cleanStr(b.textColor, '#000000', 30) : '#000000',
          backgroundColor: b.backgroundColor ? cleanStr(b.backgroundColor, '#FFFFFF', 30) : '#FFFFFF',
          borderStyle: cleanBorder(b.borderStyle, 'single'),
          borderColor:
            typeof b.borderColor === 'string' && b.borderColor.trim()
              ? cleanStr(b.borderColor, '#000000', 30)
              : undefined,
          borderWidthPx:
            typeof b.borderWidthPx === 'number' && Number.isFinite(b.borderWidthPx)
              ? cleanNum(b.borderWidthPx, 1, 0, 8)
              : undefined,
          borderRadiusPx:
            typeof b.borderRadiusPx === 'number' && Number.isFinite(b.borderRadiusPx)
              ? cleanNum(b.borderRadiusPx, 0, 0, 999)
              : undefined,
          shadow:
            b.shadow === 'sm' || b.shadow === 'md' || b.shadow === 'none'
              ? b.shadow
              : undefined,
          zIndex:
            typeof b.zIndex === 'number' && Number.isFinite(b.zIndex)
              ? Math.round(cleanNum(b.zIndex, 10, 1, 50))
              : undefined,
          alignment: cleanBlockAlign(b.alignment, 'left'),
          bold: typeof b.bold === 'boolean' ? b.bold : false,
          italic: typeof b.italic === 'boolean' ? b.italic : false,
          underline: typeof b.underline === 'boolean' ? b.underline : false,
          strikethrough: typeof b.strikethrough === 'boolean' ? b.strikethrough : undefined,
          textTransform:
            b.textTransform === 'uppercase' ||
            b.textTransform === 'capitalize' ||
            b.textTransform === 'lowercase' ||
            b.textTransform === 'none'
              ? b.textTransform
              : undefined,
          lineHeight:
            typeof b.lineHeight === 'number' && Number.isFinite(b.lineHeight)
              ? cleanNum(b.lineHeight, 1.35, 1.0, 2.5)
              : undefined,
          letterSpacingPx:
            typeof b.letterSpacingPx === 'number' && Number.isFinite(b.letterSpacingPx)
              ? cleanNum(b.letterSpacingPx, 0, -1, 10)
              : undefined,
          opacity:
            typeof b.opacity === 'number' && Number.isFinite(b.opacity)
              ? cleanNum(b.opacity, 1, 0.1, 1)
              : undefined,
          rotationDeg:
            typeof b.rotationDeg === 'number' && Number.isFinite(b.rotationDeg)
              ? Math.round(cleanNum(b.rotationDeg, 0, -180, 180))
              : undefined,
          listStyle:
            b.listStyle === 'disc' ||
            b.listStyle === 'decimal' ||
            b.listStyle === 'roman' ||
            b.listStyle === 'alpha' ||
            b.listStyle === 'devanagari-num' ||
            b.listStyle === 'devanagari-alpha' ||
            b.listStyle === 'none'
              ? b.listStyle
              : undefined,
          underlineStyle:
            b.underlineStyle === 'double' ||
            b.underlineStyle === 'dotted' ||
            b.underlineStyle === 'dashed' ||
            b.underlineStyle === 'wavy' ||
            b.underlineStyle === 'solid'
              ? b.underlineStyle
              : undefined,
          underlineColor:
            typeof b.underlineColor === 'string' && b.underlineColor.trim()
              ? cleanStr(b.underlineColor, '', 30)
              : undefined,
          doubleStrikethrough:
            typeof b.doubleStrikethrough === 'boolean' ? b.doubleStrikethrough : undefined,
          smallCaps: typeof b.smallCaps === 'boolean' ? b.smallCaps : undefined,
          spaceBeforePt:
            typeof b.spaceBeforePt === 'number' && Number.isFinite(b.spaceBeforePt)
              ? cleanNum(b.spaceBeforePt, 0, 0, 72)
              : undefined,
          spaceAfterPt:
            typeof b.spaceAfterPt === 'number' && Number.isFinite(b.spaceAfterPt)
              ? cleanNum(b.spaceAfterPt, 0, 0, 72)
              : undefined,
          flipHorizontal:
            typeof b.flipHorizontal === 'boolean' ? b.flipHorizontal : undefined,
          flipVertical: typeof b.flipVertical === 'boolean' ? b.flipVertical : undefined,
          repeatHeaderRows:
            typeof b.repeatHeaderRows === 'boolean' ? b.repeatHeaderRows : undefined,
          shapeType:
            b.shapeType === 'rectangle' ||
            b.shapeType === 'rounded' ||
            b.shapeType === 'pill' ||
            b.shapeType === 'circle' ||
            b.shapeType === 'ribbon' ||
            b.shapeType === 'accent-bar'
              ? b.shapeType
              : undefined,
          paddingSize: cleanDensity(b.paddingSize, 'normal'),
          imageUrl: b.imageUrl ? cleanStr(b.imageUrl, '', 250000) : undefined,
          imageHeightPx: b.imageHeightPx ? cleanNum(b.imageHeightPx, 72, 24, 240) : 72,
          showBannerLogo:
            typeof b.showBannerLogo === 'boolean' ? b.showBannerLogo : undefined,
          bannerLogoSizePx:
            typeof b.bannerLogoSizePx === 'number' && Number.isFinite(b.bannerLogoSizePx)
              ? cleanNum(b.bannerLogoSizePx, 44, 24, 120)
              : undefined,
          locked: typeof b.locked === 'boolean' ? b.locked : undefined,
          layoutMode: b.layoutMode === 'free' ? 'free' : 'flow',
          blockAlign:
            b.blockAlign === 'left' ||
            b.blockAlign === 'center' ||
            b.blockAlign === 'right' ||
            b.blockAlign === 'inline-row' ||
            b.blockAlign === 'inline-3col'
              ? b.blockAlign
              : undefined,
          xMm: typeof b.xMm === 'number' && Number.isFinite(b.xMm) ? cleanNum(b.xMm, 15, 0, 320) : undefined,
          yMm: typeof b.yMm === 'number' && Number.isFinite(b.yMm) ? cleanNum(b.yMm, 20, 0, 340) : undefined,
          widthPercent:
            typeof b.widthPercent === 'number' && Number.isFinite(b.widthPercent)
              ? cleanNum(b.widthPercent, 100, 10, 150)
              : undefined,
          minHeightPx:
            typeof b.minHeightPx === 'number' && Number.isFinite(b.minHeightPx)
              ? cleanNum(b.minHeightPx, 40, 20, 600)
              : undefined,
          tableHeaderShading:
            typeof b.tableHeaderShading === 'string' && b.tableHeaderShading.trim()
              ? cleanStr(b.tableHeaderShading, '#EFF6FF', 30)
              : undefined,
          tableHeaderTextColor:
            typeof b.tableHeaderTextColor === 'string' && b.tableHeaderTextColor.trim()
              ? cleanStr(b.tableHeaderTextColor, '#000000', 30)
              : undefined,
          tableZebraColor:
            typeof b.tableZebraColor === 'string' && b.tableZebraColor.trim()
              ? cleanStr(b.tableZebraColor, '#F8FAFC', 30)
              : undefined,
          tableColumnRatioPreset:
            b.tableColumnRatioPreset === 'equal' ||
            b.tableColumnRatioPreset === 'subject-wide' ||
            b.tableColumnRatioPreset === 'label-value' ||
            b.tableColumnRatioPreset === 'profile-4col'
              ? b.tableColumnRatioPreset
              : undefined,
          highlightLastRow:
            typeof b.highlightLastRow === 'boolean' ? b.highlightLastRow : undefined,
          firstRowMergedBanner:
            typeof b.firstRowMergedBanner === 'boolean' ? b.firstRowMergedBanner : undefined,
          cellStyles:
            b.cellStyles && typeof b.cellStyles === 'object' && !Array.isArray(b.cellStyles)
              ? Object.entries(b.cellStyles).reduce<Record<string, WordTableCellStyle>>(
                  (acc, [key, val]) => {
                    if (
                      /^\d{1,2}:\d{1,2}$/.test(key) &&
                      val &&
                      typeof val === 'object'
                    ) {
                      const cs: WordTableCellStyle = {};
                      if (typeof val.bold === 'boolean') cs.bold = val.bold;
                      if (
                        val.align === 'left' ||
                        val.align === 'center' ||
                        val.align === 'right'
                      ) {
                        cs.align = val.align;
                      }
                      if (typeof val.bgColor === 'string' && val.bgColor.trim()) {
                        cs.bgColor = cleanStr(val.bgColor, '#FFFFFF', 30);
                      }
                      if (typeof val.textColor === 'string' && val.textColor.trim()) {
                        cs.textColor = cleanStr(val.textColor, '#000000', 30);
                      }
                      if (Object.keys(cs).length > 0) {
                        acc[key] = cs;
                      }
                    }
                    return acc;
                  },
                  {}
                )
              : undefined,
          tableRows: Array.isArray(b.tableRows)
            ? b.tableRows.slice(0, 20).map((tr, rIdx) => ({
                id: cleanStr(tr?.id, `tr-${rIdx}`, 40),
                cells: Array.isArray(tr?.cells)
                  ? tr.cells.slice(0, 10).map((c) => cleanStr(c, '', 300))
                  : ['Column 1', 'Column 2'],
              }))
            : undefined,
          richHtml:
            typeof b.richHtml === 'string' && b.richHtml.trim()
              ? sanitizeRichHtml(b.richHtml)
              : undefined,
          richTitleHtml:
            typeof b.richTitleHtml === 'string' && b.richTitleHtml.trim()
              ? sanitizeRichHtml(b.richTitleHtml)
              : undefined,
          backgroundGradient:
            typeof b.backgroundGradient === 'string' &&
            /^(linear|radial)-gradient\(/i.test(b.backgroundGradient.trim())
              ? cleanStr(b.backgroundGradient, '', 300)
              : undefined,
          textEffect:
            b.textEffect === 'shadow' ||
            b.textEffect === 'lift' ||
            b.textEffect === 'hollow' ||
            b.textEffect === 'neon' ||
            b.textEffect === 'gradient' ||
            b.textEffect === 'splice' ||
            b.textEffect === 'none'
              ? b.textEffect
              : undefined,
          textEffectColor:
            typeof b.textEffectColor === 'string' && b.textEffectColor.trim()
              ? cleanStr(b.textEffectColor, '#1D4ED8', 30)
              : undefined,
          curveAngleDeg:
            typeof b.curveAngleDeg === 'number' && Number.isFinite(b.curveAngleDeg)
              ? cleanNum(b.curveAngleDeg, 0, -180, 180)
              : undefined,
          vectorGraphicId:
            typeof b.vectorGraphicId === 'string' && b.vectorGraphicId.trim()
              ? (cleanStr(b.vectorGraphicId, '', 40) as CanvaVectorGraphicId)
              : undefined,
          imageMask:
            b.imageMask === 'circle' ||
            b.imageMask === 'rounded' ||
            b.imageMask === 'arch' ||
            b.imageMask === 'shield' ||
            b.imageMask === 'hexagon' ||
            b.imageMask === 'star' ||
            b.imageMask === 'none'
              ? b.imageMask
              : undefined,
          imageCrop:
            b.imageCrop && typeof b.imageCrop === 'object'
              ? {
                  zoom: cleanNum(b.imageCrop.zoom, 1, 1, 3),
                  offsetX: cleanNum(b.imageCrop.offsetX, 0, -50, 50),
                  offsetY: cleanNum(b.imageCrop.offsetY, 0, -50, 50),
                  brightness: cleanNum(b.imageCrop.brightness, 100, 50, 150),
                  contrast: cleanNum(b.imageCrop.contrast, 100, 50, 150),
                  grayscale: Boolean(b.imageCrop.grayscale),
                  sepia:
                    typeof b.imageCrop.sepia === 'number' && Number.isFinite(b.imageCrop.sepia)
                      ? cleanNum(b.imageCrop.sepia, 0, 0, 100)
                      : undefined,
                  saturate:
                    typeof b.imageCrop.saturate === 'number' && Number.isFinite(b.imageCrop.saturate)
                      ? cleanNum(b.imageCrop.saturate, 100, 0, 200)
                      : undefined,
                }
              : undefined,
          groupId:
            typeof b.groupId === 'string' && b.groupId.trim()
              ? cleanStr(b.groupId, '', 60)
              : undefined,
          wrapMode:
            b.wrapMode === 'inline' ||
            b.wrapMode === 'square-left' ||
            b.wrapMode === 'square-right' ||
            b.wrapMode === 'top-bottom' ||
            b.wrapMode === 'behind-text' ||
            b.wrapMode === 'in-front-of-text'
              ? b.wrapMode
              : undefined,
          pageNumber:
            typeof b.pageNumber === 'number' && Number.isFinite(b.pageNumber)
              ? Math.max(1, Math.min(20, Math.round(b.pageNumber)))
              : undefined,
          columnsCount:
            b.columnsCount === 2 || b.columnsCount === 3 ? b.columnsCount : b.columnsCount === 1 ? 1 : undefined,
          wordShapePreset:
            typeof b.wordShapePreset === 'string' && b.wordShapePreset.trim()
              ? (cleanStr(b.wordShapePreset, '', 40) as Word24ShapePresetId)
              : undefined,
          dropCap:
            b.dropCap === 'dropped' || b.dropCap === 'margin' || b.dropCap === 'none'
              ? b.dropCap
              : undefined,
          breakKind:
            b.breakKind === 'column-break' ||
            b.breakKind === 'section-next-page' ||
            b.breakKind === 'section-continuous' ||
            b.breakKind === 'page-break'
              ? b.breakKind
              : undefined,
          firstLineIndentMm:
            typeof b.firstLineIndentMm === 'number' && Number.isFinite(b.firstLineIndentMm)
              ? cleanNum(b.firstLineIndentMm, 0, -20, 80)
              : undefined,
          chartConfig:
            b.chartConfig && typeof b.chartConfig === 'object'
              ? {
                  chartType:
                    b.chartConfig.chartType === 'bar' ||
                    b.chartConfig.chartType === 'pie' ||
                    b.chartConfig.chartType === 'radar'
                      ? b.chartConfig.chartType
                      : 'column',
                  title: cleanStr(b.chartConfig.title, 'Subject Marks Performance', 120),
                  dataSource: b.chartConfig.dataSource === 'custom' ? 'custom' : 'live-subjects',
                  accentColor: cleanStr(b.chartConfig.accentColor, '#185ABD', 30),
                  showDataLabels:
                    typeof b.chartConfig.showDataLabels === 'boolean'
                      ? b.chartConfig.showDataLabels
                      : true,
                  customSeries: Array.isArray(b.chartConfig.customSeries)
                    ? b.chartConfig.customSeries.slice(0, 12).map((s, sIdx) => ({
                        label: cleanStr(s?.label, `Item ${sIdx + 1}`, 40),
                        value: cleanNum(s?.value, 0, 0, 1000),
                      }))
                    : undefined,
                }
              : undefined,
          smartArtConfig:
            b.smartArtConfig && typeof b.smartArtConfig === 'object'
              ? {
                  layout:
                    b.smartArtConfig.layout === 'hierarchy' ||
                    b.smartArtConfig.layout === 'cycle' ||
                    b.smartArtConfig.layout === 'pyramid' ||
                    b.smartArtConfig.layout === 'list'
                      ? b.smartArtConfig.layout
                      : 'process',
                  accentColor: cleanStr(b.smartArtConfig.accentColor, '#185ABD', 30),
                  nodes: Array.isArray(b.smartArtConfig.nodes)
                    ? b.smartArtConfig.nodes.slice(0, 8).map((n, nIdx) => ({
                        id: cleanStr(n?.id, `n-${nIdx + 1}`, 30),
                        title: cleanStr(n?.title, `Stage ${nIdx + 1}`, 80),
                        subtitle: n?.subtitle ? cleanStr(n.subtitle, '', 80) : undefined,
                      }))
                    : [],
                }
              : undefined,
          tableColumnWidthsPct: Array.isArray(b.tableColumnWidthsPct)
            ? b.tableColumnWidthsPct
                .slice(0, 10)
                .map((w) => cleanNum(w, 20, 5, 90))
            : undefined,
          tableRowHeightsPx:
            b.tableRowHeightsPx &&
            typeof b.tableRowHeightsPx === 'object' &&
            !Array.isArray(b.tableRowHeightsPx)
              ? Object.entries(b.tableRowHeightsPx).reduce<Record<string, number>>(
                  (acc, [rowKey, h]) => {
                    if (rowKey && rowKey.length <= 40 && typeof h === 'number' && Number.isFinite(h)) {
                      acc[rowKey] = cleanNum(h, 32, 20, 280);
                    }
                    return acc;
                  },
                  {}
                )
              : undefined,
          tableCellMeta:
            b.tableCellMeta && typeof b.tableCellMeta === 'object' && !Array.isArray(b.tableCellMeta)
              ? Object.entries(b.tableCellMeta).reduce<Record<string, WordAdvancedTableCellMeta>>(
                  (acc, [key, val]) => {
                    if (/^\d{1,2}:\d{1,2}$/.test(key) && val && typeof val === 'object') {
                      const cm: WordAdvancedTableCellMeta = {};
                      if (typeof val.richHtml === 'string' && val.richHtml.trim()) {
                        cm.richHtml = sanitizeRichHtml(val.richHtml);
                      }
                      if (typeof val.rowSpan === 'number' && val.rowSpan >= 1) {
                        cm.rowSpan = Math.min(20, Math.round(val.rowSpan));
                      }
                      if (typeof val.colSpan === 'number' && val.colSpan >= 1) {
                        cm.colSpan = Math.min(10, Math.round(val.colSpan));
                      }
                      if (typeof val.mergedInto === 'string' && /^\d{1,2}:\d{1,2}$/.test(val.mergedInto)) {
                        cm.mergedInto = val.mergedInto;
                      }
                      if (val.vAlign === 'top' || val.vAlign === 'middle' || val.vAlign === 'bottom') {
                        cm.vAlign = val.vAlign;
                      }
                      if (val.diagonalSplit && typeof val.diagonalSplit === 'object') {
                        cm.diagonalSplit = {
                          topRightLabel: cleanStr(val.diagonalSplit.topRightLabel, 'TERM', 60),
                          bottomLeftLabel: cleanStr(val.diagonalSplit.bottomLeftLabel, 'SUBJECT', 60),
                          lineColor: cleanStr(val.diagonalSplit.lineColor, '#334155', 30),
                        };
                      }
                      if (val.borders && typeof val.borders === 'object') {
                        cm.borders = val.borders;
                      }
                      if (Object.keys(cm).length > 0) {
                        acc[key] = cm;
                      }
                    }
                    return acc;
                  },
                  {}
                )
              : undefined,
          hyperlinkUrl:
            typeof b.hyperlinkUrl === 'string' &&
            /^(https?:\/\/|mailto:|#)/i.test(b.hyperlinkUrl.trim())
              ? cleanStr(b.hyperlinkUrl.trim(), '', 300)
              : undefined,
          mailMergeRule:
            b.mailMergeRule && typeof b.mailMergeRule === 'object'
              ? {
                  field:
                    b.mailMergeRule.field === 'grade' ||
                    b.mailMergeRule.field === 'status' ||
                    b.mailMergeRule.field === 'house'
                      ? b.mailMergeRule.field
                      : 'percentage',
                  operator:
                    b.mailMergeRule.operator === 'lte' ||
                    b.mailMergeRule.operator === 'eq' ||
                    b.mailMergeRule.operator === 'neq' ||
                    b.mailMergeRule.operator === 'contains'
                      ? b.mailMergeRule.operator
                      : 'gte',
                  compareValue: cleanStr(b.mailMergeRule.compareValue, '75', 80),
                  trueText: cleanStr(b.mailMergeRule.trueText, '', 400),
                  falseText: cleanStr(b.mailMergeRule.falseText, '', 400),
                }
              : undefined,
        }))
    : [];

  const validPaperSize: WordPaperSize =
    obj.pageSetup?.paperSize === 'LETTER' ||
    obj.pageSetup?.paperSize === 'LEGAL' ||
    obj.pageSetup?.paperSize === 'A5'
      ? obj.pageSetup.paperSize
      : 'A4';

  const resolvedOfficialExactLayout: OfficialExactReportCardLayout | undefined =
    obj.officialExactLayout === 'sva-sa-book' || obj.officialExactLayout === 'sva-pt-card'
      ? obj.officialExactLayout
      : id === DEFAULT_CUSTOM_SA_TEMPLATE_ID
      ? 'sva-sa-book'
      : id === DEFAULT_CUSTOM_PT_TEMPLATE_ID
      ? 'sva-pt-card'
      : undefined;

  return {
    id,
    name: cleanStr(obj.name, fallback.name, 120),
    description: cleanStr(obj.description, fallback.description, 300),
    basedOnPreset: fallback.basedOnPreset,
    ...(resolvedOfficialExactLayout ? { officialExactLayout: resolvedOfficialExactLayout } : {}),
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    pageSetup: {
      paperSize: validPaperSize,
      orientation: obj.pageSetup?.orientation === 'landscape' ? 'landscape' : 'portrait',
      margins: {
        topMm: cleanNum(obj.pageSetup?.margins?.topMm, fallback.pageSetup.margins.topMm, 0, 60),
        rightMm: cleanNum(obj.pageSetup?.margins?.rightMm, fallback.pageSetup.margins.rightMm, 0, 60),
        bottomMm: cleanNum(obj.pageSetup?.margins?.bottomMm, fallback.pageSetup.margins.bottomMm, 0, 60),
        leftMm: cleanNum(obj.pageSetup?.margins?.leftMm, fallback.pageSetup.margins.leftMm, 0, 60),
      },
      showPage2GradingAndSignatures:
        typeof obj.pageSetup?.showPage2GradingAndSignatures === 'boolean'
          ? obj.pageSetup.showPage2GradingAndSignatures
          : fallback.pageSetup.showPage2GradingAndSignatures,
      headerText: cleanStr(obj.pageSetup?.headerText, fallback.pageSetup.headerText, 200),
      headerRichHtml:
        typeof obj.pageSetup?.headerRichHtml === 'string' && obj.pageSetup.headerRichHtml.trim()
          ? sanitizeRichHtml(obj.pageSetup.headerRichHtml)
          : undefined,
      footerText: cleanStr(obj.pageSetup?.footerText, fallback.pageSetup.footerText, 200),
      footerRichHtml:
        typeof obj.pageSetup?.footerRichHtml === 'string' && obj.pageSetup.footerRichHtml.trim()
          ? sanitizeRichHtml(obj.pageSetup.footerRichHtml)
          : undefined,
      showPageNumbers:
        typeof obj.pageSetup?.showPageNumbers === 'boolean'
          ? obj.pageSetup.showPageNumbers
          : false,
      pageBorderStyle: cleanBorder(obj.pageSetup?.pageBorderStyle, 'none'),
      pageBorderColor:
        typeof obj.pageSetup?.pageBorderColor === 'string' &&
        obj.pageSetup.pageBorderColor.trim()
          ? cleanStr(obj.pageSetup.pageBorderColor, '#000000', 30)
          : undefined,
      pageBorderPreset:
        obj.pageSetup?.pageBorderPreset === 'classic-double' ||
        obj.pageSetup?.pageBorderPreset === 'certificate-gold' ||
        obj.pageSetup?.pageBorderPreset === 'royal-corner' ||
        obj.pageSetup?.pageBorderPreset === 'modern-minimal' ||
        obj.pageSetup?.pageBorderPreset === 'none'
          ? obj.pageSetup.pageBorderPreset
          : undefined,
      pageBackgroundTint: cleanStr(obj.pageSetup?.pageBackgroundTint, '#FFFFFF', 30),
      pageBackgroundGradient:
        typeof obj.pageSetup?.pageBackgroundGradient === 'string' &&
        /^(linear|radial)-gradient\(/i.test(obj.pageSetup.pageBackgroundGradient.trim())
          ? cleanStr(obj.pageSetup.pageBackgroundGradient, '', 300)
          : undefined,
      columnsCount:
        obj.pageSetup?.columnsCount === 2 || obj.pageSetup?.columnsCount === 3
          ? obj.pageSetup.columnsCount
          : 1,
      extraPages: Array.isArray(obj.pageSetup?.extraPages)
        ? obj.pageSetup.extraPages.slice(0, 12).map((ep, idx) => ({
            id: cleanStr(ep?.id, `page-${idx + 3}`, 60),
            pageNumber: Math.max(3, Math.min(20, Math.round(ep?.pageNumber || idx + 3))),
            label: cleanStr(ep?.label, `Page ${idx + 3}`, 60),
            backgroundColor: cleanStr(ep?.backgroundColor, '#FFFFFF', 30),
            backgroundGradient:
              typeof ep?.backgroundGradient === 'string' &&
              /^(linear|radial)-gradient\(/i.test(ep.backgroundGradient.trim())
                ? cleanStr(ep.backgroundGradient, '', 300)
                : undefined,
            columnsCount: ep?.columnsCount === 2 || ep?.columnsCount === 3 ? ep.columnsCount : 1,
            pageBorderPreset:
              ep?.pageBorderPreset === 'none' ||
              ep?.pageBorderPreset === 'classic-double' ||
              ep?.pageBorderPreset === 'certificate-gold' ||
              ep?.pageBorderPreset === 'royal-corner' ||
              ep?.pageBorderPreset === 'modern-minimal' ||
              ep?.pageBorderPreset === 'inherit'
                ? ep.pageBorderPreset
                : 'inherit',
            pageBorderColor:
              typeof ep?.pageBorderColor === 'string' && ep.pageBorderColor.trim()
                ? cleanStr(ep.pageBorderColor, '#1E3A8A', 30)
                : undefined,
          }))
        : undefined,
      tabStopsMm: Array.isArray(obj.pageSetup?.tabStopsMm)
        ? obj.pageSetup.tabStopsMm.slice(0, 10).map((t) => cleanNum(t, 20, 5, 250))
        : undefined,
      firstLineIndentMm:
        typeof obj.pageSetup?.firstLineIndentMm === 'number' &&
        Number.isFinite(obj.pageSetup.firstLineIndentMm)
          ? cleanNum(obj.pageSetup.firstLineIndentMm, 0, -20, 80)
          : undefined,
      hangingIndentMm:
        typeof obj.pageSetup?.hangingIndentMm === 'number' &&
        Number.isFinite(obj.pageSetup.hangingIndentMm)
          ? cleanNum(obj.pageSetup.hangingIndentMm, 0, 0, 80)
          : undefined,
      rightIndentMm:
        typeof obj.pageSetup?.rightIndentMm === 'number' &&
        Number.isFinite(obj.pageSetup.rightIndentMm)
          ? cleanNum(obj.pageSetup.rightIndentMm, 0, 0, 80)
          : undefined,
      differentFirstPageHeaderFooter:
        typeof obj.pageSetup?.differentFirstPageHeaderFooter === 'boolean'
          ? obj.pageSetup.differentFirstPageHeaderFooter
          : undefined,
      headerDistanceMm:
        typeof obj.pageSetup?.headerDistanceMm === 'number' &&
        Number.isFinite(obj.pageSetup.headerDistanceMm)
          ? cleanNum(obj.pageSetup.headerDistanceMm, 8, 2, 30)
          : undefined,
      footerDistanceMm:
        typeof obj.pageSetup?.footerDistanceMm === 'number' &&
        Number.isFinite(obj.pageSetup.footerDistanceMm)
          ? cleanNum(obj.pageSetup.footerDistanceMm, 8, 2, 30)
          : undefined,
      inkStrokes: Array.isArray(obj.pageSetup?.inkStrokes)
        ? obj.pageSetup.inkStrokes.slice(0, 120).map((st, idx) => ({
            id: cleanStr(st?.id, `ink-${idx}`, 50),
            tool:
              st?.tool === 'highlighter' || st?.tool === 'correction-pen' ? st.tool : 'pen',
            color: cleanStr(st?.color, '#185ABD', 30),
            widthPx: cleanNum(st?.widthPx, 2, 1, 24),
            opacity:
              typeof st?.opacity === 'number' && Number.isFinite(st.opacity)
                ? cleanNum(st.opacity, 0.9, 0.1, 1)
                : st?.tool === 'highlighter'
                ? 0.38
                : 0.92,
            pageNumber: Math.max(1, Math.min(20, Math.round(st?.pageNumber || 1))),
            points: Array.isArray(st?.points)
              ? st.points
                  .slice(0, 400)
                  .map((pt: unknown) => {
                    if (Array.isArray(pt)) {
                      return [
                        cleanNum(Number(pt[0]), 0, 0, 2000),
                        cleanNum(Number(pt[1]), 0, 0, 2000),
                      ] as [number, number];
                    }
                    if (pt && typeof pt === 'object') {
                      const objPt = pt as { xPct?: number; yPct?: number };
                      return [
                        cleanNum(Number(objPt.xPct), 0, 0, 2000),
                        cleanNum(Number(objPt.yPct), 0, 0, 2000),
                      ] as [number, number];
                    }
                    return [0, 0] as [number, number];
                  })
              : [],
          }))
        : undefined,
      comments: Array.isArray(obj.pageSetup?.comments)
        ? obj.pageSetup.comments.slice(0, 50).map((cm, idx) => ({
            id: cleanStr(cm?.id, `cmt-${idx}`, 50),
            author: cleanStr(cm?.author, 'SVA Teacher', 60),
            createdAt: cleanStr(cm?.createdAt, new Date().toLocaleTimeString(), 40),
            text: cleanStr(cm?.text, '', 500),
            targetLabel: cleanStr(cm?.targetLabel, 'Document', 80),
            resolved: Boolean(cm?.resolved),
          }))
        : undefined,
      trackChangesEnabled:
        typeof obj.pageSetup?.trackChangesEnabled === 'boolean'
          ? obj.pageSetup.trackChangesEnabled
          : undefined,
      trackedRevisions: Array.isArray(obj.pageSetup?.trackedRevisions)
        ? obj.pageSetup.trackedRevisions.slice(0, 80).map((rv, idx) => ({
            id: cleanStr(rv?.id, `rev-${idx}`, 50),
            type: rv?.type === 'delete' || rv?.type === 'format' ? rv.type : 'insert',
            author: cleanStr(rv?.author, 'SVA Exam Cell', 60),
            timestamp: cleanStr(rv?.timestamp, new Date().toLocaleTimeString(), 40),
            summary: cleanStr(rv?.summary, 'Edited document', 240),
            targetSection: cleanStr(rv?.targetSection, 'header', 60),
            status:
              rv?.status === 'accepted' || rv?.status === 'rejected' ? rv.status : 'pending',
          }))
        : undefined,
      footnotes: Array.isArray(obj.pageSetup?.footnotes)
        ? obj.pageSetup.footnotes.slice(0, 30).map((fn, idx) => ({
            id: cleanStr(fn?.id, `fn-${idx + 1}`, 40),
            number: idx + 1,
            markerNumber: idx + 1,
            text: cleanStr(fn?.text, '', 300),
            pageNumber: Math.max(1, Math.min(20, Math.round(fn?.pageNumber || 1))),
            kind: fn?.kind === 'endnote' ? 'endnote' : 'footnote',
          }))
        : undefined,
      restrictEditingMode:
        obj.pageSetup?.restrictEditingMode === 'read-only' ||
        obj.pageSetup?.restrictEditingMode === 'comments-only' ||
        obj.pageSetup?.restrictEditingMode === 'remarks-only'
          ? obj.pageSetup.restrictEditingMode
          : 'none',
      showFormattingMarks:
        typeof obj.pageSetup?.showFormattingMarks === 'boolean'
          ? obj.pageSetup.showFormattingMarks
          : undefined,
      markupMode:
        obj.pageSetup?.markupMode === 'simple' || obj.pageSetup?.markupMode === 'none'
          ? obj.pageSetup.markupMode
          : 'all',
      lineNumbersMode:
        obj.pageSetup?.lineNumbersMode === 'continuous' ||
        obj.pageSetup?.lineNumbersMode === 'restart-page'
          ? obj.pageSetup.lineNumbersMode
          : 'none',
      hyphenationMode: obj.pageSetup?.hyphenationMode === 'auto' ? 'auto' : 'none',
      highlightMergeFields:
        typeof obj.pageSetup?.highlightMergeFields === 'boolean'
          ? obj.pageSetup.highlightMergeFields
          : undefined,
      darkCanvasMode:
        typeof obj.pageSetup?.darkCanvasMode === 'boolean'
          ? obj.pageSetup.darkCanvasMode
          : undefined,
      pageMovementMode:
        obj.pageSetup?.pageMovementMode === 'side-by-side' ? 'side-by-side' : 'single',
      printMarkup:
        typeof obj.pageSetup?.printMarkup === 'boolean' ? obj.pageSetup.printMarkup : undefined,
      documentFlowMode:
        obj.pageSetup?.documentFlowMode === 'continuous-word' ? 'continuous-word' : 'report-card',
      continuousDocumentHtml:
        typeof obj.pageSetup?.continuousDocumentHtml === 'string' &&
        obj.pageSetup.continuousDocumentHtml.trim()
          ? sanitizeRichHtml(obj.pageSetup.continuousDocumentHtml)
          : undefined,
      customStyles: Array.isArray(obj.pageSetup?.customStyles)
        ? obj.pageSetup.customStyles.slice(0, 30).map((st, idx) => ({
            id: cleanStr(st?.id, `style-${idx + 1}`, 40),
            name: cleanStr(st?.name, `Custom Style ${idx + 1}`, 60),
            fontFamily: cleanStr(st?.fontFamily, fallback.typography.bodyFont, 80),
            fontSizePx: cleanNum(st?.fontSizePx, 12, 7, 72),
            textColor: cleanStr(st?.textColor, '#0F172A', 30),
            backgroundColor:
              typeof st?.backgroundColor === 'string' && st.backgroundColor.trim()
                ? cleanStr(st.backgroundColor, 'transparent', 30)
                : undefined,
            bold: typeof st?.bold === 'boolean' ? st.bold : undefined,
            italic: typeof st?.italic === 'boolean' ? st.italic : undefined,
            underline: typeof st?.underline === 'boolean' ? st.underline : undefined,
            alignment:
              st?.alignment === 'center' ||
              st?.alignment === 'right' ||
              st?.alignment === 'justify'
                ? st.alignment
                : 'left',
            lineHeight:
              typeof st?.lineHeight === 'number' && Number.isFinite(st.lineHeight)
                ? cleanNum(st.lineHeight, 1.35, 1, 3)
                : undefined,
          }))
        : undefined,
      bookmarks: Array.isArray(obj.pageSetup?.bookmarks)
        ? obj.pageSetup.bookmarks.slice(0, 50).map((bm, idx) => ({
            id: cleanStr(bm?.id, `bm-${idx + 1}`, 40),
            name: cleanStr(bm?.name, `Bookmark_${idx + 1}`, 60),
            targetSection: cleanStr(bm?.targetSection, 'header', 80),
            pageNumber: Math.max(1, Math.min(20, Math.round(bm?.pageNumber || 1))),
            createdAt: cleanStr(bm?.createdAt, new Date().toLocaleTimeString(), 40),
          }))
        : undefined,
      indexEntries: Array.isArray(obj.pageSetup?.indexEntries)
        ? obj.pageSetup.indexEntries.slice(0, 80).map((ix, idx) => ({
            id: cleanStr(ix?.id, `idx-${idx + 1}`, 40),
            term: cleanStr(ix?.term, `Entry ${idx + 1}`, 80),
            subEntry:
              typeof ix?.subEntry === 'string' && ix.subEntry.trim()
                ? cleanStr(ix.subEntry, '', 80)
                : undefined,
            pageNumber: Math.max(1, Math.min(20, Math.round(ix?.pageNumber || 1))),
          }))
        : undefined,
      watermark: {
        enabled:
          typeof obj.pageSetup?.watermark?.enabled === 'boolean'
            ? obj.pageSetup.watermark.enabled
            : false,
        mode: obj.pageSetup?.watermark?.mode === 'text' ? 'text' : 'crest',
        text: cleanStr(obj.pageSetup?.watermark?.text, '{{School_Name}}', 120),
        opacity: cleanNum(obj.pageSetup?.watermark?.opacity, 0.08, 0.03, 0.25),
        sizePx: cleanNum(obj.pageSetup?.watermark?.sizePx, 260, 64, 420),
        rotationDeg: cleanNum(obj.pageSetup?.watermark?.rotationDeg, -24, -45, 45),
      },
      sectionOrder: normalizePage1SectionOrder(obj.pageSetup?.sectionOrder),
      verificationQr: {
        enabled:
          typeof obj.pageSetup?.verificationQr?.enabled === 'boolean'
            ? obj.pageSetup.verificationQr.enabled
            : false,
        placement:
          obj.pageSetup?.verificationQr?.placement === 'page2BottomRight'
            ? 'page2BottomRight'
            : 'page1BottomRight',
        sizePx: cleanNum(obj.pageSetup?.verificationQr?.sizePx, 64, 44, 110),
        caption: cleanStr(
          obj.pageSetup?.verificationQr?.caption,
          'Scan to Verify · {{Verification_Code}}',
          80
        ),
      },
      canvaLayoutStyle:
        obj.pageSetup?.canvaLayoutStyle === 'classic' ||
        obj.pageSetup?.canvaLayoutStyle === 'sleek-pill-bar' ||
        obj.pageSetup?.canvaLayoutStyle === 'minimal-duo-line' ||
        obj.pageSetup?.canvaLayoutStyle === 'studio-floating-card' ||
        obj.pageSetup?.canvaLayoutStyle === 'hero-banner' ||
        obj.pageSetup?.canvaLayoutStyle === 'diagonal-wave' ||
        obj.pageSetup?.canvaLayoutStyle === 'sidebar-accent' ||
        obj.pageSetup?.canvaLayoutStyle === 'executive-dark' ||
        obj.pageSetup?.canvaLayoutStyle === 'heritage-gold' ||
        obj.pageSetup?.canvaLayoutStyle === 'montessori-fun' ||
        obj.pageSetup?.canvaLayoutStyle === 'editorial-swiss' ||
        obj.pageSetup?.canvaLayoutStyle === 'ribbon-shield' ||
        obj.pageSetup?.canvaLayoutStyle === 'stem-tech'
          ? obj.pageSetup.canvaLayoutStyle
          : undefined,
      canvaSecondaryColor:
        typeof obj.pageSetup?.canvaSecondaryColor === 'string' &&
        obj.pageSetup.canvaSecondaryColor.trim().length > 0
          ? cleanStr(obj.pageSetup.canvaSecondaryColor, '#F59E0B', 30)
          : undefined,
    },
    typography: {
      schoolNameFont: cleanStr(obj.typography?.schoolNameFont, fallback.typography.schoolNameFont, 140),
      schoolNameSizePx: cleanNum(obj.typography?.schoolNameSizePx, fallback.typography.schoolNameSizePx, 18, 46),
      schoolNameColor: cleanStr(obj.typography?.schoolNameColor, fallback.typography.schoolNameColor, 30),
      affiliationFont: cleanStr(obj.typography?.affiliationFont, fallback.typography.affiliationFont, 140),
      affiliationSizePx: cleanNum(obj.typography?.affiliationSizePx, fallback.typography.affiliationSizePx, 9, 18),
      addressFont: cleanStr(obj.typography?.addressFont, fallback.typography.addressFont, 140),
      addressSizePx: cleanNum(obj.typography?.addressSizePx, fallback.typography.addressSizePx, 10, 20),
      bodyFont: cleanStr(obj.typography?.bodyFont, fallback.typography.bodyFont, 140),
      bodySizePx: cleanNum(obj.typography?.bodySizePx, fallback.typography.bodySizePx, 11, 20),
      subjectTableSizePx: cleanNum(obj.typography?.subjectTableSizePx, fallback.typography.subjectTableSizePx, 10, 18),
      reportTitleSizePx: cleanNum(obj.typography?.reportTitleSizePx, fallback.typography.reportTitleSizePx, 12, 24),
      examHeadingSizePx: cleanNum(obj.typography?.examHeadingSizePx, fallback.typography.examHeadingSizePx, 14, 28),
      boldTableText:
        typeof obj.typography?.boldTableText === 'boolean'
          ? obj.typography.boldTableText
          : fallback.typography.boldTableText,
    },
    schoolHeader: {
      visible:
        typeof obj.schoolHeader?.visible === 'boolean'
          ? obj.schoolHeader.visible
          : true,
      showLogo:
        typeof obj.schoolHeader?.showLogo === 'boolean'
          ? obj.schoolHeader.showLogo
          : fallback.schoolHeader.showLogo,
      logoUrl: cleanStr(obj.schoolHeader?.logoUrl, fallback.schoolHeader.logoUrl, 250000),
      logoSizePx: cleanNum(obj.schoolHeader?.logoSizePx, fallback.schoolHeader.logoSizePx, 24, 260),
      logoXMm:
        typeof obj.schoolHeader?.logoXMm === 'number' && Number.isFinite(obj.schoolHeader.logoXMm)
          ? cleanNum(obj.schoolHeader.logoXMm, 12, 0, 340)
          : undefined,
      logoYMm:
        typeof obj.schoolHeader?.logoYMm === 'number' && Number.isFinite(obj.schoolHeader.logoYMm)
          ? cleanNum(obj.schoolHeader.logoYMm, 10, 0, 340)
          : undefined,
      logoWrapMode:
        obj.schoolHeader?.logoWrapMode === 'inline' ||
        obj.schoolHeader?.logoWrapMode === 'square-left' ||
        obj.schoolHeader?.logoWrapMode === 'square-right' ||
        obj.schoolHeader?.logoWrapMode === 'top-bottom' ||
        obj.schoolHeader?.logoWrapMode === 'behind-text' ||
        obj.schoolHeader?.logoWrapMode === 'in-front-of-text'
          ? obj.schoolHeader.logoWrapMode
          : undefined,
      logoRotationDeg:
        typeof obj.schoolHeader?.logoRotationDeg === 'number' &&
        Number.isFinite(obj.schoolHeader.logoRotationDeg)
          ? cleanNum(obj.schoolHeader.logoRotationDeg, 0, -180, 180)
          : undefined,
      logoOpacity:
        typeof obj.schoolHeader?.logoOpacity === 'number' &&
        Number.isFinite(obj.schoolHeader.logoOpacity)
          ? Math.max(0.1, Math.min(1, obj.schoolHeader.logoOpacity))
          : undefined,
      logoLocked:
        typeof obj.schoolHeader?.logoLocked === 'boolean'
          ? obj.schoolHeader.logoLocked
          : undefined,
      schoolName: cleanStr(obj.schoolHeader?.schoolName, fallback.schoolHeader.schoolName, 160),
      affiliationLine: cleanStr(obj.schoolHeader?.affiliationLine, fallback.schoolHeader.affiliationLine, 240),
      addressLine: cleanStr(obj.schoolHeader?.addressLine, fallback.schoolHeader.addressLine, 240),
      emailLine: cleanStr(obj.schoolHeader?.emailLine, fallback.schoolHeader.emailLine, 140),
      showBottomRule:
        typeof obj.schoolHeader?.showBottomRule === 'boolean'
          ? obj.schoolHeader.showBottomRule
          : fallback.schoolHeader.showBottomRule,
      alignment: cleanAlign(obj.schoolHeader?.alignment, fallback.schoolHeader.alignment),
      showStudentPhotoBox:
        typeof obj.schoolHeader?.showStudentPhotoBox === 'boolean'
          ? obj.schoolHeader.showStudentPhotoBox
          : false,
      studentPhotoLabel: cleanStr(
        obj.schoolHeader?.studentPhotoLabel,
        'Paste Student Photo',
        60
      ),
      studentPhotoXMm:
        typeof obj.schoolHeader?.studentPhotoXMm === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoXMm)
          ? cleanNum(obj.schoolHeader.studentPhotoXMm, 170, 0, 340)
          : undefined,
      studentPhotoYMm:
        typeof obj.schoolHeader?.studentPhotoYMm === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoYMm)
          ? cleanNum(obj.schoolHeader.studentPhotoYMm, 10, 0, 340)
          : undefined,
      studentPhotoWidthPx:
        typeof obj.schoolHeader?.studentPhotoWidthPx === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoWidthPx)
          ? cleanNum(obj.schoolHeader.studentPhotoWidthPx, 70, 36, 240)
          : undefined,
      studentPhotoHeightPx:
        typeof obj.schoolHeader?.studentPhotoHeightPx === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoHeightPx)
          ? cleanNum(obj.schoolHeader.studentPhotoHeightPx, 82, 36, 280)
          : undefined,
      studentPhotoShape:
        obj.schoolHeader?.studentPhotoShape === 'rect' ||
        obj.schoolHeader?.studentPhotoShape === 'rounded' ||
        obj.schoolHeader?.studentPhotoShape === 'circle' ||
        obj.schoolHeader?.studentPhotoShape === 'oval'
          ? obj.schoolHeader.studentPhotoShape
          : undefined,
      studentPhotoBorderColor:
        typeof obj.schoolHeader?.studentPhotoBorderColor === 'string' &&
        obj.schoolHeader.studentPhotoBorderColor.trim()
          ? cleanStr(obj.schoolHeader.studentPhotoBorderColor, '#475569', 30)
          : undefined,
      studentPhotoBorderWidthPx:
        typeof obj.schoolHeader?.studentPhotoBorderWidthPx === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoBorderWidthPx)
          ? cleanNum(obj.schoolHeader.studentPhotoBorderWidthPx, 1, 0, 6)
          : undefined,
      studentPhotoRotationDeg:
        typeof obj.schoolHeader?.studentPhotoRotationDeg === 'number' &&
        Number.isFinite(obj.schoolHeader.studentPhotoRotationDeg)
          ? cleanNum(obj.schoolHeader.studentPhotoRotationDeg, 0, -180, 180)
          : undefined,
      studentPhotoLocked:
        typeof obj.schoolHeader?.studentPhotoLocked === 'boolean'
          ? obj.schoolHeader.studentPhotoLocked
          : undefined,
      studentPhotoFit:
        obj.schoolHeader?.studentPhotoFit === 'cover' ||
        obj.schoolHeader?.studentPhotoFit === 'contain'
          ? obj.schoolHeader.studentPhotoFit
          : undefined,
      letterheadPreset:
        obj.schoolHeader?.letterheadPreset === 'classic' ||
        obj.schoolHeader?.letterheadPreset === 'centered-crest' ||
        obj.schoolHeader?.letterheadPreset === 'split-left-logo' ||
        obj.schoolHeader?.letterheadPreset === 'soft-accent-band' ||
        obj.schoolHeader?.letterheadPreset === 'editorial-minimal'
          ? obj.schoolHeader.letterheadPreset
          : undefined,
    },
    titleBlock: {
      visible:
        typeof obj.titleBlock?.visible === 'boolean'
          ? obj.titleBlock.visible
          : true,
      reportTitle: cleanStr(obj.titleBlock?.reportTitle, fallback.titleBlock.reportTitle, 120),
      examHeadingTemplate: cleanStr(obj.titleBlock?.examHeadingTemplate, fallback.titleBlock.examHeadingTemplate, 180),
      subtitleText: cleanStr(obj.titleBlock?.subtitleText, fallback.titleBlock.subtitleText, 200),
      alignment: cleanAlign(obj.titleBlock?.alignment, fallback.titleBlock.alignment),
      badgeBanner:
        typeof obj.titleBlock?.badgeBanner === 'boolean'
          ? obj.titleBlock.badgeBanner
          : undefined,
    },
    studentTable: {
      visible:
        typeof obj.studentTable?.visible === 'boolean'
          ? obj.studentTable.visible
          : fallback.studentTable.visible,
      borderStyle: cleanBorder(obj.studentTable?.borderStyle, fallback.studentTable.borderStyle),
      headerShading: cleanStr(obj.studentTable?.headerShading, fallback.studentTable.headerShading, 30),
      cellDensity: cleanDensity(obj.studentTable?.cellDensity, fallback.studentTable.cellDensity),
      fields: {
        rollNoLabel: cleanStr(obj.studentTable?.fields?.rollNoLabel, fallback.studentTable.fields.rollNoLabel, 60),
        rollNoTemplate: cleanStr(obj.studentTable?.fields?.rollNoTemplate, fallback.studentTable.fields.rollNoTemplate, 120),
        classSectionLabel: cleanStr(obj.studentTable?.fields?.classSectionLabel, fallback.studentTable.fields.classSectionLabel, 60),
        classSectionTemplate: cleanStr(obj.studentTable?.fields?.classSectionTemplate, fallback.studentTable.fields.classSectionTemplate, 120),
        dobLabel: cleanStr(obj.studentTable?.fields?.dobLabel, fallback.studentTable.fields.dobLabel, 60),
        dobTemplate: cleanStr(obj.studentTable?.fields?.dobTemplate, fallback.studentTable.fields.dobTemplate, 120),
        studentNameLabel: cleanStr(obj.studentTable?.fields?.studentNameLabel, fallback.studentTable.fields.studentNameLabel, 80),
        studentNameTemplate: cleanStr(obj.studentTable?.fields?.studentNameTemplate, fallback.studentTable.fields.studentNameTemplate, 140),
        fatherNameLabel: cleanStr(obj.studentTable?.fields?.fatherNameLabel, fallback.studentTable.fields.fatherNameLabel, 80),
        fatherNameTemplate: cleanStr(obj.studentTable?.fields?.fatherNameTemplate, fallback.studentTable.fields.fatherNameTemplate, 140),
        motherNameLabel: cleanStr(obj.studentTable?.fields?.motherNameLabel, fallback.studentTable.fields.motherNameLabel, 80),
        motherNameTemplate: cleanStr(obj.studentTable?.fields?.motherNameTemplate, fallback.studentTable.fields.motherNameTemplate, 140),
        houseLabel: cleanStr(obj.studentTable?.fields?.houseLabel, fallback.studentTable.fields.houseLabel, 60),
        houseTemplate: cleanStr(obj.studentTable?.fields?.houseTemplate, fallback.studentTable.fields.houseTemplate, 120),
        heightLabel: cleanStr(obj.studentTable?.fields?.heightLabel, fallback.studentTable.fields.heightLabel, 60),
        heightTemplate: cleanStr(obj.studentTable?.fields?.heightTemplate, fallback.studentTable.fields.heightTemplate, 120),
        weightLabel: cleanStr(obj.studentTable?.fields?.weightLabel, fallback.studentTable.fields.weightLabel, 60),
        weightTemplate: cleanStr(obj.studentTable?.fields?.weightTemplate, fallback.studentTable.fields.weightTemplate, 120),
        attendanceLabel: cleanStr(obj.studentTable?.fields?.attendanceLabel, fallback.studentTable.fields.attendanceLabel, 60),
        attendanceTemplate: cleanStr(obj.studentTable?.fields?.attendanceTemplate, fallback.studentTable.fields.attendanceTemplate, 120),
      },
      customExtraRows: extraRows,
    },
    subjectsTable: {
      visible:
        typeof obj.subjectsTable?.visible === 'boolean'
          ? obj.subjectsTable.visible
          : fallback.subjectsTable.visible,
      borderStyle: cleanBorder(obj.subjectsTable?.borderStyle, fallback.subjectsTable.borderStyle),
      headerShading: cleanStr(obj.subjectsTable?.headerShading, fallback.subjectsTable.headerShading, 30),
      zebraStripeColor: cleanStr(obj.subjectsTable?.zebraStripeColor, '#FFFFFF', 30),
      subjectNameAlign: cleanAlign(obj.subjectsTable?.subjectNameAlign, 'center'),
      cellDensity: cleanDensity(obj.subjectsTable?.cellDensity, fallback.subjectsTable.cellDensity),
      showSlNo:
        typeof obj.subjectsTable?.showSlNo === 'boolean'
          ? obj.subjectsTable.showSlNo
          : fallback.subjectsTable.showSlNo,
      showInternalExamBreakdown:
        obj.subjectsTable?.showInternalExamBreakdown === 'always' ||
        obj.subjectsTable?.showInternalExamBreakdown === 'never' ||
        obj.subjectsTable?.showInternalExamBreakdown === 'auto'
          ? obj.subjectsTable.showInternalExamBreakdown
          : fallback.subjectsTable.showInternalExamBreakdown,
      showMaxMarks:
        typeof obj.subjectsTable?.showMaxMarks === 'boolean'
          ? obj.subjectsTable.showMaxMarks
          : fallback.subjectsTable.showMaxMarks,
      showObtainedMarks:
        typeof obj.subjectsTable?.showObtainedMarks === 'boolean'
          ? obj.subjectsTable.showObtainedMarks
          : fallback.subjectsTable.showObtainedMarks,
      showGrade:
        typeof obj.subjectsTable?.showGrade === 'boolean'
          ? obj.subjectsTable.showGrade
          : fallback.subjectsTable.showGrade,
      showRemarks:
        typeof obj.subjectsTable?.showRemarks === 'boolean'
          ? obj.subjectsTable.showRemarks
          : fallback.subjectsTable.showRemarks,
      softGradeHighlights:
        typeof obj.subjectsTable?.softGradeHighlights === 'boolean'
          ? obj.subjectsTable.softGradeHighlights
          : undefined,
      showPerformanceBars:
        typeof obj.subjectsTable?.showPerformanceBars === 'boolean'
          ? obj.subjectsTable.showPerformanceBars
          : undefined,
      columnHeaders: {
        slNo: cleanStr(obj.subjectsTable?.columnHeaders?.slNo, fallback.subjectsTable.columnHeaders.slNo, 40),
        subjectName: cleanStr(obj.subjectsTable?.columnHeaders?.subjectName, fallback.subjectsTable.columnHeaders.subjectName, 80),
        internal: cleanStr(obj.subjectsTable?.columnHeaders?.internal, fallback.subjectsTable.columnHeaders.internal, 40),
        exam: cleanStr(obj.subjectsTable?.columnHeaders?.exam, fallback.subjectsTable.columnHeaders.exam, 40),
        maxMarks: cleanStr(obj.subjectsTable?.columnHeaders?.maxMarks, fallback.subjectsTable.columnHeaders.maxMarks, 40),
        obtainedMarks: cleanStr(obj.subjectsTable?.columnHeaders?.obtainedMarks, fallback.subjectsTable.columnHeaders.obtainedMarks, 40),
        grade: cleanStr(obj.subjectsTable?.columnHeaders?.grade, fallback.subjectsTable.columnHeaders.grade, 40),
        remarks: cleanStr(obj.subjectsTable?.columnHeaders?.remarks, fallback.subjectsTable.columnHeaders.remarks, 60),
      },
    },
    summaryAndRemarks: {
      showSummaryTable:
        typeof obj.summaryAndRemarks?.showSummaryTable === 'boolean'
          ? obj.summaryAndRemarks.showSummaryTable
          : fallback.summaryAndRemarks.showSummaryTable,
      summaryBorderStyle: cleanBorder(
        obj.summaryAndRemarks?.summaryBorderStyle,
        fallback.summaryAndRemarks.summaryBorderStyle
      ),
      summaryShading: cleanStr(obj.summaryAndRemarks?.summaryShading, fallback.summaryAndRemarks.summaryShading, 30),
      totalLabel: cleanStr(obj.summaryAndRemarks?.totalLabel, fallback.summaryAndRemarks.totalLabel, 40),
      totalValueTemplate: cleanStr(obj.summaryAndRemarks?.totalValueTemplate, fallback.summaryAndRemarks.totalValueTemplate, 80),
      percentageLabel: cleanStr(obj.summaryAndRemarks?.percentageLabel, fallback.summaryAndRemarks.percentageLabel, 40),
      percentageValueTemplate: cleanStr(obj.summaryAndRemarks?.percentageValueTemplate, fallback.summaryAndRemarks.percentageValueTemplate, 80),
      gradeLabel: cleanStr(obj.summaryAndRemarks?.gradeLabel, fallback.summaryAndRemarks.gradeLabel, 40),
      gradeValueTemplate: cleanStr(obj.summaryAndRemarks?.gradeValueTemplate, fallback.summaryAndRemarks.gradeValueTemplate, 80),
      showRemarksTable:
        typeof obj.summaryAndRemarks?.showRemarksTable === 'boolean'
          ? obj.summaryAndRemarks.showRemarksTable
          : fallback.summaryAndRemarks.showRemarksTable,
      remarksBorderStyle: cleanBorder(
        obj.summaryAndRemarks?.remarksBorderStyle,
        fallback.summaryAndRemarks.remarksBorderStyle
      ),
      remarksLabel: cleanStr(obj.summaryAndRemarks?.remarksLabel, fallback.summaryAndRemarks.remarksLabel, 80),
      remarksValueTemplate: cleanStr(obj.summaryAndRemarks?.remarksValueTemplate, fallback.summaryAndRemarks.remarksValueTemplate, 300),
      customParagraphBeforeTables: cleanStr(
        obj.summaryAndRemarks?.customParagraphBeforeTables,
        fallback.summaryAndRemarks.customParagraphBeforeTables,
        400
      ),
      customParagraphAfterTables: cleanStr(
        obj.summaryAndRemarks?.customParagraphAfterTables,
        fallback.summaryAndRemarks.customParagraphAfterTables,
        400
      ),
    },
    page2: {
      showGradingTable:
        typeof obj.page2?.showGradingTable === 'boolean'
          ? obj.page2.showGradingTable
          : fallback.page2.showGradingTable,
      gradingTableTitle: cleanStr(obj.page2?.gradingTableTitle, fallback.page2.gradingTableTitle, 80),
      rangeColumnHeader: cleanStr(obj.page2?.rangeColumnHeader, fallback.page2.rangeColumnHeader, 80),
      gradeColumnHeader: cleanStr(obj.page2?.gradeColumnHeader, fallback.page2.gradeColumnHeader, 80),
      gradingBorderStyle: cleanBorder(obj.page2?.gradingBorderStyle, fallback.page2.gradingBorderStyle),
      customGradingRows: Array.isArray(obj.page2?.customGradingRows)
        ? obj.page2.customGradingRows
            .filter((r) => r && typeof r === 'object')
            .slice(0, 15)
            .map((r, idx) => ({
              id: cleanStr(r.id, `grade-${idx}`, 40),
              range: cleanStr(r.range, '-', 40),
              grade: cleanStr(r.grade, '-', 20),
            }))
        : undefined,
      customNoteParagraph: cleanStr(obj.page2?.customNoteParagraph, fallback.page2.customNoteParagraph, 400),
      showSignatures:
        typeof obj.page2?.showSignatures === 'boolean'
          ? obj.page2.showSignatures
          : fallback.page2.showSignatures,
      leftSignatureTop: cleanStr(obj.page2?.leftSignatureTop, fallback.page2.leftSignatureTop, 60),
      leftSignatureBottom: cleanStr(obj.page2?.leftSignatureBottom, fallback.page2.leftSignatureBottom, 60),
      leftSignatureImageUrl: obj.page2?.leftSignatureImageUrl
        ? cleanStr(obj.page2.leftSignatureImageUrl, '', 250000)
        : undefined,
      centerSignatureTop: cleanStr(obj.page2?.centerSignatureTop, fallback.page2.centerSignatureTop, 60),
      centerSignatureBottom: cleanStr(obj.page2?.centerSignatureBottom, fallback.page2.centerSignatureBottom, 60),
      centerSignatureImageUrl: obj.page2?.centerSignatureImageUrl
        ? cleanStr(obj.page2.centerSignatureImageUrl, '', 250000)
        : undefined,
      rightSignatureTop: cleanStr(obj.page2?.rightSignatureTop, fallback.page2.rightSignatureTop, 60),
      rightSignatureBottom: cleanStr(obj.page2?.rightSignatureBottom, fallback.page2.rightSignatureBottom, 60),
      rightSignatureImageUrl: obj.page2?.rightSignatureImageUrl
        ? cleanStr(obj.page2.rightSignatureImageUrl, '', 250000)
        : undefined,
    },
    cumulative:
      obj.cumulative && typeof obj.cumulative === 'object'
        ? {
            enabled: Boolean(obj.cumulative.enabled),
            terms: Array.isArray(obj.cumulative.terms)
              ? obj.cumulative.terms
                  .filter((t) => t && typeof t === 'object' && typeof t.examId === 'string')
                  .slice(0, 6)
                  .map((t, idx) => ({
                    examId: cleanStr(t.examId, `EXAM-${idx + 1}`, 40),
                    label: cleanStr(t.label, t.examId, 30),
                    weightPercent: cleanNum(t.weightPercent, 25, 0, 100),
                  }))
              : [],
            showWeightedFinalColumn:
              typeof obj.cumulative.showWeightedFinalColumn === 'boolean'
                ? obj.cumulative.showWeightedFinalColumn
                : true,
            showPromotionLine:
              typeof obj.cumulative.showPromotionLine === 'boolean'
                ? obj.cumulative.showPromotionLine
                : true,
            promotionTemplate: cleanStr(
              obj.cumulative.promotionTemplate,
              'ANNUAL RESULT: {{Result_Status}} · {{Promotion_Status}}',
              180
            ),
          }
        : undefined,
    customFonts,
    customBlocks,
  };
}

export type CanvaWordStarterPresetId =
  | 'blank-canvas'
  | 'official-pt'
  | 'official-sa'
  | 'royal-heritage'
  | 'cbse-holistic'
  | 'modern-single-page'
  | 'annual-cumulative'
  | 'canva-pro-royal-honors'
  | 'canva-pro-modern-magazine';

export interface CanvaWordStarterPresetMeta {
  id: CanvaWordStarterPresetId;
  name: string;
  badge: string;
  description: string;
  accentColor: string;
}

export const CANVA_WORD_STARTER_PRESETS: CanvaWordStarterPresetMeta[] = [
  {
    id: 'blank-canvas',
    name: 'Blank A4 Canvas (Design From Scratch)',
    badge: 'Start From Scratch',
    description:
      'Start with a clean A4 page and build your own report card from the ground up using custom 2-line tables, banners, merge tags, and toggles.',
    accentColor: '#2563EB',
  },
  {
    id: 'official-pt',
    name: 'SVA Official PT Report Card (PT-1 to PT-4)',
    badge: 'Official 2-Page',
    description:
      'Exact Saraswati Vidya Academy 2-page PT Report Card with Rockwell Extra Bold, Aptos, crisp 2-line MS Word double borders, and Page 2 Grading & Signatures.',
    accentColor: '#27457B',
  },
  {
    id: 'official-sa',
    name: 'SVA Official SA Report Book (SA-1 & SA-2)',
    badge: 'Official 3-Page',
    description:
      'Exact Saraswati Vidya Academy 3-page SA Report Book with crest cover, Baumans headings, 10-track scholastic breakdown (Hindi & CS split), and Page 3 Co-Scholastic Indicators.',
    accentColor: '#1E3A8A',
  },
  {
    id: 'royal-heritage',
    name: 'Royal Heritage Certificate Report Card',
    badge: 'Cinzel WebFont',
    description:
      'Ivory parchment tint, double A4 border frame, imported Cinzel display WebFont, and gold academic excellence banner.',
    accentColor: '#92400E',
  },
  {
    id: 'cbse-holistic',
    name: 'CBSE Holistic + Co-Scholastic Report Card',
    badge: 'Live Co-Scholastic',
    description:
      'Pulls real per-student Co-Scholastic grades (Work Ed, Art, Health & PE, Discipline) & House activities dynamically.',
    accentColor: '#065F46',
  },
  {
    id: 'modern-single-page',
    name: 'Modern Single-Page Executive Report Card',
    badge: 'Poppins 1-Page',
    description:
      'Compact 1-page A4 design with imported Poppins WebFont and an inline 3-column signature block at the bottom of Page 1.',
    accentColor: '#3730A3',
  },
  {
    id: 'annual-cumulative',
    name: 'Annual Multi-Term Cumulative Report Card',
    badge: 'Multi-Term + QR',
    description:
      'Combines PT-1, SA-1, PT-2 & SA-2 side-by-side with weighted final percentage, promotion status, photo box, and verification QR.',
    accentColor: '#0F766E',
  },
  {
    id: 'canva-pro-royal-honors',
    name: 'Canva Pro: Royal Crest Honours Certificate',
    badge: 'Curved + Gradients',
    description:
      'Gold certificate corner frame, arched Playfair school title, royal navy gradient banner, trophy & laurel vector badges, circular masked photo, and diagonal-split Word table.',
    accentColor: '#B45309',
  },
  {
    id: 'canva-pro-modern-magazine',
    name: 'Canva Pro: Editorial Magazine Report Card',
    badge: 'Arch Photo + Rich Text',
    description:
      'Soft parchment gradient page, modern minimal frame, arch-masked student portrait, starburst merit seal, and rich inline Word formatting.',
    accentColor: '#4F46E5',
  },
];

export function createCanvaWordStarterTemplate(
  paramsOrPresetId:
    | CanvaWordStarterPresetId
    | {
        presetId: CanvaWordStarterPresetId;
        id?: string;
        name?: string;
        logoUrl?: string;
      }
): ReportCardTemplateConfig {
  const params =
    typeof paramsOrPresetId === 'string'
      ? { presetId: paramsOrPresetId }
      : paramsOrPresetId;
  const { presetId, logoUrl } = params;
  const tplId = params.id || `tpl-${presetId}-${Date.now()}`;

  if (presetId === 'canva-pro-royal-honors') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'Canva Pro: Royal Crest Honours',
      preset: 'custom',
      logoUrl,
    });
    const playfairStack = "'Playfair Display', Georgia, serif";
    return {
      ...base,
      description:
        'Canva Pro showcase report card with gold certificate border, curved arched school title, gradient banner, vector emblems, circular masked photo, and diagonal-split Word table.',
      customFonts: [
        {
          id: 'gfont-playfair-display',
          familyName: 'Playfair Display',
          sourceType: 'google',
          cssUrl: buildGoogleFontCssUrl('Playfair Display'),
          fallbackStack: playfairStack,
        },
      ],
      pageSetup: {
        ...base.pageSetup,
        pageBorderStyle: 'none',
        pageBorderPreset: 'certificate-gold',
        pageBorderColor: '#B45309',
        pageBackgroundTint: '#FFFDF7',
        pageBackgroundGradient: 'linear-gradient(135deg, #FFFDF7 0%, #FEF3C7 100%)',
        showPage2GradingAndSignatures: false,
      },
      schoolHeader: {
        ...base.schoolHeader,
        visible: false,
      },
      titleBlock: {
        ...base.titleBlock,
        visible: false,
      },
      studentTable: {
        ...base.studentTable,
        visible: true,
        borderStyle: 'single',
      },
      subjectsTable: {
        ...base.subjectsTable,
        visible: true,
        borderStyle: 'single',
        zebraStripeColor: '#FEF9C3',
      },
      summaryAndRemarks: {
        ...base.summaryAndRemarks,
        showSummaryTable: true,
        showRemarksTable: true,
      },
      customBlocks: [
        {
          id: 'cpro-curved-school-title',
          kind: 'text',
          page: 1,
          pageNumber: 1,
          placement: 'beforeStudentTable',
          title: '{{School_Name}}',
          contentTemplate: '',
          fontFamily: playfairStack,
          fontSizePx: 25,
          textColor: '#1E3A8A',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          bold: true,
          curveAngleDeg: 38,
          textEffect: 'shadow',
          textEffectColor: '#F59E0B',
          layoutMode: 'flow',
          widthPercent: 100,
          minHeightPx: 76,
        },
        {
          id: 'cpro-gradient-banner',
          kind: 'banner',
          page: 1,
          pageNumber: 1,
          placement: 'beforeStudentTable',
          title: 'HONOURS PROGRESS REPORT · {{Exam_Heading}}',
          richTitleHtml:
            '<p style="text-align:center"><strong>HONOURS PROGRESS REPORT</strong> · <em>{{Exam_Heading}}</em></p>',
          contentTemplate: 'Session {{Session}} · House: {{House}} · Class {{Class_Section}}',
          richHtml:
            '<p style="text-align:center">Session <strong>{{Session}}</strong> · House: <strong>{{House}}</strong> · Class <strong>{{Class_Section}}</strong></p>',
          fontFamily: "'Montserrat', sans-serif",
          fontSizePx: 12,
          textColor: '#FFFFFF',
          backgroundColor: '#1E3A8A',
          backgroundGradient: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 55%, #2563EB 100%)',
          borderStyle: 'none',
          borderRadiusPx: 12,
          shadow: 'md',
          alignment: 'center',
          bold: true,
          layoutMode: 'flow',
          widthPercent: 100,
          paddingSize: 'normal',
        },
        {
          id: 'cpro-trophy-emblem',
          kind: 'shape',
          shapeType: 'rectangle',
          vectorGraphicId: 'trophy',
          page: 1,
          pageNumber: 1,
          placement: 'beforeStudentTable',
          title: '',
          contentTemplate: '',
          textColor: '#F59E0B',
          borderColor: '#B45309',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          layoutMode: 'free',
          xMm: 14,
          yMm: 12,
          widthPercent: 15,
          minHeightPx: 58,
          zIndex: 30,
        },
        {
          id: 'cpro-circle-photo',
          kind: 'photo',
          page: 1,
          pageNumber: 1,
          placement: 'beforeStudentTable',
          title: '{{Roll_No}}',
          contentTemplate: '',
          fontSizePx: 10,
          textColor: '#1E3A8A',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          imageHeightPx: 74,
          imageMask: 'circle',
          layoutMode: 'free',
          xMm: 168,
          yMm: 11,
          widthPercent: 18,
          minHeightPx: 82,
          zIndex: 30,
        },
        {
          id: 'cpro-holistic-matrix',
          kind: 'table',
          page: 1,
          pageNumber: 1,
          placement: 'afterRemarksTable',
          title: 'Co-Scholastic & Holistic Assessment Matrix',
          contentTemplate: '',
          fontSizePx: 11,
          textColor: '#0F172A',
          backgroundColor: '#FFFFFF',
          tableHeaderShading: '#1E3A8A',
          tableHeaderTextColor: '#FFFFFF',
          tableZebraColor: '#F8FAFC',
          borderStyle: 'single',
          borderColor: '#1E3A8A',
          alignment: 'center',
          paddingSize: 'compact',
          widthPercent: 100,
          tableRows: [
            { id: 'cpro-r0', cells: ['Area', 'Grade', 'House Merit', 'Attendance'] },
            {
              id: 'cpro-r1',
              cells: ['Art & Work Education', '{{Co_Art_Education}}', '{{House}}', '{{Attendance}}'],
            },
            {
              id: 'cpro-r2',
              cells: ['Health, PE & Discipline', '{{Co_Discipline}}', 'Rank #{{Class_Rank}}', '{{Result_Status}}'],
            },
          ],
          tableCellMeta: {
            '0:0': {
              diagonalSplit: {
                topRightLabel: 'METRIC',
                bottomLeftLabel: 'DOMAIN',
                lineColor: '#FFFFFF',
              },
            },
          },
        },
        {
          id: 'cpro-signatures-table',
          kind: 'table',
          page: 1,
          pageNumber: 1,
          placement: 'afterRemarksTable',
          title: '',
          contentTemplate: '',
          fontSizePx: 11,
          textColor: '#0F172A',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          bold: true,
          paddingSize: 'compact',
          widthPercent: 100,
          tableRows: [
            {
              id: 'cpro-sig-1',
              cells: ['Class Teacher', 'Principal with School Seal', 'Parent / Guardian'],
            },
          ],
        },
      ],
    };
  }

  if (presetId === 'canva-pro-modern-magazine') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'Canva Pro: Editorial Magazine',
      preset: 'custom',
      logoUrl,
    });
    const poppinsStack = "'Poppins', 'Aptos', sans-serif";
    return {
      ...base,
      description:
        'Editorial magazine report card with modern minimal frame, arch-masked student portrait, starburst merit seal, and rich inline Word formatting.',
      customFonts: [
        {
          id: 'gfont-poppins',
          familyName: 'Poppins',
          sourceType: 'google',
          cssUrl: buildGoogleFontCssUrl('Poppins'),
          fallbackStack: poppinsStack,
        },
      ],
      typography: {
        ...base.typography,
        bodyFont: poppinsStack,
      },
      pageSetup: {
        ...base.pageSetup,
        pageBorderStyle: 'none',
        pageBorderPreset: 'modern-minimal',
        pageBorderColor: '#4F46E5',
        pageBackgroundGradient: 'linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 100%)',
        showPage2GradingAndSignatures: false,
      },
      schoolHeader: {
        ...base.schoolHeader,
        visible: true,
        alignment: 'left',
      },
      titleBlock: {
        ...base.titleBlock,
        visible: true,
      },
      customBlocks: [
        {
          id: 'cmag-arch-photo',
          kind: 'photo',
          page: 1,
          pageNumber: 1,
          placement: 'beforeStudentTable',
          title: '{{Student_Name}}',
          contentTemplate: '',
          fontSizePx: 10,
          textColor: '#312E81',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          imageHeightPx: 86,
          imageMask: 'arch',
          layoutMode: 'free',
          xMm: 168,
          yMm: 12,
          widthPercent: 17,
          minHeightPx: 96,
          zIndex: 30,
        },
        {
          id: 'cmag-merit-seal',
          kind: 'shape',
          shapeType: 'rectangle',
          vectorGraphicId: 'ribbon-award',
          page: 1,
          pageNumber: 1,
          placement: 'afterRemarksTable',
          title: '',
          contentTemplate: '',
          textColor: '#4F46E5',
          borderColor: '#312E81',
          backgroundColor: 'transparent',
          borderStyle: 'none',
          alignment: 'center',
          layoutMode: 'free',
          xMm: 166,
          yMm: 230,
          widthPercent: 18,
          minHeightPx: 68,
          zIndex: 30,
        },
        {
          id: 'cmag-highlights-card',
          kind: 'text',
          page: 1,
          pageNumber: 1,
          placement: 'afterRemarksTable',
          title: 'Term Highlights & Teacher Checklist',
          richTitleHtml: '<p><strong>Term Highlights &amp; Mentorship Notes</strong></p>',
          contentTemplate:
            'Achieved {{Percentage}} ({{Grade}}) in {{Exam_Heading}} · House: {{House}}',
          richHtml:
            '<p>Achieved <strong><span style="color:#4F46E5">{{Percentage}}</span></strong> (Grade <strong>{{Grade}}</strong>) in {{Exam_Heading}} · House: <em>{{House}}</em>.</p><ul><li>Consistent academic engagement and classroom participation</li><li>Result Status: <strong>{{Result_Status}}</strong> · Attendance: {{Attendance}}</li></ul>',
          fontFamily: poppinsStack,
          fontSizePx: 11,
          textColor: '#1E293B',
          backgroundColor: '#FFFFFF',
          borderStyle: 'single',
          borderColor: '#C7D2FE',
          borderRadiusPx: 10,
          shadow: 'sm',
          alignment: 'left',
          paddingSize: 'normal',
          widthPercent: 100,
        },
      ],
    };
  }

  if (presetId === 'blank-canvas') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'Custom Report Card (From Scratch)',
      preset: 'custom',
      logoUrl,
    });
    return {
      ...base,
      description:
        'Custom report card designed from a blank A4 canvas. Toggle any official section on/off or build freely with Canva & MS Word blocks.',
      pageSetup: {
        ...base.pageSetup,
        pageBorderStyle: 'double',
        showPage2GradingAndSignatures: false,
      },
      schoolHeader: {
        ...base.schoolHeader,
        visible: true,
        showStudentPhotoBox: true,
      },
      titleBlock: {
        ...base.titleBlock,
        visible: true,
        reportTitle: 'ACADEMIC PROGRESS REPORT',
        examHeadingTemplate: '{{Exam_Heading}}',
      },
      studentTable: {
        ...base.studentTable,
        visible: false,
      },
      subjectsTable: {
        ...base.subjectsTable,
        visible: true,
      },
      summaryAndRemarks: {
        ...base.summaryAndRemarks,
        showSummaryTable: true,
        showRemarksTable: false,
      },
      customBlocks: [
        {
          id: 'scratch-student-card',
          kind: 'table',
          page: 1,
          placement: 'beforeStudentTable',
          title: 'STUDENT PROFILE',
          contentTemplate: '',
          fontSizePx: 13.5,
          textColor: '#0F172A',
          backgroundColor: '#F8FAFC',
          borderStyle: 'double',
          alignment: 'left',
          bold: true,
          tableRows: [
            {
              id: 'sc-r1',
              cells: ['Student Name: {{Student_Name}}', 'Roll No: {{Roll_No}}', 'Class: {{Class_Section}}'],
            },
            {
              id: 'sc-r2',
              cells: ['House: {{House}}', 'DOB: {{DOB}}', 'Attendance: {{Attendance}}'],
            },
          ],
        },
        {
          id: 'scratch-sig-strip',
          kind: 'table',
          page: 1,
          placement: 'afterRemarksTable',
          title: '',
          contentTemplate: '',
          fontSizePx: 12.5,
          textColor: '#0F172A',
          backgroundColor: '#FFFFFF',
          borderStyle: 'single',
          alignment: 'center',
          bold: true,
          tableRows: [
            {
              id: 'sig-r1',
              cells: ['Class Teacher Signature', 'Exam In-Charge', 'Principal with School Seal'],
            },
          ],
        },
      ],
    };
  }

  if (presetId === 'official-pt' || presetId === 'official-sa') {
    return createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name,
      preset: presetId,
      logoUrl,
    });
  }

  if (presetId === 'royal-heritage') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'Royal Heritage Certificate Report Card',
      preset: 'custom',
      logoUrl,
    });
    return {
      ...base,
      description:
        'Canva-styled Royal Heritage Certificate with Cinzel WebFont, ivory parchment background, outer double frame, and merit banner.',
      pageSetup: {
        ...base.pageSetup,
        pageBorderStyle: 'double',
        pageBackgroundTint: '#FFFDF7',
      },
      typography: {
        ...base.typography,
        schoolNameFont: "'Cinzel', 'Rockwell Extra Bold', Georgia, serif",
        schoolNameColor: '#1E293B',
      },
      customFonts: [
        {
          id: 'preset-font-cinzel',
          familyName: 'Cinzel',
          sourceType: 'google',
          cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&display=swap',
          fallbackStack: "'Cinzel', Georgia, serif",
        },
      ],
      customBlocks: [
        {
          id: 'heritage-banner-1',
          kind: 'banner',
          page: 1,
          placement: 'beforeStudentTable',
          title: 'CERTIFICATE OF ACADEMIC PROGRESS · SESSION {{Academic_Session}}',
          contentTemplate:
            'Awarded to {{Student_Name}} (Roll No. {{Roll_No}}, {{Class_Section}} · {{House}} House)',
          fontFamily: "'Cinzel', Georgia, serif",
          fontSizePx: 13.5,
          textColor: '#78350F',
          backgroundColor: '#FEF3C7',
          borderStyle: 'double',
          alignment: 'center',
          bold: true,
        },
      ],
    };
  }

  if (presetId === 'cbse-holistic') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'CBSE Holistic + Co-Scholastic Report Card',
      preset: 'official-sa',
      logoUrl,
    });
    return {
      ...base,
      description:
        'Complete Scholastic + Co-Scholastic CBSE Term Report Card with 2-line Co-Scholastic & House Activities table.',
      customBlocks: [
        {
          id: 'cbse-coscholastic-table',
          kind: 'table',
          page: 1,
          placement: 'afterSubjectsTable',
          title: 'PART II: CO-SCHOLASTIC AREAS & HOUSE ACTIVITIES ({{House}} HOUSE)',
          contentTemplate: '',
          fontSizePx: 13,
          textColor: '#000000',
          backgroundColor: '#FFFFFF',
          borderStyle: 'double',
          alignment: 'left',
          bold: true,
          tableRows: [
            {
              id: 'cs-row-head',
              cells: ['CO-SCHOLASTIC ACTIVITY / AREA', 'GRADE / ASSESSMENT (3-POINT SCALE A–C)'],
            },
            {
              id: 'cs-row-1',
              cells: ['Work Education / Skill Development', '{{CoScholastic_WorkEd}}'],
            },
            {
              id: 'cs-row-2',
              cells: ['Art & Cultural Education', '{{CoScholastic_Art}}'],
            },
            {
              id: 'cs-row-3',
              cells: ['Health, Physical Education & {{House}} House Sports', '{{CoScholastic_PE}}'],
            },
            {
              id: 'cs-row-4',
              cells: ['Discipline, Values & School Citizenship', '{{CoScholastic_Discipline}}'],
            },
          ],
        },
      ],
    };
  }

  if (presetId === 'annual-cumulative') {
    const base = createOfficialSvaReportCardTemplate({
      id: tplId,
      name: params.name || 'Annual Multi-Term Cumulative Report Card',
      preset: 'official-sa',
      logoUrl,
    });
    return {
      ...base,
      description:
        'Annual consolidated report card combining PT-1, SA-1, PT-2 & SA-2 with weighted final grade, promotion banner, passport photo box, and QR verification seal.',
      pageSetup: {
        ...base.pageSetup,
        pageBorderStyle: 'double',
        verificationQr: {
          enabled: true,
          placement: 'page1BottomRight',
          sizePx: 64,
          caption: 'Scan to Verify · {{Verification_Code}}',
        },
      },
      schoolHeader: {
        ...base.schoolHeader,
        showStudentPhotoBox: true,
        studentPhotoLabel: 'Student Photo',
      },
      titleBlock: {
        ...base.titleBlock,
        reportTitle: 'ANNUAL CONSOLIDATED PROGRESS REPORT',
        examHeadingTemplate: 'ACADEMIC SESSION {{Academic_Session}}',
      },
      subjectsTable: {
        ...base.subjectsTable,
        headerShading: '#EFF6FF',
        zebraStripeColor: '#F8FAFC',
        subjectNameAlign: 'left',
        cellDensity: 'compact',
      },
      studentTable: {
        ...base.studentTable,
        cellDensity: 'compact',
      },
      cumulative: {
        enabled: true,
        terms: [
          { examId: 'PT-1', label: 'PT-1', weightPercent: 10 },
          { examId: 'SA-1', label: 'SA-1', weightPercent: 40 },
          { examId: 'PT-2', label: 'PT-2', weightPercent: 10 },
          { examId: 'SA-2', label: 'SA-2', weightPercent: 40 },
        ],
        showWeightedFinalColumn: true,
        showPromotionLine: true,
        promotionTemplate: 'ANNUAL RESULT: {{Result_Status}} · {{Promotion_Status}}',
      },
    };
  }

  // modern-single-page
  const base = createOfficialSvaReportCardTemplate({
    id: tplId,
    name: params.name || 'Modern Single-Page Executive Report Card',
    preset: 'official-pt',
    logoUrl,
  });
  return {
    ...base,
    description:
      'Single-page A4 executive layout with imported Poppins WebFont and Page 1 signature verification strip.',
    pageSetup: {
      ...base.pageSetup,
      showPage2GradingAndSignatures: false,
      pageBorderStyle: 'single',
      footerText:
        'Grading Scale: A1 (91-100) · A2 (81-90) · B1 (71-80) · B2 (61-70) · C1 (51-60) · C2 (41-50) · D (33-40) · E (<33)',
    },
    typography: {
      ...base.typography,
      bodyFont: "'Poppins', 'Aptos', sans-serif",
      bodySizePx: 13.5,
      subjectTableSizePx: 13,
    },
    studentTable: {
      ...base.studentTable,
      cellDensity: 'compact',
    },
    subjectsTable: {
      ...base.subjectsTable,
      cellDensity: 'compact',
    },
    customFonts: [
      {
        id: 'preset-font-poppins',
        familyName: 'Poppins',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap',
        fallbackStack: "'Poppins', 'Aptos', sans-serif",
      },
    ],
    customBlocks: [
      {
        id: 'single-page-signatures',
        kind: 'table',
        page: 1,
        placement: 'afterRemarksTable',
        title: '',
        contentTemplate: '',
        fontSizePx: 12.5,
        textColor: '#000000',
        backgroundColor: '#FFFFFF',
        borderStyle: 'double',
        alignment: 'center',
        bold: true,
        tableRows: [
          {
            id: 'sig-row-1',
            cells: [
              'Signature of Class Teacher',
              'Signature of Principal with Seal',
              'Signature of Parent / Guardian',
            ],
          },
        ],
      },
    ],
  };
}

export function moveCustomBlock(
  blocks: WordCustomElementBlock[],
  blockId: string,
  direction: 'up' | 'down'
): WordCustomElementBlock[] {
  const index = blocks.findIndex((b) => b.id === blockId);
  if (index === -1) return blocks;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= blocks.length) return blocks;
  const copy = [...blocks];
  const [item] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, item);
  return copy;
}

export function duplicateCustomBlock(
  blocks: WordCustomElementBlock[],
  blockId: string
): { blocks: WordCustomElementBlock[]; newBlockId: string | null } {
  const index = blocks.findIndex((b) => b.id === blockId);
  if (index === -1) return { blocks, newBlockId: null };
  const source = blocks[index];
  const newBlockId = `block-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const clone: WordCustomElementBlock = {
    ...source,
    id: newBlockId,
    title: source.title ? `${source.title} (Copy)` : '',
    tableRows: source.tableRows
      ? source.tableRows.map((row, idx) => ({
          id: `${newBlockId}-r-${idx}`,
          cells: [...row.cells],
        }))
      : undefined,
  };
  const copy = [...blocks];
  copy.splice(index + 1, 0, clone);
  return { blocks: copy, newBlockId };
}

export function normalizePage1SectionOrder(raw: unknown): WordPage1SectionId[] {
  const validSet = new Set<WordPage1SectionId>(DEFAULT_PAGE1_SECTION_ORDER);
  const result: WordPage1SectionId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        validSet.has(item as WordPage1SectionId) &&
        !result.includes(item as WordPage1SectionId)
      ) {
        result.push(item as WordPage1SectionId);
      }
    }
  }
  for (const fallbackId of DEFAULT_PAGE1_SECTION_ORDER) {
    if (!result.includes(fallbackId)) {
      result.push(fallbackId);
    }
  }
  return result;
}

export function movePage1Section(
  order: WordPage1SectionId[] | undefined,
  sectionId: WordPage1SectionId,
  direction: 'up' | 'down'
): WordPage1SectionId[] {
  const current = normalizePage1SectionOrder(order);
  const index = current.indexOf(sectionId);
  if (index === -1) return current;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= current.length) return current;
  const next = [...current];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export type CanvaThemePaletteId =
  | 'official-sva'
  | 'royal-heritage'
  | 'emerald-academic'
  | 'crimson-crest'
  | 'modern-slate';

export interface CanvaThemePalette {
  id: CanvaThemePaletteId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
  schoolNameColor: string;
  pageBackgroundTint: string;
  pageBorderStyle: WordBorderStyle;
  studentHeaderShading: string;
  subjectHeaderShading: string;
  summaryShading: string;
}

export const CANVA_THEME_PALETTES: CanvaThemePalette[] = [
  {
    id: 'official-sva',
    name: 'Official SVA Navy',
    tagline: 'Exact Saraswati Vidya Academy white & navy',
    swatches: ['#27457B', '#FFFFFF', '#000000'],
    schoolNameColor: '#27457B',
    pageBackgroundTint: '#FFFFFF',
    pageBorderStyle: 'none',
    studentHeaderShading: '#FFFFFF',
    subjectHeaderShading: '#FFFFFF',
    summaryShading: '#FFFFFF',
  },
  {
    id: 'royal-heritage',
    name: 'Royal Heritage Gold',
    tagline: 'Ivory parchment with warm gold accents',
    swatches: ['#1E293B', '#FEF3C7', '#FFFDF7'],
    schoolNameColor: '#1E293B',
    pageBackgroundTint: '#FFFDF7',
    pageBorderStyle: 'double',
    studentHeaderShading: '#FFFBEB',
    subjectHeaderShading: '#FEF3C7',
    summaryShading: '#FEF3C7',
  },
  {
    id: 'emerald-academic',
    name: 'Emerald Academic',
    tagline: 'Fresh scholar green with mint table tint',
    swatches: ['#065F46', '#D1FAE5', '#F8FFFB'],
    schoolNameColor: '#065F46',
    pageBackgroundTint: '#F8FFFB',
    pageBorderStyle: 'single',
    studentHeaderShading: '#F0FDF4',
    subjectHeaderShading: '#ECFDF5',
    summaryShading: '#ECFDF5',
  },
  {
    id: 'crimson-crest',
    name: 'Crimson Crest',
    tagline: 'Traditional collegiate maroon & rose cream',
    swatches: ['#7F1D1D', '#FEE2E2', '#FFFBFB'],
    schoolNameColor: '#7F1D1D',
    pageBackgroundTint: '#FFFBFB',
    pageBorderStyle: 'double',
    studentHeaderShading: '#FFF5F5',
    subjectHeaderShading: '#FEF2F2',
    summaryShading: '#FEF2F2',
  },
  {
    id: 'modern-slate',
    name: 'Modern Executive Slate',
    tagline: 'Crisp minimalist monochrome slate framing',
    swatches: ['#0F172A', '#E2E8F0', '#FFFFFF'],
    schoolNameColor: '#0F172A',
    pageBackgroundTint: '#FFFFFF',
    pageBorderStyle: 'single',
    studentHeaderShading: '#F8FAFC',
    subjectHeaderShading: '#F1F5F9',
    summaryShading: '#F1F5F9',
  },
];

export function applyThemePaletteToTemplate(
  template: ReportCardTemplateConfig,
  paletteId: CanvaThemePaletteId
): ReportCardTemplateConfig {
  const palette = CANVA_THEME_PALETTES.find((p) => p.id === paletteId);
  if (!palette) return template;
  return {
    ...template,
    updatedAt: Date.now(),
    pageSetup: {
      ...template.pageSetup,
      pageBackgroundTint: palette.pageBackgroundTint,
      pageBorderStyle: palette.pageBorderStyle,
    },
    typography: {
      ...template.typography,
      schoolNameColor: palette.schoolNameColor,
    },
    studentTable: {
      ...template.studentTable,
      headerShading: palette.studentHeaderShading,
    },
    subjectsTable: {
      ...template.subjectsTable,
      headerShading: palette.subjectHeaderShading,
    },
    summaryAndRemarks: {
      ...template.summaryAndRemarks,
      summaryShading: palette.summaryShading,
    },
  };
}

export type CanvaFontPairingId =
  | 'official-sva'
  | 'royal-academic'
  | 'modern-executive'
  | 'editorial-classic'
  | 'clean-geometric';

export interface CanvaFontPairing {
  id: CanvaFontPairingId;
  name: string;
  previewLabel: string;
  description: string;
  schoolNameFont: string;
  affiliationFont: string;
  addressFont: string;
  bodyFont: string;
  requiredFonts: CustomFontAsset[];
}

export const CANVA_FONT_PAIRINGS: CanvaFontPairing[] = [
  {
    id: 'official-sva',
    name: 'Official SVA Standard',
    previewLabel: 'Rockwell Extra Bold + Aptos',
    description: 'Exact official SVA school crest header & CBSE table typography.',
    schoolNameFont: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
    affiliationFont: "'Montserrat', 'Aptos', 'Calibri', sans-serif",
    addressFont: "'Calibri', 'Aptos', sans-serif",
    bodyFont: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
    requiredFonts: [],
  },
  {
    id: 'royal-academic',
    name: 'Royal Academic Serif',
    previewLabel: 'Cinzel + Lora',
    description: 'Prestigious engraved school header paired with refined academic serif body.',
    schoolNameFont: "'Cinzel', 'Rockwell Extra Bold', Georgia, serif",
    affiliationFont: "'Lora', Georgia, serif",
    addressFont: "'Lora', Georgia, serif",
    bodyFont: "'Lora', Georgia, serif",
    requiredFonts: [
      {
        id: 'pairing-font-cinzel',
        familyName: 'Cinzel',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&display=swap',
        fallbackStack: "'Cinzel', Georgia, serif",
      },
      {
        id: 'pairing-font-lora',
        familyName: 'Lora',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;0,700;1,400&display=swap',
        fallbackStack: "'Lora', Georgia, serif",
      },
    ],
  },
  {
    id: 'modern-executive',
    name: 'Modern Executive Sans',
    previewLabel: 'Poppins + Plus Jakarta Sans',
    description: 'Clean contemporary Canva-grade geometry for crisp digital & print cards.',
    schoolNameFont: "'Poppins', 'Montserrat', sans-serif",
    affiliationFont: "'Plus Jakarta Sans', 'Aptos', sans-serif",
    addressFont: "'Plus Jakarta Sans', 'Aptos', sans-serif",
    bodyFont: "'Plus Jakarta Sans', 'Aptos', sans-serif",
    requiredFonts: [
      {
        id: 'pairing-font-poppins',
        familyName: 'Poppins',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap',
        fallbackStack: "'Poppins', sans-serif",
      },
      {
        id: 'pairing-font-jakarta',
        familyName: 'Plus Jakarta Sans',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
        fallbackStack: "'Plus Jakarta Sans', sans-serif",
      },
    ],
  },
  {
    id: 'editorial-classic',
    name: 'Editorial Classic',
    previewLabel: 'Playfair Display + Inter',
    description: 'High-contrast magazine serif school title with ultra-legible Inter tables.',
    schoolNameFont: "'Playfair Display', Georgia, serif",
    affiliationFont: "'Inter', 'Aptos', sans-serif",
    addressFont: "'Inter', 'Aptos', sans-serif",
    bodyFont: "'Inter', 'Aptos', sans-serif",
    requiredFonts: [
      {
        id: 'pairing-font-playfair',
        familyName: 'Playfair Display',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800&display=swap',
        fallbackStack: "'Playfair Display', Georgia, serif",
      },
      {
        id: 'pairing-font-inter',
        familyName: 'Inter',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
        fallbackStack: "'Inter', sans-serif",
      },
    ],
  },
  {
    id: 'clean-geometric',
    name: 'Clean Geometric',
    previewLabel: 'Montserrat + Nunito',
    description: 'Friendly, balanced school report card pairing ideal for primary & middle wings.',
    schoolNameFont: "'Montserrat', 'Aptos', sans-serif",
    affiliationFont: "'Nunito', 'Aptos', sans-serif",
    addressFont: "'Nunito', 'Aptos', sans-serif",
    bodyFont: "'Nunito', 'Aptos', sans-serif",
    requiredFonts: [
      {
        id: 'pairing-font-montserrat',
        familyName: 'Montserrat',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&display=swap',
        fallbackStack: "'Montserrat', sans-serif",
      },
      {
        id: 'pairing-font-nunito',
        familyName: 'Nunito',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&display=swap',
        fallbackStack: "'Nunito', sans-serif",
      },
    ],
  },
];

export function applyFontPairingToTemplate(
  template: ReportCardTemplateConfig,
  pairingId: CanvaFontPairingId
): ReportCardTemplateConfig {
  const pairing = CANVA_FONT_PAIRINGS.find((p) => p.id === pairingId);
  if (!pairing) return template;

  const existingFonts = [...(template.customFonts || [])];
  for (const reqFont of pairing.requiredFonts) {
    const alreadyExists = existingFonts.some(
      (f) => f.familyName.trim().toLowerCase() === reqFont.familyName.trim().toLowerCase()
    );
    if (!alreadyExists) {
      existingFonts.push(reqFont);
    }
  }

  return {
    ...template,
    updatedAt: Date.now(),
    customFonts: existingFonts,
    typography: {
      ...template.typography,
      schoolNameFont: pairing.schoolNameFont,
      affiliationFont: pairing.affiliationFont,
      addressFont: pairing.addressFont,
      bodyFont: pairing.bodyFont,
    },
  };
}

export const PRIMARY_5_POINT_GRADING_ROWS: WordGradingScaleRow[] = [
  { id: 'p-1', range: '90 – 100', grade: 'A* (Outstanding)' },
  { id: 'p-2', range: '75 – 89', grade: 'A (Excellent)' },
  { id: 'p-3', range: '56 – 74', grade: 'B (Very Good)' },
  { id: 'p-4', range: '35 – 55', grade: 'C (Good)' },
  { id: 'p-5', range: 'Below 35', grade: 'D (Needs Support)' },
];

export function getEffectiveGradingRows(
  page2?: WordTemplatePage2Config | null
): WordGradingScaleRow[] {
  if (page2?.customGradingRows && page2.customGradingRows.length > 0) {
    return page2.customGradingRows;
  }
  return REPORT_CARD_GRADING_SYSTEM.map((row, idx) => ({
    id: `cbse-${idx + 1}`,
    range: row.range,
    grade: row.grade,
  }));
}

export interface TemplatePrintReadinessReport {
  estimatedHeightMm: number;
  printableHeightMm: number;
  fillPercent: number;
  status: 'optimal' | 'tight' | 'overflow';
  summary: string;
  suggestions: string[];
}

export function analyzeTemplatePrintReadiness(
  template: ReportCardTemplateConfig,
  subjectCount = 7
): TemplatePrintReadinessReport {
  const paperDims = getPaperDimensionsMm(template.pageSetup);
  const pageHeightMm = paperDims.heightMm;
  const printableHeightMm = Math.max(
    100,
    pageHeightMm - template.pageSetup.margins.topMm - template.pageSetup.margins.bottomMm
  );

  let est = template.schoolHeader.visible === false ? 0 : 32; // School header block
  if (template.titleBlock.visible !== false) {
    if (template.titleBlock.reportTitle.trim()) est += 6.5;
    if (template.titleBlock.examHeadingTemplate.trim()) est += 8.5;
    if (template.titleBlock.subtitleText.trim()) est += 5.0;
  }
  if (template.summaryAndRemarks.customParagraphBeforeTables.trim()) est += 6.0;

  const fontScale = Math.max(0.85, Math.min(1.25, template.typography.bodySizePx / 14.5));
  const studentDensityMm =
    template.studentTable.cellDensity === 'compact'
      ? 5.8
      : template.studentTable.cellDensity === 'spacious'
      ? 8.4
      : 7.1;

  if (template.studentTable.visible) {
    const totalStudentRows = 6 + (template.studentTable.customExtraRows?.length || 0);
    est += totalStudentRows * studentDensityMm * fontScale + 5.0;
  }

  const subjectDensityMm =
    template.subjectsTable.cellDensity === 'compact'
      ? 5.9
      : template.subjectsTable.cellDensity === 'spacious'
      ? 8.6
      : 7.2;

  if (template.subjectsTable.visible) {
    const safeSubjects = Math.max(1, subjectCount);
    est += (safeSubjects + 1.2) * subjectDensityMm * fontScale + 5.5;
  }

  if (template.summaryAndRemarks.showSummaryTable) {
    est += 8.2 * fontScale + 5.0;
  }

  if (template.summaryAndRemarks.showRemarksTable) {
    est += 11.0 * fontScale + 5.0;
  }

  if (template.summaryAndRemarks.customParagraphAfterTables.trim()) est += 6.0;
  if (template.pageSetup.footerText.trim()) est += 8.0;

  const page1Blocks = (template.customBlocks || []).filter(
    (b) => b.page === 1 && b.layoutMode !== 'free'
  );
  for (const blk of page1Blocks) {
    const padMm =
      blk.paddingSize === 'compact' ? 3.5 : blk.paddingSize === 'spacious' ? 8.5 : 5.5;
    if (blk.kind === 'divider') {
      est += 4.0 + padMm * 0.4;
    } else if (blk.kind === 'image') {
      est += (blk.imageHeightPx || 72) * 0.264583 + 8.0 + padMm;
    } else if (blk.kind === 'table') {
      const rows = Math.max(1, blk.tableRows?.length || 2);
      est += rows * 7.2 + (blk.title ? 6.5 : 0) + padMm;
    } else {
      est += 13.5 + (blk.title ? 5.0 : 0) + padMm;
    }
  }

  const estimatedHeightMm = Math.round(est);
  const fillPercent = Math.round((estimatedHeightMm / printableHeightMm) * 100);
  const suggestions: string[] = [];

  // Detect any free-drag custom blocks positioned outside printable page margins
  const freeBlocksOutOfBounds = (template.customBlocks || []).filter((b) => {
    if (b.layoutMode !== 'free') return false;
    const x = b.xMm ?? template.pageSetup.margins.leftMm;
    const y = b.yMm ?? template.pageSetup.margins.topMm;
    const contentW = Math.max(
      40,
      paperDims.widthMm - template.pageSetup.margins.leftMm - template.pageSetup.margins.rightMm
    );
    const blockW = (contentW * Math.min(100, Math.max(15, b.widthPercent || 100))) / 100;
    return (
      x < 4 ||
      y < 4 ||
      x + blockW > paperDims.widthMm - 4 ||
      y > paperDims.heightMm - 18
    );
  });

  if (freeBlocksOutOfBounds.length > 0) {
    suggestions.push(
      `${freeBlocksOutOfBounds.length} free-drag block(s) sit near/outside printable edges — click Snap Inside Margins.`
    );
  }

  if (fillPercent > 100) {
    if (
      template.studentTable.cellDensity !== 'compact' ||
      template.subjectsTable.cellDensity !== 'compact'
    ) {
      suggestions.push('Switch table cell spacing to Compact.');
    }
    if (template.pageSetup.margins.topMm > 9 || template.pageSetup.margins.bottomMm > 11) {
      suggestions.push('Reduce top & bottom page margins.');
    }
    if (page1Blocks.length > 0) {
      suggestions.push('Move extra Canva blocks to Page 2 or use Compact block padding.');
    }
  } else if (fillPercent > 88) {
    suggestions.push('Page 1 is nearly full; verify with Print Preview before bulk printing.');
  }

  const status: 'optimal' | 'tight' | 'overflow' =
    fillPercent > 100 || freeBlocksOutOfBounds.length > 0
      ? 'overflow'
      : fillPercent > 88
      ? 'tight'
      : 'optimal';

  const summary =
    freeBlocksOutOfBounds.length > 0 && fillPercent <= 100
      ? `${freeBlocksOutOfBounds.length} free block(s) near page edge (~${fillPercent}% height)`
      : status === 'overflow'
      ? `May overflow Page 1 (~${fillPercent}% of ${paperDims.paperSize} height)`
      : status === 'tight'
      ? `Tight 1-page fit (~${fillPercent}% of ${paperDims.paperSize} height)`
      : `Fits Page 1 cleanly (~${fillPercent}% of ${paperDims.paperSize} height)`;

  return {
    estimatedHeightMm,
    printableHeightMm: Math.round(printableHeightMm),
    fillPercent,
    status,
    summary,
    suggestions,
  };
}

export function snapFreeBlocksWithinPageMargins(
  template: ReportCardTemplateConfig
): ReportCardTemplateConfig {
  const paperDims = getPaperDimensionsMm(template.pageSetup);
  const leftM = template.pageSetup.margins.leftMm ?? 12;
  const rightM = template.pageSetup.margins.rightMm ?? 12;
  const topM = template.pageSetup.margins.topMm ?? 10;
  const bottomM = template.pageSetup.margins.bottomMm ?? 12;
  const contentW = Math.max(40, paperDims.widthMm - leftM - rightM);

  return {
    ...template,
    updatedAt: Date.now(),
    customBlocks: (template.customBlocks || []).map((b) => {
      if (b.layoutMode !== 'free') return b;
      const widthPct = Math.min(100, Math.max(15, b.widthPercent || 100));
      const blockW = (contentW * widthPct) / 100;
      const maxX = Math.max(leftM, paperDims.widthMm - rightM - blockW);
      const maxY = Math.max(topM, paperDims.heightMm - bottomM - 22);
      const nextX = Number(Math.max(leftM, Math.min(maxX, b.xMm ?? leftM)).toFixed(1));
      const nextY = Number(Math.max(topM, Math.min(maxY, b.yMm ?? topM)).toFixed(1));
      return {
        ...b,
        xMm: nextX,
        yMm: nextY,
      };
    }),
  };
}

export function autoFitTemplateToOnePage(
  template: ReportCardTemplateConfig
): ReportCardTemplateConfig {
  return {
    ...template,
    updatedAt: Date.now(),
    pageSetup: {
      ...template.pageSetup,
      margins: {
        topMm: Math.min(template.pageSetup.margins.topMm, 8),
        rightMm: Math.min(template.pageSetup.margins.rightMm, 11),
        bottomMm: Math.min(template.pageSetup.margins.bottomMm, 10),
        leftMm: Math.min(template.pageSetup.margins.leftMm, 11),
      },
    },
    typography: {
      ...template.typography,
      bodySizePx: Math.min(template.typography.bodySizePx, 13),
      subjectTableSizePx: Math.min(template.typography.subjectTableSizePx, 12),
    },
    studentTable: {
      ...template.studentTable,
      cellDensity: 'compact',
    },
    subjectsTable: {
      ...template.subjectsTable,
      cellDensity: 'compact',
    },
    customBlocks: (template.customBlocks || []).map((b) =>
      b.page === 1 ? { ...b, paddingSize: 'compact' as WordTableDensity } : b
    ),
  };
}

export interface CumulativeSubjectRowResult {
  subjectName: string;
  termScores: Array<{
    examId: string;
    label: string;
    obtained: number | 'AB' | null;
    maxMarks: number;
    display: string;
  }>;
  weightedPercent: number;
  finalGrade: string;
}

export interface StudentCumulativeSummary {
  terms: WordCumulativeExamTerm[];
  rows: CumulativeSubjectRowResult[];
  overallWeightedPercent: number;
  overallFinalGrade: string;
  overallStatus: 'PASS' | 'FAIL' | 'COMPARTMENT' | 'ABSENT';
  promotionText: string;
}

export function computeStudentCumulativeSummary(params: {
  studentId: string;
  studentSection: string;
  subjects: string[];
  allExamMarks?: Record<string, Record<string, Record<string, number | 'AB' | null>>>;
  examConfigs?: Record<string, ExamConfig>;
  cumulative: WordTemplateCumulativeConfig;
  fallbackResult?: ComputedStudentResult;
  currentExamId?: string;
}): StudentCumulativeSummary {
  const {
    studentId,
    studentSection,
    subjects,
    allExamMarks = {},
    examConfigs = {},
    cumulative,
    fallbackResult,
    currentExamId,
  } = params;
  const activeTerms = cumulative.terms.filter((t) => t.examId.trim());

  const rows: CumulativeSubjectRowResult[] = subjects.map((subName) => {
    let weightedSum = 0;
    let totalWeightUsed = 0;
    const subLower = subName.trim().toLowerCase();

    const termScores = activeTerms.map((term) => {
      const cfg = examConfigs[term.examId];
      const effCfg = cfg ? getEffectiveExamConfigForClass(cfg, studentSection) : undefined;
      const subCfg = effCfg?.subjects.find(
        (s) => s.name.trim().toLowerCase() === subLower
      );
      const maxMarks = subCfg?.maxMarks || (isPtExam(term.examId) ? 20 : 100);

      const stuExamMap = allExamMarks[term.examId]?.[studentId];
      let obtained: number | 'AB' | null = stuExamMap?.[subName] ?? null;
      if (obtained === null && stuExamMap) {
        const matchedEntry = Object.entries(stuExamMap).find(
          ([k]) => k.trim().toLowerCase() === subLower
        );
        if (matchedEntry && matchedEntry[1] !== undefined) {
          obtained = matchedEntry[1];
        }
      }
      if (
        obtained === null &&
        fallbackResult &&
        (!stuExamMap || (currentExamId && term.examId === currentExamId))
      ) {
        const matchSub = fallbackResult.subjectDetails.find(
          (sd) => sd.name.trim().toLowerCase() === subLower
        );
        if (matchSub && matchSub.obtained !== null && matchSub.obtained !== undefined) {
          obtained = matchSub.obtained;
        }
      }

      if (typeof obtained === 'number' && maxMarks > 0 && term.weightPercent > 0) {
        weightedSum += (obtained / maxMarks) * 100 * term.weightPercent;
        totalWeightUsed += term.weightPercent;
      }

      const display =
        obtained === 'AB'
          ? 'AB'
          : typeof obtained === 'number'
          ? `${obtained}/${maxMarks}`
          : '-';

      return {
        examId: term.examId,
        label: term.label || term.examId,
        obtained,
        maxMarks,
        display,
      };
    });

    const weightedPercent =
      totalWeightUsed > 0 ? Math.round((weightedSum / totalWeightUsed) * 100) / 100 : 0;
    const finalGrade = totalWeightUsed > 0 ? computeGrade(weightedPercent) : '-';

    return {
      subjectName: subName,
      termScores,
      weightedPercent,
      finalGrade,
    };
  });

  const scoredRows = rows.filter((r) => r.finalGrade !== '-');
  const overallWeightedPercent =
    scoredRows.length > 0
      ? Math.round(
          (scoredRows.reduce((acc, r) => acc + r.weightedPercent, 0) / scoredRows.length) * 100
        ) / 100
      : fallbackResult?.percentage || 0;
  const overallFinalGrade =
    scoredRows.length > 0 ? computeGrade(overallWeightedPercent) : fallbackResult?.grade || '-';
  const overallStatus: 'PASS' | 'FAIL' | 'COMPARTMENT' | 'ABSENT' =
    scoredRows.length === 0
      ? fallbackResult?.status || 'PASS'
      : overallWeightedPercent >= 33
      ? 'PASS'
      : 'FAIL';

  const promotionLabel =
    overallStatus === 'PASS'
      ? 'Promoted to Next Class'
      : overallStatus === 'ABSENT'
      ? 'Result Withheld (Absent)'
      : 'Needs Improvement / Compartment';

  const promotionText = (
    cumulative.promotionTemplate || 'ANNUAL RESULT: {{Result_Status}} · {{Promotion_Status}}'
  )
    .replace(/\{\{\s*Result_Status\s*\}\}/gi, overallStatus)
    .replace(/\{\{\s*Promotion_Status\s*\}\}/gi, promotionLabel)
    .replace(/\{\{\s*Percentage\s*\}\}/gi, `${overallWeightedPercent.toFixed(2)}%`)
    .replace(/\{\{\s*Grade\s*\}\}/gi, overallFinalGrade);

  return {
    terms: activeTerms,
    rows,
    overallWeightedPercent,
    overallFinalGrade,
    overallStatus,
    promotionText,
  };
}

function computeShortVerificationHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
}

export function buildReportCardVerificationPayload(params: {
  examId: string;
  examInfo?: Partial<ExamInfo>;
  result: ComputedStudentResult;
}): { payload: string; code: string } {
  const { examId, examInfo, result } = params;
  const schoolCode = examInfo?.schoolCode || SVA_EXAM_INFO.schoolCode;
  const session = examInfo?.academicSession || SVA_EXAM_INFO.academicSession || '2025-26';
  const pct = formatPtPercentage(result.totalObtained, result.totalMax);
  const core = `SVA|SC:${schoolCode}|SES:${session}|EX:${examId}|ROLL:${result.student.rollNo}|NAME:${result.student.name}|CLS:${result.student.section}|TOT:${result.totalObtained}/${result.totalMax}|PCT:${pct}%|GR:${result.grade}`;
  const code = `VER-${computeShortVerificationHash(core)}`;
  return {
    payload: `${core}|${code}`,
    code,
  };
}

export function buildQrMatrix(payload: string): { size: number; modules: boolean[][] } {
  try {
    const qr = QRCode.create(payload || 'SVA', { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const modules: boolean[][] = [];
    for (let r = 0; r < size; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < size; c++) {
        row.push(Boolean(qr.modules.get(r, c)));
      }
      modules.push(row);
    }
    return { size, modules };
  } catch {
    return { size: 0, modules: [] };
  }
}

export function buildParentShareSummaryText(params: {
  examId: string;
  examConfig?: ExamConfig;
  examInfo?: Partial<ExamInfo>;
  result: ComputedStudentResult;
}): string {
  const { examId, examConfig, examInfo, result } = params;
  const schoolName = examInfo?.schoolName || SVA_EXAM_INFO.schoolName;
  const session = examInfo?.academicSession || SVA_EXAM_INFO.academicSession || '2025-26';
  const examTitle = examConfig?.name || getPtExamHeading(examId);
  const pct = formatPtPercentage(result.totalObtained, result.totalMax);
  const verification = buildReportCardVerificationPayload({ examId, examInfo, result });

  const subjectLines = result.subjectDetails.map((sub) => {
    const score =
      sub.obtained === 'AB'
        ? 'AB'
        : sub.obtained !== null && sub.obtained !== undefined
        ? `${sub.obtained}/${sub.maxMarks}`
        : '-';
    return `• ${sub.name}: ${score} (${sub.grade})`;
  });

  return [
    `*${schoolName}*`,
    `Progress Report · ${examTitle} (${session})`,
    `Student: ${result.student.name} (Roll ${result.student.rollNo}, ${result.student.class} - ${result.student.section})`,
    result.student.house ? `House: ${result.student.house}` : '',
    '',
    '*Subject-wise Performance:*',
    ...subjectLines,
    '',
    `*Total:* ${result.totalObtained}/${result.totalMax} | *Percentage:* ${pct}% | *Grade:* ${result.grade} (${result.status})`,
    `Verification Code: ${verification.code}`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function resolveActiveTemplateForExam(params: {
  examId: string;
  templates?: ReportCardTemplateConfig[];
  assignments?: ExamTemplateAssignmentMap;
}): ReportCardTemplateConfig | null {
  const { examId, templates, assignments } = params;
  if (!assignments || !templates || templates.length === 0) return null;
  const assignedId = assignments[examId] || assignments['*'];
  if (!assignedId || assignedId === OFFICIAL_TEMPLATE_ID) return null;
  return templates.find((t) => t.id === assignedId) || null;
}

export function createTrueBlankCanvasTemplate(params?: {
  id?: string;
  name?: string;
  paperSize?: WordPaperSize;
  orientation?: WordPageOrientation;
  logoUrl?: string;
}): ReportCardTemplateConfig {
  const base = createOfficialSvaReportCardTemplate({
    id: params?.id || `tpl-blank-${Date.now()}`,
    name: params?.name || 'Blank Canvas Report Card',
    preset: 'custom',
    logoUrl: params?.logoUrl,
  });
  return {
    ...base,
    description:
      'True empty white canvas. Click anywhere on the page to type or insert headings, tables, logos, and live student data chips from the Left Canva Palette.',
    pageSetup: {
      ...base.pageSetup,
      paperSize: params?.paperSize || 'A4',
      orientation: params?.orientation || 'portrait',
      pageBorderStyle: 'none',
      showPage2GradingAndSignatures: false,
    },
    schoolHeader: {
      ...base.schoolHeader,
      visible: false,
      showStudentPhotoBox: false,
    },
    titleBlock: {
      ...base.titleBlock,
      visible: false,
    },
    studentTable: {
      ...base.studentTable,
      visible: false,
    },
    subjectsTable: {
      ...base.subjectsTable,
      visible: false,
    },
    summaryAndRemarks: {
      ...base.summaryAndRemarks,
      showSummaryTable: false,
      showRemarksTable: false,
    },
    customBlocks: [],
  };
}

export function createCustomGridTableBlock(params: {
  rows: number;
  cols: number;
  page?: 1 | 2;
  placement?: WordCustomElementBlock['placement'];
  borderStyle?: WordBorderStyle;
  layoutMode?: WordBlockLayoutMode;
  xMm?: number;
  yMm?: number;
  widthPercent?: number;
  title?: string;
}): WordCustomElementBlock {
  const safeRows = Math.max(1, Math.min(20, Math.round(params.rows || 3)));
  const safeCols = Math.max(1, Math.min(10, Math.round(params.cols || 3)));
  const blockId = `tbl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const tableRows = Array.from({ length: safeRows }, (_, rIdx) => ({
    id: `${blockId}-r-${rIdx + 1}`,
    cells: Array.from({ length: safeCols }, (__, cIdx) =>
      rIdx === 0 ? `COLUMN ${cIdx + 1}` : ''
    ),
  }));

  return {
    id: blockId,
    kind: 'table',
    page: params.page === 2 ? 2 : 1,
    placement: params.placement || 'afterSubjectsTable',
    title: params.title ?? '',
    contentTemplate: '',
    fontSizePx: 13.5,
    textColor: '#000000',
    backgroundColor: '#FFFFFF',
    borderStyle: params.borderStyle || 'double',
    alignment: 'center',
    bold: true,
    paddingSize: 'normal',
    layoutMode: params.layoutMode || 'flow',
    xMm: params.xMm,
    yMm: params.yMm,
    widthPercent: params.widthPercent ?? 100,
    tableRows,
  };
}

export type SmartTablePresetId =
  | 'subject-marks-grid'
  | 'student-profile-4col'
  | 'co-scholastic-rubric'
  | 'attendance-health-card'
  | 'house-merit-card'
  | 'grading-scale-compact'
  | 'signature-seal-3col';

export interface SmartTablePresetMeta {
  id: SmartTablePresetId;
  title: string;
  subtitle: string;
  badge: string;
}

export const SMART_TABLE_PRESETS: SmartTablePresetMeta[] = [
  {
    id: 'subject-marks-grid',
    title: 'Scholastic Subject Marks Table (Live Data)',
    subtitle: '6 subjects + Grand Total, Percentage, Grade & Result row',
    badge: '6×4 Live Marks',
  },
  {
    id: 'student-profile-4col',
    title: 'Student Profile & Parents 4-Column Grid',
    subtitle: 'Name, Roll No, Class, DOB, Parents, House & Attendance',
    badge: '4×4 Profile',
  },
  {
    id: 'co-scholastic-rubric',
    title: 'CBSE Co-Scholastic & Discipline Rubric',
    subtitle: 'Work Ed, Art, Health & PE, and Discipline grades',
    badge: '5×3 CBSE',
  },
  {
    id: 'attendance-health-card',
    title: 'Side-by-Side Attendance & Health Vitals (50% Width)',
    subtitle: 'Pairs side-by-side in a 2-column row on the sheet',
    badge: '48% Inline',
  },
  {
    id: 'house-merit-card',
    title: 'Side-by-Side House & Rank Merit Card (50% Width)',
    subtitle: 'Pairs next to Attendance card in a 2-column row',
    badge: '48% Inline',
  },
  {
    id: 'grading-scale-compact',
    title: 'Compact 9-Point CBSE Grading Key Table',
    subtitle: 'A1 to E marks range reference table for Page 1 or 2',
    badge: '3×9 Key',
  },
  {
    id: 'signature-seal-3col',
    title: '3-Column Signatures & Verification Seal Box',
    subtitle: 'Class Teacher, Exam In-Charge & Principal signature grid',
    badge: '2×3 Sign',
  },
];

export function createSmartReportCardTableBlock(params: {
  presetId: SmartTablePresetId;
  page?: 1 | 2;
  placement?: WordCustomElementBlock['placement'];
  layoutMode?: WordBlockLayoutMode;
}): WordCustomElementBlock {
  const blockId = `smart-${params.presetId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const page = params.page === 2 ? 2 : 1;
  const placement = params.placement || 'beforeStudentTable';
  const layoutMode = params.layoutMode || 'flow';

  if (params.presetId === 'subject-marks-grid') {
    const rawRows = [
      ['SUBJECT', 'MAX MARKS', 'MARKS OBTAINED', 'GRADE'],
      ['English', '{{Subject_English_Max}}', '{{Subject_English_Obtained}}', '{{Subject_English_Grade}}'],
      ['Hindi', '{{Subject_Hindi_Max}}', '{{Subject_Hindi_Obtained}}', '{{Subject_Hindi_Grade}}'],
      ['Marathi', '{{Subject_Marathi_Max}}', '{{Subject_Marathi_Obtained}}', '{{Subject_Marathi_Grade}}'],
      ['Mathematics', '{{Subject_Maths_Max}}', '{{Subject_Maths_Obtained}}', '{{Subject_Maths_Grade}}'],
      ['Science', '{{Subject_Science_Max}}', '{{Subject_Science_Obtained}}', '{{Subject_Science_Grade}}'],
      ['Social Science', '{{Subject_Social_Science_Max}}', '{{Subject_Social_Science_Obtained}}', '{{Subject_Social_Science_Grade}}'],
      ['GRAND TOTAL: {{Total_Marks}}', 'PERCENTAGE: {{Percentage}}', 'GRADE: {{Grade}}', 'RESULT: {{Result_Status}}'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'center',
      widthPercent: 100,
      title: 'SCHOLASTIC PERFORMANCE ({{Exam_Code}})',
      contentTemplate: '',
      fontSizePx: 13.5,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#EFF6FF',
      tableHeaderTextColor: '#1E3A8A',
      tableZebraColor: '#F8FAFC',
      tableColumnRatioPreset: 'subject-wide',
      highlightLastRow: true,
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'normal',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  if (params.presetId === 'student-profile-4col') {
    const rawRows = [
      ['STUDENT PROFILE', '{{Student_Name}}', 'ROLL NO.', '{{Roll_No}}'],
      ['Class & Section:', '{{Class_Section}}', 'Date of Birth:', '{{DOB}}'],
      ["Father's Name:", '{{Father_Name}}', "Mother's Name:", '{{Mother_Name}}'],
      ['House:', '{{House}}', 'Attendance:', '{{Attendance}}'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'center',
      widthPercent: 100,
      title: '',
      contentTemplate: '',
      fontSizePx: 13.5,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#F1F5F9',
      tableHeaderTextColor: '#0F172A',
      tableColumnRatioPreset: 'profile-4col',
      borderStyle: 'double',
      alignment: 'left',
      bold: true,
      paddingSize: 'normal',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  if (params.presetId === 'co-scholastic-rubric') {
    const rawRows = [
      ['CO-SCHOLASTIC AREA', 'TERM GRADE', 'TEACHER OBSERVATION'],
      ['Work Education', '{{CoScholastic_WorkEd}}', 'Active & Collaborative'],
      ['Art Education', '{{CoScholastic_Art}}', 'Creative Expression'],
      ['Health & Physical Education', '{{CoScholastic_PE}}', '{{House}} House Sports'],
      ['Discipline & Values', '{{CoScholastic_Discipline}}', 'Exemplary Conduct'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'center',
      widthPercent: 100,
      title: 'CO-SCHOLASTIC & DISCIPLINE ASSESSMENT',
      contentTemplate: '',
      fontSizePx: 13,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#ECFDF5',
      tableHeaderTextColor: '#065F46',
      tableZebraColor: '#F8FAFC',
      tableColumnRatioPreset: 'subject-wide',
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  if (params.presetId === 'attendance-health-card') {
    const rawRows = [
      ['ATTENDANCE & VITALS', 'RECORD'],
      ['Total Attendance', '{{Attendance}}'],
      ['Height (cm)', '{{Height}}'],
      ['Weight (kg)', '{{Weight}}'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'inline-row',
      widthPercent: 48,
      title: '',
      contentTemplate: '',
      fontSizePx: 12.5,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#EFF6FF',
      tableHeaderTextColor: '#1E3A8A',
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  if (params.presetId === 'house-merit-card') {
    const rawRows = [
      ['MERIT & HOUSE STANDING', 'STATUS'],
      ['School House', '{{House}}'],
      ['Class Rank / Standing', '{{Class_Rank}} ({{Grade}})'],
      ['Promotion Status', '{{Promotion_Status}}'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'inline-row',
      widthPercent: 48,
      title: '',
      contentTemplate: '',
      fontSizePx: 12.5,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#FEF3C7',
      tableHeaderTextColor: '#92400E',
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  if (params.presetId === 'grading-scale-compact') {
    const rawRows = [
      ['MARKS RANGE', '91-100', '81-90', '71-80', '61-70', '51-60', '41-50', '33-40', 'Below 33'],
      ['CBSE GRADE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E (Needs Imp.)'],
    ];
    return {
      id: blockId,
      kind: 'table',
      page,
      placement,
      layoutMode,
      blockAlign: 'center',
      widthPercent: 100,
      title: '9-POINT SCHOLASTIC GRADING SCALE',
      contentTemplate: '',
      fontSizePx: 11.5,
      textColor: '#000000',
      backgroundColor: '#FFFFFF',
      tableHeaderShading: '#F1F5F9',
      tableHeaderTextColor: '#0F172A',
      borderStyle: 'single',
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
    };
  }

  // 'signature-seal-3col'
  const rawRows = [
    ['CLASS TEACHER', 'EXAMINATION IN-CHARGE', 'PRINCIPAL ({{School_Name}})'],
    ['Signature: ________________', 'Signature: ________________', 'Seal & Sign · {{Verification_Code}}'],
  ];
  return {
    id: blockId,
    kind: 'table',
    page,
    placement,
    layoutMode,
    blockAlign: 'center',
    widthPercent: 100,
    title: '',
    contentTemplate: '',
    fontSizePx: 12.5,
    textColor: '#000000',
    backgroundColor: '#FFFFFF',
    tableHeaderShading: '#F8FAFC',
    tableHeaderTextColor: '#0F172A',
    borderStyle: 'double',
    alignment: 'center',
    bold: true,
    paddingSize: 'spacious',
    tableRows: rawRows.map((cells, idx) => ({ id: `${blockId}-r-${idx}`, cells })),
  };
}

export function insertTableRowAt(
  block: WordCustomElementBlock,
  rowIndex: number,
  position: 'above' | 'below' = 'below'
): WordCustomElementBlock {
  const existingRows = block.tableRows || [];
  if (existingRows.length >= 20) return block;
  const colCount = existingRows[0]?.cells.length || 2;
  const clampedIdx = Math.max(0, Math.min(existingRows.length - 1, rowIndex));
  const insertAt = position === 'above' ? clampedIdx : clampedIdx + 1;
  const newRow = {
    id: `${block.id}-r-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    cells: Array.from({ length: colCount }, () => ''),
  };
  const nextRows = [
    ...existingRows.slice(0, insertAt),
    newRow,
    ...existingRows.slice(insertAt),
  ];
  return { ...block, tableRows: nextRows };
}

export function deleteTableRowAt(
  block: WordCustomElementBlock,
  rowIndex: number
): WordCustomElementBlock {
  const existingRows = block.tableRows || [];
  if (existingRows.length <= 1) return block;
  if (rowIndex < 0 || rowIndex >= existingRows.length) return block;
  return {
    ...block,
    tableRows: existingRows.filter((_, idx) => idx !== rowIndex),
  };
}

export function moveTableRow(
  block: WordCustomElementBlock,
  rowIndex: number,
  direction: 'up' | 'down'
): WordCustomElementBlock {
  const existingRows = [...(block.tableRows || [])];
  const targetIndex = direction === 'up' ? rowIndex - 1 : rowIndex + 1;
  if (
    rowIndex < 0 ||
    rowIndex >= existingRows.length ||
    targetIndex < 0 ||
    targetIndex >= existingRows.length
  ) {
    return block;
  }
  const temp = existingRows[rowIndex];
  existingRows[rowIndex] = existingRows[targetIndex];
  existingRows[targetIndex] = temp;
  return { ...block, tableRows: existingRows };
}

export function insertTableColumnAt(
  block: WordCustomElementBlock,
  colIndex: number,
  position: 'left' | 'right' = 'right'
): WordCustomElementBlock {
  const existingRows = block.tableRows || [];
  const colCount = existingRows[0]?.cells.length || 0;
  if (colCount === 0 || colCount >= 10) return block;
  const clampedCol = Math.max(0, Math.min(colCount - 1, colIndex));
  const insertAt = position === 'left' ? clampedCol : clampedCol + 1;
  const nextRows = existingRows.map((row, rIdx) => ({
    ...row,
    cells: [
      ...row.cells.slice(0, insertAt),
      rIdx === 0 ? `COLUMN ${insertAt + 1}` : '',
      ...row.cells.slice(insertAt),
    ],
  }));
  return { ...block, tableRows: nextRows };
}

export function deleteTableColumnAt(
  block: WordCustomElementBlock,
  colIndex: number
): WordCustomElementBlock {
  const existingRows = block.tableRows || [];
  const colCount = existingRows[0]?.cells.length || 0;
  if (colCount <= 1 || colIndex < 0 || colIndex >= colCount) return block;
  return {
    ...block,
    tableRows: existingRows.map((row) => ({
      ...row,
      cells: row.cells.filter((_, cIdx) => cIdx !== colIndex),
    })),
  };
}

export function alignCustomBlockOnPage(
  block: WordCustomElementBlock,
  target: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom',
  pageSetup: {
    paperSize?: WordPaperSize;
    orientation?: WordPageOrientation;
    margins?: WordPageMargins;
  }
): WordCustomElementBlock {
  const dims = getPaperDimensionsMm(pageSetup);
  const leftMargin = pageSetup.margins?.leftMm ?? 15;
  const rightMargin = pageSetup.margins?.rightMm ?? 15;
  const topMargin = pageSetup.margins?.topMm ?? 12;
  const bottomMargin = pageSetup.margins?.bottomMm ?? 16;
  const contentWidthMm = Math.max(40, dims.widthMm - leftMargin - rightMargin);
  const widthRatio = Math.max(0.15, Math.min(1, (block.widthPercent || 100) / 100));
  const blockWidthMm = contentWidthMm * widthRatio;
  const approxHeightMm = Math.max(12, ((block.minHeightPx || 48) / 96) * 25.4);

  if (block.layoutMode !== 'free') {
    if (target === 'left' || target === 'center' || target === 'right') {
      return { ...block, blockAlign: target };
    }
    return block;
  }

  let nextX = typeof block.xMm === 'number' ? block.xMm : leftMargin;
  let nextY = typeof block.yMm === 'number' ? block.yMm : topMargin + 10;

  if (target === 'left') {
    nextX = leftMargin;
  } else if (target === 'center') {
    nextX = Number(((dims.widthMm - blockWidthMm) / 2).toFixed(1));
  } else if (target === 'right') {
    nextX = Number(Math.max(4, dims.widthMm - rightMargin - blockWidthMm).toFixed(1));
  } else if (target === 'top') {
    nextY = topMargin;
  } else if (target === 'middle') {
    nextY = Number(((dims.heightMm - approxHeightMm) / 2).toFixed(1));
  } else if (target === 'bottom') {
    nextY = Number(Math.max(10, dims.heightMm - bottomMargin - approxHeightMm).toFixed(1));
  }

  return {
    ...block,
    layoutMode: 'free',
    xMm: nextX,
    yMm: nextY,
  };
}

export function nudgeCustomBlockMm(
  block: WordCustomElementBlock,
  deltaXMm: number,
  deltaYMm: number,
  pageSetup: {
    paperSize?: WordPaperSize;
    orientation?: WordPageOrientation;
    margins?: WordPageMargins;
  }
): WordCustomElementBlock {
  const dims = getPaperDimensionsMm(pageSetup);
  const leftMargin = pageSetup.margins?.leftMm ?? 15;
  const topMargin = pageSetup.margins?.topMm ?? 12;
  const curX = typeof block.xMm === 'number' ? block.xMm : leftMargin;
  const curY = typeof block.yMm === 'number' ? block.yMm : topMargin + 10;
  const nextX = Number(Math.max(2, Math.min(dims.widthMm - 15, curX + deltaXMm)).toFixed(1));
  const nextY = Number(Math.max(2, Math.min(dims.heightMm - 15, curY + deltaYMm)).toFixed(1));
  return {
    ...block,
    layoutMode: 'free',
    xMm: nextX,
    yMm: nextY,
  };
}

export function computeTableColumnWidthPercents(
  colCount: number,
  preset?: WordTableColumnRatioPreset
): number[] {
  const safeCols = Math.max(1, Math.min(10, Math.round(colCount || 1)));
  if (safeCols === 1) return [100];

  if (preset === 'subject-wide' && safeCols >= 2) {
    const firstCol = safeCols === 2 ? 55 : 38;
    const remEach = Number(((100 - firstCol) / (safeCols - 1)).toFixed(2));
    return [firstCol, ...Array.from({ length: safeCols - 1 }, () => remEach)];
  }

  if (preset === 'label-value' && safeCols >= 2) {
    if (safeCols === 2) return [34, 66];
    const firstCol = 28;
    const remEach = Number(((100 - firstCol) / (safeCols - 1)).toFixed(2));
    return [firstCol, ...Array.from({ length: safeCols - 1 }, () => remEach)];
  }

  if (preset === 'profile-4col' && safeCols === 4) {
    return [20, 30, 20, 30];
  }

  const eq = Number((100 / safeCols).toFixed(2));
  return Array.from({ length: safeCols }, () => eq);
}

export type ScratchBlueprintId =
  | 'cbse-custom-grid'
  | 'primary-holistic-card'
  | 'compact-progress-slip';

export interface ScratchBlueprintMeta {
  id: ScratchBlueprintId;
  title: string;
  subtitle: string;
  badge: string;
}

export const SCRATCH_BLUEPRINT_PRESETS: ScratchBlueprintMeta[] = [
  {
    id: 'cbse-custom-grid',
    title: 'Full Editable CBSE Report Card (5 Custom Blocks)',
    subtitle: 'Banner + 4-Col Profile + 6-Subject Marks + 2-Col Vitals/House + Signatures',
    badge: '5 Blocks',
  },
  {
    id: 'primary-holistic-card',
    title: 'Primary & Holistic Co-Scholastic Card (5 Blocks)',
    subtitle: 'Warm Gold Banner + Profile + Marks + Co-Scholastic Rubric + Signatures',
    badge: 'Holistic',
  },
  {
    id: 'compact-progress-slip',
    title: 'Compact Mid-Term / Unit Test Slip (4 Blocks)',
    subtitle: 'Streamlined 1-page progress slip with profile, marks & parent sign',
    badge: 'Compact',
  },
];

export function assembleEditableScratchBlueprint(params: {
  blueprintId: ScratchBlueprintId;
  paperSize?: WordPaperSize;
  orientation?: WordPageOrientation;
  logoUrl?: string;
}): ReportCardTemplateConfig {
  const meta =
    SCRATCH_BLUEPRINT_PRESETS.find((b) => b.id === params.blueprintId) ||
    SCRATCH_BLUEPRINT_PRESETS[0];
  const baseBlank = createTrueBlankCanvasTemplate({
    name: `${meta.title.replace(/\s*\(.*\)/, '')}`,
    paperSize: params.paperSize || 'A4',
    orientation: params.orientation || 'portrait',
    logoUrl: params.logoUrl,
  });

  const placement: WordCustomElementBlock['placement'] = 'afterRemarksTable';

  if (params.blueprintId === 'primary-holistic-card') {
    const headerBanner: WordCustomElementBlock = {
      id: `bp-banner-${Date.now()}-1`,
      kind: 'banner',
      page: 1,
      placement,
      layoutMode: 'flow',
      blockAlign: 'center',
      widthPercent: 100,
      title: '{{School_Name}} · SESSION {{Academic_Session}}',
      contentTemplate: 'HOLISTIC SCHOLASTIC & CO-SCHOLASTIC ACHIEVEMENT CARD ({{Exam_Heading}})',
      fontSizePx: 15,
      textColor: '#92400E',
      backgroundColor: '#FEF3C7',
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'normal',
      showBannerLogo: true,
      bannerLogoSizePx: 44,
    };
    const profileGrid = createSmartReportCardTableBlock({
      presetId: 'student-profile-4col',
      placement,
    });
    const marksGrid = {
      ...createSmartReportCardTableBlock({
        presetId: 'subject-marks-grid',
        placement,
      }),
      tableHeaderShading: '#FEF3C7',
      tableHeaderTextColor: '#92400E',
      tableZebraColor: '#FFFBEB',
    };
    const coScholastic = createSmartReportCardTableBlock({
      presetId: 'co-scholastic-rubric',
      placement,
    });
    const signGrid = createSmartReportCardTableBlock({
      presetId: 'signature-seal-3col',
      placement,
    });
    return {
      ...baseBlank,
      pageSetup: {
        ...baseBlank.pageSetup,
        pageBorderStyle: 'double',
        pageBackgroundTint: '#FFFDF7',
      },
      customBlocks: [headerBanner, profileGrid, marksGrid, coScholastic, signGrid],
    };
  }

  if (params.blueprintId === 'compact-progress-slip') {
    const headerBanner: WordCustomElementBlock = {
      id: `bp-banner-${Date.now()}-2`,
      kind: 'banner',
      page: 1,
      placement,
      layoutMode: 'flow',
      blockAlign: 'center',
      widthPercent: 100,
      title: '{{School_Name}} (CBSE Aff. {{Affiliation_No}})',
      contentTemplate: 'UNIT TEST / PROGRESS SLIP — {{Exam_Heading}} · {{Class_Section}}',
      fontSizePx: 14.5,
      textColor: '#0F172A',
      backgroundColor: '#F1F5F9',
      borderStyle: 'double',
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      showBannerLogo: true,
      bannerLogoSizePx: 38,
    };
    const profileGrid = {
      ...createSmartReportCardTableBlock({
        presetId: 'student-profile-4col',
        placement,
      }),
      paddingSize: 'compact' as const,
    };
    const marksGrid = {
      ...createSmartReportCardTableBlock({
        presetId: 'subject-marks-grid',
        placement,
      }),
      paddingSize: 'compact' as const,
    };
    const signGrid = createSmartReportCardTableBlock({
      presetId: 'signature-seal-3col',
      placement,
    });
    return {
      ...baseBlank,
      pageSetup: {
        ...baseBlank.pageSetup,
        pageBorderStyle: 'single',
      },
      customBlocks: [headerBanner, profileGrid, marksGrid, signGrid],
    };
  }

  // Default: 'cbse-custom-grid'
  const headerBanner: WordCustomElementBlock = {
    id: `bp-banner-${Date.now()}-3`,
    kind: 'banner',
    page: 1,
    placement,
    layoutMode: 'flow',
    blockAlign: 'center',
    widthPercent: 100,
    title: '{{School_Name}} · CBSE Affiliation No. {{Affiliation_No}}',
    contentTemplate: 'ACADEMIC PROGRESS REPORT — {{Exam_Heading}} (Session {{Academic_Session}})',
    fontSizePx: 15,
    textColor: '#1E3A8A',
    backgroundColor: '#EFF6FF',
    borderStyle: 'double',
    alignment: 'center',
    bold: true,
    paddingSize: 'normal',
    showBannerLogo: true,
    bannerLogoSizePx: 46,
  };
  const profileGrid = createSmartReportCardTableBlock({
    presetId: 'student-profile-4col',
    placement,
  });
  const marksGrid = createSmartReportCardTableBlock({
    presetId: 'subject-marks-grid',
    placement,
  });
  const attCard = createSmartReportCardTableBlock({
    presetId: 'attendance-health-card',
    placement,
  });
  const houseCard = createSmartReportCardTableBlock({
    presetId: 'house-merit-card',
    placement,
  });
  const signGrid = createSmartReportCardTableBlock({
    presetId: 'signature-seal-3col',
    placement,
  });

  return {
    ...baseBlank,
    pageSetup: {
      ...baseBlank.pageSetup,
      pageBorderStyle: 'double',
    },
    customBlocks: [headerBanner, profileGrid, marksGrid, attCard, houseCard, signGrid],
  };
}

export type CustomSubjectTableSyncMode =
  | 'compact-4col'
  | 'remarks-5col'
  | 'sa-breakdown-6col';

export function populateCustomTableWithExamSubjects(
  block: WordCustomElementBlock,
  examConfig?: ExamConfig,
  modeOrIncludeRemarks: CustomSubjectTableSyncMode | boolean = 'compact-4col'
): WordCustomElementBlock {
  const mode: CustomSubjectTableSyncMode =
    typeof modeOrIncludeRemarks === 'boolean'
      ? modeOrIncludeRemarks
        ? 'remarks-5col'
        : 'compact-4col'
      : modeOrIncludeRemarks;

  const subjects =
    examConfig?.subjects && examConfig.subjects.length > 0
      ? examConfig.subjects
      : [
          { name: 'English', maxMarks: 25, passMarks: 9 },
          { name: 'Hindi', maxMarks: 25, passMarks: 9 },
          { name: 'Marathi', maxMarks: 25, passMarks: 9 },
          { name: 'Maths', maxMarks: 25, passMarks: 9 },
          { name: 'Science', maxMarks: 25, passMarks: 9 },
          { name: 'Social Science', maxMarks: 25, passMarks: 9 },
        ];

  const now = Date.now();
  const headerCells =
    mode === 'sa-breakdown-6col'
      ? ['SUBJECT', 'INTERNAL', 'EXAM', 'TOTAL', 'GRADE', 'REMARKS']
      : mode === 'remarks-5col'
      ? ['SUBJECT', 'MAX MARKS', 'MARKS OBTAINED', 'GRADE', 'REMARKS']
      : ['SUBJECT', 'MAX MARKS', 'MARKS OBTAINED', 'GRADE'];

  const subjectRows = subjects.slice(0, 15).map((sub, idx) => {
    const slot = idx + 1;
    const cells =
      mode === 'sa-breakdown-6col'
        ? [
            sub.name,
            `{{Subject_${slot}_Internal}}`,
            `{{Subject_${slot}_Exam}}`,
            `{{Subject_${slot}_Obtained}} / {{Subject_${slot}_Max}}`,
            `{{Subject_${slot}_Grade}}`,
            `{{Subject_${slot}_Remarks}}`,
          ]
        : mode === 'remarks-5col'
        ? [
            sub.name,
            `{{Subject_${slot}_Max}}`,
            `{{Subject_${slot}_Obtained}}`,
            `{{Subject_${slot}_Grade}}`,
            `{{Subject_${slot}_Remarks}}`,
          ]
        : [
            sub.name,
            `{{Subject_${slot}_Max}}`,
            `{{Subject_${slot}_Obtained}}`,
            `{{Subject_${slot}_Grade}}`,
          ];
    return {
      id: `tr-sub-${now}-${slot}`,
      cells,
    };
  });

  const footerCells =
    mode === 'sa-breakdown-6col'
      ? [
          'TOTAL / OVERALL',
          '-',
          '-',
          '{{Total_Obtained}} / {{Total_Max}} ({{Percentage}})',
          '{{Grade}}',
          '{{Promotion_Status}}',
        ]
      : mode === 'remarks-5col'
      ? [
          'TOTAL / OVERALL',
          '{{Total_Max}}',
          '{{Total_Obtained}} ({{Percentage}})',
          '{{Grade}}',
          '{{Promotion_Status}}',
        ]
      : ['TOTAL / OVERALL', '{{Total_Max}}', '{{Total_Obtained}} ({{Percentage}})', '{{Grade}}'];

  const mergedTopBannerRow =
    block.firstRowMergedBanner
      ? [
          {
            id: `tr-merged-banner-${now}`,
            cells: [
              block.tableRows?.[0]?.cells[0]?.trim() ||
                'PART I: SCHOLASTIC PERFORMANCE ({{Exam_Heading}})',
              ...Array.from({ length: headerCells.length - 1 }, () => ''),
            ],
          },
        ]
      : [];

  return {
    ...block,
    kind: 'table',
    tableColumnRatioPreset: 'subject-wide',
    highlightLastRow: true,
    tableHeaderShading: block.tableHeaderShading || '#EFF6FF',
    tableHeaderTextColor: block.tableHeaderTextColor || '#1E3A8A',
    tableZebraColor: block.tableZebraColor || '#F8FAFC',
    tableRows: [
      ...mergedTopBannerRow,
      { id: `tr-hdr-${now}`, cells: headerCells },
      ...subjectRows,
      { id: `tr-tot-${now}`, cells: footerCells },
    ],
  };
}

export function toggleTableMergedTopBannerRow(
  block: WordCustomElementBlock,
  defaultBannerText: string = 'PART I: SCHOLASTIC PERFORMANCE ({{Exam_Heading}})'
): WordCustomElementBlock {
  if (block.kind !== 'table') return block;
  const existingRows = block.tableRows || [];
  const colCount = Math.max(1, existingRows[0]?.cells.length || 2);

  if (block.firstRowMergedBanner) {
    const nextRows = existingRows.length > 1 ? existingRows.slice(1) : existingRows;
    return {
      ...block,
      firstRowMergedBanner: false,
      tableRows: nextRows,
    };
  }

  const bannerRow = {
    id: `tr-banner-${Date.now()}`,
    cells: [
      defaultBannerText,
      ...Array.from({ length: colCount - 1 }, () => ''),
    ],
  };

  return {
    ...block,
    firstRowMergedBanner: true,
    tableRows: [bannerRow, ...existingRows],
  };
}

export function applyTsvPasteToCustomTableBlock(
  block: WordCustomElementBlock,
  startRowIndex: number,
  startColIndex: number,
  rawText: string
): WordCustomElementBlock {
  if (block.kind !== 'table' || !rawText.trim()) return block;
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
  if (lines.length === 0) return block;

  const matrix = lines.map((line) => line.split('\t').map((cell) => cell.trim()));
  const existingRows = (block.tableRows || []).map((r) => ({
    ...r,
    cells: [...r.cells],
  }));
  if (existingRows.length === 0) return block;

  const safeStartRow = Math.max(0, startRowIndex);
  const safeStartCol = Math.max(0, startColIndex);
  const requiredRows = Math.min(20, Math.max(existingRows.length, safeStartRow + matrix.length));
  const maxPasteCols = Math.max(...matrix.map((r) => r.length));
  const currentColCount = existingRows[0]?.cells.length || 1;
  const requiredCols = Math.min(10, Math.max(currentColCount, safeStartCol + maxPasteCols));

  // Expand existing rows to requiredCols
  for (const r of existingRows) {
    while (r.cells.length < requiredCols) {
      r.cells.push('');
    }
  }
  // Append new rows if paste extends beyond bottom
  const now = Date.now();
  while (existingRows.length < requiredRows) {
    existingRows.push({
      id: `tr-paste-${now}-${existingRows.length}`,
      cells: Array.from({ length: requiredCols }, () => ''),
    });
  }

  for (let rOffset = 0; rOffset < matrix.length; rOffset++) {
    const targetRow = safeStartRow + rOffset;
    if (targetRow >= existingRows.length) break;
    const pasteRow = matrix[rOffset];
    for (let cOffset = 0; cOffset < pasteRow.length; cOffset++) {
      const targetCol = safeStartCol + cOffset;
      if (targetCol >= requiredCols) break;
      existingRows[targetRow].cells[targetCol] = pasteRow[cOffset];
    }
  }

  return {
    ...block,
    tableRows: existingRows,
  };
}

export interface CustomBlockStyleClipboard {
  fontFamily?: string;
  fontSizePx?: number;
  textColor?: string;
  backgroundColor?: string;
  borderStyle?: WordBorderStyle;
  borderColor?: string;
  borderWidthPx?: number;
  borderRadiusPx?: number;
  shadow?: WordBlockShadow;
  alignment?: WordBlockTextAlignment;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textTransform?: WordTextTransform;
  lineHeight?: number;
  letterSpacingPx?: number;
  opacity?: number;
  listStyle?: WordListStyle;
  paddingSize?: WordTableDensity;
  tableHeaderShading?: string;
  tableHeaderTextColor?: string;
  tableZebraColor?: string;
  tableColumnRatioPreset?: WordTableColumnRatioPreset;
  highlightLastRow?: boolean;
  firstRowMergedBanner?: boolean;
}

export function extractCustomBlockStyle(block: WordCustomElementBlock): CustomBlockStyleClipboard {
  return {
    fontFamily: block.fontFamily,
    fontSizePx: block.fontSizePx,
    textColor: block.textColor,
    backgroundColor: block.backgroundColor,
    borderStyle: block.borderStyle,
    borderColor: block.borderColor,
    borderWidthPx: block.borderWidthPx,
    borderRadiusPx: block.borderRadiusPx,
    shadow: block.shadow,
    alignment: block.alignment,
    bold: block.bold,
    italic: block.italic,
    underline: block.underline,
    strikethrough: block.strikethrough,
    textTransform: block.textTransform,
    lineHeight: block.lineHeight,
    letterSpacingPx: block.letterSpacingPx,
    opacity: block.opacity,
    listStyle: block.listStyle,
    paddingSize: block.paddingSize,
    tableHeaderShading: block.tableHeaderShading,
    tableHeaderTextColor: block.tableHeaderTextColor,
    tableZebraColor: block.tableZebraColor,
    tableColumnRatioPreset: block.tableColumnRatioPreset,
    highlightLastRow: block.highlightLastRow,
    firstRowMergedBanner: block.firstRowMergedBanner,
  };
}

export function applyCustomBlockStyle(
  block: WordCustomElementBlock,
  style: CustomBlockStyleClipboard
): WordCustomElementBlock {
  return {
    ...block,
    fontFamily: style.fontFamily ?? block.fontFamily,
    fontSizePx: style.fontSizePx ?? block.fontSizePx,
    textColor: style.textColor ?? block.textColor,
    backgroundColor: style.backgroundColor ?? block.backgroundColor,
    borderStyle: style.borderStyle ?? block.borderStyle,
    borderColor: style.borderColor ?? block.borderColor,
    borderWidthPx: style.borderWidthPx ?? block.borderWidthPx,
    borderRadiusPx: style.borderRadiusPx ?? block.borderRadiusPx,
    shadow: style.shadow ?? block.shadow,
    alignment: style.alignment ?? block.alignment,
    bold: style.bold ?? block.bold,
    italic: style.italic ?? block.italic,
    underline: style.underline ?? block.underline,
    strikethrough: style.strikethrough ?? block.strikethrough,
    textTransform: style.textTransform ?? block.textTransform,
    lineHeight: style.lineHeight ?? block.lineHeight,
    letterSpacingPx: style.letterSpacingPx ?? block.letterSpacingPx,
    opacity: style.opacity ?? block.opacity,
    listStyle: style.listStyle ?? block.listStyle,
    paddingSize: style.paddingSize ?? block.paddingSize,
    ...(block.kind === 'table'
      ? {
          tableHeaderShading: style.tableHeaderShading ?? block.tableHeaderShading,
          tableHeaderTextColor: style.tableHeaderTextColor ?? block.tableHeaderTextColor,
          tableZebraColor: style.tableZebraColor,
          tableColumnRatioPreset: style.tableColumnRatioPreset ?? block.tableColumnRatioPreset,
          highlightLastRow: style.highlightLastRow ?? block.highlightLastRow,
          firstRowMergedBanner: style.firstRowMergedBanner ?? block.firstRowMergedBanner,
        }
      : {}),
  };
}

export function updateCustomTableCellStyle(
  block: WordCustomElementBlock,
  rowIndex: number,
  colIndex: number,
  patch: Partial<WordTableCellStyle> | null
): WordCustomElementBlock {
  if (block.kind !== 'table') return block;
  const key = `${Math.max(0, rowIndex)}:${Math.max(0, colIndex)}`;
  const existing = { ...(block.cellStyles || {}) };
  if (patch === null) {
    delete existing[key];
  } else {
    const merged: WordTableCellStyle = { ...(existing[key] || {}), ...patch };
    if (merged.bgColor === '') delete merged.bgColor;
    if (merged.textColor === '') delete merged.textColor;
    if (Object.keys(merged).length === 0) {
      delete existing[key];
    } else {
      existing[key] = merged;
    }
  }
  return {
    ...block,
    cellStyles: Object.keys(existing).length > 0 ? existing : undefined,
  };
}

export function clearCustomTableCellStyles(
  block: WordCustomElementBlock
): WordCustomElementBlock {
  if (block.kind !== 'table') return block;
  return {
    ...block,
    cellStyles: undefined,
  };
}

export function bringCustomBlockForward(
  blocks: WordCustomElementBlock[],
  blockId: string
): WordCustomElementBlock[] {
  const maxZ = blocks.reduce((acc, b) => Math.max(acc, b.zIndex ?? 10), 10);
  return blocks.map((b) =>
    b.id === blockId ? { ...b, zIndex: Math.min(50, Math.max((b.zIndex ?? 10) + 1, maxZ + 1)) } : b
  );
}

export function sendCustomBlockBackward(
  blocks: WordCustomElementBlock[],
  blockId: string
): WordCustomElementBlock[] {
  const minZ = blocks.reduce((acc, b) => Math.min(acc, b.zIndex ?? 10), 10);
  return blocks.map((b) =>
    b.id === blockId ? { ...b, zIndex: Math.max(1, Math.min((b.zIndex ?? 10) - 1, minZ - 1)) } : b
  );
}

export const SAVED_CUSTOM_BLOCKS_STORAGE_KEY = 'sva_erp_saved_custom_blocks_v1';

export interface SavedCustomBlockPreset {
  id: string;
  label: string;
  savedAt: number;
  block: WordCustomElementBlock;
}

export function parseSavedCustomBlocks(raw: string | null | undefined): SavedCustomBlockPreset[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const baseBlank = createTrueBlankCanvasTemplate();
    return parsed
      .filter((item) => item && typeof item === 'object' && item.block)
      .slice(0, 24)
      .map((item, idx) => {
        const sanitizedTpl = sanitizeReportCardTemplate({
          ...baseBlank,
          customBlocks: [item.block],
        });
        const cleanBlock = sanitizedTpl?.customBlocks?.[0];
        if (!cleanBlock) return null;
        return {
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `saved-blk-${idx}`,
          label:
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 80)
              : cleanBlock.title || `${cleanBlock.kind.toUpperCase()} Block`,
          savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
          block: cleanBlock,
        };
      })
      .filter((item): item is SavedCustomBlockPreset => item !== null);
  } catch {
    return [];
  }
}

export function upsertSavedCustomBlock(
  existing: SavedCustomBlockPreset[],
  block: WordCustomElementBlock,
  customLabel?: string
): SavedCustomBlockPreset[] {
  const autoLabel =
    customLabel?.trim() ||
    block.title?.trim() ||
    (block.kind === 'table'
      ? `${block.tableRows?.length || 0}×${block.tableRows?.[0]?.cells.length || 0} Word Table`
      : `${block.kind.toUpperCase()} Component`);

  const clonedBlock: WordCustomElementBlock = JSON.parse(JSON.stringify(block));
  const preset: SavedCustomBlockPreset = {
    id: `saved-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: autoLabel.slice(0, 80),
    savedAt: Date.now(),
    block: clonedBlock,
  };
  return [preset, ...existing].slice(0, 24);
}

export function deleteSavedCustomBlock(
  existing: SavedCustomBlockPreset[],
  presetId: string
): SavedCustomBlockPreset[] {
  return existing.filter((p) => p.id !== presetId);
}

export function instantiateSavedCustomBlock(
  preset: SavedCustomBlockPreset
): WordCustomElementBlock {
  const now = Date.now();
  const cloned: WordCustomElementBlock = JSON.parse(JSON.stringify(preset.block));
  return {
    ...cloned,
    id: `custom-${now}-${Math.random().toString(36).slice(2, 6)}`,
    locked: false,
    tableRows: cloned.tableRows?.map((r, rIdx) => ({
      ...r,
      id: `tr-${now}-${rIdx}`,
    })),
  };
}

/**
 * Reorder custom canvas blocks via drag-and-drop (by zero-based array index).
 */
export function reorderCustomBlocksByIndex(
  blocks: WordCustomElementBlock[],
  fromIndex: number,
  toIndex: number
): WordCustomElementBlock[] {
  if (
    !Array.isArray(blocks) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= blocks.length ||
    toIndex >= blocks.length
  ) {
    return blocks;
  }
  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Splice a live mail-merge token (e.g. `{{Student_Name}}`) at the exact cursor or
 * selection offset inside a text block or table cell without clobbering surrounding prose.
 */
export function spliceTokenIntoText(
  text: string,
  token: string,
  caretStart?: number | null,
  caretEnd?: number | null
): { nextText: string; nextCaret: number } {
  const source = text ?? '';
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { nextText: source, nextCaret: source.length };
  }

  const hasValidOffset =
    typeof caretStart === 'number' &&
    Number.isFinite(caretStart) &&
    caretStart >= 0 &&
    caretStart <= source.length;

  if (!hasValidOffset) {
    const trimmedEnd = source.replace(/\s+$/, '');
    const nextText = trimmedEnd ? `${trimmedEnd} ${cleanToken}` : cleanToken;
    return { nextText, nextCaret: nextText.length };
  }

  const start = Math.max(0, Math.min(source.length, Math.floor(caretStart)));
  const rawEnd =
    typeof caretEnd === 'number' && Number.isFinite(caretEnd) ? Math.floor(caretEnd) : start;
  const end = Math.max(start, Math.min(source.length, rawEnd));

  const before = source.slice(0, start);
  const after = source.slice(end);
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before) && !/[(\[{"'/:-]$/.test(before);
  const needsTrailingSpace = after.length > 0 && !/^\s/.test(after) && !/^[.,;:!?)\]}"'/-]/.test(after);

  const inserted = `${needsLeadingSpace ? ' ' : ''}${cleanToken}${needsTrailingSpace ? ' ' : ''}`;
  const nextText = `${before}${inserted}${after}`;
  const nextCaret = before.length + inserted.length;
  return { nextText, nextCaret };
}

export interface MailMergeTextSegment {
  type: 'text' | 'token';
  value: string;
  label?: string;
}

/**
 * Split a template string into literal prose runs and `{{Token}}` segments so Design Mode
 * can render interactive blue pill chips while Live Data Mode renders real student values.
 */
export function tokenizeMailMergeSegments(text: string): MailMergeTextSegment[] {
  const source = text ?? '';
  if (!source) return [];
  const regex = /(\{\{[A-Za-z0-9_]+\}\})/g;
  const segments: MailMergeTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: source.slice(lastIndex, match.index) });
    }
    const rawToken = match[1];
    const inner = rawToken.slice(2, -2);
    const label = inner.replace(/_/g, ' ');
    segments.push({ type: 'token', value: rawToken, label });
    lastIndex = match.index + rawToken.length;
  }

  if (lastIndex < source.length) {
    segments.push({ type: 'text', value: source.slice(lastIndex) });
  }

  return segments;
}

/**
 * Apply MS Word text-case transformation (`UPPERCASE`, `Title Case`, `lowercase`).
 */
export function applyWordTextTransform(text: string, transform?: WordTextTransform): string {
  const source = text ?? '';
  if (!transform || transform === 'none') return source;
  if (transform === 'uppercase') return source.toUpperCase();
  if (transform === 'lowercase') return source.toLowerCase();
  return source.replace(/\b([a-zA-Z])([a-zA-Z]*)/g, (_m, first: string, rest: string) => {
    return `${first.toUpperCase()}${rest.toLowerCase()}`;
  });
}

/**
 * Format multi-line block content into bulleted (`• `) or numbered (`1. `) lines for both Canvas and PDF.
 */
export function formatWordListLines(text: string, listStyle?: WordListStyle): string[] {
  const rawLines = (text ?? '').split(/\r?\n/);
  if (!listStyle || listStyle === 'none') return rawLines;
  const devDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  const devLetters = ['अ', 'ब', 'क', 'ड', 'इ', 'फ', 'ग', 'ह', 'ज', 'ख', 'ल', 'म'];
  const romanNums = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
  let itemNum = 0;
  return rawLines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    itemNum += 1;
    if (listStyle === 'decimal') return `${itemNum}. ${trimmed}`;
    if (listStyle === 'roman') {
      const r = romanNums[itemNum - 1] || String(itemNum);
      return `${r}. ${trimmed}`;
    }
    if (listStyle === 'alpha') {
      const letter = String.fromCharCode(96 + ((itemNum - 1) % 26) + 1);
      return `${letter}) ${trimmed}`;
    }
    if (listStyle === 'devanagari-num') {
      const devNum = String(itemNum).replace(/\d/g, (d) => devDigits[Number(d)] ?? d);
      return `${devNum}. ${trimmed}`;
    }
    if (listStyle === 'devanagari-alpha') {
      const devChar = devLetters[(itemNum - 1) % devLetters.length] || 'अ';
      return `${devChar}. ${trimmed}`;
    }
    return `• ${trimmed}`;
  });
}

/**
 * Create a 1-click Canva Shape block (Rectangle, Rounded Card, Pill Badge, Circle Seal, Ribbon, Accent Bar).
 */
export function createCanvaShapeBlock(
  shapeType: CanvaShapeType,
  options?: { id?: string; page?: 1 | 2 }
): WordCustomElementBlock {
  const id = options?.id || `shape-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const page = options?.page || 1;
  if (shapeType === 'ribbon') {
    return {
      id,
      kind: 'shape',
      shapeType: 'ribbon',
      page,
      placement: 'beforeStudentTable',
      title: 'PROGRESS REPORT · {{Academic_Session}}',
      contentTemplate: '',
      fontSizePx: 14,
      textColor: '#FFFFFF',
      backgroundColor: '#1E3A8A',
      borderStyle: 'none',
      borderColor: '#1E3A8A',
      borderRadiusPx: 4,
      alignment: 'center',
      bold: true,
      textTransform: 'uppercase',
      letterSpacingPx: 1.5,
      paddingSize: 'normal',
      layoutMode: 'flow',
      widthPercent: 100,
      minHeightPx: 38,
    };
  }
  if (shapeType === 'circle') {
    return {
      id,
      kind: 'shape',
      shapeType: 'circle',
      page,
      placement: 'afterRemarksTable',
      title: '{{Grade}}',
      contentTemplate: 'GRADE',
      fontSizePx: 18,
      textColor: '#1E3A8A',
      backgroundColor: '#EFF6FF',
      borderStyle: 'thick',
      borderColor: '#1D4ED8',
      borderWidthPx: 2,
      borderRadiusPx: 999,
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      layoutMode: 'free',
      xMm: 158,
      yMm: 36,
      widthPercent: 20,
      minHeightPx: 88,
    };
  }
  if (shapeType === 'pill') {
    return {
      id,
      kind: 'shape',
      shapeType: 'pill',
      page,
      placement: 'beforeStudentTable',
      title: 'HOUSE: {{House}}  ·  RESULT: {{Result_Status}}',
      contentTemplate: '',
      fontSizePx: 12,
      textColor: '#065F46',
      backgroundColor: '#ECFDF5',
      borderStyle: 'single',
      borderColor: '#10B981',
      borderWidthPx: 1,
      borderRadiusPx: 999,
      alignment: 'center',
      bold: true,
      paddingSize: 'compact',
      layoutMode: 'flow',
      widthPercent: 60,
      blockAlign: 'center',
      minHeightPx: 32,
    };
  }
  if (shapeType === 'accent-bar') {
    return {
      id,
      kind: 'shape',
      shapeType: 'accent-bar',
      page,
      placement: 'beforeStudentTable',
      title: '',
      contentTemplate: '',
      textColor: '#FFFFFF',
      backgroundColor: '#1D4ED8',
      borderStyle: 'none',
      borderRadiusPx: 4,
      alignment: 'center',
      paddingSize: 'compact',
      layoutMode: 'flow',
      widthPercent: 100,
      minHeightPx: 8,
    };
  }
  if (shapeType === 'rounded') {
    return {
      id,
      kind: 'shape',
      shapeType: 'rounded',
      page,
      placement: 'afterRemarksTable',
      title: 'ACADEMIC HIGHLIGHTS',
      contentTemplate: 'Overall Score: {{Total_Marks}} ({{Percentage}}%) · Grade {{Grade}}',
      fontSizePx: 13,
      textColor: '#0F172A',
      backgroundColor: '#F8FAFC',
      borderStyle: 'single',
      borderColor: '#CBD5E1',
      borderWidthPx: 1,
      borderRadiusPx: 12,
      shadow: 'sm',
      alignment: 'left',
      bold: false,
      paddingSize: 'normal',
      layoutMode: 'flow',
      widthPercent: 100,
      minHeightPx: 56,
    };
  }
  return {
    id,
    kind: 'shape',
    shapeType: 'rectangle',
    page,
    placement: 'afterRemarksTable',
    title: 'CUSTOM BOX',
    contentTemplate: 'Click to type inside this shape or drag corners to resize.',
    fontSizePx: 13,
    textColor: '#0F172A',
    backgroundColor: '#FEF9C3',
    borderStyle: 'single',
    borderColor: '#CA8A04',
    borderWidthPx: 2,
    borderRadiusPx: 0,
    alignment: 'center',
    bold: false,
    paddingSize: 'normal',
    layoutMode: 'free',
    xMm: 24,
    yMm: 120,
    widthPercent: 48,
    minHeightPx: 64,
  };
}

export {
  getPtSubjectDisplayName,
  getDefaultSubjectRemark,
  REPORT_CARD_GRADING_SYSTEM,
};
