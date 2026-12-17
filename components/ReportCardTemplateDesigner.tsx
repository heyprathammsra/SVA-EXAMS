'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { uploadMediaFileToServer } from '@/lib/asset-client';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import type { StudioSuiteModalTab } from '@/components/StudioQualityAndGalleryModal';
import { hydrateMustacheTokensToChips } from '@/lib/tiptap-merge-chip';
import { resilientImport } from '@/lib/resilient-dynamic';

const SchoolMediaLibraryModal = dynamic(
  () => resilientImport(() => import('@/components/SchoolMediaLibraryModal')),
  { ssr: false }
);
const StudioQualityAndGalleryModal = dynamic(
  () => resilientImport(() => import('@/components/StudioQualityAndGalleryModal')),
  { ssr: false }
);
import { computeNudgeStepMm } from '@/lib/word-table-resize-math';
import {
  computeAutoWrapWidthPx,
  isFloatingWordImageWrap,
  resolveFloatingAnchorGeometry,
  wrapModeToLegacyAlign,
} from '@/lib/word-image-wrap-drag';
import { PX_TO_MM } from '@/lib/canvas-drag-math';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Globe,
  Grid,
  GripVertical,
  Image as ImageIcon,
  Italic,
  Layers,
  Lock,
  Minus,
  Paintbrush,
  Palette,
  PanelRight,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Table as TableIcon,
  Tags,
  Trash2,
  Type,
  Underline,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  ComputedStudentResult,
  ExamConfig,
  isPtExam,
} from '@/lib/report-card-types';
import {
  applyPrePrintAutoFix,
  buildModernCleanStarterTemplate,
  MODERN_CLEAN_STARTER_GALLERY,
  type ModernCleanStarterId,
  type PrePrintAutoFixAction,
  type TemplateVersionSnapshot,
} from '@/lib/word-final-studio-suite';
import {
  applyEditorialFontPairing,
  applyModernSoftAccentTheme,
  EDITORIAL_FONT_PAIRINGS,
  MODERN_SOFT_ACCENT_THEMES,
  type EditorialFontPairingId,
  type ModernSoftAccentThemeId,
} from '@/lib/word-modern-themes';
import {
  applyGradingLegendPreset,
  applyModernLetterheadPreset,
  applyModernPageFramePreset,
  createCoScholasticTableBlock,
  createGradingLegendBlock,
  createHairlineDividerBlock,
  createModernSignatureStripBlock,
  GRADING_LEGEND_PRESETS,
  MODERN_LETTERHEAD_PRESETS,
  MODERN_PAGE_FRAME_PRESETS,
  type GradingLegendPresetId,
  type ModernLetterheadPresetId,
  type ModernPageFramePresetId,
} from '@/lib/word-report-card-studio';
import {
  alignCustomBlockOnPage,
  analyzeTemplatePrintReadiness,
  applyCustomBlockStyle,
  applyFontPairingToTemplate,
  applyThemePaletteToTemplate,
  assembleEditableScratchBlueprint,
  autoFitTemplateToOnePage,
  bringCustomBlockForward,
  buildGoogleFontCssUrl,
  CANVA_FONT_PAIRINGS,
  CANVA_THEME_PALETTES,
  CANVA_WORD_STARTER_PRESETS,
  CanvaFontPairingId,
  CanvaThemePaletteId,
  CanvaWordStarterPresetId,
  clearCustomTableCellStyles,
  createCanvaWordStarterTemplate,
  createCustomGridTableBlock,
  createOfficialSvaReportCardTemplate,
  createSmartReportCardTableBlock,
  createTrueBlankCanvasTemplate,
  CURATED_GOOGLE_WEBFONTS,
  CustomBlockStyleClipboard,
  CustomFontAsset,
  CustomSubjectTableSyncMode,
  deleteSavedCustomBlock,
  deleteTableRowAt,
  duplicateCustomBlock,
  ExamTemplateAssignmentMap,
  extractCustomBlockStyle,
  getDefaultReportCardTemplates,
  getDefaultSubjectRemark,
  getEffectiveGradingRows,
  getPaperDimensionsMm,
  insertTableRowAt,
  instantiateSavedCustomBlock,
  MAIL_MERGE_FIELD_CATALOG,
  moveCustomBlock,
  movePage1Section,
  moveTableRow,
  normalizePage1SectionOrder,
  nudgeCustomBlockMm,
  OFFICIAL_TEMPLATE_ID,
  PAPER_SIZE_SPECS,
  parseSavedCustomBlocks,
  populateCustomTableWithExamSubjects,
  PRIMARY_5_POINT_GRADING_ROWS,
  reorderCustomBlocksByIndex,
  ReportCardTemplateConfig,
  SAVED_CUSTOM_BLOCKS_STORAGE_KEY,
  SavedCustomBlockPreset,
  SCRATCH_BLUEPRINT_PRESETS,
  ScratchBlueprintId,
  sendCustomBlockBackward,
  SMART_TABLE_PRESETS,
  SmartTablePresetId,
  snapFreeBlocksWithinPageMargins,
  toggleTableMergedTopBannerRow,
  updateCustomTableCellStyle,
  upsertSavedCustomBlock,
  WordBlockHorizontalAlign,
  WordBlockLayoutMode,
  WordBlockShadow,
  WordBorderStyle,
  WordBookmarkItem,
  WordCumulativeExamTerm,
  WordCustomElementBlock,
  WordCustomStyleDefinition,
  WordIndexEntry,
  WordPage1SectionId,
  WordPaperSize,
  WordTableColumnRatioPreset,
  WordTableDensity,
  WordTextAlignment,
  WordTextWrapMode,
} from '@/lib/report-card-template';
import ResponsiveA4Stage from './ResponsiveA4Stage';
import type { Editor } from '@tiptap/react';
import {
  addDocumentPage,
  alignOrDistributeBlocks,
  applyTableRangeBorders,
  applyTableRangeVAlign,
  createWord24ShapeBlock,
  createWordChartBlock,
  createWordSmartArtBlock,
  deleteDocumentPage,
  duplicateDocumentPage,
  evaluateWordTableFormula,
  expandSelectionWithGroups,
  groupSelectedBlocks,
  mergeTableCellRange,
  normalizeCellRange,
  reorderDocumentPage,
  splitTableCell,
  TableCellRangeSelection,
  toggleTableCellDiagonalSplit,
  ungroupSelectedBlocks,
  Word24ShapePresetId,
  WordChartConfig,
  WordDrawTool,
  WordRibbonTabId,
  WordSmartArtConfig,
  WordViewMode,
} from '@/lib/studio-pro-engine';
import StudioWordRibbon from './StudioWordRibbon';
import {
  buildHtmlTableFromTsv,
  countTemplateWords,
  findAndReplaceInTemplate,
} from '@/lib/word-overlay-utils';
import type {
  WordContextMenuState,
  WordFloatingMiniToolbarState,
} from './WordDesktopOverlays';
import type { WordLinksIndexTab } from './WordAuthoringDialogs';
import type {
  ReportCardCatalogSpec,
  ReportCardRemarksOption,
} from '@/lib/report-card-catalog-50';
import {
  DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
  SCHOOL_DOCUMENT_CATEGORIES,
  type SchoolDocumentCategory,
  type SchoolDocumentRecord,
  type SchoolDocumentStarterPreset,
} from '@/lib/school-documents';

const ReportCardTemplateGalleryModal = dynamic(
  () => resilientImport(() => import('./ReportCardTemplateGalleryModal')),
  { ssr: false }
);
const WordContextMenu = dynamic(
  () => resilientImport(() => import('./WordDesktopOverlays')).then((m) => m.WordContextMenu),
  { ssr: false }
);
const WordFloatingMiniToolbar = dynamic(
  () => resilientImport(() => import('./WordDesktopOverlays')).then((m) => m.WordFloatingMiniToolbar),
  { ssr: false }
);
const WordFontAndParagraphModal = dynamic(
  () => resilientImport(() => import('./WordDesktopOverlays')).then((m) => m.WordFontAndParagraphModal),
  { ssr: false }
);
const WordBordersAndShadingModal = dynamic(
  () => resilientImport(() => import('./WordPowerDialogs')).then((m) => m.WordBordersAndShadingModal),
  { ssr: false }
);
const WordPageSetupModal = dynamic(
  () => resilientImport(() => import('./WordPowerDialogs')).then((m) => m.WordPageSetupModal),
  { ssr: false }
);
const WordInsertTableModal = dynamic(
  () => resilientImport(() => import('./WordAuthoringDialogs')).then((m) => m.WordInsertTableModal),
  { ssr: false }
);
import {
  applyWordStyleToBlock,
  buildAlphabeticalIndexBlock,
  buildTableOfFiguresBlock,
} from '@/lib/word-authoring-extras';
import {
  buildBatchClassWordDocxHtml,
  buildStandaloneHtmlDocument,
  createSvaDocumentStarterTemplate,
  createWordArtBlock,
  type SvaDocumentStarterId,
} from '@/lib/word-final-parity';
import {
  apply9PointPagePositionToBlock,
  applyRotateOrFlipToBlock,
  buildDynamicTableOfContentsLines,
  convertReportCardToWordHtml,
  createCustomConfiguredTableBlock,
  createDefaultContinuousWordHtml,
  createDocumentBreakBlock,
  filterWordCommandPalette,
  formatRomanLower,
  stepTrackedRevisionDecision,
  type Word9PointPositionAnchorId,
  type WordDocumentBreakKind,
  type WordRotateFlipAction,
} from '@/lib/word-advanced-tools';
import {
  SVA_COVER_PAGE_PRESETS,
  SVA_QUICK_PARTS_CATALOG,
  applySpellingFixToTemplate,
  createSignatureLineBlock,
  type SvaCoverPagePresetMeta,
  type WordMailMergeRule,
  type WordSpellIssue,
} from '@/lib/word-proofing-and-rules';

import {
  WordTemplateReportCardSheet,
  type DesignerSectionTarget,
  type WordTemplateReportCardSheetProps,
} from './WordTemplateReportCardSheet';

export {
  WordTemplateReportCardSheet,
  type DesignerSectionTarget,
  type WordTemplateReportCardSheetProps,
};

export interface ReportCardTemplateDesignerProps {
  templates: ReportCardTemplateConfig[];
  assignments: ExamTemplateAssignmentMap;
  selectedExam: string;
  liveExamId: string;
  examConfigs: Record<string, ExamConfig>;
  allExamMarks?: Record<string, Record<string, Record<string, number | 'AB' | null>>>;
  computedResults: ComputedStudentResult[];
  activeStudentResult: ComputedStudentResult | null | undefined;
  onSelectStudentId: (id: string) => void;
  logoFallbackSrc: string;
  onSaveTemplatesAndAssignments: (
    nextTemplates: ReportCardTemplateConfig[],
    nextAssignments: ExamTemplateAssignmentMap,
    toastMessage?: string
  ) => void;
  onPrintCurrent: () => void;
  onDownloadSinglePdf: (templateOverride?: ReportCardTemplateConfig) => void;
  onDownloadClassPdf: (templateOverride?: ReportCardTemplateConfig) => void;
  onDownloadSchoolPdf: (templateOverride?: ReportCardTemplateConfig) => void;
  onShareParentSlip?: () => void;
  onEditActiveStudent?: () => void;
  onExitDesigner: () => void;
  fullBleed?: boolean;
  onSelectExam?: (examId: string) => void;
  onOpenTemplateGallery?: () => void;
  onSignOut?: () => void;
}

