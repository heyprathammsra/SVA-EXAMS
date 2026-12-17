'use client';

import React, { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { isSafeDisplayImageUrl } from '@/lib/asset-client';
import { shouldUseBlockFloatFlow } from '@/lib/word-image-wrap-drag';
import {
  computeResizedBoxDimensions,
  computeSnappedCanvasPosition,
  getPhotoBoxRadiusCss,
  MM_TO_PX,
  PX_TO_MM,
  type PhotoBoxShape,
  type ResizeHandleDirection,
} from '@/lib/canvas-drag-math';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Lock,
  Move,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  ComputedStudentResult,
  ExamConfig,
  ExamInfo,
  isPtExam,
} from '@/lib/report-card-types';
import {
  alignCustomBlockOnPage,
  buildCustomFontCssRules,
  buildMailMergeTokenMap,
  buildQrMatrix,
  buildReportCardVerificationPayload,
  collectTemplateGoogleFontUrls,
  computeStudentCumulativeSummary,
  deleteTableColumnAt,
  deleteTableRowAt,
  getDefaultSubjectRemark,
  getEffectiveGradingRows,
  getPaperDimensionsMm,
  getPtSubjectDisplayName,
  getWordCellPaddingClass,
  getWordTableBorderClasses,
  insertTableColumnAt,
  insertTableRowAt,
  normalizePage1SectionOrder,
  populateCustomTableWithExamSubjects,
  ReportCardTemplateConfig,
  resolveMailMergeText,
  ScratchBlueprintId,
  spliceTokenIntoText,
  SVA_EXAM_INFO,
  tokenizeMailMergeSegments,
  WordCustomElementBlock,
  WordTextWrapMode,
} from '@/lib/report-card-template';
import ServerAssetImg from './ServerAssetImg';
import SaReportBookSheet from './SaReportBookSheet';
import {
  createCoScholasticTableBlock,
  getSoftPerformanceHighlight,
  toggleSubjectsTableColumn,
} from '@/lib/word-report-card-studio';
import type { Editor } from '@tiptap/react';
import {
  computeMagneticSnap,
  computeResizedBlockGeometry,
  expandSelectionWithGroups,
  findBlocksIntersectingMarquee,
  getCanvaTextEffectStyle,
  MagneticSnapGuide,
  normalizeCellRange,
  resolveMailMergeRichHtml,
  TableCellRangeSelection,
  WordDrawTool,
  WordInkStroke,
  WordRulerUnit,
  WordViewMode,
} from '@/lib/studio-pro-engine';
import {
  CanvaMaskedImage,
  CanvaVectorGraphicRender,
  CurvedTextSvg,
  DecorativePageBorderOverlay,
  WordChartSvgRender,
  WordShapeSvgRender,
  WordSmartArtRender,
} from './CanvaVisualElements';
import AdvancedWordTableBlock from './AdvancedWordTableBlock';
import {
  InteractiveLeftRuler,
  InteractiveTopRuler,
  MagneticSnapGuidesOverlay,
} from './StudioRulersAndGuides';
import { WORD_WRAP_OPTIONS } from '@/lib/word-overlay-utils';
import type { WordContextMenuState } from './WordDesktopOverlays';
import {
  CanvaReportCardBackdrop,
  isDarkBannerLayout,
} from './CanvaReportCardBackdrop';
import {
  createDefaultContinuousWordHtml,
  formatRomanLower,
  recognizeInkStrokeToShape,
} from '@/lib/word-advanced-tools';
import { evaluateMailMergeRule } from '@/lib/word-proofing-and-rules';
import { resilientImport } from '@/lib/resilient-dynamic';

const StudioRichTextEditor = dynamic(
  () => resilientImport(() => import('./StudioRichTextEditor')),
  { ssr: false }
);
const ContinuousWordEditor = dynamic(
  () => resilientImport(() => import('./ContinuousWordEditor')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full py-16 text-center text-xs text-slate-500">Loading Word Editor…</div>
    ),
  }
);

export type DesignerSectionTarget =
  | 'header'
  | 'logo'
  | 'studentPhoto'
  | 'title'
  | 'studentTable'
  | 'subjectsTable'
  | 'summary'
  | 'remarks'
  | 'page2'
  | 'pageSetup'
  | 'fonts'
  | `block:${string}`;

export interface WordTemplateReportCardSheetProps {
  template: ReportCardTemplateConfig;
  result: ComputedStudentResult;
  examId: string;
  examConfig?: ExamConfig;
  schoolExamInfo?: ExamInfo;
  logoFallbackSrc: string;
  previewMode?: 'merged' | 'tags';
  selectedSection?: DesignerSectionTarget | null;
  onSelectSection?: (section: DesignerSectionTarget) => void;
  canEditRemarksLink?: boolean;
  onEditRemarksClick?: () => void;
  onEditCoScholasticClick?: () => void;
  inlineEditable?: boolean;
  onInlineUpdateTemplate?: (
    updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig,
    options?: { skipHistory?: boolean }
  ) => void;
  onCommitUndoSnapshot?: () => void;
  disablePrintRoot?: boolean;
  isBatchStreamItem?: boolean;
  onMoveCustomBlock?: (blockId: string, direction: 'up' | 'down') => void;
  onDuplicateCustomBlock?: (blockId: string) => void;
  onDeleteCustomBlock?: (blockId: string) => void;
  onAddCustomTableRow?: (blockId: string) => void;
  onAddCustomTableCol?: (blockId: string) => void;
  showMarginGuides?: boolean;
  allExamMarks?: Record<string, Record<string, Record<string, number | 'AB' | null>>>;
  allExamConfigs?: Record<string, ExamConfig>;
  onRegisterFocusedTokenInserter?: (inserter: ((token: string) => void) | null) => void;
  onQuickBuildFromBlankCanvas?: (
    action: 'heading' | 'table' | 'marksTable' | 'schoolHeader' | 'studentProfile'
  ) => void;
  onCreateTextBlockAtPoint?: (xMm: number, yMm: number) => void;
  onAssembleScratchBlueprint?: (blueprintId: ScratchBlueprintId) => void;
  onFocusTableCell?: (cell: { blockId: string; rowIndex: number; colIndex: number } | null) => void;
  selectedBlockIds?: string[];
  selectedCellRange?: TableCellRangeSelection | null;
  onSelectCellRange?: (range: TableCellRangeSelection | null) => void;
  onFocusRichEditor?: (editor: Editor | null) => void;
  onToggleSelectBlock?: (blockId: string, multi: boolean) => void;
  onMarqueeSelectBlocks?: (blockIds: string[]) => void;
  onDeleteExtraPage?: (pageNumber: number) => void;
  onDuplicateExtraPage?: (pageNumber: number) => void;
  onReorderExtraPage?: (pageNumber: number, dir: 'up' | 'down') => void;
  onOpenContextMenu?: (menu: WordContextMenuState) => void;
  onReplaceLogoClick?: () => void;
  onReplaceBlockImageClick?: () => void;
  onOpenMediaLibrary?: () => void;
  onDropImageFileOnPage?: (file: File, xMm: number, yMm: number) => void;
  activeDrawTool?: WordDrawTool;
  drawColor?: string;
  drawStrokeWidth?: number;
  editingHeaderFooterZone?: 'header' | 'footer' | null;
  onEnterHeaderFooterZone?: (zone: 'header' | 'footer') => void;
  activeViewMode?: WordViewMode;
  showRulerStencil?: boolean;
  inkToShapeEnabled?: boolean;
  highlightedFootnoteId?: string | null;
  onOpenInsertTableModal?: () => void;
  onSwitchToReportCardLayout?: () => void;
  onSwitchToContinuousWordMode?: () => void;
  onContinuousContextChange?: (ctx: { isTable: boolean; isImage: boolean }) => void;
  onContinuousPaginationChange?: (info: {
    pageCount: number;
    wordCount: number;
    charCount: number;
  }) => void;
  onExitPreviewMode?: () => void;
}