export function ReportCardTemplateDesigner({
  templates,
  assignments,
  selectedExam,
  liveExamId,
  examConfigs,
  allExamMarks,
  computedResults,
  activeStudentResult,
  onSelectStudentId,
  logoFallbackSrc,
  onSaveTemplatesAndAssignments,
  onPrintCurrent,
  onDownloadSinglePdf,
  onDownloadClassPdf,
  onDownloadSchoolPdf,
  onShareParentSlip,
  onEditActiveStudent,
  onExitDesigner,
  fullBleed = false,
  onSelectExam,
  onOpenTemplateGallery,
  onSignOut,
}: ReportCardTemplateDesignerProps) {
  const effectiveTemplates = useMemo(
    () => (templates.length > 0 ? templates : getDefaultReportCardTemplates(logoFallbackSrc)),
    [templates, logoFallbackSrc]
  );

  const initialTemplateId = useMemo(() => {
    const assigned = assignments[selectedExam];
    if (assigned && assigned !== OFFICIAL_TEMPLATE_ID && effectiveTemplates.some((t) => t.id === assigned)) {
      return assigned;
    }
    const isPt = isPtExam(examConfigs[selectedExam]?.code || selectedExam);
    const matchingPreset = effectiveTemplates.find((t) =>
      isPt ? t.basedOnPreset === 'official-pt' : t.basedOnPreset === 'official-sa'
    );
    return matchingPreset?.id || effectiveTemplates[0].id;
  }, [assignments, selectedExam, effectiveTemplates, examConfigs]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(initialTemplateId);
  const [draftTemplate, setDraftTemplate] = useState<ReportCardTemplateConfig>(() => {
    const found = effectiveTemplates.find((t) => t.id === initialTemplateId) || effectiveTemplates[0];
    return JSON.parse(JSON.stringify(found));
  });

  const prevExternalSelectionKeyRef = useRef<string>(`${selectedExam}::${initialTemplateId}`);
  useEffect(() => {
    const nextKey = `${selectedExam}::${initialTemplateId}`;
    if (nextKey === prevExternalSelectionKeyRef.current) return;
    prevExternalSelectionKeyRef.current = nextKey;
    if (initialTemplateId === selectedTemplateId) return;
    const found = effectiveTemplates.find((t) => t.id === initialTemplateId);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setDraftTemplate(JSON.parse(JSON.stringify(found)));
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    if (found.pageSetup.documentFlowMode !== 'continuous-word') {
      setPreviewMode('merged');
    }
  }, [selectedExam, initialTemplateId, selectedTemplateId, effectiveTemplates]);

  const [undoStack, setUndoStack] = useState<ReportCardTemplateConfig[]>([]);
  const [redoStack, setRedoStack] = useState<ReportCardTemplateConfig[]>([]);
  const [showStarterGallery, setShowStarterGallery] = useState(false);
  const [showExamMatrixDrawer, setShowExamMatrixDrawer] = useState(false);
  const [isBatchPrintingClass, setIsBatchPrintingClass] = useState(false);

  const [inspectorTab, setInspectorTab] = useState<
    'add' | 'tables' | 'chips' | 'design' | 'edit' | 'page'
  >('add');
  const [tableGridHover, setTableGridHover] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });
  const [activeChipCategory, setActiveChipCategory] = useState<string>('ALL');
  const [showSidePanel, setShowSidePanel] = useState(false);
  const [showFileActionsMenu, setShowFileActionsMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showMergeTokensDrawer, setShowMergeTokensDrawer] = useState(false);
  const [showMediaLibraryModal, setShowMediaLibraryModal] = useState(false);
  const [qualitySuiteModalTab, setQualitySuiteModalTab] = useState<StudioSuiteModalTab | null>(
    null
  );
  const [isPrintPreviewOverlay, setIsPrintPreviewOverlay] = useState(false);

  const [selectedSection, setSelectedSection] = useState<DesignerSectionTarget>('studentTable');
  const [previewMode, setPreviewMode] = useState<'merged' | 'tags'>('merged');
  const [zoom, setZoom] = useState<'75%' | '90%' | '100%' | '115%' | '125%'>('90%');
  const [visiblePageNum, setVisiblePageNum] = useState<number>(1);
  const [showMarginGuides, setShowMarginGuides] = useState(true);
  const [draggedLayerIdx, setDraggedLayerIdx] = useState<number | null>(null);
  const [dragOverLayerIdx, setDragOverLayerIdx] = useState<number | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [activeTokenTargetField, setActiveTokenTargetField] = useState<
    'examHeading' | 'remarks' | 'beforeTables' | 'afterTables' | 'page2Note' | 'footer' | 'activeCustomBlock'
  >('remarks');
  const [copiedBlockStyle, setCopiedBlockStyle] = useState<CustomBlockStyleClipboard | null>(null);
  const [isFormatPainterLocked, setIsFormatPainterLocked] = useState(false);
  const [commandSearchQuery, setCommandSearchQuery] = useState('');
  const [showCommandSearchMenu, setShowCommandSearchMenu] = useState(false);
  const [copiedBlocksClipboard, setCopiedBlocksClipboard] = useState<WordCustomElementBlock[]>([]);
  const [activeTableCell, setActiveTableCell] = useState<{
    blockId: string;
    rowIndex: number;
    colIndex: number;
  } | null>(null);
  const [activeRibbonTab, setActiveRibbonTab] = useState<WordRibbonTabId>('home');
  const [activeRichEditor, setActiveRichEditor] = useState<Editor | null>(null);
  const [editorCanUndo, setEditorCanUndo] = useState(false);
  const [editorCanRedo, setEditorCanRedo] = useState(false);
  const [studioToast, setStudioToast] = useState<string | null>(null);
  const studioToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudgeUndoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudgeUndoCommittedRef = useRef(false);
  const copiedInlineTextRef = useRef<string>('');
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);

  const showStudioToast = useCallback((msg: string) => {
    setStudioToast(msg);
    if (studioToastTimerRef.current) clearTimeout(studioToastTimerRef.current);
    studioToastTimerRef.current = setTimeout(() => setStudioToast(null), 2400);
  }, []);

  useEffect(() => {
    if (!activeRichEditor || activeRichEditor.isDestroyed) {
      setEditorCanUndo(false);
      setEditorCanRedo(false);
      return;
    }
    const syncHistory = () => {
      if (activeRichEditor.isDestroyed) return;
      const u = activeRichEditor.can().undo();
      const r = activeRichEditor.can().redo();
      setEditorCanUndo((prev) => (prev === u ? prev : u));
      setEditorCanRedo((prev) => (prev === r ? prev : r));
    };
    syncHistory();
    activeRichEditor.on('transaction', syncHistory);
    return () => {
      activeRichEditor.off('transaction', syncHistory);
    };
  }, [activeRichEditor]);
  const [selectedCellRange, setSelectedCellRange] = useState<TableCellRangeSelection | null>(null);
  const [isExportingPixelPdf, setIsExportingPixelPdf] = useState(false);
  const [isExportingBatchPixelPdf, setIsExportingBatchPixelPdf] = useState(false);
  const [showFileBackstage, setShowFileBackstage] = useState(false);
  const [showNavigationPane, setShowNavigationPane] = useState(false);
  const [showFindReplaceBar, setShowFindReplaceBar] = useState(false);
  const [showReplaceRow, setShowReplaceRow] = useState(false);
  const [contextMenu, setContextMenu] = useState<WordContextMenuState | null>(null);
  const [fontParagraphModalTab, setFontParagraphModalTab] = useState<
    'fonts' | 'marathi-hindi' | 'paragraph' | null
  >(null);
  const [showEquationModal, setShowEquationModal] = useState(false);
  const [showReviewCommentsModal, setShowReviewCommentsModal] = useState(false);
  const [showWordCountModal, setShowWordCountModal] = useState(false);
  const [chartSmartArtModalTab, setChartSmartArtModalTab] = useState<'chart' | 'smartart' | null>(
    null
  );
  const [showPageSetupModal, setShowPageSetupModal] = useState(false);
  const [showBordersShadingModal, setShowBordersShadingModal] = useState(false);
  const [proofingModalTab, setProofingModalTab] = useState<
    'spelling' | 'thesaurus' | 'translate' | null
  >(null);
  const [hyperlinkRuleModalTab, setHyperlinkRuleModalTab] = useState<'hyperlink' | 'rule' | null>(
    null
  );
  const [showCompareBaselineModal, setShowCompareBaselineModal] = useState(false);
  const [showStylesManagerModal, setShowStylesManagerModal] = useState(false);
  const [linksIndexModalTab, setLinksIndexModalTab] = useState<WordLinksIndexTab | null>(null);
  const [showPasteSpecialModal, setShowPasteSpecialModal] = useState(false);
  const [showCustomFontUploadModal, setShowCustomFontUploadModal] = useState(false);
  const [showExcelTsvModal, setShowExcelTsvModal] = useState(false);
  const [showInsertTableModal, setShowInsertTableModal] = useState(false);
  const [showEditIndividualDocsModal, setShowEditIndividualDocsModal] = useState(false);
  const [showZoomDialog, setShowZoomDialog] = useState(false);
  const [customZoomPct, setCustomZoomPct] = useState<number | null>(85);
  const [zoomPresetLabel, setZoomPresetLabel] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [showHeaderMoreTabs, setShowHeaderMoreTabs] = useState(false);
  const [showRulerStencil, setShowRulerStencil] = useState(false);
  const [inkToShapeEnabled, setInkToShapeEnabled] = useState(false);
  const [highlightedFootnoteId, setHighlightedFootnoteId] = useState<string | null>(null);
  const [activeRevisionId, setActiveRevisionId] = useState<string | null>(null);
  const [activeCommentIdx, setActiveCommentIdx] = useState<number>(0);
  const [floatingMiniToolbar, setFloatingMiniToolbar] =
    useState<WordFloatingMiniToolbarState | null>(null);
  const [activeDrawTool, setActiveDrawTool] = useState<WordDrawTool>('select');
  const [drawColor, setDrawColor] = useState<string>('#DC2626');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(2.5);
  const [activeViewMode, setActiveViewMode] = useState<WordViewMode>('print-layout');
  const [editingHeaderFooterZone, setEditingHeaderFooterZone] = useState<
    'header' | 'footer' | null
  >(null);
  const [continuousPagination, setContinuousPagination] = useState<{
    pageCount: number;
    wordCount: number;
    charCount: number;
  }>({ pageCount: 1, wordCount: 0, charCount: 0 });
  const [showSavedDocumentsLibrary, setShowSavedDocumentsLibrary] = useState(false);
  const [savedDocuments, setSavedDocuments] = useState<SchoolDocumentRecord[]>([]);
  const [savedDocsLoading, setSavedDocsLoading] = useState(false);
  const [activeSavedDocId, setActiveSavedDocId] = useState<string | null>(null);
  const [activeSavedDocCategory, setActiveSavedDocCategory] =
    useState<SchoolDocumentCategory>('general');
  const [savingSchoolDoc, setSavingSchoolDoc] = useState(false);
  const [savedDocStatusText, setSavedDocStatusText] = useState<string>('');
  const [importingDocx, setImportingDocx] = useState(false);
  const savedDocAutosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedDocSignatureRef = useRef<string>('');

  const documentWordCount = useMemo(
    () =>
      draftTemplate.pageSetup.documentFlowMode === 'continuous-word'
        ? continuousPagination.wordCount
        : countTemplateWords(draftTemplate),
    [draftTemplate, continuousPagination.wordCount]
  );

  // Load Saved School Documents library from SQLite API
  const refreshSavedDocuments = useCallback(async () => {
    setSavedDocsLoading(true);
    try {
      const resp = await fetch('/api/documents', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = (await resp.json()) as { documents?: SchoolDocumentRecord[] };
        if (Array.isArray(data.documents)) {
          setSavedDocuments(data.documents);
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      setSavedDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSavedDocuments();
  }, [refreshSavedDocuments]);
  const [savedBlocks, setSavedBlocks] = useState<SavedCustomBlockPreset[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(SAVED_CUSTOM_BLOCKS_STORAGE_KEY);
      return parseSavedCustomBlocks(raw);
    } catch {
      return [];
    }
  });

  const handleSaveCustomBlockToLibrary = (block: WordCustomElementBlock) => {
    setSavedBlocks((prev) => {
      const next = upsertSavedCustomBlock(prev, block);
      try {
        window.localStorage.setItem(SAVED_CUSTOM_BLOCKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const handleInsertSavedCustomBlock = (preset: SavedCustomBlockPreset) => {
    const newBlock = instantiateSavedCustomBlock(preset);
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setActiveTokenTargetField('activeCustomBlock');
    setInspectorTab('edit');
  };

  const handleDeleteSavedCustomBlock = (presetId: string) => {
    setSavedBlocks((prev) => {
      const next = deleteSavedCustomBlock(prev, presetId);
      try {
        window.localStorage.setItem(SAVED_CUSTOM_BLOCKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Font importer states
  const [customGoogleFontInput, setCustomGoogleFontInput] = useState('');
  const [customStylesheetUrlInput, setCustomStylesheetUrlInput] = useState('');
  const [customStylesheetFamilyInput, setCustomStylesheetFamilyInput] = useState('');
  const [fontApplyTarget, setFontApplyTarget] = useState<'body' | 'schoolName' | 'affiliation' | 'address'>('body');

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const blockImageInputRef = useRef<HTMLInputElement | null>(null);
  const fontFileInputRef = useRef<HTMLInputElement | null>(null);
  const templateJsonInputRef = useRef<HTMLInputElement | null>(null);
  const docxImportInputRef = useRef<HTMLInputElement | null>(null);
  const focusedSheetTokenInserterRef = useRef<((token: string) => void) | null>(null);
  const stageSheetContainerRef = useRef<HTMLDivElement | null>(null);
  const paperDeskScrollRef = useRef<HTMLDivElement | null>(null);
  const headerBarRef = useRef<HTMLDivElement | null>(null);
  const batchPixelExportRef = useRef<HTMLDivElement | null>(null);

  // Auto-dismiss header dropdown menus when clicking outside or pressing Escape
  useEffect(() => {
    if (!showFileActionsMenu && !showExportMenu) {
      return;
    }
    const closeAll = () => {
      setShowFileActionsMenu(false);
      setShowExportMenu(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (headerBarRef.current && !headerBarRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showFileActionsMenu, showExportMenu]);

  const effectiveZoomPct = customZoomPct ?? (parseInt(zoom, 10) || 100);

  const applyZoomPct = useCallback(
    (rawPct: number, presetLabel: string | null = null) => {
      const clamped = Math.max(30, Math.min(250, Math.round(rawPct)));
      setCustomZoomPct(clamped);
      setZoomPresetLabel(presetLabel);
      if (clamped === 75 || clamped === 90 || clamped === 100 || clamped === 115 || clamped === 125) {
        setZoom(`${clamped}%` as '75%' | '90%' | '100%' | '115%' | '125%');
      }
    },
    []
  );

  const handleFitPage = useCallback(() => {
    const desk = paperDeskScrollRef.current;
    const dims = getPaperDimensionsMm(draftTemplate.pageSetup);
    if (!desk) {
      applyZoomPct(65, 'Fit');
      return;
    }
    const availH = Math.max(260, desk.clientHeight - (showMarginGuides ? 52 : 28));
    const availW = Math.max(320, desk.clientWidth - (showMarginGuides ? 96 : 48));
    const pct = Math.floor(Math.min(availH / dims.heightPx, availW / dims.widthPx) * 100);
    applyZoomPct(Math.max(35, Math.min(180, pct)), 'Fit');
  }, [applyZoomPct, draftTemplate.pageSetup, showMarginGuides]);

  const handleFitWidth = useCallback(() => {
    const desk = paperDeskScrollRef.current;
    const dims = getPaperDimensionsMm(draftTemplate.pageSetup);
    if (!desk) {
      applyZoomPct(100, 'Width');
      return;
    }
    const availW = Math.max(320, desk.clientWidth - (showMarginGuides ? 104 : 56));
    const pct = Math.floor((availW / dims.widthPx) * 100);
    applyZoomPct(Math.max(40, Math.min(200, pct)), 'Width');
  }, [applyZoomPct, draftTemplate.pageSetup, showMarginGuides]);

  // Smooth Ctrl+Wheel / Trackpad Pinch Zoom directly on the document canvas
  useEffect(() => {
    const desk = paperDeskScrollRef.current;
    if (!desk) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      setCustomZoomPct((prev) => {
        const base = prev ?? (parseInt(zoom, 10) || 100);
        return Math.max(30, Math.min(250, Math.round((base + delta) / 5) * 5));
      });
      setZoomPresetLabel(null);
    };
    desk.addEventListener('wheel', onWheel, { passive: false });
    return () => desk.removeEventListener('wheel', onWheel);
  }, [zoom]);

  const pushUndoSnapshot = () => {
    setDraftTemplate((curr) => {
      const snapshot = JSON.parse(JSON.stringify(curr)) as ReportCardTemplateConfig;
      setUndoStack((hist) => [...hist.slice(-24), snapshot]);
      setRedoStack([]);
      return curr;
    });
  };

  const updateDraft = (
    updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig,
    options?: { skipHistory?: boolean }
  ) => {
    setDraftTemplate((prev) => {
      if (prev.pageSetup.restrictEditingMode === 'read-only') {
        const candidate = updater(prev);
        if (candidate.pageSetup.restrictEditingMode === 'read-only') {
          return prev;
        }
      }
      if (!options?.skipHistory) {
        const snapshot = JSON.parse(JSON.stringify(prev)) as ReportCardTemplateConfig;
        setUndoStack((hist) => [...hist.slice(-24), snapshot]);
        setRedoStack([]);
      }
      const next = updater(prev);
      if (prev.pageSetup.trackChangesEnabled && !options?.skipHistory) {
        const revEntry = {
          id: `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          type: 'format' as const,
          author: 'SVA Faculty',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          summary: `Edited ${selectedSection.startsWith('block:') ? 'Document Block' : selectedSection}`,
          targetSection: selectedSection,
          status: 'pending' as const,
        };
        return {
          ...next,
          pageSetup: {
            ...next.pageSetup,
            trackedRevisions: [...(next.pageSetup.trackedRevisions || []).slice(-39), revEntry],
          },
          updatedAt: Date.now(),
        };
      }
      return { ...next, updatedAt: Date.now() };
    });
    setHasUnsavedChanges(true);
  };

  // Detect highlighted text selection inside Report Card blocks (not ContinuousWordEditor, which has its own integrated bar)
  useEffect(() => {
    const onMouseUp = () => {
      if (typeof window === 'undefined') return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setFloatingMiniToolbar(null);
        return;
      }
      const text = sel.toString().trim();
      if (!text) {
        setFloatingMiniToolbar(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const anchorNode = range.commonAncestorContainer;
      const anchorEl =
        anchorNode.nodeType === Node.ELEMENT_NODE
          ? (anchorNode as HTMLElement)
          : anchorNode.parentElement;
      if (anchorEl?.closest('.word-continuous-editor')) {
        setFloatingMiniToolbar(null);
        return;
      }
      const containerEl = stageSheetContainerRef.current;
      if (!containerEl || !containerEl.contains(anchorNode)) {
        setFloatingMiniToolbar(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setFloatingMiniToolbar(null);
        return;
      }
      setFloatingMiniToolbar({
        x: Math.max(16, Math.round(rect.left + rect.width / 2 - 170)),
        y: Math.max(210, Math.round(rect.top)),
        selectedText: text.slice(0, 120),
      });
    };
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setFloatingMiniToolbar(null);
      }
    };
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  const handleUndo = () => {
    if (
      draftTemplate.pageSetup.documentFlowMode === 'continuous-word' &&
      activeRichEditor &&
      !activeRichEditor.isDestroyed &&
      activeRichEditor.can().undo()
    ) {
      activeRichEditor.chain().focus().undo().run();
      return;
    }
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((hist) => hist.slice(0, -1));
    setRedoStack((future) => [...future, JSON.parse(JSON.stringify(draftTemplate))]);
    setDraftTemplate(previous);
    setHasUnsavedChanges(true);
  };

  const handleRedo = () => {
    if (
      draftTemplate.pageSetup.documentFlowMode === 'continuous-word' &&
      activeRichEditor &&
      !activeRichEditor.isDestroyed &&
      activeRichEditor.can().redo()
    ) {
      activeRichEditor.chain().focus().redo().run();
      return;
    }
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((future) => future.slice(0, -1));
    setUndoStack((hist) => [...hist, JSON.parse(JSON.stringify(draftTemplate))]);
    setDraftTemplate(next);
    setHasUnsavedChanges(true);
  };

  const onDesignerKeyDownRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onDesignerKeyDownRef.current = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (copiedBlockStyle || isFormatPainterLocked) {
        setCopiedBlockStyle(null);
        setIsFormatPainterLocked(false);
        return;
      }
    }
    const key = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 'f') {
      e.preventDefault();
      setFontParagraphModalTab('fonts');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === 'p') {
      e.preventDefault();
      handleVectorPrint();
      return;
    }
    if (e.altKey && e.shiftKey && key === 'f') {
      e.preventDefault();
      setFocusMode((v) => !v);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      applyZoomPct(effectiveZoomPct + 10, null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      applyZoomPct(effectiveZoomPct - 10, null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '0') {
      e.preventDefault();
      applyZoomPct(100, null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === 's') {
      e.preventDefault();
      handleSaveTemplate(false);
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    if (key === 'z' && !e.shiftKey) {
      if (undoStack.length > 0) {
        e.preventDefault();
        handleUndo();
      }
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      if (redoStack.length > 0) {
        e.preventDefault();
        handleRedo();
      }
    } else if (key === 'g' && !e.shiftKey && selectedBlockIds.length >= 2) {
      e.preventDefault();
      updateDraft((prev) => {
        const res = groupSelectedBlocks(prev.customBlocks || [], selectedBlockIds);
        return { ...prev, customBlocks: res.blocks };
      });
    } else if (key === 'g' && e.shiftKey && selectedBlockIds.length >= 1) {
      e.preventDefault();
      updateDraft((prev) => ({
        ...prev,
        customBlocks: ungroupSelectedBlocks(prev.customBlocks || [], selectedBlockIds),
      }));
    } else if (selectedSection.startsWith('block:') && (key === 'b' || key === 'i' || key === 'u')) {
      e.preventDefault();
      const blkId = selectedSection.replace('block:', '');
      updateDraft((prev) => ({
        ...prev,
        customBlocks: (prev.customBlocks || []).map((b) =>
          b.id === blkId
            ? {
                ...b,
                bold: key === 'b' ? !b.bold : b.bold,
                italic: key === 'i' ? !b.italic : b.italic,
                underline: key === 'u' ? !b.underline : b.underline,
              }
            : b
        ),
      }));
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => onDesignerKeyDownRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build dynamic font options list (Official SVA + Curated Canva/Word Google WebFonts + Imported Fonts)
  const availableFontOptions = useMemo(() => {
    const baseOptions = [
      {
        label: 'Aptos (Official SVA Body)',
        value: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
      },
      {
        label: 'Rockwell Extra Bold (Official SVA Title)',
        value: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
      },
      {
        label: 'Montserrat (Official SVA Affiliation)',
        value: "'Montserrat', 'Aptos', 'Calibri', sans-serif",
      },
      {
        label: 'Calibri (Official SVA Address)',
        value: "'Calibri', 'Aptos', sans-serif",
      },
      {
        label: 'Times New Roman (Classic Serif)',
        value: "'Times New Roman', Times, serif",
      },
      {
        label: 'Georgia (Editorial Serif)',
        value: "'Georgia', serif",
      },
      {
        label: 'Arial (Clean Sans)',
        value: "'Arial', Helvetica, sans-serif",
      },
      {
        label: 'Courier New (Typewriter Mono)',
        value: "'Courier New', Courier, monospace",
      },
    ];

    const existingFamilies = new Set<string>(
      (draftTemplate.customFonts || [])
        .map((f) => String(f?.familyName || '').toLowerCase())
        .filter(Boolean)
    );

    const curatedOptions = CURATED_GOOGLE_WEBFONTS.filter(
      (gf) => gf?.familyName && !existingFamilies.has(gf.familyName.toLowerCase())
    ).map((gf) => ({
      label: `${gf.familyName} (${gf.category})`,
      value: gf.fontStack || `'${gf.familyName}', 'Aptos', sans-serif`,
      googleFamily: gf.familyName,
    }));

    const importedOptions = (draftTemplate.customFonts || [])
      .filter((f) => Boolean(f?.familyName))
      .map((f) => ({
        label: `${f.familyName} (${
          f.sourceType === 'upload'
            ? 'Uploaded Font'
            : f.sourceType === 'stylesheet'
            ? 'Custom WebFont'
            : 'Google WebFont'
        })`,
        value: `'${f.familyName}', ${f.fallbackStack || 'sans-serif'}`,
      }));

    const seenValues = new Set<string>();
    return [...baseOptions, ...importedOptions, ...curatedOptions].filter((opt) => {
      if (seenValues.has(opt.value)) return false;
      seenValues.add(opt.value);
      return true;
    });
  }, [draftTemplate.customFonts]);

  const applyFontStackToTarget = (
    fontStack: string,
    target: 'body' | 'schoolName' | 'affiliation' | 'address' = fontApplyTarget
  ) => {
    updateDraft((prev) => {
      const nextTypo = { ...prev.typography };
      if (target === 'schoolName') {
        nextTypo.schoolNameFont = fontStack;
      } else if (target === 'affiliation') {
        nextTypo.affiliationFont = fontStack;
      } else if (target === 'address') {
        nextTypo.addressFont = fontStack;
      } else {
        nextTypo.bodyFont = fontStack;
      }
      return { ...prev, typography: nextTypo };
    });
  };

  const handleImportGoogleFont = (familyNameRaw: string, applyImmediately = true) => {
    const familyName = familyNameRaw.trim();
    if (!familyName) return;
    const cssUrl = buildGoogleFontCssUrl(familyName);
    const fontAsset: CustomFontAsset = {
      id: `gfont-${familyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      familyName,
      sourceType: 'google',
      cssUrl,
      fallbackStack: "'Aptos', sans-serif",
    };

    updateDraft((prev) => {
      const existing = prev.customFonts || [];
      const filtered = existing.filter(
        (f) => String(f?.familyName || '').toLowerCase() !== familyName.toLowerCase()
      );
      const nextFonts = [...filtered, fontAsset];
      const fontStack = `'${familyName}', 'Aptos', sans-serif`;
      const nextTypo = { ...prev.typography };
      if (applyImmediately) {
        if (fontApplyTarget === 'schoolName') nextTypo.schoolNameFont = fontStack;
        else if (fontApplyTarget === 'affiliation') nextTypo.affiliationFont = fontStack;
        else if (fontApplyTarget === 'address') nextTypo.addressFont = fontStack;
        else nextTypo.bodyFont = fontStack;
      }
      return {
        ...prev,
        customFonts: nextFonts,
        typography: nextTypo,
      };
    });
    setCustomGoogleFontInput('');
  };

  const handleImportCustomStylesheetFont = () => {
    const url = customStylesheetUrlInput.trim();
    const familyName = customStylesheetFamilyInput.trim();
    if (!url || !familyName) return;
    const fontAsset: CustomFontAsset = {
      id: `cssfont-${Date.now().toString(36)}`,
      familyName,
      sourceType: 'stylesheet',
      cssUrl: url,
      fallbackStack: 'sans-serif',
    };
    updateDraft((prev) => ({
      ...prev,
      customFonts: [...(prev.customFonts || []), fontAsset],
    }));
    applyFontStackToTarget(`'${familyName}', sans-serif`, fontApplyTarget);
    setCustomStylesheetUrlInput('');
    setCustomStylesheetFamilyInput('');
  };

  const handleLocalFontFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'ttf';
    const format: CustomFontAsset['format'] =
      ext === 'woff2'
        ? 'woff2'
        : ext === 'woff'
        ? 'woff'
        : ext === 'otf'
        ? 'opentype'
        : 'truetype';
    const cleanFamily = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();

    void uploadMediaFileToServer(file, 'custom-font', file.name).then((uploadedUrl) => {
      if (!uploadedUrl) return;
      const fontAsset: CustomFontAsset = {
        id: `upfont-${Date.now().toString(36)}`,
        familyName: cleanFamily || 'UploadedFont',
        sourceType: 'upload',
        dataUrl: uploadedUrl,
        format,
        fallbackStack: 'sans-serif',
      };
      updateDraft((prev) => ({
        ...prev,
        customFonts: [...(prev.customFonts || []), fontAsset],
      }));
      applyFontStackToTarget(`'${fontAsset.familyName}', sans-serif`, fontApplyTarget);
    });
  };

  const isDraftCompletelyBlank =
    draftTemplate.schoolHeader.visible === false &&
    draftTemplate.titleBlock.visible === false &&
    !draftTemplate.studentTable.visible &&
    !draftTemplate.subjectsTable.visible &&
    !draftTemplate.summaryAndRemarks.showSummaryTable &&
    !draftTemplate.summaryAndRemarks.showRemarksTable &&
    (draftTemplate.customBlocks?.length || 0) === 0;

  const isContinuousWordMode =
    draftTemplate.pageSetup.documentFlowMode === 'continuous-word' ||
    (draftTemplate.pageSetup.documentFlowMode !== 'report-card' && isDraftCompletelyBlank);

  const escapeWordHtml = (raw: string): string =>
    String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const convertBlockToWordHtml = (block: WordCustomElementBlock): string => {
    if (block.kind === 'divider') {
      if (block.breakKind) {
        return '<hr data-word-page-break="true" /><p></p>';
      }
      return '<hr /><p></p>';
    }
    if (block.kind === 'table' && block.tableRows && block.tableRows.length > 0) {
      const titleHtml = block.title ? `<h3>${escapeWordHtml(block.title)}</h3>` : '';
      const bStyle =
        block.borderStyle === 'double' ||
        block.borderStyle === 'dashed' ||
        block.borderStyle === 'none'
          ? ` data-border-style="${block.borderStyle}"`
          : '';
      const rowsHtml = block.tableRows
        .map((r, rIdx) => {
          const tag = rIdx === 0 ? 'th' : 'td';
          const cellsHtml = r.cells
            .map((cell) => `<${tag}><p>${escapeWordHtml(cell)}</p></${tag}>`)
            .join('');
          return `<tr>${cellsHtml}</tr>`;
        })
        .join('');
      return `${titleHtml}<table${bStyle}><tbody>${rowsHtml}</tbody></table><p></p>`;
    }
    if (block.hyperlinkUrl) {
      const label = block.contentTemplate || block.title || block.hyperlinkUrl;
      return `<p><a href="${escapeWordHtml(block.hyperlinkUrl)}">${escapeWordHtml(label)}</a></p>`;
    }
    if (block.richHtml) {
      const titleHtml = block.title ? `<h3>${escapeWordHtml(block.title)}</h3>` : '';
      return `${titleHtml}${block.richHtml}<p></p>`;
    }
    const titleHtml = block.title
      ? block.kind === 'banner'
        ? `<h2>${escapeWordHtml(block.title)}</h2>`
        : `<h3>${escapeWordHtml(block.title)}</h3>`
      : '';
    const lines = (block.contentTemplate || '')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => `<p>${escapeWordHtml(l)}</p>`)
      .join('');
    if (block.kind === 'banner') {
      return `<blockquote>${titleHtml}${lines || '<p></p>'}</blockquote><p></p>`;
    }
    return `${titleHtml}${lines || '<p></p>'}`;
  };

  const insertHtmlIntoContinuousWord = (
    htmlSnippet: string,
    options?: { prepend?: boolean }
  ) => {
    if (!options?.prepend && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor
        .chain()
        .focus()
        .insertContent(hydrateMustacheTokensToChips(htmlSnippet))
        .run();
      return;
    }
    updateDraft((prev) => {
      const base =
        prev.pageSetup.continuousDocumentHtml ||
        createDefaultContinuousWordHtml(prev.schoolHeader.schoolName);
      const nextHtml = options?.prepend ? `${htmlSnippet}${base}` : `${base}${htmlSnippet}`;
      return {
        ...prev,
        pageSetup: {
          ...prev.pageSetup,
          documentFlowMode: 'continuous-word',
          continuousDocumentHtml: nextHtml,
        },
      };
    });
  };

  const handleToggleDocumentFlowMode = (nextMode: 'report-card' | 'continuous-word') => {
    setFloatingMiniToolbar(null);
    if (nextMode === 'continuous-word') {
      updateDraft((prev) => {
        const existingHtml = prev.pageSetup.continuousDocumentHtml?.trim();
        const prevIsBlank =
          prev.schoolHeader.visible === false &&
          prev.titleBlock.visible === false &&
          !prev.studentTable.visible &&
          !prev.subjectsTable.visible &&
          !prev.summaryAndRemarks.showSummaryTable &&
          !prev.summaryAndRemarks.showRemarksTable &&
          (prev.customBlocks?.length || 0) === 0;
        const subjectSeed = (previewResult?.subjectDetails || []).map((sd) => ({
          name: sd.name,
          maxMarks: sd.maxMarks,
          obtained: sd.obtained ?? '—',
          grade: sd.grade,
          remark: getDefaultSubjectRemark(sd.obtained, sd.maxMarks),
        }));
        const resolvedHtml =
          existingHtml ||
          (prevIsBlank ? '<p></p>' : convertReportCardToWordHtml(prev, subjectSeed));
        return {
          ...prev,
          pageSetup: {
            ...prev.pageSetup,
            documentFlowMode: 'continuous-word',
            continuousDocumentHtml: resolvedHtml,
          },
        };
      });
      setSelectedSection('pageSetup');
      setSelectedBlockIds([]);
      return;
    }

    setPreviewMode('merged');
    updateDraft((prev) => {
      const allSectionsHidden =
        prev.schoolHeader.visible === false &&
        prev.titleBlock.visible === false &&
        !prev.studentTable.visible &&
        !prev.subjectsTable.visible &&
        !prev.summaryAndRemarks.showSummaryTable &&
        !prev.summaryAndRemarks.showRemarksTable;
      return {
        ...prev,
        ...(allSectionsHidden
          ? {
              schoolHeader: { ...prev.schoolHeader, visible: true },
              titleBlock: { ...prev.titleBlock, visible: true },
              studentTable: { ...prev.studentTable, visible: true },
              subjectsTable: { ...prev.subjectsTable, visible: true },
              summaryAndRemarks: {
                ...prev.summaryAndRemarks,
                showSummaryTable: true,
                showRemarksTable: true,
              },
            }
          : {}),
        pageSetup: {
          ...prev.pageSetup,
          documentFlowMode: 'report-card',
        },
      };
    });
  };

  const handleStartBlankWordDocument = () => {
    const created = createTrueBlankCanvasTemplate({
      paperSize: draftTemplate.pageSetup.paperSize || 'A4',
      orientation: draftTemplate.pageSetup.orientation || 'portrait',
      logoUrl: logoFallbackSrc,
    });
    const wordDoc: ReportCardTemplateConfig = {
      ...created,
      name: `Blank Word Doc (${(created.pageSetup.paperSize || 'A4').toUpperCase()})`,
      pageSetup: {
        ...created.pageSetup,
        documentFlowMode: 'continuous-word',
        continuousDocumentHtml: '<p></p>',
        margins: { topMm: 20, rightMm: 20, bottomMm: 20, leftMm: 20 },
      },
    };
    const nextTemplates = [...effectiveTemplates, wordDoc];
    setSelectedTemplateId(wordDoc.id);
    setDraftTemplate(wordDoc);
    setPreviewMode('tags');
    setShowSidePanel(false);
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    setShowStarterGallery(false);
    setActiveRibbonTab('home');
    onSaveTemplatesAndAssignments(
      nextTemplates,
      assignments,
      `Created blank continuous Word document: "${wordDoc.name}"`
    );
  };

  const handleInsertAssetImageOnCanvas = (
    assetUrl: string,
    title?: string,
    dropCoords?: { xMm: number; yMm: number }
  ) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor
        .chain()
        .focus()
        .setImage({ src: assetUrl, alt: title || 'School Media Image' })
        .run();
      setActiveRibbonTab('picture');
      showStudioToast('Inserted image from School Media Library');
      return;
    }

    const newId = `blk-${Date.now().toString(36)}`;
    const xMm = dropCoords ? dropCoords.xMm : 26;
    const yMm = dropCoords ? dropCoords.yMm : 58;
    const newBlock: WordCustomElementBlock = {
      id: newId,
      kind: 'image',
      page: 1,
      placement: 'afterRemarksTable',
      title: title ? title.replace(/\.[^.]+$/, '') : 'Image',
      layoutMode: 'free',
      xMm,
      yMm,
      widthPercent: 28,
      alignment: 'center',
      imageUrl: assetUrl,
      imageHeightPx: 92,
      contentTemplate: title ? title.replace(/\.[^.]+$/, '') : '',
      borderStyle: 'none',
      wrapMode: 'in-front-of-text',
      zIndex: 25,
    };

    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newId}`);
    setSelectedBlockIds([newId]);
    setActiveRibbonTab('picture');
    showStudioToast('Placed draggable image on page — drag anywhere or resize corners');
  };

  const handleDropImageFileOnPage = async (file: File, xMm: number, yMm: number) => {
    try {
      showStudioToast(`Uploading ${file.name} to School Server…`);
      const uploadedUrl = await uploadMediaFileToServer(file, 'document-image');
      handleInsertAssetImageOnCanvas(uploadedUrl, file.name, { xMm, yMm });
    } catch {
      showStudioToast('Could not upload dropped image to School Server');
    }
  };

  const handleAddCanvaBlock = (kind: WordCustomElementBlock['kind']) => {
    if (isContinuousWordMode) {
      if (kind === 'image') {
        blockImageInputRef.current?.click();
        return;
      }
      if (kind === 'photo') {
        const photoSrc = draftTemplate.schoolHeader.logoUrl || logoFallbackSrc;
        if (activeRichEditor && !activeRichEditor.isDestroyed && photoSrc) {
          activeRichEditor
            .chain()
            .focus()
            .setImage({ src: photoSrc, alt: 'School Logo / Photo' })
            .run();
          setActiveRibbonTab('picture');
          showStudioToast('Inserted photo — click it to resize, wrap, or replace');
          return;
        }
        blockImageInputRef.current?.click();
        return;
      }
      if (kind === 'qr') {
        insertHtmlIntoContinuousWord(
          `<p><strong>Verification Code:</strong> <code>{{Verification_Code}}</code> · Student: {{Student_Name}} ({{Roll_No}})</p>`
        );
        showStudioToast('Inserted verification block');
        return;
      }
      if (kind === 'table' && activeRichEditor && !activeRichEditor.isDestroyed) {
        activeRichEditor.chain().focus().insertTable({ rows: 4, cols: 3, withHeaderRow: true }).run();
        setActiveRibbonTab('table');
        return;
      }
      if (kind === 'divider' && activeRichEditor && !activeRichEditor.isDestroyed) {
        activeRichEditor.chain().focus().setHorizontalRule().run();
        return;
      }
      if ((kind === 'text' || kind === 'banner') && activeRichEditor && !activeRichEditor.isDestroyed) {
        activeRichEditor
          .chain()
          .focus()
          .insertContent(
            kind === 'banner'
              ? '<blockquote><h2>ACADEMIC ACHIEVEMENT</h2><p>Awarded to {{Student_Name}} ({{Class_Section}}) with {{Percentage}}%.</p></blockquote><p></p>'
              : '<blockquote><p><strong>Note:</strong> Type your callout text here…</p></blockquote><p></p>'
          )
          .run();
        return;
      }
    }
    const newId = `blk-${Date.now().toString(36)}`;
    const newBlock: WordCustomElementBlock =
      kind === 'table'
        ? {
            id: newId,
            kind: 'table',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'CO-SCHOLASTIC / ACTIVITY ASSESSMENT',
            contentTemplate: '',
            borderStyle: 'double',
            alignment: 'center',
            bold: true,
            backgroundColor: '#FFFFFF',
            tableRows: [
              { id: 'r1', cells: ['ACTIVITY / AREA', 'PARTICIPATION / GRADE', 'REMARKS'] },
              { id: 'r2', cells: ['Work Education & Discipline', '{{Grade}}', 'Very Good'] },
              { id: 'r3', cells: ['House ({{House}}) & Sports', 'Active', 'Commendable'] },
            ],
          }
        : kind === 'banner'
        ? {
            id: newId,
            kind: 'banner',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'ACADEMIC ACHIEVEMENT CERTIFICATE NOTE',
            contentTemplate:
              'Awarded to {{Student_Name}} of {{Class_Section}} ({{House}} House) with {{Percentage}}% ({{Grade}}).',
            borderStyle: 'double',
            alignment: 'center',
            bold: true,
            backgroundColor: '#F8FAFC',
          }
        : kind === 'divider'
        ? {
            id: newId,
            kind: 'divider',
            page: 1,
            placement: 'afterRemarksTable',
            title: '',
            contentTemplate: '',
            borderStyle: 'double',
          }
        : kind === 'image'
        ? {
            id: newId,
            kind: 'image',
            page: 1,
            placement: 'afterRemarksTable',
            title: '',
            contentTemplate: '',
            borderStyle: 'none',
            alignment: 'center',
            bold: true,
            backgroundColor: '#FFFFFF',
            paddingSize: 'compact',
            imageHeightPx: 92,
            widthPercent: 34,
            layoutMode: 'free',
            wrapMode: 'in-front-of-text',
            xMm: 24,
            yMm: 52,
            zIndex: 35,
          }
        : kind === 'photo'
        ? {
            id: newId,
            kind: 'photo',
            page: 1,
            placement: 'beforeStudentTable',
            title: '{{Student_Name}}',
            contentTemplate: '',
            borderStyle: 'single',
            borderColor: '#334155',
            borderRadiusPx: 6,
            alignment: 'center',
            bold: true,
            backgroundColor: '#F8FAFC',
            paddingSize: 'compact',
            imageHeightPx: 96,
            widthPercent: 28,
            layoutMode: 'free',
            wrapMode: 'in-front-of-text',
            xMm: 158,
            yMm: 16,
            zIndex: 35,
          }
        : kind === 'qr'
        ? {
            id: newId,
            kind: 'qr',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'Scan to Verify · {{Verification_Code}}',
            contentTemplate: '',
            borderStyle: 'single',
            borderColor: '#94A3B8',
            borderRadiusPx: 6,
            alignment: 'center',
            bold: false,
            backgroundColor: '#FFFFFF',
            paddingSize: 'compact',
            imageHeightPx: 72,
            widthPercent: 28,
            layoutMode: 'free',
            wrapMode: 'in-front-of-text',
            xMm: 156,
            yMm: 242,
            zIndex: 35,
          }
        : {
            id: newId,
            kind: 'text',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'Text Box',
            contentTemplate:
              'Student {{Student_Name}} (Roll No. {{Roll_No}}, House: {{House}}) recorded {{Attendance}} attendance during {{Exam_Heading}}.',
            borderStyle: 'single',
            borderColor: '#CBD5E1',
            alignment: 'left',
            bold: false,
            backgroundColor: '#FFFFFF',
            widthPercent: 56,
            layoutMode: 'free',
            wrapMode: 'in-front-of-text',
            xMm: 22,
            yMm: 54,
            zIndex: 35,
          };

    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newId}`);
    setSelectedBlockIds([newId]);
    setActiveTokenTargetField('activeCustomBlock');
    if (kind === 'image' || kind === 'photo' || kind === 'qr') {
      setActiveRibbonTab('picture');
    } else if (kind === 'table') {
      setActiveRibbonTab('table');
    }
  };

  const handleRibbonFontChange = (fontVal: string) => {
    const matchedCurated = CURATED_GOOGLE_WEBFONTS.find(
      (wf) =>
        wf.fontStack === fontVal ||
        `'${wf.familyName}', sans-serif` === fontVal ||
        fontVal.includes(`'${wf.familyName}'`)
    );
    updateDraft((prev) => {
      let nextCustomFonts = prev.customFonts || [];
      if (
        matchedCurated &&
        !nextCustomFonts.some(
          (f) => String(f?.familyName || '').toLowerCase() === matchedCurated.familyName.toLowerCase()
        )
      ) {
        const autoAsset: CustomFontAsset = {
          id: `gfont-${matchedCurated.familyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          familyName: matchedCurated.familyName,
          sourceType: 'google',
          cssUrl: matchedCurated.cssUrl || buildGoogleFontCssUrl(matchedCurated.familyName),
          fallbackStack: matchedCurated.fontStack || `'${matchedCurated.familyName}', sans-serif`,
        };
        nextCustomFonts = [...nextCustomFonts, autoAsset];
      }

      if (selectedCustomBlock) {
        return {
          ...prev,
          customFonts: nextCustomFonts,
          customBlocks: (prev.customBlocks || []).map((b) =>
            b.id === selectedCustomBlock.id ? { ...b, fontFamily: fontVal } : b
          ),
        };
      }
      if (selectedSection === 'header') {
        return {
          ...prev,
          customFonts: nextCustomFonts,
          typography: { ...prev.typography, schoolNameFont: fontVal },
        };
      }
      return {
        ...prev,
        customFonts: nextCustomFonts,
        typography: { ...prev.typography, bodyFont: fontVal },
      };
    });
  };

  const handleCreateTextBlockAtPoint = (xMm: number, yMm: number) => {
    const newId = `blk-${Date.now().toString(36)}`;
    const newBlock: WordCustomElementBlock = {
      id: newId,
      kind: 'text',
      page: 1,
      placement: 'beforeStudentTable',
      title: 'Click to edit heading...',
      contentTemplate: 'Type text or click a Data Chip (e.g. {{Student_Name}}, {{Percentage}}%)',
      borderStyle: 'none',
      alignment: 'left',
      bold: false,
      backgroundColor: '#FFFFFF',
      paddingSize: 'compact',
      layoutMode: 'free',
      xMm,
      yMm,
      widthPercent: 65,
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newId}`);
    setActiveTokenTargetField('activeCustomBlock');
  };

  const handleAddCanvaPresetBlock = (
    preset:
      | 'signatureStrip'
      | 'houseMeritCard'
      | 'coScholasticTable'
      | 'studentProfileGrid'
      | 'attendanceHealthGrid'
  ) => {
    const newId = `block-${Date.now().toString(36)}`;
    const newBlock: WordCustomElementBlock =
      preset === 'signatureStrip'
        ? {
            id: newId,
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
            paddingSize: 'normal',
            tableRows: [
              {
                id: `${newId}-sig-1`,
                cells: [
                  'Signature of Class Teacher',
                  'Signature of Principal with Seal',
                  'Signature of Parent / Guardian',
                ],
              },
              {
                id: `${newId}-sig-2`,
                cells: [
                  'Date: _______________',
                  'Session: {{Academic_Session}}',
                  'Result: {{Result_Status}}',
                ],
              },
            ],
          }
        : preset === 'coScholasticTable'
        ? {
            id: `cbse-coscholastic-${Date.now().toString(36)}`,
            kind: 'table',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'PART II: CO-SCHOLASTIC AREAS & DISCIPLINE (3-POINT / 5-POINT SCALE)',
            contentTemplate: '',
            fontSizePx: 12.5,
            textColor: '#0F172A',
            backgroundColor: '#F8FAFC',
            borderStyle: 'double',
            alignment: 'left',
            bold: true,
            paddingSize: 'compact',
            tableRows: [
              {
                id: `${newId}-cs-head`,
                cells: ['CO-SCHOLASTIC ACTIVITY AREA', 'GRADE', 'TEACHER OBSERVATION'],
              },
              {
                id: `${newId}-cs-1`,
                cells: ['Work Education / Pre-Vocational Skills', '{{CoScholastic_WorkEd}}', 'Regular & Sincere'],
              },
              {
                id: `${newId}-cs-2`,
                cells: ['Art Education (Visual & Performing Arts)', '{{CoScholastic_Art}}', 'Creative Expression'],
              },
              {
                id: `${newId}-cs-3`,
                cells: ['Health & Physical Education / {{House}} Sports', '{{CoScholastic_PE}}', 'Active Team Spirit'],
              },
              {
                id: `${newId}-cs-4`,
                cells: ['Discipline, Values & School Conduct', '{{CoScholastic_Discipline}}', 'Well-Mannered'],
              },
            ],
          }
        : preset === 'studentProfileGrid'
        ? {
            id: newId,
            kind: 'table',
            page: 1,
            placement: 'beforeStudentTable',
            title: 'STUDENT PARTICULARS',
            contentTemplate: '',
            fontSizePx: 13,
            textColor: '#0F172A',
            backgroundColor: '#F8FAFC',
            borderStyle: 'double',
            alignment: 'left',
            bold: true,
            paddingSize: 'compact',
            tableRows: [
              {
                id: `${newId}-sp-1`,
                cells: [
                  'Student Name: {{Student_Name}}',
                  'Roll No: {{Roll_No}}',
                  'Class & Sec: {{Class_Section}}',
                ],
              },
              {
                id: `${newId}-sp-2`,
                cells: [
                  'Father: {{Father_Name}}',
                  'Mother: {{Mother_Name}}',
                  'DOB: {{DOB}}',
                ],
              },
              {
                id: `${newId}-sp-3`,
                cells: [
                  'House: {{House}}',
                  'Attendance: {{Attendance}}',
                  'Height/Weight: {{Height}} / {{Weight}}',
                ],
              },
            ],
          }
        : preset === 'attendanceHealthGrid'
        ? {
            id: newId,
            kind: 'table',
            page: 1,
            placement: 'afterRemarksTable',
            title: 'ATTENDANCE, HEALTH & PROMOTION SUMMARY',
            contentTemplate: '',
            fontSizePx: 12.5,
            textColor: '#0F172A',
            backgroundColor: '#EFF6FF',
            borderStyle: 'double',
            alignment: 'center',
            bold: true,
            paddingSize: 'compact',
            tableRows: [
              {
                id: `${newId}-ah-1`,
                cells: ['ATTENDANCE', 'HEIGHT / WEIGHT', 'HOUSE', 'PROMOTION STATUS'],
              },
              {
                id: `${newId}-ah-2`,
                cells: [
                  '{{Attendance}}',
                  '{{Height}} · {{Weight}}',
                  '{{House}}',
                  '{{Promotion_Status}}',
                ],
              },
            ],
          }
        : {
            id: newId,
            kind: 'banner',
            page: 1,
            placement: 'afterRemarksTable',
            title: '{{House}} HOUSE · MERIT & CONDUCT RECORD',
            contentTemplate:
              '{{Student_Name}} ({{Class_Section}} · Roll {{Roll_No}}) · Attendance: {{Attendance}} · Overall Grade: {{Grade}}',
            fontSizePx: 13,
            textColor: '#1E3A8A',
            backgroundColor: '#EFF6FF',
            borderStyle: 'double',
            alignment: 'center',
            bold: true,
            paddingSize: 'normal',
          };

    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(newBlock));
      if (newBlock.kind === 'table') {
        setActiveRibbonTab('table');
      }
      return;
    }

    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setActiveTokenTargetField('activeCustomBlock');
  };

  const handleAddCustomTableRowById = (blockId: string) => {
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((b) => {
        if (b.id !== blockId || b.kind !== 'table') return b;
        const rows = b.tableRows || [{ id: 'r1', cells: ['Column 1', 'Column 2'] }];
        const colCount = rows[0]?.cells.length || 2;
        return {
          ...b,
          tableRows: [
            ...rows,
            {
              id: `r-${Date.now().toString(36)}`,
              cells: Array.from({ length: colCount }, (_, i) =>
                i === 0 ? `Item ${rows.length}` : '-'
              ),
            },
          ],
        };
      }),
    }));
  };

  const handleAddCustomTableColById = (blockId: string) => {
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((b) => {
        if (b.id !== blockId || b.kind !== 'table') return b;
        const rows = b.tableRows || [{ id: 'r1', cells: ['Column 1', 'Column 2'] }];
        return {
          ...b,
          tableRows: rows.map((r, rIdx) => ({
            ...r,
            cells: [
              ...r.cells,
              rIdx === 0 ? `COLUMN ${r.cells.length + 1}` : '-',
            ],
          })),
        };
      }),
    }));
  };

  const handleApplyThemePalette = (paletteId: CanvaThemePaletteId) => {
    updateDraft((prev) => applyThemePaletteToTemplate(prev, paletteId));
  };

  const handleApplyFontPairing = (pairingId: CanvaFontPairingId) => {
    updateDraft((prev) => applyFontPairingToTemplate(prev, pairingId));
  };

  const handleApplyModernTheme = (themeId: ModernSoftAccentThemeId) => {
    const theme = MODERN_SOFT_ACCENT_THEMES.find((t) => t.id === themeId);
    updateDraft((prev) => applyModernSoftAccentTheme(prev, themeId));
    if (theme) {
      showStudioToast(`Applied ${theme.name} soft-accent theme`);
    }
  };

  const handleApplyEditorialFontPairing = (pairingId: EditorialFontPairingId) => {
    const pairing = EDITORIAL_FONT_PAIRINGS.find((p) => p.id === pairingId);
    updateDraft((prev) => applyEditorialFontPairing(prev, pairingId));
    if (pairing) {
      showStudioToast(`Applied ${pairing.name} typography (${pairing.previewLabel})`);
    }
  };

  const handleApplyLetterheadPreset = (presetId: ModernLetterheadPresetId) => {
    const preset = MODERN_LETTERHEAD_PRESETS.find((p) => p.id === presetId);
    updateDraft((prev) => applyModernLetterheadPreset(prev, presetId));
    if (preset) {
      showStudioToast(`Applied "${preset.name}" school letterhead layout`);
    }
  };

  const handleApplyPageFramePreset = (presetId: ModernPageFramePresetId) => {
    const preset = MODERN_PAGE_FRAME_PRESETS.find((p) => p.id === presetId);
    updateDraft((prev) => applyModernPageFramePreset(prev, presetId));
    if (preset) {
      showStudioToast(`Applied "${preset.name}" page frame`);
    }
  };

  const handleApplyGradingLegendPreset = (presetId: GradingLegendPresetId) => {
    const preset = GRADING_LEGEND_PRESETS.find((p) => p.id === presetId);
    updateDraft((prev) => applyGradingLegendPreset(prev, presetId));
    if (preset) {
      showStudioToast(`Updated grading scale to ${preset.name}`);
    }
  };

  const handleInsertAcademicBlock = (
    kind: 'co-scholastic' | 'signature-strip' | 'grading-legend' | 'hairline-divider'
  ) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      if (kind === 'co-scholastic') {
        activeRichEditor
          .chain()
          .focus()
          .insertContent(
            `<table data-border-style="soft-grid"><tbody><tr><th><strong>Co-Scholastic Area &amp; Discipline</strong></th><th><strong>Grade</strong></th></tr><tr><td>Work Education</td><td><span data-merge-token="CoScholastic_WorkEd">{{CoScholastic_WorkEd}}</span></td></tr><tr><td>Art Education</td><td><span data-merge-token="CoScholastic_Art">{{CoScholastic_Art}}</span></td></tr><tr><td>Health &amp; Physical Education</td><td><span data-merge-token="CoScholastic_PE">{{CoScholastic_PE}}</span></td></tr><tr><td>Discipline</td><td><span data-merge-token="CoScholastic_Discipline">{{CoScholastic_Discipline}}</span></td></tr></tbody></table><p></p>`
          )
          .run();
        showStudioToast('Inserted Co-Scholastic & Discipline table');
        return;
      }
      if (kind === 'signature-strip') {
        activeRichEditor
          .chain()
          .focus()
          .insertContent(
            `<table data-border-style="none"><tbody><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td style="text-align:center;border-top:1px solid #94A3B8"><strong>Class Teacher</strong></td><td style="text-align:center;border-top:1px solid #94A3B8"><strong>Parent / Guardian</strong></td><td style="text-align:center;border-top:1px solid #94A3B8"><strong>Principal</strong></td></tr></tbody></table><p></p>`
          )
          .run();
        showStudioToast('Inserted 3-column signature strip');
        return;
      }
      if (kind === 'grading-legend') {
        activeRichEditor
          .chain()
          .focus()
          .insertContent(
            `<table data-border-style="soft-grid"><tbody><tr><th><strong>91–100</strong></th><th><strong>81–90</strong></th><th><strong>71–80</strong></th><th><strong>61–70</strong></th><th><strong>51–60</strong></th><th><strong>41–50</strong></th><th><strong>33–40</strong></th><th><strong>&lt;33</strong></th></tr><tr><td>A1</td><td>A2</td><td>B1</td><td>B2</td><td>C1</td><td>C2</td><td>D</td><td>E</td></tr></tbody></table><p></p>`
          )
          .run();
        showStudioToast('Inserted CBSE 8-Point Grading Scale legend');
        return;
      }
      activeRichEditor.chain().focus().setHorizontalRule().run();
      showStudioToast('Inserted hairline section divider');
      return;
    }

    const wash = draftTemplate.subjectsTable.headerShading || '#EEF2FF';
    const accent = draftTemplate.typography.schoolNameColor || '#3730A3';
    const newBlock =
      kind === 'co-scholastic'
        ? createCoScholasticTableBlock(1, wash, accent)
        : kind === 'signature-strip'
        ? createModernSignatureStripBlock(1, '3-col-academic', '#94A3B8')
        : kind === 'grading-legend'
        ? createGradingLegendBlock(1, 'cbse-8-point', wash, accent)
        : createHairlineDividerBlock(1, 'accent-rule', accent);

    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    showStudioToast(`Inserted ${newBlock.title}`);
  };

  const handleMovePage1Section = (
    sectionId: WordPage1SectionId,
    direction: 'up' | 'down'
  ) => {
    updateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        sectionOrder: movePage1Section(prev.pageSetup.sectionOrder, sectionId, direction),
      },
    }));
  };

  const selectedCustomBlock = useMemo(() => {
    if (!selectedSection || !selectedSection.startsWith('block:')) return null;
    const blockId = selectedSection.replace('block:', '');
    return (draftTemplate.customBlocks || []).find((b) => b.id === blockId) || null;
  }, [selectedSection, draftTemplate.customBlocks]);

  const updateSelectedCustomBlock = (
    patcher: (blk: WordCustomElementBlock) => WordCustomElementBlock
  ) => {
    if (!selectedCustomBlock) return;
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((b) =>
        b.id === selectedCustomBlock.id ? patcher(b) : b
      ),
    }));
  };

  const handleBlockImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      if (file.size > 6_000_000) {
        e.target.value = '';
        return;
      }
      e.target.value = '';
      void uploadMediaFileToServer(file, 'document-image', file.name || 'document-image.png').then(
        (assetUrl) => {
          if (assetUrl && activeRichEditor && !activeRichEditor.isDestroyed) {
            activeRichEditor
              .chain()
              .focus()
              .setImage({ src: assetUrl, alt: file.name || 'Inserted picture' })
              .run();
          }
        }
      );
      return;
    }

    const targetBlockId = selectedCustomBlock?.id;
    if (!targetBlockId) return;
    if (file.size > 6_000_000) {
      e.target.value = '';
      return;
    }
    e.target.value = '';
    void uploadMediaFileToServer(file, 'document-image', file.name || 'block-image.png').then(
      (assetUrl) => {
        if (assetUrl) {
          updateDraft((prev) => ({
            ...prev,
            customBlocks: (prev.customBlocks || []).map((b) =>
              b.id === targetBlockId ? { ...b, imageUrl: assetUrl } : b
            ),
          }));
        }
      }
    );
  };

  const handleDeleteCustomBlock = (blockId: string) => {
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).filter((b) => b.id !== blockId),
    }));
    setSelectedSection('studentTable');
  };

  const handleMoveCustomBlock = (blockId: string, direction: 'up' | 'down') => {
    updateDraft((prev) => ({
      ...prev,
      customBlocks: moveCustomBlock(prev.customBlocks || [], blockId, direction),
    }));
  };

  const handleDuplicateCustomBlock = (blockId: string) => {
    let createdId: string | null = null;
    updateDraft((prev) => {
      const res = duplicateCustomBlock(prev.customBlocks || [], blockId);
      createdId = res.newBlockId;
      return {
        ...prev,
        customBlocks: res.blocks,
      };
    });
    if (createdId) {
      setSelectedSection(`block:${createdId}`);
    }
  };

  const handleCreateFromStarterGallery = (presetId: CanvaWordStarterPresetId) => {
    const created = createCanvaWordStarterTemplate({
      presetId,
      logoUrl: logoFallbackSrc,
    });
    const nextTemplates = [...effectiveTemplates, created];
    setSelectedTemplateId(created.id);
    setDraftTemplate(created);
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    setShowStarterGallery(false);
    onSaveTemplatesAndAssignments(
      nextTemplates,
      assignments,
      `Created new report card design: "${created.name}"`
    );
  };

  const handleApplyCatalogTemplateInDesigner = async (
    spec: ReportCardCatalogSpec,
    remarksOption: ReportCardRemarksOption
  ) => {
    const { createCatalogReportCardTemplate } = await import('@/lib/report-card-catalog-50');
    const created = createCatalogReportCardTemplate(spec.id, {
      ...remarksOption,
      logoUrl: logoFallbackSrc,
    });
    const nextTemplates = [...effectiveTemplates, created];
    const nextAssignments: ExamTemplateAssignmentMap = {
      ...assignments,
      [selectedExam]: created.id,
    };
    setSelectedTemplateId(created.id);
    setDraftTemplate(created);
    setPreviewMode('merged');
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    setShowStarterGallery(false);
    onSaveTemplatesAndAssignments(
      nextTemplates,
      nextAssignments,
      `Applied "${created.name}" to ${selectedExam}`
    );
  };

  const handleStartTrueBlankCanvas = () => {
    const baseBlank = createTrueBlankCanvasTemplate({
      paperSize: draftTemplate.pageSetup.paperSize || 'A4',
      orientation: draftTemplate.pageSetup.orientation || 'portrait',
      logoUrl: logoFallbackSrc,
    });
    const created: ReportCardTemplateConfig = {
      ...baseBlank,
      pageSetup: {
        ...baseBlank.pageSetup,
        documentFlowMode: 'report-card',
        margins: { topMm: 14, rightMm: 14, bottomMm: 14, leftMm: 14 },
      },
    };
    const nextTemplates = [...effectiveTemplates, created];
    setSelectedTemplateId(created.id);
    setDraftTemplate(created);
    setPreviewMode('tags');
    setShowSidePanel(false);
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    setShowStarterGallery(false);
    setActiveRibbonTab('home');
    onSaveTemplatesAndAssignments(
      nextTemplates,
      assignments,
      `Started true empty white ${created.pageSetup.paperSize || 'A4'} sheet: "${created.name}"`
    );
  };

  const handleAssembleScratchBlueprint = (blueprintId: ScratchBlueprintId) => {
    const assembled = assembleEditableScratchBlueprint({
      blueprintId,
      paperSize: draftTemplate.pageSetup.paperSize || 'A4',
      orientation: draftTemplate.pageSetup.orientation || 'portrait',
      logoUrl: logoFallbackSrc,
    });
    updateDraft((prev) => ({
      ...assembled,
      id: prev.id,
      name: prev.name.startsWith('Blank ') ? assembled.name : prev.name,
    }));
    const firstBlockId = assembled.customBlocks?.[0]?.id;
    if (firstBlockId) {
      setSelectedSection(`block:${firstBlockId}`);
    }
  };

  const handleInsertCustomGridTable = (rows: number, cols: number) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor
        .chain()
        .focus()
        .insertTable({
          rows: Math.max(1, rows),
          cols: Math.max(1, cols),
          withHeaderRow: true,
        })
        .run();
      setActiveRibbonTab('table');
      return;
    }
    const newBlock = createCustomGridTableBlock({
      rows,
      cols,
      placement: 'afterRemarksTable',
      borderStyle: 'double',
    });
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setActiveTokenTargetField('activeCustomBlock');
  };

  const handleInsertSmartTablePreset = (presetId: SmartTablePresetId) => {
    const newBlock = createSmartReportCardTableBlock({
      presetId,
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
    });
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(newBlock));
      setActiveRibbonTab('table');
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setActiveTokenTargetField('activeCustomBlock');
  };

  const handleInsertSideBySidePair = () => {
    const leftBlock = createSmartReportCardTableBlock({
      presetId: 'attendance-health-card',
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
    });
    const rightBlock = createSmartReportCardTableBlock({
      presetId: 'house-merit-card',
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
    });
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(
        `${convertBlockToWordHtml(leftBlock)}${convertBlockToWordHtml(rightBlock)}`
      );
      setActiveRibbonTab('table');
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), leftBlock, rightBlock],
    }));
    setSelectedSection(`block:${leftBlock.id}`);
    setActiveTokenTargetField('activeCustomBlock');
  };

  const handleApplyWrapModeToSelection = (mode: WordTextWrapMode) => {
    if (
      isContinuousWordMode &&
      activeRichEditor &&
      !activeRichEditor.isDestroyed &&
      activeRichEditor.isActive('image')
    ) {
      const imgAttrs = activeRichEditor.getAttributes('image');
      const pmEl = activeRichEditor.view.dom as HTMLElement | null;
      const pmWidth = pmEl?.offsetWidth || 640;
      const currentW = typeof imgAttrs.width === 'number' ? imgAttrs.width : null;
      const nextWidth = computeAutoWrapWidthPx(currentW, pmWidth, mode);
      const nextAttrs: Record<string, unknown> = {
        wrapMode: mode,
        align: wrapModeToLegacyAlign(mode),
      };
      if (nextWidth !== null) {
        nextAttrs.width = nextWidth;
      }
      if (isFloatingWordImageWrap(mode)) {
        if (typeof imgAttrs.posX !== 'number' || typeof imgAttrs.posY !== 'number') {
          const selectedWrapEl = pmEl?.querySelector(
            '[data-word-image-wrapper="true"][data-selected="true"]'
          ) as HTMLElement | null;
          if (pmEl && selectedWrapEl) {
            const geo = resolveFloatingAnchorGeometry(selectedWrapEl, pmEl);
            nextAttrs.posX = geo.initialPosX;
            nextAttrs.posY = geo.initialPosY;
          } else {
            nextAttrs.posX = 24;
            nextAttrs.posY = 24;
          }
        }
      }
      const sel = activeRichEditor.state.selection as {
        from: number;
        node?: { type?: { name?: string } };
      };
      const nodePos = sel.node?.type?.name === 'image' ? sel.from : null;
      const chain = activeRichEditor.chain().focus().updateAttributes('image', nextAttrs);
      if (nodePos !== null) {
        chain.setNodeSelection(nodePos);
      }
      chain.run();
      return;
    }
    const isFreeWrap = mode === 'behind-text' || mode === 'in-front-of-text';
    if (selectedSection === 'logo') {
      updateDraft((prev) => ({
        ...prev,
        schoolHeader: {
          ...prev.schoolHeader,
          logoWrapMode: mode,
          ...(isFreeWrap ? {} : { logoXMm: undefined, logoYMm: undefined }),
        },
      }));
      return;
    }

    const ids = new Set(
      selectedBlockIds.length > 0
        ? selectedBlockIds
        : selectedCustomBlock
        ? [selectedCustomBlock.id]
        : []
    );
    if (ids.size === 0) return;

    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((b) =>
        ids.has(b.id)
          ? {
              ...b,
              wrapMode: mode,
              layoutMode: isFreeWrap ? 'free' : 'flow',
              widthPercent:
                mode === 'square-left' || mode === 'square-right'
                  ? Math.min(b.widthPercent || 42, 48)
                  : b.widthPercent,
              zIndex:
                mode === 'behind-text'
                  ? 1
                  : mode === 'in-front-of-text'
                  ? Math.max(25, b.zIndex ?? 35)
                  : b.zIndex,
              xMm: b.xMm ?? prev.pageSetup.margins.leftMm ?? 12,
              yMm: b.yMm ?? 42,
            }
          : b
      ),
    }));
  };

  const handleCopySelection = () => {
    if (activeRichEditor && !activeRichEditor.isDestroyed) {
      const { from, to } = activeRichEditor.state.selection;
      if (to > from) {
        const selectedText = activeRichEditor.state.doc.textBetween(from, to, '\n');
        if (selectedText) {
          copiedInlineTextRef.current = selectedText;
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(selectedText).catch(() => {});
          }
          showStudioToast('Copied selection');
        }
        return;
      }
    }
    const activeSelection = typeof window !== 'undefined' ? window.getSelection()?.toString() || '' : '';
    if (activeSelection.trim().length > 0) {
      copiedInlineTextRef.current = activeSelection;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(activeSelection).catch(() => {});
      }
      showStudioToast('Copied selection');
      return;
    }

    if (selectedSection === 'logo') {
      const logoClone: WordCustomElementBlock = {
        id: `logo-clip-${Date.now().toString(36)}`,
        kind: 'image',
        page: 1,
        placement: 'afterRemarksTable',
        title: '',
        contentTemplate: '',
        imageUrl: draftTemplate.schoolHeader.logoUrl || logoFallbackSrc,
        imageHeightPx: draftTemplate.schoolHeader.logoSizePx || 66,
        borderStyle: 'none',
        alignment: 'center',
        backgroundColor: '#FFFFFF',
        paddingSize: 'compact',
        widthPercent: 24,
        layoutMode: 'free',
        wrapMode: draftTemplate.schoolHeader.logoWrapMode || 'in-front-of-text',
        xMm: draftTemplate.schoolHeader.logoXMm ?? 18,
        yMm: draftTemplate.schoolHeader.logoYMm ?? 18,
        zIndex: 35,
      };
      setCopiedBlocksClipboard([logoClone]);
      return;
    }

    const ids = new Set(
      selectedBlockIds.length > 0
        ? selectedBlockIds
        : selectedCustomBlock
        ? [selectedCustomBlock.id]
        : []
    );
    const toCopy = (draftTemplate.customBlocks || []).filter((b) => ids.has(b.id));
    if (toCopy.length > 0) {
      const cloned = JSON.parse(JSON.stringify(toCopy)) as WordCustomElementBlock[];
      setCopiedBlocksClipboard(cloned);
      const plainSummary = cloned
        .map((b) => [b.title, b.contentTemplate].filter(Boolean).join('\n'))
        .filter(Boolean)
        .join('\n\n');
      if (plainSummary && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(plainSummary).catch(() => {});
      }
    }
  };

  const handleCutSelection = () => {
    if (activeRichEditor && !activeRichEditor.isDestroyed) {
      const { from, to } = activeRichEditor.state.selection;
      if (to > from) {
        handleCopySelection();
        activeRichEditor.chain().focus().deleteSelection().run();
        return;
      }
    }
    const activeSelection = typeof window !== 'undefined' ? window.getSelection()?.toString() || '' : '';
    if (activeSelection.trim().length > 0 && activeRichEditor) {
      handleCopySelection();
      activeRichEditor.chain().focus().deleteSelection().run();
      return;
    }

    if (selectedSection === 'logo') {
      handleCopySelection();
      updateDraft((prev) => ({
        ...prev,
        schoolHeader: { ...prev.schoolHeader, showLogo: false },
      }));
      setSelectedSection('header');
      return;
    }

    const ids = new Set(
      selectedBlockIds.length > 0
        ? selectedBlockIds
        : selectedCustomBlock
        ? [selectedCustomBlock.id]
        : []
    );
    if (ids.size === 0) return;

    handleCopySelection();
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).filter((b) => !ids.has(b.id) || b.locked),
    }));
    setSelectedBlockIds([]);
    setSelectedSection('header');
  };

  const handlePasteSelection = async (
    externalText?: string,
    externalImageDataUrl?: string
  ) => {
    const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    if (externalImageDataUrl) {
      if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
        activeRichEditor
          .chain()
          .focus()
          .setImage({ src: externalImageDataUrl, alt: 'Pasted picture' })
          .run();
        setActiveRibbonTab('picture');
        return;
      }
      const imgBlock: WordCustomElementBlock = {
        id: `paste-img-${uid}`,
        kind: 'image',
        page: 1,
        placement: 'afterRemarksTable',
        title: '',
        contentTemplate: '',
        imageUrl: externalImageDataUrl,
        imageHeightPx: 110,
        borderStyle: 'none',
        alignment: 'center',
        backgroundColor: '#FFFFFF',
        paddingSize: 'compact',
        widthPercent: 36,
        layoutMode: 'free',
        wrapMode: 'in-front-of-text',
        xMm: 26,
        yMm: 54,
        zIndex: 35,
      };
      updateDraft((prev) => ({
        ...prev,
        customBlocks: [...(prev.customBlocks || []), imgBlock],
      }));
      setSelectedBlockIds([imgBlock.id]);
      setSelectedSection(`block:${imgBlock.id}`);
      setActiveRibbonTab('picture');
      return;
    }

    const pastePlainTextAsBlock = (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) return false;
      if (isContinuousWordMode) {
        const tsvHtml = trimmed.includes('\t') ? buildHtmlTableFromTsv(trimmed) : null;
        if (tsvHtml) {
          insertHtmlIntoContinuousWord(`${tsvHtml}<p></p>`);
          setActiveRibbonTab('table');
          return true;
        }
        const paragraphsHtml = trimmed
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0)
          .map((l) => `<p>${escapeWordHtml(l)}</p>`)
          .join('');
        insertHtmlIntoContinuousWord(paragraphsHtml || `<p>${escapeWordHtml(trimmed)}</p>`);
        return true;
      }
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const isTsvTable = lines.length >= 2 && lines.some((l) => l.includes('\t'));

      if (isTsvTable) {
        const parsedRows = lines.map((line) => line.split('\t').map((c) => c.trim()));
        const maxCols = Math.max(2, ...parsedRows.map((r) => r.length));
        const tableBlock: WordCustomElementBlock = {
          id: `paste-tbl-${uid}`,
          kind: 'table',
          page: 1,
          placement: 'afterRemarksTable',
          title: '',
          contentTemplate: '',
          borderStyle: 'single',
          borderColor: '#1E293B',
          alignment: 'left',
          bold: false,
          backgroundColor: '#FFFFFF',
          widthPercent: 100,
          layoutMode: 'flow',
          wrapMode: 'top-bottom',
          tableRows: parsedRows.map((cells, rIdx) => ({
            id: `pr-${uid}-${rIdx}`,
            cells: Array.from({ length: maxCols }, (_, cIdx) => cells[cIdx] || ''),
          })),
        };
        updateDraft((prev) => ({
          ...prev,
          customBlocks: [...(prev.customBlocks || []), tableBlock],
        }));
        setSelectedBlockIds([tableBlock.id]);
        setSelectedSection(`block:${tableBlock.id}`);
        setActiveRibbonTab('table');
        return true;
      }

      const textBlock: WordCustomElementBlock = {
        id: `paste-txt-${uid}`,
        kind: 'text',
        page: 1,
        placement: 'afterRemarksTable',
        title: '',
        contentTemplate: trimmed,
        borderStyle: 'single',
        borderColor: '#CBD5E1',
        alignment: 'left',
        bold: false,
        backgroundColor: '#FFFFFF',
        widthPercent: 60,
        layoutMode: 'free',
        wrapMode: 'in-front-of-text',
        xMm: 24,
        yMm: 58,
        zIndex: 35,
      };
      updateDraft((prev) => ({
        ...prev,
        customBlocks: [...(prev.customBlocks || []), textBlock],
      }));
      setSelectedBlockIds([textBlock.id]);
      setSelectedSection(`block:${textBlock.id}`);
      return true;
    };

    if (typeof externalText === 'string' && externalText.trim().length > 0) {
      pastePlainTextAsBlock(externalText);
      return;
    }

    if (copiedBlocksClipboard.length > 0) {
      const pasted = copiedBlocksClipboard.map((b, idx) => ({
        ...JSON.parse(JSON.stringify(b)),
        id: `paste-${uid}-${idx}`,
        xMm: typeof b.xMm === 'number' ? Math.min(180, b.xMm + 6) : 24 + idx * 4,
        yMm: typeof b.yMm === 'number' ? Math.min(265, b.yMm + 6) : 52 + idx * 4,
        groupId: b.groupId ? `${b.groupId}-p-${uid}` : undefined,
      })) as WordCustomElementBlock[];
      updateDraft((prev) => ({
        ...prev,
        customBlocks: [...(prev.customBlocks || []), ...pasted],
      }));
      setSelectedBlockIds(pasted.map((p) => p.id));
      if (pasted[0]) {
        setSelectedSection(`block:${pasted[0].id}`);
        if (pasted[0].kind === 'image' || pasted[0].kind === 'photo' || pasted[0].kind === 'qr') {
          setActiveRibbonTab('picture');
        }
      }
      return;
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const osText = await navigator.clipboard.readText();
        if (osText && osText.trim()) {
          if (activeRichEditor && (activeRichEditor.isFocused || isContinuousWordMode)) {
            pastePlainTextAsBlock(osText);
          } else {
            pastePlainTextAsBlock(osText);
          }
          return;
        }
      }
    } catch {
      // Browser denied clipboard permission; fall back to internal session clipboard below
    }

    if (copiedInlineTextRef.current && copiedInlineTextRef.current.trim()) {
      pastePlainTextAsBlock(copiedInlineTextRef.current);
      showStudioToast('Pasted');
    }
  };

  // Global OS Clipboard Paste Listener (handles screenshots, images, Excel tables, external text)
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable ||
            target.closest('[contenteditable="true"], .ProseMirror'))
      );

      // When typing inside a rich text editor or ProseMirror, let Tiptap's own handlePaste process images/TSV/HTML
      if (isEditingText) return;

      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void uploadMediaFileToServer(file, 'document-image', file.name || 'pasted-image.png').then(
                (assetUrl) => {
                  if (assetUrl) {
                    handlePasteSelection(undefined, assetUrl);
                  }
                }
              );
              return;
            }
          }
        }
      }

      const textData = e.clipboardData?.getData('text/plain') || '';
      if (textData.trim().length > 0) {
        e.preventDefault();
        handlePasteSelection(textData);
      } else if (copiedBlocksClipboard.length > 0) {
        e.preventDefault();
        handlePasteSelection();
      }
    };

    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  });

  // Standard MS Word Keyboard Shortcuts when not typing inside an editable field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const lowerKey = (e.key || '').toLowerCase();

      if (e.key === 'Escape' && contextMenu) {
        e.preventDefault();
        setContextMenu(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'z' && !e.shiftKey) {
        if (!isEditingText && undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && lowerKey === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && lowerKey === 'z')
      ) {
        if (!isEditingText && redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'x' && !isEditingText) {
        if (selectedSection === 'logo' || selectedBlockIds.length > 0 || selectedCustomBlock) {
          e.preventDefault();
          handleCutSelection();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'c' && !isEditingText) {
        if (selectedSection === 'logo' || selectedBlockIds.length > 0 || selectedCustomBlock) {
          e.preventDefault();
          handleCopySelection();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'v' && !isEditingText) {
        if (copiedBlocksClipboard.length > 0) {
          e.preventDefault();
          handlePasteSelection();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'g' && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) {
          handleUngroupSelected();
        } else if (selectedBlockIds.length >= 2) {
          handleGroupSelected();
        }
        return;
      }

      if (e.key === 'Escape' && isPrintPreviewOverlay) {
        e.preventDefault();
        setIsPrintPreviewOverlay(false);
        return;
      }

      if (isEditingText) return;

      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !selectedCustomBlock &&
        selectedSection !== 'logo' &&
        selectedSection !== 'studentPhoto' &&
        computedResults.length > 1
      ) {
        e.preventDefault();
        const curIdx = Math.max(
          0,
          computedResults.findIndex((r) => r.student.id === previewResult?.student.id)
        );
        const nextIdx =
          e.key === 'ArrowRight'
            ? (curIdx + 1) % computedResults.length
            : (curIdx - 1 + computedResults.length) % computedResults.length;
        const target = computedResults[nextIdx];
        if (target) {
          onSelectStudentId(target.student.id);
          showStudioToast(
            `Roll ${target.student.rollNo} · ${target.student.name} (${nextIdx + 1}/${computedResults.length})`
          );
        }
        return;
      }

      const commitCoalescedNudgeUndo = () => {
        if (!nudgeUndoCommittedRef.current) {
          pushUndoSnapshot();
          nudgeUndoCommittedRef.current = true;
        }
        if (nudgeUndoTimerRef.current) clearTimeout(nudgeUndoTimerRef.current);
        nudgeUndoTimerRef.current = setTimeout(() => {
          nudgeUndoCommittedRef.current = false;
        }, 650);
      };

      if (selectedSection === 'logo') {
        if (e.key === 'Escape') {
          e.preventDefault();
          setSelectedSection('header');
          return;
        }
        if (draftTemplate.schoolHeader.logoLocked) return;
        if (
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown'
        ) {
          e.preventDefault();
          const stepMm = computeNudgeStepMm({ shiftKey: e.shiftKey, altKey: e.altKey });
          const dx = e.key === 'ArrowLeft' ? -stepMm : e.key === 'ArrowRight' ? stepMm : 0;
          const dy = e.key === 'ArrowUp' ? -stepMm : e.key === 'ArrowDown' ? stepMm : 0;
          commitCoalescedNudgeUndo();
          updateDraft(
            (prev) => {
              const dims = getPaperDimensionsMm(prev.pageSetup);
              return {
                ...prev,
                schoolHeader: {
                  ...prev.schoolHeader,
                  logoXMm: Math.max(
                    0,
                    Math.min(
                      dims.widthMm - 10,
                      Math.round(((prev.schoolHeader.logoXMm ?? 12) + dx) * 4) / 4
                    )
                  ),
                  logoYMm: Math.max(
                    0,
                    Math.min(
                      dims.heightMm - 10,
                      Math.round(((prev.schoolHeader.logoYMm ?? 10) + dy) * 4) / 4
                    )
                  ),
                },
              };
            },
            { skipHistory: true }
          );
          return;
        }
      }

      if (selectedSection === 'studentPhoto') {
        if (e.key === 'Escape') {
          e.preventDefault();
          setSelectedSection('header');
          return;
        }
        if (draftTemplate.schoolHeader.studentPhotoLocked) return;
        if (
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown'
        ) {
          e.preventDefault();
          const stepMm = computeNudgeStepMm({ shiftKey: e.shiftKey, altKey: e.altKey });
          const dx = e.key === 'ArrowLeft' ? -stepMm : e.key === 'ArrowRight' ? stepMm : 0;
          const dy = e.key === 'ArrowUp' ? -stepMm : e.key === 'ArrowDown' ? stepMm : 0;
          commitCoalescedNudgeUndo();
          updateDraft(
            (prev) => {
              const dims = getPaperDimensionsMm(prev.pageSetup);
              const photoWmm = (prev.schoolHeader.studentPhotoWidthPx ?? 70) * PX_TO_MM;
              const photoHmm = (prev.schoolHeader.studentPhotoHeightPx ?? 82) * PX_TO_MM;
              const defaultX = Math.max(
                0,
                dims.widthMm - (prev.pageSetup.margins.rightMm ?? 12) - photoWmm
              );
              const defaultY = prev.pageSetup.margins.topMm ?? 10;
              return {
                ...prev,
                schoolHeader: {
                  ...prev.schoolHeader,
                  studentPhotoXMm: Math.max(
                    0,
                    Math.min(
                      dims.widthMm - photoWmm,
                      Math.round(((prev.schoolHeader.studentPhotoXMm ?? defaultX) + dx) * 4) / 4
                    )
                  ),
                  studentPhotoYMm: Math.max(
                    0,
                    Math.min(
                      dims.heightMm - photoHmm,
                      Math.round(((prev.schoolHeader.studentPhotoYMm ?? defaultY) + dy) * 4) / 4
                    )
                  ),
                },
              };
            },
            { skipHistory: true }
          );
          return;
        }
      }

      if (!selectedCustomBlock) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedSection('header');
        setSelectedBlockIds([]);
        setSelectedCellRange(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lowerKey === 'd') {
        e.preventDefault();
        handleDuplicateCustomBlock(selectedCustomBlock.id);
        return;
      }
      if (selectedCustomBlock.locked) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selectedBlockIds.length > 1) {
          const removeSet = new Set(selectedBlockIds);
          updateDraft((prev) => ({
            ...prev,
            customBlocks: (prev.customBlocks || []).filter((b) => !removeSet.has(b.id) || b.locked),
          }));
          setSelectedBlockIds([]);
          setSelectedSection('header');
        } else {
          handleDeleteCustomBlock(selectedCustomBlock.id);
        }
        return;
      }
      const stepMm = computeNudgeStepMm({ shiftKey: e.shiftKey, altKey: e.altKey });
      const nudgeIds = new Set(
        selectedBlockIds.length > 1 ? selectedBlockIds : [selectedCustomBlock.id]
      );
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -stepMm : e.key === 'ArrowRight' ? stepMm : 0;
        const dy = e.key === 'ArrowUp' ? -stepMm : e.key === 'ArrowDown' ? stepMm : 0;
        commitCoalescedNudgeUndo();
        updateDraft(
          (prev) => ({
            ...prev,
            customBlocks: (prev.customBlocks || []).map((b) =>
              nudgeIds.has(b.id) && !b.locked ? nudgeCustomBlockMm(b, dx, dy, prev.pageSetup) : b
            ),
          }),
          { skipHistory: true }
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleQuickBuildFromBlankCanvas = (
    action: 'heading' | 'table' | 'marksTable' | 'schoolHeader' | 'studentProfile'
  ) => {
    if (action === 'heading') {
      handleAddCanvaBlock('text');
    } else if (action === 'table') {
      handleInsertSmartTablePreset('subject-marks-grid');
    } else if (action === 'studentProfile') {
      handleInsertSmartTablePreset('student-profile-4col');
    } else if (action === 'schoolHeader') {
      updateDraft((prev) => ({
        ...prev,
        schoolHeader: { ...prev.schoolHeader, visible: true },
        titleBlock: { ...prev.titleBlock, visible: true },
      }));
      setSelectedSection('header');
    } else if (action === 'marksTable') {
      updateDraft((prev) => ({
        ...prev,
        subjectsTable: { ...prev.subjectsTable, visible: true },
        summaryAndRemarks: { ...prev.summaryAndRemarks, showSummaryTable: true },
      }));
      setSelectedSection('subjectsTable');
    }
  };

  const handleExportTemplateJson = () => {
    const safeName = draftTemplate.name.replace(/[^a-zA-Z0-9_-]+/g, '_');

    void (async () => {
      try {
        const {
          collectTemplateAssetReferences,
          buildPortableTemplatePackageZip,
        } = await import('@/lib/template-package');
        const refs = collectTemplateAssetReferences(draftTemplate);

        if (refs.length === 0) {
          const jsonStr = JSON.stringify(draftTemplate, null, 2);
          const blob = new Blob([jsonStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `SVA_ReportCard_Template_${safeName}.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showStudioToast(`Exported "${draftTemplate.name}" (.json)`);
          return;
        }

        const { zipBytes, bundledAssetCount } = await buildPortableTemplatePackageZip({
          template: draftTemplate,
          fetchAssetBinary: async (assetUrl) => {
            const res = await fetch(assetUrl, {
              headers: { ...getAdminAuthHeaders() },
            });
            if (!res.ok) return null;
            const mimeType = res.headers.get('content-type') || 'application/octet-stream';
            const buf = await res.arrayBuffer();
            return {
              bytes: new Uint8Array(buf),
              mimeType,
            };
          },
        });
        const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `SVA_ReportCard_Template_${safeName}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showStudioToast(
          `Exported portable template package (.zip with ${bundledAssetCount} media file${bundledAssetCount === 1 ? '' : 's'})`
        );
      } catch {
        showStudioToast('Failed to export template package.');
      }
    })();
  };

  const handleImportTemplateJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    void (async () => {
      try {
        const [{ parseAndRestoreTemplatePackage }, buf] = await Promise.all([
          import('@/lib/template-package'),
          file.arrayBuffer(),
        ]);
        const { template: restoredTpl, restoredAssetCount, sourceFormat } =
          await parseAndRestoreTemplatePackage({
            bytes: new Uint8Array(buf),
            uploadAssetBinary: async ({ bytes, fileName, category, mimeType }) => {
              const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
              const uploaded = await uploadMediaFileToServer(blob, category, fileName);
              return uploaded || null;
            },
          });

        const nextTemplates = [...effectiveTemplates, restoredTpl];
        setSelectedTemplateId(restoredTpl.id);
        setDraftTemplate(restoredTpl);
        setUndoStack([]);
        setRedoStack([]);
        setHasUnsavedChanges(false);
        onSaveTemplatesAndAssignments(
          nextTemplates,
          assignments,
          sourceFormat === 'zip' && restoredAssetCount > 0
            ? `Imported template "${restoredTpl.name}" (${restoredAssetCount} media file${restoredAssetCount === 1 ? '' : 's'} restored to server)`
            : `Imported template "${restoredTpl.name}"`
        );
      } catch {
        showStudioToast('Could not import template file (.zip or .json).');
      }
    })();
  };

  const handleSignatureImageUpload = (
    slot: 'left' | 'center' | 'right',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    void uploadMediaFileToServer(file, 'signature', file.name || `signature-${slot}.png`).then(
      (assetUrl) => {
        if (!assetUrl) return;
        updateDraft((prev) => ({
          ...prev,
          page2: {
            ...prev.page2,
            ...(slot === 'left'
              ? { leftSignatureImageUrl: assetUrl }
              : slot === 'center'
              ? { centerSignatureImageUrl: assetUrl }
              : { rightSignatureImageUrl: assetUrl }),
          },
        }));
      }
    );
  };

  const handleBatchPrintClassWithWebFonts = async () => {
    setIsBatchPrintingClass(true);
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
      }
    } catch {
      // ignore font loading timeout
    }
    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      setIsBatchPrintingClass(false);
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 150);
  };

  const handleSelectTemplate = (templateId: string) => {
    const found = effectiveTemplates.find((t) => t.id === templateId);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setDraftTemplate(JSON.parse(JSON.stringify(found)));
    if (found.pageSetup.documentFlowMode !== 'continuous-word') {
      setPreviewMode('merged');
    }
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
  };

  const handleSaveTemplate = (assignToCurrentExam = false) => {
    const nextTemplates = effectiveTemplates.some((t) => t.id === draftTemplate.id)
      ? effectiveTemplates.map((t) => (t.id === draftTemplate.id ? draftTemplate : t))
      : [...effectiveTemplates, draftTemplate];

    const nextAssignments = assignToCurrentExam
      ? { ...assignments, [selectedExam]: draftTemplate.id }
      : { ...assignments };

    setHasUnsavedChanges(false);
    showStudioToast(
      assignToCurrentExam
        ? `Saved & assigned to ${selectedExam}`
        : `Saved "${draftTemplate.name}"`
    );
    onSaveTemplatesAndAssignments(
      nextTemplates,
      nextAssignments,
      assignToCurrentExam
        ? `Saved "${draftTemplate.name}" and assigned to ${selectedExam}`
        : `Saved template "${draftTemplate.name}"`
    );
  };

  const handleCreateNewFromPreset = (preset: 'official-pt' | 'official-sa') => {
    const newId = `custom-${preset}-${Date.now().toString(36)}`;
    const created = createOfficialSvaReportCardTemplate({
      id: newId,
      name:
        preset === 'official-pt'
          ? `Custom PT Word Template (${selectedExam})`
          : `Custom SA Word Template (${selectedExam})`,
      preset,
      logoUrl: logoFallbackSrc,
    });
    const nextTemplates = [...effectiveTemplates, created];
    setSelectedTemplateId(created.id);
    setDraftTemplate(created);
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    onSaveTemplatesAndAssignments(
      nextTemplates,
      assignments,
      `Created new ${preset === 'official-pt' ? 'PT' : 'SA'} Word template`
    );
  };

  const handleDuplicateCurrent = () => {
    const copyId = `custom-copy-${Date.now().toString(36)}`;
    const duplicated: ReportCardTemplateConfig = {
      ...JSON.parse(JSON.stringify(draftTemplate)),
      id: copyId,
      name: `${draftTemplate.name} (Copy)`,
      updatedAt: Date.now(),
    };
    const nextTemplates = [...effectiveTemplates, duplicated];
    setSelectedTemplateId(duplicated.id);
    setDraftTemplate(duplicated);
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    onSaveTemplatesAndAssignments(
      nextTemplates,
      assignments,
      `Duplicated template as "${duplicated.name}"`
    );
  };

  const handleResetToOfficialDefaults = () => {
    const preset =
      draftTemplate.basedOnPreset === 'official-pt' || draftTemplate.basedOnPreset === 'official-sa'
        ? draftTemplate.basedOnPreset
        : isPtExam(examConfigs[selectedExam]?.code || selectedExam)
        ? 'official-pt'
        : 'official-sa';
    const reset = createOfficialSvaReportCardTemplate({
      id: draftTemplate.id,
      name: draftTemplate.name,
      preset,
      logoUrl: logoFallbackSrc,
    });
    updateDraft(() => reset);
  };

  const handleDeleteTemplate = () => {
    if (effectiveTemplates.length <= 1) return;
    const remaining = effectiveTemplates.filter((t) => t.id !== draftTemplate.id);
    const cleanedAssignments: ExamTemplateAssignmentMap = {};
    Object.entries(assignments).forEach(([ex, tId]) => {
      if (tId !== draftTemplate.id) {
        cleanedAssignments[ex] = tId;
      }
    });
    const nextActive = remaining[0];
    setSelectedTemplateId(nextActive.id);
    setDraftTemplate(JSON.parse(JSON.stringify(nextActive)));
    setUndoStack([]);
    setRedoStack([]);
    setHasUnsavedChanges(false);
    onSaveTemplatesAndAssignments(
      remaining,
      cleanedAssignments,
      `Deleted template "${draftTemplate.name}"`
    );
  };

  const handleInsertMergeToken = (token: string) => {
    if (activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor
        .chain()
        .focus()
        .insertContent(hydrateMustacheTokensToChips(token))
        .run();
      return;
    }
    if (focusedSheetTokenInserterRef.current) {
      focusedSheetTokenInserterRef.current(token);
      return;
    }

    if (selectedCustomBlock) {
      if (selectedCustomBlock.kind === 'table') {
        updateSelectedCustomBlock((blk) => {
          const rows = blk.tableRows || [];
          if (rows.length === 0) return blk;
          const lastRowIdx = rows.length - 1;
          return {
            ...blk,
            tableRows: rows.map((r, ri) =>
              ri === lastRowIdx
                ? {
                    ...r,
                    cells: r.cells.map((c, ci) =>
                      ci === r.cells.length - 1 ? `${c === '-' ? '' : c} ${token}`.trim() : c
                    ),
                  }
                : r
            ),
          };
        });
        return;
      }
      updateSelectedCustomBlock((blk) => ({
        ...blk,
        contentTemplate: `${blk.contentTemplate} ${token}`.trim(),
      }));
      return;
    }

    updateDraft((prev) => {
      if (activeTokenTargetField === 'examHeading') {
        return {
          ...prev,
          titleBlock: {
            ...prev.titleBlock,
            examHeadingTemplate: `${prev.titleBlock.examHeadingTemplate} ${token}`.trim(),
          },
        };
      }
      if (activeTokenTargetField === 'beforeTables') {
        return {
          ...prev,
          summaryAndRemarks: {
            ...prev.summaryAndRemarks,
            customParagraphBeforeTables:
              `${prev.summaryAndRemarks.customParagraphBeforeTables} ${token}`.trim(),
          },
        };
      }
      if (activeTokenTargetField === 'afterTables') {
        return {
          ...prev,
          summaryAndRemarks: {
            ...prev.summaryAndRemarks,
            customParagraphAfterTables:
              `${prev.summaryAndRemarks.customParagraphAfterTables} ${token}`.trim(),
          },
        };
      }
      if (activeTokenTargetField === 'page2Note') {
        return {
          ...prev,
          page2: {
            ...prev.page2,
            customNoteParagraph: `${prev.page2.customNoteParagraph} ${token}`.trim(),
          },
        };
      }
      if (activeTokenTargetField === 'footer') {
        return {
          ...prev,
          pageSetup: {
            ...prev.pageSetup,
            footerText: `${prev.pageSetup.footerText} ${token}`.trim(),
          },
        };
      }
      return {
        ...prev,
        summaryAndRemarks: {
          ...prev.summaryAndRemarks,
          remarksValueTemplate: `${prev.summaryAndRemarks.remarksValueTemplate} ${token}`.trim(),
        },
      };
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    void uploadMediaFileToServer(file, 'school-logo', file.name || 'school-logo.png').then(
      (assetUrl) => {
        if (!assetUrl) return;
        updateDraft((prev) => ({
          ...prev,
          schoolHeader: {
            ...prev.schoolHeader,
            showLogo: true,
            logoUrl: assetUrl,
          },
        }));
      }
    );
  };

  const currentAssignedId = assignments[selectedExam] || OFFICIAL_TEMPLATE_ID;
  const isAssignedToCurrentExam = currentAssignedId === draftTemplate.id;

  const currentStudentIdx = useMemo(() => {
    if (!activeStudentResult) return 0;
    const idx = computedResults.findIndex((r) => r.student.id === activeStudentResult.student.id);
    return idx >= 0 ? idx : 0;
  }, [activeStudentResult, computedResults]);

  const previewResult = activeStudentResult || computedResults[0];

  const studioStudentsList = useMemo(
    () =>
      computedResults.map((r) => ({
        id: r.student.id,
        rollNo: String(r.student.rollNo ?? ''),
        name: r.student.name,
        summary: `${r.totalObtained}/${r.totalMax}`,
      })),
    [computedResults]
  );

  const studentSelectOptionElements = useMemo(
    () =>
      computedResults.map((r) => (
        <option key={r.student.id} value={r.student.id} className="text-slate-900 bg-white">
          Roll {r.student.rollNo} · {r.student.name}
        </option>
      )),
    [computedResults]
  );

  const printReadiness = useMemo(
    () =>
      analyzeTemplatePrintReadiness(
        draftTemplate,
        previewResult?.subjectDetails?.length || 7
      ),
    [draftTemplate, previewResult]
  );

  const handleAutoFitToOnePage = () => {
    updateDraft((prev) => snapFreeBlocksWithinPageMargins(autoFitTemplateToOnePage(prev)));
  };

  const handleAddNewPage = () => {
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord('<hr data-word-page-break="true" /><p></p>');
      showStudioToast('Inserted page break');
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        extraPages: addDocumentPage(prev.pageSetup.extraPages || []),
      },
    }));
    showStudioToast('Added new page');
  };

  const handleDeleteExtraPage = (pageNumber: number) => {
    updateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        extraPages: deleteDocumentPage(prev.pageSetup.extraPages || [], pageNumber),
      },
      customBlocks: (prev.customBlocks || []).map((b) =>
        (b.pageNumber ?? b.page) === pageNumber
          ? { ...b, page: 1, pageNumber: 1 }
          : (b.pageNumber ?? b.page) > pageNumber
          ? { ...b, pageNumber: (b.pageNumber ?? b.page) - 1 }
          : b
      ),
    }));
  };

  const handleDuplicateExtraPage = (pageNumber: number) => {
    updateDraft((prev) => {
      const res = duplicateDocumentPage(
        prev.pageSetup.extraPages || [],
        prev.customBlocks || [],
        pageNumber
      );
      return {
        ...prev,
        pageSetup: { ...prev.pageSetup, extraPages: res.extraPages },
        customBlocks: res.customBlocks,
      };
    });
  };

  const handleReorderExtraPage = (pageNumber: number, dir: 'up' | 'down') => {
    updateDraft((prev) => {
      const res = reorderDocumentPage(
        prev.pageSetup.extraPages || [],
        prev.customBlocks || [],
        pageNumber,
        dir
      );
      return {
        ...prev,
        pageSetup: { ...prev.pageSetup, extraPages: res.extraPages },
        customBlocks: res.customBlocks,
      };
    });
  };

  const handleToggleSelectBlock = (blockId: string, multi: boolean) => {
    const allBlocks = draftTemplate.customBlocks || [];
    if (copiedBlockStyle) {
      updateDraft((prev) => ({
        ...prev,
        customBlocks: (prev.customBlocks || []).map((b) =>
          b.id === blockId ? applyCustomBlockStyle(b, copiedBlockStyle) : b
        ),
      }));
      if (!isFormatPainterLocked) {
        setCopiedBlockStyle(null);
      }
    }
    if (multi) {
      setSelectedBlockIds((prev) => {
        const exists = prev.includes(blockId);
        const nextBase = exists ? prev.filter((id) => id !== blockId) : [...prev, blockId];
        return expandSelectionWithGroups(allBlocks, nextBase);
      });
    } else {
      setSelectedBlockIds(expandSelectionWithGroups(allBlocks, [blockId]));
    }
  };

  const handleGroupSelected = () => {
    if (selectedBlockIds.length < 2) return;
    updateDraft((prev) => {
      const res = groupSelectedBlocks(prev.customBlocks || [], selectedBlockIds);
      return { ...prev, customBlocks: res.blocks };
    });
  };

  const handleUngroupSelected = () => {
    if (selectedBlockIds.length === 0) return;
    updateDraft((prev) => ({
      ...prev,
      customBlocks: ungroupSelectedBlocks(prev.customBlocks || [], selectedBlockIds),
    }));
  };

  const handleAlignDistributeSelected = (
    action:
      | 'left'
      | 'center-x'
      | 'right'
      | 'top'
      | 'center-y'
      | 'bottom'
      | 'distribute-h'
      | 'distribute-v'
  ) => {
    if (selectedBlockIds.length < 2) return;
    updateDraft((prev) => ({
      ...prev,
      customBlocks: alignOrDistributeBlocks(
        prev.customBlocks || [],
        selectedBlockIds,
        action,
        prev.pageSetup
      ),
    }));
  };

  const resolveActiveTableRange = (): TableCellRangeSelection | null => {
    if (!selectedCustomBlock || selectedCustomBlock.kind !== 'table') return null;
    if (selectedCellRange && selectedCellRange.blockId === selectedCustomBlock.id) {
      return selectedCellRange;
    }
    if (activeTableCell && activeTableCell.blockId === selectedCustomBlock.id) {
      return {
        blockId: selectedCustomBlock.id,
        startRow: activeTableCell.rowIndex,
        startCol: activeTableCell.colIndex,
        endRow: activeTableCell.rowIndex,
        endCol: activeTableCell.colIndex,
      };
    }
    return {
      blockId: selectedCustomBlock.id,
      startRow: 0,
      startCol: 0,
      endRow: 0,
      endCol: 0,
    };
  };

  const handleTableMergeCells = () => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().mergeCells().run();
      return;
    }
    const range = resolveActiveTableRange();
    if (!range) return;
    updateSelectedCustomBlock((b) => mergeTableCellRange(b, range));
  };

  const handleTableSplitCell = () => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().splitCell().run();
      return;
    }
    const range = resolveActiveTableRange();
    if (!range) return;
    const norm = normalizeCellRange(range);
    updateSelectedCustomBlock((b) => splitTableCell(b, norm.minRow, norm.minCol));
  };

  const handleTableToggleDiagonal = () => {
    const range = resolveActiveTableRange();
    if (!range) return;
    const norm = normalizeCellRange(range);
    updateSelectedCustomBlock((b) => toggleTableCellDiagonalSplit(b, norm.minRow, norm.minCol));
  };

  const handleTableRangeBorder = (
    preset: 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' | 'none',
    color: string,
    widthPx: number
  ) => {
    const range = resolveActiveTableRange();
    if (!range) return;
    updateSelectedCustomBlock((b) =>
      applyTableRangeBorders(b, range, preset, {
        style: preset === 'none' ? 'none' : 'solid',
        widthPx,
        color,
      })
    );
  };

  const handleTableRangeVAlign = (vAlign: 'top' | 'middle' | 'bottom') => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().setCellAttribute('verticalAlign', vAlign).run();
      return;
    }
    const range = resolveActiveTableRange();
    if (!range) return;
    updateSelectedCustomBlock((b) => applyTableRangeVAlign(b, range, vAlign));
  };

  const handleTableRangeShading = (hex: string) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().setCellAttribute('backgroundColor', hex).run();
      return;
    }
    const range = resolveActiveTableRange();
    if (!range) return;
    const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range);
    updateSelectedCustomBlock((b) => {
      let next = b;
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          next = updateCustomTableCellStyle(next, r, c, { bgColor: hex });
        }
      }
      return next;
    });
  };

  const totalDocPagesCount =
    draftTemplate.pageSetup.documentFlowMode === 'continuous-word'
      ? Math.max(1, continuousPagination.pageCount)
      : (draftTemplate.pageSetup.showPage2GradingAndSignatures ? 2 : 1) +
        (draftTemplate.pageSetup.extraPages?.length || 0);

  const handleDeskScroll = () => {
    const scroller = paperDeskScrollRef.current;
    if (!scroller) return;
    const pages = Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-pixel-export-page="true"]')
    );
    if (pages.length === 0) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const probeY = scrollerRect.top + Math.min(180, scrollerRect.height * 0.35);
    let current = 1;
    for (let i = 0; i < pages.length; i++) {
      const rect = pages[i].getBoundingClientRect();
      if (rect.top <= probeY) {
        current = i + 1;
      }
    }
    setVisiblePageNum((prev) => (prev === current ? prev : current));
  };

  const handleJumpToPage = (pageNum: number) => {
    if (typeof document === 'undefined') return;
    const clamped = Math.max(1, Math.min(totalDocPagesCount, pageNum));
    setVisiblePageNum(clamped);
    const el = document.querySelector(`[data-testid="word-template-report-card-page-${clamped}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePixelPdfExport = async () => {
    if (!stageSheetContainerRef.current || isExportingPixelPdf) return;
    setIsExportingPixelPdf(true);
    try {
      const { exportReportCardContainerToPixelPdf } = await import('@/lib/pixel-pdf-export');
      const baseName = isContinuousWordMode
        ? (draftTemplate.name || 'School_Document')
            .replace(/[^a-zA-Z0-9_-]+/g, '_')
            .slice(0, 50)
        : `${(previewResult?.student?.name || 'Report_Card')
            .replace(/[^a-zA-Z0-9_-]+/g, '_')
            .slice(0, 40)}_${selectedExam}_HD`;
      await exportReportCardContainerToPixelPdf(stageSheetContainerRef.current, {
        fileName: `${baseName}.pdf`,
        paperSize: draftTemplate.pageSetup.paperSize || 'A4',
        orientation: draftTemplate.pageSetup.orientation || 'portrait',
        marginsMm: draftTemplate.pageSetup.margins,
        headerText: draftTemplate.pageSetup.headerText,
        footerText: draftTemplate.pageSetup.footerText,
        showPageNumbers: Boolean(draftTemplate.pageSetup.showPageNumbers),
        continuousWordMode: isContinuousWordMode,
      });
    } finally {
      setIsExportingPixelPdf(false);
    }
  };

  const handleVectorPrint = async () => {
    if (!stageSheetContainerRef.current) {
      onPrintCurrent();
      return;
    }
    const { triggerVectorPrintForContainer } = await import('@/lib/pixel-pdf-export');
    await triggerVectorPrintForContainer(stageSheetContainerRef.current, {
      fileName: isContinuousWordMode ? draftTemplate.name || 'School Document' : 'SVA Report Card',
      paperSize: draftTemplate.pageSetup.paperSize || 'A4',
      orientation: draftTemplate.pageSetup.orientation || 'portrait',
      marginsMm: draftTemplate.pageSetup.margins,
      headerText: draftTemplate.pageSetup.headerText,
      footerText: draftTemplate.pageSetup.footerText,
      showPageNumbers: Boolean(draftTemplate.pageSetup.showPageNumbers),
      continuousWordMode: isContinuousWordMode,
    });
  };

  const handleBatchPixelPdfExport = async () => {
    if (isExportingBatchPixelPdf || activeSectionStudentsForBatchPrint.length === 0) return;
    setIsExportingBatchPixelPdf(true);
    try {
      const [{ exportReportCardContainerToPixelPdf }] = await Promise.all([
        import('@/lib/pixel-pdf-export'),
        new Promise((r) => setTimeout(r, 350)),
      ]);
      if (!batchPixelExportRef.current) return;
      const secLabel = (previewResult?.student?.section || 'Class')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 30);
      await exportReportCardContainerToPixelPdf(batchPixelExportRef.current, {
        fileName: `${secLabel}_${selectedExam}_ReportCards_Class.pdf`,
        paperSize: draftTemplate.pageSetup.paperSize || 'A4',
        orientation: draftTemplate.pageSetup.orientation || 'portrait',
        scale: 2,
      });
    } finally {
      setIsExportingBatchPixelPdf(false);
    }
  };

  const activeSectionStudentsForBatchPrint = useMemo(() => {
    if (!previewResult) return computedResults;
    const targetSec = previewResult.student.section;
    const inSec = computedResults.filter((r) => r.student.section === targetSec);
    return inSec.length > 0 ? inSec : computedResults;
  }, [computedResults, previewResult]);

  // --- Full MS Word 365 Desktop Handlers (TOC, Footnotes, Captions, Equations, Table Formulas, Read Aloud, DOCX I/O) ---
  const handleInsertTableOfContents = () => {
    const tocLines = buildDynamicTableOfContentsLines({
      schoolName: draftTemplate.schoolHeader.schoolName,
      examHeading: draftTemplate.titleBlock.examHeadingTemplate,
      showPage2: draftTemplate.pageSetup.showPage2GradingAndSignatures,
      customBlocks: draftTemplate.customBlocks || [],
      extraPagesCount: draftTemplate.pageSetup.extraPages?.length || 0,
    });
    if (isContinuousWordMode) {
      const docHtml = draftTemplate.pageSetup.continuousDocumentHtml || '';
      const headingMatches = Array.from(
        docHtml.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)
      ).map((m, idx) => {
        const level = Number(m[1]);
        const plain = m[2].replace(/<[^>]+>/g, '').trim();
        const indent = level === 1 ? '' : level === 2 ? '\u00a0\u00a0\u00a0' : '\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0';
        return `${indent}${idx + 1}. ${plain} .................... Page 1`;
      });
      const linesToRender = headingMatches.length > 0 ? headingMatches : tocLines;
      const tocHtml = `<h2>TABLE OF CONTENTS</h2>${linesToRender
        .map((l) => `<p>${escapeWordHtml(l)}</p>`)
        .join('')}<hr /><p></p>`;
      insertHtmlIntoContinuousWord(tocHtml, { prepend: true });
      return;
    }
    const newId = `toc-${Date.now().toString(36)}`;
    const tocBlock: WordCustomElementBlock = {
      id: newId,
      kind: 'text',
      page: 1,
      placement: 'beforeStudentTable',
      title: 'TABLE OF CONTENTS',
      contentTemplate: tocLines.join('\n'),
      borderStyle: 'single',
      borderColor: '#94A3B8',
      alignment: 'left',
      bold: false,
      backgroundColor: '#F8FAFC',
      paddingSize: 'normal',
      widthPercent: 100,
      layoutMode: 'flow',
      wrapMode: 'top-bottom',
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [tocBlock, ...(prev.customBlocks || [])],
    }));
    setSelectedSection(`block:${newId}`);
    setSelectedBlockIds([newId]);
  };

  const handleUpdateTableOfContents = () => {
    if (isContinuousWordMode) {
      handleInsertTableOfContents();
      return;
    }
    const tocLines = buildDynamicTableOfContentsLines({
      schoolName: draftTemplate.schoolHeader.schoolName,
      examHeading: draftTemplate.titleBlock.examHeadingTemplate,
      showPage2: draftTemplate.pageSetup.showPage2GradingAndSignatures,
      customBlocks: draftTemplate.customBlocks || [],
      extraPagesCount: draftTemplate.pageSetup.extraPages?.length || 0,
    });
    const existingToc = (draftTemplate.customBlocks || []).find(
      (b) => b.id.startsWith('toc-') || b.title === 'TABLE OF CONTENTS'
    );
    if (!existingToc) {
      handleInsertTableOfContents();
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((b) =>
        b.id.startsWith('toc-') || b.title === 'TABLE OF CONTENTS'
          ? { ...b, contentTemplate: tocLines.join('\n') }
          : b
      ),
    }));
    setSelectedSection(`block:${existingToc.id}`);
    setSelectedBlockIds([existingToc.id]);
  };

  const handleExecuteCommandPaletteAction = (cmdId: string) => {
    setShowCommandSearchMenu(false);
    setCommandSearchQuery('');
    switch (cmdId) {
      case 'open-font-dialog':
        setFontParagraphModalTab('fonts');
        break;
      case 'open-marathi-hindi-pad':
        setFontParagraphModalTab('marathi-hindi');
        break;
      case 'open-paragraph-dialog':
        setFontParagraphModalTab('paragraph');
        break;
      case 'open-styles-manager':
        setShowStylesManagerModal(true);
        break;
      case 'open-find-replace':
        setShowFindReplaceBar(true);
        setShowReplaceRow(true);
        break;
      case 'open-insert-table':
        setShowInsertTableModal(true);
        break;
      case 'open-chart-modal':
        setChartSmartArtModalTab('chart');
        break;
      case 'open-smartart-modal':
        setChartSmartArtModalTab('smartart');
        break;
      case 'open-equation-modal':
        setShowEquationModal(true);
        break;
      case 'open-hyperlink-modal':
        setHyperlinkRuleModalTab('hyperlink');
        break;
      case 'open-page-setup':
        setShowPageSetupModal(true);
        break;
      case 'open-borders-shading':
        setShowBordersShadingModal(true);
        break;
      case 'insert-update-toc':
        handleUpdateTableOfContents();
        break;
      case 'insert-footnote':
        handleInsertFootnote();
        break;
      case 'open-edit-individual-docs':
        setShowEditIndividualDocsModal(true);
        break;
      case 'open-spelling-grammar':
        setProofingModalTab('spelling');
        break;
      case 'open-word-count':
        setShowWordCountModal(true);
        break;
      case 'toggle-track-changes':
        updateDraft((prev) => ({
          ...prev,
          pageSetup: {
            ...prev.pageSetup,
            trackChangesEnabled: !prev.pageSetup.trackChangesEnabled,
          },
        }));
        break;
      case 'open-comments-modal':
        setShowReviewCommentsModal(true);
        break;
      case 'toggle-navigation-pane':
        setShowNavigationPane((p) => !p);
        break;
      case 'toggle-selection-pane':
        setShowSidePanel(true);
        break;
      case 'open-zoom-dialog':
        setShowZoomDialog(true);
        break;
      case 'export-docx':
        handleExportDocx();
        break;
      case 'print-vector-pdf':
        handleVectorPrint();
        break;
      default:
        break;
    }
  };

  const handleInsertFootnote = () => {
    const existingCount = (draftTemplate.pageSetup.footnotes || []).length;
    const markerNum = existingCount + 1;
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().insertContent(`<sup>[${markerNum}]</sup>`).run();
    }
    updateDraft((prev) => {
      const existing = prev.pageSetup.footnotes || [];
      const nextNum = existing.length + 1;
      const targetPage = selectedSection === 'page2' && !isContinuousWordMode ? 2 : 1;
      return {
        ...prev,
        pageSetup: {
          ...prev.pageSetup,
          footnotes: [
            ...existing,
            {
              id: `fn-${Date.now().toString(36)}`,
              number: nextNum,
              markerNumber: nextNum,
              text:
                nextNum === 1
                  ? 'Minimum passing requirement is 33% marks (Grade D or above) as per CBSE & SVA Examination Bye-Laws.'
                  : `Academic Note ${nextNum}: Verified against official Saraswati Vidya Academy tabulations.`,
              pageNumber: targetPage,
              kind: 'footnote',
            },
          ],
        },
      };
    });
  };

  const handleInsertEndnote = () => {
    const existingEndnotes = (draftTemplate.pageSetup.footnotes || []).filter(
      (f) => f.kind === 'endnote'
    ).length;
    const markerRoman = formatRomanLower(existingEndnotes + 1);
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().insertContent(`<sup>[${markerRoman}]</sup>`).run();
    }
    updateDraft((prev) => {
      const existing = prev.pageSetup.footnotes || [];
      const endnoteCount = existing.filter((f) => f.kind === 'endnote').length;
      const nextNum = endnoteCount + 1;
      return {
        ...prev,
        pageSetup: {
          ...prev.pageSetup,
          footnotes: [
            ...existing,
            {
              id: `en-${Date.now().toString(36)}`,
              number: nextNum,
              markerNumber: nextNum,
              text:
                nextNum === 1
                  ? 'Document Endnote: Issued under the official seal of Saraswati Vidya Academy Examination Cell.'
                  : `Endnote (${formatRomanLower(nextNum)}): Certified academic reference record.`,
              pageNumber:
                prev.pageSetup.showPage2GradingAndSignatures && !isContinuousWordMode ? 2 : 1,
              kind: 'endnote',
            },
          ],
        },
      };
    });
  };

  const handleNextFootnote = () => {
    const allNotes = draftTemplate.pageSetup.footnotes || [];
    if (allNotes.length === 0) {
      handleInsertFootnote();
      return;
    }
    const curIdx = allNotes.findIndex((n) => n.id === highlightedFootnoteId);
    const nextNote = allNotes[(curIdx + 1) % allNotes.length];
    setHighlightedFootnoteId(nextNote.id);
    const el = document.querySelector(`[data-note-id="${nextNote.id}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleInsertDocumentBreak = (breakKind: WordDocumentBreakKind) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor
        .chain()
        .focus()
        .insertContent('<hr data-word-page-break="true" /><p></p>')
        .run();
      return;
    }
    const targetPage: 1 | 2 = selectedSection === 'page2' ? 2 : 1;
    const breakBlk = createDocumentBreakBlock(breakKind, targetPage);
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), breakBlk],
    }));
    setSelectedSection(`block:${breakBlk.id}`);
    setSelectedBlockIds([breakBlk.id]);
  };

  const handleSelectBlocksMode = (mode: 'all' | 'objects' | 'clear') => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      if (mode === 'all') {
        activeRichEditor.chain().focus().selectAll().run();
      } else if (mode === 'clear') {
        activeRichEditor.commands.focus('end');
      }
      return;
    }
    const blocks = draftTemplate.customBlocks || [];
    if (mode === 'clear') {
      setSelectedBlockIds([]);
      setSelectedSection('header');
      return;
    }
    const targets =
      mode === 'objects'
        ? blocks.filter(
            (b) =>
              b.kind === 'shape' ||
              b.kind === 'image' ||
              b.kind === 'photo' ||
              b.kind === 'qr' ||
              b.kind === 'chart' ||
              b.kind === 'smartart'
          )
        : blocks;
    const ids = targets.map((b) => b.id);
    setSelectedBlockIds(ids);
    if (ids.length > 0) {
      setSelectedSection(`block:${ids[0]}`);
    }
  };

  const handleDrawCustomTableQuick = () => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      activeRichEditor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      setActiveRibbonTab('table');
      return;
    }
    const targetPage: 1 | 2 = selectedSection === 'page2' ? 2 : 1;
    const tblBlk = createCustomConfiguredTableBlock({
      cols: 3,
      rows: 3,
      title: 'Custom Drawn Table',
      autoFitBehavior: 'fixed-column-width',
      repeatHeaderRows: true,
      page: targetPage,
    });
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), tblBlk],
    }));
    setSelectedSection(`block:${tblBlk.id}`);
    setSelectedBlockIds([tblBlk.id]);
    setActiveRibbonTab('table-design');
  };

  const handleApply9PointPosition = (anchorId: Word9PointPositionAnchorId) => {
    if (
      isContinuousWordMode &&
      activeRichEditor &&
      !activeRichEditor.isDestroyed &&
      activeRichEditor.isActive('image')
    ) {
      const mappedWrap: WordTextWrapMode =
        anchorId.includes('left')
          ? 'square-left'
          : anchorId.includes('right')
          ? 'square-right'
          : 'top-bottom';
      handleApplyWrapModeToSelection(mappedWrap);
      return;
    }
    if (!selectedCustomBlock) return;
    const paperDims = getPaperDimensionsMm(draftTemplate.pageSetup);
    updateSelectedCustomBlock((b) =>
      apply9PointPagePositionToBlock(
        b,
        anchorId,
        paperDims.widthMm,
        paperDims.heightMm,
        draftTemplate.pageSetup.margins
      )
    );
  };

  const handleRotateFlipBlock = (action: WordRotateFlipAction) => {
    if (
      isContinuousWordMode &&
      activeRichEditor &&
      !activeRichEditor.isDestroyed &&
      activeRichEditor.isActive('image')
    ) {
      const cur = Number(activeRichEditor.getAttributes('image').rotateDeg || 0);
      const delta =
        action === 'rotate-left-90'
          ? 270
          : action === 'flip-horizontal' || action === 'flip-vertical'
          ? 180
          : 90;
      activeRichEditor
        .chain()
        .focus()
        .updateAttributes('image', { rotateDeg: (cur + delta) % 360 })
        .run();
      return;
    }
    if (!selectedCustomBlock) return;
    updateSelectedCustomBlock((b) => applyRotateOrFlipToBlock(b, action));
  };

  const handleStepRevisionDecision = (
    action: 'accepted' | 'rejected' | 'navigate-prev' | 'navigate-next'
  ) => {
    const currentRevs = draftTemplate.pageSetup.trackedRevisions || [];
    if (currentRevs.length === 0) return;
    const stepped = stepTrackedRevisionDecision(currentRevs, activeRevisionId, action);
    setActiveRevisionId(stepped.nextActiveRevisionId);
    if (action === 'accepted' || action === 'rejected') {
      if (action === 'rejected') {
        handleUndo();
      }
      updateDraft((prev) => ({
        ...prev,
        pageSetup: {
          ...prev.pageSetup,
          trackedRevisions: stepped.nextRevisions,
        },
      }));
    }
    const nextFocusedRev = stepped.nextRevisions.find(
      (r) => r.id === stepped.nextActiveRevisionId
    );
    if (nextFocusedRev?.targetSection) {
      setSelectedSection(nextFocusedRev.targetSection as DesignerSectionTarget);
    }
  };

  const handleNavigateComment = (direction: 'prev' | 'next') => {
    const comments = draftTemplate.pageSetup.comments || [];
    if (comments.length === 0) {
      setShowReviewCommentsModal(true);
      return;
    }
    const nextIdx =
      direction === 'next'
        ? (activeCommentIdx + 1) % comments.length
        : (activeCommentIdx - 1 + comments.length) % comments.length;
    setActiveCommentIdx(nextIdx);
    const targetSec = comments[nextIdx]?.targetLabel;
    if (
      targetSec &&
      (targetSec === 'header' ||
        targetSec === 'title' ||
        targetSec === 'studentTable' ||
        targetSec === 'subjectsTable' ||
        targetSec === 'summary' ||
        targetSec === 'remarks' ||
        targetSec === 'page2' ||
        targetSec.startsWith('block:'))
    ) {
      setSelectedSection(targetSec as DesignerSectionTarget);
    }
    setShowReviewCommentsModal(true);
  };

  const handleDeleteActiveComment = () => {
    const comments = draftTemplate.pageSetup.comments || [];
    if (comments.length === 0) return;
    const safeIdx = Math.min(activeCommentIdx, comments.length - 1);
    const targetId = comments[safeIdx]?.id;
    if (!targetId) return;
    updateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        comments: (prev.pageSetup.comments || []).filter((c) => c.id !== targetId),
      },
    }));
    setActiveCommentIdx(0);
  };

  const handleInsertCaption = () => {
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(
        '<p style="text-align: center"><em><strong>Table / Figure Caption: Official Scholastic Assessment Statement — {{Exam_Heading}} ({{Academic_Session}})</strong></em></p>'
      );
      return;
    }
    const newId = `cap-${Date.now().toString(36)}`;
    const existingCaps = (draftTemplate.customBlocks || []).filter((b) =>
      b.id.startsWith('cap-')
    ).length;
    const capBlock: WordCustomElementBlock = {
      id: newId,
      kind: 'text',
      page: 1,
      placement: 'afterSubjectsTable',
      title: '',
      contentTemplate: `Table ${existingCaps + 1}: Official Scholastic Assessment Statement — {{Exam_Heading}} ({{Academic_Session}})`,
      borderStyle: 'none',
      alignment: 'center',
      bold: true,
      italic: true,
      fontSizePx: 11,
      textColor: '#334155',
      backgroundColor: 'transparent',
      paddingSize: 'compact',
      widthPercent: 100,
      layoutMode: 'flow',
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), capBlock],
    }));
    setSelectedSection(`block:${newId}`);
  };

  const handleInsertEquationBlock = (expression: string, title?: string) => {
    if (isContinuousWordMode) {
      const headingPart = title ? `<strong>${escapeWordHtml(title)}:</strong> ` : '';
      insertHtmlIntoContinuousWord(
        `<p style="text-align: center">${headingPart}<strong>${escapeWordHtml(expression)}</strong></p>`
      );
      return;
    }
    const newId = `eq-${Date.now().toString(36)}`;
    const eqBlock: WordCustomElementBlock = {
      id: newId,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      title: title || 'Mathematical Formula',
      contentTemplate: expression,
      fontFamily: "'Cambria Math', 'STIX Two Math', 'Times New Roman', serif",
      fontSizePx: 14,
      borderStyle: 'single',
      borderColor: '#CBD5E1',
      alignment: 'center',
      bold: true,
      backgroundColor: '#F8FAFC',
      paddingSize: 'compact',
      widthPercent: 72,
      layoutMode: 'flow',
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), eqBlock],
    }));
    setSelectedSection(`block:${newId}`);
  };

  const handleEvaluateTableFormulas = () => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      void import('./ContinuousWordEditor').then(({ evaluateFormulaInActiveTable }) => {
        evaluateFormulaInActiveTable(activeRichEditor);
      });
      return;
    }
    if (!selectedCustomBlock || selectedCustomBlock.kind !== 'table') return;
    updateSelectedCustomBlock((b) => {
      const rows = b.tableRows || [];
      const matrix = rows.map((r) => [...r.cells]);
      const nextRows = rows.map((row, rIdx) => ({
        ...row,
        cells: row.cells.map((cell, cIdx) => {
          if (typeof cell === 'string' && cell.trim().startsWith('=')) {
            return evaluateWordTableFormula(cell, matrix, rIdx, cIdx);
          }
          return cell;
        }),
      }));
      return { ...b, tableRows: nextRows };
    });
  };

  const handleReadAloudDocument = (lang: 'en-IN' | 'mr-IN' | 'hi-IN') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const stu = previewResult?.student;
      const speechText =
        lang === 'mr-IN'
          ? `${draftTemplate.schoolHeader.schoolName}. विद्यार्थी नाव: ${stu?.name || ''}. इयत्ता: ${stu?.section || ''}. एकूण गुण: ${previewResult?.totalObtained || 0} पैकी ${previewResult?.totalMax || 0}. टक्केवारी: ${previewResult?.percentage?.toFixed(1) || 0} टक्के. श्रेणी: ${previewResult?.grade || ''}.`
          : lang === 'hi-IN'
          ? `${draftTemplate.schoolHeader.schoolName}. विद्यार्थी का नाम: ${stu?.name || ''}. कक्षा: ${stu?.section || ''}. कुल अंक: ${previewResult?.totalObtained || 0} में से ${previewResult?.totalMax || 0}. प्रतिशत: ${previewResult?.percentage?.toFixed(1) || 0} प्रतिशत. ग्रेड: ${previewResult?.grade || ''}.`
          : `${draftTemplate.schoolHeader.schoolName}. ${draftTemplate.titleBlock.reportTitle}. Student Name: ${stu?.name || ''}, Roll Number ${stu?.rollNo || ''}, Class ${stu?.section || ''}, House ${stu?.house || ''}. Total Marks: ${previewResult?.totalObtained || 0} out of ${previewResult?.totalMax || 0}. Percentage: ${previewResult?.percentage?.toFixed(1) || 0} percent. Overall Grade: ${previewResult?.grade || ''}.`;
      const utterance = new SpeechSynthesisUtterance(speechText);
      utterance.lang = lang;
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore speech synthesis error
    }
  };

  const handleInsertWord24Shape = (presetId: Word24ShapePresetId) => {
    const newBlock = createWord24ShapeBlock(presetId, { pageNumber: 1 });
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setSelectedBlockIds([newBlock.id]);
    setActiveRibbonTab('shape');
  };

  const handleInsertWordChart = (config: WordChartConfig) => {
    const newBlock = createWordChartBlock(config.chartType, {
      pageNumber: 1,
      title: config.title,
    });
    newBlock.chartConfig = config;
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setSelectedBlockIds([newBlock.id]);
  };

  const handleInsertWordSmartArt = (config: WordSmartArtConfig, title: string) => {
    const newBlock = createWordSmartArtBlock(config.layout, { pageNumber: 1 });
    newBlock.title = title;
    newBlock.smartArtConfig = config;
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedSection(`block:${newBlock.id}`);
    setSelectedBlockIds([newBlock.id]);
  };

  const handleSortSelectedContent = (dir: 'asc' | 'desc') => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      if (activeRichEditor.isActive('table')) {
        void import('./ContinuousWordEditor').then(({ sortActiveTableInEditor }) => {
          sortActiveTableInEditor(activeRichEditor, dir);
        });
        return;
      }
    }
    if (!selectedCustomBlock) return;
    const factor = dir === 'asc' ? 1 : -1;
    if (selectedCustomBlock.kind === 'table' && selectedCustomBlock.tableRows && selectedCustomBlock.tableRows.length > 2) {
      updateSelectedCustomBlock((b) => {
        const rows = b.tableRows || [];
        const [headerRow, ...bodyRows] = rows;
        const sortedBody = [...bodyRows].sort((a, c) =>
          (a.cells[0] || '').localeCompare(c.cells[0] || '', undefined, { numeric: true }) * factor
        );
        return { ...b, tableRows: [headerRow, ...sortedBody] };
      });
    } else if (selectedCustomBlock.kind === 'text' && selectedCustomBlock.contentTemplate) {
      updateSelectedCustomBlock((b) => {
        const lines = b.contentTemplate
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0)
          .sort((a, c) => a.localeCompare(c, undefined, { numeric: true }) * factor);
        const joined = lines.join('\n');
        return {
          ...b,
          contentTemplate: joined,
          richHtml: lines.map((l) => `<p>${l}</p>`).join(''),
        };
      });
    }
  };

  const buildCurrentSchoolDocumentPayload = useCallback(
    (overrideId?: string | null) => ({
      id: overrideId || activeSavedDocId || undefined,
      title: draftTemplate.name?.trim() || 'Untitled Document',
      category: activeSavedDocCategory,
      htmlContent: draftTemplate.pageSetup.continuousDocumentHtml || '<p></p>',
      pageCount: Math.max(1, continuousPagination.pageCount),
      pageSetup: {
        paperSize: draftTemplate.pageSetup.paperSize || 'A4',
        orientation: draftTemplate.pageSetup.orientation || 'portrait',
        margins: draftTemplate.pageSetup.margins,
        headerText: draftTemplate.pageSetup.headerText || '',
        footerText: draftTemplate.pageSetup.footerText || '',
        showPageNumbers: Boolean(draftTemplate.pageSetup.showPageNumbers),
        watermarkText: draftTemplate.pageSetup.watermark?.enabled
          ? draftTemplate.pageSetup.watermark.text || ''
          : '',
        bodyFont: draftTemplate.typography.bodyFont || DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP.bodyFont,
        bodySizePx: draftTemplate.typography.bodySizePx || 13,
      },
    }),
    [activeSavedDocId, activeSavedDocCategory, draftTemplate, continuousPagination.pageCount]
  );

  const handleOpenSavedDocument = useCallback((doc: SchoolDocumentRecord) => {
    setActiveSavedDocId(doc.id);
    setActiveSavedDocCategory(doc.category);
    setShowSavedDocumentsLibrary(false);
    setSavedDocStatusText('Saved');
    setDraftTemplate((prev) => ({
      ...prev,
      name: doc.title,
      typography: {
        ...prev.typography,
        bodyFont: doc.pageSetup.bodyFont || prev.typography.bodyFont,
        bodySizePx: doc.pageSetup.bodySizePx || prev.typography.bodySizePx,
      },
      pageSetup: {
        ...prev.pageSetup,
        documentFlowMode: 'continuous-word',
        continuousDocumentHtml: doc.htmlContent || '<p></p>',
        paperSize: doc.pageSetup.paperSize || 'A4',
        orientation: doc.pageSetup.orientation || 'portrait',
        margins: doc.pageSetup.margins || prev.pageSetup.margins,
        headerText: doc.pageSetup.headerText || '',
        headerRichHtml: '',
        footerText: doc.pageSetup.footerText || '',
        footerRichHtml: '',
        showPageNumbers: Boolean(doc.pageSetup.showPageNumbers),
        watermark: {
          enabled: Boolean(doc.pageSetup.watermarkText?.trim()),
          mode: 'text',
          text: doc.pageSetup.watermarkText || '',
          opacity: prev.pageSetup.watermark?.opacity ?? 0.08,
          sizePx: prev.pageSetup.watermark?.sizePx ?? 64,
          rotationDeg: prev.pageSetup.watermark?.rotationDeg ?? -35,
        },
      },
    }));
    lastSavedDocSignatureRef.current = JSON.stringify({
      title: doc.title,
      category: doc.category,
      htmlContent: doc.htmlContent,
      pageSetup: doc.pageSetup,
    });
    setActiveRibbonTab('home');
  }, []);

  const handleSaveActiveSchoolDocument = useCallback(
    async (silent = false) => {
      if (savingSchoolDoc) return;
      setSavingSchoolDoc(true);
      setSavedDocStatusText('Saving...');
      try {
        const payload = buildCurrentSchoolDocumentPayload();
        const resp = await fetch('/api/documents', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ document: payload }),
        });
        const data = (await resp.json().catch(() => null)) as {
          success?: boolean;
          document?: SchoolDocumentRecord;
          documents?: SchoolDocumentRecord[];
          error?: string;
        } | null;
        if (resp.ok && data?.success && data.document) {
          setActiveSavedDocId(data.document.id);
          if (Array.isArray(data.documents)) setSavedDocuments(data.documents);
          lastSavedDocSignatureRef.current = JSON.stringify({
            title: payload.title,
            category: payload.category,
            htmlContent: payload.htmlContent,
            pageSetup: payload.pageSetup,
          });
          setSavedDocStatusText('Saved just now');
          if (!silent) {
            showStudioToast(`Saved "${data.document.title}" to Saved Documents`);
          }
        } else {
          setSavedDocStatusText('Save failed');
          if (!silent) {
            showStudioToast(data?.error || 'Could not save document');
          }
        }
      } catch {
        setSavedDocStatusText('Save failed');
        if (!silent) showStudioToast('Could not reach server to save document');
      } finally {
        setSavingSchoolDoc(false);
      }
    },
    [savingSchoolDoc, buildCurrentSchoolDocumentPayload, showStudioToast]
  );

  // Quiet 1.8s debounced autosave when editing an open Saved School Document
  useEffect(() => {
    if (!activeSavedDocId || !isContinuousWordMode || showSavedDocumentsLibrary) return;
    const payload = buildCurrentSchoolDocumentPayload(activeSavedDocId);
    const sig = JSON.stringify({
      title: payload.title,
      category: payload.category,
      htmlContent: payload.htmlContent,
      pageSetup: payload.pageSetup,
    });
    if (sig === lastSavedDocSignatureRef.current) return;
    setSavedDocStatusText('Unsaved');
    if (savedDocAutosaveTimerRef.current) clearTimeout(savedDocAutosaveTimerRef.current);
    savedDocAutosaveTimerRef.current = setTimeout(() => {
      void handleSaveActiveSchoolDocument(true);
    }, 1800);
    return () => {
      if (savedDocAutosaveTimerRef.current) clearTimeout(savedDocAutosaveTimerRef.current);
    };
  }, [
    activeSavedDocId,
    isContinuousWordMode,
    showSavedDocumentsLibrary,
    buildCurrentSchoolDocumentPayload,
    handleSaveActiveSchoolDocument,
  ]);

  const handleCreateSavedDocumentFromPreset = async (preset: SchoolDocumentStarterPreset) => {
    const htmlContent = preset.buildHtml(draftTemplate.schoolHeader.schoolName);
    const pageSetup = {
      ...DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
      ...preset.pageSetup,
    };
    try {
      const resp = await fetch('/api/documents', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: {
            title: preset.defaultTitle,
            category: preset.category,
            htmlContent,
            pageSetup,
          },
        }),
      });
      const data = (await resp.json().catch(() => null)) as {
        success?: boolean;
        document?: SchoolDocumentRecord;
        documents?: SchoolDocumentRecord[];
      } | null;
      if (resp.ok && data?.success && data.document) {
        if (Array.isArray(data.documents)) setSavedDocuments(data.documents);
        handleOpenSavedDocument(data.document);
        showStudioToast(`Created "${data.document.title}"`);
      }
    } catch {
      showStudioToast('Failed to create new document');
    }
  };

  const handleDuplicateSavedDocument = async (docId: string) => {
    try {
      const resp = await fetch('/api/documents', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate', documentId: docId }),
      });
      const data = (await resp.json().catch(() => null)) as {
        success?: boolean;
        document?: SchoolDocumentRecord;
        documents?: SchoolDocumentRecord[];
      } | null;
      if (resp.ok && data?.success) {
        if (Array.isArray(data.documents)) setSavedDocuments(data.documents);
        showStudioToast(`Duplicated "${data.document?.title || 'document'}"`);
      }
    } catch {
      showStudioToast('Failed to duplicate document');
    }
  };

  const handleDeleteSavedDocument = async (docId: string) => {
    try {
      const resp = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = (await resp.json().catch(() => null)) as {
        success?: boolean;
        documents?: SchoolDocumentRecord[];
      } | null;
      if (resp.ok && data?.success) {
        if (Array.isArray(data.documents)) setSavedDocuments(data.documents);
        if (activeSavedDocId === docId) {
          setActiveSavedDocId(null);
          setSavedDocStatusText('');
        }
        showStudioToast('Document deleted');
      }
    } catch {
      showStudioToast('Failed to delete document');
    }
  };

  const handleExportSavedDocumentDocx = async (doc: SchoolDocumentRecord) => {
    if (typeof document === 'undefined') return;
    try {
      const { exportSchoolDocumentToDocxBlob } = await import('@/lib/word-docx-ooxml');
      const blob = await exportSchoolDocumentToDocxBlob({
        htmlContent: doc.htmlContent,
        pageSetup: doc.pageSetup,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'School_Document';
      a.href = url;
      a.download = `${safeName}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showStudioToast(`Exported "${safeName}.docx"`);
    } catch {
      showStudioToast('Could not export Word (.docx) file');
    }
  };

  const handleExportDocx = async () => {
    if (typeof document === 'undefined') return;
    try {
      if (isContinuousWordMode) {
        const { exportSchoolDocumentToDocxBlob } = await import('@/lib/word-docx-ooxml');
        const payload = buildCurrentSchoolDocumentPayload();
        const blob = await exportSchoolDocumentToDocxBlob({
          htmlContent: payload.htmlContent,
          pageSetup: payload.pageSetup,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = (draftTemplate.name || 'School_Document').replace(/[^a-zA-Z0-9_-]+/g, '_');
        a.href = url;
        a.download = `${safeName}.docx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showStudioToast(`Exported "${safeName}.docx"`);
        return;
      }
      const { exportReportCardTemplateToDocxBlob } = await import('@/lib/word-docx-ooxml');
      const blob = await exportReportCardTemplateToDocxBlob({
        template: draftTemplate,
        result: previewResult,
        examId: selectedExam,
        examConfig: examConfigs[selectedExam],
        previewMode,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = draftTemplate.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
      a.href = url;
      a.download = `${safeName}_${selectedExam}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      showStudioToast('Could not export Word (.docx) file');
    }
  };

  const handleImportDocxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingDocx(true);
    try {
      const [ooxmlMod, buf] = await Promise.all([
        import('@/lib/word-docx-ooxml'),
        file.arrayBuffer(),
      ]);

      // In Document mode or Saved Documents Library, perform high-fidelity rich .docx import
      if (isContinuousWordMode || showSavedDocumentsLibrary) {
        const imported = await ooxmlMod.parseDocxArrayBufferToRichDocument(buf, file.name, {
          onExtractImage: async (blob, imgName) => {
            return uploadMediaFileToServer(blob, 'document-image', imgName);
          },
        });
        const mergedSetup = {
          ...DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
          ...imported.pageSetup,
          headerText: imported.headerText || '',
          footerText: imported.footerText || '',
        };
        // Persist imported Word file straight into Saved Documents library
        const resp = await fetch('/api/documents', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            document: {
              title: imported.title,
              category: 'imported',
              htmlContent: imported.htmlContent,
              pageSetup: mergedSetup,
            },
          }),
        });
        const data = (await resp.json().catch(() => null)) as {
          success?: boolean;
          document?: SchoolDocumentRecord;
          documents?: SchoolDocumentRecord[];
        } | null;
        if (resp.ok && data?.success && data.document) {
          if (Array.isArray(data.documents)) setSavedDocuments(data.documents);
          handleOpenSavedDocument(data.document);
        } else {
          // Fallback: open directly in continuous Word canvas even if persistence failed
          setShowSavedDocumentsLibrary(false);
          updateDraft((prev) => ({
            ...prev,
            name: imported.title,
            pageSetup: {
              ...prev.pageSetup,
              documentFlowMode: 'continuous-word',
              continuousDocumentHtml: imported.htmlContent,
              paperSize: mergedSetup.paperSize,
              orientation: mergedSetup.orientation,
              margins: mergedSetup.margins,
              headerText: mergedSetup.headerText,
              footerText: mergedSetup.footerText,
            },
          }));
        }
        const imgNote =
          imported.extractedImagesCount > 0
            ? ` (${imported.extractedImagesCount} image${imported.extractedImagesCount === 1 ? '' : 's'} preserved)`
            : '';
        showStudioToast(`Imported "${file.name}"${imgNote}`);
        setShowFileBackstage(false);
        return;
      }

      // Report Card mode: keep custom block import intact
      const importedBlocks = await ooxmlMod.parseDocxArrayBufferToWordBlocks(buf, file.name);
      if (importedBlocks.length > 0) {
        updateDraft((prev) => ({
          ...prev,
          customBlocks: [...(prev.customBlocks || []), ...importedBlocks],
        }));
        setSelectedSection(`block:${importedBlocks[0].id}`);
        setSelectedBlockIds([importedBlocks[0].id]);
        showStudioToast(`Imported "${file.name}"`);
      }
      setShowFileBackstage(false);
    } catch (err: unknown) {
      showStudioToast(
        err instanceof Error ? err.message : `Could not import "${file.name}"`
      );
    } finally {
      setImportingDocx(false);
      e.target.value = '';
    }
  };

  const handleInsertCoverPage = (presetId: SvaCoverPagePresetMeta['id']) => {
    const preset = SVA_COVER_PAGE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const block = preset.buildBlock(1);
    if (isContinuousWordMode) {
      const coverHtml = `${convertBlockToWordHtml(block)}<hr data-word-page-break="true" /><p></p>`;
      insertHtmlIntoContinuousWord(coverHtml, { prepend: true });
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [block, ...(prev.customBlocks || [])],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleInsertQuickPart = (partId: string) => {
    const entry = SVA_QUICK_PARTS_CATALOG.find((q) => q.id === partId);
    if (!entry) return;
    const block = entry.buildBlock(1);
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(block));
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleInsertSignatureLine = () => {
    const block = createSignatureLineBlock('Principal / Authorized Signatory', 'Saraswati Vidya Academy', 1);
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(
        `<p></p><table><tbody><tr><td><p><strong>Class Teacher Signature</strong></p><p>Date: ____________</p></td><td><p><strong>Principal / Authorized Signatory</strong></p><p>Saraswati Vidya Academy (With Official Seal)</p></td><td><p><strong>Parent / Guardian Signature</strong></p><p>Date: ____________</p></td></tr></tbody></table><p></p>`
      );
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleInsertHyperlinkBlock = (displayText: string, url: string) => {
    if (isContinuousWordMode) {
      const safeUrl = escapeWordHtml(url || 'https://');
      const safeLabel = escapeWordHtml(displayText || url || 'Link');
      insertHtmlIntoContinuousWord(`<a href="${safeUrl}">${safeLabel}</a> `);
      return;
    }
    const block: WordCustomElementBlock = {
      id: `link-${Date.now().toString(36)}`,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title: '',
      contentTemplate: displayText,
      hyperlinkUrl: url,
      alignment: 'left',
      backgroundColor: 'transparent',
      textColor: '#0563C1',
      borderColor: 'transparent',
      borderStyle: 'none',
      borderWidthPx: 0,
      fontSizePx: 12,
      paddingSize: 'compact',
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleInsertMailMergeRuleBlock = (title: string, rule: WordMailMergeRule) => {
    const block: WordCustomElementBlock = {
      id: `rule-${Date.now().toString(36)}`,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title,
      contentTemplate: rule.trueText,
      mailMergeRule: rule,
      alignment: 'left',
      backgroundColor: '#F8FAFC',
      textColor: '#0F172A',
      borderColor: '#CBD5E1',
      borderStyle: 'single',
      borderWidthPx: 1,
      fontSizePx: 12,
      paddingSize: 'normal',
      borderRadiusPx: 3,
    };
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(block));
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleApplySpellingFix = (issue: WordSpellIssue, replacement: string) => {
    updateDraft((prev) => applySpellingFixToTemplate(prev, issue, replacement));
  };

  const handleInsertPhraseToActiveBlock = (text: string, label?: string) => {
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(` ${escapeWordHtml(text)} `);
      return;
    }
    if (activeRichEditor && activeRichEditor.isFocused) {
      activeRichEditor.chain().focus().insertContent(` ${text}`).run();
      return;
    }
    if (selectedCustomBlock) {
      updateSelectedCustomBlock((b) => ({
        ...b,
        contentTemplate: b.contentTemplate ? `${b.contentTemplate} ${text}` : text,
        richHtml: b.richHtml ? `${b.richHtml}<p>${text}</p>` : undefined,
      }));
      return;
    }
    const block: WordCustomElementBlock = {
      id: `phrase-${Date.now().toString(36)}`,
      kind: 'text',
      page: 1,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title: label || '',
      contentTemplate: text,
      alignment: 'left',
      backgroundColor: '#FFFFFF',
      textColor: '#0F172A',
      borderColor: '#E2E8F0',
      borderStyle: 'single',
      borderWidthPx: 1,
      fontSizePx: 12,
      paddingSize: 'normal',
      borderRadiusPx: 2,
    };
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleApplyWordStyle = (style: WordCustomStyleDefinition) => {
    if (isContinuousWordMode && activeRichEditor && !activeRichEditor.isDestroyed) {
      const chain = activeRichEditor.chain().focus();
      const lowerName = style.name.toLowerCase();
      if (lowerName.includes('heading 1') || lowerName.includes('title')) {
        chain.setHeading({ level: 1 });
      } else if (lowerName.includes('heading 2') || lowerName.includes('subtitle')) {
        chain.setHeading({ level: 2 });
      } else if (lowerName.includes('heading 3')) {
        chain.setHeading({ level: 3 });
      } else if (lowerName.includes('quote')) {
        chain.toggleBlockquote();
      } else {
        chain.setParagraph();
      }
      if (style.fontFamily) chain.setFontFamily(style.fontFamily);
      if (style.fontSizePx) chain.setFontSize(`${style.fontSizePx}px`);
      if (style.textColor) chain.setColor(style.textColor);
      if (style.alignment) chain.setTextAlign(style.alignment);
      chain.run();
      return;
    }
    if (selectedCustomBlock) {
      updateSelectedCustomBlock((b) => applyWordStyleToBlock(b, style));
      return;
    }
    const styledBlock: WordCustomElementBlock = applyWordStyleToBlock(
      {
        id: `styled-${Date.now().toString(36)}`,
        kind: 'text',
        page: 1,
        placement: 'afterRemarksTable',
        layoutMode: 'flow',
        title: style.name,
        contentTemplate: 'Type text using this Microsoft Word style...',
        paddingSize: 'normal',
        borderStyle: 'none',
        borderColor: 'transparent',
        borderWidthPx: 0,
      },
      style
    );
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), styledBlock],
    }));
    setSelectedSection(`block:${styledBlock.id}`);
    setSelectedBlockIds([styledBlock.id]);
  };

  const handleSaveCustomStyle = (style: WordCustomStyleDefinition) => {
    updateDraft((prev) => {
      const existing = prev.pageSetup.customStyles || [];
      const exists = existing.some((s) => s.id === style.id);
      return {
        ...prev,
        pageSetup: {
          ...prev.pageSetup,
          customStyles: exists
            ? existing.map((s) => (s.id === style.id ? style : s))
            : [...existing, style],
        },
      };
    });
  };

  const handleDeleteCustomStyle = (styleId: string) => {
    updateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        customStyles: (prev.pageSetup.customStyles || []).filter((s) => s.id !== styleId),
      },
    }));
  };

  const handleInsertTableOfFigures = () => {
    const page: 1 | 2 = draftTemplate.pageSetup.showPage2GradingAndSignatures ? 2 : 1;
    const block = buildTableOfFiguresBlock(draftTemplate, page);
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(block));
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleGenerateAlphabeticalIndexBlock = () => {
    const page: 1 | 2 = draftTemplate.pageSetup.showPage2GradingAndSignatures ? 2 : 1;
    const block = buildAlphabeticalIndexBlock(draftTemplate.pageSetup.indexEntries || [], page);
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(convertBlockToWordHtml(block));
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleInstallCustomFontAsset = (asset: CustomFontAsset) => {
    updateDraft((prev) => ({
      ...prev,
      customFonts: [
        ...(prev.customFonts || []).filter(
          (f) => f.familyName.toLowerCase() !== asset.familyName.toLowerCase()
        ),
        asset,
      ],
    }));
  };

  const handleRemoveCustomFontAsset = (fontId: string) => {
    updateDraft((prev) => ({
      ...prev,
      customFonts: (prev.customFonts || []).filter((f) => f.id !== fontId),
    }));
  };

  const handleInsertWordArt = (presetId: string) => {
    const block = createWordArtBlock(presetId, 1);
    if (isContinuousWordMode) {
      insertHtmlIntoContinuousWord(
        `<h1 style="text-align: center">${escapeWordHtml(block.title || block.contentTemplate || 'SARASWATI VIDYA ACADEMY')}</h1>`
      );
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), block],
    }));
    setSelectedSection(`block:${block.id}`);
    setSelectedBlockIds([block.id]);
  };

  const handleCreateInstitutionalStarter = (starterId: SvaDocumentStarterId) => {
    const starter = createSvaDocumentStarterTemplate(starterId);
    updateDraft(() => starter);
    setSelectedSection('header');
    setSelectedBlockIds([]);
  };

  const handleExportStandaloneHtml = () => {
    const targetResults = previewResult ? [previewResult] : computedResults.slice(0, 1);
    if (targetResults.length === 0) return;
    const html = buildStandaloneHtmlDocument(draftTemplate, targetResults, selectedExam);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draftTemplate.name || 'SVA_Report_Card').replace(/[^a-z0-9_-]+/gi, '_')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBatchClassDocx = () => {
    const targetResults =
      activeSectionStudentsForBatchPrint.length > 0
        ? activeSectionStudentsForBatchPrint
        : computedResults;
    if (targetResults.length === 0) return;
    const html = buildBatchClassWordDocxHtml(draftTemplate, targetResults, selectedExam);
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SVA_Class_Booklet_${selectedExam.replace(/[^a-z0-9_-]+/gi, '_')}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      data-testid="word-report-card-designer"
      className={
        fullBleed
          ? 'flex flex-col flex-1 min-h-0 h-full bg-[#F0F2F5] overflow-hidden'
          : 'flex flex-col flex-1 min-h-[540px] md:min-h-0 bg-[#F0F2F5] border border-slate-200/80 rounded-xl overflow-hidden shadow-2xs'
      }
    >
      {/* Hidden File Inputs for ZIP/JSON Template Package, DOCX, Logo & Local Font Uploads */}
      <input
        ref={templateJsonInputRef}
        type="file"
        accept=".zip,.json,application/zip,application/json"
        onChange={handleImportTemplateJson}
        className="hidden"
      />
      <input
        ref={docxImportInputRef}
        type="file"
        accept=".docx,.doc,.html,.htm,.txt"
        onChange={handleImportDocxFile}
        className="hidden"
      />
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        onChange={handleLogoUpload}
        className="hidden"
      />
      <input
        ref={blockImageInputRef}
        type="file"
        accept="image/*"
        onChange={handleBlockImageUpload}
        className="hidden"
      />
      <input
        ref={fontFileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        onChange={handleLocalFontFileUpload}
        className="hidden"
      />

      {/* LINE 1: Unified Compact Document Title, Mode, Inline Menu Tabs & Primary Actions (collapses in Focus Mode) */}
      {!focusMode && (
      <div
        ref={headerBarRef}
        className="bg-white border-b border-slate-100 text-slate-800 px-2.5 py-1 flex flex-nowrap items-center justify-between gap-1.5 select-none shrink-0 h-9 overflow-x-auto no-scrollbar lg:overflow-visible"
      >
        {/* Left: Back, Template & Exam Selector */}
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="toggle-report-card-designer-btn"
            onClick={onExitDesigner}
            title="Return to School ERP"
            className="inline-flex items-center gap-0.5 h-7 px-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>ERP</span>
          </button>

          <div className="h-3.5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <select
            aria-label="Select Report Card Template"
            value={selectedTemplateId}
            onChange={(e) => handleSelectTemplate(e.target.value)}
            className="h-7 px-1.5 text-xs font-semibold text-slate-900 bg-transparent hover:bg-slate-100/80 border border-transparent hover:border-slate-200/80 rounded-md focus:outline-none focus:bg-white focus:border-slate-300 cursor-pointer max-w-[175px] xl:max-w-[215px] transition-colors"
          >
            {effectiveTemplates.map((t) => (
              <option key={t.id} value={t.id} className="text-slate-900 bg-white">
                {t.name}
                {assignments[selectedExam] === t.id ? ` (${selectedExam})` : ''}
              </option>
            ))}
          </select>

          {onSelectExam && (
            <select
              id="designer-exam-select"
              aria-label="Select Exam"
              value={selectedExam}
              onChange={(e) => onSelectExam(e.target.value)}
              className="h-7 px-1.5 text-xs font-medium text-slate-600 bg-transparent hover:bg-slate-100/80 border border-transparent hover:border-slate-200/80 rounded-md focus:outline-none focus:bg-white focus:border-slate-300 cursor-pointer max-w-[100px] transition-colors"
            >
              {Object.values(examConfigs).map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.id === liveExamId ? `${ex.code || ex.id} · Live` : ex.code || ex.id}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Center: Clean Report Card Designer Tabs */}
        <div className="flex items-center gap-0.5 min-w-0 shrink-0 pl-1 border-l border-slate-200/80">
          {(
            [
              { id: 'home', label: 'Home' },
              { id: 'insert', label: 'Insert' },
              { id: 'design', label: 'Design' },
              { id: 'layout', label: 'Layout' },
            ] as Array<{ id: WordRibbonTabId; label: string }>
          ).map((tab) => {
            const active = activeRibbonTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`ribbon-tab-${tab.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveRibbonTab(tab.id)}
                className={`relative px-2.5 py-1 text-xs rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? 'text-[#0F172A] font-semibold bg-slate-100/90'
                    : 'text-slate-600 font-normal hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}

          {/* Active Contextual Tab (only shown when editing a Table, Picture, Shape, or Header/Footer) */}
          {(['table', 'table-design', 'picture', 'shape', 'header-footer'] as WordRibbonTabId[]).includes(
            activeRibbonTab
          ) && (
            <button
              type="button"
              data-testid={`ribbon-tab-${activeRibbonTab}`}
              onClick={() => setActiveRibbonTab(activeRibbonTab)}
              className="px-2.5 py-1 text-xs font-semibold text-[#185ABD] bg-[#EDF2FA] rounded-md cursor-pointer whitespace-nowrap"
            >
              {activeRibbonTab === 'table'
                ? 'Table Layout'
                : activeRibbonTab === 'table-design'
                ? 'Table Design'
                : activeRibbonTab === 'picture'
                ? 'Picture'
                : activeRibbonTab === 'shape'
                ? 'Shape'
                : 'Header & Footer'}
            </button>
          )}
        </div>

        {/* Right: Student Preview + Media + Inspector + Options + Export + Save */}
        <div className="flex items-center gap-1 shrink-0 ml-auto">
          {computedResults.length > 0 && previewResult && (
            <div className="hidden xl:flex items-center gap-0.5 bg-slate-50 border border-slate-200/80 rounded-md px-0.5 h-7">
              <button
                type="button"
                disabled={currentStudentIdx <= 0}
                onClick={() => {
                  const prev = computedResults[currentStudentIdx - 1];
                  if (prev) onSelectStudentId(prev.student.id);
                }}
                title="Previous Student"
                className="p-0.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Preview Student Record"
                value={previewResult.student.id}
                onChange={(e) => onSelectStudentId(e.target.value)}
                className="h-6 px-0.5 text-xs font-medium text-slate-700 bg-transparent focus:outline-none max-w-[128px] 2xl:max-w-[156px] cursor-pointer"
              >
                {studentSelectOptionElements}
              </select>
              <button
                type="button"
                disabled={currentStudentIdx >= computedResults.length - 1}
                onClick={() => {
                  const next = computedResults[currentStudentIdx + 1];
                  if (next) onSelectStudentId(next.student.id);
                }}
                title="Next Student"
                className="p-0.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* School Server Media Library Icon */}
          <button
            type="button"
            data-testid="open-school-media-library-btn"
            onClick={() => setShowMediaLibraryModal(true)}
            title="School Media Library (logos, seals, signatures, images)"
            className="w-7 h-7 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#185ABD]" />
          </button>

          {/* Inspector Panel Toggle Icon */}
          <button
            type="button"
            onClick={() => setShowSidePanel((p) => !p)}
            title="Show or hide Inspector panel"
            className={`w-7 h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
              showSidePanel
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>

          {/* Template Options & Exam Assignment Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowFileActionsMenu((p) => !p);
                setShowExportMenu(false);
              }}
              className="inline-flex items-center gap-0.5 h-7 px-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap transition-colors"
            >
              <span>Options ▾</span>
            </button>
            {showFileActionsMenu && (
              <div className="erp-menu-enter absolute right-0 mt-1.5 w-64 bg-white text-slate-900 border border-slate-200 rounded-xl shadow-xl p-2 z-50 flex flex-col gap-1 text-xs">
                <div className="px-2 py-1 border-b border-slate-100">
                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                    Template Name
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.name}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full h-7 px-2 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleStartTrueBlankCanvas();
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>New Blank Report Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenTemplateGallery) {
                      onOpenTemplateGallery();
                    } else {
                      setShowStarterGallery((p) => !p);
                    }
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Templates Gallery...</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExamMatrixDrawer((p) => !p);
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Grid className="w-3.5 h-3.5 text-slate-500" />
                  <span>Assign Across All Exams...</span>
                </button>
                {onEditActiveStudent && (
                  <button
                    type="button"
                    onClick={() => {
                      onEditActiveStudent();
                      setShowFileActionsMenu(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-slate-500" />
                    <span>Edit Student Photo &amp; Grades</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleDuplicateCurrent();
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Duplicate Template</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportTemplateJson();
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>Export Template (.JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    templateJsonInputRef.current?.click();
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" />
                  <span>Import Template (.JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleResetToOfficialDefaults();
                    setShowFileActionsMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Reset to Official SVA Defaults</span>
                </button>
                {currentAssignedId !== OFFICIAL_TEMPLATE_ID && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextAssignments = { ...assignments, [selectedExam]: OFFICIAL_TEMPLATE_ID };
                      onSaveTemplatesAndAssignments(
                        effectiveTemplates,
                        nextAssignments,
                        `Reverted ${selectedExam} to built-in official SVA layout`
                      );
                      setShowFileActionsMenu(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left font-medium text-amber-700 hover:bg-amber-50 rounded-md flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revert {selectedExam} to Built-in SVA</span>
                  </button>
                )}
                {effectiveTemplates.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDeleteTemplate();
                      setShowFileActionsMenu(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left font-medium text-red-600 hover:bg-red-50 rounded-md flex items-center gap-2 cursor-pointer border-t border-slate-100 mt-0.5 pt-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete This Template</span>
                  </button>
                )}
                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowFileActionsMenu(false);
                      onSignOut();
                    }}
                    className="w-full px-2.5 py-1.5 text-left font-medium text-slate-600 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer border-t border-slate-100 mt-0.5 pt-1.5"
                  >
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Export / Print Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="studio-direct-download-pdf-btn"
              onClick={() => {
                setShowExportMenu((p) => !p);
                setShowFileActionsMenu(false);
              }}
              className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Export ▾</span>
            </button>
            {showExportMenu && (
              <div className="erp-menu-enter absolute right-0 mt-1.5 w-64 bg-white text-slate-900 border border-slate-200 rounded-xl shadow-xl p-1.5 z-50 flex flex-col gap-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    handleVectorPrint();
                    setShowExportMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-semibold text-slate-900 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  <span>Print Current Student</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleBatchPrintClassWithWebFonts();
                    setShowExportMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>Print Entire Class ({activeSectionStudentsForBatchPrint.length})</span>
                </button>
                <div className="border-t border-slate-100 my-0.5" />
                <button
                  type="button"
                  disabled={isExportingPixelPdf}
                  onClick={() => {
                    handlePixelPdfExport();
                    setShowExportMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isExportingPixelPdf ? 'Downloading PDF...' : 'Download Student PDF'}</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingBatchPixelPdf}
                  onClick={() => {
                    setShowExportMenu(false);
                    handleBatchPixelPdfExport();
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    {isExportingBatchPixelPdf
                      ? 'Building Class PDF...'
                      : `Download Class PDF (${activeSectionStudentsForBatchPrint.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDownloadSchoolPdf(draftTemplate);
                    setShowExportMenu(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2 cursor-pointer"
                >
                  <Grid className="w-3.5 h-3.5 text-slate-500" />
                  <span>Download Full School PDF</span>
                </button>
                {onShareParentSlip && (
                  <button
                    type="button"
                    onClick={() => {
                      onShareParentSlip();
                      setShowExportMenu(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left font-medium text-emerald-700 hover:bg-emerald-50 rounded-md flex items-center gap-2 cursor-pointer border-t border-slate-100 mt-0.5 pt-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copy Summary for Parent</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSaveTemplate(true)}
            title={
              isAssignedToCurrentExam
                ? `Saved & active for ${selectedExam} (Ctrl+S)`
                : `Save & apply to ${selectedExam} (Ctrl+S)`
            }
            className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isAssignedToCurrentExam && !hasUnsavedChanges ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      </div>
      )}

      {/* Optional Pop-down Drawer: Multi-Exam Template Assignment Matrix */}
      {showExamMatrixDrawer && (
        <div
          data-testid="exam-template-assignment-matrix"
          className="bg-white border border-blue-200 rounded-xl p-3.5 shadow-xs flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Assign Report Card Designs Across All Exams (PT-1 to PT-4 &amp; SA-1 / SA-2)
              </h3>
              <p className="text-[11px] text-slate-500">
                Map &ldquo;{draftTemplate.name}&rdquo; or any saved template per exam, or revert an exam back to the built-in official SVA layout.
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const nextTemplates = effectiveTemplates.some((t) => t.id === draftTemplate.id)
                    ? effectiveTemplates.map((t) => (t.id === draftTemplate.id ? draftTemplate : t))
                    : [...effectiveTemplates, draftTemplate];
                  const nextAssignments: ExamTemplateAssignmentMap = { ...assignments };
                  Object.keys(examConfigs).forEach((exKey) => {
                    nextAssignments[exKey] = draftTemplate.id;
                  });
                  setHasUnsavedChanges(false);
                  onSaveTemplatesAndAssignments(
                    nextTemplates,
                    nextAssignments,
                    `Assigned "${draftTemplate.name}" to all exams`
                  );
                }}
                className="h-7 px-2.5 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                Apply to All Exams
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextTemplates = effectiveTemplates.some((t) => t.id === draftTemplate.id)
                    ? effectiveTemplates.map((t) => (t.id === draftTemplate.id ? draftTemplate : t))
                    : [...effectiveTemplates, draftTemplate];
                  const nextAssignments: ExamTemplateAssignmentMap = { ...assignments };
                  Object.keys(examConfigs).forEach((exKey) => {
                    if (isPtExam(examConfigs[exKey]?.code || exKey)) {
                      nextAssignments[exKey] = draftTemplate.id;
                    }
                  });
                  setHasUnsavedChanges(false);
                  onSaveTemplatesAndAssignments(
                    nextTemplates,
                    nextAssignments,
                    `Assigned "${draftTemplate.name}" to all PT exams`
                  );
                }}
                className="h-7 px-2.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
              >
                Apply to All PT
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextTemplates = effectiveTemplates.some((t) => t.id === draftTemplate.id)
                    ? effectiveTemplates.map((t) => (t.id === draftTemplate.id ? draftTemplate : t))
                    : [...effectiveTemplates, draftTemplate];
                  const nextAssignments: ExamTemplateAssignmentMap = { ...assignments };
                  Object.keys(examConfigs).forEach((exKey) => {
                    if (!isPtExam(examConfigs[exKey]?.code || exKey)) {
                      nextAssignments[exKey] = draftTemplate.id;
                    }
                  });
                  setHasUnsavedChanges(false);
                  onSaveTemplatesAndAssignments(
                    nextTemplates,
                    nextAssignments,
                    `Assigned "${draftTemplate.name}" to all SA exams`
                  );
                }}
                className="h-7 px-2.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
              >
                Apply to All SA
              </button>
              <button
                type="button"
                onClick={() => setShowExamMatrixDrawer(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2 py-1 rounded-md cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {Object.entries(examConfigs).map(([exId, cfg]) => {
              const currentTplId = assignments[exId] || OFFICIAL_TEMPLATE_ID;
              return (
                <div
                  key={exId}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{exId}</div>
                    <div className="text-[10px] text-slate-500 truncate">{cfg.name}</div>
                  </div>
                  <select
                    aria-label={`Template for ${exId}`}
                    value={currentTplId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      onSaveTemplatesAndAssignments(
                        effectiveTemplates,
                        { ...assignments, [exId]: nextId },
                        `Updated ${exId} report card template`
                      );
                    }}
                    className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded-md max-w-[175px] font-medium text-slate-800"
                  >
                    <option value={OFFICIAL_TEMPLATE_ID}>Built-in Official SVA</option>
                    {effectiveTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lazy-Loaded 50 Curated Report Card Templates Gallery Modal */}
      {showStarterGallery && (
        <ReportCardTemplateGalleryModal
          open={showStarterGallery}
          onClose={() => setShowStarterGallery(false)}
          selectedExamLabel={selectedExam}
          initialRemarksOption={{
            includeSubjectRemarks: draftTemplate.subjectsTable.showRemarks,
            includeClassTeacherRemarks: draftTemplate.summaryAndRemarks.showRemarksTable,
          }}
          onApplyTemplate={(spec, remarksOption) => {
            void handleApplyCatalogTemplateInDesigner(spec, remarksOption);
          }}
          onStartBlankDocument={handleStartTrueBlankCanvas}
        />
      )}

      {/* BAR 2: Focused Report Card Designer Ribbon */}
      <StudioWordRibbon
        activeTab={activeRibbonTab}
        onTabChange={setActiveRibbonTab}
        activeEditor={activeRichEditor}
        draftTemplate={draftTemplate}
        selectedSection={selectedSection}
        selectedCustomBlock={selectedCustomBlock}
        selectedBlockIds={selectedBlockIds}
        selectedCellRange={selectedCellRange}
        availableFontOptions={availableFontOptions}
        showSidePanel={showSidePanel}
        zoom={zoom}
        printReadiness={printReadiness}
        onOpenTemplatesGallery={() => {
          if (onOpenTemplateGallery) {
            onOpenTemplateGallery();
          } else {
            setShowStarterGallery((p) => !p);
          }
        }}
        onSelectSection={(sec) => {
          const nextSec = sec as DesignerSectionTarget;
          setSelectedSection(nextSec);
          if (nextSec === 'logo') {
            setSelectedBlockIds([]);
            setActiveRibbonTab('picture');
          } else if (nextSec.startsWith('block:')) {
            const bid = nextSec.replace('block:', '');
            const blk = (draftTemplate.customBlocks || []).find((b) => b.id === bid);
            setSelectedBlockIds(expandSelectionWithGroups(draftTemplate.customBlocks || [], [bid]));
            if (blk?.kind === 'image' || blk?.kind === 'photo' || blk?.kind === 'qr') {
              setActiveRibbonTab('picture');
            } else if (blk?.kind === 'table') {
              setActiveRibbonTab('table');
            }
          } else {
            setSelectedBlockIds([]);
          }
          setInspectorTab('edit');
        }}
        onRibbonFontChange={handleRibbonFontChange}
        onUpdateDraft={updateDraft}
        onUpdateSelectedBlock={updateSelectedCustomBlock}
        onAddWordBlock={handleAddCanvaBlock}
        onAddSmartTable={handleInsertSmartTablePreset}
        onAddGridTable={handleInsertCustomGridTable}
        onAddNewPage={handleAddNewPage}
        onInsertDataChip={handleInsertMergeToken}
        onBringForward={() => {
          if (!selectedCustomBlock) return;
          updateDraft((prev) => ({
            ...prev,
            customBlocks: bringCustomBlockForward(prev.customBlocks || [], selectedCustomBlock.id),
          }));
        }}
        onSendBackward={() => {
          if (!selectedCustomBlock) return;
          updateDraft((prev) => ({
            ...prev,
            customBlocks: sendCustomBlockBackward(prev.customBlocks || [], selectedCustomBlock.id),
          }));
        }}
        onDuplicateBlock={handleDuplicateCustomBlock}
        onDeleteBlock={handleDeleteCustomBlock}
        onCopySelectedBlocks={handleCopySelection}
        onCutSelectedBlocks={handleCutSelection}
        onPasteCopiedBlocks={() => {
          handlePasteSelection();
        }}
        onApplyWrapMode={handleApplyWrapModeToSelection}
        onReplaceSelectedPicture={() => {
          if (selectedSection === 'logo') {
            logoInputRef.current?.click();
          } else {
            blockImageInputRef.current?.click();
          }
        }}
        onResetSelectedPicture={() => {
          if (selectedSection === 'logo') {
            updateDraft((prev) => ({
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
            }));
          } else if (selectedSection === 'studentPhoto') {
            updateDraft((prev) => ({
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
            }));
          } else if (selectedCustomBlock) {
            updateSelectedCustomBlock((b) => ({
              ...b,
              imageHeightPx: b.kind === 'photo' ? 96 : 84,
              widthPercent: 34,
              rotationDeg: 0,
              borderStyle: 'none',
            }));
          }
        }}
        onMovePage1Section={handleMovePage1Section}
        onApplyThemePalette={handleApplyThemePalette}
        onApplyFontPairing={handleApplyFontPairing}
        onApplyModernTheme={handleApplyModernTheme}
        onApplyEditorialFontPairing={handleApplyEditorialFontPairing}
        onApplyLetterheadPreset={handleApplyLetterheadPreset}
        onApplyPageFramePreset={handleApplyPageFramePreset}
        onApplyGradingLegendPreset={handleApplyGradingLegendPreset}
        onInsertAcademicBlock={handleInsertAcademicBlock}
        onOpenQualitySuite={(tab) => setQualitySuiteModalTab(tab)}
        onTogglePrintPreview={() => setIsPrintPreviewOverlay((v) => !v)}
        isPrintPreview={isPrintPreviewOverlay}
        onGroupSelected={handleGroupSelected}
        onUngroupSelected={handleUngroupSelected}
        onAlignDistributeSelected={handleAlignDistributeSelected}
        onTableMergeCells={handleTableMergeCells}
        onTableSplitCell={handleTableSplitCell}
        onTableToggleDiagonal={handleTableToggleDiagonal}
        onTableRangeBorder={handleTableRangeBorder}
        onTableRangeVAlign={handleTableRangeVAlign}
        onTableRangeShading={handleTableRangeShading}
        onTableAddRow={() => {
          if (!selectedCustomBlock) return;
          handleAddCustomTableRowById(selectedCustomBlock.id);
        }}
        onTableDeleteRow={() => {
          if (!selectedCustomBlock || selectedCustomBlock.kind !== 'table') return;
          const targetRow =
            selectedCellRange && selectedCellRange.blockId === selectedCustomBlock.id
              ? Math.min(selectedCellRange.startRow, selectedCellRange.endRow)
              : (selectedCustomBlock.tableRows?.length || 1) - 1;
          updateSelectedCustomBlock((b) => {
            const rows = b.tableRows || [];
            if (rows.length <= 1) return b;
            return {
              ...b,
              tableRows: rows.filter((_, idx) => idx !== targetRow),
            };
          });
        }}
        onTableAddCol={() => {
          if (!selectedCustomBlock) return;
          handleAddCustomTableColById(selectedCustomBlock.id);
        }}
        onTableDeleteCol={() => {
          if (!selectedCustomBlock || selectedCustomBlock.kind !== 'table') return;
          const targetCol =
            selectedCellRange && selectedCellRange.blockId === selectedCustomBlock.id
              ? Math.min(selectedCellRange.startCol, selectedCellRange.endCol)
              : (selectedCustomBlock.tableRows?.[0]?.cells.length || 1) - 1;
          updateSelectedCustomBlock((b) => {
            const rows = b.tableRows || [];
            const colCount = rows[0]?.cells.length || 0;
            if (colCount <= 1) return b;
            const nextWidths =
              b.tableColumnWidthsPct && b.tableColumnWidthsPct.length === colCount
                ? b.tableColumnWidthsPct.filter((_, idx) => idx !== targetCol)
                : undefined;
            return {
              ...b,
              tableRows: rows.map((tr) => ({
                ...tr,
                cells: tr.cells.filter((_, idx) => idx !== targetCol),
              })),
              tableColumnWidthsPct: nextWidths,
            };
          });
        }}
        onTableAutoFitCols={() => {
          if (!selectedCustomBlock || selectedCustomBlock.kind !== 'table') return;
          updateSelectedCustomBlock((b) => {
            const colCount = b.tableRows?.[0]?.cells.length || 1;
            const equalPct = Number((100 / colCount).toFixed(1));
            return {
              ...b,
              tableColumnWidthsPct: Array.from({ length: colCount }, () => equalPct),
            };
          });
        }}
        onTableMergeTopBanner={() => {
          if (!selectedCustomBlock) return;
          updateSelectedCustomBlock((b) => toggleTableMergedTopBannerRow(b));
        }}
        onTableSyncSubjects={() => {
          if (!selectedCustomBlock) return;
          updateSelectedCustomBlock((b) =>
            populateCustomTableWithExamSubjects(b, examConfigs[selectedExam])
          );
        }}
        onAutoFitToOnePage={handleAutoFitToOnePage}
        onZoomChange={(z) => {
          setCustomZoomPct(null);
          setZoom(z);
        }}
        onToggleSidePanel={() => setShowSidePanel((p) => !p)}
        onVectorPrint={handleVectorPrint}
        onOpenFontParagraphDialog={(tab) => setFontParagraphModalTab(tab || 'fonts')}
        editingHeaderFooterZone={editingHeaderFooterZone}
        onCloseHeaderFooterMode={() => {
          setEditingHeaderFooterZone(null);
          setActiveRibbonTab('home');
        }}
        onOpenPageSetupModal={() => setShowPageSetupModal(true)}
        onOpenBordersShadingModal={() => setShowBordersShadingModal(true)}
        onOpenInsertTableModal={() => setShowInsertTableModal(true)}
        zoomPct={effectiveZoomPct}
        zoomPresetLabel={zoomPresetLabel || undefined}
        onSetZoomPct={(pct) => applyZoomPct(pct, null)}
        onFitPage={handleFitPage}
        onFitWidth={handleFitWidth}
        focusMode={focusMode}
        onToggleFocusMode={() =>
          setFocusMode((v) => {
            const next = !v;
            if (next) setActiveRibbonTab('home');
            return next;
          })
        }
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        hideTabStrip
      />

      {/* Main Report Card Canvas Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch overflow-hidden bg-[#F9FBFD] transition-colors">

        {/* Centered Document Paper Stage (Google Docs / MS Word calm desk) */}
        <div
          ref={paperDeskScrollRef}
          onScroll={handleDeskScroll}
          className={`flex-1 min-w-0 min-h-0 flex flex-col items-center px-3 sm:px-6 pt-2 pb-10 overflow-y-auto overflow-x-auto ${
            draftTemplate.pageSetup.darkCanvasMode
              ? 'bg-[#0F172A]'
              : activeViewMode === 'read-mode'
              ? 'bg-[#FAF9F5]'
              : activeViewMode === 'web-layout' || activeViewMode === 'draft'
              ? 'bg-white'
              : ''
          }`}
        >
          <div className="w-full" ref={stageSheetContainerRef}>
            {previewResult && (
              <ResponsiveA4Stage
                exactZoom
                zoom={effectiveZoomPct / 100}
                baseWidth={getPaperDimensionsMm(draftTemplate.pageSetup).widthPx}
                showRulers={false}
                extraHorizontalPadding={showMarginGuides ? 76 : 16}
                widthMm={getPaperDimensionsMm(draftTemplate.pageSetup).widthMm}
                heightMm={getPaperDimensionsMm(draftTemplate.pageSetup).heightMm}
              >
                <WordTemplateReportCardSheet
                  template={draftTemplate}
                  result={previewResult}
                  examId={selectedExam}
                  examConfig={examConfigs[selectedExam]}
                  logoFallbackSrc={logoFallbackSrc}
                  previewMode={previewMode}
                  selectedSection={selectedSection}
                  onSelectSection={(sec) => {
                    setSelectedSection(sec);
                    if (sec === 'logo' || sec === 'studentPhoto') {
                      setSelectedBlockIds([]);
                      setSelectedCellRange(null);
                      setActiveRibbonTab('picture');
                      setInspectorTab('edit');
                    } else if (sec.startsWith('block:')) {
                      const bid = sec.replace('block:', '');
                      const clickedBlock = (draftTemplate.customBlocks || []).find(
                        (b) => b.id === bid
                      );
                      setActiveTokenTargetField('activeCustomBlock');
                      if (clickedBlock?.kind === 'table') {
                        setActiveRibbonTab('table');
                      } else if (
                        clickedBlock?.kind === 'image' ||
                        clickedBlock?.kind === 'photo' ||
                        clickedBlock?.kind === 'qr'
                      ) {
                        setActiveRibbonTab('picture');
                      } else if (clickedBlock?.kind === 'shape') {
                        setActiveRibbonTab('shape');
                      }
                    } else {
                      setSelectedBlockIds([]);
                      setSelectedCellRange(null);
                    }
                  }}
                  inlineEditable={draftTemplate.pageSetup.restrictEditingMode !== 'read-only'}
                  onInlineUpdateTemplate={updateDraft}
                  onCommitUndoSnapshot={pushUndoSnapshot}
                  disablePrintRoot={isBatchPrintingClass}
                  onMoveCustomBlock={handleMoveCustomBlock}
                  onDuplicateCustomBlock={handleDuplicateCustomBlock}
                  onDeleteCustomBlock={handleDeleteCustomBlock}
                  onAddCustomTableRow={handleAddCustomTableRowById}
                  onAddCustomTableCol={handleAddCustomTableColById}
                  showMarginGuides={showMarginGuides}
                  allExamMarks={allExamMarks}
                  allExamConfigs={examConfigs}
                  onRegisterFocusedTokenInserter={(fn) => {
                    focusedSheetTokenInserterRef.current = fn;
                  }}
                  onQuickBuildFromBlankCanvas={handleQuickBuildFromBlankCanvas}
                  onCreateTextBlockAtPoint={handleCreateTextBlockAtPoint}
                  onAssembleScratchBlueprint={handleAssembleScratchBlueprint}
                  onFocusTableCell={(cell) => {
                    setActiveTableCell(cell);
                    if (cell) setActiveRibbonTab('table');
                  }}
                  selectedBlockIds={selectedBlockIds}
                  selectedCellRange={selectedCellRange}
                  onSelectCellRange={(range) => {
                    setSelectedCellRange(range);
                    if (range) setActiveRibbonTab('table');
                  }}
                  onFocusRichEditor={setActiveRichEditor}
                  onToggleSelectBlock={handleToggleSelectBlock}
                  onMarqueeSelectBlocks={(ids) => {
                    setSelectedBlockIds(ids);
                    if (ids.length > 0) {
                      setSelectedSection(`block:${ids[0]}`);
                    }
                    if (ids.length >= 2) {
                      setActiveRibbonTab('layout');
                    }
                  }}
                  onDeleteExtraPage={handleDeleteExtraPage}
                  onDuplicateExtraPage={handleDuplicateExtraPage}
                  onReorderExtraPage={handleReorderExtraPage}
                  onOpenContextMenu={setContextMenu}
                  onReplaceLogoClick={() => logoInputRef.current?.click()}
                  onReplaceBlockImageClick={() => blockImageInputRef.current?.click()}
                  onOpenMediaLibrary={() => setShowMediaLibraryModal(true)}
                  onDropImageFileOnPage={handleDropImageFileOnPage}
                  activeDrawTool={activeDrawTool}
                  drawColor={drawColor}
                  drawStrokeWidth={drawStrokeWidth}
                  showRulerStencil={showRulerStencil}
                  inkToShapeEnabled={inkToShapeEnabled}
                  highlightedFootnoteId={highlightedFootnoteId}
                  editingHeaderFooterZone={editingHeaderFooterZone}
                  onEnterHeaderFooterZone={(zone) => {
                    setEditingHeaderFooterZone(zone);
                    setSelectedSection('pageSetup');
                    setActiveRibbonTab('header-footer');
                  }}
                  activeViewMode="print-layout"
                  onOpenInsertTableModal={() => setShowInsertTableModal(true)}
                  onSwitchToReportCardLayout={() => handleToggleDocumentFlowMode('report-card')}
                  onContinuousContextChange={({ isTable, isImage }) => {
                    if (isImage) {
                      setActiveRibbonTab('picture');
                    } else if (isTable) {
                      setActiveRibbonTab((prev) => (prev !== 'table-design' ? 'table' : prev));
                    }
                  }}
                  onContinuousPaginationChange={setContinuousPagination}
                  onExitPreviewMode={() => setPreviewMode('tags')}
                />
              </ResponsiveA4Stage>
            )}
          </div>
        </div>

        {/* Optional Right-Hand Inspector Drawer (Slide-over on mobile/tablet, docked inline on lg+) */}
        {showSidePanel && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setShowSidePanel(false)}
              className="lg:hidden fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[1px]"
            />
            <div
              data-testid="word-format-side-pane"
              className="fixed inset-y-0 right-0 z-50 w-[min(340px,92vw)] shadow-2xl lg:static lg:inset-auto lg:z-auto lg:w-[330px] lg:shadow-none shrink-0 bg-white border-l border-slate-200/80 flex flex-col min-h-0 overflow-hidden"
            >
              {/* Pane Header + Close */}
              <div className="px-3.5 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Inspector</span>
                <button
                  type="button"
                  onClick={() => setShowSidePanel(false)}
                  title="Close Inspector"
                  aria-label="Close Inspector"
                  className="text-xs text-slate-400 hover:text-slate-800 px-1.5 py-0.5 rounded-md cursor-pointer"
                >
                  ✕
                </button>
              </div>
            {/* 5 Inspector Tabs */}
            <div className="grid grid-cols-5 border-b border-slate-100 bg-slate-50/50 px-1.5 pt-1 gap-0.5">
              {(
                [
                  { id: 'add', label: 'Insert', icon: Plus },
                  { id: 'tables', label: 'Tables', icon: TableIcon },
                  { id: 'chips', label: 'Fields', icon: Tags },
                  { id: 'design', label: 'Themes', icon: Palette },
                  { id: 'edit', label: 'Format', icon: Sliders },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active =
                  inspectorTab === tab.id || (tab.id === 'edit' && inspectorTab === 'page');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-medium transition-colors cursor-pointer border-b-2 ${
                      active
                        ? 'text-slate-900 border-slate-900 font-semibold'
                        : 'text-slate-500 border-transparent hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="truncate max-w-full">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Single Clean Scrollable Body for Active Word Format Pane Tab */}
            <div className="p-3.5 flex flex-col gap-3.5 flex-1 min-h-0 overflow-y-auto">
              {/* TAB: TABLES (Interactive 8x6 MS Word Table Grid Picker + 1-Click Smart Tables) */}
              {inspectorTab === 'tables' && (
                <div className="flex flex-col gap-4">
                  {/* Visual MS Word 8x6 Table Grid Picker */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        Insert Table
                      </span>
                      <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                        {tableGridHover.rows} × {tableGridHover.cols}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2.5">
                      Choose rows and columns to add a bordered table to the page.
                    </p>
                    <div
                      data-testid="word-table-grid-picker"
                      className="grid grid-cols-6 gap-1.5 p-2 bg-white border border-slate-200 rounded-lg w-fit mx-auto"
                    >
                      {Array.from({ length: 8 }, (_, rIdx) => {
                        const r = rIdx + 1;
                        return Array.from({ length: 6 }, (__, cIdx) => {
                          const c = cIdx + 1;
                          const isHighlighted =
                            r <= tableGridHover.rows && c <= tableGridHover.cols;
                          return (
                            <button
                              key={`grid-cell-${r}-${c}`}
                              type="button"
                              data-testid={`word-table-grid-cell-${r}-${c}`}
                              aria-label={`Insert ${r} by ${c} table`}
                              onMouseEnter={() => setTableGridHover({ rows: r, cols: c })}
                              onClick={() => handleInsertCustomGridTable(r, c)}
                              className={`w-6 h-5 rounded-xs border transition-colors cursor-pointer ${
                                isHighlighted
                                  ? 'bg-blue-600 border-blue-700 shadow-2xs'
                                  : 'bg-slate-100 border-slate-300 hover:border-blue-400'
                              }`}
                            />
                          );
                        });
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleInsertCustomGridTable(tableGridHover.rows, tableGridHover.cols)
                      }
                      className="mt-2.5 w-full h-8 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shadow-2xs"
                    >
                      Insert {tableGridHover.rows} × {tableGridHover.cols} Table
                    </button>
                  </div>

                  {/* Pre-Built Smart Report Card Tables (Editable Word Grids) */}
                  <div className="pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs font-bold text-slate-900">
                        Ready-Made Tables
                      </span>
                    </div>

                    {/* Side-by-Side 2-Column Pair Builder */}
                    <button
                      type="button"
                      data-testid="insert-smart-side-by-side-pair"
                      onClick={handleInsertSideBySidePair}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-indigo-950">
                          + 2-Column Side-by-Side Row (Attendance + House Merit)
                        </div>
                        <div className="text-[10.5px] text-indigo-700">
                          Drops two 48% width tables side-by-side in a single row
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-mono font-bold text-indigo-800 bg-white border border-indigo-200 px-1.5 py-0.5 rounded">
                        2-Col Row
                      </span>
                    </button>

                    {SMART_TABLE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`insert-smart-table-${preset.id}`}
                        onClick={() => handleInsertSmartTablePreset(preset.id)}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/60 hover:border-blue-300 text-left cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            + {preset.title}
                          </div>
                          <div className="text-[10.5px] text-slate-500 truncate">
                            {preset.subtitle}
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                          {preset.badge}
                        </span>
                      </button>
                    ))}

                    {/* Toggle Built-in Auto-Populated Tables */}
                    <div className="pt-2 mt-1 border-t border-slate-200 flex flex-col gap-1.5">
                      <div className="text-[11px] font-bold text-slate-700">
                        Built-In Tables
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            subjectsTable: {
                              ...prev.subjectsTable,
                              visible: !prev.subjectsTable.visible,
                            },
                          }))
                        }
                        className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                      >
                        <span>Subject Marks Table</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            draftTemplate.subjectsTable.visible
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {draftTemplate.subjectsTable.visible ? 'VISIBLE' : 'HIDDEN'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              visible: !prev.studentTable.visible,
                            },
                          }))
                        }
                        className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                      >
                        <span>Student Details Table</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            draftTemplate.studentTable.visible
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {draftTemplate.studentTable.visible ? 'VISIBLE' : 'HIDDEN'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: DATA CHIPS (1-Click Live Student Data Chips with Subject Scores) */}
              {inspectorTab === 'chips' && (
                <div className="flex flex-col gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Student Data Fields
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Click any cell or text box on the page, then select a field below to insert live student data.
                    </p>
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        'ALL',
                        'Student Profile',
                        'Exam & Totals',
                        'Subject Scores',
                        'Co-Scholastic',
                        'School & Seal',
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveChipCategory(cat)}
                        className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer border ${
                          activeChipCategory === cat
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Chips List */}
                  <div className="grid grid-cols-1 gap-1.5">
                    {MAIL_MERGE_FIELD_CATALOG.filter(
                      (f) => activeChipCategory === 'ALL' || f.category === activeChipCategory
                    ).map((field) => (
                      <button
                        key={field.token}
                        type="button"
                        onMouseDown={(e) => {
                          // Prevent stealing focus from on-sheet contentEditable cell
                          e.preventDefault();
                        }}
                        onClick={() => handleInsertMergeToken(field.token)}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-blue-50/70 hover:border-blue-300 text-left cursor-pointer transition-colors group"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 group-hover:text-blue-800 truncate">
                            {field.label}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {field.description}
                          </div>
                        </div>
                        <span className="shrink-0 text-[10.5px] font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                          {field.token}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: + ELEMENTS & 1-CLICK SMART FEATURES */}
              {inspectorTab === 'add' && (
                <div className="flex flex-col gap-4">
                  {/* Document Pages & Page Break */}
                  <div className="bg-white border border-[#D2D0CE] rounded-xs p-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#201F1E]">
                      Pages &amp; Document Breaks
                    </span>
                    <button
                      type="button"
                      data-testid="dock-add-new-page-btn"
                      onClick={handleAddNewPage}
                      className="px-2.5 py-1 text-[10.5px] font-semibold bg-[#185ABD] hover:bg-[#104A9E] text-white rounded-xs cursor-pointer"
                    >
                      + Insert Blank Page {(draftTemplate.pageSetup.extraPages?.length || 0) + 3}
                    </button>
                  </div>

                  {/* Quick Blank-Page Section Switches */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Report Card Sections
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Show or hide any built-in section on the page.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          {
                            label: 'School Crest Header',
                            active: draftTemplate.schoolHeader.visible !== false,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                schoolHeader: {
                                  ...prev.schoolHeader,
                                  visible: prev.schoolHeader.visible === false ? true : false,
                                },
                              })),
                          },
                          {
                            label: 'Exam Title Banner',
                            active: draftTemplate.titleBlock.visible !== false,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                titleBlock: {
                                  ...prev.titleBlock,
                                  visible: prev.titleBlock.visible === false ? true : false,
                                },
                              })),
                          },
                          {
                            label: 'Student Details Table',
                            active: draftTemplate.studentTable.visible,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                studentTable: {
                                  ...prev.studentTable,
                                  visible: !prev.studentTable.visible,
                                },
                              })),
                          },
                          {
                            label: 'Subject Marks Table',
                            active: draftTemplate.subjectsTable.visible,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                subjectsTable: {
                                  ...prev.subjectsTable,
                                  visible: !prev.subjectsTable.visible,
                                },
                              })),
                          },
                          {
                            label: 'Totals & Grade Strip',
                            active: draftTemplate.summaryAndRemarks.showSummaryTable,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                summaryAndRemarks: {
                                  ...prev.summaryAndRemarks,
                                  showSummaryTable: !prev.summaryAndRemarks.showSummaryTable,
                                },
                              })),
                          },
                          {
                            label: 'Teacher Remarks Box',
                            active: draftTemplate.summaryAndRemarks.showRemarksTable,
                            onClick: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                summaryAndRemarks: {
                                  ...prev.summaryAndRemarks,
                                  showRemarksTable: !prev.summaryAndRemarks.showRemarksTable,
                                },
                              })),
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.onClick}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold text-left flex items-center justify-between cursor-pointer ${
                            item.active
                              ? 'bg-blue-50 text-blue-800 border-blue-300'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="text-[9.5px] font-bold ml-1">
                            {item.active ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Report Card Smart Switches */}
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Extra Features
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          updateDraft((prev) => ({
                            ...prev,
                            schoolHeader: {
                              ...prev.schoolHeader,
                              visible: true,
                              showStudentPhotoBox: !prev.schoolHeader.showStudentPhotoBox,
                            },
                          }));
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          draftTemplate.schoolHeader.showStudentPhotoBox
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Camera className="w-3.5 h-3.5 text-blue-600" />
                          <span>Student Passport Photo Box</span>
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            draftTemplate.schoolHeader.showStudentPhotoBox
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {draftTemplate.schoolHeader.showStudentPhotoBox ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          updateDraft((prev) => ({
                            ...prev,
                            pageSetup: {
                              ...prev.pageSetup,
                              verificationQr: {
                                enabled: !prev.pageSetup.verificationQr?.enabled,
                                placement:
                                  prev.pageSetup.verificationQr?.placement || 'page1BottomRight',
                                sizePx: prev.pageSetup.verificationQr?.sizePx ?? 64,
                                caption:
                                  prev.pageSetup.verificationQr?.caption ||
                                  'Scan to Verify · {{Verification_Code}}',
                              },
                            },
                          }));
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          draftTemplate.pageSetup.verificationQr?.enabled
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <QrCode className="w-3.5 h-3.5 text-blue-600" />
                          <span>Digital Verification QR Seal</span>
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            draftTemplate.pageSetup.verificationQr?.enabled
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {draftTemplate.pageSetup.verificationQr?.enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          updateDraft((prev) => {
                            const nextEnabled = !prev.cumulative?.enabled;
                            const defaultTerms: WordCumulativeExamTerm[] = [
                              { examId: 'PT-1', label: 'PT-1', weightPercent: 10 },
                              { examId: 'SA-1', label: 'SA-1', weightPercent: 40 },
                              { examId: 'PT-2', label: 'PT-2', weightPercent: 10 },
                              { examId: 'SA-2', label: 'SA-2', weightPercent: 40 },
                            ];
                            return {
                              ...prev,
                              subjectsTable: { ...prev.subjectsTable, visible: true },
                              cumulative: {
                                enabled: nextEnabled,
                                terms:
                                  prev.cumulative?.terms && prev.cumulative.terms.length > 0
                                    ? prev.cumulative.terms
                                    : defaultTerms,
                                showWeightedFinalColumn:
                                  prev.cumulative?.showWeightedFinalColumn ?? true,
                                showPromotionLine: prev.cumulative?.showPromotionLine ?? true,
                                promotionTemplate:
                                  prev.cumulative?.promotionTemplate ||
                                  'RESULT: {{Promotion_Status}} · CUMULATIVE SCORE: {{Percentage}} ({{Grade}})',
                              },
                            };
                          });
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          draftTemplate.cumulative?.enabled
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <TableIcon className="w-3.5 h-3.5 text-blue-600" />
                          <span>Annual Multi-Term Columns</span>
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            draftTemplate.cumulative?.enabled
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {draftTemplate.cumulative?.enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Click-to-Insert Building Blocks */}
                  <div className="pt-3 border-t border-slate-200">
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Insert Elements
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2.5">
                      Click any element to add it to the page. Drag handles to resize or move.
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectorTab('tables')}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-left cursor-pointer transition-colors"
                      >
                        <TableIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-emerald-950">
                            + Custom Table...
                          </div>
                          <div className="text-[10.5px] text-emerald-700">
                            Choose rows and columns
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleAddCanvaPresetBlock('coScholasticTable');
                        }}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-left cursor-pointer transition-colors"
                      >
                        <TableIcon className="w-4 h-4 text-blue-700 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-blue-950">
                            + Co-Scholastic &amp; Discipline Table
                          </div>
                          <div className="text-[10.5px] text-blue-700">
                            Work Ed, Art, Health &amp; PE, Discipline grades
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleAddCanvaPresetBlock('studentProfileGrid');
                        }}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer transition-colors"
                      >
                        <Grid className="w-4 h-4 text-indigo-600 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            + Compact Student Profile Grid
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            3-column student details box
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleAddCanvaPresetBlock('attendanceHealthGrid');
                        }}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer transition-colors"
                      >
                        <TableIcon className="w-4 h-4 text-teal-600 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            + Attendance, Health &amp; Promotion Grid
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            Attendance, Height/Weight, House &amp; Promotion strip
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleAddCanvaPresetBlock('signatureStrip');
                        }}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer transition-colors"
                      >
                        <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            + 3-Column Signature Strip (Page 1)
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            Class Teacher, Principal &amp; Parent sign boxes on Page 1
                          </div>
                        </div>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCanvaBlock('banner');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>+ Callout Banner</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCanvaPresetBlock('houseMeritCard');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                          <span>+ House Merit Box</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCanvaBlock('text');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Type className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>+ Text Box</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCanvaBlock('image');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>+ Seal / Stamp</span>
                        </button>
                        <button
                          type="button"
                          data-testid="palette-add-photo-box"
                          onClick={() => {
                            handleAddCanvaBlock('photo');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>+ Student Photo</span>
                        </button>
                        <button
                          type="button"
                          data-testid="palette-add-qr-seal"
                          onClick={() => {
                            handleAddCanvaBlock('qr');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5 text-slate-800 shrink-0" />
                          <span>+ QR Code</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCanvaBlock('divider');
                          }}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          <span>+ Divider Line</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>Upload Crest</span>
                        </button>
                      </div>

                    </div>
                  </div>

                  {/* Starter Layouts */}
                  <div className="pt-3 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        Starter Layouts
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Replace the page with a complete set of editable tables and text boxes.
                    </p>
                    {SCRATCH_BLUEPRINT_PRESETS.map((bp) => (
                      <button
                        key={bp.id}
                        type="button"
                        data-testid={`palette-scratch-blueprint-${bp.id}`}
                        onClick={() => handleAssembleScratchBlueprint(bp.id)}
                        className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border border-blue-200/80 bg-blue-50/40 hover:bg-blue-100/70 text-left cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {bp.title}
                          </div>
                          <div className="text-[10.5px] text-slate-600 truncate">
                            {bp.subtitle}
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] font-mono font-bold text-blue-800 bg-white border border-blue-200 px-1.5 py-0.5 rounded">
                          {bp.badge}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Reusable "My Saved Blocks" Component Library */}
                  {(savedBlocks.length > 0 || selectedCustomBlock) && (
                    <div
                      data-testid="my-saved-custom-blocks-library"
                      className="pt-3 border-t border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                          <Save className="w-3.5 h-3.5 text-emerald-600" />
                          <span>My Saved Blocks ({savedBlocks.length})</span>
                        </span>
                        {selectedCustomBlock && (
                          <button
                            type="button"
                            onClick={() => handleSaveCustomBlockToLibrary(selectedCustomBlock)}
                            className="px-2 py-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                          >
                            + Save Active Block
                          </button>
                        )}
                      </div>
                      {savedBlocks.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          Click <strong>+ Save Active Block</strong> to store your customized table or banner for reuse across any exam template.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {savedBlocks.map((preset) => (
                            <div
                              key={preset.id}
                              className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/40 text-xs"
                            >
                              <div className="min-w-0 truncate">
                                <span className="text-[10px] font-mono uppercase font-bold text-emerald-800 bg-white border border-emerald-200 px-1 py-0.5 rounded mr-1.5">
                                  {preset.block.kind}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">
                                  {preset.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`insert-saved-custom-block-${preset.id}`}
                                  onClick={() => handleInsertSavedCustomBlock(preset)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded cursor-pointer"
                                >
                                  + Insert
                                </button>
                                <button
                                  type="button"
                                  title="Remove from My Saved Blocks"
                                  onClick={() => handleDeleteSavedCustomBlock(preset.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Custom Canvas Blocks & Layers Outline */}
                  {(draftTemplate.customBlocks || []).length > 0 && (
                    <div
                      data-testid="custom-canvas-layers-outline"
                      className="pt-3 border-t border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-blue-600" />
                          <span>Canvas Blocks &amp; Layers ({(draftTemplate.customBlocks || []).length})</span>
                        </span>
                      </div>
                      <div className="space-y-1">
                        {(draftTemplate.customBlocks || []).map((blk, bIdx) => {
                          const isSelected = selectedSection === `block:${blk.id}`;
                          const isFree = blk.layoutMode === 'free';
                          const label =
                            blk.title?.trim() ||
                            (blk.kind === 'table'
                              ? `${blk.tableRows?.length || 0}×${blk.tableRows?.[0]?.cells.length || 0} Word Table`
                              : `${blk.kind.toUpperCase()} Block ${bIdx + 1}`);
                          const isDragOver =
                            dragOverLayerIdx === bIdx &&
                            draggedLayerIdx !== null &&
                            draggedLayerIdx !== bIdx;
                          return (
                            <div
                              key={blk.id}
                              draggable
                              onDragStart={() => setDraggedLayerIdx(bIdx)}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (dragOverLayerIdx !== bIdx) {
                                  setDragOverLayerIdx(bIdx);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (draggedLayerIdx !== null && draggedLayerIdx !== bIdx) {
                                  const fromIdx = draggedLayerIdx;
                                  const toIdx = bIdx;
                                  updateDraft((prev) => ({
                                    ...prev,
                                    customBlocks: reorderCustomBlocksByIndex(
                                      prev.customBlocks || [],
                                      fromIdx,
                                      toIdx
                                    ),
                                  }));
                                }
                                setDraggedLayerIdx(null);
                                setDragOverLayerIdx(null);
                              }}
                              onDragEnd={() => {
                                setDraggedLayerIdx(null);
                                setDragOverLayerIdx(null);
                              }}
                              onClick={() => {
                                setSelectedSection(`block:${blk.id}`);
                                setInspectorTab('edit');
                              }}
                              className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                isDragOver
                                  ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-400'
                                  : isSelected
                                  ? 'bg-blue-50 border-blue-400 text-blue-950 font-semibold'
                                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <GripVertical
                                  className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab"
                                  aria-label="Drag to reorder layer"
                                />
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                                  {isFree
                                    ? 'FREE'
                                    : blk.blockAlign === 'inline-3col'
                                    ? '3-COL'
                                    : blk.blockAlign === 'inline-row'
                                    ? '2-COL'
                                    : 'FLOW'}
                                </span>
                                <span className="truncate">{label}</span>
                              </div>
                              <div
                                className="flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  title="Move Layer Up"
                                  onClick={() => handleMoveCustomBlock(blk.id, 'up')}
                                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Move Layer Down"
                                  onClick={() => handleMoveCustomBlock(blk.id, 'down')}
                                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Duplicate Block"
                                  onClick={() => handleDuplicateCustomBlock(blk.id)}
                                  className="p-1 text-slate-500 hover:text-blue-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Delete Block"
                                  onClick={() => handleDeleteCustomBlock(blk.id)}
                                  className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: THEMES, COLOR PALETTES & WEBFONTS */}
              {inspectorTab === 'design' && (
                <div className="flex flex-col gap-4">
                  {/* Color Themes */}
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Color Themes
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Updates header color, paper tint, outer frame, and table shading.
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {CANVA_THEME_PALETTES.map((palette) => {
                        const isActive =
                          draftTemplate.typography.schoolNameColor.toUpperCase() ===
                            palette.schoolNameColor.toUpperCase() &&
                          (draftTemplate.pageSetup.pageBackgroundTint || '#FFFFFF').toUpperCase() ===
                            palette.pageBackgroundTint.toUpperCase();
                        return (
                          <button
                            key={palette.id}
                            type="button"
                            onClick={() => handleApplyThemePalette(palette.id)}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-300'
                                : 'bg-slate-50/80 border-slate-200 hover:bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {palette.name}
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate">
                                {palette.tagline}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {palette.swatches.map((hex, i) => (
                                <span
                                  key={`${palette.id}-sw-${i}`}
                                  className="w-4 h-4 rounded-full border border-slate-300"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Pairings */}
                  <div className="pt-3 border-t border-slate-200">
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Font Pairings
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {CANVA_FONT_PAIRINGS.map((pairing) => {
                        const isActive =
                          draftTemplate.typography.schoolNameFont === pairing.schoolNameFont &&
                          draftTemplate.typography.bodyFont === pairing.bodyFont;
                        return (
                          <button
                            key={pairing.id}
                            type="button"
                            onClick={() => handleApplyFontPairing(pairing.id)}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-300'
                                : 'bg-slate-50/80 border-slate-200 hover:bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {pairing.name}
                              </div>
                              <div className="text-[10.5px] font-semibold text-blue-700 truncate">
                                {pairing.previewLabel}
                              </div>
                            </div>
                            {isActive && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Fonts */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col gap-2.5">
                    <div className="text-xs font-bold text-slate-900">
                      Custom Fonts
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Apply Imported Font To:
                      </label>
                      <select
                        value={fontApplyTarget}
                        onChange={(e) =>
                          setFontApplyTarget(
                            e.target.value as 'body' | 'schoolName' | 'affiliation' | 'address'
                          )
                        }
                        className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium"
                      >
                        <option value="body">Report Card Body &amp; Tables</option>
                        <option value="schoolName">School Name Header</option>
                        <option value="affiliation">CBSE Affiliation Line</option>
                        <option value="address">Address &amp; Email Line</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {CURATED_GOOGLE_WEBFONTS.map((wf) => (
                        <button
                          key={wf.familyName}
                          type="button"
                          onClick={() => handleImportGoogleFont(wf.familyName, true)}
                          className="px-2.5 py-1.5 text-left text-xs bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg cursor-pointer flex items-center justify-between"
                        >
                          <span className="font-semibold truncate">{wf.familyName}</span>
                          <span className="text-[10px] text-slate-400">{wf.category}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={customGoogleFontInput}
                        onChange={(e) => setCustomGoogleFontInput(e.target.value)}
                        placeholder="Any Google Font (e.g. Poppins, Lora)..."
                        className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleImportGoogleFont(customGoogleFontInput, true)}
                        className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shrink-0"
                      >
                        Import
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => fontFileInputRef.current?.click()}
                      className="w-full h-8 px-3 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Font File (.ttf / .otf / .woff2)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 4: DOCUMENT LAYERS, SECTION ORDER & PAPER SETUP */}
              {inspectorTab === 'page' && (
                <div className="flex flex-col gap-4">
                  {/* Document Layers with Eye Visibility Toggles & Reordering */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">
                        Document Layers (Show / Hide / Reorder)
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectorTab('edit')}
                        className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        ← Back to Element Editor
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Click the eye icon to hide or show any section, or use arrows to reorder Page 1 tables.
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {(
                        [
                          {
                            id: 'header' as DesignerSectionTarget,
                            label: 'School Header & Crest',
                            visible: draftTemplate.schoolHeader.visible !== false,
                            onToggle: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                schoolHeader: {
                                  ...prev.schoolHeader,
                                  visible: prev.schoolHeader.visible === false ? true : false,
                                },
                              })),
                          },
                          {
                            id: 'title' as DesignerSectionTarget,
                            label: 'Report Card Title & Exam Heading',
                            visible: draftTemplate.titleBlock.visible !== false,
                            onToggle: () =>
                              updateDraft((prev) => ({
                                ...prev,
                                titleBlock: {
                                  ...prev.titleBlock,
                                  visible: prev.titleBlock.visible === false ? true : false,
                                },
                              })),
                          },
                        ]
                      ).map((sec) => (
                        <div
                          key={sec.id}
                          onClick={() => {
                            setSelectedSection(sec.id);
                            setInspectorTab('edit');
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            selectedSection === sec.id
                              ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                              : sec.visible
                              ? 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                              : 'bg-slate-50/50 text-slate-400 border-slate-200/50 line-through'
                          }`}
                        >
                          <span className="truncate">{sec.label}</span>
                          <button
                            type="button"
                            title={sec.visible ? `Hide ${sec.label}` : `Show ${sec.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              sec.onToggle();
                            }}
                            className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer shrink-0"
                          >
                            {sec.visible ? (
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </button>
                        </div>
                      ))}

                      {normalizePage1SectionOrder(draftTemplate.pageSetup.sectionOrder).map(
                        (secId, idx, list) => {
                          const labelMap: Record<WordPage1SectionId, string> = {
                            studentTable: 'Student Details Table',
                            subjectsTable: 'Subject Marks Table',
                            summary: 'Summary & Totals Strip',
                            remarks: 'Teacher Remarks Box',
                          };
                          const isSecVisible =
                            secId === 'studentTable'
                              ? draftTemplate.studentTable.visible
                              : secId === 'subjectsTable'
                              ? draftTemplate.subjectsTable.visible
                              : secId === 'summary'
                              ? draftTemplate.summaryAndRemarks.showSummaryTable
                              : draftTemplate.summaryAndRemarks.showRemarksTable;
                          return (
                            <div
                              key={secId}
                              onClick={() => {
                                setSelectedSection(secId);
                                setInspectorTab('edit');
                              }}
                              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs border transition-colors cursor-pointer ${
                                selectedSection === secId
                                  ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                                  : isSecVisible
                                  ? 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                                  : 'bg-slate-50/50 text-slate-400 border-slate-200/50 line-through'
                              }`}
                            >
                              <span className="truncate">
                                {idx + 1}. {labelMap[secId]}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title={isSecVisible ? `Hide ${labelMap[secId]}` : `Show ${labelMap[secId]}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateDraft((prev) => {
                                      if (secId === 'studentTable') {
                                        return {
                                          ...prev,
                                          studentTable: {
                                            ...prev.studentTable,
                                            visible: !prev.studentTable.visible,
                                          },
                                        };
                                      }
                                      if (secId === 'subjectsTable') {
                                        return {
                                          ...prev,
                                          subjectsTable: {
                                            ...prev.subjectsTable,
                                            visible: !prev.subjectsTable.visible,
                                          },
                                        };
                                      }
                                      if (secId === 'summary') {
                                        return {
                                          ...prev,
                                          summaryAndRemarks: {
                                            ...prev.summaryAndRemarks,
                                            showSummaryTable: !prev.summaryAndRemarks.showSummaryTable,
                                          },
                                        };
                                      }
                                      return {
                                        ...prev,
                                        summaryAndRemarks: {
                                          ...prev.summaryAndRemarks,
                                          showRemarksTable: !prev.summaryAndRemarks.showRemarksTable,
                                        },
                                      };
                                    });
                                  }}
                                  className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                                >
                                  {isSecVisible ? (
                                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMovePage1Section(secId, 'up');
                                  }}
                                  title="Move section up"
                                  className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === list.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMovePage1Section(secId, 'down');
                                  }}
                                  title="Move section down"
                                  className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        }
                      )}

                      <div
                        onClick={() => {
                          setSelectedSection('page2');
                          setInspectorTab('edit');
                        }}
                        className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          selectedSection === 'page2'
                            ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                            : draftTemplate.pageSetup.showPage2GradingAndSignatures
                            ? 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                            : 'bg-slate-50/50 text-slate-400 border-slate-200/50 line-through'
                        }`}
                      >
                        <span className="truncate">Page 2: Grading Scale &amp; Signatures</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: {
                                ...prev.pageSetup,
                                showPage2GradingAndSignatures:
                                  !prev.pageSetup.showPage2GradingAndSignatures,
                              },
                            }));
                          }}
                          className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer shrink-0"
                        >
                          {draftTemplate.pageSetup.showPage2GradingAndSignatures ? (
                            <Eye className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </div>

                      {(draftTemplate.customBlocks || []).map((blk, idx) => {
                        const secId: DesignerSectionTarget = `block:${blk.id}`;
                        return (
                          <div
                            key={blk.id}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs border cursor-pointer ${
                              selectedSection === secId
                                ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                                : 'bg-slate-50 text-slate-800 border-slate-200'
                            }`}
                            onClick={() => {
                              setSelectedSection(secId);
                              setActiveTokenTargetField('activeCustomBlock');
                              setInspectorTab('edit');
                            }}
                          >
                            <span className="truncate">
                              Custom Block #{idx + 1}: {blk.title || blk.kind.toUpperCase()}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCustomBlock(blk.id);
                              }}
                              className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                              title="Delete block"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Paper Size, Orientation, Margins, Frame, Paper Tint & Watermark */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col gap-3">
                    <div className="text-xs font-bold text-slate-900">
                      Paper Size, Orientation, Frame &amp; Watermark
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-medium text-slate-600 block mb-1">
                          Paper Size
                        </label>
                        <select
                          value={draftTemplate.pageSetup.paperSize || 'A4'}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: {
                                ...prev.pageSetup,
                                paperSize: e.target.value as WordPaperSize,
                              },
                            }))
                          }
                          className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          {(Object.keys(PAPER_SIZE_SPECS) as WordPaperSize[]).map((sz) => (
                            <option key={sz} value={sz}>
                              {PAPER_SIZE_SPECS[sz].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-slate-600 block mb-1">
                          Orientation
                        </label>
                        <select
                          aria-label="Page Orientation"
                          value={draftTemplate.pageSetup.orientation || 'portrait'}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: {
                                ...prev.pageSetup,
                                orientation: e.target.value as 'portrait' | 'landscape',
                              },
                            }))
                          }
                          className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          <option value="portrait">Portrait</option>
                          <option value="landscape">Landscape</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-medium text-slate-600 block">
                        Outer Page Frame &amp; Frame Color
                      </label>
                      <select
                        value={draftTemplate.pageSetup.pageBorderStyle || 'none'}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            pageSetup: {
                              ...prev.pageSetup,
                              pageBorderStyle: e.target.value as WordBorderStyle,
                            },
                          }))
                        }
                        className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value="none">No Frame (Official)</option>
                        <option value="double">2-Line Certificate Frame</option>
                        <option value="single">Single Line Frame</option>
                        <option value="thick">Thick Frame</option>
                      </select>
                      {draftTemplate.pageSetup.pageBorderStyle &&
                        draftTemplate.pageSetup.pageBorderStyle !== 'none' && (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10.5px] text-slate-600 font-medium">
                              Frame Color:
                            </span>
                            <div className="flex items-center gap-1.5">
                              {[
                                { hex: '#000000', title: 'Classic Black' },
                                { hex: '#1E3A8A', title: 'Royal Navy' },
                                { hex: '#92400E', title: 'Heritage Gold' },
                                { hex: '#881337', title: 'Academic Maroon' },
                                { hex: '#065F46', title: 'Emerald Green' },
                              ].map((sw) => (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  title={sw.title}
                                  data-testid={`page-border-color-${sw.hex}`}
                                  onClick={() =>
                                    updateDraft((prev) => ({
                                      ...prev,
                                      pageSetup: {
                                        ...prev.pageSetup,
                                        pageBorderColor: sw.hex,
                                      },
                                    }))
                                  }
                                  className={`w-5 h-5 rounded-md border cursor-pointer ${
                                    (draftTemplate.pageSetup.pageBorderColor || '#000000') === sw.hex
                                      ? 'ring-2 ring-blue-600 border-white'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: sw.hex }}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(['topMm', 'rightMm', 'bottomMm', 'leftMm'] as const).map((side) => (
                        <div key={side}>
                          <label className="text-[10px] font-medium text-slate-500 capitalize block mb-0.5">
                            {side.replace('Mm', '')} (mm)
                          </label>
                          <input
                            type="number"
                            min={4}
                            max={30}
                            value={draftTemplate.pageSetup.margins[side]}
                            onChange={(e) =>
                              updateDraft((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  margins: {
                                    ...prev.pageSetup.margins,
                                    [side]: Number(e.target.value) || 12,
                                  },
                                },
                              }))
                            }
                            className="w-full h-7 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">Paper Tint:</span>
                      <div className="flex items-center gap-1.5">
                        {['#FFFFFF', '#FFFDF7', '#F8FAFC', '#FEFCE8'].map((tint) => (
                          <button
                            key={tint}
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                pageSetup: { ...prev.pageSetup, pageBackgroundTint: tint },
                              }))
                            }
                            className={`w-6 h-6 rounded-md border cursor-pointer ${
                              (draftTemplate.pageSetup.pageBackgroundTint || '#FFFFFF') === tint
                                ? 'ring-2 ring-blue-600 border-slate-900'
                                : 'border-slate-300'
                            }`}
                            style={{ backgroundColor: tint }}
                          />
                        ))}
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(draftTemplate.pageSetup.watermark?.enabled)}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            pageSetup: {
                              ...prev.pageSetup,
                              watermark: {
                                enabled: e.target.checked,
                                mode: prev.pageSetup.watermark?.mode || 'crest',
                                text: prev.pageSetup.watermark?.text || '{{School_Name}}',
                                opacity: prev.pageSetup.watermark?.opacity ?? 0.08,
                                sizePx: prev.pageSetup.watermark?.sizePx ?? 260,
                                rotationDeg: prev.pageSetup.watermark?.rotationDeg ?? -24,
                              },
                            },
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Enable Background Crest / Text Watermark</span>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 5: EDIT SELECTED ELEMENT & QUICK PAGE SETUP */}
              {inspectorTab === 'edit' && (
                <div className="flex flex-col gap-3">
                  {/* Top Bar inside Edit & Page: Quick Paper Size & Layers Link */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-700">Paper:</span>
                      <select
                        value={draftTemplate.pageSetup.paperSize || 'A4'}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            pageSetup: {
                              ...prev.pageSetup,
                              paperSize: e.target.value as WordPaperSize,
                            },
                          }))
                        }
                        className="h-7 px-2 text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-md"
                      >
                        {(Object.keys(PAPER_SIZE_SPECS) as WordPaperSize[]).map((sz) => (
                          <option key={sz} value={sz}>
                            {PAPER_SIZE_SPECS[sz].shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('page')}
                      className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                    >
                      <Layers className="w-3 h-3" />
                      <span>Margins &amp; Setup →</span>
                    </button>
                  </div>

                  {/* Interactive Canva Layers & Groups Quick Manager */}
                  {(draftTemplate.customBlocks || []).length > 0 && (
                    <div
                      data-testid="canva-layers-groups-panel"
                      className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-bold text-slate-700 inline-flex items-center gap-1">
                          <Layers className="w-3 h-3 text-blue-600" />
                          <span>Layers &amp; Groups ({(draftTemplate.customBlocks || []).length})</span>
                        </span>
                        {selectedBlockIds.length >= 2 && (
                          <button
                            type="button"
                            onClick={handleGroupSelected}
                            className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            Group ({selectedBlockIds.length})
                          </button>
                        )}
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                        {[...(draftTemplate.customBlocks || [])]
                          .sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0))
                          .map((blk) => {
                            const isSel =
                              selectedSection === `block:${blk.id}` ||
                              selectedBlockIds.includes(blk.id);
                            const pNum = blk.pageNumber ?? blk.page ?? 1;
                            return (
                              <div
                                key={`layer-${blk.id}`}
                                onClick={(e) => {
                                  handleToggleSelectBlock(blk.id, e.shiftKey);
                                  setSelectedSection(`block:${blk.id}`);
                                }}
                                className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md text-[10.5px] cursor-pointer border transition-colors ${
                                  isSel
                                    ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <span className="truncate flex-1">
                                  <span className="font-mono text-[9.5px] text-slate-400 mr-1">
                                    P{pNum}
                                  </span>
                                  {blk.vectorGraphicId
                                    ? `Icon: ${blk.vectorGraphicId}`
                                    : blk.curveAngleDeg
                                    ? `Curved: ${(blk.title || 'Text').slice(0, 14)}`
                                    : `${blk.kind.toUpperCase()}: ${(blk.title || blk.contentTemplate || 'Element').slice(0, 16)}`}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {blk.groupId && (
                                    <span className="text-[9px] font-mono text-indigo-700 font-bold">
                                      GRP
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    title={blk.locked ? 'Unlock Layer' : 'Lock Layer'}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateDraft((prev) => ({
                                        ...prev,
                                        customBlocks: (prev.customBlocks || []).map((x) =>
                                          x.id === blk.id ? { ...x, locked: !x.locked } : x
                                        ),
                                      }));
                                    }}
                                    className={`p-0.5 rounded cursor-pointer ${
                                      blk.locked ? 'text-amber-700' : 'text-slate-400 hover:text-slate-700'
                                    }`}
                                  >
                                    {blk.locked ? (
                                      <Lock className="w-3 h-3" />
                                    ) : (
                                      <Unlock className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

            {selectedCustomBlock && (
              <>
                <div className="flex items-center justify-between gap-1 flex-wrap">
                  <h3 className="text-xs font-bold text-slate-900 truncate">
                    Custom Block Inspector ({selectedCustomBlock.kind.toUpperCase()})
                  </h3>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedCustomBlock((b) => ({ ...b, locked: !b.locked }))
                      }
                      title={selectedCustomBlock.locked ? 'Unlock Block' : 'Lock Block Position'}
                      className={`p-1 border rounded cursor-pointer ${
                        selectedCustomBlock.locked
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      {selectedCustomBlock.locked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopiedBlockStyle(extractCustomBlockStyle(selectedCustomBlock))}
                      title="Format Painter — Copy Formatting Style"
                      className="px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <Paintbrush className="w-3 h-3 text-blue-600" />
                      <span>Copy Style</span>
                    </button>
                    {copiedBlockStyle && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedCustomBlock((b) =>
                            applyCustomBlockStyle(b, copiedBlockStyle)
                          )
                        }
                        title="Paste Copied Formatting Style onto this Block"
                        className="px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                      >
                        Paste Style
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="inspector-save-custom-block-btn"
                      onClick={() => handleSaveCustomBlockToLibrary(selectedCustomBlock)}
                      title="Save this block to My Saved Blocks library for 1-click reuse"
                      className="px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <Save className="w-3 h-3" />
                      <span>Save Block</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveCustomBlock(selectedCustomBlock.id, 'up')}
                      title="Move Block Up"
                      className="p-1 text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveCustomBlock(selectedCustomBlock.id, 'down')}
                      title="Move Block Down"
                      className="p-1 text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateCustomBlock(selectedCustomBlock.id)}
                      title="Duplicate Block"
                      className="p-1 text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomBlock(selectedCustomBlock.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Page Placement & Text Columns (MS Word Layout) */}
                <div className="p-2.5 bg-white border border-[#D2D0CE] rounded-xs space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5 text-[10.5px] font-semibold text-[#323130]">
                      <span>Target Page</span>
                      <select
                        aria-label="Block Target Page"
                        value={selectedCustomBlock.pageNumber ?? selectedCustomBlock.page}
                        onChange={(e) => {
                          const pg = Number(e.target.value);
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            page: pg === 2 ? 2 : 1,
                            pageNumber: pg,
                          }));
                        }}
                        className="h-7 px-1.5 text-[11px] bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
                      >
                        <option value={1}>Page 1</option>
                        <option value={2}>Page 2</option>
                        {(draftTemplate.pageSetup.extraPages || []).map((ep) => (
                          <option key={ep.id} value={ep.pageNumber}>
                            {ep.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10.5px] font-semibold text-[#323130]">
                      <span>Text Columns</span>
                      <select
                        value={selectedCustomBlock.columnsCount || 1}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            columnsCount: Number(e.target.value) as 1 | 2 | 3,
                          }))
                        }
                        className="h-7 px-1.5 text-[11px] bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
                      >
                        <option value={1}>1 Column</option>
                        <option value={2}>2 Columns</option>
                        <option value={3}>3 Columns</option>
                      </select>
                    </label>
                  </div>
                </div>

                {/* Text Wrapping Mode (In Line with Text vs Floating Position) & Dimensions */}
                <div className="p-2.5 bg-white border border-[#D2D0CE] rounded-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#323130]">
                      Text Wrapping:
                    </span>
                    <div className="inline-flex rounded-xs border border-[#C8C6C4] bg-white p-0.5">
                      {(
                        [
                          { id: 'flow' as WordBlockLayoutMode, label: 'In Line with Text' },
                          { id: 'free' as WordBlockLayoutMode, label: 'Floating Position' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              layoutMode: m.id,
                              xMm: b.xMm ?? draftTemplate.pageSetup.margins.leftMm ?? 12,
                              yMm: b.yMm ?? 40,
                            }))
                          }
                          className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-md cursor-pointer ${
                            (selectedCustomBlock.layoutMode || 'flow') === m.id
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                        Width ({selectedCustomBlock.widthPercent || 100}%)
                      </label>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={selectedCustomBlock.widthPercent || 100}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            widthPercent: Number(e.target.value) || 100,
                          }))
                        }
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                        Min Height ({selectedCustomBlock.minHeightPx || 40}px)
                      </label>
                      <input
                        type="range"
                        min={24}
                        max={360}
                        value={selectedCustomBlock.minHeightPx || 40}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            minHeightPx: Number(e.target.value) || 40,
                          }))
                        }
                        className="w-full accent-blue-600"
                      />
                    </div>
                  </div>

                  {/* Horizontal Block Placement (Word Flow) OR 1-Click Page Snap & Nudge (Canva Free Drag) */}
                  {(selectedCustomBlock.layoutMode || 'flow') === 'flow' ? (
                    <div className="pt-1.5 border-t border-slate-200/80">
                      <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                        Horizontal Placement &amp; Multi-Column Row
                      </label>
                      <div className="grid grid-cols-5 gap-1">
                        {(
                          [
                            { id: 'left' as WordBlockHorizontalAlign, label: 'Left' },
                            { id: 'center' as WordBlockHorizontalAlign, label: 'Center' },
                            { id: 'right' as WordBlockHorizontalAlign, label: 'Right' },
                            { id: 'inline-row' as WordBlockHorizontalAlign, label: '2-Col' },
                            { id: 'inline-3col' as WordBlockHorizontalAlign, label: '3-Col' },
                          ] as const
                        ).map((pos) => {
                          const currentPos = selectedCustomBlock.blockAlign || 'center';
                          return (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() =>
                                updateSelectedCustomBlock((b) => ({
                                  ...b,
                                  blockAlign: pos.id,
                                  widthPercent:
                                    pos.id === 'inline-3col'
                                      ? 32
                                      : pos.id === 'inline-row' && (b.widthPercent || 100) > 60
                                      ? 48
                                      : (pos.id === 'left' || pos.id === 'center' || pos.id === 'right') &&
                                        (b.blockAlign === 'inline-row' || b.blockAlign === 'inline-3col')
                                      ? 100
                                      : b.widthPercent,
                                }))
                              }
                              className={`py-1 px-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                                currentPos === pos.id
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {pos.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1.5 border-t border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-slate-600">
                          1-Click Page Snap &amp; 1mm Nudge
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          X: {selectedCustomBlock.xMm ?? 15}mm · Y: {selectedCustomBlock.yMm ?? 38}mm
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'left', label: 'Snap Left' },
                            { id: 'center', label: 'Snap Center' },
                            { id: 'right', label: 'Snap Right' },
                            { id: 'top', label: 'Snap Top' },
                            { id: 'middle', label: 'Snap Middle' },
                            { id: 'bottom', label: 'Snap Bottom' },
                          ] as const
                        ).map((snap) => (
                          <button
                            key={snap.id}
                            type="button"
                            onClick={() =>
                              updateSelectedCustomBlock((b) =>
                                alignCustomBlockOnPage(b, snap.id, draftTemplate.pageSetup)
                              )
                            }
                            className="py-1 px-1.5 rounded-md text-[10px] font-semibold bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 cursor-pointer"
                          >
                            {snap.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              nudgeCustomBlockMm(b, -1, 0, draftTemplate.pageSetup)
                            )
                          }
                          className="py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          ← 1mm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              nudgeCustomBlockMm(b, 0, -1, draftTemplate.pageSetup)
                            )
                          }
                          className="py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          ↑ 1mm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              nudgeCustomBlockMm(b, 0, 1, draftTemplate.pageSetup)
                            )
                          }
                          className="py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          ↓ 1mm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              nudgeCustomBlockMm(b, 1, 0, draftTemplate.pageSetup)
                            )
                          }
                          className="py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          1mm →
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200/70">
                        <span className="text-[10px] font-semibold text-slate-600">
                          Layer Stack (Z: {selectedCustomBlock.zIndex ?? 10})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid="inspector-bring-forward-btn"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                customBlocks: bringCustomBlockForward(
                                  prev.customBlocks || [],
                                  selectedCustomBlock.id
                                ),
                              }))
                            }
                            className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-50 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Bring Front
                          </button>
                          <button
                            type="button"
                            data-testid="inspector-send-backward-btn"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                customBlocks: sendCustomBlockBackward(
                                  prev.customBlocks || [],
                                  selectedCustomBlock.id
                                ),
                              }))
                            }
                            className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Send Back
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Page Location
                    </label>
                    <select
                      value={selectedCustomBlock.placement}
                      onChange={(e) => {
                        const placement =
                          e.target.value as WordCustomElementBlock['placement'];
                        updateSelectedCustomBlock((b) => ({
                          ...b,
                          page: placement === 'page2Bottom' ? 2 : 1,
                          placement,
                        }));
                      }}
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="beforeStudentTable">Page 1 · Above Student Table</option>
                      <option value="afterStudentTable">Page 1 · Below Student Table</option>
                      <option value="afterSubjectsTable">Page 1 · Below Marks Table</option>
                      <option value="afterRemarksTable">Page 1 · Below Teacher Remarks</option>
                      <option value="page2Bottom">Page 2 · Above Signatures</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Border Style
                    </label>
                    <select
                      value={selectedCustomBlock.borderStyle || 'single'}
                      onChange={(e) =>
                        updateSelectedCustomBlock((b) => ({
                          ...b,
                          borderStyle: e.target.value as WordBorderStyle,
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="double">MS Word 2-Line Double</option>
                      <option value="single">Single Line</option>
                      <option value="thick">Thick Line</option>
                      <option value="dashed">Dashed</option>
                      <option value="none">No Border</option>
                    </select>
                  </div>
                </div>

                {selectedCustomBlock.kind !== 'divider' && (
                  <>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Block Heading / Title
                      </label>
                      <input
                        type="text"
                        value={selectedCustomBlock.title}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({ ...b, title: e.target.value }))
                        }
                        className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        value={selectedCustomBlock.fontFamily || draftTemplate.typography.bodyFont}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            fontFamily: e.target.value,
                          }))
                        }
                        className="h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg flex-1 min-w-[140px]"
                      >
                        {availableFontOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedCustomBlock((b) => ({ ...b, bold: !b.bold }))
                        }
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          selectedCustomBlock.bold
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <Bold className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedCustomBlock((b) => ({ ...b, italic: !b.italic }))
                        }
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          selectedCustomBlock.italic
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <Italic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedCustomBlock((b) => ({ ...b, underline: !b.underline }))
                        }
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          selectedCustomBlock.underline
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <Underline className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Block Spacing / Padding
                        </label>
                        <select
                          value={selectedCustomBlock.paddingSize || 'normal'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              paddingSize: e.target.value as WordTableDensity,
                            }))
                          }
                          className="w-full h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                        >
                          <option value="compact">Compact</option>
                          <option value="normal">Normal (Default)</option>
                          <option value="spacious">Spacious</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Alignment
                        </label>
                        <select
                          value={selectedCustomBlock.alignment || 'left'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              alignment: e.target.value as WordTextAlignment,
                            }))
                          }
                          className="w-full h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                    </div>

                    {selectedCustomBlock.kind === 'image' && (
                      <div className="p-2.5 bg-indigo-50/60 border border-indigo-200/80 rounded-lg space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-indigo-900">
                            Seal / Image Asset
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => blockImageInputRef.current?.click()}
                              className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-md hover:bg-indigo-50 cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              <span>Upload PNG/JPG</span>
                            </button>
                            {selectedCustomBlock.imageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedCustomBlock((b) => ({ ...b, imageUrl: undefined }))
                                }
                                className="h-7 px-2 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                              >
                                Use Crest
                              </button>
                            )}
                          </div>
                        </div>
                        <div>
                          <label className="text-[10px] font-medium text-indigo-800 block mb-0.5">
                            Image Height ({selectedCustomBlock.imageHeightPx || 72}px)
                          </label>
                          <input
                            type="range"
                            min={32}
                            max={200}
                            value={selectedCustomBlock.imageHeightPx || 72}
                            onChange={(e) =>
                              updateSelectedCustomBlock((b) => ({
                                ...b,
                                imageHeightPx: Number(e.target.value) || 72,
                              }))
                            }
                            className="w-full accent-indigo-600"
                          />
                        </div>
                      </div>
                    )}

                    {(selectedCustomBlock.kind === 'banner' ||
                      selectedCustomBlock.kind === 'text') && (
                      <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Show School Crest Logo Inside Banner
                        </span>
                        <button
                          type="button"
                          data-testid="inspector-toggle-banner-crest-btn"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              showBannerLogo: !b.showBannerLogo,
                              bannerLogoSizePx: b.bannerLogoSizePx || 44,
                            }))
                          }
                          className={`px-2.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                            selectedCustomBlock.showBannerLogo
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {selectedCustomBlock.showBannerLogo ? 'CREST ON' : 'CREST OFF'}
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Font Size (px)
                        </label>
                        <input
                          type="number"
                          min={10}
                          max={28}
                          step="0.5"
                          value={selectedCustomBlock.fontSizePx || draftTemplate.typography.bodySizePx}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              fontSizePx: Number(e.target.value) || 14,
                            }))
                          }
                          className="w-full h-7 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Text Color
                        </label>
                        <input
                          type="color"
                          value={selectedCustomBlock.textColor || '#000000'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              textColor: e.target.value,
                            }))
                          }
                          className="w-full h-7 p-0.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Fill Shading
                        </label>
                        <input
                          type="color"
                          value={selectedCustomBlock.backgroundColor || '#FFFFFF'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              backgroundColor: e.target.value,
                            }))
                          }
                          className="w-full h-7 p-0.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Canva Card Visual Styling: Border Color, Corner Radius & Shadow */}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Border Color
                        </label>
                        <input
                          type="color"
                          value={selectedCustomBlock.borderColor || '#000000'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              borderColor: e.target.value,
                            }))
                          }
                          className="w-full h-7 p-0.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Corners ({selectedCustomBlock.borderRadiusPx || 0}px)
                        </label>
                        <select
                          value={selectedCustomBlock.borderRadiusPx || 0}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              borderRadiusPx: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-md"
                        >
                          <option value={0}>Sharp (0px)</option>
                          <option value={6}>Subtle (6px)</option>
                          <option value={12}>Card (12px)</option>
                          <option value={18}>Rounded (18px)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                          Card Shadow
                        </label>
                        <select
                          value={selectedCustomBlock.shadow || 'none'}
                          onChange={(e) =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              shadow: e.target.value as WordBlockShadow,
                            }))
                          }
                          className="w-full h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-md"
                        >
                          <option value="none">Flat</option>
                          <option value="sm">Soft</option>
                          <option value="md">Elevated</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {selectedCustomBlock.kind === 'table' ? (
                  <div className="space-y-3">
                    {/* 1-Click Auto-Sync Rows with Active Exam Subjects (3 Modes) */}
                    <div className="p-2.5 rounded-xl bg-violet-50/80 border border-violet-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-violet-950">
                            Sync Table Rows with {selectedExam} Subjects
                          </div>
                          <div className="text-[10.5px] text-violet-700 truncate">
                            Auto-fills {examConfigs[selectedExam]?.subjects.length || 6} subject rows + TOTAL row
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid="inspector-sync-exam-subjects-btn"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              populateCustomTableWithExamSubjects(b, examConfigs[selectedExam])
                            )
                          }
                          className="shrink-0 text-[10px] font-mono font-bold text-white bg-violet-600 hover:bg-violet-700 px-2.5 py-1 rounded-md cursor-pointer"
                        >
                          1-Click Sync
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'compact-4col' as CustomSubjectTableSyncMode, label: '4-Col PT Grid' },
                            { id: 'remarks-5col' as CustomSubjectTableSyncMode, label: '5-Col + Remarks' },
                            {
                              id: 'sa-breakdown-6col' as CustomSubjectTableSyncMode,
                              label: '6-Col SA (20+80)',
                            },
                          ] as const
                        ).map((modeOpt) => (
                          <button
                            key={modeOpt.id}
                            type="button"
                            data-testid={`inspector-sync-mode-${modeOpt.id}`}
                            onClick={() =>
                              updateSelectedCustomBlock((b) =>
                                populateCustomTableWithExamSubjects(
                                  b,
                                  examConfigs[selectedExam],
                                  modeOpt.id
                                )
                              )
                            }
                            className="py-1 px-1.5 rounded-md text-[10px] font-semibold bg-white hover:bg-violet-100 text-violet-900 border border-violet-200 cursor-pointer"
                          >
                            {modeOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Merged Top Title Banner Row Toggle */}
                    <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-800">
                          MS Word Merged Top Title Banner Row
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Spans Row 1 across all columns as a section banner
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="inspector-toggle-merged-banner-row-btn"
                        onClick={() =>
                          updateSelectedCustomBlock((b) => toggleTableMergedTopBannerRow(b))
                        }
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold border cursor-pointer shrink-0 ${
                          selectedCustomBlock.firstRowMergedBanner
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Merged Row: {selectedCustomBlock.firstRowMergedBanner ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* MS Word Table Theme & Zebra Striping Styler */}
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          MS Word Table Header &amp; Zebra Shading
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              tableZebraColor: b.tableZebraColor ? undefined : '#F8FAFC',
                            }))
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                            selectedCustomBlock.tableZebraColor
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          Zebra Rows: {selectedCustomBlock.tableZebraColor ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            {
                              label: 'Royal Blue',
                              headerBg: '#EFF6FF',
                              headerText: '#1E3A8A',
                              zebra: '#F8FAFC',
                            },
                            {
                              label: 'Navy Dark',
                              headerBg: '#1E293B',
                              headerText: '#FFFFFF',
                              zebra: '#F8FAFC',
                            },
                            {
                              label: 'Emerald',
                              headerBg: '#ECFDF5',
                              headerText: '#065F46',
                              zebra: '#F8FAFC',
                            },
                            {
                              label: 'Warm Gold',
                              headerBg: '#FEF3C7',
                              headerText: '#92400E',
                              zebra: '#FFFBEB',
                            },
                            {
                              label: 'Slate Gray',
                              headerBg: '#F1F5F9',
                              headerText: '#0F172A',
                              zebra: '#F8FAFC',
                            },
                            {
                              label: 'Pure White',
                              headerBg: '#FFFFFF',
                              headerText: '#000000',
                              zebra: undefined,
                            },
                          ] as const
                        ).map((sw) => (
                          <button
                            key={sw.label}
                            type="button"
                            onClick={() =>
                              updateSelectedCustomBlock((b) => ({
                                ...b,
                                tableHeaderShading: sw.headerBg,
                                tableHeaderTextColor: sw.headerText,
                                tableZebraColor: sw.zebra,
                              }))
                            }
                            className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:border-blue-400 text-[10.5px] font-semibold text-slate-800 cursor-pointer"
                          >
                            <span
                              className="w-3 h-3 rounded-xs border border-slate-300 shrink-0"
                              style={{ backgroundColor: sw.headerBg }}
                            />
                            <span className="truncate">{sw.label}</span>
                          </button>
                        ))}
                      </div>

                      {/* Column Width Proportions & Highlight Bottom Totals Row */}
                      <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-semibold text-slate-700">
                            Column Width Proportions
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedCustomBlock((b) => ({
                                ...b,
                                highlightLastRow: !b.highlightLastRow,
                              }))
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                              selectedCustomBlock.highlightLastRow
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            Totals Row Highlight: {selectedCustomBlock.highlightLastRow ? 'ON' : 'OFF'}
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'equal' as WordTableColumnRatioPreset, label: 'Equal Columns' },
                              {
                                id: 'subject-wide' as WordTableColumnRatioPreset,
                                label: 'Wide 1st Col (38%)',
                              },
                              {
                                id: 'profile-4col' as WordTableColumnRatioPreset,
                                label: '4-Col Profile (20/30)',
                              },
                              {
                                id: 'label-value' as WordTableColumnRatioPreset,
                                label: 'Label + Value (34/66)',
                              },
                            ] as const
                          ).map((preset) => {
                            const active =
                              (selectedCustomBlock.tableColumnRatioPreset || 'equal') === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateSelectedCustomBlock((b) => ({
                                    ...b,
                                    tableColumnRatioPreset: preset.id,
                                  }))
                                }
                                className={`py-1 px-2 rounded-md text-[10px] font-semibold border cursor-pointer ${
                                  active
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Per-Cell MS Word Table Formatting (Focused Cell Override) */}
                      {(() => {
                        const targetCell =
                          activeTableCell && activeTableCell.blockId === selectedCustomBlock.id
                            ? activeTableCell
                            : { blockId: selectedCustomBlock.id, rowIndex: 0, colIndex: 0 };
                        const cellStyleKey = `${targetCell.rowIndex}:${targetCell.colIndex}`;
                        const activeCs = selectedCustomBlock.cellStyles?.[cellStyleKey] || {};
                        return (
                          <div
                            data-testid="inspector-per-cell-styling-panel"
                            className="pt-2 border-t border-slate-200/80 space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[10.5px] font-semibold text-slate-700">
                                Cell Style · Row {targetCell.rowIndex + 1}, Col{' '}
                                {targetCell.colIndex + 1}
                              </span>
                              {selectedCustomBlock.cellStyles && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedCustomBlock((b) =>
                                      clearCustomTableCellStyles(b)
                                    )
                                  }
                                  className="text-[10px] font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                                >
                                  Reset All Cells
                                </button>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Toggle Bold for Focused Cell"
                                  onClick={() =>
                                    updateSelectedCustomBlock((b) =>
                                      updateCustomTableCellStyle(
                                        b,
                                        targetCell.rowIndex,
                                        targetCell.colIndex,
                                        { bold: !activeCs.bold }
                                      )
                                    )
                                  }
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                    activeCs.bold
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-white text-slate-700 border-slate-200'
                                  }`}
                                >
                                  B
                                </button>
                                {(['left', 'center', 'right'] as const).map((al) => (
                                  <button
                                    key={al}
                                    type="button"
                                    title={`Align Cell ${al}`}
                                    onClick={() =>
                                      updateSelectedCustomBlock((b) =>
                                        updateCustomTableCellStyle(
                                          b,
                                          targetCell.rowIndex,
                                          targetCell.colIndex,
                                          { align: al }
                                        )
                                      )
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer uppercase ${
                                      activeCs.align === al
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    {al[0]}
                                  </button>
                                ))}
                              </div>
                              <div className="inline-flex items-center gap-1">
                                {[
                                  { hex: '', label: 'Clear' },
                                  { hex: '#FEF9C3', label: 'Yellow' },
                                  { hex: '#DCFCE7', label: 'Green' },
                                  { hex: '#DBEAFE', label: 'Blue' },
                                  { hex: '#FCE7F3', label: 'Rose' },
                                ].map((tint) => (
                                  <button
                                    key={tint.label}
                                    type="button"
                                    title={`Cell Fill: ${tint.label}`}
                                    onClick={() =>
                                      updateSelectedCustomBlock((b) =>
                                        updateCustomTableCellStyle(
                                          b,
                                          targetCell.rowIndex,
                                          targetCell.colIndex,
                                          { bgColor: tint.hex }
                                        )
                                      )
                                    }
                                    className={`w-4 h-4 rounded-xs border cursor-pointer ${
                                      (activeCs.bgColor || '') === tint.hex
                                        ? 'ring-2 ring-blue-600 border-slate-900'
                                        : 'border-slate-300'
                                    }`}
                                    style={{ backgroundColor: tint.hex || '#FFFFFF' }}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between gap-1 flex-wrap">
                      <span className="text-[11px] font-semibold text-slate-600">
                        Table Rows &amp; Cells (supports {'{{Data_Chips}}'})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => ({
                              ...b,
                              tableRows: (b.tableRows || []).map((r, ri) => ({
                                ...r,
                                cells: [
                                  ...r.cells,
                                  ri === 0 ? `COLUMN ${r.cells.length + 1}` : '-',
                                ],
                              })),
                            }))
                          }
                          className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          + Col
                        </button>
                        {((selectedCustomBlock.tableRows || [])[0]?.cells.length || 0) > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedCustomBlock((b) => ({
                                ...b,
                                tableRows: (b.tableRows || []).map((r) => ({
                                  ...r,
                                  cells: r.cells.slice(0, -1),
                                })),
                              }))
                            }
                            className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                          >
                            - Col
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedCustomBlock((b) =>
                              insertTableRowAt(b, (b.tableRows?.length || 1) - 1, 'below')
                            )
                          }
                          className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          + Row
                        </button>
                      </div>
                    </div>
                    {(selectedCustomBlock.tableRows || []).map((row, rIdx) => (
                      <div key={row.id} className="flex items-center gap-1">
                        {row.cells.map((cell, cIdx) => (
                          <input
                            key={`${row.id}-${cIdx}`}
                            type="text"
                            value={cell}
                            onChange={(e) =>
                              updateSelectedCustomBlock((b) => ({
                                ...b,
                                tableRows: (b.tableRows || []).map((r, ri) =>
                                  ri === rIdx
                                    ? {
                                        ...r,
                                        cells: r.cells.map((c, ci) =>
                                          ci === cIdx ? e.target.value : c
                                        ),
                                      }
                                    : r
                                ),
                              }))
                            }
                            className="w-full h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-md"
                          />
                        ))}
                        <button
                          type="button"
                          disabled={rIdx === 0}
                          title="Move Row Up"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => moveTableRow(b, rIdx, 'up'))
                          }
                          className="text-slate-400 hover:text-slate-700 disabled:opacity-25 p-0.5 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={rIdx >= (selectedCustomBlock.tableRows || []).length - 1}
                          title="Move Row Down"
                          onClick={() =>
                            updateSelectedCustomBlock((b) => moveTableRow(b, rIdx, 'down'))
                          }
                          className="text-slate-400 hover:text-slate-700 disabled:opacity-25 p-0.5 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {(selectedCustomBlock.tableRows || []).length > 1 && (
                          <button
                            type="button"
                            title="Delete Row"
                            onClick={() =>
                              updateSelectedCustomBlock((b) => deleteTableRowAt(b, rIdx))
                            }
                            className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  selectedCustomBlock.kind !== 'divider' && (
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Text Content (supports any {'{{Token}}'})
                      </label>
                      <textarea
                        rows={3}
                        value={selectedCustomBlock.contentTemplate}
                        onChange={(e) =>
                          updateSelectedCustomBlock((b) => ({
                            ...b,
                            contentTemplate: e.target.value,
                          }))
                        }
                        className="w-full p-2 text-xs font-mono text-blue-700 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                  )
                )}
              </>
            )}

            {selectedSection === 'fonts' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  Font Studio: WebFonts &amp; Custom Font Upload
                </h3>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Import any Google WebFont, paste a custom font CSS URL, or upload `.ttf`, `.otf`, `.woff`, or `.woff2` files from your computer.
                </p>

                {/* Target selector */}
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    1. Choose Section to Apply Font To
                  </label>
                  <select
                    value={fontApplyTarget}
                    onChange={(e) =>
                      setFontApplyTarget(
                        e.target.value as 'body' | 'schoolName' | 'affiliation' | 'address'
                      )
                    }
                    className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium"
                  >
                    <option value="body">Report Card Body &amp; Tables (Default: Aptos)</option>
                    <option value="schoolName">School Name Header (Default: Rockwell Extra Bold)</option>
                    <option value="affiliation">CBSE Affiliation Line (Default: Montserrat)</option>
                    <option value="address">Address &amp; Email Line (Default: Calibri)</option>
                  </select>
                </div>

                {/* Curated 1-click Google WebFonts */}
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1.5">
                    2. One-Click Curated WebFonts
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CURATED_GOOGLE_WEBFONTS.map((wf) => (
                      <button
                        key={wf.familyName}
                        type="button"
                        onClick={() => handleImportGoogleFont(wf.familyName, true)}
                        className="px-2.5 py-1.5 text-left text-xs bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer flex items-center justify-between"
                      >
                        <span className="font-semibold truncate">{wf.familyName}</span>
                        <span className="text-[10px] text-slate-400">{wf.category}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Any Google Font Family by Name */}
                <div className="pt-1 border-t border-slate-100">
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    3. Import Any Google Font by Name
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={customGoogleFontInput}
                      onChange={(e) => setCustomGoogleFontInput(e.target.value)}
                      placeholder="e.g. Libre Baskerville, Outfit..."
                      className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleImportGoogleFont(customGoogleFontInput, true)}
                      className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shrink-0"
                    >
                      Import
                    </button>
                  </div>
                </div>

                {/* Custom WebFont Stylesheet URL */}
                <div className="pt-1 border-t border-slate-100 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-600 block">
                    4. Import Custom WebFont CSS URL (Adobe / CDN)
                  </label>
                  <input
                    type="text"
                    value={customStylesheetUrlInput}
                    onChange={(e) => setCustomStylesheetUrlInput(e.target.value)}
                    placeholder="https://fonts.cdnfonts.com/css/..."
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={customStylesheetFamilyInput}
                      onChange={(e) => setCustomStylesheetFamilyInput(e.target.value)}
                      placeholder="CSS font-family name..."
                      className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleImportCustomStylesheetFont}
                      className="h-8 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0"
                    >
                      Add URL
                    </button>
                  </div>
                </div>

                {/* Local Font File Upload */}
                <div className="pt-1 border-t border-slate-100">
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    5. Upload Local Font File (.ttf, .otf, .woff, .woff2)
                  </label>
                  <button
                    type="button"
                    onClick={() => fontFileInputRef.current?.click()}
                    className="w-full h-9 px-3 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose Font File from Computer</span>
                  </button>
                </div>

                {/* Imported Fonts List */}
                {(draftTemplate.customFonts || []).length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">
                      Imported Fonts in This Template
                    </div>
                    <div className="space-y-1">
                      {(draftTemplate.customFonts || []).map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        >
                          <div className="truncate">
                            <span className="font-semibold text-slate-900">{f.familyName}</span>
                            <span className="text-[10px] text-slate-500 ml-1.5">
                              ({f.sourceType})
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                applyFontStackToTarget(
                                  `'${f.familyName}', ${f.fallbackStack || 'sans-serif'}`,
                                  fontApplyTarget
                                )
                              }
                              className="px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  customFonts: (prev.customFonts || []).filter(
                                    (item) => item.id !== f.id
                                  ),
                                }))
                              }
                              className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {selectedSection === 'header' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  School Header &amp; Crest Properties
                </h3>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    School Name
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.schoolHeader.schoolName}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, schoolName: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    School Name Font Family
                  </label>
                  <select
                    value={draftTemplate.typography.schoolNameFont}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        typography: { ...prev.typography, schoolNameFont: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {availableFontOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Title Size (px)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={draftTemplate.typography.schoolNameSizePx}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          typography: {
                            ...prev.typography,
                            schoolNameSizePx: Number(e.target.value) || 33.5,
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Title Color
                    </label>
                    <input
                      type="color"
                      value={draftTemplate.typography.schoolNameColor}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          typography: {
                            ...prev.typography,
                            schoolNameColor: e.target.value,
                          },
                        }))
                      }
                      className="w-full h-8 p-1 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    CBSE Affiliation / School Code Line
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.schoolHeader.affiliationLine}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, affiliationLine: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Address Line
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.schoolHeader.addressLine}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, addressLine: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Official Email ID
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.schoolHeader.emailLine}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: { ...prev.schoolHeader, emailLine: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Crest Logo Size (px):
                  </label>
                  <input
                    type="number"
                    min={32}
                    max={96}
                    value={draftTemplate.schoolHeader.logoSizePx}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoSizePx: Number(e.target.value) || 54,
                        },
                      }))
                    }
                    className="h-8 w-20 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draftTemplate.schoolHeader.showStudentPhotoBox)}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            showStudentPhotoBox: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Show Student Passport Photo Box (Top-Right)</span>
                  </label>
                  {draftTemplate.schoolHeader.showStudentPhotoBox && (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={draftTemplate.schoolHeader.studentPhotoLabel || 'Paste Student Photo'}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            schoolHeader: {
                              ...prev.schoolHeader,
                              studentPhotoLabel: e.target.value,
                            },
                          }))
                        }
                        placeholder="Paste Student Photo"
                        className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedSection('studentPhoto')}
                        className="w-full h-7 px-2.5 text-[11px] font-medium text-[#185ABD] bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 rounded-md cursor-pointer"
                      >
                        Position, Resize &amp; Shape Photo Box…
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {selectedSection === 'logo' && (
              <div className="space-y-3" data-testid="inspector-logo-panel">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">School Crest Logo</h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoLocked: !prev.schoolHeader.logoLocked,
                        },
                      }))
                    }
                    className={`inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border cursor-pointer ${
                      draftTemplate.schoolHeader.logoLocked
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {draftTemplate.schoolHeader.logoLocked ? (
                      <>
                        <Lock className="w-3 h-3" />
                        <span>Locked</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3" />
                        <span>Unlocked</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">X (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={280}
                      value={draftTemplate.schoolHeader.logoXMm ?? ''}
                      placeholder="Auto"
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            logoXMm: val,
                            logoYMm: val !== undefined ? (prev.schoolHeader.logoYMm ?? 10) : undefined,
                          },
                        }));
                      }}
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Y (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={380}
                      value={draftTemplate.schoolHeader.logoYMm ?? ''}
                      placeholder="Auto"
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            logoYMm: val,
                            logoXMm: val !== undefined ? (prev.schoolHeader.logoXMm ?? 12) : undefined,
                          },
                        }));
                      }}
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Size (px)</label>
                    <input
                      type="number"
                      min={24}
                      max={260}
                      value={draftTemplate.schoolHeader.logoSizePx}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            logoSizePx: Math.max(24, Math.min(260, Number(e.target.value) || 66)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Rotation (°)</label>
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      value={draftTemplate.schoolHeader.logoRotationDeg ?? 0}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            logoRotationDeg: Math.max(-180, Math.min(180, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span>Opacity</span>
                    <span className="font-mono tabular-nums">
                      {Math.round((draftTemplate.schoolHeader.logoOpacity ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={Math.round((draftTemplate.schoolHeader.logoOpacity ?? 1) * 100)}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoOpacity: Number(e.target.value) / 100,
                        },
                      }))
                    }
                    className="w-full accent-[#185ABD]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="h-8 px-2.5 text-[11px] font-semibold text-white bg-[#185ABD] hover:bg-[#144CA0] rounded-lg cursor-pointer"
                  >
                    Upload New Logo
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMediaLibraryModal(true)}
                    className="h-8 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Media Library
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const dims = getPaperDimensionsMm(draftTemplate.pageSetup);
                      const logoWmm = (draftTemplate.schoolHeader.logoSizePx || 66) * PX_TO_MM;
                      const cx = Math.max(0, Math.round(((dims.widthMm - logoWmm) / 2) * 2) / 2);
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          logoXMm: cx,
                          logoYMm: prev.schoolHeader.logoYMm ?? 10,
                        },
                      }));
                    }}
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                  >
                    Center Horizontally
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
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
                    className="h-7 px-2 text-[11px] font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                  >
                    Reset to Header
                  </button>
                </div>
                <p className="text-[10.5px] text-slate-500 leading-relaxed">
                  Drag logo anywhere on the page or use Arrow keys (Shift = 5mm). Snaps automatically to page center, margins, and Student Photo height.
                </p>
              </div>
            )}

            {selectedSection === 'studentPhoto' && (
              <div className="space-y-3" data-testid="inspector-student-photo-panel">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">Student Passport Photo</h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoLocked: !prev.schoolHeader.studentPhotoLocked,
                        },
                      }))
                    }
                    className={`inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border cursor-pointer ${
                      draftTemplate.schoolHeader.studentPhotoLocked
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {draftTemplate.schoolHeader.studentPhotoLocked ? (
                      <>
                        <Lock className="w-3 h-3" />
                        <span>Locked</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3" />
                        <span>Unlocked</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">X (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={280}
                      value={draftTemplate.schoolHeader.studentPhotoXMm ?? ''}
                      placeholder="Top-Right"
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoXMm: val,
                            studentPhotoYMm:
                              val !== undefined ? (prev.schoolHeader.studentPhotoYMm ?? 10) : undefined,
                          },
                        }));
                      }}
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Y (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={380}
                      value={draftTemplate.schoolHeader.studentPhotoYMm ?? ''}
                      placeholder="Top-Right"
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoYMm: val,
                            studentPhotoXMm:
                              val !== undefined ? (prev.schoolHeader.studentPhotoXMm ?? 175) : undefined,
                          },
                        }));
                      }}
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Width (px)</label>
                    <input
                      type="number"
                      min={36}
                      max={240}
                      value={draftTemplate.schoolHeader.studentPhotoWidthPx ?? 70}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoWidthPx: Math.max(36, Math.min(240, Number(e.target.value) || 70)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Height (px)</label>
                    <input
                      type="number"
                      min={36}
                      max={280}
                      value={draftTemplate.schoolHeader.studentPhotoHeightPx ?? 82}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoHeightPx: Math.max(36, Math.min(280, Number(e.target.value) || 82)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">Frame Shape</label>
                  <div className="grid grid-cols-4 gap-1">
                    {(['rect', 'rounded', 'circle', 'oval'] as const).map((shape) => {
                      const active = (draftTemplate.schoolHeader.studentPhotoShape || 'rect') === shape;
                      return (
                        <button
                          key={shape}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              schoolHeader: {
                                ...prev.schoolHeader,
                                studentPhotoShape: shape,
                              },
                            }))
                          }
                          className={`h-7 text-[11px] font-medium rounded-md border capitalize cursor-pointer ${
                            active
                              ? 'bg-[#185ABD] text-white border-[#185ABD]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {shape}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Photo Fit</label>
                    <select
                      value={draftTemplate.schoolHeader.studentPhotoFit || 'cover'}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoFit: e.target.value === 'contain' ? 'contain' : 'cover',
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="cover">Fill Frame (Cover)</option>
                      <option value="contain">Fit Inside (Contain)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Rotation (°)</label>
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      value={draftTemplate.schoolHeader.studentPhotoRotationDeg ?? 0}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoRotationDeg: Math.max(-180, Math.min(180, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Border Color</label>
                    <input
                      type="color"
                      value={draftTemplate.schoolHeader.studentPhotoBorderColor || '#475569'}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoBorderColor: e.target.value,
                          },
                        }))
                      }
                      className="w-full h-8 p-1 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">Border (px)</label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={draftTemplate.schoolHeader.studentPhotoBorderWidthPx ?? 1}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          schoolHeader: {
                            ...prev.schoolHeader,
                            studentPhotoBorderWidthPx: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Placeholder Caption
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.schoolHeader.studentPhotoLabel || 'Paste Student Photo'}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          studentPhotoLabel: e.target.value,
                        },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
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
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                  >
                    Reset Position
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateDraft((prev) => ({
                        ...prev,
                        schoolHeader: {
                          ...prev.schoolHeader,
                          showStudentPhotoBox: false,
                        },
                      }));
                      setSelectedSection('header');
                    }}
                    className="h-7 px-2 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md cursor-pointer"
                  >
                    Hide Photo Box
                  </button>
                </div>
                <p className="text-[10.5px] text-slate-500 leading-relaxed">
                  Drag to position anywhere on the report card, drag handles to resize (hold Shift to lock ratio), or nudge with Arrow keys.
                </p>
              </div>
            )}

            {selectedSection === 'title' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  Report Card Title &amp; Exam Heading
                </h3>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Primary Document Title
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.titleBlock.reportTitle}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        titleBlock: { ...prev.titleBlock, reportTitle: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Exam Heading (supports {'{{Exam_Heading}}'}, {'{{Academic_Session}}'})
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.titleBlock.examHeadingTemplate}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        titleBlock: {
                          ...prev.titleBlock,
                          examHeadingTemplate: e.target.value,
                        },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Optional Subtitle Line
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Academic Session {{Academic_Session}}"
                    value={draftTemplate.titleBlock.subtitleText}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        titleBlock: { ...prev.titleBlock, subtitleText: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </>
            )}

            {selectedSection === 'studentTable' && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                    Student Particulars Table &amp; Mail Merge
                  </h3>
                  <select
                    value={draftTemplate.studentTable.borderStyle}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        studentTable: {
                          ...prev.studentTable,
                          borderStyle: e.target.value as WordBorderStyle,
                        },
                      }))
                    }
                    className="h-7 px-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md font-medium"
                  >
                    <option value="double">2-Line Double Border</option>
                    <option value="single">Single Line</option>
                    <option value="thick">Thick Outer</option>
                    <option value="dashed">Dashed</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  {(
                    [
                      ['rollNoLabel', 'rollNoTemplate', 'Roll No.'],
                      ['classSectionLabel', 'classSectionTemplate', 'Class & Section'],
                      ['dobLabel', 'dobTemplate', 'DOB'],
                      ['studentNameLabel', 'studentNameTemplate', 'Student Name'],
                      ['fatherNameLabel', 'fatherNameTemplate', "Father's Name"],
                      ['motherNameLabel', 'motherNameTemplate', "Mother's Name"],
                      ['houseLabel', 'houseTemplate', 'House'],
                      ['heightLabel', 'heightTemplate', 'Height'],
                      ['weightLabel', 'weightTemplate', 'Weight'],
                      ['attendanceLabel', 'attendanceTemplate', 'Attendance'],
                    ] as const
                  ).map(([labelKey, tplKey, title]) => (
                    <div
                      key={labelKey}
                      className="grid grid-cols-12 gap-1.5 items-center bg-slate-50/80 p-1.5 rounded-lg border border-slate-200/70"
                    >
                      <input
                        type="text"
                        aria-label={`${title} Label`}
                        value={draftTemplate.studentTable.fields[labelKey]}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              fields: {
                                ...prev.studentTable.fields,
                                [labelKey]: e.target.value,
                              },
                            },
                          }))
                        }
                        className="col-span-5 h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-md"
                      />
                      <input
                        type="text"
                        aria-label={`${title} Mail Merge Value`}
                        value={draftTemplate.studentTable.fields[tplKey]}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              fields: {
                                ...prev.studentTable.fields,
                                [tplKey]: e.target.value,
                              },
                            },
                          }))
                        }
                        className="col-span-7 h-7 px-2 text-[11px] font-mono text-blue-700 bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                  ))}

                  {draftTemplate.studentTable.customExtraRows.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-12 gap-1.5 items-center bg-blue-50/50 p-1.5 rounded-lg border border-blue-200/70"
                    >
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              customExtraRows: prev.studentTable.customExtraRows.map((r, i) =>
                                i === idx ? { ...r, label: e.target.value } : r
                              ),
                            },
                          }))
                        }
                        className="col-span-5 h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-md"
                      />
                      <input
                        type="text"
                        value={row.valueTemplate}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              customExtraRows: prev.studentTable.customExtraRows.map((r, i) =>
                                i === idx ? { ...r, valueTemplate: e.target.value } : r
                              ),
                            },
                          }))
                        }
                        className="col-span-5 h-7 px-2 text-[11px] font-mono text-blue-700 bg-white border border-slate-200 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            studentTable: {
                              ...prev.studentTable,
                              customExtraRows: prev.studentTable.customExtraRows.filter(
                                (_, i) => i !== idx
                              ),
                            },
                          }))
                        }
                        className="col-span-2 h-7 flex items-center justify-center text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {selectedSection === 'subjectsTable' && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                    Subject Marks Table &amp; Columns
                  </h3>
                  <select
                    value={draftTemplate.subjectsTable.borderStyle}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        subjectsTable: {
                          ...prev.subjectsTable,
                          borderStyle: e.target.value as WordBorderStyle,
                        },
                      }))
                    }
                    className="h-7 px-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md font-medium"
                  >
                    <option value="double">2-Line Double Border</option>
                    <option value="single">Single Line</option>
                    <option value="thick">Thick Outer</option>
                    <option value="dashed">Dashed</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Internal / Written Breakdown Columns
                  </label>
                  <select
                    value={draftTemplate.subjectsTable.showInternalExamBreakdown}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        subjectsTable: {
                          ...prev.subjectsTable,
                          showInternalExamBreakdown: e.target.value as
                            | 'auto'
                            | 'always'
                            | 'never',
                        },
                      }))
                    }
                    className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="auto">Automatic (Hide on PT, Show on SA)</option>
                    <option value="always">Always Show INTERNAL &amp; EXAM Columns</option>
                    <option value="never">Compact PT Style (Hide Breakdown Columns)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['showSlNo', 'Show SL. NO.'],
                      ['showMaxMarks', 'Show MAX Marks'],
                      ['showObtainedMarks', 'Show OBTAINED'],
                      ['showGrade', 'Show GRADE'],
                      ['showRemarks', 'Show REMARKS'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={draftTemplate.subjectsTable[key]}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            subjectsTable: {
                              ...prev.subjectsTable,
                              [key]: e.target.checked,
                            },
                          }))
                        }
                        className="rounded border-slate-300"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Column Header Titles
                  </div>
                  {(
                    [
                      ['slNo', 'SL. NO. Header'],
                      ['subjectName', 'Subject Column Header'],
                      ['maxMarks', 'Max Marks Header'],
                      ['obtainedMarks', 'Obtained Marks Header'],
                      ['grade', 'Grade Header'],
                      ['remarks', 'Remarks Header'],
                    ] as const
                  ).map(([colKey, label]) => (
                    <div key={colKey} className="grid grid-cols-12 gap-1.5 items-center">
                      <span className="col-span-5 text-[11px] text-slate-500 truncate">
                        {label}
                      </span>
                      <input
                        type="text"
                        value={draftTemplate.subjectsTable.columnHeaders[colKey]}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            subjectsTable: {
                              ...prev.subjectsTable,
                              columnHeaders: {
                                ...prev.subjectsTable.columnHeaders,
                                [colKey]: e.target.value,
                              },
                            },
                          }))
                        }
                        className="col-span-7 h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                      />
                    </div>
                  ))}
                </div>

                {/* Phase 10: Annual Cumulative / Multi-Term Mode */}
                <div className="pt-3 mt-2 border-t border-slate-200 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draftTemplate.cumulative?.enabled)}
                      onChange={(e) => {
                        const availableIds = Object.keys(examConfigs);
                        const defaultTerms: WordCumulativeExamTerm[] =
                          draftTemplate.cumulative?.terms && draftTemplate.cumulative.terms.length > 0
                            ? draftTemplate.cumulative.terms
                            : (availableIds.length > 0
                                ? availableIds.slice(0, 4)
                                : ['PT-1', 'SA-1', 'PT-2', 'SA-2']
                              ).map((id, idx, arr) => ({
                                examId: id,
                                label: id,
                                weightPercent: Math.round(100 / arr.length),
                              }));
                        updateDraft((prev) => ({
                          ...prev,
                          cumulative: {
                            enabled: e.target.checked,
                            terms: prev.cumulative?.terms?.length ? prev.cumulative.terms : defaultTerms,
                            showWeightedFinalColumn: prev.cumulative?.showWeightedFinalColumn ?? true,
                            showPromotionLine: prev.cumulative?.showPromotionLine ?? true,
                            promotionTemplate:
                              prev.cumulative?.promotionTemplate ||
                              'ANNUAL RESULT: {{Result_Status}} · {{Promotion_Status}}',
                          },
                        }));
                      }}
                      className="rounded border-slate-300"
                    />
                    <span>Annual Multi-Term Cumulative Mode</span>
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Combines multiple exams side-by-side with configurable weightages and automatic final grade + promotion status.
                  </p>

                  {draftTemplate.cumulative?.enabled && (
                    <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Exam Columns &amp; Weightages
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const existingIds = new Set(
                              (draftTemplate.cumulative?.terms || []).map((t) => t.examId)
                            );
                            const nextId =
                              Object.keys(examConfigs).find((id) => !existingIds.has(id)) ||
                              `TERM-${(draftTemplate.cumulative?.terms.length || 0) + 1}`;
                            updateDraft((prev) => ({
                              ...prev,
                              cumulative: {
                                ...(prev.cumulative || {
                                  enabled: true,
                                  terms: [],
                                  showWeightedFinalColumn: true,
                                  showPromotionLine: true,
                                  promotionTemplate:
                                    'ANNUAL RESULT: {{Result_Status}} · {{Promotion_Status}}',
                                }),
                                terms: [
                                  ...(prev.cumulative?.terms || []),
                                  { examId: nextId, label: nextId, weightPercent: 25 },
                                ],
                              },
                            }));
                          }}
                          className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          + Add Term
                        </button>
                      </div>

                      {(draftTemplate.cumulative.terms || []).map((term, tIdx) => (
                        <div key={`${term.examId}-${tIdx}`} className="grid grid-cols-12 gap-1 items-center">
                          <select
                            value={term.examId}
                            onChange={(e) => {
                              const nextExamId = e.target.value;
                              updateDraft((prev) => {
                                if (!prev.cumulative) return prev;
                                const nextTerms = prev.cumulative.terms.map((item, i) =>
                                  i === tIdx
                                    ? { ...item, examId: nextExamId, label: nextExamId }
                                    : item
                                );
                                return {
                                  ...prev,
                                  cumulative: { ...prev.cumulative, terms: nextTerms },
                                };
                              });
                            }}
                            className="col-span-5 h-7 px-1.5 text-[11px] bg-white border border-slate-200 rounded-md"
                          >
                            {Array.from(
                              new Set([...Object.keys(examConfigs), term.examId])
                            ).map((id) => (
                              <option key={id} value={id}>
                                {id}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={term.label}
                            onChange={(e) =>
                              updateDraft((prev) => {
                                if (!prev.cumulative) return prev;
                                const nextTerms = prev.cumulative.terms.map((item, i) =>
                                  i === tIdx ? { ...item, label: e.target.value } : item
                                );
                                return {
                                  ...prev,
                                  cumulative: { ...prev.cumulative, terms: nextTerms },
                                };
                              })
                            }
                            placeholder="Label"
                            className="col-span-3 h-7 px-1.5 text-[11px] bg-white border border-slate-200 rounded-md"
                          />
                          <div className="col-span-3 flex items-center gap-0.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={term.weightPercent}
                              onChange={(e) =>
                                updateDraft((prev) => {
                                  if (!prev.cumulative) return prev;
                                  const nextTerms = prev.cumulative.terms.map((item, i) =>
                                    i === tIdx
                                      ? {
                                          ...item,
                                          weightPercent: Math.max(
                                            0,
                                            Math.min(100, Number(e.target.value) || 0)
                                          ),
                                        }
                                      : item
                                  );
                                  return {
                                    ...prev,
                                    cumulative: { ...prev.cumulative, terms: nextTerms },
                                  };
                                })
                              }
                              className="w-full h-7 px-1.5 text-[11px] font-mono bg-white border border-slate-200 rounded-md"
                            />
                            <span className="text-[10px] text-slate-500">%</span>
                          </div>
                          <button
                            type="button"
                            disabled={(draftTemplate.cumulative?.terms.length || 0) <= 1}
                            onClick={() =>
                              updateDraft((prev) => {
                                if (!prev.cumulative) return prev;
                                return {
                                  ...prev,
                                  cumulative: {
                                    ...prev.cumulative,
                                    terms: prev.cumulative.terms.filter((_, i) => i !== tIdx),
                                  },
                                };
                              })
                            }
                            className="col-span-1 h-7 flex items-center justify-center text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            title="Remove term"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      <div className="flex flex-wrap gap-3 pt-1">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draftTemplate.cumulative.showWeightedFinalColumn}
                            onChange={(e) =>
                              updateDraft((prev) =>
                                prev.cumulative
                                  ? {
                                      ...prev,
                                      cumulative: {
                                        ...prev.cumulative,
                                        showWeightedFinalColumn: e.target.checked,
                                      },
                                    }
                                  : prev
                              )
                            }
                            className="rounded border-slate-300"
                          />
                          <span>Show Final %</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draftTemplate.cumulative.showPromotionLine}
                            onChange={(e) =>
                              updateDraft((prev) =>
                                prev.cumulative
                                  ? {
                                      ...prev,
                                      cumulative: {
                                        ...prev.cumulative,
                                        showPromotionLine: e.target.checked,
                                      },
                                    }
                                  : prev
                              )
                            }
                            className="rounded border-slate-300"
                          />
                          <span>Promotion Banner</span>
                        </label>
                      </div>

                      {draftTemplate.cumulative.showPromotionLine && (
                        <div>
                          <label className="text-[10.5px] font-medium text-slate-600 block mb-0.5">
                            Promotion Status Line
                          </label>
                          <input
                            type="text"
                            value={draftTemplate.cumulative.promotionTemplate}
                            onChange={(e) =>
                              updateDraft((prev) =>
                                prev.cumulative
                                  ? {
                                      ...prev,
                                      cumulative: {
                                        ...prev.cumulative,
                                        promotionTemplate: e.target.value,
                                      },
                                    }
                                  : prev
                              )
                            }
                            className="w-full h-7 px-2 text-xs bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {selectedSection === 'summary' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  Summary Strip (Total, Percentage, Grade)
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Total Label
                    </label>
                    <input
                      type="text"
                      value={draftTemplate.summaryAndRemarks.totalLabel}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          summaryAndRemarks: {
                            ...prev.summaryAndRemarks,
                            totalLabel: e.target.value,
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Total Merge Value
                    </label>
                    <input
                      type="text"
                      value={draftTemplate.summaryAndRemarks.totalValueTemplate}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          summaryAndRemarks: {
                            ...prev.summaryAndRemarks,
                            totalValueTemplate: e.target.value,
                          },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs font-mono text-blue-700 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Optional Custom Paragraph Above Tables
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Optional note or merge text before tables..."
                    value={draftTemplate.summaryAndRemarks.customParagraphBeforeTables}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        summaryAndRemarks: {
                          ...prev.summaryAndRemarks,
                          customParagraphBeforeTables: e.target.value,
                        },
                      }))
                    }
                    className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </>
            )}

            {selectedSection === 'remarks' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  Class Teacher’s Remarks &amp; Custom Note
                </h3>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Remarks Heading Label
                  </label>
                  <input
                    type="text"
                    value={draftTemplate.summaryAndRemarks.remarksLabel}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        summaryAndRemarks: {
                          ...prev.summaryAndRemarks,
                          remarksLabel: e.target.value,
                        },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Remarks Content Template (default: {'{{Class_Teacher_Remark}}'})
                  </label>
                  <textarea
                    rows={2}
                    value={draftTemplate.summaryAndRemarks.remarksValueTemplate}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        summaryAndRemarks: {
                          ...prev.summaryAndRemarks,
                          remarksValueTemplate: e.target.value,
                        },
                      }))
                    }
                    className="w-full p-2 text-xs font-mono text-blue-700 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Optional Paragraph Below Remarks Table
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Congratulations {{Student_Name}} on achieving {{Percentage}}%!"
                    value={draftTemplate.summaryAndRemarks.customParagraphAfterTables}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        summaryAndRemarks: {
                          ...prev.summaryAndRemarks,
                          customParagraphAfterTables: e.target.value,
                        },
                      }))
                    }
                    className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </>
            )}

            {selectedSection === 'page2' && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                    Page 2: Grading Scale &amp; Official Signatures
                  </h3>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftTemplate.pageSetup.showPage2GradingAndSignatures}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            showPage2GradingAndSignatures: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>Show Page 2</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Left Signatory
                    </label>
                    <input
                      type="text"
                      value={draftTemplate.page2.leftSignatureBottom}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          page2: { ...prev.page2, leftSignatureBottom: e.target.value },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <div className="mt-1 flex items-center gap-1.5">
                      <label className="text-[10px] font-medium text-blue-600 hover:underline cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSignatureImageUpload('left', e)}
                          className="hidden"
                        />
                        + Upload Signature PNG
                      </label>
                      {draftTemplate.page2.leftSignatureImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              page2: { ...prev.page2, leftSignatureImageUrl: undefined },
                            }))
                          }
                          className="text-[10px] text-red-600 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Center Signatory
                    </label>
                    <input
                      type="text"
                      value={draftTemplate.page2.centerSignatureBottom}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          page2: { ...prev.page2, centerSignatureBottom: e.target.value },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <div className="mt-1 flex items-center gap-1.5">
                      <label className="text-[10px] font-medium text-blue-600 hover:underline cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSignatureImageUpload('center', e)}
                          className="hidden"
                        />
                        + Upload Seal / Sign PNG
                      </label>
                      {draftTemplate.page2.centerSignatureImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              page2: { ...prev.page2, centerSignatureImageUrl: undefined },
                            }))
                          }
                          className="text-[10px] text-red-600 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Right Signatory
                    </label>
                    <input
                      type="text"
                      value={draftTemplate.page2.rightSignatureBottom}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          page2: { ...prev.page2, rightSignatureBottom: e.target.value },
                        }))
                      }
                      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <div className="mt-1 flex items-center gap-1.5">
                      <label className="text-[10px] font-medium text-blue-600 hover:underline cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSignatureImageUpload('right', e)}
                          className="hidden"
                        />
                        + Upload Signature PNG
                      </label>
                      {draftTemplate.page2.rightSignatureImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              page2: { ...prev.page2, rightSignatureImageUrl: undefined },
                            }))
                          }
                          className="text-[10px] text-red-600 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Custom Page 2 Note / Instructions
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Optional parent instructions or promotion note..."
                    value={draftTemplate.page2.customNoteParagraph}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        page2: { ...prev.page2, customNoteParagraph: e.target.value },
                      }))
                    }
                    className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                {/* Custom Page 2 Grading Scale Rows Editor */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Grading Scale Tiers
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            page2: { ...prev.page2, customGradingRows: undefined },
                          }))
                        }
                        className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        CBSE 9-Pt
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            page2: {
                              ...prev.page2,
                              customGradingRows: PRIMARY_5_POINT_GRADING_ROWS.map((r) => ({ ...r })),
                            },
                          }))
                        }
                        className="text-[10px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Primary 5-Pt
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => {
                            const currentRows = getEffectiveGradingRows(prev.page2);
                            return {
                              ...prev,
                              page2: {
                                ...prev.page2,
                                customGradingRows: [
                                  ...currentRows,
                                  { id: `g-${Date.now().toString(36)}`, range: '00 – 00', grade: 'New' },
                                ],
                              },
                            };
                          })
                        }
                        className="text-[10px] font-semibold text-slate-700 hover:underline cursor-pointer"
                      >
                        + Add Row
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {getEffectiveGradingRows(draftTemplate.page2).map((row) => (
                      <div key={row.id} className="flex items-center gap-1">
                        <input
                          type="text"
                          value={row.range}
                          onChange={(e) =>
                            updateDraft((prev) => {
                              const currentRows = getEffectiveGradingRows(prev.page2);
                              return {
                                ...prev,
                                page2: {
                                  ...prev.page2,
                                  customGradingRows: currentRows.map((r) =>
                                    r.id === row.id ? { ...r, range: e.target.value } : r
                                  ),
                                },
                              };
                            })
                          }
                          className="w-1/2 h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                          placeholder="Range"
                        />
                        <input
                          type="text"
                          value={row.grade}
                          onChange={(e) =>
                            updateDraft((prev) => {
                              const currentRows = getEffectiveGradingRows(prev.page2);
                              return {
                                ...prev,
                                page2: {
                                  ...prev.page2,
                                  customGradingRows: currentRows.map((r) =>
                                    r.id === row.id ? { ...r, grade: e.target.value } : r
                                  ),
                                },
                              };
                            })
                          }
                          className="w-1/2 h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                          placeholder="Grade"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => {
                              const currentRows = getEffectiveGradingRows(prev.page2);
                              if (currentRows.length <= 1) return prev;
                              return {
                                ...prev,
                                page2: {
                                  ...prev.page2,
                                  customGradingRows: currentRows.filter((r) => r.id !== row.id),
                                },
                              };
                            })
                          }
                          title="Delete tier"
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {selectedSection === 'pageSetup' && (
              <>
                <h3 className="text-xs font-bold text-slate-900">
                  Document Header &amp; Footer Running Text
                </h3>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Running Top Header (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Official Progress Report · {{Academic_Session}}"
                    value={draftTemplate.pageSetup.headerText}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        pageSetup: { ...prev.pageSetup, headerText: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Running Bottom Footer (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. {{School_Name}} · Roll {{Roll_No}}"
                    value={draftTemplate.pageSetup.footerText}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        pageSetup: { ...prev.pageSetup, footerText: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </>
            )}

                  {/* Collapsible Mail Merge Token Helper (keeps panel uncluttered by default) */}
                  <div className="pt-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowMergeTokensDrawer((prev) => !prev)}
                      className="w-full flex items-center justify-between px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Tags className="w-3.5 h-3.5 text-blue-600" />
                        <span>Insert Dynamic {'{{Mail_Merge_Field}}'}</span>
                      </span>
                      <span className="text-[11px] text-blue-600 font-medium">
                        {showMergeTokensDrawer ? 'Hide ▴' : 'Browse Fields ▾'}
                      </span>
                    </button>
                    {showMergeTokensDrawer && (
                      <div className="mt-2 flex flex-wrap gap-1.5 p-2 bg-slate-50/70 border border-slate-200/80 rounded-lg">
                        {MAIL_MERGE_FIELD_CATALOG.map((field) => (
                          <button
                            key={field.token}
                            type="button"
                            onClick={() => handleInsertMergeToken(field.token)}
                            title={`${field.label}: ${field.description}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-mono text-slate-700 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-md cursor-pointer transition-colors"
                          >
                            <span>{field.token}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          </>
        )}
      </div>

      {/* Minimal Workspace Footer Bar */}
      <div
        data-testid="word-bottom-status-bar"
        className="bg-white border-t border-slate-200/80 px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 select-none shrink-0"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1">
            {totalDocPagesCount > 1 && (
              <button
                type="button"
                title="Jump to Previous Page"
                disabled={visiblePageNum <= 1}
                onClick={() => handleJumpToPage(visiblePageNum - 1)}
                className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30 cursor-pointer"
              >
                ↑
              </button>
            )}
            <span
              data-testid="word-status-page-indicator"
              className="font-medium tabular-nums text-slate-700"
            >
              Page {Math.min(visiblePageNum, totalDocPagesCount)} of {totalDocPagesCount}
            </span>
            {totalDocPagesCount > 1 && (
              <button
                type="button"
                title="Jump to Next Page"
                disabled={visiblePageNum >= totalDocPagesCount}
                onClick={() => handleJumpToPage(visiblePageNum + 1)}
                className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30 cursor-pointer"
              >
                ↓
              </button>
            )}
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={() => setPreviewMode((m) => (m === 'merged' ? 'tags' : 'merged'))}
            className="hidden sm:inline hover:text-slate-900 cursor-pointer"
          >
            {previewMode === 'merged' ? 'Live Data' : 'Field Codes'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMarginGuides((p) => !p)}
            className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
              showMarginGuides
                ? 'bg-slate-100 text-slate-900 font-medium'
                : 'hover:bg-slate-100 text-slate-500'
            }`}
          >
            Ruler
          </button>
          <button
            type="button"
            onClick={() => setShowSidePanel((p) => !p)}
            className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
              showSidePanel
                ? 'bg-slate-100 text-slate-900 font-medium'
                : 'hover:bg-slate-100 text-slate-500'
            }`}
          >
            Inspector
          </button>
          <div className="inline-flex items-center gap-1 pl-1.5 border-l border-slate-200">
            <button
              type="button"
              data-testid="word-status-fit-page-btn"
              onClick={handleFitPage}
              title="Fit entire page in view"
              className={`px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                zoomPresetLabel === 'Fit'
                  ? 'bg-[#EDF2FA] text-[#185ABD]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Fit
            </button>
            <button
              type="button"
              data-testid="word-status-fit-width-btn"
              onClick={handleFitWidth}
              title="Fit page width to screen"
              className={`hidden md:inline-block px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                zoomPresetLabel === 'Width'
                  ? 'bg-[#EDF2FA] text-[#185ABD]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Width
            </button>
            <button
              type="button"
              title="Zoom Out (Ctrl+-)"
              disabled={effectiveZoomPct <= 30}
              onClick={() => applyZoomPct(effectiveZoomPct - 10, null)}
              className="w-5 h-5 inline-flex items-center justify-center rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer font-semibold text-slate-700"
            >
              −
            </button>
            <input
              type="range"
              aria-label="Document Zoom"
              min={30}
              max={250}
              step={5}
              value={effectiveZoomPct}
              onChange={(e) => applyZoomPct(Number(e.target.value), null)}
              className="hidden sm:inline-block w-24 accent-[#185ABD] cursor-pointer"
            />
            <button
              type="button"
              title="Zoom In (Ctrl++)"
              disabled={effectiveZoomPct >= 250}
              onClick={() => applyZoomPct(effectiveZoomPct + 10, null)}
              className="w-5 h-5 inline-flex items-center justify-center rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer font-semibold text-slate-700"
            >
              +
            </button>
            <button
              type="button"
              data-testid="word-status-zoom-btn"
              onClick={() => applyZoomPct(100, null)}
              title="Reset zoom to 100%"
              className="font-mono tabular-nums px-1 py-0.5 min-w-[40px] text-right font-medium text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
            >
              {effectiveZoomPct}%
            </button>
          </div>
        </div>
      </div>

      {draftTemplate.pageSetup.orientation === 'landscape' && (
        <style
          dangerouslySetInnerHTML={{
            __html: `@media print { @page { size: A4 landscape; margin: 0; } }`,
          }}
        />
      )}

      {/* 1:1 WebFont Multi-Student Print Stream (mounted only during Batch Print Class) */}
      {isBatchPrintingClass && (
        <div
          id="report-card-batch-webfont-print-stream"
          className="hidden print:block printable-batch-stream"
        >
          {activeSectionStudentsForBatchPrint.map((stuRes, idx) => (
            <div
              key={stuRes.student.id}
              style={{
                pageBreakBefore: idx > 0 ? 'always' : undefined,
                breakBefore: idx > 0 ? 'page' : undefined,
              }}
            >
              <WordTemplateReportCardSheet
                template={draftTemplate}
                result={stuRes}
                examId={selectedExam}
                examConfig={examConfigs[selectedExam]}
                logoFallbackSrc={logoFallbackSrc}
                previewMode="merged"
                isBatchStreamItem
                allExamMarks={allExamMarks}
                allExamConfigs={examConfigs}
              />
            </div>
          ))}
        </div>
      )}

      {/* Offscreen HiDPI Batch Class Render Stream (mounted only during HD Batch Class PDF Export) */}
      {isExportingBatchPixelPdf && (
        <div
          ref={batchPixelExportRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            width: `${getPaperDimensionsMm(draftTemplate.pageSetup).widthPx}px`,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          {activeSectionStudentsForBatchPrint.map((stuRes) => (
            <WordTemplateReportCardSheet
              key={`hd-batch-${stuRes.student.id}`}
              template={draftTemplate}
              result={stuRes}
              examId={selectedExam}
              examConfig={examConfigs[selectedExam]}
              logoFallbackSrc={logoFallbackSrc}
              previewMode="merged"
              disablePrintRoot
              allExamMarks={allExamMarks}
              allExamConfigs={examConfigs}
            />
          ))}
        </div>
      )}
      {/* Floating Selection Formatting Toolbar */}
      {floatingMiniToolbar &&
        selectedSection !== 'logo' &&
        selectedSection !== 'studentPhoto' && (
        <WordFloatingMiniToolbar
          toolbar={floatingMiniToolbar}
          availableFontOptions={availableFontOptions}
          currentFontFamily={
            selectedCustomBlock?.fontFamily || draftTemplate.typography.bodyFont
          }
          currentFontSize={
            selectedCustomBlock?.fontSizePx || draftTemplate.typography.bodySizePx
          }
          onChangeFontFamily={handleRibbonFontChange}
          onChangeFontSize={(sizePx) => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().setFontSize(`${sizePx}px`).run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, fontSizePx: sizePx }));
            } else {
              updateDraft((prev) => ({
                ...prev,
                typography: { ...prev.typography, bodySizePx: sizePx },
              }));
            }
          }}
          onToggleBold={() => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleBold().run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, bold: !b.bold }));
            }
          }}
          onToggleItalic={() => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleItalic().run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, italic: !b.italic }));
            }
          }}
          onToggleUnderline={() => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleUnderline().run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, underline: !b.underline }));
            }
          }}
          onToggleStrikethrough={() => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleStrike().run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, strikethrough: !b.strikethrough }));
            }
          }}
          onApplyTextColor={(hex) => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().setColor(hex).run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, textColor: hex }));
            }
          }}
          onApplyHighlight={(hex) => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleHighlight({ color: hex }).run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, backgroundColor: hex }));
            }
          }}
          onApplyAlignment={(align) => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().setTextAlign(align).run();
            } else if (selectedCustomBlock) {
              updateSelectedCustomBlock((b) => ({ ...b, alignment: align }));
            }
          }}
          onToggleBulletList={() => {
            if (activeRichEditor && !activeRichEditor.isDestroyed) {
              activeRichEditor.chain().focus().toggleBulletList().run();
            }
          }}
          onClose={() => setFloatingMiniToolbar(null)}
        />
      )}

      {/* Font Browser & Paragraph Spacing Dialog */}
      {fontParagraphModalTab !== null && (
        <WordFontAndParagraphModal
          open
          initialTab={fontParagraphModalTab}
          onClose={() => setFontParagraphModalTab(null)}
          draftTemplate={draftTemplate}
          selectedCustomBlock={selectedCustomBlock}
          onApplyFontStack={handleRibbonFontChange}
          onInsertBilingualText={(text) => handleInsertMergeToken(text)}
          onUploadCustomFontClick={() => fontFileInputRef.current?.click()}
          onUpdateIndentsAndSpacing={({
            firstLineIndentMm,
            hangingIndentMm,
            rightIndentMm,
            lineHeight,
            letterSpacingPx,
          }) => {
            updateDraft((prev) => ({
              ...prev,
              pageSetup: {
                ...prev.pageSetup,
                firstLineIndentMm,
                hangingIndentMm,
                rightIndentMm,
              },
              customBlocks: selectedCustomBlock
                ? (prev.customBlocks || []).map((b) =>
                    b.id === selectedCustomBlock.id
                      ? { ...b, lineHeight, letterSpacingPx }
                      : b
                  )
                : prev.customBlocks,
            }));
          }}
        />
      )}

      {/* Page Setup Dialog (Margins, Orientation, Paper Size) */}
      {showPageSetupModal && (
        <WordPageSetupModal
          open
          onClose={() => setShowPageSetupModal(false)}
          template={draftTemplate}
          onUpdateDraft={updateDraft}
        />
      )}

      {/* Borders & Shading Dialog */}
      {showBordersShadingModal && (
        <WordBordersAndShadingModal
          open
          onClose={() => setShowBordersShadingModal(false)}
          template={draftTemplate}
          selectedBlock={selectedCustomBlock}
          onUpdateDraft={updateDraft}
          onUpdateSelectedBlock={updateSelectedCustomBlock}
        />
      )}

      {/* Custom Insert Table Dialog */}
      {showInsertTableModal && (
        <WordInsertTableModal
          open
          onClose={() => setShowInsertTableModal(false)}
          onInsertTableBlock={(blk) => {
            updateDraft((prev) => ({
              ...prev,
              customBlocks: [...(prev.customBlocks || []), blk],
            }));
            setSelectedSection(`block:${blk.id}`);
            setSelectedBlockIds([blk.id]);
            setActiveRibbonTab('table-design');
          }}
        />
      )}

      {/* Right-Click Element Context Menu */}
      {contextMenu && (
        <WordContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          activeWrapMode={
            contextMenu.targetType === 'logo'
              ? draftTemplate.schoolHeader.logoWrapMode || 'in-front-of-text'
              : selectedCustomBlock?.wrapMode ||
                (selectedCustomBlock?.layoutMode === 'free' ? 'in-front-of-text' : 'inline')
          }
          isPictureTarget={
            contextMenu.targetType === 'logo' ||
            selectedCustomBlock?.kind === 'image' ||
            selectedCustomBlock?.kind === 'photo'
          }
          canModifyTarget={contextMenu.targetType === 'block' && Boolean(selectedCustomBlock)}
          onCut={handleCutSelection}
          onCopy={handleCopySelection}
          onPaste={() => {
            handlePasteSelection();
          }}
          onDuplicate={
            selectedCustomBlock ? () => handleDuplicateCustomBlock(selectedCustomBlock.id) : undefined
          }
          onApplyWrapMode={handleApplyWrapModeToSelection}
          onBringForward={
            selectedCustomBlock
              ? () =>
                  updateDraft((prev) => ({
                    ...prev,
                    customBlocks: bringCustomBlockForward(
                      prev.customBlocks || [],
                      selectedCustomBlock.id
                    ),
                  }))
              : undefined
          }
          onSendBackward={
            selectedCustomBlock
              ? () =>
                  updateDraft((prev) => ({
                    ...prev,
                    customBlocks: sendCustomBlockBackward(
                      prev.customBlocks || [],
                      selectedCustomBlock.id
                    ),
                  }))
              : undefined
          }
          onReplacePicture={() => {
            if (contextMenu.targetType === 'logo' || selectedSection === 'logo') {
              logoInputRef.current?.click();
            } else {
              blockImageInputRef.current?.click();
            }
          }}
          onDelete={
            selectedCustomBlock ? () => handleDeleteCustomBlock(selectedCustomBlock.id) : undefined
          }
          onOpenFontDialog={() => setFontParagraphModalTab('fonts')}
          onOpenParagraphDialog={() => setFontParagraphModalTab('paragraph')}
          onOpenBordersShading={() => setShowBordersShadingModal(true)}
        />
      )}

      {showMediaLibraryModal && (
        <SchoolMediaLibraryModal
          open={showMediaLibraryModal}
          onClose={() => setShowMediaLibraryModal(false)}
          onInsertImageUrl={(url, label) => handleInsertAssetImageOnCanvas(url, label)}
          onSetSchoolLogoUrl={(url) => {
            updateDraft((prev) => ({
              ...prev,
              schoolHeader: {
                ...prev.schoolHeader,
                showLogo: true,
                logoUrl: url,
              },
            }));
            setSelectedSection('logo');
            showStudioToast('Updated School Crest Logo from School Server Media Library');
          }}
        />
      )}

      {qualitySuiteModalTab !== null && (
        <StudioQualityAndGalleryModal
          open={qualitySuiteModalTab !== null}
          initialTab={qualitySuiteModalTab || 'preprint'}
          onClose={() => setQualitySuiteModalTab(null)}
          template={draftTemplate}
          activeResult={previewResult || null}
          allClassResults={computedResults}
          examId={selectedExam}
          examConfig={examConfigs[selectedExam]}
          onApplyAutoFix={(action: PrePrintAutoFixAction) => {
            pushUndoSnapshot();
            updateDraft((prev) => applyPrePrintAutoFix(prev, action));
            const labelMap: Record<PrePrintAutoFixAction, string> = {
              'auto-fit': 'Applied compact spacing to fit cleanly on 1 A4 sheet',
              'fix-margins': 'Adjusted page margins to printer-safe 14mm',
              'enable-page-numbers': 'Enabled Page X of Y numbering for multi-page sheets',
              'enable-verification-qr': 'Enabled footer verification QR badge',
            };
            showStudioToast(labelMap[action]);
          }}
          onJumpToStudentId={(studentId) => {
            onSelectStudentId(studentId);
            setQualitySuiteModalTab(null);
            const found = computedResults.find((r) => r.student.id === studentId);
            if (found) {
              showStudioToast(`Inspecting Roll ${found.student.rollNo} · ${found.student.name}`);
            }
          }}
          onApplyModernStarter={(starterId: ModernCleanStarterId) => {
            pushUndoSnapshot();
            const starterMeta = MODERN_CLEAN_STARTER_GALLERY.find((s) => s.id === starterId);
            updateDraft((prev) => {
              const built = buildModernCleanStarterTemplate(starterId, {
                ...prev.schoolHeader,
                logoUrl: prev.schoolHeader.logoUrl || logoFallbackSrc,
              });
              return { ...built, id: prev.id };
            });
            setQualitySuiteModalTab(null);
            showStudioToast(
              `Applied modern starter layout: ${starterMeta?.name || starterId}`
            );
          }}
          onRestoreSnapshot={(snap: TemplateVersionSnapshot) => {
            pushUndoSnapshot();
            updateDraft(() => snap.template);
            setQualitySuiteModalTab(null);
            showStudioToast(`Restored saved snapshot "${snap.label}"`);
          }}
          onOpenPrintPreview={() => {
            setQualitySuiteModalTab(null);
            setIsPrintPreviewOverlay(true);
          }}
          onBatchExportPdf={() => {
            setQualitySuiteModalTab(null);
            onDownloadClassPdf(draftTemplate);
          }}
        />
      )}

      {isPrintPreviewOverlay && previewResult && (
        <div
          data-testid="studio-1to1-print-preview-overlay"
          className="print:hidden fixed inset-0 z-[130] bg-slate-900/85 backdrop-blur-sm flex flex-col"
        >
          <div className="h-12 px-5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-semibold text-white tracking-tight">
                1:1 Print Preview
              </span>
              <span className="text-[11px] text-slate-400 truncate tabular-nums">
                Roll {previewResult.student.rollNo} · {previewResult.student.name}
              </span>
              {computedResults.length > 1 && (
                <div className="inline-flex items-center gap-1 ml-1">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = Math.max(
                        0,
                        computedResults.findIndex((r) => r.student.id === previewResult.student.id)
                      );
                      const prevIdx =
                        (idx - 1 + computedResults.length) % computedResults.length;
                      onSelectStudentId(computedResults[prevIdx].student.id);
                    }}
                    title="Previous Student (Alt+Left)"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = Math.max(
                        0,
                        computedResults.findIndex((r) => r.student.id === previewResult.student.id)
                      );
                      const nextIdx = (idx + 1) % computedResults.length;
                      onSelectStudentId(computedResults[nextIdx].student.id);
                    }}
                    title="Next Student (Alt+Right)"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onPrintCurrent}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => handlePixelPdfExport()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#185ABD] hover:bg-[#144B9E] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Pixel PDF</span>
              </button>
              <button
                type="button"
                data-testid="close-print-preview-btn"
                onClick={() => setIsPrintPreviewOverlay(false)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto py-8 px-4 flex justify-center">
            <div className="shadow-2xl bg-white h-fit">
              <WordTemplateReportCardSheet
                template={draftTemplate}
                result={previewResult}
                examId={selectedExam}
                examConfig={examConfigs[selectedExam]}
                logoFallbackSrc={logoFallbackSrc}
                previewMode="merged"
                inlineEditable={false}
                disablePrintRoot
              />
            </div>
          </div>
        </div>
      )}

      {studioToast && (
        <div
          role="status"
          data-testid="studio-action-toast"
          className="print:hidden no-print fixed bottom-10 right-5 z-50 px-3.5 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-lg border border-slate-700/60"
        >
          {studioToast}
        </div>
      )}
    </div>
  );
}