export const WordTemplateReportCardSheet = React.memo(function WordTemplateReportCardSheet({
  template,
  result,
  examId,
  examConfig,
  schoolExamInfo,
  logoFallbackSrc,
  previewMode = 'merged',
  selectedSection = null,
  onSelectSection,
  canEditRemarksLink = false,
  onEditRemarksClick,
  onEditCoScholasticClick,
  inlineEditable = false,
  onInlineUpdateTemplate,
  onCommitUndoSnapshot,
  disablePrintRoot = false,
  isBatchStreamItem = false,
  onMoveCustomBlock,
  onDuplicateCustomBlock,
  onDeleteCustomBlock,
  onAddCustomTableRow,
  onAddCustomTableCol,
  showMarginGuides = false,
  allExamMarks,
  allExamConfigs,
  onRegisterFocusedTokenInserter,
  onQuickBuildFromBlankCanvas,
  onCreateTextBlockAtPoint,
  onAssembleScratchBlueprint,
  onFocusTableCell,
  selectedBlockIds = [],
  selectedCellRange = null,
  onSelectCellRange,
  onFocusRichEditor,
  onToggleSelectBlock,
  onMarqueeSelectBlocks,
  onDeleteExtraPage,
  onDuplicateExtraPage,
  onReorderExtraPage,
  onOpenContextMenu,
  onReplaceLogoClick,
  onReplaceBlockImageClick,
  onOpenMediaLibrary,
  onDropImageFileOnPage,
  activeDrawTool = 'select',
  drawColor = '#DC2626',
  drawStrokeWidth = 2.5,
  editingHeaderFooterZone = null,
  onEnterHeaderFooterZone,
  activeViewMode = 'print-layout',
  showRulerStencil = false,
  inkToShapeEnabled = false,
  highlightedFootnoteId = null,
  onOpenInsertTableModal,
  onSwitchToReportCardLayout,
  onSwitchToContinuousWordMode,
  onContinuousContextChange,
  onContinuousPaginationChange,
  onExitPreviewMode,
}: WordTemplateReportCardSheetProps) {
  const [rulerAngleDeg, setRulerAngleDeg] = useState<number>(0);
  const [rulerTopPct, setRulerTopPct] = useState<number>(36);
  const [rulerUnit, setRulerUnit] = useState<WordRulerUnit>('cm');
  const [focusedInlineKey, setFocusedInlineKey] = useState<string | null>(null);
  const [activeInkStrokeDraft, setActiveInkStrokeDraft] = useState<{
    pageNumber: number;
    points: Array<[number, number]>;
  } | null>(null);
  const [focusedTableCell, setFocusedTableCell] = useState<{
    blockId: string;
    rowIndex: number;
    colIndex: number;
  } | null>(null);
  const [snapCenterGuide, setSnapCenterGuide] = useState<boolean>(false);
  const [snapMarginGuide, setSnapMarginGuide] = useState<'left' | 'right' | null>(null);
  const [snapMiddleYGuide, setSnapMiddleYGuide] = useState<boolean>(false);
  const [snapSiblingYMm, setSnapSiblingYMm] = useState<number | null>(null);
  const [isPage1ImageDragOver, setIsPage1ImageDragOver] = useState<boolean>(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<MagneticSnapGuide[]>([]);
  const [openWrapPopoverForId, setOpenWrapPopoverForId] = useState<string | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    leftPx: number;
    topPx: number;
    widthPx: number;
    heightPx: number;
  } | null>(null);
  const [activeDragBadge, setActiveDragBadge] = useState<{
    blockId: string;
    text: string;
  } | null>(null);
  const page1SheetRef = useRef<HTMLDivElement | null>(null);
  const lastCaretRef = useRef<{ key: string; start: number; end: number } | null>(null);
  const rawOnFocusRef = useRef<{ key: string; raw: string } | null>(null);

  const captureCaretInElement = (key: string, el: HTMLElement | null) => {
    if (!el || typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer)) return;
    try {
      const preRange = range.cloneRange();
      preRange.selectNodeContents(el);
      preRange.setEnd(range.startContainer, range.startOffset);
      const start = preRange.toString().length;
      const selectedLen = range.toString().length;
      lastCaretRef.current = { key, start, end: start + selectedLen };
    } catch {
      // ignore range computation errors
    }
  };

  const cumulativeSummary = useMemo(() => {
    if (!template.cumulative?.enabled || template.cumulative.terms.length === 0) return null;
    return computeStudentCumulativeSummary({
      studentId: result.student.id,
      studentSection: result.student.section || result.student.class,
      subjects: result.subjectDetails.map((s) => s.name),
      allExamMarks,
      examConfigs: allExamConfigs,
      cumulative: template.cumulative,
      fallbackResult: result,
      currentExamId: examId,
    });
  }, [template.cumulative, result, allExamMarks, allExamConfigs, examId]);

  const tokenMap = useMemo(() => {
    const base = buildMailMergeTokenMap({
      result,
      examId,
      examConfig,
      examInfo: SVA_EXAM_INFO,
    });
    if (cumulativeSummary && cumulativeSummary.rows.some((r) => r.finalGrade !== '-')) {
      base['{{Percentage}}'] = `${cumulativeSummary.overallWeightedPercent.toFixed(2)}%`;
      base['{{Grade}}'] = cumulativeSummary.overallFinalGrade;
      base['{{Result_Status}}'] = cumulativeSummary.overallStatus;
      base['{{Promotion_Status}}'] =
        cumulativeSummary.overallStatus === 'PASS'
          ? 'Promoted to Next Class'
          : cumulativeSummary.overallStatus === 'ABSENT'
          ? 'Result Withheld (Absent)'
          : 'Needs Improvement / Compartment';
    }
    return base;
  }, [result, examId, examConfig, cumulativeSummary]);

  const qrMatrixData = useMemo(() => {
    if (!template.pageSetup.verificationQr?.enabled) return null;
    const { payload } = buildReportCardVerificationPayload({
      examId,
      examInfo: SVA_EXAM_INFO,
      result,
    });
    return buildQrMatrix(payload);
  }, [template.pageSetup.verificationQr?.enabled, examId, result]);

  const customFontCss = useMemo(
    () => buildCustomFontCssRules(template.customFonts),
    [template.customFonts]
  );

  const googleFontUrls = useMemo(
    () => collectTemplateGoogleFontUrls(template),
    [template]
  );

  const subjectChartSeries = useMemo(
    () =>
      (result.subjectDetails || []).map((sd) => ({
        label: sd.name,
        value: typeof sd.obtained === 'number' ? sd.obtained : 0,
        max: sd.maxMarks || 100,
      })),
    [result.subjectDetails]
  );

  const resolveText = (raw: string) => resolveMailMergeText(raw, tokenMap, previewMode);
  const renderRichDisplayText = (raw: string): React.ReactNode => {
    const highlightMerged = Boolean(template.pageSetup.highlightMergeFields);
    if (!raw.includes('{{')) {
      return resolveText(raw);
    }
    if (previewMode !== 'tags' && !highlightMerged) {
      return resolveText(raw);
    }
    const segments = tokenizeMailMergeSegments(raw);
    return segments.map((seg, idx) =>
      seg.type === 'token' ? (
        previewMode === 'tags' ? (
          <span
            key={`chip-${idx}-${seg.value}`}
            data-testid="design-mode-data-chip-pill"
            className="inline-block align-baseline bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200 px-1.5 py-0.5 mx-0.5 rounded-md font-mono text-[0.82em] font-semibold leading-none"
            style={{ WebkitTextStroke: '0px' }}
            title={`Live Student Data Chip: ${seg.value}`}
          >
            {seg.label || seg.value}
          </span>
        ) : (
          <span
            key={`hmf-${idx}-${seg.value}`}
            data-testid="highlighted-merge-field"
            className="bg-[#DCE6F7] text-[#0F172A] px-0.5 rounded-[2px] print:bg-transparent"
            title={`Merged Field: ${seg.value}`}
          >
            {resolveText(seg.value)}
          </span>
        )
      ) : (
        <React.Fragment key={`txt-${idx}`}>{seg.value}</React.Fragment>
      )
    );
  };

  const bindTemplatableEditable = (
    key: string,
    raw: string,
    onCommit: (nextRaw: string) => void,
    onSplice?: (token: string, start?: number, end?: number) => void
  ) => ({
    contentEditable: inlineEditable,
    suppressContentEditableWarning: true,
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (!inlineEditable) return;
      const el = e.currentTarget;
      rawOnFocusRef.current = { key, raw };
      setFocusedInlineKey(key);
      if (raw.includes('{{') && previewMode === 'merged' && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          try {
            const sel = window.getSelection();
            if (!sel) return;
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
            captureCaretInElement(key, el);
          } catch {
            // ignore caret placement errors
          }
        });
      } else {
        captureCaretInElement(key, el);
      }
      if (onSplice) {
        onRegisterFocusedTokenInserter?.((token: string) => {
          const caret = lastCaretRef.current?.key === key ? lastCaretRef.current : null;
          onSplice(token, caret?.start, caret?.end);
        });
      }
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.currentTarget.blur();
      }
    },
    onKeyUp: (e: React.KeyboardEvent<HTMLElement>) => captureCaretInElement(key, e.currentTarget),
    onMouseUp: (e: React.MouseEvent<HTMLElement>) => captureCaretInElement(key, e.currentTarget),
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      setFocusedInlineKey((k) => (k === key ? null : k));
      if (!inlineEditable || !onInlineUpdateTemplate) return;
      const val = e.currentTarget.textContent ?? '';
      const prevRaw = rawOnFocusRef.current?.key === key ? rawOnFocusRef.current.raw : raw;
      if (rawOnFocusRef.current?.key === key) {
        rawOnFocusRef.current = null;
      }
      if (val !== prevRaw) {
        onCommit(val);
      }
    },
  });

  const editableHoverClass = inlineEditable
    ? 'hover:ring-1 hover:ring-[#185ABD]/30 focus:outline-none focus:ring-1 focus:ring-[#185ABD]/75 focus:bg-[#EEF2FF]/35 rounded-[2px] cursor-text transition-shadow'
    : '';

  const renderVerificationQrBadge = (targetPage: 1 | 2) => {
    const qrCfg = template.pageSetup.verificationQr;
    if (!qrCfg?.enabled || !qrMatrixData || qrMatrixData.size <= 0) return null;
    const effectivePlacement =
      qrCfg.placement === 'page2BottomRight' && !template.pageSetup.showPage2GradingAndSignatures
        ? 'page1BottomRight'
        : qrCfg.placement;
    if (
      (targetPage === 1 && effectivePlacement !== 'page1BottomRight') ||
      (targetPage === 2 && effectivePlacement !== 'page2BottomRight')
    ) {
      return null;
    }
    const sizePx = Math.max(44, Math.min(96, qrCfg.sizePx || 64));
    const captionText = resolveText(qrCfg.caption || 'Scan to Verify · {{Verification_Code}}');
    return (
      <div
        data-testid={`word-verification-qr-p${targetPage}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection?.('pageSetup');
        }}
        className="mt-4 flex justify-end"
      >
        <div
          className="inline-flex flex-col items-center bg-white border border-slate-400 p-1.5 rounded-xs"
          style={{ WebkitTextStroke: '0px' }}
        >
          <svg
            width={sizePx}
            height={sizePx}
            viewBox={`0 0 ${qrMatrixData.size} ${qrMatrixData.size}`}
            shapeRendering="crispEdges"
            aria-label="Report Card Verification QR Code"
          >
            <rect width={qrMatrixData.size} height={qrMatrixData.size} fill="#FFFFFF" />
            {qrMatrixData.modules.map((row, rIdx) =>
              row.map((dark, cIdx) =>
                dark ? (
                  <rect
                    key={`${rIdx}-${cIdx}`}
                    x={cIdx}
                    y={rIdx}
                    width={1}
                    height={1}
                    fill="#0F172A"
                  />
                ) : null
              )
            )}
          </svg>
          {captionText.trim() && (
            <span className="mt-1 text-[8.5px] font-semibold text-slate-700 text-center leading-tight max-w-[116px] truncate">
              {captionText}
            </span>
          )}
        </div>
      </div>
    );
  };

  const isInteractive = Boolean(onSelectSection);
  const getSectionHighlightClass = (sec: DesignerSectionTarget, omitRelative = false) => {
    if (!isInteractive) return '';
    const isActive = selectedSection === sec;
    const posClass = omitRelative ? '' : 'relative ';
    return isActive
      ? `ring-1 ring-[#185ABD]/55 ring-offset-1 rounded-xs cursor-pointer transition-shadow ${posClass}group`
      : `hover:ring-1 hover:ring-[#185ABD]/35 hover:ring-offset-1 rounded-xs cursor-pointer transition-shadow ${posClass}group`;
  };

  const {
    pageSetup,
    typography,
    schoolHeader,
    titleBlock,
    studentTable,
    subjectsTable,
    summaryAndRemarks,
    page2,
  } = template;

  const paperDims = useMemo(() => getPaperDimensionsMm(pageSetup), [pageSetup]);
  const customBlocks = template.customBlocks || [];

  const isPage1CompletelyBlank =
    pageSetup.documentFlowMode !== 'continuous-word' &&
    schoolHeader.visible === false &&
    titleBlock.visible === false &&
    !studentTable.visible &&
    !subjectsTable.visible &&
    !summaryAndRemarks.showSummaryTable &&
    !summaryAndRemarks.showRemarksTable &&
    !summaryAndRemarks.customParagraphBeforeTables.trim() &&
    !summaryAndRemarks.customParagraphAfterTables.trim() &&
    customBlocks.filter((b) => b.page === 1).length === 0;

  const isContinuousWordSheet =
    pageSetup.documentFlowMode === 'continuous-word' ||
    (pageSetup.documentFlowMode !== 'report-card' && isPage1CompletelyBlank);

  const isPt = isPtExam(examConfig?.code || examId);
  const showBreakdownCols =
    subjectsTable.showInternalExamBreakdown === 'always'
      ? true
      : subjectsTable.showInternalExamBreakdown === 'never'
      ? false
      : !isPt ||
        examId === 'SA-1' ||
        examId === 'SA-2' ||
        result.subjectDetails.some(
          (d) => Boolean(d.internalMax && d.internalMax > 0) && Boolean(d.breakdown)
        );

  const studentTableBorders = getWordTableBorderClasses(studentTable.borderStyle);
  const studentCellPad = getWordCellPaddingClass(studentTable.cellDensity);

  const subjectsTableBorders = getWordTableBorderClasses(subjectsTable.borderStyle);
  const subjectsCellPad = getWordCellPaddingClass(subjectsTable.cellDensity);

  const summaryTableBorders = getWordTableBorderClasses(summaryAndRemarks.summaryBorderStyle);
  const remarksTableBorders = getWordTableBorderClasses(summaryAndRemarks.remarksBorderStyle);
  const gradingTableBorders = getWordTableBorderClasses(page2.gradingBorderStyle);

  const tableFontWeightClass = typography.boldTableText ? 'font-bold' : 'font-normal';

  const padTopPx = Math.round(pageSetup.margins.topMm * 2.65);
  const padRightPx = Math.round(pageSetup.margins.rightMm * 3.2);
  const padBottomPx = Math.round(pageSetup.margins.bottomMm * 3.2);
  const padLeftPx = Math.round(pageSetup.margins.leftMm * 3.2);

  const isLandscape = pageSetup.orientation === 'landscape';
  const canvaLayoutStyle = pageSetup.canvaLayoutStyle;
  const isModernCanvaLayout = Boolean(
    (canvaLayoutStyle && canvaLayoutStyle !== 'classic') || template.id.includes('cat-')
  );
  const hasDarkCanvaHeader = isDarkBannerLayout(canvaLayoutStyle);
  const isSidebarCanva = canvaLayoutStyle === 'sidebar-accent';
  const isSleekMinimalCanva =
    canvaLayoutStyle === 'sleek-pill-bar' ||
    canvaLayoutStyle === 'minimal-duo-line' ||
    canvaLayoutStyle === 'studio-floating-card';
  const canvaAccentColor =
    pageSetup.pageBorderColor || typography.schoolNameColor || '#1E3A8A';
  const canvaSecondaryColor = pageSetup.canvaSecondaryColor || '#F59E0B';
  const canvaHeaderBannerH = isLandscape ? 120 : 134;

  const effectivePadTopPx = isModernCanvaLayout
    ? hasDarkCanvaHeader
      ? 18
      : canvaLayoutStyle === 'montessori-fun'
      ? Math.max(28, padTopPx)
      : Math.max(24, padTopPx)
    : padTopPx;
  const effectivePadLeftPx = isModernCanvaLayout
    ? isSidebarCanva
      ? Math.max(padLeftPx, 40)
      : canvaLayoutStyle === 'heritage-gold'
      ? Math.max(padLeftPx, 36)
      : Math.max(padLeftPx, 28)
    : padLeftPx;
  const effectivePadRightPx = isModernCanvaLayout
    ? canvaLayoutStyle === 'heritage-gold'
      ? Math.max(padRightPx, 36)
      : Math.max(padRightPx, 28)
    : padRightPx;

  const effectiveLogoSrc = schoolHeader.logoUrl?.trim() || logoFallbackSrc;
  const watermark = pageSetup.watermark;

  const startPointerMoveOrResizeBlock = (
    e: React.PointerEvent,
    block: WordCustomElementBlock,
    mode: 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    options?: {
      dragThresholdPx?: number;
      blockEl?: HTMLElement | null;
      preventDefaultOnDown?: boolean;
    }
  ) => {
    if (!inlineEditable || !onInlineUpdateTemplate || block.locked) return;
    if (e.button !== 0) return;
    const dragThresholdPx = options?.dragThresholdPx ?? 0;
    e.stopPropagation();
    if (dragThresholdPx === 0 || options?.preventDefaultOnDown) {
      e.preventDefault();
    }

    onSelectSection?.(`block:${block.id}`);

    const blockEl = options?.blockEl || (e.currentTarget as HTMLElement | null);
    const sheetEl =
      (blockEl?.closest('[data-pixel-export-page="true"]') as HTMLElement | null) ||
      page1SheetRef.current;
    const rect = sheetEl?.getBoundingClientRect();
    const scalePxPerMmX = rect && paperDims.widthMm > 0 ? rect.width / paperDims.widthMm : 3.78;
    const scalePxPerMmY = rect && paperDims.heightMm > 0 ? rect.height / paperDims.heightMm : 3.78;
    const visualScale =
      rect && sheetEl && sheetEl.offsetWidth > 0 ? Math.max(0.25, rect.width / sheetEl.offsetWidth) : 1;

    const startX = e.clientX;
    const startY = e.clientY;

    let startXMm = block.xMm ?? pageSetup.margins.leftMm ?? 12;
    let startYMm = block.yMm ?? 38;
    if (block.layoutMode !== 'free' && blockEl && rect) {
      const bRect = blockEl.getBoundingClientRect();
      startXMm = Math.max(
        2,
        Math.min(paperDims.widthMm - 20, Math.round(((bRect.left - rect.left) / scalePxPerMmX) * 2) / 2)
      );
      startYMm = Math.max(
        4,
        Math.min(paperDims.heightMm - 14, Math.round(((bRect.top - rect.top) / scalePxPerMmY) * 2) / 2)
      );
    }

    const startWidthPct = block.widthPercent ?? 100;
    const startMinHeightPx = block.minHeightPx ?? 42;
    const startImageHeightPx = block.imageHeightPx ?? (block.kind === 'photo' ? 96 : 72);
    const isMediaBlock = block.kind === 'image' || block.kind === 'photo' || block.kind === 'qr';
    const baseDragIds =
      selectedBlockIds.includes(block.id) && selectedBlockIds.length > 1
        ? selectedBlockIds
        : [block.id];
    const movingGroupIds = new Set(expandSelectionWithGroups(customBlocks, baseDragIds));
    const initialPositions = new Map<string, { xMm: number; yMm: number }>();
    customBlocks.forEach((b) => {
      if (movingGroupIds.has(b.id)) {
        initialPositions.set(b.id, {
          xMm: b.id === block.id ? startXMm : (b.xMm ?? pageSetup.margins.leftMm ?? 12),
          yMm: b.id === block.id ? startYMm : (b.yMm ?? 38),
        });
      }
    });

    let hasStartedGesture = dragThresholdPx === 0;
    if (hasStartedGesture) {
      onCommitUndoSnapshot?.();
    }

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dxPx = moveEvent.clientX - startX;
      const dyPx = moveEvent.clientY - startY;

      if (!hasStartedGesture) {
        if (Math.hypot(dxPx, dyPx) < dragThresholdPx) return;
        hasStartedGesture = true;
        onCommitUndoSnapshot?.();
      }

      if (mode === 'move') {
        const dxMm = dxPx / Math.max(0.5, scalePxPerMmX);
        const dyMm = dyPx / Math.max(0.5, scalePxPerMmY);
        let nextXMm = Math.max(0, Math.min(paperDims.widthMm - 14, Math.round((startXMm + dxMm) * 2) / 2));
        let nextYMm = Math.max(0, Math.min(paperDims.heightMm - 10, Math.round((startYMm + dyMm) * 2) / 2));

        const blockWidthMm =
          block.layoutMode === 'free'
            ? (paperDims.widthMm * Math.min(100, block.widthPercent ?? 100)) / 100
            : ((Math.max(40, paperDims.widthMm - (pageSetup.margins.leftMm ?? 15) - (pageSetup.margins.rightMm ?? 15))) *
                (block.widthPercent ?? 100)) /
              100;
        const approxHeightMm = Math.max(12, ((block.minHeightPx || startImageHeightPx || 48) / 96) * 25.4);

        const snapResult = computeMagneticSnap({
          draggingBlockId: block.id,
          candidateXMm: nextXMm,
          candidateYMm: nextYMm,
          widthMm: blockWidthMm,
          heightMm: approxHeightMm,
          siblingBlocks: customBlocks.filter(
            (sb) =>
              !movingGroupIds.has(sb.id) &&
              (sb.pageNumber || sb.page) === (block.pageNumber || block.page)
          ),
          pageSetup,
          thresholdMm: 2.5,
        });
        nextXMm = snapResult.snappedXMm;
        nextYMm = snapResult.snappedYMm;
        setActiveSnapGuides(snapResult.guides);
        setSnapCenterGuide(snapResult.guides.some((g) => g.axis === 'x' && g.label === 'Page Center'));
        setSnapMiddleYGuide(snapResult.guides.some((g) => g.axis === 'y' && g.label === 'Page Middle'));
        setSnapMarginGuide(null);

        const appliedDxMm = nextXMm - startXMm;
        const appliedDyMm = nextYMm - startYMm;

        setActiveDragBadge({
          blockId: block.id,
          text:
            movingGroupIds.size > 1
              ? `Group (${movingGroupIds.size}) · X: ${nextXMm}mm · Y: ${nextYMm}mm`
              : `X: ${nextXMm}mm · Y: ${nextYMm}mm`,
        });

        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            customBlocks: (prev.customBlocks || []).map((b) => {
              if (!movingGroupIds.has(b.id)) return b;
              const initPos = initialPositions.get(b.id);
              const targetX =
                b.id === block.id
                  ? nextXMm
                  : Math.max(0, Math.min(paperDims.widthMm - 14, Math.round(((initPos?.xMm ?? 12) + appliedDxMm) * 2) / 2));
              const targetY =
                b.id === block.id
                  ? nextYMm
                  : Math.max(0, Math.min(paperDims.heightMm - 10, Math.round(((initPos?.yMm ?? 30) + appliedDyMm) * 2) / 2));
              const nextWrap: WordTextWrapMode =
                b.wrapMode === 'behind-text' ? 'behind-text' : 'in-front-of-text';
              return {
                ...b,
                layoutMode: 'free',
                wrapMode: nextWrap,
                zIndex: nextWrap === 'behind-text' ? 1 : Math.max(25, b.zIndex ?? 35),
                xMm: targetX,
                yMm: targetY,
              };
            }),
          }),
          { skipHistory: true }
        );
      } else {
        const isFreeBlock = block.layoutMode === 'free';
        const leftMarginMm = pageSetup.margins.leftMm ?? 15;
        const rightMarginMm = pageSetup.margins.rightMm ?? 15;
        const resized = computeResizedBlockGeometry({
          mode,
          layoutMode: isFreeBlock ? 'free' : 'flow',
          blockAlign: block.blockAlign,
          startXMm,
          startYMm,
          startWidthPct,
          startMinHeightPx,
          dxPx,
          dyPx,
          scalePxPerMmX,
          scalePxPerMmY,
          paperWidthMm: paperDims.widthMm,
          paperHeightMm: paperDims.heightMm,
          leftMarginMm,
          rightMarginMm,
        });

        let nextImageHeightPx = startImageHeightPx;
        if (isMediaBlock) {
          const sDx = dxPx / visualScale;
          const sDy = dyPx / visualScale;
          const mediaDelta =
            mode === 'se' || mode === 's'
              ? Math.abs(sDy) >= Math.abs(sDx) ? sDy : sDx
              : mode === 'ne'
              ? Math.abs(sDy) >= Math.abs(sDx) ? -sDy : sDx
              : mode === 'sw'
              ? Math.abs(sDy) >= Math.abs(sDx) ? sDy : -sDx
              : mode === 'nw' || mode === 'n'
              ? Math.abs(sDy) >= Math.abs(sDx) ? -sDy : -sDx
              : mode === 'e'
              ? sDx
              : -sDx;
          nextImageHeightPx = Math.max(24, Math.min(540, Math.round(startImageHeightPx + mediaDelta)));
        }

        // Show crisp visual margin snap feedback during resize
        if (resized.snappedEdge === 'left-margin') {
          setSnapMarginGuide('left');
        } else if (resized.snappedEdge === 'right-margin') {
          setSnapMarginGuide('right');
        } else {
          setSnapMarginGuide(null);
        }

        const snapSuffix =
          resized.snappedEdge === 'full-page-width' ||
          resized.snappedEdge === 'left-edge' ||
          resized.snappedEdge === 'right-edge'
            ? ' · Edge'
            : resized.snappedEdge === 'printable-width' ||
              resized.snappedEdge === 'left-margin' ||
              resized.snappedEdge === 'right-margin'
            ? ' · Margin'
            : '';

        setActiveDragBadge({
          blockId: block.id,
          text: isMediaBlock
            ? `W: ${resized.widthMm}mm (${resized.widthPercent}%)${snapSuffix} · Img: ${nextImageHeightPx}px`
            : `W: ${resized.widthMm}mm (${resized.widthPercent}%)${snapSuffix} · H: ${resized.minHeightPx}px`,
        });

        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            customBlocks: (prev.customBlocks || []).map((b) =>
              b.id === block.id
                ? {
                    ...b,
                    widthPercent: resized.widthPercent,
                    minHeightPx: resized.minHeightPx,
                    ...(isFreeBlock ? { xMm: resized.xMm, yMm: resized.yMm } : {}),
                    ...(resized.shouldClearInlineColumn
                      ? { blockAlign: 'center', wrapMode: 'inline' as WordTextWrapMode }
                      : {}),
                    ...(isMediaBlock ? { imageHeightPx: nextImageHeightPx } : {}),
                  }
                : b
            ),
          }),
          { skipHistory: true }
        );
      }
    };

    const handlePointerUp = () => {
      setSnapCenterGuide(false);
      setSnapMarginGuide(null);
      setSnapMiddleYGuide(false);
      setActiveSnapGuides([]);
      setActiveDragBadge(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const hasCustomLogoPos =
    typeof schoolHeader.logoXMm === 'number' && typeof schoolHeader.logoYMm === 'number';
  const hasCustomPhotoPos =
    typeof schoolHeader.studentPhotoXMm === 'number' &&
    typeof schoolHeader.studentPhotoYMm === 'number';

  const startPointerMoveOrResizeLogo = (
    e: React.PointerEvent,
    mode: 'move' | ResizeHandleDirection
  ) => {
    if (!inlineEditable || !onInlineUpdateTemplate) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    onSelectSection?.('logo');
    if (schoolHeader.logoLocked) return;

    const sheetEl = page1SheetRef.current;
    const rect = sheetEl?.getBoundingClientRect();
    const scalePxPerMmX = rect && paperDims.widthMm > 0 ? rect.width / paperDims.widthMm : MM_TO_PX;
    const scalePxPerMmY = rect && paperDims.heightMm > 0 ? rect.height / paperDims.heightMm : MM_TO_PX;
    const visualScale = rect && sheetEl && sheetEl.offsetWidth > 0 ? rect.width / sheetEl.offsetWidth : 1;

    const startX = e.clientX;
    const startY = e.clientY;
    const logoEl = (e.currentTarget as HTMLElement).closest('[data-testid="word-school-logo-wrapper"]') as HTMLElement | null;
    const startSizePx = schoolHeader.logoSizePx || 66;
    const logoWidthMm = startSizePx * PX_TO_MM;
    const logoHeightMm = startSizePx * PX_TO_MM;

    let startXMm = schoolHeader.logoXMm ?? pageSetup.margins.leftMm ?? 12;
    let startYMm = schoolHeader.logoYMm ?? pageSetup.margins.topMm ?? 10;
    if (schoolHeader.logoXMm === undefined && logoEl && rect) {
      const lRect = logoEl.getBoundingClientRect();
      startXMm = Math.max(0, Math.min(paperDims.widthMm - logoWidthMm, Math.round(((lRect.left - rect.left) / scalePxPerMmX) * 2) / 2));
      startYMm = Math.max(0, Math.min(paperDims.heightMm - logoHeightMm, Math.round(((lRect.top - rect.top) / scalePxPerMmY) * 2) / 2));
    }

    const siblingAnchors: Array<{ yMm?: number }> = [];
    if (schoolHeader.showStudentPhotoBox && typeof schoolHeader.studentPhotoYMm === 'number') {
      siblingAnchors.push({ yMm: schoolHeader.studentPhotoYMm });
    }

    let committed = false;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dxPx = moveEvent.clientX - startX;
      const dyPx = moveEvent.clientY - startY;
      if (!committed && Math.hypot(dxPx, dyPx) < (mode === 'move' ? 4 : 1)) return;
      if (!committed) {
        committed = true;
        onCommitUndoSnapshot?.();
      }

      if (mode === 'move') {
        const snapped = computeSnappedCanvasPosition({
          rawXMm: startXMm + dxPx / scalePxPerMmX,
          rawYMm: startYMm + dyPx / scalePxPerMmY,
          boxWidthMm: logoWidthMm,
          boxHeightMm: logoHeightMm,
          paperWidthMm: paperDims.widthMm,
          paperHeightMm: paperDims.heightMm,
          margins: {
            topMm: pageSetup.margins.topMm ?? 10,
            rightMm: pageSetup.margins.rightMm ?? 12,
            bottomMm: pageSetup.margins.bottomMm ?? 10,
            leftMm: pageSetup.margins.leftMm ?? 12,
          },
          siblingAnchors,
        });
        setSnapCenterGuide(snapped.snapCenterX);
        setSnapMarginGuide(snapped.snapMarginEdge);
        setSnapMiddleYGuide(snapped.snapMiddleY);
        setSnapSiblingYMm(snapped.snapSiblingYMm);
        setActiveDragBadge({
          blockId: '__logo__',
          text: `Logo X: ${snapped.xMm}mm · Y: ${snapped.yMm}mm`,
        });
        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            schoolHeader: {
              ...prev.schoolHeader,
              logoXMm: snapped.xMm,
              logoYMm: snapped.yMm,
              logoWrapMode:
                prev.schoolHeader.logoWrapMode === 'behind-text'
                  ? 'behind-text'
                  : 'in-front-of-text',
            },
          }),
          { skipHistory: true }
        );
      } else {
        const sDx = dxPx / Math.max(0.25, visualScale);
        const sDy = dyPx / Math.max(0.25, visualScale);
        const delta =
          mode === 'e'
            ? sDx
            : mode === 'w'
            ? -sDx
            : mode === 's'
            ? sDy
            : mode === 'n'
            ? -sDy
            : mode === 'se'
            ? (sDx + sDy) / 2
            : mode === 'ne'
            ? (sDx - sDy) / 2
            : mode === 'sw'
            ? (-sDx + sDy) / 2
            : (-sDx - sDy) / 2;
        const nextSize = Math.max(24, Math.min(260, Math.round(startSizePx + delta)));
        setActiveDragBadge({ blockId: '__logo__', text: `Logo Size: ${nextSize}px` });
        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            schoolHeader: {
              ...prev.schoolHeader,
              logoSizePx: nextSize,
            },
          }),
          { skipHistory: true }
        );
      }
    };

    const handlePointerUp = () => {
      setActiveDragBadge(null);
      setSnapCenterGuide(false);
      setSnapMarginGuide(null);
      setSnapMiddleYGuide(false);
      setSnapSiblingYMm(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const startPointerMoveOrResizeStudentPhoto = (
    e: React.PointerEvent,
    mode: 'move' | ResizeHandleDirection
  ) => {
    if (!inlineEditable || !onInlineUpdateTemplate) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    onSelectSection?.('studentPhoto');
    if (schoolHeader.studentPhotoLocked) return;

    const sheetEl = page1SheetRef.current;
    const rect = sheetEl?.getBoundingClientRect();
    const scalePxPerMmX = rect && paperDims.widthMm > 0 ? rect.width / paperDims.widthMm : MM_TO_PX;
    const scalePxPerMmY = rect && paperDims.heightMm > 0 ? rect.height / paperDims.heightMm : MM_TO_PX;
    const visualScale = rect && sheetEl && sheetEl.offsetWidth > 0 ? rect.width / sheetEl.offsetWidth : 1;

    const startX = e.clientX;
    const startY = e.clientY;
    const photoEl = (e.currentTarget as HTMLElement).closest('[data-testid="word-student-photo-box"]') as HTMLElement | null;
    const startWidthPx = schoolHeader.studentPhotoWidthPx ?? 70;
    const startHeightPx = schoolHeader.studentPhotoHeightPx ?? 82;
    const photoWidthMm = startWidthPx * PX_TO_MM;
    const photoHeightMm = startHeightPx * PX_TO_MM;

    let startXMm =
      schoolHeader.studentPhotoXMm ??
      Math.max(0, paperDims.widthMm - (pageSetup.margins.rightMm ?? 12) - photoWidthMm);
    let startYMm = schoolHeader.studentPhotoYMm ?? (pageSetup.margins.topMm ?? 10);

    if (schoolHeader.studentPhotoXMm === undefined && photoEl && rect) {
      const pRect = photoEl.getBoundingClientRect();
      startXMm = Math.max(
        0,
        Math.min(
          paperDims.widthMm - photoWidthMm,
          Math.round(((pRect.left - rect.left) / scalePxPerMmX) * 2) / 2
        )
      );
      startYMm = Math.max(
        0,
        Math.min(
          paperDims.heightMm - photoHeightMm,
          Math.round(((pRect.top - rect.top) / scalePxPerMmY) * 2) / 2
        )
      );
    }

    const siblingAnchors: Array<{ yMm?: number }> = [];
    if (schoolHeader.showLogo && typeof schoolHeader.logoYMm === 'number') {
      siblingAnchors.push({ yMm: schoolHeader.logoYMm });
    }

    let committed = false;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dxPx = moveEvent.clientX - startX;
      const dyPx = moveEvent.clientY - startY;
      if (!committed && Math.hypot(dxPx, dyPx) < (mode === 'move' ? 4 : 1)) return;
      if (!committed) {
        committed = true;
        onCommitUndoSnapshot?.();
      }

      if (mode === 'move') {
        const snapped = computeSnappedCanvasPosition({
          rawXMm: startXMm + dxPx / scalePxPerMmX,
          rawYMm: startYMm + dyPx / scalePxPerMmY,
          boxWidthMm: photoWidthMm,
          boxHeightMm: photoHeightMm,
          paperWidthMm: paperDims.widthMm,
          paperHeightMm: paperDims.heightMm,
          margins: {
            topMm: pageSetup.margins.topMm ?? 10,
            rightMm: pageSetup.margins.rightMm ?? 12,
            bottomMm: pageSetup.margins.bottomMm ?? 10,
            leftMm: pageSetup.margins.leftMm ?? 12,
          },
          siblingAnchors,
        });
        setSnapCenterGuide(snapped.snapCenterX);
        setSnapMarginGuide(snapped.snapMarginEdge);
        setSnapMiddleYGuide(snapped.snapMiddleY);
        setSnapSiblingYMm(snapped.snapSiblingYMm);
        setActiveDragBadge({
          blockId: '__student_photo__',
          text: `Photo X: ${snapped.xMm}mm · Y: ${snapped.yMm}mm`,
        });
        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            schoolHeader: {
              ...prev.schoolHeader,
              studentPhotoXMm: snapped.xMm,
              studentPhotoYMm: snapped.yMm,
            },
          }),
          { skipHistory: true }
        );
      } else {
        const resized = computeResizedBoxDimensions({
          mode,
          startXMm,
          startYMm,
          startWidthPx,
          startHeightPx,
          dxPx: dxPx / Math.max(0.25, visualScale),
          dyPx: dyPx / Math.max(0.25, visualScale),
          minWidthPx: 36,
          maxWidthPx: 240,
          minHeightPx: 36,
          maxHeightPx: 280,
          lockAspectRatio: moveEvent.shiftKey,
          paperWidthMm: paperDims.widthMm,
          paperHeightMm: paperDims.heightMm,
        });
        setActiveDragBadge({
          blockId: '__student_photo__',
          text: `Photo: ${resized.widthPx}×${resized.heightPx}px${moveEvent.shiftKey ? ' (Lock)' : ''}`,
        });
        onInlineUpdateTemplate(
          (prev) => ({
            ...prev,
            schoolHeader: {
              ...prev.schoolHeader,
              studentPhotoWidthPx: resized.widthPx,
              studentPhotoHeightPx: resized.heightPx,
              ...(hasCustomPhotoPos || mode.includes('w') || mode.includes('n')
                ? {
                    studentPhotoXMm: resized.xMm,
                    studentPhotoYMm: resized.yMm,
                  }
                : {}),
            },
          }),
          { skipHistory: true }
        );
      }
    };

    const handlePointerUp = () => {
      setActiveDragBadge(null);
      setSnapCenterGuide(false);
      setSnapMarginGuide(null);
      setSnapMiddleYGuide(false);
      setSnapSiblingYMm(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const renderSchoolLogoNode = (options?: { inlineFlex?: boolean }) => {
    const isLogoSelected = selectedSection === 'logo';
    const isLogoLocked = Boolean(schoolHeader.logoLocked);
    const hasDarkCanvaHeader = isDarkBannerLayout(pageSetup.canvaLayoutStyle);
    const logoWrap: WordTextWrapMode = schoolHeader.logoWrapMode || 'in-front-of-text';
    const logoWrapMeta =
      WORD_WRAP_OPTIONS.find((w) => w.id === logoWrap) || WORD_WRAP_OPTIONS[5];
    const logoRotation = schoolHeader.logoRotationDeg ?? 0;
    const logoOpacity = schoolHeader.logoOpacity ?? 1;
    const logoFloatStyle: React.CSSProperties =
      options?.inlineFlex && !hasCustomLogoPos
        ? { position: 'relative', flexShrink: 0 }
        : logoWrap === 'square-left' && !hasCustomLogoPos
        ? { float: 'left', marginRight: '12px', marginBottom: '6px' }
        : logoWrap === 'square-right' && !hasCustomLogoPos
        ? { float: 'right', marginLeft: '12px', marginBottom: '6px' }
        : logoWrap === 'inline' && !hasCustomLogoPos
        ? { display: 'inline-block', verticalAlign: 'middle', marginRight: '10px' }
        : logoWrap === 'top-bottom' && !hasCustomLogoPos
        ? { margin: '0 auto 6px auto', display: 'block', width: `${schoolHeader.logoSizePx}px` }
        : hasCustomLogoPos
        ? {
            position: 'absolute',
            left: `${schoolHeader.logoXMm}mm`,
            top: `${schoolHeader.logoYMm}mm`,
          }
        : {
            position: 'absolute',
            left: '16px',
            top: '2px',
          };

    return (
      <div
        data-testid="word-school-logo-wrapper"
        onPointerDown={(e) => {
          if (!isInteractive) return;
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest('[data-editor-chrome="true"], button')) return;
          startPointerMoveOrResizeLogo(e, 'move');
        }}
        onClick={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          setOpenWrapPopoverForId(null);
          onSelectSection?.('logo');
        }}
        onContextMenu={(e) => {
          if (!isInteractive || !onOpenContextMenu) return;
          e.preventDefault();
          e.stopPropagation();
          onSelectSection?.('logo');
          onOpenContextMenu({
            x: e.clientX,
            y: e.clientY,
            targetType: 'logo',
          });
        }}
        className={`${
          isInteractive
            ? isLogoSelected
              ? `ring-2 ring-[#185ABD] ring-offset-1 rounded-xs ${
                  isLogoLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                }`
              : `hover:ring-1 hover:ring-[#185ABD]/60 rounded-xs ${
                  isLogoLocked ? 'cursor-pointer' : 'cursor-grab'
                }`
            : ''
        }`}
        style={{
          ...logoFloatStyle,
          zIndex: logoWrap === 'behind-text' ? 1 : 35,
        }}
      >
        <ServerAssetImg
          src={effectiveLogoSrc}
          alt="School Crest"
          draggable={false}
          style={{
            width: `${schoolHeader.logoSizePx}px`,
            height: `${schoolHeader.logoSizePx}px`,
            opacity: logoOpacity,
            transform: logoRotation ? `rotate(${logoRotation}deg)` : undefined,
          }}
          className={`object-contain select-none pointer-events-none ${
            hasDarkCanvaHeader && !hasCustomLogoPos ? 'bg-white/95 rounded-full p-1 shadow-xs' : ''
          }`}
        />

        {isLogoSelected && isInteractive && (
          <>
            {activeDragBadge && activeDragBadge.blockId === '__logo__' && (
              <div
                data-editor-chrome="true"
                className="print:hidden no-print absolute -bottom-6 left-0 z-50 bg-[#185ABD] text-white text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap"
                style={{ WebkitTextStroke: '0px' }}
              >
                {activeDragBadge.text}
              </div>
            )}

            {!isLogoLocked &&
              (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => {
                const isVert = dir === 'e' || dir === 'w';
                const isHoriz = dir === 'n' || dir === 's';
                const posClass =
                  dir === 'nw'
                    ? '-top-2.5 -left-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 'n'
                    ? '-top-2.5 left-1/2 -translate-x-1/2 w-8 h-5 cursor-ns-resize'
                    : dir === 'ne'
                    ? '-top-2.5 -right-2.5 w-5 h-5 cursor-nesw-resize'
                    : dir === 'e'
                    ? 'top-1/2 -translate-y-1/2 -right-2.5 w-5 h-8 cursor-ew-resize'
                    : dir === 'se'
                    ? '-bottom-2.5 -right-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 's'
                    ? '-bottom-2.5 left-1/2 -translate-x-1/2 w-8 h-5 cursor-ns-resize'
                    : dir === 'sw'
                    ? '-bottom-2.5 -left-2.5 w-5 h-5 cursor-nesw-resize'
                    : 'top-1/2 -translate-y-1/2 -left-2.5 w-5 h-8 cursor-ew-resize';
                const gripClass = isVert
                  ? 'w-1.5 h-5 rounded-full'
                  : isHoriz
                  ? 'w-5 h-1.5 rounded-full'
                  : 'w-2.5 h-2.5 rounded-full';
                return (
                  <div
                    key={`logo-handle-${dir}`}
                    data-editor-chrome="true"
                    data-testid={`logo-resize-handle-${dir}`}
                    onPointerDown={(e) => startPointerMoveOrResizeLogo(e, dir)}
                    className={`print:hidden no-print group/lh absolute ${posClass} flex items-center justify-center touch-none z-40`}
                  >
                    <span
                      className={`${gripClass} bg-white border-2 border-[#185ABD] group-hover/lh:bg-[#185ABD] transition-colors shadow-xs`}
                    />
                  </div>
                );
              })}

            <div
              data-editor-chrome="true"
              data-testid="floating-logo-toolbar"
              onClick={(e) => e.stopPropagation()}
              className="print:hidden no-print absolute -top-8 left-0 z-50 inline-flex items-center gap-1 bg-slate-900 text-white rounded-md px-1.5 py-0.5 shadow-md text-[10px] whitespace-nowrap"
              style={{ WebkitTextStroke: '0px', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenWrapPopoverForId((curr) => (curr === '__logo__' ? null : '__logo__'));
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 hover:bg-amber-400 font-semibold cursor-pointer"
                >
                  Wrap: {logoWrapMeta.shortLabel} ▾
                </button>
                {openWrapPopoverForId === '__logo__' && onInlineUpdateTemplate && (
                  <div
                    data-editor-chrome="true"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-0 top-6 w-52 bg-white text-slate-800 border border-[#C8C6C4] rounded-xs shadow-xl py-1 z-50 text-left"
                  >
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#605E5C] border-b border-[#EDEBE9]">
                      Logo Wrap Text
                    </div>
                    {WORD_WRAP_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const isFreeWrap =
                            opt.id === 'behind-text' || opt.id === 'in-front-of-text';
                          onInlineUpdateTemplate((prev) => ({
                            ...prev,
                            schoolHeader: {
                              ...prev.schoolHeader,
                              logoWrapMode: opt.id,
                              ...(isFreeWrap
                                ? {}
                                : { logoXMm: undefined, logoYMm: undefined }),
                            },
                          }));
                          setOpenWrapPopoverForId(null);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left hover:bg-[#EFF6FC] cursor-pointer flex flex-col ${
                          logoWrap === opt.id ? 'bg-[#EFF6FC] text-[#185ABD] font-semibold' : ''
                        }`}
                      >
                        <span className="text-[11px]">{opt.label}</span>
                        <span className="text-[9px] text-slate-500 font-normal">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {onReplaceLogoClick && (
                <button
                  type="button"
                  onClick={() => onReplaceLogoClick()}
                  className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-500 font-semibold cursor-pointer"
                >
                  Replace
                </button>
              )}
              {onOpenMediaLibrary && (
                <button
                  type="button"
                  onClick={() => onOpenMediaLibrary()}
                  className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer"
                >
                  Library
                </button>
              )}
              {onInlineUpdateTemplate && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const logoWmm = (schoolHeader.logoSizePx || 66) * PX_TO_MM;
                      const centeredX = Math.max(0, Math.round(((paperDims.widthMm - logoWmm) / 2) * 2) / 2);
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoXMm: centeredX,
                          logoYMm: prev.schoolHeader.logoYMm ?? (pageSetup.margins.topMm ?? 10),
                          logoWrapMode:
                            prev.schoolHeader.logoWrapMode === 'behind-text'
                              ? 'behind-text'
                              : 'in-front-of-text',
                        },
                      }));
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer"
                  >
                    Center
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoLocked: !prev.schoolHeader.logoLocked,
                        },
                      }))
                    }
                    className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                      isLogoLocked ? 'bg-amber-600 hover:bg-amber-500' : 'bg-slate-700 hover:bg-slate-600'
                    }`}
                  >
                    {isLogoLocked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoSizePx: 66,
                          logoXMm: undefined,
                          logoYMm: undefined,
                          logoRotationDeg: 0,
                          logoOpacity: 1,
                          logoLocked: false,
                          logoWrapMode: 'in-front-of-text',
                        },
                      }))
                    }
                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer"
                  >
                    Reset
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderStudentPhotoNode = (options?: { inlineFlex?: boolean }) => {
    const isPhotoSelected = selectedSection === 'studentPhoto';
    const isPhotoLocked = Boolean(schoolHeader.studentPhotoLocked);
    const photoW = schoolHeader.studentPhotoWidthPx ?? 70;
    const photoH = schoolHeader.studentPhotoHeightPx ?? 82;
    const photoShape: PhotoBoxShape = schoolHeader.studentPhotoShape || 'rect';
    const photoBorderColor = schoolHeader.studentPhotoBorderColor || '#475569';
    const photoBorderWidth = schoolHeader.studentPhotoBorderWidthPx ?? 1;
    const photoRotation = schoolHeader.studentPhotoRotationDeg ?? 0;
    const photoFit = schoolHeader.studentPhotoFit || 'cover';
    const radiusCss = getPhotoBoxRadiusCss(photoShape);
    const shapeOrder: PhotoBoxShape[] = ['rect', 'rounded', 'circle', 'oval'];
    const shapeLabels: Record<PhotoBoxShape, string> = {
      rect: 'Rect',
      rounded: 'Rounded',
      circle: 'Circle',
      oval: 'Oval',
    };

    const wrapperPosStyle: React.CSSProperties =
      options?.inlineFlex && !hasCustomPhotoPos
        ? { position: 'relative', flexShrink: 0, zIndex: 25 }
        : hasCustomPhotoPos
        ? {
            position: 'absolute',
            left: `${schoolHeader.studentPhotoXMm}mm`,
            top: `${schoolHeader.studentPhotoYMm}mm`,
            zIndex: 36,
          }
        : {
            position: 'absolute',
            right: '0px',
            top: '0px',
            zIndex: 25,
          };

    return (
      <div
        data-testid="word-student-photo-box"
        onPointerDown={(e) => {
          if (!isInteractive) return;
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest('[data-editor-chrome="true"], button')) return;
          startPointerMoveOrResizeStudentPhoto(e, 'move');
        }}
        onClick={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          setOpenWrapPopoverForId(null);
          onSelectSection?.('studentPhoto');
        }}
        className={`${
          isInteractive
            ? isPhotoSelected
              ? `ring-2 ring-[#185ABD] ring-offset-1 ${
                  isPhotoLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                }`
              : `hover:ring-1 hover:ring-[#185ABD]/60 ${
                  isPhotoLocked ? 'cursor-pointer' : 'cursor-grab'
                }`
            : ''
        }`}
        style={{
          ...wrapperPosStyle,
          width: `${photoW}px`,
          height: `${photoH}px`,
        }}
      >
        <div
          className="w-full h-full bg-white/95 flex items-center justify-center overflow-hidden text-center select-none"
          style={{
            borderRadius: radiusCss,
            borderStyle: photoBorderWidth > 0 ? 'solid' : 'none',
            borderWidth: `${photoBorderWidth}px`,
            borderColor: photoBorderColor,
            transform: photoRotation ? `rotate(${photoRotation}deg)` : undefined,
          }}
        >
          {isSafeDisplayImageUrl(result.student.photoUrl) ? (
            <ServerAssetImg
              src={result.student.photoUrl}
              alt={result.student.name}
              draggable={false}
              className={`w-full h-full pointer-events-none ${
                photoFit === 'contain' ? 'object-contain p-0.5' : 'object-cover'
              }`}
            />
          ) : (
            <span
              className="p-1 text-[9.5px] font-medium text-slate-500 leading-tight pointer-events-none select-none"
              style={{ WebkitTextStroke: '0px' }}
            >
              {schoolHeader.studentPhotoLabel || 'Paste Student Photo'}
            </span>
          )}
        </div>

        {isPhotoSelected && isInteractive && (
          <>
            {activeDragBadge && activeDragBadge.blockId === '__student_photo__' && (
              <div
                data-editor-chrome="true"
                className="print:hidden no-print absolute -bottom-6 right-0 z-50 bg-[#185ABD] text-white text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap"
                style={{ WebkitTextStroke: '0px' }}
              >
                {activeDragBadge.text}
              </div>
            )}

            {!isPhotoLocked &&
              (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => {
                const isVert = dir === 'e' || dir === 'w';
                const isHoriz = dir === 'n' || dir === 's';
                const posClass =
                  dir === 'nw'
                    ? '-top-2.5 -left-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 'n'
                    ? '-top-2.5 left-1/2 -translate-x-1/2 w-8 h-5 cursor-ns-resize'
                    : dir === 'ne'
                    ? '-top-2.5 -right-2.5 w-5 h-5 cursor-nesw-resize'
                    : dir === 'e'
                    ? 'top-1/2 -translate-y-1/2 -right-2.5 w-5 h-8 cursor-ew-resize'
                    : dir === 'se'
                    ? '-bottom-2.5 -right-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 's'
                    ? '-bottom-2.5 left-1/2 -translate-x-1/2 w-8 h-5 cursor-ns-resize'
                    : dir === 'sw'
                    ? '-bottom-2.5 -left-2.5 w-5 h-5 cursor-nesw-resize'
                    : 'top-1/2 -translate-y-1/2 -left-2.5 w-5 h-8 cursor-ew-resize';
                const gripClass = isVert
                  ? 'w-1.5 h-5 rounded-full'
                  : isHoriz
                  ? 'w-5 h-1.5 rounded-full'
                  : 'w-2.5 h-2.5 rounded-full';
                return (
                  <div
                    key={`photo-handle-${dir}`}
                    data-editor-chrome="true"
                    data-testid={`student-photo-resize-handle-${dir}`}
                    onPointerDown={(e) => startPointerMoveOrResizeStudentPhoto(e, dir)}
                    className={`print:hidden no-print group/ph absolute ${posClass} flex items-center justify-center touch-none z-40`}
                  >
                    <span
                      className={`${gripClass} bg-white border-2 border-[#185ABD] group-hover/ph:bg-[#185ABD] transition-colors shadow-xs`}
                    />
                  </div>
                );
              })}

            <div
              data-editor-chrome="true"
              data-testid="floating-student-photo-toolbar"
              onClick={(e) => e.stopPropagation()}
              className="print:hidden no-print absolute -top-8 right-0 z-50 inline-flex items-center gap-1 bg-slate-900 text-white rounded-md px-1.5 py-0.5 shadow-md text-[10px] whitespace-nowrap"
              style={{ WebkitTextStroke: '0px', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              {onInlineUpdateTemplate && (
                <>
                  <button
                    type="button"
                    data-testid="student-photo-cycle-shape-btn"
                    onClick={() => {
                      const nextIdx = (shapeOrder.indexOf(photoShape) + 1) % shapeOrder.length;
                      const nextShape = shapeOrder[nextIdx];
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoShape: nextShape,
                        },
                      }));
                    }}
                    className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-500 font-semibold cursor-pointer"
                  >
                    Shape: {shapeLabels[photoShape]}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoFit: photoFit === 'cover' ? 'contain' : 'cover',
                        },
                      }))
                    }
                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer"
                  >
                    Fit: {photoFit === 'cover' ? 'Fill' : 'Fit'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoLocked: !prev.schoolHeader.studentPhotoLocked,
                        },
                      }))
                    }
                    className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                      isPhotoLocked ? 'bg-amber-600 hover:bg-amber-500' : 'bg-slate-700 hover:bg-slate-600'
                    }`}
                  >
                    {isPhotoLocked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoXMm: undefined,
                          studentPhotoYMm: undefined,
                          studentPhotoWidthPx: 70,
                          studentPhotoHeightPx: 82,
                          studentPhotoShape: 'rect',
                          studentPhotoRotationDeg: 0,
                          studentPhotoLocked: false,
                          studentPhotoFit: 'cover',
                        },
                      }))
                    }
                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          showStudentPhotoBox: false,
                        },
                      }));
                      onSelectSection?.('header');
                    }}
                    className="px-1.5 py-0.5 rounded bg-rose-700 hover:bg-rose-600 font-semibold cursor-pointer"
                  >
                    Hide
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderWatermarkLayer = () => {
    if (!watermark?.enabled) return null;
    const wmOpacity = Math.min(0.25, Math.max(0.03, watermark.opacity ?? 0.08));
    const wmSizePx = Math.min(420, Math.max(64, watermark.sizePx ?? 260));
    const wmRotate = Math.min(45, Math.max(-45, watermark.rotationDeg ?? -24));
    return (
      <div
        aria-hidden="true"
        data-testid="word-template-watermark-layer"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden flex items-center justify-center z-0"
      >
        {watermark.mode === 'text' ? (
          <span
            className="whitespace-nowrap text-center uppercase tracking-wider px-6"
            style={{
              opacity: wmOpacity,
              transform: `rotate(${wmRotate}deg)`,
              fontSize: `${Math.max(18, Math.round(wmSizePx * 0.19))}px`,
              fontFamily: typography.schoolNameFont,
              fontWeight: 800,
              color: '#475569',
              WebkitTextStroke: '0px',
            }}
          >
            {resolveText(watermark.text || '{{School_Name}}')}
          </span>
        ) : (
          <ServerAssetImg
            src={effectiveLogoSrc}
            alt=""
            style={{
              width: `${wmSizePx}px`,
              height: `${wmSizePx}px`,
              opacity: wmOpacity,
              transform: `rotate(${wmRotate}deg)`,
              objectFit: 'contain',
            }}
          />
        )}
      </div>
    );
  };

  const pageOuterBorderClass =
    pageSetup.pageBorderStyle === 'double'
      ? 'outline-double outline-4 outline-black -outline-offset-8'
      : pageSetup.pageBorderStyle === 'single'
      ? 'outline outline-1 outline-black -outline-offset-8'
      : pageSetup.pageBorderStyle === 'thick'
      ? 'outline outline-2 outline-black -outline-offset-8'
      : pageSetup.pageBorderStyle === 'dashed'
      ? 'outline-dashed outline-1 outline-black -outline-offset-8'
      : '';

  const renderSingleCustomBlockCard = (
    block: WordCustomElementBlock,
    inFloatFlow = false
  ) => {
    const targetId: DesignerSectionTarget = `block:${block.id}`;
    const isBlockSelected = selectedSection === targetId;
    const isMultiSelected = selectedBlockIds.includes(block.id);
    const isFreeMode = block.layoutMode === 'free';
    const canvaTextEffectStyle = getCanvaTextEffectStyle(
      block.textEffect,
      block.textEffectColor,
      block.textColor
    );
    const alignClass =
      block.alignment === 'center'
        ? 'text-center'
        : block.alignment === 'right'
        ? 'text-right'
        : block.alignment === 'justify'
        ? 'text-justify'
        : 'text-left';
    const blockPadClass =
      block.paddingSize === 'compact'
        ? 'px-2.5 py-1'
        : block.paddingSize === 'spacious'
        ? 'px-4 py-3.5'
        : 'px-3 py-2';
    const blockBorderBoxClass =
      block.borderStyle === 'double'
        ? 'border-4 border-double border-black'
        : block.borderStyle === 'single'
        ? 'border border-black'
        : block.borderStyle === 'thick'
        ? 'border-2 border-black'
        : block.borderStyle === 'dashed'
        ? 'border border-dashed border-black'
        : '';

    const widthPct = Math.max(10, Math.min(isFreeMode ? 100 : 150, block.widthPercent || 100));
    const flowBleedStyle: React.CSSProperties =
      !isFreeMode && widthPct > 100
        ? {
            width: `${widthPct}%`,
            maxWidth: 'none',
            marginLeft: `${-((widthPct - 100) / 2)}%`,
            marginRight: `${-((widthPct - 100) / 2)}%`,
          }
        : {};
    const minHeightPx = block.minHeightPx ? Math.max(8, block.minHeightPx) : undefined;
    const flowHorizClass =
      block.blockAlign === 'inline-row' || block.blockAlign === 'inline-3col'
        ? ''
        : block.blockAlign === 'left'
        ? 'mr-auto'
        : block.blockAlign === 'right'
        ? 'ml-auto'
        : 'mx-auto';

    const titleKey = `${block.id}:title`;
    const contentKey = `${block.id}:content`;
    const activeCellForBlock =
      focusedTableCell && focusedTableCell.blockId === block.id ? focusedTableCell : null;
    const blockShadowClass =
      block.shadow === 'md'
        ? 'shadow-md'
        : block.shadow === 'sm'
        ? 'shadow-xs'
        : '';
    const blockRadiusPx = block.borderRadiusPx ? Math.max(0, Math.min(999, block.borderRadiusPx)) : 0;
    const blockBorderColor = block.borderColor || '#000000';
    const hasStrike = Boolean(block.strikethrough || block.doubleStrikethrough);
    const blockTextDecoration =
      block.underline && hasStrike
        ? 'underline line-through'
        : block.underline
        ? 'underline'
        : hasStrike
        ? 'line-through'
        : undefined;

    const effectiveWrapMode: WordTextWrapMode =
      block.wrapMode || (isFreeMode ? 'in-front-of-text' : 'inline');
    const isMediaDraggable =
      block.kind === 'image' ||
      block.kind === 'photo' ||
      block.kind === 'qr' ||
      block.kind === 'divider' ||
      block.kind === 'shape' ||
      block.kind === 'chart' ||
      block.kind === 'smartart';
    const isSquareFloated =
      !isFreeMode && (effectiveWrapMode === 'square-left' || effectiveWrapMode === 'square-right');
    const wrapFloatStyle: React.CSSProperties =
      !isFreeMode && effectiveWrapMode === 'square-left'
        ? { float: 'left', marginRight: '14px', marginBottom: '8px' }
        : !isFreeMode && effectiveWrapMode === 'square-right'
        ? { float: 'right', marginLeft: '14px', marginBottom: '8px' }
        : !isFreeMode && effectiveWrapMode === 'top-bottom'
        ? { clear: 'both', marginTop: '8px', marginBottom: '8px' }
        : inFloatFlow && !isFreeMode
        ? { display: 'block', marginBottom: '10px' }
        : {};
    const effectiveZIndex =
      effectiveWrapMode === 'behind-text'
        ? 1
        : effectiveWrapMode === 'in-front-of-text' || isFreeMode
        ? Math.max(25, block.zIndex ?? 35)
        : block.zIndex ?? undefined;
    const currentWrapMeta =
      WORD_WRAP_OPTIONS.find((w) => w.id === effectiveWrapMode) || WORD_WRAP_OPTIONS[0];
    const resolvedWidthStyle =
      inFloatFlow && !isFreeMode && !isSquareFloated && effectiveWrapMode !== 'top-bottom'
        ? 'auto'
        : isSquareFloated
        ? `${Math.min(widthPct, 65)}%`
        : `${widthPct}%`;

    return (
      <div
        key={block.id}
        data-testid={`custom-canvas-block-${block.id}`}
        data-wrap-mode={effectiveWrapMode}
        data-layout-mode={isFreeMode ? 'free' : 'flow'}
        onPointerDown={(e) => {
          if (!isInteractive || block.locked || e.button !== 0) return;
          const targetEl = e.target as HTMLElement | null;
          if (!targetEl) return;
          if (
            targetEl.closest(
              '[data-editor-chrome="true"], button, input, select, textarea, [contenteditable="true"], .ProseMirror'
            )
          ) {
            return;
          }
          startPointerMoveOrResizeBlock(e, block, 'move', {
            dragThresholdPx: isMediaDraggable ? 4 : 5,
            blockEl: e.currentTarget,
            preventDefaultOnDown: isMediaDraggable,
          });
        }}
        onClick={(e) => {
          e.stopPropagation();
          setOpenWrapPopoverForId(null);
          onToggleSelectBlock?.(block.id, e.shiftKey);
          onSelectSection?.(targetId);
        }}
        onContextMenu={(e) => {
          if (!isInteractive || !onOpenContextMenu) return;
          e.preventDefault();
          e.stopPropagation();
          onToggleSelectBlock?.(block.id, false);
          onSelectSection?.(targetId);
          onOpenContextMenu({
            x: e.clientX,
            y: e.clientY,
            targetType: 'block',
            blockId: block.id,
          });
        }}
        className={`${getSectionHighlightClass(targetId, isFreeMode)} ${
          isMultiSelected && !isBlockSelected && isInteractive
            ? 'ring-1 ring-[#4338CA]/80 ring-offset-1 rounded-[2px]'
            : ''
        } ${
          isFreeMode ? 'absolute shadow-xs' : inFloatFlow && !isSquareFloated ? '' : flowHorizClass
        } ${
          isInteractive && !block.locked
            ? isMediaDraggable
              ? 'cursor-grab active:cursor-grabbing touch-none select-none'
              : 'cursor-move'
            : ''
        }`}
        style={{
          fontFamily: block.fontFamily || typography.bodyFont,
          fontSize: `${block.fontSizePx || typography.bodySizePx}px`,
          color: block.textColor || '#000000',
          lineHeight: block.lineHeight || undefined,
          letterSpacing:
            block.letterSpacingPx !== undefined && block.letterSpacingPx !== 0
              ? `${block.letterSpacingPx}px`
              : undefined,
          textTransform:
            block.textTransform && block.textTransform !== 'none'
              ? block.textTransform
              : undefined,
          fontVariantCaps: block.smallCaps ? 'small-caps' : undefined,
          opacity:
            block.opacity !== undefined && block.opacity < 1 ? block.opacity : undefined,
          transform:
            [
              block.rotationDeg && block.rotationDeg !== 0
                ? `rotate(${block.rotationDeg}deg)`
                : '',
              block.flipHorizontal ? 'scaleX(-1)' : '',
              block.flipVertical ? 'scaleY(-1)' : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined,
          marginTop:
            !isFreeMode && block.spaceBeforePt ? `${block.spaceBeforePt}pt` : undefined,
          marginBottom:
            !isFreeMode && block.spaceAfterPt ? `${block.spaceAfterPt}pt` : undefined,
          width: resolvedWidthStyle,
          minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
          zIndex: effectiveZIndex,
          ...wrapFloatStyle,
          ...flowBleedStyle,
          ...(isFreeMode
            ? {
                left: `${block.xMm ?? pageSetup.margins.leftMm ?? 12}mm`,
                top: `${block.yMm ?? 38}mm`,
              }
            : {}),
        }}
      >
        {/* Group membership indicator badge */}
        {block.groupId && isInteractive && (isBlockSelected || isMultiSelected) && (
          <div
            data-editor-chrome="true"
            className="print:hidden no-print absolute -bottom-5 left-0 z-30 bg-indigo-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs whitespace-nowrap"
            style={{ WebkitTextStroke: '0px', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
          >
            Grouped
          </div>
        )}

        {/* 8-Point Interactive Resize Handles & Floating MS Word Layout Toolbar */}
        {isBlockSelected && isInteractive && (
          <>
            {activeDragBadge && activeDragBadge.blockId === block.id && (
              <div
                data-editor-chrome="true"
                data-testid={`live-drag-coordinate-badge-${block.id}`}
                className="print:hidden no-print absolute -top-8 left-0 z-40 bg-slate-900/95 text-white text-[10px] font-mono font-medium tabular-nums px-2 py-0.5 rounded-md shadow-md whitespace-nowrap"
                style={{ WebkitTextStroke: '0px' }}
              >
                {activeDragBadge.text}
              </div>
            )}

            {/* 8 Resize Handles around the blue selection frame (generous invisible hit zones + crisp pill/circle grips) */}
            {!block.locked &&
              (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => {
                const isSideVert = dir === 'e' || dir === 'w';
                const isSideHoriz = dir === 'n' || dir === 's';
                const hitClass =
                  dir === 'nw'
                    ? '-top-2.5 -left-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 'n'
                    ? '-top-2.5 left-1/2 -translate-x-1/2 w-11 h-5 cursor-ns-resize'
                    : dir === 'ne'
                    ? '-top-2.5 -right-2.5 w-5 h-5 cursor-nesw-resize'
                    : dir === 'e'
                    ? 'top-1/2 -translate-y-1/2 -right-2.5 w-5 h-11 cursor-ew-resize'
                    : dir === 'se'
                    ? '-bottom-2.5 -right-2.5 w-5 h-5 cursor-nwse-resize'
                    : dir === 's'
                    ? '-bottom-2.5 left-1/2 -translate-x-1/2 w-11 h-5 cursor-ns-resize'
                    : dir === 'sw'
                    ? '-bottom-2.5 -left-2.5 w-5 h-5 cursor-nesw-resize'
                    : 'top-1/2 -translate-y-1/2 -left-2.5 w-5 h-11 cursor-ew-resize';
                const gripClass = isSideVert
                  ? 'w-1.5 h-7 rounded-full'
                  : isSideHoriz
                  ? 'w-7 h-1.5 rounded-full'
                  : 'w-2.5 h-2.5 rounded-full';
                return (
                  <div
                    key={`handle-${dir}`}
                    data-editor-chrome="true"
                    data-testid={`resize-handle-${block.id}-${dir}`}
                    title={
                      isSideVert
                        ? 'Drag side handle to resize width (snaps to margins & full page edges)'
                        : isSideHoriz
                        ? 'Drag to resize height'
                        : 'Drag corner to resize'
                    }
                    onPointerDown={(e) => startPointerMoveOrResizeBlock(e, block, dir)}
                    className={`print:hidden no-print group/rh absolute ${hitClass} flex items-center justify-center touch-none z-30`}
                  >
                    <span
                      className={`${gripClass} bg-white border-2 border-[#185ABD] group-hover/rh:bg-[#185ABD] group-hover/rh:scale-110 transition-all shadow-[0_1px_3px_rgba(15,23,42,0.28)]`}
                    />
                  </div>
                );
              })}

            <div
              data-editor-chrome="true"
              data-testid={`floating-block-toolbar-${block.id}`}
              onClick={(e) => e.stopPropagation()}
              className="print:hidden no-print absolute -top-8 right-0 z-40 inline-flex items-center gap-1 bg-slate-900 text-white rounded-md px-1.5 py-0.5 shadow-md text-[11px] whitespace-nowrap"
              style={{ WebkitTextStroke: '0px', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              {/* Drag Handle for Free Positioning */}
              {!block.locked && (
                <button
                  type="button"
                  title="Drag to reposition element on page"
                  onPointerDown={(e) => startPointerMoveOrResizeBlock(e, block, 'move')}
                  className="px-1.5 py-0.5 bg-indigo-600 hover:bg-indigo-500 rounded text-[10px] font-semibold cursor-grab active:cursor-grabbing inline-flex items-center gap-0.5"
                >
                  <Move className="w-3 h-3" />
                  <span>Drag</span>
                </button>
              )}

              {/* Lock / Unlock Layer Button */}
              {onInlineUpdateTemplate && (
                <button
                  type="button"
                  data-testid={`floating-lock-block-${block.id}`}
                  title={
                    block.locked
                      ? 'Unlock element so it can be moved or resized'
                      : 'Lock element position & size on the sheet'
                  }
                  onClick={() =>
                    onInlineUpdateTemplate((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id ? { ...b, locked: !b.locked } : b
                      ),
                    }))
                  }
                  className={`p-1 rounded cursor-pointer ${
                    block.locked
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {block.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>
              )}

              {/* MS Word Layout Options / Wrap Text Popover */}
              {onInlineUpdateTemplate && (
                <div className="relative">
                  <button
                    type="button"
                    data-testid={`floating-wrap-btn-${block.id}`}
                    title="Layout Options (Wrap Text)"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenWrapPopoverForId((curr) => (curr === block.id ? null : block.id));
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                      isFreeMode
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                    }`}
                  >
                    Wrap: {currentWrapMeta.shortLabel} ▾
                  </button>
                  {openWrapPopoverForId === block.id && (
                    <div
                      data-editor-chrome="true"
                      data-testid={`floating-wrap-popover-${block.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-7 w-56 bg-white text-slate-800 border border-[#C8C6C4] rounded-xs shadow-xl py-1 z-50 text-left"
                    >
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#605E5C] border-b border-[#EDEBE9]">
                        Layout Options (Wrap Text)
                      </div>
                      {WORD_WRAP_OPTIONS.map((opt) => {
                        const isFreeWrap = opt.id === 'behind-text' || opt.id === 'in-front-of-text';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onInlineUpdateTemplate((prev) => ({
                                ...prev,
                                customBlocks: (prev.customBlocks || []).map((b) =>
                                  b.id === block.id
                                    ? {
                                        ...b,
                                        wrapMode: opt.id,
                                        layoutMode: isFreeWrap ? 'free' : 'flow',
                                        widthPercent:
                                          opt.id === 'square-left' || opt.id === 'square-right'
                                            ? Math.min(b.widthPercent || 42, 48)
                                            : b.widthPercent,
                                        zIndex:
                                          opt.id === 'behind-text'
                                            ? 1
                                            : opt.id === 'in-front-of-text'
                                            ? Math.max(25, b.zIndex ?? 35)
                                            : b.zIndex,
                                        xMm: b.xMm ?? pageSetup.margins.leftMm ?? 12,
                                        yMm: b.yMm ?? 42,
                                      }
                                    : b
                                ),
                              }));
                              setOpenWrapPopoverForId(null);
                            }}
                            className={`w-full px-2.5 py-1.5 text-left hover:bg-[#EFF6FC] cursor-pointer flex flex-col ${
                              effectiveWrapMode === opt.id ? 'bg-[#EFF6FC] text-[#185ABD] font-semibold' : ''
                            }`}
                          >
                            <span className="text-[11px]">{opt.label}</span>
                            <span className="text-[9px] text-slate-500 font-normal">{opt.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Change Picture quick button for image/photo blocks */}
              {(block.kind === 'image' || block.kind === 'photo') && onReplaceBlockImageClick && (
                <button
                  type="button"
                  title="Change Picture from computer"
                  onClick={() => onReplaceBlockImageClick()}
                  className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
                >
                  Replace
                </button>
              )}

              {/* Quick Width Pill (cycles 32% 3-Col / 48% 2-Col / 75% / 100%) */}
              {onInlineUpdateTemplate && (
                <button
                  type="button"
                  title="Cycle Block Width (32% 3-Col / 48% 2-Col / 75% / 100%)"
                  onClick={() => {
                    const nextW =
                      widthPct >= 95 ? 32 : widthPct < 40 ? 48 : widthPct < 65 ? 75 : 100;
                    onInlineUpdateTemplate((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? {
                              ...b,
                              widthPercent: nextW,
                              blockAlign:
                                nextW === 32
                                  ? 'inline-3col'
                                  : nextW === 48
                                  ? 'inline-row'
                                  : b.blockAlign === 'inline-row' || b.blockAlign === 'inline-3col'
                                  ? 'center'
                                  : b.blockAlign,
                            }
                          : b
                      ),
                    }));
                  }}
                  className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] font-mono cursor-pointer"
                >
                  {widthPct}%W
                </button>
              )}

              {/* 1-Click Center or Multi-Column Row Toggle */}
              {onInlineUpdateTemplate && (
                <button
                  type="button"
                  title={
                    isFreeMode
                      ? 'Snap horizontally to page center'
                      : 'Cycle 1-Col Full Row / 2-Col Row (48%) / 3-Col Row (32%)'
                  }
                  onClick={() =>
                    onInlineUpdateTemplate((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) => {
                        if (b.id !== block.id) return b;
                        if (isFreeMode) {
                          return alignCustomBlockOnPage(b, 'center', prev.pageSetup);
                        }
                        if (b.blockAlign === 'inline-row') {
                          return { ...b, blockAlign: 'inline-3col', widthPercent: 32 };
                        }
                        if (b.blockAlign === 'inline-3col') {
                          return { ...b, blockAlign: 'center', widthPercent: 100 };
                        }
                        return {
                          ...b,
                          blockAlign: 'inline-row',
                          widthPercent: Math.min(b.widthPercent || 48, 48),
                        };
                      }),
                    }))
                  }
                  className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] font-semibold cursor-pointer"
                >
                  {isFreeMode
                    ? 'Center'
                    : block.blockAlign === 'inline-3col'
                    ? '3-Col'
                    : block.blockAlign === 'inline-row'
                    ? '2-Col'
                    : '1-Col'}
                </button>
              )}

              {/* Contextual MS Word Table Actions & 1-Click Exam Subject Sync */}
              {block.kind === 'table' && onInlineUpdateTemplate && (
                <>
                  <button
                    type="button"
                    data-testid={`floating-sync-exam-subjects-${block.id}`}
                    title="Auto-populate rows for every subject in the active exam + TOTAL row"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        customBlocks: (prev.customBlocks || []).map((b) =>
                          b.id === block.id
                            ? populateCustomTableWithExamSubjects(b, examConfig)
                            : b
                        ),
                      }))
                    }
                    className="px-1.5 py-0.5 bg-violet-600 hover:bg-violet-500 rounded text-[10px] font-semibold cursor-pointer"
                  >
                    Sync Subjects
                  </button>
                  <button
                    type="button"
                    title="Insert Row Below Active Cell"
                    onClick={() => {
                      const rIdx =
                        activeCellForBlock?.rowIndex ??
                        Math.max(0, (block.tableRows?.length || 1) - 1);
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        customBlocks: (prev.customBlocks || []).map((b) =>
                          b.id === block.id ? insertTableRowAt(b, rIdx, 'below') : b
                        ),
                      }));
                    }}
                    className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-500 rounded text-[10px] font-semibold cursor-pointer"
                  >
                    +Row
                  </button>
                  {(block.tableRows?.length || 0) > 1 && (
                    <button
                      type="button"
                      title="Delete Active Row"
                      onClick={() => {
                        const rIdx =
                          activeCellForBlock?.rowIndex ??
                          Math.max(0, (block.tableRows?.length || 1) - 1);
                        onInlineUpdateTemplate((prev) => ({
                          ...prev,
                          customBlocks: (prev.customBlocks || []).map((b) =>
                            b.id === block.id ? deleteTableRowAt(b, rIdx) : b
                          ),
                        }));
                      }}
                      className="px-1.5 py-0.5 bg-slate-800 hover:bg-red-700 rounded text-[10px] font-semibold cursor-pointer"
                    >
                      -Row
                    </button>
                  )}
                  <button
                    type="button"
                    title="Insert Column to the Right of Active Cell"
                    onClick={() => {
                      const cIdx =
                        activeCellForBlock?.colIndex ??
                        Math.max(0, ((block.tableRows || [])[0]?.cells.length || 1) - 1);
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        customBlocks: (prev.customBlocks || []).map((b) =>
                          b.id === block.id ? insertTableColumnAt(b, cIdx, 'right') : b
                        ),
                      }));
                    }}
                    className="px-1.5 py-0.5 bg-emerald-600 hover:bg-emerald-500 rounded text-[10px] font-semibold cursor-pointer"
                  >
                    +Col
                  </button>
                  {((block.tableRows || [])[0]?.cells.length || 0) > 1 && (
                    <button
                      type="button"
                      title="Delete Active Column"
                      onClick={() => {
                        const cIdx =
                          activeCellForBlock?.colIndex ??
                          Math.max(0, ((block.tableRows || [])[0]?.cells.length || 1) - 1);
                        onInlineUpdateTemplate((prev) => ({
                          ...prev,
                          customBlocks: (prev.customBlocks || []).map((b) =>
                            b.id === block.id ? deleteTableColumnAt(b, cIdx) : b
                          ),
                        }));
                      }}
                      className="px-1.5 py-0.5 bg-slate-800 hover:bg-red-700 rounded text-[10px] font-semibold cursor-pointer"
                    >
                      -Col
                    </button>
                  )}
                </>
              )}
              {!isFreeMode && onMoveCustomBlock && (
                <>
                  <button
                    type="button"
                    title="Move Block Up"
                    onClick={() => onMoveCustomBlock(block.id, 'up')}
                    className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Move Block Down"
                    onClick={() => onMoveCustomBlock(block.id, 'down')}
                    className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </>
              )}
              {onDuplicateCustomBlock && (
                <button
                  type="button"
                  title="Duplicate Block"
                  onClick={() => onDuplicateCustomBlock(block.id)}
                  className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
              {onDeleteCustomBlock && (
                <button
                  type="button"
                  title="Delete Block"
                  onClick={() => onDeleteCustomBlock(block.id)}
                  className="p-1 text-red-300 hover:bg-red-900/60 hover:text-red-200 rounded cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </>
        )}

        {block.kind === 'divider' ? (
          block.id.startsWith('break-') ? (
            <div
              data-testid={`word-document-break-${block.contentTemplate || 'section'}`}
              style={{
                breakAfter:
                  block.contentTemplate === 'column-break'
                    ? 'column'
                    : block.contentTemplate === 'section-next-page'
                    ? 'page'
                    : undefined,
                pageBreakAfter:
                  block.contentTemplate === 'section-next-page' ? 'always' : undefined,
              }}
              className="my-2 flex items-center gap-2 select-none print:my-0"
            >
              <div
                className={`flex-1 ${
                  block.contentTemplate === 'section-next-page'
                    ? 'border-t-2 border-double border-[#185ABD]/60'
                    : 'border-t border-dashed border-[#64748B]/70'
                } print:hidden`}
              />
              <span className="text-[9.5px] font-mono text-[#185ABD] px-1.5 print:hidden">
                {block.title || 'Section Break'}
              </span>
              <div
                className={`flex-1 ${
                  block.contentTemplate === 'section-next-page'
                    ? 'border-t-2 border-double border-[#185ABD]/60'
                    : 'border-t border-dashed border-[#64748B]/70'
                } print:hidden`}
              />
            </div>
          ) : (
            <hr
              style={{ borderColor: blockBorderColor }}
              className={
                block.borderStyle === 'double'
                  ? 'border-t-4 border-double my-1.5'
                  : block.borderStyle === 'thick'
                  ? 'border-t-2 my-1.5'
                  : block.borderStyle === 'dashed'
                  ? 'border-t border-dashed my-1.5'
                  : 'border-t my-1.5'
              }
            />
          )
        ) : block.kind === 'image' ? (
          <div
            className={`${blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} ${
              block.bold ? 'font-bold' : 'font-normal'
            } ${block.italic ? 'italic' : ''} ${block.underline ? 'underline' : ''}`}
            style={{
              minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderRadius: blockRadiusPx ? `${blockRadiusPx}px` : undefined,
              backgroundColor:
                block.backgroundColor && block.backgroundColor !== '#FFFFFF'
                  ? block.backgroundColor
                  : undefined,
            }}
          >
            {block.imageMask && block.imageMask !== 'none' || block.imageCrop ? (
              <CanvaMaskedImage
                src={block.imageUrl?.trim() || effectiveLogoSrc}
                alt={block.title || 'Seal / Stamp'}
                heightPx={block.imageHeightPx || 72}
                mask={block.imageMask}
                crop={block.imageCrop}
              />
            ) : (
              <ServerAssetImg
                src={block.imageUrl?.trim() || effectiveLogoSrc}
                alt={block.title || 'Seal / Stamp'}
                draggable={false}
                style={{
                  height: `${block.imageHeightPx || 72}px`,
                  width: 'auto',
                }}
                className={`object-contain select-none pointer-events-none ${
                  block.alignment === 'center'
                    ? 'mx-auto'
                    : block.alignment === 'right'
                    ? 'ml-auto'
                    : ''
                }`}
              />
            )}
            {block.title.trim() && (
              <div
                contentEditable={inlineEditable}
                suppressContentEditableWarning
                onFocus={(e) => {
                  setFocusedInlineKey(titleKey);
                  captureCaretInElement(titleKey, e.currentTarget);
                  onRegisterFocusedTokenInserter?.((token: string) => {
                    const caret = lastCaretRef.current?.key === titleKey ? lastCaretRef.current : null;
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? { ...b, title: spliceTokenIntoText(b.title, token, caret?.start, caret?.end).nextText }
                          : b
                      ),
                    }));
                  });
                }}
                onKeyUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
                onMouseUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
                onBlur={(e) => {
                  setFocusedInlineKey((k) => (k === titleKey ? null : k));
                  if (!inlineEditable || !onInlineUpdateTemplate) return;
                  const val = e.currentTarget.textContent || '';
                  onInlineUpdateTemplate((prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id ? { ...b, title: val } : b
                    ),
                  }));
                }}
                className="font-bold mt-1 outline-none focus:bg-blue-50/60 rounded-xs"
              >
                {focusedInlineKey === titleKey ? block.title : renderRichDisplayText(block.title)}
              </div>
            )}
            {block.contentTemplate.trim() && (
              <div
                contentEditable={inlineEditable}
                suppressContentEditableWarning
                onFocus={(e) => {
                  setFocusedInlineKey(contentKey);
                  captureCaretInElement(contentKey, e.currentTarget);
                  onRegisterFocusedTokenInserter?.((token: string) => {
                    const caret = lastCaretRef.current?.key === contentKey ? lastCaretRef.current : null;
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? {
                              ...b,
                              contentTemplate: spliceTokenIntoText(
                                b.contentTemplate,
                                token,
                                caret?.start,
                                caret?.end
                              ).nextText,
                            }
                          : b
                      ),
                    }));
                  });
                }}
                onKeyUp={(e) => captureCaretInElement(contentKey, e.currentTarget)}
                onMouseUp={(e) => captureCaretInElement(contentKey, e.currentTarget)}
                onBlur={(e) => {
                  setFocusedInlineKey((k) => (k === contentKey ? null : k));
                  if (!inlineEditable || !onInlineUpdateTemplate) return;
                  const val = e.currentTarget.textContent || '';
                  onInlineUpdateTemplate((prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id ? { ...b, contentTemplate: val } : b
                    ),
                  }));
                }}
                className="text-[12px] leading-snug whitespace-pre-wrap outline-none mt-0.5 focus:bg-blue-50/60 rounded-xs"
              >
                {focusedInlineKey === contentKey
                  ? block.contentTemplate
                  : renderRichDisplayText(block.contentTemplate)}
              </div>
            )}
          </div>
        ) : block.kind === 'photo' ? (
          <div
            data-testid={`custom-photo-block-${block.id}`}
            className={`${blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} flex flex-col ${
              block.alignment === 'center'
                ? 'items-center'
                : block.alignment === 'right'
                ? 'items-end'
                : 'items-start'
            }`}
            style={{
              minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderRadius: blockRadiusPx ? `${blockRadiusPx}px` : undefined,
              backgroundColor:
                block.backgroundColor && block.backgroundColor !== '#FFFFFF'
                  ? block.backgroundColor
                  : '#F8FAFC',
            }}
          >
            {(() => {
              const photoH = Math.max(68, Math.min(200, block.imageHeightPx || 96));
              const photoW = Math.round(photoH * 0.78);
              const photoSrc = block.imageUrl?.trim() || result.student.photoUrl?.trim() || '';
              if ((block.imageMask && block.imageMask !== 'none') || block.imageCrop) {
                return (
                  <div style={{ width: `${photoW}px` }}>
                    <CanvaMaskedImage
                      src={photoSrc}
                      alt={result.student.name || 'Student Passport Photo'}
                      heightPx={photoH}
                      mask={block.imageMask}
                      crop={block.imageCrop}
                      fallbackLabel="Student Photo"
                    />
                  </div>
                );
              }
              return photoSrc ? (
                <ServerAssetImg
                  src={photoSrc}
                  alt={result.student.name || 'Student Passport Photo'}
                  draggable={false}
                  style={{ width: `${photoW}px`, height: `${photoH}px` }}
                  className="object-cover border border-slate-300 rounded-xs select-none pointer-events-none"
                />
              ) : (
                <div
                  style={{ width: `${photoW}px`, height: `${photoH}px`, WebkitTextStroke: '0px' }}
                  className="border border-dashed border-slate-400 bg-white/90 rounded-xs flex flex-col items-center justify-center text-slate-400 text-[10px] font-medium text-center px-1"
                >
                  <Camera className="w-4 h-4 mb-1 text-slate-400" />
                  <span>Student Photo</span>
                </div>
              );
            })()}
            {block.title.trim() && (
              <div
                contentEditable={inlineEditable}
                suppressContentEditableWarning
                onFocus={(e) => {
                  setFocusedInlineKey(titleKey);
                  captureCaretInElement(titleKey, e.currentTarget);
                  onRegisterFocusedTokenInserter?.((token: string) => {
                    const caret = lastCaretRef.current?.key === titleKey ? lastCaretRef.current : null;
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? { ...b, title: spliceTokenIntoText(b.title, token, caret?.start, caret?.end).nextText }
                          : b
                      ),
                    }));
                  });
                }}
                onKeyUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
                onMouseUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
                onBlur={(e) => {
                  setFocusedInlineKey((k) => (k === titleKey ? null : k));
                  if (!inlineEditable || !onInlineUpdateTemplate) return;
                  const val = e.currentTarget.textContent || '';
                  onInlineUpdateTemplate((prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id ? { ...b, title: val } : b
                    ),
                  }));
                }}
                className="text-[11px] font-bold mt-1 outline-none focus:bg-blue-50/60 rounded-xs"
              >
                {focusedInlineKey === titleKey ? block.title : renderRichDisplayText(block.title)}
              </div>
            )}
          </div>
        ) : block.kind === 'qr' ? (
          <div
            data-testid={`custom-qr-block-${block.id}`}
            className={`${blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} flex flex-col ${
              block.alignment === 'center'
                ? 'items-center'
                : block.alignment === 'right'
                ? 'items-end'
                : 'items-start'
            }`}
            style={{
              minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderRadius: blockRadiusPx ? `${blockRadiusPx}px` : undefined,
              backgroundColor: block.backgroundColor || '#FFFFFF',
              WebkitTextStroke: '0px',
            }}
          >
            {(() => {
              const qrSizePx = Math.max(48, Math.min(136, block.imageHeightPx || 72));
              const { payload } = buildReportCardVerificationPayload({
                examId,
                examInfo: SVA_EXAM_INFO,
                result,
              });
              const matrix = buildQrMatrix(payload);
              return (
                <svg
                  width={qrSizePx}
                  height={qrSizePx}
                  viewBox={`0 0 ${matrix.size} ${matrix.size}`}
                  shapeRendering="crispEdges"
                  aria-label="Report Card Verification QR Code"
                  className="bg-white"
                >
                  <rect width={matrix.size} height={matrix.size} fill="#FFFFFF" />
                  {matrix.modules.map((rowArr, r) =>
                    rowArr.map((dark, c) =>
                      dark ? (
                        <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" />
                      ) : null
                    )
                  )}
                </svg>
              );
            })()}
            <div
              contentEditable={inlineEditable}
              suppressContentEditableWarning
              onFocus={(e) => {
                setFocusedInlineKey(titleKey);
                captureCaretInElement(titleKey, e.currentTarget);
                onRegisterFocusedTokenInserter?.((token: string) => {
                  const caret = lastCaretRef.current?.key === titleKey ? lastCaretRef.current : null;
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id
                        ? { ...b, title: spliceTokenIntoText(b.title, token, caret?.start, caret?.end).nextText }
                        : b
                    ),
                  }));
                });
              }}
              onKeyUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
              onMouseUp={(e) => captureCaretInElement(titleKey, e.currentTarget)}
              onBlur={(e) => {
                setFocusedInlineKey((k) => (k === titleKey ? null : k));
                if (!inlineEditable || !onInlineUpdateTemplate) return;
                const val = e.currentTarget.textContent || '';
                onInlineUpdateTemplate((prev) => ({
                  ...prev,
                  customBlocks: (prev.customBlocks || []).map((b) =>
                    b.id === block.id ? { ...b, title: val } : b
                  ),
                }));
              }}
              className="text-[10px] font-mono text-slate-700 mt-1 outline-none focus:bg-blue-50/60 rounded-xs text-center"
            >
              {focusedInlineKey === titleKey
                ? block.title || 'Scan to Verify · {{Verification_Code}}'
                : renderRichDisplayText(block.title || 'Scan to Verify · {{Verification_Code}}')}
            </div>
          </div>
        ) : block.kind === 'table' ? (
          <div>
            {block.title.trim() && (
              <div className={`font-bold mb-1 ${alignClass}`}>
                <StudioRichTextEditor
                  richHtml={block.richTitleHtml}
                  plainText={block.title}
                  tokenMap={tokenMap}
                  previewMode={previewMode}
                  editable={inlineEditable}
                  compact
                  style={canvaTextEffectStyle}
                  onFocusEditor={onFocusRichEditor}
                  onActivate={() => onSelectSection?.(targetId)}
                  onChange={(nextHtml, nextPlain) => {
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? { ...b, richTitleHtml: nextHtml, title: nextPlain }
                          : b
                      ),
                    }));
                  }}
                />
              </div>
            )}
            <AdvancedWordTableBlock
              block={block}
              tokenMap={tokenMap}
              previewMode={previewMode}
              editable={inlineEditable}
              isActiveBlock={isBlockSelected}
              selectedCellRange={selectedCellRange}
              onSelectCellRange={(range) => {
                const norm = normalizeCellRange(range);
                const cellRef = {
                  blockId: block.id,
                  rowIndex: norm.minRow,
                  colIndex: norm.minCol,
                };
                setFocusedTableCell(cellRef);
                onFocusTableCell?.(cellRef);
                onSelectCellRange?.(range);
              }}
              onFocusEditor={onFocusRichEditor}
              onSelectBlock={() => onSelectSection?.(targetId)}
              onCommitUndoSnapshot={onCommitUndoSnapshot}
              onUpdateBlock={(updater, options) => {
                onInlineUpdateTemplate?.(
                  (prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id ? updater(b) : b
                    ),
                  }),
                  options
                );
              }}
            />
          </div>
        ) : block.kind === 'chart' ? (
          <div data-testid={`custom-chart-block-${block.id}`} className="w-full">
            <WordChartSvgRender
              config={
                block.chartConfig || {
                  chartType: 'column',
                  title: block.title || 'Subject Performance Chart',
                  dataSource: 'live-subjects',
                  accentColor: '#185ABD',
                  showDataLabels: true,
                }
              }
              subjectSeries={subjectChartSeries}
              resolvedTitle={resolveText(
                block.chartConfig?.title || block.title || 'Subject-Wise Marks Performance'
              )}
              fontFamily={block.fontFamily || typography.bodyFont}
            />
          </div>
        ) : block.kind === 'smartart' ? (
          <div data-testid={`custom-smartart-block-${block.id}`} className="w-full">
            <WordSmartArtRender
              config={
                block.smartArtConfig || {
                  layout: 'process',
                  accentColor: '#185ABD',
                  nodes: [
                    { id: 'n1', title: 'Step 1', subtitle: 'Assessment' },
                    { id: 'n2', title: 'Step 2', subtitle: '{{Grade}}' },
                  ],
                }
              }
              resolveText={resolveText}
              fontFamily={block.fontFamily || typography.bodyFont}
            />
          </div>
        ) : block.kind === 'shape' && block.wordShapePreset ? (
          <div
            data-testid={`custom-word24-shape-block-${block.id}`}
            className="w-full h-full flex items-center justify-center relative"
            style={{ minHeight: `${minHeightPx || 68}px` }}
          >
            <WordShapeSvgRender
              presetId={block.wordShapePreset}
              fillColor={
                block.backgroundColor && block.backgroundColor !== 'transparent'
                  ? block.backgroundColor
                  : block.textColor || '#EFF6FF'
              }
              strokeColor={block.borderColor || '#185ABD'}
              text={block.title ? resolveText(block.title) : undefined}
              fontFamily={block.fontFamily || typography.bodyFont}
              fontSizePx={block.fontSizePx || 12}
              textColor="#0F172A"
            />
          </div>
        ) : block.kind === 'shape' && block.vectorGraphicId ? (
          <div
            data-testid={`custom-vector-block-${block.id}`}
            className="w-full h-full flex items-center justify-center relative"
            style={{ minHeight: `${minHeightPx || 64}px` }}
          >
            <CanvaVectorGraphicRender
              graphicId={block.vectorGraphicId}
              fillColor={block.textColor || undefined}
              strokeColor={block.borderColor || undefined}
              overlayText={block.title ? resolveText(block.title) : undefined}
              fontSizePx={block.fontSizePx || 14}
              fontFamily={block.fontFamily || typography.bodyFont}
              textEffect={block.textEffect}
              textEffectColor={block.textEffectColor}
            />
          </div>
        ) : block.kind === 'shape' ? (
          <div
            data-testid={`custom-shape-block-${block.id}`}
            className={`${block.shapeType === 'accent-bar' ? 'p-0' : blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} flex flex-col justify-center ${
              block.bold ? 'font-bold' : 'font-normal'
            } ${block.italic ? 'italic' : ''}`}
            style={{
              minHeight: `${minHeightPx || (block.shapeType === 'accent-bar' ? 8 : block.shapeType === 'circle' ? 88 : 44)}px`,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderWidth:
                block.borderStyle !== 'none' && block.borderWidthPx !== undefined
                  ? `${block.borderWidthPx}px`
                  : undefined,
              borderRadius:
                block.shapeType === 'circle'
                  ? '9999px'
                  : block.shapeType === 'pill'
                  ? '9999px'
                  : blockRadiusPx
                  ? `${blockRadiusPx}px`
                  : undefined,
              backgroundImage: block.backgroundGradient || undefined,
              backgroundColor: block.backgroundGradient
                ? undefined
                : block.backgroundColor || '#EFF6FF',
              textDecoration: blockTextDecoration,
              textDecorationStyle: block.doubleStrikethrough
                ? 'double'
                : block.underline
                ? block.underlineStyle || 'solid'
                : undefined,
              textDecorationColor:
                block.underline && block.underlineColor ? block.underlineColor : undefined,
              aspectRatio: block.shapeType === 'circle' ? '1 / 1' : undefined,
            }}
          >
            {block.shapeType !== 'accent-bar' && (
              <>
                {(block.title.trim() || block.richTitleHtml) && (
                  <div className="font-bold">
                    <StudioRichTextEditor
                      richHtml={block.richTitleHtml}
                      plainText={block.title}
                      tokenMap={tokenMap}
                      previewMode={previewMode}
                      editable={inlineEditable}
                      compact
                      style={canvaTextEffectStyle}
                      onFocusEditor={onFocusRichEditor}
                      onActivate={() => onSelectSection?.(targetId)}
                      onChange={(nextHtml, nextPlain) => {
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          customBlocks: (prev.customBlocks || []).map((b) =>
                            b.id === block.id
                              ? { ...b, richTitleHtml: nextHtml, title: nextPlain }
                              : b
                          ),
                        }));
                      }}
                    />
                  </div>
                )}
                {(block.contentTemplate.trim() || block.richHtml || inlineEditable) && (
                  <div className="text-[0.88em] leading-snug mt-0.5">
                    <StudioRichTextEditor
                      richHtml={block.richHtml}
                      plainText={block.contentTemplate}
                      tokenMap={tokenMap}
                      previewMode={previewMode}
                      editable={inlineEditable}
                      placeholder="Add shape text..."
                      style={canvaTextEffectStyle}
                      onFocusEditor={onFocusRichEditor}
                      onActivate={() => onSelectSection?.(targetId)}
                      onChange={(nextHtml, nextPlain) => {
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          customBlocks: (prev.customBlocks || []).map((b) =>
                            b.id === block.id
                              ? { ...b, richHtml: nextHtml, contentTemplate: nextPlain }
                              : b
                          ),
                        }));
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        ) : block.curveAngleDeg && Math.abs(block.curveAngleDeg) >= 4 ? (
          <div
            data-testid={`custom-curved-text-block-${block.id}`}
            className={`${blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} relative`}
            style={{
              minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderRadius: blockRadiusPx ? `${blockRadiusPx}px` : undefined,
              backgroundImage: block.backgroundGradient || undefined,
              backgroundColor:
                !block.backgroundGradient &&
                block.backgroundColor &&
                block.backgroundColor !== '#FFFFFF' &&
                block.backgroundColor !== 'transparent'
                  ? block.backgroundColor
                  : undefined,
            }}
          >
            <CurvedTextSvg
              id={block.id}
              text={resolveText(block.title || block.contentTemplate || 'CURVED HEADING')}
              curveAngleDeg={block.curveAngleDeg}
              fontFamily={block.fontFamily || typography.schoolNameFont}
              fontSizePx={block.fontSizePx || 24}
              textColor={block.textColor || '#1E3A8A'}
              bold={block.bold !== false}
              italic={Boolean(block.italic)}
              letterSpacingPx={block.letterSpacingPx ?? 1}
              textEffect={block.textEffect}
              textEffectColor={block.textEffectColor}
            />
            {isBlockSelected && isInteractive && (
              <input
                type="text"
                data-editor-chrome="true"
                aria-label="Edit Curved Text"
                value={block.title || block.contentTemplate || ''}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const val = e.target.value;
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    customBlocks: (prev.customBlocks || []).map((b) =>
                      b.id === block.id ? { ...b, title: val } : b
                    ),
                  }));
                }}
                placeholder="Type arched heading or {{School_Name}}"
                className="print:hidden no-print mt-1 w-full h-6 px-2 text-[11px] font-sans text-slate-900 bg-white/95 border border-blue-400 rounded shadow-2xs focus:outline-none"
                style={{ WebkitTextStroke: '0px' }}
              />
            )}
          </div>
        ) : isModernCanvaLayout && block.kind === 'banner' && block.id.startsWith('cat-') && !isFreeMode ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 border rounded-[6px] bg-white/90"
            style={{
              borderColor: blockBorderColor || `${canvaAccentColor}2A`,
              backgroundColor:
                block.backgroundColor && block.backgroundColor !== '#FFFFFF'
                  ? block.backgroundColor
                  : '#FFFFFFD9',
            }}
          >
            {(block.title.trim() || block.richTitleHtml) && (
              <div
                className="font-bold shrink-0"
                style={{ color: canvaAccentColor, fontSize: `${Math.max(10.5, typography.bodySizePx - 0.5)}px` }}
              >
                <StudioRichTextEditor
                  richHtml={block.richTitleHtml}
                  plainText={block.title}
                  tokenMap={tokenMap}
                  previewMode={previewMode}
                  editable={inlineEditable}
                  compact
                  style={canvaTextEffectStyle}
                  onFocusEditor={onFocusRichEditor}
                  onActivate={() => onSelectSection?.(targetId)}
                  onChange={(nextHtml, nextPlain) => {
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? { ...b, richTitleHtml: nextHtml, title: nextPlain }
                          : b
                      ),
                    }));
                  }}
                />
              </div>
            )}
            {(block.contentTemplate.trim() || block.richHtml || inlineEditable) && (
              <div
                className="text-slate-600 text-right flex-1 min-w-[200px]"
                style={{ fontSize: `${Math.max(10, typography.bodySizePx - 1)}px` }}
              >
                <StudioRichTextEditor
                  richHtml={block.richHtml}
                  plainText={block.contentTemplate}
                  tokenMap={tokenMap}
                  previewMode={previewMode}
                  editable={inlineEditable}
                  compact
                  style={canvaTextEffectStyle}
                  onFocusEditor={onFocusRichEditor}
                  onActivate={() => onSelectSection?.(targetId)}
                  onChange={(nextHtml, nextPlain) => {
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      customBlocks: (prev.customBlocks || []).map((b) =>
                        b.id === block.id
                          ? { ...b, richHtml: nextHtml, contentTemplate: nextPlain }
                          : b
                      ),
                    }));
                  }}
                />
              </div>
            )}
          </div>
        ) : (
          <div
            className={`${blockPadClass} ${alignClass} ${blockBorderBoxClass} ${blockShadowClass} ${
              block.bold ? 'font-bold' : 'font-normal'
            } ${block.italic ? 'italic' : ''} ${
              block.showBannerLogo ? 'flex items-center gap-3' : ''
            }`}
            style={{
              minHeight: minHeightPx ? `${minHeightPx}px` : undefined,
              borderColor: block.borderStyle !== 'none' ? blockBorderColor : undefined,
              borderWidth:
                block.borderStyle !== 'none' && block.borderWidthPx !== undefined
                  ? `${block.borderWidthPx}px`
                  : undefined,
              borderRadius: blockRadiusPx ? `${blockRadiusPx}px` : undefined,
              textDecoration: blockTextDecoration,
              textDecorationStyle: block.doubleStrikethrough
                ? 'double'
                : block.underline
                ? block.underlineStyle || 'solid'
                : undefined,
              textDecorationColor:
                block.underline && block.underlineColor ? block.underlineColor : undefined,
              backgroundImage: block.backgroundGradient || undefined,
              backgroundColor:
                !block.backgroundGradient &&
                block.backgroundColor &&
                block.backgroundColor !== 'transparent' &&
                (isFreeMode || block.backgroundColor !== '#FFFFFF')
                  ? block.backgroundColor
                  : undefined,
            }}
          >
            {block.showBannerLogo && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                data-testid={`custom-banner-crest-logo-${block.id}`}
                src={block.imageUrl?.trim() || effectiveLogoSrc}
                alt="School Crest"
                style={{
                  height: `${block.bannerLogoSizePx || 44}px`,
                  width: 'auto',
                }}
                className="object-contain shrink-0"
              />
            )}
            <div className={block.showBannerLogo ? 'flex-1 min-w-0' : ''}>
              {(block.title.trim() || block.richTitleHtml) && (
                <div className="font-bold mb-0.5">
                  <StudioRichTextEditor
                    richHtml={block.richTitleHtml}
                    plainText={block.title}
                    tokenMap={tokenMap}
                    previewMode={previewMode}
                    editable={inlineEditable}
                    compact
                    style={canvaTextEffectStyle}
                    onFocusEditor={onFocusRichEditor}
                    onActivate={() => onSelectSection?.(targetId)}
                    onChange={(nextHtml, nextPlain) => {
                      onInlineUpdateTemplate?.((prev) => ({
                        ...prev,
                        customBlocks: (prev.customBlocks || []).map((b) =>
                          b.id === block.id
                            ? { ...b, richTitleHtml: nextHtml, title: nextPlain }
                            : b
                        ),
                      }));
                    }}
                  />
                </div>
              )}
              {block.mailMergeRule ? (
                <div data-testid={`custom-merge-rule-${block.id}`} className="leading-snug space-y-0.5">
                  <div className="whitespace-pre-wrap">
                    {renderRichDisplayText(evaluateMailMergeRule(block.mailMergeRule, result))}
                  </div>
                  {(previewMode === 'tags' || pageSetup.highlightMergeFields) && (
                    <div
                      data-editor-chrome="true"
                      className="print:hidden text-[9.5px] font-mono text-[#185ABD] opacity-80"
                    >
                      Rule · If {block.mailMergeRule.field} {block.mailMergeRule.operator}{' '}
                      {block.mailMergeRule.compareValue}
                    </div>
                  )}
                </div>
              ) : block.hyperlinkUrl ? (
                <div data-testid={`custom-hyperlink-${block.id}`} className="leading-snug">
                  <a
                    href={block.hyperlinkUrl}
                    target={block.hyperlinkUrl.startsWith('#') ? undefined : '_blank'}
                    rel={block.hyperlinkUrl.startsWith('#') ? undefined : 'noopener noreferrer'}
                    onClick={(e) => {
                      if (inlineEditable && !e.ctrlKey && !e.metaKey) {
                        e.preventDefault();
                      }
                    }}
                    title={`${block.hyperlinkUrl} (Ctrl+Click to open)`}
                    className="text-[#0563C1] underline decoration-[#0563C1] hover:text-[#185ABD] cursor-pointer"
                  >
                    {renderRichDisplayText(block.contentTemplate || block.hyperlinkUrl)}
                  </a>
                </div>
              ) : (block.contentTemplate.trim() || block.richHtml || (!block.title.trim() && inlineEditable)) && (
                <div
                  className={`leading-snug relative ${
                    block.dropCap === 'dropped'
                      ? '[&_.ProseMirror_p:first-of-type::first-letter]:float-left [&_.ProseMirror_p:first-of-type::first-letter]:text-[2.6em] [&_.ProseMirror_p:first-of-type::first-letter]:font-bold [&_.ProseMirror_p:first-of-type::first-letter]:leading-[0.85] [&_.ProseMirror_p:first-of-type::first-letter]:mr-1.5 [&_.ProseMirror_p:first-of-type::first-letter]:text-[#185ABD]'
                      : block.dropCap === 'margin'
                      ? 'pl-7 [&_.ProseMirror_p:first-of-type::first-letter]:float-left [&_.ProseMirror_p:first-of-type::first-letter]:-ml-6 [&_.ProseMirror_p:first-of-type::first-letter]:text-[2.3em] [&_.ProseMirror_p:first-of-type::first-letter]:font-bold [&_.ProseMirror_p:first-of-type::first-letter]:leading-[0.9] [&_.ProseMirror_p:first-of-type::first-letter]:text-[#185ABD]'
                      : ''
                  }`}
                  style={{
                    columnCount:
                      block.columnsCount && block.columnsCount > 1
                        ? block.columnsCount
                        : undefined,
                    columnGap: block.columnsCount && block.columnsCount > 1 ? '6mm' : undefined,
                  }}
                >
                  <StudioRichTextEditor
                    richHtml={block.richHtml}
                    plainText={block.contentTemplate}
                    tokenMap={tokenMap}
                    previewMode={previewMode}
                    editable={inlineEditable}
                    placeholder="Click to type rich text, select words for formatting..."
                    style={canvaTextEffectStyle}
                    onFocusEditor={onFocusRichEditor}
                    onActivate={() => onSelectSection?.(targetId)}
                    onChange={(nextHtml, nextPlain) => {
                      onInlineUpdateTemplate?.((prev) => ({
                        ...prev,
                        customBlocks: (prev.customBlocks || []).map((b) =>
                          b.id === block.id
                            ? { ...b, richHtml: nextHtml, contentTemplate: nextPlain }
                            : b
                        ),
                      }));
                    }}
                  />
                  {pageSetup.showFormattingMarks && (
                    <span
                      data-editor-chrome="true"
                      aria-hidden="true"
                      className="print:hidden no-print absolute right-0.5 bottom-0 text-[10px] font-mono text-[#185ABD]/70 pointer-events-none select-none"
                      style={{ WebkitTextStroke: '0px' }}
                    >
                      ¶
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCustomBlocksForPlacement = (
    page: 1 | 2,
    placement: WordCustomElementBlock['placement']
  ) => {
    const hideLegacySignatureTable = isModernCanvaLayout && page2.showSignatures;
    const blocks = customBlocks.filter(
      (b) =>
        (b.pageNumber ?? b.page) === page &&
        b.placement === placement &&
        b.layoutMode !== 'free' &&
        !(hideLegacySignatureTable && b.id.endsWith('-signatures'))
    );
    if (blocks.length === 0) return null;

    const useFloatFlow = shouldUseBlockFloatFlow(blocks);
    return (
      <div
        data-wrap-flow={useFloatFlow ? 'float' : 'flex'}
        className={
          useFloatFlow
            ? 'flow-root my-3'
            : 'flex flex-wrap items-start justify-between gap-y-3 gap-x-2 my-3'
        }
      >
        {blocks.map((block) => renderSingleCustomBlockCard(block, useFloatFlow))}
      </div>
    );
  };

  const renderFreeCustomBlocksForPage = (page: number) => {
    const freeBlocks = customBlocks
      .filter((b) => (b.pageNumber ?? b.page) === page && b.layoutMode === 'free')
      .sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));
    if (freeBlocks.length === 0) return null;
    return <>{freeBlocks.map((block) => renderSingleCustomBlockCard(block))}</>;
  };

  const renderFlowBlocksForExtraPage = (pageNumber: number) => {
    const flowBlocks = customBlocks.filter(
      (b) => (b.pageNumber ?? b.page) === pageNumber && b.layoutMode !== 'free'
    );
    if (flowBlocks.length === 0) return null;
    const useFloatFlow = shouldUseBlockFloatFlow(flowBlocks);
    return (
      <div
        data-wrap-flow={useFloatFlow ? 'float' : 'flex'}
        className={
          useFloatFlow
            ? 'flow-root my-2'
            : 'flex flex-wrap items-start justify-between gap-y-3 gap-x-2 my-2'
        }
      >
        {flowBlocks.map((block) => renderSingleCustomBlockCard(block, useFloatFlow))}
      </div>
    );
  };

  const readInkPointXY = (pt: [number, number] | { xPct?: number; yPct?: number }): [number, number] => {
    if (Array.isArray(pt)) return [Number(pt[0]) || 0, Number(pt[1]) || 0];
    return [Number(pt?.xPct) || 0, Number(pt?.yPct) || 0];
  };

  const renderPageInkLayer = (pageNumber: number) => {
    const pageStrokes = (pageSetup.inkStrokes || []).filter((st) => (st.pageNumber || 1) === pageNumber);
    const hasDraft = activeInkStrokeDraft && activeInkStrokeDraft.pageNumber === pageNumber;
    const showStencilOnPage = showRulerStencil && isInteractive && pageNumber === 1;
    if (pageStrokes.length === 0 && !(isInteractive && activeDrawTool !== 'select') && !showStencilOnPage) {
      return null;
    }
    return (
      <>
        {showStencilOnPage && (
          <div
            data-testid="word-draw-ruler-stencil"
            style={{
              top: `${rulerTopPct}%`,
              transform: `rotate(${rulerAngleDeg}deg)`,
            }}
            className="print:hidden no-print absolute left-6 right-6 h-11 z-40 bg-slate-900/75 backdrop-blur-[1px] border-y-2 border-cyan-400/90 text-white shadow-lg flex flex-col justify-between px-3 py-1 select-none"
          >
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                Straight-Edge Ruler Stencil · {rulerAngleDeg}°
              </span>
              <div className="flex items-center gap-1">
                {([-45, 0, 45, 90] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setRulerAngleDeg(deg);
                    }}
                    className={`px-1.5 py-0.5 rounded-xs text-[9.5px] font-mono cursor-pointer ${
                      rulerAngleDeg === deg
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
                <button
                  type="button"
                  title="Move Ruler Up"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setRulerTopPct((p) => Math.max(8, p - 8));
                  }}
                  className="px-1.5 py-0.5 rounded-xs text-[9.5px] bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  ↑
                </button>
                <button
                  type="button"
                  title="Move Ruler Down"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setRulerTopPct((p) => Math.min(82, p + 8));
                  }}
                  className="px-1.5 py-0.5 rounded-xs text-[9.5px] bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  ↓
                </button>
              </div>
            </div>
            <div className="flex items-end justify-between h-2.5 border-t border-white/20">
              {Array.from({ length: 21 }, (_, idx) => (
                <div
                  key={idx}
                  className={`w-px bg-cyan-300/80 ${idx % 5 === 0 ? 'h-2.5' : 'h-1.5'}`}
                />
              ))}
            </div>
          </div>
        )}
        <svg
          data-testid={`word-page-ink-layer-${pageNumber}`}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={`absolute inset-0 w-full h-full z-30 ${
            isInteractive && activeDrawTool !== 'select'
              ? 'pointer-events-auto cursor-crosshair'
              : 'pointer-events-none'
          }`}
          onPointerDown={(e) => {
            if (!isInteractive || !onInlineUpdateTemplate || activeDrawTool === 'select') return;
            e.stopPropagation();
            e.preventDefault();
            const svgRect = e.currentTarget.getBoundingClientRect();
            if (svgRect.width <= 0 || svgRect.height <= 0) return;
            const toPct = (clientX: number, clientY: number): [number, number] => [
              Math.max(0, Math.min(100, Number((((clientX - svgRect.left) / svgRect.width) * 100).toFixed(2)))),
              Math.max(0, Math.min(100, Number((((clientY - svgRect.top) / svgRect.height) * 100).toFixed(2)))),
            ];
            const startPt = toPct(e.clientX, e.clientY);
            if (activeDrawTool === 'eraser') {
              onInlineUpdateTemplate((prev) => ({
                ...prev,
                pageSetup: {
                  ...prev.pageSetup,
                  inkStrokes: (prev.pageSetup.inkStrokes || []).filter((st) => {
                    if ((st.pageNumber || 1) !== pageNumber) return true;
                    return !st.points.some((pt) => {
                      const [px, py] = readInkPointXY(pt as [number, number]);
                      return Math.hypot(px - startPt[0], py - startPt[1]) < 4.5;
                    });
                  }),
                },
              }));
              return;
            }
            let pts: Array<[number, number]> = [startPt];
            setActiveInkStrokeDraft({ pageNumber, points: pts });
            const onMove = (mv: PointerEvent) => {
              const nextPt = toPct(mv.clientX, mv.clientY);
              pts = [...pts, nextPt];
              setActiveInkStrokeDraft({ pageNumber, points: pts });
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              setActiveInkStrokeDraft(null);
              if (pts.length >= 2) {
                if (inkToShapeEnabled && activeDrawTool !== 'highlighter' && pts.length >= 4) {
                  const dims = getPaperDimensionsMm(pageSetup);
                  const pxPoints = pts.map(([xp, yp]) => ({
                    x: (xp / 100) * dims.widthPx,
                    y: (yp / 100) * dims.heightPx,
                  }));
                  const recognized = recognizeInkStrokeToShape(
                    pxPoints,
                    pageNumber,
                    drawColor,
                    dims.widthPx,
                    dims.heightPx,
                    dims.widthMm,
                    dims.heightMm
                  );
                  if (recognized) {
                    onInlineUpdateTemplate((prev) => ({
                      ...prev,
                      customBlocks: [...(prev.customBlocks || []), recognized.block],
                    }));
                    onSelectSection?.(`block:${recognized.block.id}`);
                    return;
                  }
                }
                const newStroke: WordInkStroke = {
                  id: `ink-${Date.now().toString(36)}`,
                  pageNumber,
                  tool: activeDrawTool === 'highlighter' ? 'highlighter' : 'pen',
                  color: drawColor,
                  widthPx: drawStrokeWidth,
                  opacity: activeDrawTool === 'highlighter' ? 0.38 : 0.92,
                  points: pts,
                };
                onInlineUpdateTemplate((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    inkStrokes: [...(prev.pageSetup.inkStrokes || []), newStroke],
                  },
                }));
              }
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
        >
          {pageStrokes.map((st) => (
            <polyline
              key={st.id}
              fill="none"
              stroke={st.color}
              strokeWidth={st.widthPx * 0.35}
              strokeOpacity={st.opacity ?? (st.tool === 'highlighter' ? 0.38 : 0.92)}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={st.points
                .map((p) => {
                  const [px, py] = readInkPointXY(p as [number, number]);
                  return `${px},${py}`;
                })
                .join(' ')}
            />
          ))}
          {hasDraft && activeInkStrokeDraft.points.length >= 2 && (
            <polyline
              fill="none"
              stroke={drawColor}
              strokeWidth={drawStrokeWidth * 0.35}
              strokeOpacity={activeDrawTool === 'highlighter' ? 0.38 : 0.92}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={activeInkStrokeDraft.points.map(([px, py]) => `${px},${py}`).join(' ')}
            />
          )}
        </svg>
      </>
    );
  };

  const renderPageFootnotes = (pageNumber: number) => {
    const allNotes = pageSetup.footnotes || [];
    const fns = allNotes.filter(
      (fn) => fn.kind !== 'endnote' && (fn.pageNumber || 1) === pageNumber
    );
    const lastPageNumber = pageSetup.showPage2GradingAndSignatures ? 2 : 1;
    const endnotes =
      pageNumber === lastPageNumber
        ? allNotes.filter((fn) => fn.kind === 'endnote')
        : [];
    if (fns.length === 0 && endnotes.length === 0) return null;
    return (
      <div
        data-testid={`word-page-footnotes-${pageNumber}`}
        className="mt-4 pt-1.5 border-t border-slate-400/80 text-[10px] text-slate-700 space-y-1 relative z-10"
        style={{ WebkitTextStroke: '0px' }}
      >
        {fns.map((fn, idx) => (
          <div
            key={fn.id}
            data-note-id={fn.id}
            className={`flex items-start gap-1.5 leading-snug rounded-xs px-1 ${
              highlightedFootnoteId === fn.id ? 'bg-[#FEF3C7] ring-1 ring-[#D97706]' : ''
            }`}
          >
            <sup className="font-bold text-[#185ABD] tabular-nums">
              {fn.number ?? fn.markerNumber ?? idx + 1}
            </sup>
            <span>{resolveText(fn.text)}</span>
          </div>
        ))}
        {endnotes.length > 0 && (
          <div
            data-testid="word-document-endnotes-section"
            className="pt-1.5 mt-1.5 border-t border-dashed border-slate-300 space-y-0.5"
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
              Endnotes
            </div>
            {endnotes.map((en, idx) => (
              <div
                key={en.id}
                data-note-id={en.id}
                className={`flex items-start gap-1.5 leading-snug rounded-xs px-1 ${
                  highlightedFootnoteId === en.id ? 'bg-[#FEF3C7] ring-1 ring-[#D97706]' : ''
                }`}
              >
                <sup className="font-bold text-[#7C3AED] font-serif">
                  {formatRomanLower(idx + 1)}
                </sup>
                <span>{resolveText(en.text)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const rootPrintClass = disablePrintRoot
    ? ''
    : isBatchStreamItem
    ? 'printable-report-card-item'
    : 'printable-report-card';

  const totalDocPages =
    (pageSetup.showPage2GradingAndSignatures ? 2 : 1) + (pageSetup.extraPages?.length || 0);

  if (activeViewMode === 'outline' && isInteractive) {
    return (
      <div
        data-testid="word-outline-view-panel"
        className="w-full max-w-[780px] mx-auto bg-white border border-[#C8C6C4] shadow-md rounded-xs p-6 font-sans text-slate-900 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#E1DFDD]">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#185ABD]">
              Microsoft Word Outline View
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-0.5">{template.name}</h2>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {totalDocPages} {totalDocPages === 1 ? 'Page' : 'Pages'} · {customBlocks.length} Custom Objects
          </span>
        </div>

        <div className="space-y-2 text-xs">
          <div className="font-bold text-slate-700">Page 1 — Primary Report Card Structure</div>
          <ul className="pl-4 space-y-1.5 border-l border-[#D2D0CE]">
            {schoolHeader.visible !== false && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection?.('header')}
                  className="text-left hover:text-[#185ABD] font-semibold cursor-pointer"
                >
                  H1 · {resolveText(schoolHeader.schoolName)}
                </button>
              </li>
            )}
            {titleBlock.visible !== false && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection?.('title')}
                  className="text-left hover:text-[#185ABD] font-medium cursor-pointer"
                >
                  H2 · {resolveText(titleBlock.reportTitle)} — {resolveText(titleBlock.examHeadingTemplate)}
                </button>
              </li>
            )}
            {studentTable.visible && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection?.('studentTable')}
                  className="text-left hover:text-[#185ABD] text-slate-700 cursor-pointer"
                >
                  Table · Student Profile Particulars ({result.student.name})
                </button>
              </li>
            )}
            {subjectsTable.visible && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection?.('subjectsTable')}
                  className="text-left hover:text-[#185ABD] text-slate-700 cursor-pointer"
                >
                  Table · Scholastic Marks Matrix ({result.subjectDetails.length} Subjects)
                </button>
              </li>
            )}
            {summaryAndRemarks.showRemarksTable && (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection?.('remarks')}
                  className="text-left hover:text-[#185ABD] text-slate-700 cursor-pointer"
                >
                  Section · Overall Summary &amp; Class Teacher Remarks
                </button>
              </li>
            )}
            {customBlocks.map((b, idx) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => onSelectSection?.(`block:${b.id}`)}
                  className="text-left hover:text-[#185ABD] text-slate-700 cursor-pointer"
                >
                  Object #{idx + 1} [{b.kind.toUpperCase()} · Page {b.pageNumber ?? b.page}] —{' '}
                  {resolveText(b.title || b.contentTemplate || 'Untitled Element').slice(0, 65)}
                </button>
              </li>
            ))}
          </ul>

          {pageSetup.showPage2GradingAndSignatures && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onSelectSection?.('page2')}
                className="font-bold text-slate-700 hover:text-[#185ABD] cursor-pointer"
              >
                Page 2 — {page2.gradingTableTitle} &amp; Signatories
              </button>
            </div>
          )}

          {(pageSetup.extraPages || []).map((ep) => (
            <div key={ep.id} className="pt-1 font-bold text-slate-700">
              Page {ep.pageNumber} — {ep.label}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (template.officialExactLayout === 'sva-sa-book') {
    const cleanAddr = template.schoolHeader.addressLine
      ? template.schoolHeader.addressLine.replace(/^Address:\s*/i, '').trim()
      : '';
    const baseExamInfo = schoolExamInfo || SVA_EXAM_INFO;
    const mergedExamInfo: ExamInfo = {
      ...baseExamInfo,
      schoolName: template.schoolHeader.schoolName?.trim() || baseExamInfo.schoolName,
      schoolAddress: cleanAddr || baseExamInfo.schoolAddress,
      schoolEmail: template.schoolHeader.emailLine?.trim() || baseExamInfo.schoolEmail,
      examName: examConfig?.name || examId,
      examCode: examConfig?.code || examId,
    };
    const resolvedSaLogo =
      template.schoolHeader.logoUrl && isSafeDisplayImageUrl(template.schoolHeader.logoUrl)
        ? template.schoolHeader.logoUrl
        : logoFallbackSrc;
    return (
      <SaReportBookSheet
        result={result}
        examCodeOrName={examConfig?.code || examConfig?.name || examId}
        schoolExamInfo={mergedExamInfo}
        schoolLogoSrc={resolvedSaLogo}
        showSubjectRemarks={template.subjectsTable.showRemarks}
        showClassTeacherRemarks={template.summaryAndRemarks.showRemarksTable}
        canEditRemarksLink={canEditRemarksLink}
        onEditRemarksClick={onEditRemarksClick}
        onEditCoScholasticClick={onEditCoScholasticClick}
        disablePrintRoot={disablePrintRoot || isBatchStreamItem}
      />
    );
  }

  return (
    <div
      id={disablePrintRoot || isBatchStreamItem ? undefined : 'report-card-print-area'}
      style={{
        fontFamily: typography.bodyFont,
        width:
          (activeViewMode === 'read-mode' || pageSetup.pageMovementMode === 'side-by-side') &&
          totalDocPages > 1
            ? `${paperDims.widthPx * 2 + 24}px`
            : `${paperDims.widthPx}px`,
      }}
      className={`${rootPrintClass} ${
        isLandscape ? 'printable-report-card-landscape' : ''
      } mx-auto ${
        (activeViewMode === 'read-mode' || pageSetup.pageMovementMode === 'side-by-side') &&
        totalDocPages > 1
          ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start'
          : 'flex flex-col gap-5'
      } font-aptos text-black`}
    >
      {googleFontUrls.map((url) => (
        <link key={url} rel="stylesheet" href={url} />
      ))}
      {customFontCss && <style dangerouslySetInnerHTML={{ __html: customFontCss }} />}

      {/* Interactive MS Word Horizontal Ruler with Draggable Margins, Hourglass Indents & Tab Stops */}
      {showMarginGuides && isInteractive && onInlineUpdateTemplate && (
        <InteractiveTopRuler
          widthMm={paperDims.widthMm}
          margins={pageSetup.margins}
          tabStopsMm={pageSetup.tabStopsMm || []}
          firstLineIndentMm={pageSetup.firstLineIndentMm ?? 0}
          hangingIndentMm={pageSetup.hangingIndentMm ?? 0}
          rightIndentMm={pageSetup.rightIndentMm ?? 0}
          unit={rulerUnit}
          onChangeUnit={setRulerUnit}
          onChangeMargins={(nextMargins) =>
            onInlineUpdateTemplate(
              (prev) => ({
                ...prev,
                pageSetup: { ...prev.pageSetup, margins: nextMargins },
              }),
              { skipHistory: true }
            )
          }
          onChangeTabStops={(nextTabs) =>
            onInlineUpdateTemplate((prev) => ({
              ...prev,
              pageSetup: { ...prev.pageSetup, tabStopsMm: nextTabs },
            }))
          }
          onChangeIndents={(nextIndents) =>
            onInlineUpdateTemplate(
              (prev) => ({
                ...prev,
                pageSetup: {
                  ...prev.pageSetup,
                  firstLineIndentMm: nextIndents.firstLineIndentMm,
                  hangingIndentMm: nextIndents.hangingIndentMm,
                  rightIndentMm: nextIndents.rightIndentMm,
                },
              }),
              { skipHistory: true }
            )
          }
        />
      )}

      {/* =========================================================
          PAGE 1: CUSTOMIZABLE OFFICIAL SVA OR SCRATCH REPORT CARD
         ========================================================= */}
      <div className="relative w-full">
        {showMarginGuides && isInteractive && onInlineUpdateTemplate && (
          <div className="print:hidden no-print absolute top-0 bottom-0 -left-7 flex">
            <InteractiveLeftRuler
              heightMm={paperDims.heightMm}
              margins={pageSetup.margins}
              unit={rulerUnit}
              onChangeMargins={(nextMargins) =>
                onInlineUpdateTemplate(
                  (prev) => ({
                    ...prev,
                    pageSetup: { ...prev.pageSetup, margins: nextMargins },
                  }),
                  { skipHistory: true }
                )
              }
            />
          </div>
        )}
      <div
        ref={page1SheetRef}
        data-pixel-export-page="true"
        data-continuous-word-sheet={isContinuousWordSheet ? 'true' : undefined}
        data-testid="word-template-report-card-page-1"
        onContextMenu={(e) => {
          if (!inlineEditable || !onOpenContextMenu) return;
          e.preventDefault();
          onOpenContextMenu({
            x: e.clientX,
            y: e.clientY,
            targetType: 'page',
          });
        }}
        onMouseDown={(e) => {
          if (!inlineEditable || !onMarqueeSelectBlocks) return;
          if (e.target !== e.currentTarget || e.button !== 0) return;
          const sheetEl = page1SheetRef.current;
          if (!sheetEl) return;
          const rect = sheetEl.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const startLocalX = e.clientX - rect.left;
          const startLocalY = e.clientY - rect.top;
          let moved = false;

          const onMove = (ev: MouseEvent) => {
            const curX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
            const curY = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
            if (Math.abs(curX - startLocalX) > 6 || Math.abs(curY - startLocalY) > 6) {
              moved = true;
              setMarqueeBox({
                leftPx: Math.min(startLocalX, curX),
                topPx: Math.min(startLocalY, curY),
                widthPx: Math.abs(curX - startLocalX),
                heightPx: Math.abs(curY - startLocalY),
              });
            }
          };

          const onUp = (ev: MouseEvent) => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            setMarqueeBox(null);
            if (!moved) return;
            const endX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
            const endY = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
            const matched = findBlocksIntersectingMarquee(
              customBlocks,
              {
                x1: (startLocalX / rect.width) * paperDims.widthMm,
                y1: (startLocalY / rect.height) * paperDims.heightMm,
                x2: (endX / rect.width) * paperDims.widthMm,
                y2: (endY / rect.height) * paperDims.heightMm,
              },
              pageSetup,
              1
            );
            if (matched.length > 0) {
              onMarqueeSelectBlocks(matched);
            }
          };

          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }}
        onClick={(e) => {
          if (isContinuousWordSheet && inlineEditable) {
            if (e.target === e.currentTarget) {
              const pm = e.currentTarget.querySelector('.ProseMirror') as HTMLElement | null;
              pm?.focus();
            }
            return;
          }
          if (!isPage1CompletelyBlank || !inlineEditable || !onCreateTextBlockAtPoint) return;
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const xMm = Math.max(
            pageSetup.margins.leftMm || 12,
            Math.min(paperDims.widthMm - 60, Math.round(((e.clientX - rect.left) / rect.width) * paperDims.widthMm))
          );
          const yMm = Math.max(
            pageSetup.margins.topMm || 12,
            Math.min(paperDims.heightMm - 24, Math.round(((e.clientY - rect.top) / rect.height) * paperDims.heightMm))
          );
          onCreateTextBlockAtPoint(xMm, yMm);
        }}
        onDragOver={(e) => {
          if (!inlineEditable || !onDropImageFileOnPage) return;
          const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
          if (!hasFiles) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!isPage1ImageDragOver) setIsPage1ImageDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setIsPage1ImageDragOver(false);
        }}
        onDrop={(e) => {
          setIsPage1ImageDragOver(false);
          if (!inlineEditable || !onDropImageFileOnPage) return;
          const files = Array.from(e.dataTransfer?.files || []);
          const imageFile = files.find((f) => f.type.startsWith('image/'));
          if (!imageFile) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const xMm =
            rect.width > 0
              ? Math.max(
                  0,
                  Math.min(
                    paperDims.widthMm - 40,
                    Math.round((((e.clientX - rect.left) / rect.width) * paperDims.widthMm - 20) * 2) / 2
                  )
                )
              : 24;
          const yMm =
            rect.height > 0
              ? Math.max(
                  0,
                  Math.min(
                    paperDims.heightMm - 30,
                    Math.round((((e.clientY - rect.top) / rect.height) * paperDims.heightMm - 15) * 2) / 2
                  )
                )
              : 40;
          onDropImageFileOnPage(imageFile, xMm, yMm);
        }}
        className={`a4-report-card-sheet ${
          isLandscape ? 'a4-report-card-sheet-landscape' : ''
        } ${
          isContinuousWordSheet && inlineEditable ? 'cursor-text' : ''
        } ${
          isModernCanvaLayout && !isContinuousWordSheet ? 'flex flex-col' : ''
        } w-full bg-white ${
          activeViewMode === 'web-layout' || activeViewMode === 'draft'
            ? 'border-0 shadow-none'
            : 'border border-[#C7CDD6] shadow-[0_1px_4px_rgba(15,23,42,0.06)]'
        } text-black font-aptos relative ${isModernCanvaLayout ? '' : pageOuterBorderClass}`}
        style={{
          minHeight:
            activeViewMode === 'draft'
              ? '420px'
              : `${Math.max(520, paperDims.heightPx - 60)}px`,
          paddingTop: `${effectivePadTopPx}px`,
          paddingRight: `${effectivePadRightPx}px`,
          paddingBottom: `${padBottomPx}px`,
          paddingLeft: `${effectivePadLeftPx}px`,
          outlineColor:
            !isModernCanvaLayout && pageSetup.pageBorderStyle && pageSetup.pageBorderStyle !== 'none'
              ? pageSetup.pageBorderColor || '#000000'
              : undefined,
          backgroundImage: pageSetup.pageBackgroundGradient || undefined,
          backgroundColor:
            !pageSetup.pageBackgroundGradient &&
            pageSetup.pageBackgroundTint &&
            pageSetup.pageBackgroundTint !== '#FFFFFF'
              ? pageSetup.pageBackgroundTint
              : '#FFFFFF',
          hyphens: pageSetup.hyphenationMode === 'auto' ? 'auto' : 'none',
        }}
      >
        {pageSetup.lineNumbersMode && pageSetup.lineNumbersMode !== 'none' && (
          <div
            aria-hidden="true"
            data-testid="word-page-line-numbers-1"
            className="pointer-events-none select-none absolute left-1.5 flex flex-col justify-between text-[9px] font-mono tabular-nums text-slate-400 text-right w-5 z-10"
            style={{ top: `${effectivePadTopPx}px`, bottom: `${padBottomPx}px` }}
          >
            {Array.from({ length: 38 }).map((_, idx) => (
              <span key={`ln1-${idx}`} className="leading-none">
                {idx + 1}
              </span>
            ))}
          </div>
        )}
        {renderWatermarkLayer()}
        <CanvaReportCardBackdrop
          layoutStyle={pageSetup.canvaLayoutStyle}
          accentColor={canvaAccentColor}
          secondaryColor={canvaSecondaryColor}
          headerHeightPx={hasDarkCanvaHeader ? canvaHeaderBannerH : Math.max(122, effectivePadTopPx + 100)}
        />
        {isModernCanvaLayout ? (
          pageSetup.pageBorderPreset &&
          pageSetup.pageBorderPreset !== 'none' &&
          pageSetup.canvaLayoutStyle !== 'heritage-gold' &&
          !isSleekMinimalCanva && (
            <div
              data-testid="page-border-overlay"
              style={{
                borderColor: `${canvaAccentColor}55`,
                boxShadow:
                  pageSetup.pageBorderPreset === 'classic-double'
                    ? `inset 0 0 0 3px #FFFFFF, inset 0 0 0 4.5px ${canvaAccentColor}44`
                    : undefined,
              }}
              className="pointer-events-none absolute inset-[12px] border-[1.5px] z-[1]"
            />
          )
        ) : (
          <DecorativePageBorderOverlay
            preset={pageSetup.pageBorderPreset}
            color={canvaAccentColor}
          />
        )}
        <MagneticSnapGuidesOverlay
          guides={activeSnapGuides}
          paperWidthMm={paperDims.widthMm}
          paperHeightMm={paperDims.heightMm}
        />
        {marqueeBox && (
          <div
            data-editor-chrome="true"
            data-testid="canva-marquee-selection-box"
            className="print:hidden no-print pointer-events-none absolute z-50 border border-blue-600 bg-blue-500/15 rounded-xs"
            style={{
              left: `${marqueeBox.leftPx}px`,
              top: `${marqueeBox.topPx}px`,
              width: `${marqueeBox.widthPx}px`,
              height: `${marqueeBox.heightPx}px`,
            }}
          />
        )}

        {/* Live Magenta & Cyan Alignment Snap Guides during Free-Drag */}
        {snapCenterGuide && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="canva-center-snap-guide"
            className="print:hidden no-print pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-[#D946EF] z-40"
          />
        )}
        {snapMarginGuide === 'left' && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="canva-left-margin-snap-guide"
            style={{ left: `${padLeftPx}px` }}
            className="print:hidden no-print pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#06B6D4] z-40"
          />
        )}
        {snapMarginGuide === 'right' && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="canva-right-margin-snap-guide"
            style={{ right: `${padRightPx}px` }}
            className="print:hidden no-print pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#06B6D4] z-40"
          />
        )}
        {snapMiddleYGuide && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="canva-middle-y-snap-guide"
            className="print:hidden no-print pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 bg-[#D946EF] z-40"
          />
        )}
        {snapSiblingYMm !== null && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="canva-sibling-y-snap-guide"
            style={{ top: `${snapSiblingYMm}mm` }}
            className="print:hidden no-print pointer-events-none absolute left-0 right-0 h-0.5 bg-amber-500 z-40"
          />
        )}
        {isPage1ImageDragOver && (
          <div
            data-editor-chrome="true"
            data-testid="page1-image-drop-overlay"
            className="print:hidden no-print pointer-events-none absolute inset-2 z-50 rounded-md border-2 border-dashed border-[#185ABD] bg-[#185ABD]/8 flex items-center justify-center"
          >
            <div className="px-4 py-2 rounded-lg bg-[#185ABD] text-white text-xs font-semibold shadow-lg">
              Drop image anywhere on this page to upload &amp; place freely
            </div>
          </div>
        )}

        {showMarginGuides && (
          <div
            aria-hidden="true"
            data-editor-chrome="true"
            data-testid="a4-margin-guides-overlay"
            className="print:hidden no-print pointer-events-none absolute inset-0 z-20"
          >
            {/* Subtle Microsoft Word 365 Corner Crop Marks (no cluttering cyan grid over text) */}
            <div
              className="relative"
              style={{
                marginTop: `${padTopPx}px`,
                marginRight: `${padRightPx}px`,
                marginBottom: `${padBottomPx}px`,
                marginLeft: `${padLeftPx}px`,
                width: `calc(100% - ${padLeftPx + padRightPx}px)`,
                height: `calc(100% - ${padTopPx + padBottomPx}px)`,
              }}
            >
              <span className="absolute -top-2 -left-2 w-2.5 h-2.5 border-r border-b border-slate-300/90" />
              <span className="absolute -top-2 -right-2 w-2.5 h-2.5 border-l border-b border-slate-300/90" />
              <span className="absolute -bottom-2 -left-2 w-2.5 h-2.5 border-r border-t border-slate-300/90" />
              <span className="absolute -bottom-2 -right-2 w-2.5 h-2.5 border-l border-t border-slate-300/90" />
            </div>
          </div>
        )}

        {/* Free-Positioned Canva Blocks on Page 1 */}
        {renderFreeCustomBlocksForPage(1)}

        {/* Free-Positioned School Crest Logo & Student Photo Box (rendered at Page 1 root for 1:1 edge coordinates) */}
        {schoolHeader.visible !== false && schoolHeader.showLogo && hasCustomLogoPos && renderSchoolLogoNode()}
        {schoolHeader.visible !== false && schoolHeader.showStudentPhotoBox && hasCustomPhotoPos && renderStudentPhotoNode()}

        {/* Track Changes Left-Margin Revision Indicator Bar */}
        {isInteractive &&
          pageSetup.markupMode !== 'none' &&
          (pageSetup.trackedRevisions?.length || 0) > 0 && (
            <div
              data-editor-chrome="true"
              data-testid="word-markup-revision-bar"
              title={`${pageSetup.trackedRevisions?.length} tracked change(s) — Open Review tab to Accept or Reject`}
              className="print:hidden no-print absolute left-1.5 top-12 bottom-12 w-[3px] bg-[#C4314B] rounded-full z-20 pointer-events-none"
            />
          )}

        {/* Freehand Ink Drawing & Highlighter SVG Layer on Page 1 */}
        {renderPageInkLayer(1)}

        <div
          className={`relative z-10 ${
            isModernCanvaLayout && !isContinuousWordSheet && (!pageSetup.columnsCount || pageSetup.columnsCount <= 1)
              ? 'flex-1 flex flex-col'
              : ''
          }`}
          style={{
            columnCount:
              pageSetup.columnsCount && pageSetup.columnsCount > 1
                ? pageSetup.columnsCount
                : undefined,
            columnGap: pageSetup.columnsCount && pageSetup.columnsCount > 1 ? '8mm' : undefined,
          }}
        >
        {(editingHeaderFooterZone === 'header' ||
          (!pageSetup.differentFirstPageHeaderFooter &&
            (pageSetup.headerText.trim() || pageSetup.headerRichHtml?.trim()))) ? (
          <div
            data-testid="running-header-page-1"
            onClick={() => onSelectSection?.('pageSetup')}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEnterHeaderFooterZone?.('header');
            }}
            className={`text-[11px] text-slate-600 mb-2 pb-1 border-b ${
              editingHeaderFooterZone === 'header'
                ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                : 'border-slate-200'
            } flex items-center justify-between gap-2 ${getSectionHighlightClass('pageSetup')}`}
          >
            {editingHeaderFooterZone === 'header' && (
              <span
                data-editor-chrome="true"
                className="print:hidden no-print shrink-0 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-[#185ABD] text-white rounded-xs"
                style={{ WebkitTextStroke: '0px' }}
              >
                Header
              </span>
            )}
            <div className="flex-1 min-w-0">
              <StudioRichTextEditor
                richHtml={pageSetup.headerRichHtml}
                plainText={pageSetup.headerText}
                tokenMap={tokenMap}
                previewMode={previewMode}
                editable={Boolean(inlineEditable && onInlineUpdateTemplate)}
                compact
                placeholder="Type document running header (Double-click to edit)..."
                onActivate={() => onSelectSection?.('pageSetup')}
                onFocusEditor={onFocusRichEditor}
                onChange={(nextHtml, nextPlain) => {
                  if (!onInlineUpdateTemplate) return;
                  onInlineUpdateTemplate((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerRichHtml: nextHtml,
                      headerText: nextPlain,
                    },
                  }));
                }}
              />
            </div>
            {pageSetup.showPageNumbers && (
              <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                Page 1 of {(pageSetup.showPage2GradingAndSignatures ? 2 : 1) + (pageSetup.extraPages?.length || 0)}
              </span>
            )}
          </div>
        ) : (
          isInteractive && (
            <div
              data-editor-chrome="true"
              data-testid="header-double-click-zone"
              title="Double-click to open Microsoft Word Header & Footer mode"
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEnterHeaderFooterZone?.('header');
              }}
              className="print:hidden no-print h-3 -mt-2 mb-1 border-b border-dashed border-transparent hover:border-blue-300 text-[9px] text-transparent hover:text-blue-600 flex items-center justify-end pr-1 cursor-pointer select-none transition-colors"
              style={{ WebkitTextStroke: '0px' }}
            >
              Double-click to edit Header
            </div>
          )
        )}

        {isContinuousWordSheet ? (
          <>
            <ContinuousWordEditor
              htmlContent={
                pageSetup.continuousDocumentHtml ||
                createDefaultContinuousWordHtml(schoolHeader.schoolName)
              }
              tokenMap={tokenMap}
              previewMode={previewMode}
              editable={Boolean(inlineEditable && onInlineUpdateTemplate)}
              bodyFont={typography.bodyFont}
              bodySizePx={typography.bodySizePx}
              firstLineIndentMm={pageSetup.firstLineIndentMm ?? 0}
              hangingIndentMm={pageSetup.hangingIndentMm ?? 0}
              rightIndentMm={pageSetup.rightIndentMm ?? 0}
              paperHeightMm={paperDims.heightMm}
              marginTopMm={pageSetup.margins.topMm}
              marginBottomMm={pageSetup.margins.bottomMm}
              headerText={pageSetup.headerText}
              footerText={pageSetup.footerText}
              showPageNumbers={Boolean(pageSetup.showPageNumbers)}
              onPaginationChange={onContinuousPaginationChange}
              onFocusEditor={onFocusRichEditor}
              onOpenInsertTableModal={onOpenInsertTableModal}
              onSwitchToReportCardLayout={onSwitchToReportCardLayout}
              onActiveContextChange={onContinuousContextChange}
              onExitPreviewMode={onExitPreviewMode}
              onChangeHtml={(nextHtml) => {
                if (!onInlineUpdateTemplate) return;
                onInlineUpdateTemplate(
                  (prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      documentFlowMode: 'continuous-word',
                      continuousDocumentHtml: nextHtml,
                    },
                  }),
                  { skipHistory: true }
                );
              }}
            />
            {renderFlowBlocksForExtraPage(1)}
          </>
        ) : (
        <>
        {/* 1. School Header Block */}
        {schoolHeader.visible !== false && (
          isModernCanvaLayout ? (
            <div
              onClick={() => onSelectSection?.('header')}
              className={`relative z-10 flex items-center justify-between gap-3.5 ${
                hasDarkCanvaHeader ? 'pb-3 mb-4' : 'pb-3 mb-2.5'
              } ${
                !hasDarkCanvaHeader && schoolHeader.showBottomRule ? 'border-b' : ''
              } ${getSectionHighlightClass('header')}`}
              style={{
                borderColor: hasDarkCanvaHeader ? 'transparent' : `${canvaAccentColor}28`,
                minHeight: hasDarkCanvaHeader ? `${canvaHeaderBannerH - (effectivePadTopPx + 8)}px` : undefined,
              }}
            >
              {schoolHeader.showLogo && !hasCustomLogoPos && renderSchoolLogoNode({ inlineFlex: true })}
              <div
                className={`flex-1 min-w-0 ${
                  schoolHeader.alignment === 'left'
                    ? 'text-left'
                    : schoolHeader.alignment === 'right'
                    ? 'text-right'
                    : 'text-center'
                }`}
              >
                <h2
                  {...bindTemplatableEditable(
                    'schoolHeader.schoolName',
                    schoolHeader.schoolName,
                    (val) =>
                      onInlineUpdateTemplate?.((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, schoolName: val },
                      })),
                    (token, start, end) =>
                      onInlineUpdateTemplate?.((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          schoolName: spliceTokenIntoText(prev.schoolHeader.schoolName, token, start, end).nextText,
                        },
                      }))
                  )}
                  className={`leading-tight tracking-[-0.015em] uppercase outline-none ${editableHoverClass}`}
                  style={{
                    fontFamily: typography.schoolNameFont,
                    fontSize: `${typography.schoolNameSizePx}px`,
                    color: hasDarkCanvaHeader ? '#FFFFFF' : typography.schoolNameColor,
                    fontWeight: 800,
                    fontSynthesis: 'none',
                  }}
                >
                  {focusedInlineKey === 'schoolHeader.schoolName'
                    ? schoolHeader.schoolName
                    : resolveText(schoolHeader.schoolName)}
                </h2>
                {schoolHeader.affiliationLine.trim() && (
                  <p
                    {...bindTemplatableEditable(
                      'schoolHeader.affiliationLine',
                      schoolHeader.affiliationLine,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          schoolHeader: { ...prev.schoolHeader, affiliationLine: val },
                        }))
                    )}
                    className={`font-medium mt-0.5 leading-snug outline-none ${
                      hasDarkCanvaHeader ? 'text-white/90' : 'text-slate-600'
                    } ${editableHoverClass}`}
                    style={{
                      fontFamily: typography.affiliationFont,
                      fontSize: `${typography.affiliationSizePx}px`,
                    }}
                  >
                    {focusedInlineKey === 'schoolHeader.affiliationLine'
                      ? schoolHeader.affiliationLine
                      : resolveText(schoolHeader.affiliationLine)}
                  </p>
                )}
                {schoolHeader.addressLine.trim() && (
                  <p
                    {...bindTemplatableEditable(
                      'schoolHeader.addressLine',
                      schoolHeader.addressLine,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          schoolHeader: { ...prev.schoolHeader, addressLine: val },
                        }))
                    )}
                    className={`font-normal leading-snug outline-none ${
                      hasDarkCanvaHeader ? 'text-white/75' : 'text-slate-500'
                    } ${editableHoverClass}`}
                    style={{
                      fontFamily: typography.addressFont,
                      fontSize: `${typography.addressSizePx}px`,
                    }}
                  >
                    {focusedInlineKey === 'schoolHeader.addressLine'
                      ? schoolHeader.addressLine
                      : resolveText(schoolHeader.addressLine)}
                  </p>
                )}
                {schoolHeader.emailLine.trim() && (
                  <p
                    className={`font-normal leading-snug ${
                      hasDarkCanvaHeader ? 'text-white/80' : 'text-slate-500'
                    }`}
                    style={{
                      fontFamily: typography.addressFont,
                      fontSize: `${typography.addressSizePx}px`,
                    }}
                  >
                    Email:{' '}
                    <span
                      {...bindTemplatableEditable(
                        'schoolHeader.emailLine',
                        schoolHeader.emailLine.replace(/^Email Id:\s*/i, '').trim(),
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            schoolHeader: { ...prev.schoolHeader, emailLine: val },
                          }))
                      )}
                      className={`underline outline-none ${
                        hasDarkCanvaHeader ? 'text-sky-200' : 'text-blue-600'
                      } ${editableHoverClass}`}
                    >
                      {resolveText(schoolHeader.emailLine.replace(/^Email Id:\s*/i, '').trim())}
                    </span>
                  </p>
                )}
              </div>
              {schoolHeader.showStudentPhotoBox && !hasCustomPhotoPos ? (
                renderStudentPhotoNode({ inlineFlex: true })
              ) : schoolHeader.showLogo &&
                !hasCustomLogoPos &&
                schoolHeader.alignment === 'center' ? (
                <div className="w-[46px] shrink-0" />
              ) : null}
            </div>
          ) : (
        <div
          onClick={() => onSelectSection?.('header')}
          className={`relative z-10 ${
            schoolHeader.letterheadPreset === 'soft-accent-band'
              ? 'px-4 py-3 mb-3 rounded-lg border'
              : schoolHeader.letterheadPreset === 'split-left-logo'
              ? 'flex items-center justify-between gap-3.5 pb-2.5 mb-2'
              : 'pb-2.5'
          } ${
            !hasDarkCanvaHeader &&
            schoolHeader.showBottomRule &&
            schoolHeader.letterheadPreset !== 'soft-accent-band'
              ? schoolHeader.letterheadPreset === 'editorial-minimal' ||
                schoolHeader.letterheadPreset === 'split-left-logo' ||
                schoolHeader.letterheadPreset === 'centered-crest'
                ? 'border-b border-slate-300'
                : 'border-b-[1.5px] border-black'
              : ''
          } ${
            hasDarkCanvaHeader ? 'mb-3 pt-1' : ''
          } ${
            schoolHeader.alignment === 'left'
              ? 'text-left'
              : schoolHeader.alignment === 'right'
              ? 'text-right'
              : 'text-center'
          } ${getSectionHighlightClass('header')}`}
          style={
            schoolHeader.letterheadPreset === 'soft-accent-band'
              ? {
                  backgroundColor: pageSetup.canvaSecondaryColor || '#EEF2FF',
                  borderColor: `${typography.schoolNameColor || '#3730A3'}28`,
                }
              : undefined
          }
        >
          {schoolHeader.showLogo &&
            !hasCustomLogoPos &&
            renderSchoolLogoNode(
              schoolHeader.letterheadPreset === 'split-left-logo' ? { inlineFlex: true } : undefined
            )}
          <div
            className={
              schoolHeader.letterheadPreset === 'split-left-logo'
                ? 'flex-1 min-w-0'
                : schoolHeader.showLogo &&
                  schoolHeader.logoXMm === undefined &&
                  (!schoolHeader.logoWrapMode ||
                    schoolHeader.logoWrapMode === 'in-front-of-text' ||
                    schoolHeader.logoWrapMode === 'behind-text')
                ? 'pl-10'
                : ''
            }
          >
            <h2
              {...bindTemplatableEditable(
                'schoolHeader.schoolName',
                schoolHeader.schoolName,
                (val) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    schoolHeader: { ...prev.schoolHeader, schoolName: val },
                  }))
              )}
              className={`font-rockwell-eb leading-[1.12] tracking-normal whitespace-nowrap outline-none ${editableHoverClass}`}
              style={{
                fontFamily: typography.schoolNameFont,
                fontSize: `${typography.schoolNameSizePx}px`,
                color: hasDarkCanvaHeader ? '#FFFFFF' : typography.schoolNameColor,
                fontWeight: 800,
                fontSynthesis: 'none',
              }}
            >
              {focusedInlineKey === 'schoolHeader.schoolName'
                ? schoolHeader.schoolName
                : resolveText(schoolHeader.schoolName)}
            </h2>
            {schoolHeader.affiliationLine.trim() && (
              <p
                {...bindTemplatableEditable(
                  'schoolHeader.affiliationLine',
                  schoolHeader.affiliationLine,
                  (val) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      schoolHeader: { ...prev.schoolHeader, affiliationLine: val },
                    }))
                )}
                className={`font-bold mt-0.5 leading-snug outline-none ${
                  hasDarkCanvaHeader ? 'text-white/90' : 'text-black'
                } ${editableHoverClass}`}
                style={{
                  fontFamily: typography.affiliationFont,
                  fontSize: `${typography.affiliationSizePx}px`,
                  fontWeight: 700,
                }}
              >
                {focusedInlineKey === 'schoolHeader.affiliationLine'
                  ? schoolHeader.affiliationLine
                  : resolveText(schoolHeader.affiliationLine)}
              </p>
            )}
            {schoolHeader.addressLine.trim() && (
              <p
                {...bindTemplatableEditable(
                  'schoolHeader.addressLine',
                  schoolHeader.addressLine,
                  (val) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      schoolHeader: { ...prev.schoolHeader, addressLine: val },
                    }))
                )}
                className={`font-normal leading-snug outline-none ${
                  hasDarkCanvaHeader ? 'text-white/80' : 'text-black'
                } ${editableHoverClass}`}
                style={{
                  fontFamily: typography.addressFont,
                  fontSize: `${typography.addressSizePx}px`,
                }}
              >
                {focusedInlineKey === 'schoolHeader.addressLine'
                  ? schoolHeader.addressLine
                  : resolveText(schoolHeader.addressLine)}
              </p>
            )}
            {schoolHeader.emailLine.trim() && (
              <p
                className={`font-normal leading-snug ${
                  hasDarkCanvaHeader ? 'text-white/80' : 'text-black'
                }`}
                style={{
                  fontFamily: typography.addressFont,
                  fontSize: `${typography.addressSizePx}px`,
                }}
              >
                Email Id:{' '}
                <span
                  {...bindTemplatableEditable(
                    'schoolHeader.emailLine',
                    schoolHeader.emailLine.replace(/^Email Id:\s*/i, '').trim(),
                    (val) =>
                      onInlineUpdateTemplate?.((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, emailLine: val },
                      }))
                  )}
                  className={`underline outline-none cursor-text ${
                    hasDarkCanvaHeader ? 'text-sky-200' : 'text-[#0000FF]'
                  } ${editableHoverClass}`}
                >
                  {resolveText(schoolHeader.emailLine.replace(/^Email Id:\s*/i, '').trim())}
                </span>
              </p>
            )}
          </div>
          {schoolHeader.showStudentPhotoBox && !hasCustomPhotoPos && renderStudentPhotoNode()}
        </div>
          )
        )}

        {/* Report Card Body Below Header */}
        <div
          className={`relative z-10 font-aptos text-black ${
            isModernCanvaLayout && !isContinuousWordSheet ? 'flex-1 flex flex-col justify-between' : ''
          } ${
            editingHeaderFooterZone ? 'opacity-50 transition-opacity' : ''
          }`}
          style={{
            fontFamily: typography.bodyFont,
            fontSize: `${typography.bodySizePx}px`,
            fontWeight: 400,
            WebkitTextStroke: isModernCanvaLayout ? '0px' : '0.35px currentColor',
            textIndent: pageSetup.firstLineIndentMm
              ? `${pageSetup.firstLineIndentMm}mm`
              : undefined,
            paddingLeft: pageSetup.hangingIndentMm
              ? `${pageSetup.hangingIndentMm}mm`
              : undefined,
            paddingRight: pageSetup.rightIndentMm
              ? `${pageSetup.rightIndentMm}mm`
              : undefined,
          }}
        >
          <div>
          {/* 2. Title & Exam Heading Block */}
          {titleBlock.visible !== false && (
            isModernCanvaLayout ? (
              <div
                onClick={() => onSelectSection?.('title')}
                className={`mt-1 mb-3 ${
                  titleBlock.alignment === 'left'
                    ? 'flex flex-wrap items-baseline justify-between gap-2 text-left'
                    : titleBlock.alignment === 'right'
                    ? 'flex flex-col items-end text-right'
                    : 'flex flex-col items-center text-center'
                } ${getSectionHighlightClass('title')}`}
              >
                {titleBlock.reportTitle.trim() && (
                  <div
                    {...bindTemplatableEditable(
                      'titleBlock.reportTitle',
                      titleBlock.reportTitle,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          titleBlock: { ...prev.titleBlock, reportTitle: val },
                        }))
                    )}
                    className={`${
                      canvaLayoutStyle === 'ribbon-shield' || titleBlock.badgeBanner
                        ? 'inline-block px-4 py-1 rounded-[3px] text-white font-bold tracking-[0.06em] uppercase'
                        : 'font-extrabold tracking-[0.04em] uppercase leading-snug'
                    } outline-none ${editableHoverClass}`}
                    style={
                      canvaLayoutStyle === 'ribbon-shield' || titleBlock.badgeBanner
                        ? {
                            fontFamily: typography.schoolNameFont,
                            fontSize: `${Math.max(12, typography.reportTitleSizePx - 1)}px`,
                            backgroundColor: canvaAccentColor,
                            borderBottom: `2px solid ${canvaSecondaryColor}`,
                          }
                        : {
                            fontFamily: typography.schoolNameFont,
                            fontSize: `${typography.reportTitleSizePx}px`,
                            color: canvaAccentColor,
                          }
                    }
                  >
                    {focusedInlineKey === 'titleBlock.reportTitle'
                      ? titleBlock.reportTitle
                      : resolveText(titleBlock.reportTitle)}
                  </div>
                )}
                {(titleBlock.examHeadingTemplate.trim() || titleBlock.subtitleText.trim()) && (
                  <div
                    className={`flex flex-wrap items-baseline gap-1.5 font-medium text-slate-600 ${
                      titleBlock.alignment === 'left' ? 'justify-end' : 'justify-center mt-0.5'
                    }`}
                    style={{ fontSize: `${Math.max(10.5, typography.examHeadingSizePx - 1)}px` }}
                  >
                    {titleBlock.examHeadingTemplate.trim() && (
                      <span
                        {...bindTemplatableEditable(
                          'titleBlock.examHeadingTemplate',
                          titleBlock.examHeadingTemplate,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              titleBlock: { ...prev.titleBlock, examHeadingTemplate: val },
                            })),
                          (token, start, end) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              titleBlock: {
                                ...prev.titleBlock,
                                examHeadingTemplate: spliceTokenIntoText(
                                  prev.titleBlock.examHeadingTemplate,
                                  token,
                                  start,
                                  end
                                ).nextText,
                              },
                            }))
                        )}
                        className={`outline-none ${editableHoverClass}`}
                      >
                        {focusedInlineKey === 'titleBlock.examHeadingTemplate'
                          ? titleBlock.examHeadingTemplate
                          : renderRichDisplayText(titleBlock.examHeadingTemplate)}
                      </span>
                    )}
                    {titleBlock.examHeadingTemplate.trim() && titleBlock.subtitleText.trim() && (
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                    )}
                    {titleBlock.subtitleText.trim() && (
                      <span
                        {...bindTemplatableEditable(
                          'titleBlock.subtitleText',
                          titleBlock.subtitleText,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              titleBlock: { ...prev.titleBlock, subtitleText: val },
                            }))
                        )}
                        className={`outline-none ${editableHoverClass}`}
                      >
                        {focusedInlineKey === 'titleBlock.subtitleText'
                          ? titleBlock.subtitleText
                          : resolveText(titleBlock.subtitleText)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
          <div
            onClick={() => onSelectSection?.('title')}
            className={`mt-2.5 mb-2.5 ${
              titleBlock.alignment === 'left'
                ? 'text-left'
                : titleBlock.alignment === 'right'
                ? 'text-right'
                : 'text-center'
            } ${getSectionHighlightClass('title')}`}
          >
            {titleBlock.reportTitle.trim() && (
              <div
                {...bindTemplatableEditable(
                  'titleBlock.reportTitle',
                  titleBlock.reportTitle,
                  (val) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      titleBlock: { ...prev.titleBlock, reportTitle: val },
                    }))
                )}
                className={`font-bold font-aptos uppercase tracking-normal text-black leading-snug outline-none ${editableHoverClass}`}
                style={{ fontSize: `${typography.reportTitleSizePx}px` }}
              >
                {focusedInlineKey === 'titleBlock.reportTitle'
                  ? titleBlock.reportTitle
                  : resolveText(titleBlock.reportTitle)}
              </div>
            )}
            {titleBlock.examHeadingTemplate.trim() && (
              <div
                {...bindTemplatableEditable(
                  'titleBlock.examHeadingTemplate',
                  titleBlock.examHeadingTemplate,
                  (val) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      titleBlock: { ...prev.titleBlock, examHeadingTemplate: val },
                    })),
                  (token, start, end) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      titleBlock: {
                        ...prev.titleBlock,
                        examHeadingTemplate: spliceTokenIntoText(
                          prev.titleBlock.examHeadingTemplate,
                          token,
                          start,
                          end
                        ).nextText,
                      },
                    }))
                )}
                className={`font-bold font-aptos uppercase tracking-normal text-black leading-snug mt-0.5 outline-none ${editableHoverClass}`}
                style={{ fontSize: `${typography.examHeadingSizePx}px` }}
              >
                {focusedInlineKey === 'titleBlock.examHeadingTemplate'
                  ? titleBlock.examHeadingTemplate
                  : renderRichDisplayText(titleBlock.examHeadingTemplate)}
              </div>
            )}
            {titleBlock.subtitleText.trim() && (
              <div
                {...bindTemplatableEditable(
                  'titleBlock.subtitleText',
                  titleBlock.subtitleText,
                  (val) =>
                    onInlineUpdateTemplate?.((prev) => ({
                      ...prev,
                      titleBlock: { ...prev.titleBlock, subtitleText: val },
                    }))
                )}
                className={`text-[13px] font-semibold text-black mt-0.5 outline-none ${editableHoverClass}`}
              >
                {focusedInlineKey === 'titleBlock.subtitleText'
                  ? titleBlock.subtitleText
                  : resolveText(titleBlock.subtitleText)}
              </div>
            )}
          </div>
            )
          )}

          {renderCustomBlocksForPlacement(1, 'beforeStudentTable')}

          {summaryAndRemarks.customParagraphBeforeTables.trim() && (
            <p
              {...bindTemplatableEditable(
                'summaryAndRemarks.customParagraphBeforeTables',
                summaryAndRemarks.customParagraphBeforeTables,
                (val) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    summaryAndRemarks: {
                      ...prev.summaryAndRemarks,
                      customParagraphBeforeTables: val,
                    },
                  })),
                (token, start, end) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    summaryAndRemarks: {
                      ...prev.summaryAndRemarks,
                      customParagraphBeforeTables: spliceTokenIntoText(
                        prev.summaryAndRemarks.customParagraphBeforeTables,
                        token,
                        start,
                        end
                      ).nextText,
                    },
                  }))
              )}
              onClick={() => onSelectSection?.('summary')}
              className={`mb-3 text-black leading-snug outline-none ${editableHoverClass} ${getSectionHighlightClass('summary')}`}
            >
              {focusedInlineKey === 'summaryAndRemarks.customParagraphBeforeTables'
                ? summaryAndRemarks.customParagraphBeforeTables
                : renderRichDisplayText(summaryAndRemarks.customParagraphBeforeTables)}
            </p>
          )}

          {/* Dynamic Reorderable Page 1 Core Sections */}
          {normalizePage1SectionOrder(pageSetup.sectionOrder).map((sectionId) => {
            if (sectionId === 'studentTable') {
              return (
                <React.Fragment key="studentTable">
                  {/* 3. Student Particulars Table */}
                  {studentTable.visible && (
                    <div
                      onClick={() => onSelectSection?.('studentTable')}
                      className={`mb-4 ${getSectionHighlightClass('studentTable')}`}
                    >
              {isModernCanvaLayout ? (
                <div
                  data-testid="word-student-particulars-table"
                  className={`grid grid-cols-3 gap-x-4 gap-y-1.5 px-3.5 py-2.5 ${
                    studentTable.borderStyle === 'double'
                      ? 'border-[2px]'
                      : 'border rounded-[6px]'
                  }`}
                  style={{
                    fontFamily: typography.bodyFont,
                    fontSize: `${typography.bodySizePx}px`,
                    borderColor: `${canvaAccentColor}${
                      studentTable.borderStyle === 'double' ? '4D' : '26'
                    }`,
                    backgroundColor:
                      studentTable.headerShading && studentTable.headerShading !== '#FFFFFF'
                        ? studentTable.headerShading
                        : '#F8FAFC',
                  }}
                >
                  {[
                    {
                      lKey: 'studentTable.fields.studentNameLabel',
                      label: studentTable.fields.studentNameLabel,
                      vKey: 'studentTable.fields.studentNameTemplate',
                      value: studentTable.fields.studentNameTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, studentNameLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, studentNameTemplate: val } },
                        })),
                      vField: 'studentNameTemplate' as const,
                      boldValue: true,
                    },
                    {
                      lKey: 'studentTable.fields.classSectionLabel',
                      label: studentTable.fields.classSectionLabel,
                      vKey: 'studentTable.fields.classSectionTemplate',
                      value: studentTable.fields.classSectionTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, classSectionLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, classSectionTemplate: val } },
                        })),
                      vField: 'classSectionTemplate' as const,
                      boldValue: true,
                    },
                    {
                      lKey: 'studentTable.fields.rollNoLabel',
                      label: studentTable.fields.rollNoLabel,
                      vKey: 'studentTable.fields.rollNoTemplate',
                      value: studentTable.fields.rollNoTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, rollNoLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, rollNoTemplate: val } },
                        })),
                      vField: 'rollNoTemplate' as const,
                      boldValue: true,
                    },
                    {
                      lKey: 'studentTable.fields.fatherNameLabel',
                      label: studentTable.fields.fatherNameLabel,
                      vKey: 'studentTable.fields.fatherNameTemplate',
                      value: studentTable.fields.fatherNameTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, fatherNameLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, fatherNameTemplate: val } },
                        })),
                      vField: 'fatherNameTemplate' as const,
                      boldValue: false,
                    },
                    {
                      lKey: 'studentTable.fields.attendanceLabel',
                      label: studentTable.fields.attendanceLabel,
                      vKey: 'studentTable.fields.attendanceTemplate',
                      value: studentTable.fields.attendanceTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, attendanceLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, attendanceTemplate: val } },
                        })),
                      vField: 'attendanceTemplate' as const,
                      boldValue: false,
                    },
                    {
                      lKey: 'studentTable.fields.houseLabel',
                      label: studentTable.fields.houseLabel,
                      vKey: 'studentTable.fields.houseTemplate',
                      value: studentTable.fields.houseTemplate,
                      lCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, houseLabel: val } },
                        })),
                      vCommit: (val: string) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, houseTemplate: val } },
                        })),
                      vField: 'houseTemplate' as const,
                      boldValue: false,
                    },
                  ].map((item) => (
                    <div key={item.lKey} className="min-w-0 truncate leading-snug">
                      <span
                        {...bindTemplatableEditable(item.lKey, item.label, item.lCommit)}
                        className={`text-slate-500 outline-none mr-1 ${editableHoverClass}`}
                      >
                        {focusedInlineKey === item.lKey ? item.label : item.label}
                      </span>
                      <span
                        {...bindTemplatableEditable(
                          item.vKey,
                          item.value,
                          item.vCommit,
                          (token, start, end) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                fields: {
                                  ...prev.studentTable.fields,
                                  [item.vField]: spliceTokenIntoText(
                                    prev.studentTable.fields[item.vField],
                                    token,
                                    start,
                                    end
                                  ).nextText,
                                },
                              },
                            }))
                        )}
                        className={`${
                          item.boldValue ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'
                        } outline-none ${editableHoverClass}`}
                      >
                        {focusedInlineKey === item.vKey
                          ? item.value
                          : renderRichDisplayText(item.value)}
                      </span>
                    </div>
                  ))}
                  {studentTable.customExtraRows.map((row) => (
                    <div key={row.id} className="col-span-3 flex items-baseline gap-1.5 min-w-0">
                      <span
                        {...bindTemplatableEditable(
                          `studentExtraLabel:${row.id}`,
                          row.label,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id ? { ...r, label: val } : r
                                ),
                              },
                            }))
                        )}
                        className={`text-slate-500 outline-none ${editableHoverClass}`}
                      >
                        {row.label}
                      </span>
                      <span
                        {...bindTemplatableEditable(
                          `studentExtraVal:${row.id}`,
                          row.valueTemplate,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id ? { ...r, valueTemplate: val } : r
                                ),
                              },
                            })),
                          (token, start, end) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        valueTemplate: spliceTokenIntoText(
                                          r.valueTemplate,
                                          token,
                                          start,
                                          end
                                        ).nextText,
                                      }
                                    : r
                                ),
                              },
                            }))
                        )}
                        className={`font-medium text-slate-800 outline-none ${editableHoverClass}`}
                      >
                        {focusedInlineKey === `studentExtraVal:${row.id}`
                          ? row.valueTemplate
                          : renderRichDisplayText(row.valueTemplate)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
              <table
                data-testid="word-student-particulars-table"
                className={`${studentTableBorders.tableClassName} ${tableFontWeightClass} font-aptos text-black`}
                style={{
                  fontFamily: typography.bodyFont,
                  fontSize: `${typography.bodySizePx}px`,
                  backgroundColor:
                    studentTable.headerShading && studentTable.headerShading !== '#FFFFFF'
                      ? studentTable.headerShading
                      : undefined,
                }}
              >
                <colgroup>
                  <col style={{ width: '11.5%' }} />
                  <col style={{ width: '14.0%' }} />
                  <col style={{ width: '15.0%' }} />
                  <col style={{ width: '3.0%' }} />
                  <col style={{ width: '11.0%' }} />
                  <col style={{ width: '8.0%' }} />
                  <col style={{ width: '7.0%' }} />
                  <col style={{ width: '6.0%' }} />
                  <col style={{ width: '8.0%' }} />
                  <col style={{ width: '16.5%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td
                      {...bindTemplatableEditable(
                        'studentTable.fields.rollNoLabel',
                        studentTable.fields.rollNoLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, rollNoLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.rollNoLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'studentTable.fields.rollNoTemplate',
                        studentTable.fields.rollNoTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, rollNoTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.rollNoTemplate'
                        ? studentTable.fields.rollNoTemplate
                        : renderRichDisplayText(studentTable.fields.rollNoTemplate)}
                    </td>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.classSectionLabel',
                        studentTable.fields.classSectionLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, classSectionLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.classSectionLabel}
                    </td>
                    <td
                      colSpan={3}
                      {...bindTemplatableEditable(
                        'studentTable.fields.classSectionTemplate',
                        studentTable.fields.classSectionTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, classSectionTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.classSectionTemplate'
                        ? studentTable.fields.classSectionTemplate
                        : renderRichDisplayText(studentTable.fields.classSectionTemplate)}
                    </td>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.dobLabel',
                        studentTable.fields.dobLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, dobLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.dobLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'studentTable.fields.dobTemplate',
                        studentTable.fields.dobTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, dobTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.dobTemplate'
                        ? studentTable.fields.dobTemplate
                        : renderRichDisplayText(studentTable.fields.dobTemplate)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.studentNameLabel',
                        studentTable.fields.studentNameLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, studentNameLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.studentNameLabel}
                    </td>
                    <td
                      colSpan={8}
                      {...bindTemplatableEditable(
                        'studentTable.fields.studentNameTemplate',
                        studentTable.fields.studentNameTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, studentNameTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.studentNameTemplate'
                        ? studentTable.fields.studentNameTemplate
                        : renderRichDisplayText(studentTable.fields.studentNameTemplate)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.fatherNameLabel',
                        studentTable.fields.fatherNameLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, fatherNameLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.fatherNameLabel}
                    </td>
                    <td
                      colSpan={8}
                      {...bindTemplatableEditable(
                        'studentTable.fields.fatherNameTemplate',
                        studentTable.fields.fatherNameTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, fatherNameTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.fatherNameTemplate'
                        ? studentTable.fields.fatherNameTemplate
                        : renderRichDisplayText(studentTable.fields.fatherNameTemplate)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.motherNameLabel',
                        studentTable.fields.motherNameLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, motherNameLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.motherNameLabel}
                    </td>
                    <td
                      colSpan={8}
                      {...bindTemplatableEditable(
                        'studentTable.fields.motherNameTemplate',
                        studentTable.fields.motherNameTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, motherNameTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.motherNameTemplate'
                        ? studentTable.fields.motherNameTemplate
                        : renderRichDisplayText(studentTable.fields.motherNameTemplate)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.houseLabel',
                        studentTable.fields.houseLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, houseLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.houseLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'studentTable.fields.houseTemplate',
                        studentTable.fields.houseTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, houseTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.houseTemplate'
                        ? studentTable.fields.houseTemplate
                        : renderRichDisplayText(studentTable.fields.houseTemplate)}
                    </td>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.heightLabel',
                        studentTable.fields.heightLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, heightLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.heightLabel}
                    </td>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.heightTemplate',
                        studentTable.fields.heightTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, heightTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.heightTemplate'
                        ? studentTable.fields.heightTemplate
                        : renderRichDisplayText(studentTable.fields.heightTemplate)}
                    </td>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.weightLabel',
                        studentTable.fields.weightLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, weightLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.weightLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'studentTable.fields.weightTemplate',
                        studentTable.fields.weightTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, weightTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.weightTemplate'
                        ? studentTable.fields.weightTemplate
                        : renderRichDisplayText(studentTable.fields.weightTemplate)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'studentTable.fields.attendanceLabel',
                        studentTable.fields.attendanceLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, attendanceLabel: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {studentTable.fields.attendanceLabel}
                    </td>
                    <td
                      colSpan={8}
                      {...bindTemplatableEditable(
                        'studentTable.fields.attendanceTemplate',
                        studentTable.fields.attendanceTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            studentTable: { ...prev.studentTable, fields: { ...prev.studentTable.fields, attendanceTemplate: val } },
                          }))
                      )}
                      className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'studentTable.fields.attendanceTemplate'
                        ? studentTable.fields.attendanceTemplate
                        : renderRichDisplayText(studentTable.fields.attendanceTemplate)}
                    </td>
                  </tr>
                  {studentTable.customExtraRows.map((row) => (
                    <tr key={row.id}>
                      <td
                        colSpan={2}
                        {...bindTemplatableEditable(
                          `studentExtraLabel:${row.id}`,
                          row.label,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id ? { ...r, label: val } : r
                                ),
                              },
                            }))
                        )}
                        className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                      >
                        {row.label}
                      </td>
                      <td
                        colSpan={8}
                        {...bindTemplatableEditable(
                          `studentExtraVal:${row.id}`,
                          row.valueTemplate,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id ? { ...r, valueTemplate: val } : r
                                ),
                              },
                            })),
                          (token, start, end) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              studentTable: {
                                ...prev.studentTable,
                                customExtraRows: prev.studentTable.customExtraRows.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        valueTemplate: spliceTokenIntoText(
                                          r.valueTemplate,
                                          token,
                                          start,
                                          end
                                        ).nextText,
                                      }
                                    : r
                                ),
                              },
                            }))
                        )}
                        className={`${studentTableBorders.cellClassName} ${studentCellPad} text-left outline-none ${editableHoverClass}`}
                      >
                        {focusedInlineKey === `studentExtraVal:${row.id}`
                          ? row.valueTemplate
                          : renderRichDisplayText(row.valueTemplate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )}
            </div>
          )}

                  {renderCustomBlocksForPlacement(1, 'afterStudentTable')}
                </React.Fragment>
              );
            }

            if (sectionId === 'subjectsTable') {
              const useModernSubjectTable = isModernCanvaLayout;
              const isDarkTableHeader =
                useModernSubjectTable &&
                (canvaLayoutStyle === 'executive-dark' || canvaLayoutStyle === 'stem-tech');
              const subjectThBase = useModernSubjectTable
                ? 'px-3 py-2 font-bold border-b border-slate-200/90 outline-none'
                : `${subjectsTableBorders.cellClassName} px-1.5 py-2 text-center align-middle whitespace-nowrap outline-none`;
              const subjectTdBase = useModernSubjectTable
                ? `px-3 ${
                    subjectsTable.cellDensity === 'compact'
                      ? 'py-1.5'
                      : subjectsTable.cellDensity === 'spacious'
                      ? 'py-2.5'
                      : 'py-2'
                  }`
                : `${subjectsTableBorders.cellClassName} ${subjectsCellPad} align-middle`;
              const subjectHeaderStyle: React.CSSProperties = useModernSubjectTable
                ? {
                    backgroundColor: isDarkTableHeader
                      ? canvaAccentColor
                      : subjectsTable.headerShading && subjectsTable.headerShading !== '#FFFFFF'
                      ? subjectsTable.headerShading
                      : '#F8FAFC',
                    color: isDarkTableHeader ? '#FFFFFF' : canvaAccentColor,
                  }
                : {
                    backgroundColor:
                      subjectsTable.headerShading && subjectsTable.headerShading !== '#FFFFFF'
                        ? subjectsTable.headerShading
                        : undefined,
                  };
              return (
                <React.Fragment key="subjectsTable">
                  {/* 4. Dynamic Scholastic Subject Marks Table (Single Exam OR Multi-Term Cumulative) */}
                  {subjectsTable.visible && (
                    <div
                      onClick={() => onSelectSection?.('subjectsTable')}
                      className={`relative ${useModernSubjectTable ? 'mb-4' : 'mb-6'} ${getSectionHighlightClass('subjectsTable')}`}
                    >
              {inlineEditable && selectedSection === 'subjectsTable' && onInlineUpdateTemplate && (
                <div
                  data-editor-chrome="true"
                  data-testid="marks-table-quick-builder-bar"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="print:hidden no-print absolute -top-8 right-0 z-30 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-white/95 border border-slate-200/90 shadow-md text-[10px] font-medium text-slate-600 select-none backdrop-blur-xs"
                >
                  {(
                    [
                      { key: 'showSlNo', label: 'Sl.No', active: subjectsTable.showSlNo },
                      {
                        key: 'showInternalExamBreakdown',
                        label: 'Int/Exam',
                        active: subjectsTable.showInternalExamBreakdown === 'always',
                      },
                      { key: 'showMaxMarks', label: 'Max', active: subjectsTable.showMaxMarks },
                      { key: 'showObtainedMarks', label: 'Obtained', active: subjectsTable.showObtainedMarks },
                      { key: 'showGrade', label: 'Grade', active: subjectsTable.showGrade },
                      { key: 'showRemarks', label: 'Remarks', active: subjectsTable.showRemarks },
                      {
                        key: 'softGradeHighlights',
                        label: 'Soft Tints',
                        active: Boolean(subjectsTable.softGradeHighlights),
                      },
                      {
                        key: 'showPerformanceBars',
                        label: 'Perf Bars',
                        active: Boolean(subjectsTable.showPerformanceBars),
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onInlineUpdateTemplate((prev) => toggleSubjectsTableColumn(prev, item.key))
                      }
                      className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                        item.active
                          ? 'bg-slate-900 text-white'
                          : 'hover:bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  <span className="w-px h-3 bg-slate-200 mx-0.5" />
                  <button
                    type="button"
                    title="Insert Co-Scholastic & Discipline rating table below"
                    onClick={() =>
                      onInlineUpdateTemplate((prev) => ({
                        ...prev,
                        customBlocks: [
                          ...(prev.customBlocks || []),
                          createCoScholasticTableBlock(
                            1,
                            prev.subjectsTable.headerShading || '#EEF2FF',
                            prev.typography.schoolNameColor || '#1E1B4B'
                          ),
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Co-Scholastic</span>
                  </button>
                </div>
              )}
              {cumulativeSummary && template.cumulative?.enabled ? (
                <>
                  <div
                    className={
                      useModernSubjectTable
                        ? `overflow-hidden bg-white ${
                            subjectsTable.borderStyle === 'double'
                              ? 'border-[2px]'
                              : 'border rounded-[6px]'
                          }`
                        : undefined
                    }
                    style={
                      useModernSubjectTable
                        ? {
                            borderColor: `${canvaAccentColor}${
                              subjectsTable.borderStyle === 'double' ? '4D' : '38'
                            }`,
                          }
                        : undefined
                    }
                  >
                  <table
                    data-testid="word-cumulative-subjects-table"
                    className={
                      useModernSubjectTable
                        ? 'w-full border-collapse'
                        : `${subjectsTableBorders.tableClassName} ${tableFontWeightClass} font-aptos text-black`
                    }
                    style={{
                      fontFamily: typography.bodyFont,
                      fontSize: `${Math.max(11, typography.subjectTableSizePx - 1)}px`,
                    }}
                  >
                    <thead>
                      <tr style={subjectHeaderStyle}>
                        {subjectsTable.showSlNo && (
                          <th
                            {...bindTemplatableEditable(
                              'subjectsTable.columnHeaders.slNo',
                              subjectsTable.columnHeaders.slNo,
                              (val) =>
                                onInlineUpdateTemplate?.((prev) => ({
                                  ...prev,
                                  subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, slNo: val } },
                                }))
                            )}
                            className={`${subjectThBase} text-center whitespace-nowrap w-[7%] ${editableHoverClass}`}
                          >
                            {subjectsTable.columnHeaders.slNo}
                          </th>
                        )}
                        <th
                          {...bindTemplatableEditable(
                            'subjectsTable.columnHeaders.subjectName',
                            subjectsTable.columnHeaders.subjectName,
                            (val) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, subjectName: val } },
                              }))
                          )}
                          className={`${subjectThBase} ${
                            useModernSubjectTable ? 'text-left' : 'text-center'
                          } whitespace-nowrap ${editableHoverClass}`}
                        >
                          {subjectsTable.columnHeaders.subjectName}
                        </th>
                        {cumulativeSummary.terms.map((term) => (
                          <th
                            key={term.examId}
                            className={`${subjectThBase} text-center whitespace-nowrap`}
                          >
                            {term.label || term.examId}
                            <span className="block text-[9.5px] font-normal opacity-75">
                              ({term.weightPercent}%)
                            </span>
                          </th>
                        ))}
                        {template.cumulative.showWeightedFinalColumn && (
                          <th className={`${subjectThBase} text-center whitespace-nowrap`}>
                            {useModernSubjectTable ? 'Final %' : 'FINAL %'}
                          </th>
                        )}
                        <th className={`${subjectThBase} text-center whitespace-nowrap`}>
                          {useModernSubjectTable ? 'Grade' : 'GRADE'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {cumulativeSummary.rows.map((rowData, idx) => {
                        const zebraBg =
                          idx % 2 === 1 &&
                          subjectsTable.zebraStripeColor &&
                          subjectsTable.zebraStripeColor.toUpperCase() !== '#FFFFFF'
                            ? subjectsTable.zebraStripeColor
                            : useModernSubjectTable
                            ? '#FFFFFF'
                            : undefined;
                        const subjectAlignClass =
                          subjectsTable.subjectNameAlign === 'left'
                            ? 'text-left'
                            : subjectsTable.subjectNameAlign === 'right'
                            ? 'text-right'
                            : 'text-center';
                        return (
                          <tr
                            key={rowData.subjectName}
                            className={
                              useModernSubjectTable ? 'border-b border-slate-200/70 last:border-b-0' : undefined
                            }
                            style={zebraBg ? { backgroundColor: zebraBg } : undefined}
                          >
                            {subjectsTable.showSlNo && (
                              <td className={`${subjectTdBase} text-center tabular-nums`}>
                                {idx + 1}
                              </td>
                            )}
                            <td
                              className={`${subjectTdBase} ${subjectAlignClass} ${
                                useModernSubjectTable ? 'font-medium text-slate-800' : ''
                              } whitespace-nowrap`}
                            >
                              {getPtSubjectDisplayName(rowData.subjectName)}
                            </td>
                            {rowData.termScores.map((ts) => (
                              <td key={ts.examId} className={`${subjectTdBase} text-center tabular-nums`}>
                                {previewMode === 'tags' ? `{{${ts.examId}}}` : ts.display}
                              </td>
                            ))}
                            {template.cumulative?.showWeightedFinalColumn && (
                              <td className={`${subjectTdBase} text-center font-semibold tabular-nums`}>
                                {previewMode === 'tags'
                                  ? '{{Weighted_%}}'
                                  : rowData.finalGrade === '-'
                                  ? '-'
                                  : `${rowData.weightedPercent.toFixed(1)}%`}
                              </td>
                            )}
                            <td
                              className={`${subjectTdBase} text-center font-bold`}
                              style={useModernSubjectTable ? { color: canvaAccentColor } : undefined}
                            >
                              {previewMode === 'tags' ? '{{Final_Grade}}' : rowData.finalGrade}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                  {template.cumulative.showPromotionLine && cumulativeSummary.promotionText.trim() && (
                    <div
                      data-testid="word-cumulative-promotion-strip"
                      className={`mt-2.5 border px-3 py-1.5 text-center font-bold ${
                        useModernSubjectTable ? 'rounded-[5px]' : 'border-blue-800/40 bg-blue-50/80 text-blue-950'
                      }`}
                      style={{
                        fontFamily: typography.bodyFont,
                        fontSize: `${Math.max(11.5, typography.bodySizePx - 1)}px`,
                        ...(useModernSubjectTable
                          ? {
                              borderColor: `${canvaAccentColor}35`,
                              backgroundColor: subjectsTable.headerShading || '#F8FAFC',
                              color: canvaAccentColor,
                            }
                          : {}),
                      }}
                    >
                      {previewMode === 'tags'
                        ? template.cumulative.promotionTemplate
                        : cumulativeSummary.promotionText}
                    </div>
                  )}
                </>
              ) : (
              <div
                className={
                  useModernSubjectTable
                    ? `overflow-hidden bg-white ${
                        subjectsTable.borderStyle === 'double'
                          ? 'border-[2px]'
                          : 'border rounded-[6px]'
                      }`
                    : undefined
                }
                style={
                  useModernSubjectTable
                    ? {
                        borderColor: `${canvaAccentColor}${
                          subjectsTable.borderStyle === 'double' ? '4D' : '38'
                        }`,
                      }
                    : undefined
                }
              >
              <table
                data-testid="word-subjects-table"
                className={
                  useModernSubjectTable
                    ? 'w-full border-collapse'
                    : `${subjectsTableBorders.tableClassName} ${tableFontWeightClass} font-aptos text-black`
                }
                style={{
                  fontFamily: typography.bodyFont,
                  fontSize: `${typography.subjectTableSizePx}px`,
                }}
              >
                <thead>
                  <tr style={subjectHeaderStyle}>
                    {subjectsTable.showSlNo && (
                      <th
                        {...bindTemplatableEditable(
                          'subjectsTable.columnHeaders.slNo',
                          subjectsTable.columnHeaders.slNo,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, slNo: val } },
                            }))
                        )}
                        className={`${subjectThBase} text-center leading-tight whitespace-nowrap w-[8%] ${editableHoverClass}`}
                      >
                        {subjectsTable.columnHeaders.slNo}
                      </th>
                    )}
                    <th
                      {...bindTemplatableEditable(
                        'subjectsTable.columnHeaders.subjectName',
                        subjectsTable.columnHeaders.subjectName,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, subjectName: val } },
                          }))
                      )}
                      className={`${subjectThBase} ${
                        useModernSubjectTable
                          ? subjectsTable.subjectNameAlign === 'center'
                            ? 'text-center'
                            : subjectsTable.subjectNameAlign === 'right'
                            ? 'text-right'
                            : 'text-left'
                          : 'text-center'
                      } whitespace-nowrap w-[24%] ${editableHoverClass}`}
                    >
                      {subjectsTable.columnHeaders.subjectName}
                    </th>
                    {showBreakdownCols && (
                      <>
                        <th
                          {...bindTemplatableEditable(
                            'subjectsTable.columnHeaders.internal',
                            subjectsTable.columnHeaders.internal,
                            (val) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, internal: val } },
                              }))
                          )}
                          className={`${subjectThBase} text-center whitespace-nowrap w-[10%] ${editableHoverClass}`}
                        >
                          {subjectsTable.columnHeaders.internal}
                        </th>
                        <th
                          {...bindTemplatableEditable(
                            'subjectsTable.columnHeaders.exam',
                            subjectsTable.columnHeaders.exam,
                            (val) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, exam: val } },
                              }))
                          )}
                          className={`${subjectThBase} text-center whitespace-nowrap w-[10%] ${editableHoverClass}`}
                        >
                          {subjectsTable.columnHeaders.exam}
                        </th>
                      </>
                    )}
                    {subjectsTable.showMaxMarks && (
                      <th
                        {...bindTemplatableEditable(
                          'subjectsTable.columnHeaders.maxMarks',
                          subjectsTable.columnHeaders.maxMarks,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, maxMarks: val } },
                            }))
                        )}
                        className={`${subjectThBase} text-center whitespace-nowrap w-[8%] ${editableHoverClass}`}
                      >
                        {subjectsTable.columnHeaders.maxMarks}
                      </th>
                    )}
                    {subjectsTable.showObtainedMarks && (
                      <th
                        {...bindTemplatableEditable(
                          'subjectsTable.columnHeaders.obtainedMarks',
                          subjectsTable.columnHeaders.obtainedMarks,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, obtainedMarks: val } },
                            }))
                        )}
                        className={`${subjectThBase} text-center whitespace-nowrap w-[11%] ${editableHoverClass}`}
                      >
                        {subjectsTable.columnHeaders.obtainedMarks}
                      </th>
                    )}
                    {subjectsTable.showGrade && (
                      <th
                        {...bindTemplatableEditable(
                          'subjectsTable.columnHeaders.grade',
                          subjectsTable.columnHeaders.grade,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, grade: val } },
                            }))
                        )}
                        className={`${subjectThBase} text-center whitespace-nowrap w-[9%] ${editableHoverClass}`}
                      >
                        {subjectsTable.columnHeaders.grade}
                      </th>
                    )}
                    {subjectsTable.showRemarks && (
                      <th
                        {...bindTemplatableEditable(
                          'subjectsTable.columnHeaders.remarks',
                          subjectsTable.columnHeaders.remarks,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, columnHeaders: { ...prev.subjectsTable.columnHeaders, remarks: val } },
                            }))
                        )}
                        className={`${subjectThBase} ${
                          useModernSubjectTable ? 'text-left' : 'text-center'
                        } whitespace-nowrap ${editableHoverClass}`}
                      >
                        {subjectsTable.columnHeaders.remarks}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {result.subjectDetails.map((detail, idx) => {
                    const internalLabel =
                      detail.internalMax && detail.internalMax > 0 && detail.breakdown
                        ? `${detail.internalObtained ?? '-'}/${detail.internalMax}`
                        : '-';
                    const writtenLabel =
                      detail.mainMax && detail.mainMax > 0 && detail.breakdown
                        ? `${detail.mainObtained ?? '-'}/${detail.mainMax}`
                        : '-';
                    const markStr =
                      detail.obtained === 'AB'
                        ? 'AB'
                        : detail.obtained !== null && detail.obtained !== undefined
                        ? String(detail.obtained)
                        : '-';
                    const remarkText =
                      detail.remark ||
                      getDefaultSubjectRemark(detail.obtained, detail.maxMarks);

                    const zebraBg =
                      idx % 2 === 1 &&
                      subjectsTable.zebraStripeColor &&
                      subjectsTable.zebraStripeColor.toUpperCase() !== '#FFFFFF'
                        ? subjectsTable.zebraStripeColor
                        : useModernSubjectTable
                        ? '#FFFFFF'
                        : undefined;
                    const subjectAlignClass =
                      subjectsTable.subjectNameAlign === 'left'
                        ? 'text-left'
                        : subjectsTable.subjectNameAlign === 'right'
                        ? 'text-right'
                        : 'text-center';

                    return (
                      <tr
                        key={detail.name}
                        className={
                          useModernSubjectTable
                            ? 'border-b border-slate-200/70 last:border-b-0'
                            : undefined
                        }
                        style={zebraBg ? { backgroundColor: zebraBg } : undefined}
                      >
                        {subjectsTable.showSlNo && (
                          <td className={`${subjectTdBase} text-center tabular-nums`}>
                            {idx + 1}
                          </td>
                        )}
                        <td
                          className={`${subjectTdBase} ${subjectAlignClass} ${
                            useModernSubjectTable ? 'font-medium text-slate-800' : ''
                          } whitespace-nowrap`}
                        >
                          {getPtSubjectDisplayName(detail.name)}
                        </td>
                        {showBreakdownCols && (
                          <>
                            <td className={`${subjectTdBase} text-center tabular-nums`}>
                              {previewMode === 'tags' ? '{{Internal}}' : internalLabel}
                            </td>
                            <td className={`${subjectTdBase} text-center tabular-nums`}>
                              {previewMode === 'tags' ? '{{Exam}}' : writtenLabel}
                            </td>
                          </>
                        )}
                        {subjectsTable.showMaxMarks && (
                          <td
                            className={`${subjectTdBase} text-center tabular-nums ${
                              useModernSubjectTable ? 'text-slate-400' : ''
                            }`}
                          >
                            {previewMode === 'tags' ? '{{Max}}' : detail.maxMarks}
                          </td>
                        )}
                        {subjectsTable.showObtainedMarks && (() => {
                          const numObt =
                            typeof detail.obtained === 'number' ? detail.obtained : null;
                          const pctBar =
                            numObt !== null && detail.maxMarks > 0
                              ? Math.max(0, Math.min(100, Math.round((numObt / detail.maxMarks) * 100)))
                              : 0;
                          const barColor =
                            pctBar >= 90
                              ? '#059669'
                              : pctBar < 40
                              ? '#D97706'
                              : typography.schoolNameColor || '#3730A3';
                          return (
                            <td
                              className={`${subjectTdBase} text-center tabular-nums ${
                                useModernSubjectTable ? 'font-semibold text-slate-900' : ''
                              }`}
                            >
                              {previewMode === 'tags' ? (
                                '{{Obtained}}'
                              ) : subjectsTable.showPerformanceBars && numObt !== null ? (
                                <div className="inline-flex items-center justify-center gap-1.5 w-full">
                                  <span className="tabular-nums">{markStr}</span>
                                  <span
                                    aria-hidden="true"
                                    className="inline-block w-11 h-1.5 rounded-full bg-slate-200/80 overflow-hidden shrink-0"
                                  >
                                    <span
                                      className="block h-full rounded-full"
                                      style={{
                                        width: `${pctBar}%`,
                                        backgroundColor: barColor,
                                      }}
                                    />
                                  </span>
                                </div>
                              ) : (
                                markStr
                              )}
                            </td>
                          );
                        })()}
                        {subjectsTable.showGrade && (() => {
                          const numericObt =
                            typeof detail.obtained === 'number' ? detail.obtained : undefined;
                          const pctVal =
                            numericObt !== undefined && detail.maxMarks > 0
                              ? (numericObt / detail.maxMarks) * 100
                              : undefined;
                          const softHl =
                            previewMode === 'merged'
                              ? getSoftPerformanceHighlight({
                                  grade: detail.grade,
                                  percentage: pctVal,
                                  enabled: subjectsTable.softGradeHighlights,
                                })
                              : null;
                          return (
                            <td
                              className={`${subjectTdBase} text-center tabular-nums ${
                                useModernSubjectTable || softHl ? 'font-bold' : ''
                              }`}
                              style={
                                softHl
                                  ? {
                                      backgroundColor: softHl.bgHex,
                                      color: softHl.textHex,
                                    }
                                  : useModernSubjectTable
                                  ? { color: canvaAccentColor }
                                  : undefined
                              }
                            >
                              {previewMode === 'tags' ? '{{Sub_Grade}}' : detail.grade}
                            </td>
                          );
                        })()}
                        {subjectsTable.showRemarks && (
                          <td
                            className={`${subjectTdBase} text-left ${
                              useModernSubjectTable ? 'text-slate-600' : ''
                            }`}
                          >
                            {previewMode === 'tags' ? '{{Subject_Remark}}' : remarkText}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              )}
            </div>
          )}

                  {renderCustomBlocksForPlacement(1, 'afterSubjectsTable')}
                </React.Fragment>
              );
            }

            if (sectionId === 'summary') {
              return (
                <React.Fragment key="summary">
                  {/* 5. Summary Strip (TOTAL, PERCENTAGE, GRADE) */}
                  {summaryAndRemarks.showSummaryTable && (
                    <div
                      onClick={() => onSelectSection?.('summary')}
                      className={`${isModernCanvaLayout ? 'mb-4' : 'mb-6'} ${getSectionHighlightClass('summary')}`}
                    >
              {isModernCanvaLayout ? (
                <div
                  data-testid="word-summary-table"
                  className={`grid grid-cols-3 divide-x divide-slate-200/80 text-center py-2 ${
                    summaryAndRemarks.summaryBorderStyle === 'double'
                      ? 'border-[2px]'
                      : 'border rounded-[6px]'
                  }`}
                  style={{
                    fontFamily: typography.bodyFont,
                    fontSize: `${typography.bodySizePx}px`,
                    backgroundColor:
                      summaryAndRemarks.summaryShading &&
                      summaryAndRemarks.summaryShading !== '#FFFFFF'
                        ? summaryAndRemarks.summaryShading
                        : '#F8FAFC',
                    borderColor: `${canvaAccentColor}${
                      summaryAndRemarks.summaryBorderStyle === 'double' ? '4D' : '30'
                    }`,
                  }}
                >
                  <div className="px-2 truncate">
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.totalLabel',
                        summaryAndRemarks.totalLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, totalLabel: val },
                          }))
                      )}
                      className={`text-slate-500 mr-1.5 outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.totalLabel}
                    </span>
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.totalValueTemplate',
                        summaryAndRemarks.totalValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, totalValueTemplate: val },
                          }))
                      )}
                      className={`font-bold text-slate-900 tabular-nums outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.totalValueTemplate'
                        ? summaryAndRemarks.totalValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.totalValueTemplate)}
                    </span>
                  </div>
                  <div className="px-2 truncate">
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.percentageLabel',
                        summaryAndRemarks.percentageLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, percentageLabel: val },
                          }))
                      )}
                      className={`text-slate-500 mr-1.5 outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.percentageLabel}
                    </span>
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.percentageValueTemplate',
                        summaryAndRemarks.percentageValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, percentageValueTemplate: val },
                          }))
                      )}
                      style={{ color: canvaAccentColor }}
                      className={`font-bold tabular-nums outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.percentageValueTemplate'
                        ? summaryAndRemarks.percentageValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.percentageValueTemplate)}
                    </span>
                  </div>
                  <div className="px-2 truncate">
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.gradeLabel',
                        summaryAndRemarks.gradeLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, gradeLabel: val },
                          }))
                      )}
                      className={`text-slate-500 mr-1.5 outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.gradeLabel}
                    </span>
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.gradeValueTemplate',
                        summaryAndRemarks.gradeValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, gradeValueTemplate: val },
                          }))
                      )}
                      style={{ color: canvaAccentColor }}
                      className={`font-bold outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.gradeValueTemplate'
                        ? summaryAndRemarks.gradeValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.gradeValueTemplate)}
                    </span>
                  </div>
                </div>
              ) : (
              <table
                data-testid="word-summary-table"
                className={`${summaryTableBorders.tableClassName} ${tableFontWeightClass} font-aptos text-black`}
                style={{
                  fontFamily: typography.bodyFont,
                  fontSize: `${typography.bodySizePx}px`,
                  backgroundColor:
                    summaryAndRemarks.summaryShading &&
                    summaryAndRemarks.summaryShading !== '#FFFFFF'
                      ? summaryAndRemarks.summaryShading
                      : undefined,
                }}
              >
                <colgroup>
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '19%' }} />
                  <col style={{ width: '24%' }} />
                  <col style={{ width: '16%' }} />
                  <col style={{ width: '14%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.totalLabel',
                        summaryAndRemarks.totalLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, totalLabel: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2.5 py-1.5 text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.totalLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.totalValueTemplate',
                        summaryAndRemarks.totalValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, totalValueTemplate: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2 py-1.5 text-center whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.totalValueTemplate'
                        ? summaryAndRemarks.totalValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.totalValueTemplate)}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.percentageLabel',
                        summaryAndRemarks.percentageLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, percentageLabel: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2 py-1.5 text-center whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.percentageLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.percentageValueTemplate',
                        summaryAndRemarks.percentageValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, percentageValueTemplate: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2 py-1.5 text-center whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.percentageValueTemplate'
                        ? summaryAndRemarks.percentageValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.percentageValueTemplate)}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.gradeLabel',
                        summaryAndRemarks.gradeLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, gradeLabel: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2.5 py-1.5 text-left whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.gradeLabel}
                    </td>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.gradeValueTemplate',
                        summaryAndRemarks.gradeValueTemplate,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, gradeValueTemplate: val },
                          }))
                      )}
                      className={`${summaryTableBorders.cellClassName} px-2 py-1.5 text-center whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {focusedInlineKey === 'summaryAndRemarks.gradeValueTemplate'
                        ? summaryAndRemarks.gradeValueTemplate
                        : renderRichDisplayText(summaryAndRemarks.gradeValueTemplate)}
                    </td>
                  </tr>
                </tbody>
              </table>
              )}
            </div>
          )}

                </React.Fragment>
              );
            }

            if (sectionId === 'remarks') {
              return (
                <React.Fragment key="remarks">
                  {/* 6. Class Teacher's Remarks Box */}
                  {summaryAndRemarks.showRemarksTable && (
                    <div
                      onClick={() => onSelectSection?.('remarks')}
                      className={`${isModernCanvaLayout ? 'mb-4' : 'mb-5'} ${getSectionHighlightClass('remarks')}`}
                    >
              {isModernCanvaLayout ? (
                <div
                  data-testid="word-remarks-table"
                  className={`px-3.5 py-2.5 ${
                    summaryAndRemarks.remarksBorderStyle === 'double'
                      ? 'border-[2px]'
                      : 'border rounded-[6px]'
                  }`}
                  style={{
                    fontFamily: typography.bodyFont,
                    fontSize: `${typography.bodySizePx}px`,
                    borderColor: `${canvaAccentColor}${
                      summaryAndRemarks.remarksBorderStyle === 'double' ? '4D' : '38'
                    }`,
                    backgroundColor: '#FFFFFFF2',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.remarksLabel',
                        summaryAndRemarks.remarksLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, remarksLabel: val },
                          }))
                      )}
                      style={{ color: canvaAccentColor }}
                      className={`font-bold text-[10px] uppercase tracking-wider outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.remarksLabel}
                    </span>
                    {canEditRemarksLink && onEditRemarksClick && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditRemarksClick();
                        }}
                        className="shrink-0 text-[11px] font-medium text-blue-600 hover:text-blue-700 hover:underline print:hidden no-print"
                        style={{ WebkitTextStroke: '0px' }}
                      >
                        Edit Remarks →
                      </button>
                    )}
                  </div>
                  <p
                    {...bindTemplatableEditable(
                      'summaryAndRemarks.remarksValueTemplate',
                      summaryAndRemarks.remarksValueTemplate,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          summaryAndRemarks: { ...prev.summaryAndRemarks, remarksValueTemplate: val },
                        })),
                      (token, start, end) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          summaryAndRemarks: {
                            ...prev.summaryAndRemarks,
                            remarksValueTemplate: spliceTokenIntoText(
                              prev.summaryAndRemarks.remarksValueTemplate,
                              token,
                              start,
                              end
                            ).nextText,
                          },
                        }))
                    )}
                    className={`text-slate-700 leading-snug outline-none ${editableHoverClass}`}
                  >
                    {focusedInlineKey === 'summaryAndRemarks.remarksValueTemplate'
                      ? summaryAndRemarks.remarksValueTemplate
                      : renderRichDisplayText(summaryAndRemarks.remarksValueTemplate)}
                  </p>
                </div>
              ) : (
              <table
                data-testid="word-remarks-table"
                className={`${remarksTableBorders.tableClassName} ${tableFontWeightClass} font-aptos text-black`}
                style={{
                  fontFamily: typography.bodyFont,
                  fontSize: `${typography.bodySizePx}px`,
                }}
              >
                <colgroup>
                  <col style={{ width: '33%' }} />
                  <col style={{ width: '67%' }} />
                </colgroup>
                <tbody>
                  <tr>
                    <td
                      {...bindTemplatableEditable(
                        'summaryAndRemarks.remarksLabel',
                        summaryAndRemarks.remarksLabel,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            summaryAndRemarks: { ...prev.summaryAndRemarks, remarksLabel: val },
                          }))
                      )}
                      className={`${remarksTableBorders.cellClassName} px-2.5 py-2.5 text-left align-middle whitespace-nowrap outline-none ${editableHoverClass}`}
                    >
                      {summaryAndRemarks.remarksLabel}
                    </td>
                    <td
                      className={`${remarksTableBorders.cellClassName} px-2.5 py-2 text-left align-middle leading-snug`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          {...bindTemplatableEditable(
                            'summaryAndRemarks.remarksValueTemplate',
                            summaryAndRemarks.remarksValueTemplate,
                            (val) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                summaryAndRemarks: {
                                  ...prev.summaryAndRemarks,
                                  remarksValueTemplate: val,
                                },
                              })),
                            (token, start, end) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                summaryAndRemarks: {
                                  ...prev.summaryAndRemarks,
                                  remarksValueTemplate: spliceTokenIntoText(
                                    prev.summaryAndRemarks.remarksValueTemplate,
                                    token,
                                    start,
                                    end
                                  ).nextText,
                                },
                              }))
                          )}
                          className={`outline-none flex-1 ${editableHoverClass}`}
                        >
                          {focusedInlineKey === 'summaryAndRemarks.remarksValueTemplate'
                            ? summaryAndRemarks.remarksValueTemplate
                            : renderRichDisplayText(summaryAndRemarks.remarksValueTemplate)}
                        </span>
                        {canEditRemarksLink && onEditRemarksClick && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditRemarksClick();
                            }}
                            className="shrink-0 text-[12px] font-medium text-blue-600 hover:text-blue-700 hover:underline print:hidden no-print"
                            style={{ WebkitTextStroke: '0px' }}
                          >
                            Edit Remarks →
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
              )}
            </div>
                  )}
                </React.Fragment>
              );
            }

            return null;
          })}

          {summaryAndRemarks.customParagraphAfterTables.trim() && (
            <p
              {...bindTemplatableEditable(
                'summaryAndRemarks.customParagraphAfterTables',
                summaryAndRemarks.customParagraphAfterTables,
                (val) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    summaryAndRemarks: {
                      ...prev.summaryAndRemarks,
                      customParagraphAfterTables: val,
                    },
                  })),
                (token, start, end) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    summaryAndRemarks: {
                      ...prev.summaryAndRemarks,
                      customParagraphAfterTables: spliceTokenIntoText(
                        prev.summaryAndRemarks.customParagraphAfterTables,
                        token,
                        start,
                        end
                      ).nextText,
                    },
                  }))
              )}
              onClick={() => onSelectSection?.('remarks')}
              className={`mt-4 text-black leading-snug outline-none ${editableHoverClass} ${getSectionHighlightClass('remarks')}`}
            >
              {focusedInlineKey === 'summaryAndRemarks.customParagraphAfterTables'
                ? summaryAndRemarks.customParagraphAfterTables
                : renderRichDisplayText(summaryAndRemarks.customParagraphAfterTables)}
            </p>
          )}

          {renderCustomBlocksForPlacement(1, 'afterRemarksTable')}
          </div>
          {isModernCanvaLayout && page2.showSignatures ? (
            <div
              data-testid="word-signatures-row"
              onClick={() => onSelectSection?.('page2')}
              className={`mt-6 pt-3 border-t border-slate-200/75 flex items-end justify-between gap-4 ${getSectionHighlightClass('page2')}`}
              style={{ fontFamily: typography.bodyFont, fontSize: `${Math.max(10.5, typography.bodySizePx - 0.5)}px` }}
            >
              <div className="flex-1 grid grid-cols-3 gap-6 text-center font-medium text-slate-600 pt-2">
                {(
                  [
                    {
                      img: page2.leftSignatureImageUrl,
                      topKey: 'page2.leftSignatureTop',
                      topVal: page2.leftSignatureTop,
                      topField: 'leftSignatureTop' as const,
                      botKey: 'page2.leftSignatureBottom',
                      botVal: page2.leftSignatureBottom,
                      botField: 'leftSignatureBottom' as const,
                    },
                    {
                      img: page2.centerSignatureImageUrl,
                      topKey: 'page2.centerSignatureTop',
                      topVal: page2.centerSignatureTop,
                      topField: 'centerSignatureTop' as const,
                      botKey: 'page2.centerSignatureBottom',
                      botVal: page2.centerSignatureBottom,
                      botField: 'centerSignatureBottom' as const,
                    },
                    {
                      img: page2.rightSignatureImageUrl,
                      topKey: 'page2.rightSignatureTop',
                      topVal: page2.rightSignatureTop,
                      topField: 'rightSignatureTop' as const,
                      botKey: 'page2.rightSignatureBottom',
                      botVal: page2.rightSignatureBottom,
                      botField: 'rightSignatureBottom' as const,
                    },
                  ]
                ).map((sig) => (
                  <div key={sig.botKey} className="flex flex-col items-center">
                    {sig.img && (
                      <ServerAssetImg
                        src={sig.img}
                        alt={sig.botVal || 'Signature'}
                        className="h-9 max-w-[110px] object-contain mb-1"
                      />
                    )}
                    <div className="w-full border-t border-slate-400/70 pt-1 leading-tight">
                      {sig.topVal.trim() && (
                        <div
                          {...bindTemplatableEditable(
                            sig.topKey,
                            sig.topVal,
                            (val) =>
                              onInlineUpdateTemplate?.((prev) => ({
                                ...prev,
                                page2: { ...prev.page2, [sig.topField]: val },
                              }))
                          )}
                          className={`outline-none ${editableHoverClass}`}
                        >
                          {resolveText(sig.topVal)}
                        </div>
                      )}
                      <div
                        {...bindTemplatableEditable(
                          sig.botKey,
                          sig.botVal,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => ({
                              ...prev,
                              page2: { ...prev.page2, [sig.botField]: val },
                            }))
                        )}
                        className={`outline-none ${editableHoverClass}`}
                      >
                        {resolveText(sig.botVal)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {pageSetup.verificationQr?.enabled &&
                qrMatrixData &&
                qrMatrixData.size > 0 && (
                  <div className="shrink-0 [&_>div]:mt-0">{renderVerificationQrBadge(1)}</div>
                )}
            </div>
          ) : (
            renderVerificationQrBadge(1)
          )}
        </div>
        </>
        )}
        </div>

        {/* MS Word References Footnotes Section on Page 1 */}
        {renderPageFootnotes(1)}

        {(editingHeaderFooterZone === 'footer' ||
          (!pageSetup.differentFirstPageHeaderFooter &&
            (pageSetup.footerText.trim() ||
              pageSetup.footerRichHtml?.trim() ||
              pageSetup.showPageNumbers))) ? (
          <div
            data-testid="running-footer-page-1"
            onClick={() => onSelectSection?.('pageSetup')}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEnterHeaderFooterZone?.('footer');
            }}
            className={`mt-6 pt-2 border-t ${
              editingHeaderFooterZone === 'footer'
                ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                : 'border-slate-200'
            } text-[11px] text-slate-600 flex items-center justify-between gap-2 ${getSectionHighlightClass(
              'pageSetup'
            )}`}
          >
            {editingHeaderFooterZone === 'footer' && (
              <span
                data-editor-chrome="true"
                className="print:hidden no-print shrink-0 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-[#185ABD] text-white rounded-xs"
                style={{ WebkitTextStroke: '0px' }}
              >
                Footer
              </span>
            )}
            <div className="flex-1 min-w-0 text-center">
              {(editingHeaderFooterZone === 'footer' ||
                pageSetup.footerText.trim() ||
                pageSetup.footerRichHtml?.trim()) && (
                <StudioRichTextEditor
                  richHtml={pageSetup.footerRichHtml}
                  plainText={pageSetup.footerText}
                  tokenMap={tokenMap}
                  previewMode={previewMode}
                  editable={Boolean(inlineEditable && onInlineUpdateTemplate)}
                  compact
                  placeholder="Type document running footer (Double-click to edit)..."
                  onActivate={() => onSelectSection?.('pageSetup')}
                  onFocusEditor={onFocusRichEditor}
                  onChange={(nextHtml, nextPlain) => {
                    if (!onInlineUpdateTemplate) return;
                    onInlineUpdateTemplate((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        footerRichHtml: nextHtml,
                        footerText: nextPlain,
                      },
                    }));
                  }}
                />
              )}
            </div>
            {pageSetup.showPageNumbers && (
              <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                Page 1 of {(pageSetup.showPage2GradingAndSignatures ? 2 : 1) + (pageSetup.extraPages?.length || 0)}
              </span>
            )}
          </div>
        ) : (
          isInteractive && (
            <div
              data-editor-chrome="true"
              data-testid="footer-double-click-zone"
              title="Double-click to open Microsoft Word Header & Footer mode"
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEnterHeaderFooterZone?.('footer');
              }}
              className="print:hidden no-print h-3 mt-4 border-t border-dashed border-transparent hover:border-blue-300 text-[9px] text-transparent hover:text-blue-600 flex items-center justify-end pr-1 cursor-pointer select-none transition-colors"
              style={{ WebkitTextStroke: '0px' }}
            >
              Double-click to edit Footer
            </div>
          )
        )}
        {/* Non-Printing Canva Quick-Add Strip at Bottom of Page 1 */}
        {!isContinuousWordSheet && isInteractive && onQuickBuildFromBlankCanvas && (
          <div
            data-testid="canvas-bottom-quick-add-bar"
            onClick={(e) => e.stopPropagation()}
            className="print:hidden no-print mt-6 pt-3 border-t border-dashed border-slate-200 flex flex-wrap items-center justify-center gap-1.5 opacity-60 hover:opacity-100 transition-opacity"
            style={{ WebkitTextStroke: '0px', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
          >
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Quick Insert:
            </span>
            <button
              type="button"
              onClick={() => onQuickBuildFromBlankCanvas('heading')}
              className="px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-md cursor-pointer"
            >
              + Text / Heading
            </button>
            <button
              type="button"
              onClick={() => onQuickBuildFromBlankCanvas('table')}
              className="px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 rounded-md cursor-pointer"
            >
              + Marks Table
            </button>
            <button
              type="button"
              onClick={() => onQuickBuildFromBlankCanvas('studentProfile')}
              className="px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-md cursor-pointer"
            >
              + Student Info Grid
            </button>
          </div>
        )}
      </div>
      </div>

      {/* =========================================================
          PAGE 2: GRADING SYSTEM & SIGNATURES
         ========================================================= */}
      {pageSetup.showPage2GradingAndSignatures && pageSetup.documentFlowMode !== 'continuous-word' && (
        <div className="relative w-full">
          {isInteractive && (
            <div
              data-editor-chrome="true"
              className="print:hidden no-print flex items-center justify-between text-[11px] font-medium text-slate-400 mb-1.5 select-none"
            >
              <span>Page 2 of {totalDocPages} · Grading System &amp; Signatures</span>
            </div>
          )}
          <div className="relative w-full">
            {showMarginGuides && isInteractive && onInlineUpdateTemplate && (
              <div className="print:hidden no-print absolute top-0 bottom-0 -left-7 flex">
                <InteractiveLeftRuler
                  heightMm={paperDims.heightMm}
                  margins={pageSetup.margins}
                  unit={rulerUnit}
                  onChangeMargins={(nextMargins) =>
                    onInlineUpdateTemplate(
                      (prev) => ({
                        ...prev,
                        pageSetup: { ...prev.pageSetup, margins: nextMargins },
                      }),
                      { skipHistory: true }
                    )
                  }
                />
              </div>
            )}
        <div
          data-pixel-export-page="true"
          data-testid="word-template-report-card-page-2"
          onClick={() => onSelectSection?.('page2')}
          className={`a4-report-card-sheet ${
            isLandscape ? 'a4-report-card-sheet-landscape' : ''
          } w-full bg-white border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)] text-black font-aptos relative ${pageOuterBorderClass} ${getSectionHighlightClass(
            'page2'
          )}`}
          style={{
            minHeight: isLandscape ? '720px' : '960px',
            pageBreakBefore: 'always',
            paddingTop: `${Math.max(36, padTopPx)}px`,
            paddingRight: `${padRightPx}px`,
            paddingBottom: `${padBottomPx}px`,
            paddingLeft: `${padLeftPx}px`,
            fontFamily: typography.bodyFont,
            fontSize: `${typography.bodySizePx}px`,
            fontWeight: 400,
            WebkitTextStroke: isModernCanvaLayout ? '0px' : '0.35px currentColor',
            outlineColor:
              pageSetup.pageBorderStyle && pageSetup.pageBorderStyle !== 'none'
                ? pageSetup.pageBorderColor || '#000000'
                : undefined,
            backgroundImage: pageSetup.pageBackgroundGradient || undefined,
            backgroundColor:
              !pageSetup.pageBackgroundGradient &&
              pageSetup.pageBackgroundTint &&
              pageSetup.pageBackgroundTint !== '#FFFFFF'
                ? pageSetup.pageBackgroundTint
                : '#FFFFFF',
          }}
        >
          {renderWatermarkLayer()}
          <DecorativePageBorderOverlay
            preset={
              pageSetup.canvaLayoutStyle === 'heritage-gold' || isSleekMinimalCanva
                ? 'none'
                : pageSetup.pageBorderPreset
            }
            color={pageSetup.pageBorderColor || '#1E3A8A'}
          />
          {renderPageInkLayer(2)}
          {renderFreeCustomBlocksForPage(2)}
          <div className="relative z-10">
          {(editingHeaderFooterZone === 'header' ||
            pageSetup.headerText.trim() ||
            pageSetup.headerRichHtml?.trim()) ? (
            <div
              data-testid="running-header-page-2"
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEnterHeaderFooterZone?.('header');
              }}
              className={`text-[11px] text-slate-600 mb-3 pb-1 border-b flex items-center justify-between gap-2 ${
                editingHeaderFooterZone === 'header'
                  ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                  : 'border-slate-200'
              }`}
            >
              {pageSetup.headerRichHtml ? (
                <div
                  className="flex-1 studio-richtext-scope"
                  dangerouslySetInnerHTML={{
                    __html: resolveMailMergeRichHtml(pageSetup.headerRichHtml, tokenMap, previewMode),
                  }}
                />
              ) : (
                <div className="flex-1 studio-richtext-scope">{resolveText(pageSetup.headerText)}</div>
              )}
              {pageSetup.showPageNumbers && (
                <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                  Page 2 of {totalDocPages}
                </span>
              )}
            </div>
          ) : (
            isInteractive && (
              <div
                data-editor-chrome="true"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onEnterHeaderFooterZone?.('header');
                }}
                className="print:hidden no-print h-3 -mt-2 mb-2 border-b border-dashed border-transparent hover:border-blue-300 text-[9px] text-transparent hover:text-blue-600 flex items-center justify-end pr-1 cursor-pointer select-none"
                style={{ WebkitTextStroke: '0px' }}
              >
                Double-click to edit Header
              </div>
            )
          )}
          {page2.showGradingTable && (
            <div className="flex justify-center">
              <table
                data-testid="word-grading-system-table"
                className={`w-[330px] ${tableFontWeightClass} font-aptos text-black ${gradingTableBorders.tableClassName}`}
                style={{
                  fontFamily: typography.bodyFont,
                  fontSize: `${typography.bodySizePx}px`,
                }}
              >
                <colgroup>
                  <col style={{ width: '58%' }} />
                  <col style={{ width: '42%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th
                      colSpan={2}
                      {...bindTemplatableEditable(
                        'page2.gradingTableTitle',
                        page2.gradingTableTitle,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            page2: { ...prev.page2, gradingTableTitle: val },
                          }))
                      )}
                      className={`${gradingTableBorders.cellClassName} px-2 py-0.5 text-center outline-none ${editableHoverClass}`}
                    >
                      {page2.gradingTableTitle}
                    </th>
                  </tr>
                  <tr>
                    <th
                      {...bindTemplatableEditable(
                        'page2.rangeColumnHeader',
                        page2.rangeColumnHeader,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            page2: { ...prev.page2, rangeColumnHeader: val },
                          }))
                      )}
                      className={`${gradingTableBorders.cellClassName} px-2 py-0.5 text-center outline-none ${editableHoverClass}`}
                    >
                      {page2.rangeColumnHeader}
                    </th>
                    <th
                      {...bindTemplatableEditable(
                        'page2.gradeColumnHeader',
                        page2.gradeColumnHeader,
                        (val) =>
                          onInlineUpdateTemplate?.((prev) => ({
                            ...prev,
                            page2: { ...prev.page2, gradeColumnHeader: val },
                          }))
                      )}
                      className={`${gradingTableBorders.cellClassName} px-2 py-0.5 text-center outline-none ${editableHoverClass}`}
                    >
                      {page2.gradeColumnHeader}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {getEffectiveGradingRows(page2).map((row) => (
                    <tr key={row.id}>
                      <td
                        {...bindTemplatableEditable(
                          `page2.gradingRow.${row.id}.range`,
                          row.range,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => {
                              const currentRows = getEffectiveGradingRows(prev.page2);
                              return {
                                ...prev,
                                page2: {
                                  ...prev.page2,
                                  customGradingRows: currentRows.map((r) =>
                                    r.id === row.id ? { ...r, range: val } : r
                                  ),
                                },
                              };
                            })
                        )}
                        className={`${gradingTableBorders.cellClassName} px-2 py-0.5 text-center outline-none ${editableHoverClass}`}
                      >
                        {row.range}
                      </td>
                      <td
                        {...bindTemplatableEditable(
                          `page2.gradingRow.${row.id}.grade`,
                          row.grade,
                          (val) =>
                            onInlineUpdateTemplate?.((prev) => {
                              const currentRows = getEffectiveGradingRows(prev.page2);
                              return {
                                ...prev,
                                page2: {
                                  ...prev.page2,
                                  customGradingRows: currentRows.map((r) =>
                                    r.id === row.id ? { ...r, grade: val } : r
                                  ),
                                },
                              };
                            })
                        )}
                        className={`${gradingTableBorders.cellClassName} px-2 py-0.5 text-center outline-none ${editableHoverClass}`}
                      >
                        {row.grade}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {page2.customNoteParagraph.trim() && (
            <p
              {...bindTemplatableEditable(
                'page2.customNoteParagraph',
                page2.customNoteParagraph,
                (val) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    page2: { ...prev.page2, customNoteParagraph: val },
                  })),
                (token, start, end) =>
                  onInlineUpdateTemplate?.((prev) => ({
                    ...prev,
                    page2: {
                      ...prev.page2,
                      customNoteParagraph: spliceTokenIntoText(
                        prev.page2.customNoteParagraph,
                        token,
                        start,
                        end
                      ).nextText,
                    },
                  }))
              )}
              className={`mt-8 text-center max-w-xl mx-auto text-black leading-snug outline-none ${editableHoverClass}`}
            >
              {focusedInlineKey === 'page2.customNoteParagraph'
                ? page2.customNoteParagraph
                : renderRichDisplayText(page2.customNoteParagraph)}
            </p>
          )}

          {renderCustomBlocksForPlacement(2, 'page2Bottom')}

          {page2.showSignatures && (
            <div
              data-testid="word-signatures-row"
              className="grid grid-cols-3 items-end w-full px-5 mt-24 text-center font-bold font-aptos text-black leading-snug"
              style={{
                fontFamily: typography.bodyFont,
                fontSize: `${typography.bodySizePx}px`,
              }}
            >
              {(
                [
                  {
                    posClass: 'justify-self-start',
                    img: page2.leftSignatureImageUrl,
                    alt: 'Left Signatory',
                    topKey: 'page2.leftSignatureTop',
                    topVal: page2.leftSignatureTop,
                    topField: 'leftSignatureTop' as const,
                    botKey: 'page2.leftSignatureBottom',
                    botVal: page2.leftSignatureBottom,
                    botField: 'leftSignatureBottom' as const,
                  },
                  {
                    posClass: 'justify-self-center',
                    img: page2.centerSignatureImageUrl,
                    alt: 'Center Signatory',
                    topKey: 'page2.centerSignatureTop',
                    topVal: page2.centerSignatureTop,
                    topField: 'centerSignatureTop' as const,
                    botKey: 'page2.centerSignatureBottom',
                    botVal: page2.centerSignatureBottom,
                    botField: 'centerSignatureBottom' as const,
                  },
                  {
                    posClass: 'justify-self-end',
                    img: page2.rightSignatureImageUrl,
                    alt: 'Right Signatory',
                    topKey: 'page2.rightSignatureTop',
                    topVal: page2.rightSignatureTop,
                    topField: 'rightSignatureTop' as const,
                    botKey: 'page2.rightSignatureBottom',
                    botVal: page2.rightSignatureBottom,
                    botField: 'rightSignatureBottom' as const,
                  },
                ]
              ).map((sig) => (
                <div key={sig.botKey} className={`${sig.posClass} text-center flex flex-col items-center`}>
                  {sig.img && (
                    <ServerAssetImg
                      src={sig.img}
                      alt={sig.alt}
                      className="h-12 max-w-[130px] object-contain mb-1.5"
                    />
                  )}
                  <div
                    {...bindTemplatableEditable(
                      sig.topKey,
                      sig.topVal,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          page2: { ...prev.page2, [sig.topField]: val },
                        }))
                    )}
                    className={`outline-none min-w-[60px] ${editableHoverClass}`}
                  >
                    {focusedInlineKey === sig.topKey ? sig.topVal : resolveText(sig.topVal)}
                  </div>
                  <div
                    {...bindTemplatableEditable(
                      sig.botKey,
                      sig.botVal,
                      (val) =>
                        onInlineUpdateTemplate?.((prev) => ({
                          ...prev,
                          page2: { ...prev.page2, [sig.botField]: val },
                        }))
                    )}
                    className={`outline-none min-w-[60px] ${editableHoverClass}`}
                  >
                    {focusedInlineKey === sig.botKey ? sig.botVal : resolveText(sig.botVal)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {renderVerificationQrBadge(2)}
          {renderPageFootnotes(2)}
          {(editingHeaderFooterZone === 'footer' ||
            pageSetup.footerText.trim() ||
            pageSetup.footerRichHtml?.trim() ||
            pageSetup.showPageNumbers) && (
            <div
              data-testid="running-footer-page-2"
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEnterHeaderFooterZone?.('footer');
              }}
              className={`mt-6 pt-2 border-t text-[11px] text-slate-600 flex items-center justify-between gap-2 ${
                editingHeaderFooterZone === 'footer'
                  ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                  : 'border-slate-200'
              }`}
            >
              {pageSetup.footerRichHtml ? (
                <div
                  className="flex-1 text-center studio-richtext-scope"
                  dangerouslySetInnerHTML={{
                    __html: resolveMailMergeRichHtml(pageSetup.footerRichHtml, tokenMap, previewMode),
                  }}
                />
              ) : (
                <div className="flex-1 text-center studio-richtext-scope">
                  {resolveText(pageSetup.footerText)}
                </div>
              )}
              {pageSetup.showPageNumbers && (
                <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                  Page 2 of {totalDocPages}
                </span>
              )}
            </div>
          )}
          </div>
        </div>
          </div>
        </div>
      )}

      {/* =========================================================
          EXTRA MULTI-PAGE DOCUMENT SHEETS (PAGE 3, PAGE 4, ...)
         ========================================================= */}
      {(pageSetup.extraPages || []).map((ep) => {
        const effectiveBorder =
          ep.pageBorderPreset && ep.pageBorderPreset !== 'inherit'
            ? ep.pageBorderPreset
            : pageSetup.pageBorderPreset;
        const epBgGrad = ep.backgroundGradient || pageSetup.pageBackgroundGradient;
        const epBgColor =
          ep.backgroundColor && ep.backgroundColor !== '#FFFFFF'
            ? ep.backgroundColor
            : pageSetup.pageBackgroundTint && pageSetup.pageBackgroundTint !== '#FFFFFF'
            ? pageSetup.pageBackgroundTint
            : '#FFFFFF';
        return (
          <div key={ep.id} className="relative w-full">
            {isInteractive && (
              <div
                data-editor-chrome="true"
                className="print:hidden no-print flex items-center justify-between text-[11px] font-medium text-slate-400 mb-1.5 select-none"
              >
                <span>
                  Page {ep.pageNumber} of {totalDocPages} · {ep.label}
                </span>
              </div>
            )}
            <div className="relative w-full">
              {showMarginGuides && isInteractive && onInlineUpdateTemplate && (
                <div className="print:hidden no-print absolute top-0 bottom-0 -left-7 flex">
                  <InteractiveLeftRuler
                    heightMm={paperDims.heightMm}
                    margins={pageSetup.margins}
                    unit={rulerUnit}
                    onChangeMargins={(nextMargins) =>
                      onInlineUpdateTemplate(
                        (prev) => ({
                          ...prev,
                          pageSetup: { ...prev.pageSetup, margins: nextMargins },
                        }),
                        { skipHistory: true }
                      )
                    }
                  />
                </div>
              )}
          <div
            data-pixel-export-page="true"
            data-testid={`word-template-report-card-page-${ep.pageNumber}`}
            className={`a4-report-card-sheet ${
              isLandscape ? 'a4-report-card-sheet-landscape' : ''
            } w-full bg-white border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)] text-black font-aptos relative ${pageOuterBorderClass}`}
            style={{
              minHeight: `${Math.max(520, paperDims.heightPx - 60)}px`,
              pageBreakBefore: 'always',
              paddingTop: `${padTopPx}px`,
              paddingRight: `${padRightPx}px`,
              paddingBottom: `${padBottomPx}px`,
              paddingLeft: `${padLeftPx}px`,
              fontFamily: typography.bodyFont,
              fontSize: `${typography.bodySizePx}px`,
              backgroundImage: epBgGrad || undefined,
              backgroundColor: epBgGrad ? undefined : epBgColor,
            }}
          >
            {renderWatermarkLayer()}
            <DecorativePageBorderOverlay
              preset={effectiveBorder}
              color={pageSetup.pageBorderColor || '#1E3A8A'}
            />
            {isInteractive && (
              <div
                data-editor-chrome="true"
                className="print:hidden no-print absolute top-2 right-3 z-30 inline-flex items-center gap-2 bg-slate-900/90 text-white px-2.5 py-1 rounded-md text-[10.5px] font-sans shadow-xs"
              >
                <span className="font-bold">{ep.label}</span>
                {onReorderExtraPage && (
                  <>
                    <button
                      type="button"
                      title="Move Page Up"
                      onClick={() => onReorderExtraPage(ep.pageNumber, 'up')}
                      className="text-slate-300 hover:text-white font-bold cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      title="Move Page Down"
                      onClick={() => onReorderExtraPage(ep.pageNumber, 'down')}
                      className="text-slate-300 hover:text-white font-bold cursor-pointer"
                    >
                      ↓
                    </button>
                  </>
                )}
                {onDuplicateExtraPage && (
                  <button
                    type="button"
                    data-testid={`duplicate-extra-page-${ep.pageNumber}`}
                    onClick={() => onDuplicateExtraPage(ep.pageNumber)}
                    className="text-blue-300 hover:text-blue-100 font-semibold cursor-pointer"
                  >
                    Duplicate
                  </button>
                )}
                {onDeleteExtraPage && (
                  <button
                    type="button"
                    onClick={() => onDeleteExtraPage(ep.pageNumber)}
                    className="text-red-300 hover:text-red-100 font-semibold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}
            {renderPageInkLayer(ep.pageNumber)}
            {renderFreeCustomBlocksForPage(ep.pageNumber)}
            {(editingHeaderFooterZone === 'header' ||
              pageSetup.headerText.trim() ||
              pageSetup.headerRichHtml?.trim()) && (
              <div
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onEnterHeaderFooterZone?.('header');
                }}
                className={`relative z-10 text-[11px] text-slate-600 mb-3 pb-1 border-b flex items-center justify-between gap-2 ${
                  editingHeaderFooterZone === 'header'
                    ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                    : 'border-slate-200'
                }`}
              >
                {pageSetup.headerRichHtml ? (
                  <div
                    className="flex-1 studio-richtext-scope"
                    dangerouslySetInnerHTML={{
                      __html: resolveMailMergeRichHtml(
                        pageSetup.headerRichHtml,
                        tokenMap,
                        previewMode
                      ),
                    }}
                  />
                ) : (
                  <div className="flex-1 studio-richtext-scope">
                    {resolveText(pageSetup.headerText)}
                  </div>
                )}
                {pageSetup.showPageNumbers && (
                  <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                    Page {ep.pageNumber} of {totalDocPages}
                  </span>
                )}
              </div>
            )}
            <div
              className="relative z-10"
              style={{
                columnCount:
                  ep.columnsCount && ep.columnsCount > 1 ? ep.columnsCount : undefined,
                columnGap: ep.columnsCount && ep.columnsCount > 1 ? '8mm' : undefined,
              }}
            >
              {renderFlowBlocksForExtraPage(ep.pageNumber)}
              {customBlocks.filter((b) => (b.pageNumber ?? b.page) === ep.pageNumber).length ===
                0 &&
                isInteractive && (
                  <div
                    data-editor-chrome="true"
                    className="print:hidden no-print my-16 mx-auto max-w-md border-2 border-dashed border-slate-300 rounded-xl p-6 text-center font-sans"
                  >
                    <div className="text-xs font-bold text-slate-700">{ep.label} (Extra Page)</div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Add text boxes, tables, charts, or pictures from the Insert tab, or move any element to this page.
                    </p>
                  </div>
                )}
            </div>
            {renderPageFootnotes(ep.pageNumber)}
            {(editingHeaderFooterZone === 'footer' ||
              pageSetup.footerText.trim() ||
              pageSetup.footerRichHtml?.trim() ||
              pageSetup.showPageNumbers) && (
              <div
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onEnterHeaderFooterZone?.('footer');
                }}
                className={`relative z-10 mt-6 pt-2 border-t text-[11px] text-slate-600 flex items-center justify-between gap-2 ${
                  editingHeaderFooterZone === 'footer'
                    ? 'border-dashed border-[#185ABD] bg-[#EFF6FC]/60 px-2 py-1 rounded-xs'
                    : 'border-slate-200'
                }`}
              >
                {pageSetup.footerRichHtml ? (
                  <div
                    className="flex-1 text-center studio-richtext-scope"
                    dangerouslySetInnerHTML={{
                      __html: resolveMailMergeRichHtml(
                        pageSetup.footerRichHtml,
                        tokenMap,
                        previewMode
                      ),
                    }}
                  />
                ) : (
                  <div className="flex-1 text-center studio-richtext-scope">
                    {resolveText(pageSetup.footerText)}
                  </div>
                )}
                {pageSetup.showPageNumbers && (
                  <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                    Page {ep.pageNumber} of {totalDocPages}
                  </span>
                )}
              </div>
            )}
          </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}, (prev, next) => {
  return (
    prev.template === next.template &&
    prev.result === next.result &&
    prev.examId === next.examId &&
    prev.examConfig === next.examConfig &&
    prev.logoFallbackSrc === next.logoFallbackSrc &&
    prev.previewMode === next.previewMode &&
    prev.selectedSection === next.selectedSection &&
    prev.canEditRemarksLink === next.canEditRemarksLink &&
    prev.inlineEditable === next.inlineEditable &&
    prev.disablePrintRoot === next.disablePrintRoot &&
    prev.isBatchStreamItem === next.isBatchStreamItem &&
    prev.showMarginGuides === next.showMarginGuides &&
    prev.allExamMarks === next.allExamMarks &&
    prev.allExamConfigs === next.allExamConfigs &&
    prev.selectedBlockIds === next.selectedBlockIds &&
    prev.selectedCellRange === next.selectedCellRange &&
    prev.activeDrawTool === next.activeDrawTool &&
    prev.drawColor === next.drawColor &&
    prev.drawStrokeWidth === next.drawStrokeWidth &&
    prev.editingHeaderFooterZone === next.editingHeaderFooterZone &&
    prev.activeViewMode === next.activeViewMode &&
    prev.showRulerStencil === next.showRulerStencil &&
    prev.inkToShapeEnabled === next.inkToShapeEnabled &&
    prev.highlightedFootnoteId === next.highlightedFootnoteId
  );
});

