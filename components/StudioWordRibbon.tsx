'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignHorizontalDistributeCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowUp,
  BringToFront,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  Grid,
  Group,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  LayoutTemplate,
  List,
  ListOrdered,
  Lock,
  Merge,
  Minus,
  PaintBucket,
  Palette,
  PanelRight,
  Printer,
  QrCode,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Scissors,
  Search,
  SendToBack,
  Shapes,
  ShieldCheck,
  Slash,
  SlidersHorizontal,
  Split,
  Strikethrough,
  Table2,
  Tags,
  Trash2,
  Type,
  Underline,
  Undo2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import type {
  CanvaFontPairingId,
  CanvaShapeType,
  CanvaThemePaletteId,
  ReportCardTemplateConfig,
  WordBlockTextAlignment,
  WordBorderStyle,
  WordCustomElementBlock,
  WordListStyle,
  WordPage1SectionId,
  WordPaperSize,
  WordTextTransform,
  WordTextWrapMode,
} from '@/lib/report-card-template';
import {
  CANVA_FONT_PAIRINGS,
  CANVA_THEME_PALETTES,
  PAPER_SIZE_SPECS,
  SMART_TABLE_PRESETS,
  SmartTablePresetId,
} from '@/lib/report-card-template';
import {
  type CanvaPhotoMaskId,
  TableCellRangeSelection,
  WordRibbonTabId,
} from '@/lib/studio-pro-engine';
import { WORD_TABLE_DESIGN_STYLES } from '@/lib/word-final-parity';
import {
  EDITORIAL_FONT_PAIRINGS,
  MODERN_SOFT_ACCENT_THEMES,
  type EditorialFontPairingId,
  type ModernSoftAccentThemeId,
} from '@/lib/word-modern-themes';
import {
  searchMergeFieldCatalog,
  type MergeFieldGroup,
} from '@/lib/tiptap-merge-chip';
import {
  GRADING_LEGEND_PRESETS,
  MODERN_LETTERHEAD_PRESETS,
  MODERN_PAGE_FRAME_PRESETS,
  type GradingLegendPresetId,
  type ModernLetterheadPresetId,
  type ModernPageFramePresetId,
} from '@/lib/word-report-card-studio';
import {
  applyPageMarginPreset,
  PAGE_MARGIN_PRESETS,
  type PageMarginPresetId,
} from '@/lib/word-final-studio-suite';

export interface StudioWordRibbonProps {
  activeTab: WordRibbonTabId;
  onTabChange: (tab: WordRibbonTabId) => void;
  activeEditor: Editor | null;
  draftTemplate: ReportCardTemplateConfig;
  selectedSection: string;
  selectedCustomBlock: WordCustomElementBlock | null;
  selectedBlockIds: string[];
  selectedCellRange: TableCellRangeSelection | null;
  availableFontOptions: Array<{ label: string; value: string }>;
  showSidePanel: boolean;
  zoom: '75%' | '90%' | '100%' | '115%' | '125%';
  printReadiness: {
    status: 'optimal' | 'tight' | 'overflow';
    fillPercent: number;
    summary: string;
    suggestions: string[];
  };
  onOpenTemplatesGallery?: () => void;
  onSelectSection: (sec: string) => void;
  onRibbonFontChange: (fontVal: string) => void;
  onUpdateDraft: (updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig) => void;
  onUpdateSelectedBlock: (updater: (b: WordCustomElementBlock) => WordCustomElementBlock) => void;
  onAddWordBlock: (kind: WordCustomElementBlock['kind']) => void;
  onAddSmartTable: (presetId: SmartTablePresetId) => void;
  onAddGridTable: (rows: number, cols: number) => void;
  onAddNewPage: () => void;
  onInsertDataChip: (token: string) => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onDuplicateBlock: (blockId: string) => void;
  onDeleteBlock: (blockId: string) => void;
  onCopySelectedBlocks?: () => void;
  onCutSelectedBlocks?: () => void;
  onPasteCopiedBlocks?: () => void;
  onApplyWrapMode?: (mode: WordTextWrapMode) => void;
  onReplaceSelectedPicture?: () => void;
  onResetSelectedPicture?: () => void;
  onMovePage1Section: (sec: WordPage1SectionId, dir: 'up' | 'down') => void;
  onApplyThemePalette: (id: CanvaThemePaletteId) => void;
  onApplyFontPairing: (id: CanvaFontPairingId) => void;
  onApplyModernTheme?: (id: ModernSoftAccentThemeId) => void;
  onApplyEditorialFontPairing?: (id: EditorialFontPairingId) => void;
  onApplyLetterheadPreset?: (id: ModernLetterheadPresetId) => void;
  onApplyPageFramePreset?: (id: ModernPageFramePresetId) => void;
  onApplyGradingLegendPreset?: (id: GradingLegendPresetId) => void;
  onInsertAcademicBlock?: (
    kind: 'co-scholastic' | 'signature-strip' | 'grading-legend' | 'hairline-divider'
  ) => void;
  onOpenQualitySuite?: (tab: 'preprint' | 'batch-guard' | 'gallery-snapshots') => void;
  onTogglePrintPreview?: () => void;
  isPrintPreview?: boolean;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onAlignDistributeSelected: (
    action:
      | 'left'
      | 'center-x'
      | 'right'
      | 'top'
      | 'center-y'
      | 'bottom'
      | 'distribute-h'
      | 'distribute-v'
  ) => void;
  onTableMergeCells: () => void;
  onTableSplitCell: () => void;
  onTableToggleDiagonal: () => void;
  onTableRangeBorder: (
    preset: 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' | 'none',
    color: string,
    widthPx: number
  ) => void;
  onTableRangeVAlign: (vAlign: 'top' | 'middle' | 'bottom') => void;
  onTableRangeShading: (hex: string) => void;
  onTableAddRow: () => void;
  onTableAddCol: () => void;
  onTableDeleteRow?: () => void;
  onTableDeleteCol?: () => void;
  onTableAutoFitCols?: () => void;
  onTableMergeTopBanner: () => void;
  onTableSyncSubjects: () => void;
  onAutoFitToOnePage: () => void;
  onZoomChange: (z: '75%' | '90%' | '100%' | '115%' | '125%') => void;
  onToggleSidePanel: () => void;
  onVectorPrint: () => void;
  onOpenFontParagraphDialog?: (initialTab?: 'fonts' | 'marathi-hindi' | 'paragraph') => void;
  editingHeaderFooterZone?: 'header' | 'footer' | null;
  onCloseHeaderFooterMode?: () => void;
  onOpenPageSetupModal?: () => void;
  onOpenBordersShadingModal?: () => void;
  onOpenInsertTableModal?: () => void;
  zoomPct?: number;
  zoomPresetLabel?: string;
  onSetZoomPct?: (pct: number) => void;
  onFitPage?: () => void;
  onFitWidth?: () => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  hideTabStrip?: boolean;
}

const MERGE_FIELDS = [
  { label: 'Student Name', token: '{{Student_Name}}' },
  { label: 'Class & Section', token: '{{Class_Section}}' },
  { label: 'Roll No.', token: '{{Roll_No}}' },
  { label: 'House', token: '{{House}}' },
  { label: 'Father Name', token: '{{Father_Name}}' },
  { label: 'Mother Name', token: '{{Mother_Name}}' },
  { label: 'Total Marks', token: '{{Total_Marks}}' },
  { label: 'Percentage %', token: '{{Percentage}}%' },
  { label: 'Grade', token: '{{Grade}}' },
  { label: 'Class Rank', token: '{{Class_Rank}}' },
  { label: 'Attendance', token: '{{Attendance}}' },
  { label: 'Result Status', token: '{{Result_Status}}' },
  { label: 'School Name', token: '{{School_Name}}' },
  { label: 'Exam Heading', token: '{{Exam_Heading}}' },
];

const WORD_PAPER_COLORS = [
  { label: 'White (Default)', hex: '#FFFFFF' },
  { label: 'Warm Ivory', hex: '#FFFDF7' },
  { label: 'Cream Parchment', hex: '#FEFCE8' },
  { label: 'Cool Paper', hex: '#F8FAFC' },
  { label: 'Soft Tint Blue', hex: '#F0F7FF' },
];

function RibbonGroup({ children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1 pr-2.5 mr-1 border-r border-slate-200/80 last:border-r-0 last:pr-0 last:mr-0 py-0.5">
      <div className="flex items-center gap-1 flex-wrap">{children}</div>
    </div>
  );
}

const StudioWordRibbon = React.memo(function StudioWordRibbon({
  activeTab,
  onTabChange,
  activeEditor,
  draftTemplate,
  selectedSection,
  selectedCustomBlock,
  selectedBlockIds,
  selectedCellRange,
  availableFontOptions,
  showSidePanel,
  zoom,
  printReadiness,
  onOpenTemplatesGallery,
  onSelectSection,
  onRibbonFontChange,
  onUpdateDraft,
  onUpdateSelectedBlock,
  onAddWordBlock,
  onAddSmartTable,
  onAddGridTable,
  onAddNewPage,
  onInsertDataChip,
  onBringForward,
  onSendBackward,
  onDuplicateBlock,
  onDeleteBlock,
  onCopySelectedBlocks,
  onCutSelectedBlocks,
  onPasteCopiedBlocks,
  onApplyWrapMode,
  onReplaceSelectedPicture,
  onResetSelectedPicture,
  onMovePage1Section,
  onApplyThemePalette,
  onApplyFontPairing,
  onApplyModernTheme,
  onApplyEditorialFontPairing,
  onApplyLetterheadPreset,
  onApplyPageFramePreset,
  onApplyGradingLegendPreset,
  onInsertAcademicBlock,
  onOpenQualitySuite,
  onTogglePrintPreview,
  isPrintPreview = false,
  onGroupSelected,
  onUngroupSelected,
  onAlignDistributeSelected,
  onTableMergeCells,
  onTableSplitCell,
  onTableToggleDiagonal,
  onTableRangeBorder,
  onTableRangeVAlign,
  onTableRangeShading,
  onTableAddRow,
  onTableAddCol,
  onTableDeleteRow,
  onTableDeleteCol,
  onTableAutoFitCols,
  onTableMergeTopBanner,
  onTableSyncSubjects,
  onAutoFitToOnePage,
  onZoomChange,
  onToggleSidePanel,
  onVectorPrint,
  onOpenFontParagraphDialog,
  editingHeaderFooterZone = null,
  onCloseHeaderFooterMode,
  onOpenPageSetupModal,
  onOpenBordersShadingModal,
  onOpenInsertTableModal,
  zoomPct,
  zoomPresetLabel,
  onSetZoomPct,
  onFitPage,
  onFitWidth,
  focusMode = false,
  onToggleFocusMode,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  hideTabStrip = false,
}: StudioWordRibbonProps) {
  const [tableBorderColor, setTableBorderColor] = useState('#000000');
  const [tableBorderWidth, setTableBorderWidth] = useState(1);
  const [showTableGridPicker, setShowTableGridPicker] = useState(false);
  const [showZoomDropdown, setShowZoomDropdown] = useState(false);
  const [showModernThemeMenu, setShowModernThemeMenu] = useState(false);
  const [showQuickFieldMenu, setShowQuickFieldMenu] = useState(false);
  const [quickFieldSearch, setQuickFieldSearch] = useState('');
  const [quickFieldGroup, setQuickFieldGroup] = useState<MergeFieldGroup | 'All'>('All');
  const [hoveredGridCell, setHoveredGridCell] = useState<{ r: number; c: number }>({ r: 4, c: 4 });
  const [showMoreHomeTools, setShowMoreHomeTools] = useState(false);
  const [, setEditorSyncTick] = useState(0);
  const ribbonRootRef = useRef<HTMLDivElement | null>(null);
  const resolvedZoomPct = typeof zoomPct === 'number' ? Math.round(zoomPct) : parseInt(zoom, 10) || 100;

  // Auto-dismiss all ribbon popovers when clicking outside or pressing Escape
  useEffect(() => {
    const anyMenuOpen =
      showZoomDropdown ||
      showModernThemeMenu ||
      showQuickFieldMenu ||
      showTableGridPicker;
    if (!anyMenuOpen) return;
    const closeAll = () => {
      setShowZoomDropdown(false);
      setShowModernThemeMenu(false);
      setShowQuickFieldMenu(false);
      setShowTableGridPicker(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (ribbonRootRef.current && !ribbonRootRef.current.contains(e.target as Node)) {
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
  }, [showZoomDropdown, showModernThemeMenu, showQuickFieldMenu, showTableGridPicker]);

  // Live-sync ribbon active states on every cursor/selection change
  useEffect(() => {
    if (!activeEditor || activeEditor.isDestroyed) return;
    const bump = () => setEditorSyncTick((t) => (t + 1) % 100000);
    activeEditor.on('selectionUpdate', bump);
    activeEditor.on('transaction', bump);
    return () => {
      activeEditor.off('selectionUpdate', bump);
      activeEditor.off('transaction', bump);
    };
  }, [activeEditor]);

  const isContinuousWordMode = false;
  const canUseActiveEditor = Boolean(
    activeEditor && !activeEditor.isDestroyed && activeEditor.isFocused
  );
  const isTableSelected = selectedCustomBlock?.kind === 'table';
  const isPictureSelected =
    selectedSection === 'logo' ||
    selectedSection === 'studentPhoto' ||
    selectedCustomBlock?.kind === 'image' ||
    selectedCustomBlock?.kind === 'photo' ||
    selectedCustomBlock?.kind === 'qr';
  const isShapeSelected =
    selectedCustomBlock?.kind === 'shape' || selectedCustomBlock?.kind === 'banner';
  const isHeaderFooterActive =
    Boolean(editingHeaderFooterZone) || selectedSection === 'pageSetup';
  const activeWrapMode: WordTextWrapMode =
    selectedSection === 'logo'
      ? draftTemplate.schoolHeader.logoWrapMode || 'in-front-of-text'
      : selectedCustomBlock?.wrapMode ||
        (selectedCustomBlock?.layoutMode === 'free' ? 'in-front-of-text' : 'inline');

  const runInlineOrBlockFont = (fontVal: string) => {
    if (canUseActiveEditor && activeEditor) {
      activeEditor.chain().focus().setFontFamily(fontVal).run();
      if (isContinuousWordMode && activeEditor.getText().trim().length === 0) {
        onUpdateDraft((prev) => ({
          ...prev,
          typography: { ...prev.typography, bodyFont: fontVal },
        }));
      }
      return;
    }
    onRibbonFontChange(fontVal);
  };

  const runInlineOrBlockSize = (sz: number) => {
    if (canUseActiveEditor && activeEditor) {
      activeEditor.chain().focus().setFontSize(`${sz}px`).run();
      if (isContinuousWordMode && activeEditor.getText().trim().length === 0) {
        onUpdateDraft((prev) => ({
          ...prev,
          typography: { ...prev.typography, bodySizePx: sz },
        }));
      }
      return;
    }
    if (selectedCustomBlock) {
      onUpdateSelectedBlock((b) => ({ ...b, fontSizePx: sz }));
    } else if (selectedSection === 'header') {
      onUpdateDraft((prev) => ({
        ...prev,
        typography: { ...prev.typography, schoolNameSizePx: sz },
      }));
    } else if (selectedSection === 'title') {
      onUpdateDraft((prev) => ({
        ...prev,
        typography: { ...prev.typography, examHeadingSizePx: sz },
      }));
    } else if (selectedSection === 'subjectsTable') {
      onUpdateDraft((prev) => ({
        ...prev,
        typography: { ...prev.typography, subjectTableSizePx: sz },
      }));
    } else {
      onUpdateDraft((prev) => ({
        ...prev,
        typography: { ...prev.typography, bodySizePx: sz },
      }));
    }
  };

  const applyQuickStyle = (st: 'normal' | 'h1' | 'h2' | 'schoolTitle' | 'caption') => {
    const presets: Record<
      typeof st,
      { sizePx: number; bold: boolean; color: string; headingLevel?: 1 | 2 | 3; transform?: WordTextTransform }
    > = {
      normal: { sizePx: 12, bold: false, color: '#000000' },
      h1: { sizePx: 18, bold: true, color: '#185ABD', headingLevel: 1 },
      h2: { sizePx: 14, bold: true, color: '#1E3A8A', headingLevel: 2 },
      schoolTitle: { sizePx: 24, bold: true, color: '#1E3A8A', headingLevel: 1, transform: 'uppercase' },
      caption: { sizePx: 10, bold: false, color: '#475569' },
    };
    const spec = presets[st];
    if (canUseActiveEditor && activeEditor) {
      const chain = activeEditor.chain().focus();
      if (spec.headingLevel) {
        chain.setHeading({ level: spec.headingLevel });
      } else {
        chain.setParagraph();
      }
      chain.setFontSize(`${spec.sizePx}px`).setColor(spec.color);
      if (spec.bold) chain.setBold();
      else chain.unsetBold();
      chain.run();
    }
    if (selectedCustomBlock) {
      onUpdateSelectedBlock((b) => ({
        ...b,
        fontSizePx: spec.sizePx,
        bold: spec.bold,
        textColor: spec.color,
        textTransform: spec.transform || 'none',
      }));
    }
  };

  const activeEditorFontFamily =
    canUseActiveEditor && activeEditor
      ? String(activeEditor.getAttributes('textStyle').fontFamily || '')
      : '';
  const currentFontFamily =
    activeEditorFontFamily ||
    (selectedCustomBlock
      ? selectedCustomBlock.fontFamily || draftTemplate.typography.bodyFont
      : selectedSection === 'header'
      ? draftTemplate.typography.schoolNameFont
      : draftTemplate.typography.bodyFont);

  const activeEditorFontSizePx =
    canUseActiveEditor && activeEditor
      ? Number.parseInt(String(activeEditor.getAttributes('textStyle').fontSize || ''), 10)
      : NaN;

  const currentFontSize = Math.round(
    Number.isFinite(activeEditorFontSizePx) && activeEditorFontSizePx > 0
      ? activeEditorFontSizePx
      : selectedCustomBlock
      ? selectedCustomBlock.fontSizePx || draftTemplate.typography.bodySizePx
      : selectedSection === 'header'
      ? draftTemplate.typography.schoolNameSizePx
      : selectedSection === 'title'
      ? draftTemplate.typography.examHeadingSizePx
      : selectedSection === 'subjectsTable'
      ? draftTemplate.typography.subjectTableSizePx
      : draftTemplate.typography.bodySizePx
  );

  const fontSizeOptions = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48];
  if (!fontSizeOptions.includes(currentFontSize) && currentFontSize >= 6 && currentFontSize <= 96) {
    fontSizeOptions.push(currentFontSize);
    fontSizeOptions.sort((a, b) => a - b);
  }

  const activeEditorColor =
    canUseActiveEditor && activeEditor
      ? String(activeEditor.getAttributes('textStyle').color || '')
      : '';
  const currentTextColor =
    activeEditorColor && activeEditorColor.startsWith('#')
      ? activeEditorColor
      : selectedCustomBlock?.textColor ||
        (isContinuousWordMode ? '#111827' : draftTemplate.typography.schoolNameColor) ||
        '#0F172A';

  const activeEditorLineHeight =
    canUseActiveEditor && activeEditor
      ? Number.parseFloat(
          String(
            activeEditor.getAttributes('paragraph').lineHeight ||
              activeEditor.getAttributes('heading').lineHeight ||
              ''
          )
        )
      : NaN;
  const currentLineHeight = Number.isFinite(activeEditorLineHeight)
    ? activeEditorLineHeight
    : selectedCustomBlock?.lineHeight ?? 1.35;

  const primaryTabs: Array<{ id: WordRibbonTabId; label: string; contextual?: boolean }> = [
    { id: 'home', label: 'Home' },
    { id: 'insert', label: 'Insert' },
    { id: 'design', label: 'Design' },
    { id: 'layout', label: 'Layout' },
    { id: 'table-design', label: 'Table Design', contextual: true },
    { id: 'table', label: 'Table Layout', contextual: true },
    { id: 'picture', label: 'Picture Format', contextual: true },
    { id: 'shape', label: 'Shape Format', contextual: true },
    { id: 'header-footer', label: 'Header & Footer', contextual: true },
  ];

  return (
    <div
      ref={ribbonRootRef}
      data-studio-ribbon="true"
      data-testid="canvas-contextual-toolbar"
      className="bg-white border-b border-slate-200/80 select-none shrink-0"
    >
      {/* STREAMLINED SLIM RIBBON TAB STRIP (hidden cleanly in Focus Mode or 2-line merged header) */}
      {!focusMode && !hideTabStrip && (
      <div className="px-2.5 sm:px-3 bg-white border-b border-slate-100 flex items-center justify-between gap-2 min-h-[30px]">
        <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
          {primaryTabs
            .filter((t) => {
              if (!t.contextual) return true;
              if (activeTab === t.id) return true;
              if ((t.id === 'table' || t.id === 'table-design') && isTableSelected) return true;
              if (t.id === 'picture' && isPictureSelected) return true;
              if (t.id === 'shape' && isShapeSelected) return true;
              if (t.id === 'header-footer' && isHeaderFooterActive) return true;
              return false;
            })
            .map((t) => {
              const active = activeTab === t.id;
              const highlightContextual =
                ((t.id === 'table' || t.id === 'table-design') && isTableSelected) ||
                (t.id === 'picture' && isPictureSelected) ||
                (t.id === 'shape' && isShapeSelected) ||
                (t.id === 'header-footer' && isHeaderFooterActive);
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`ribbon-tab-${t.id}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onTabChange(t.id)}
                  className={`relative px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#0F172A] font-semibold'
                      : highlightContextual
                      ? 'text-[#185ABD] font-medium hover:text-[#144B9E]'
                      : 'text-slate-500 font-normal hover:text-slate-900'
                  }`}
                >
                  <span>{t.label}</span>
                  {active && (
                    <span className="absolute left-1.5 right-1.5 bottom-0 h-[2px] bg-[#185ABD] rounded-full" />
                  )}
                </button>
              );
            })}

          {!isContinuousWordMode && (
            <>
              <div className="h-3.5 w-px bg-slate-200 mx-1.5" />
              <select
                aria-label="Selected Document Section"
                value={selectedSection}
                onChange={(e) => onSelectSection(e.target.value)}
                className="h-6 px-2 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200/80 rounded-md focus:outline-none focus:border-slate-400 cursor-pointer max-w-[175px]"
              >
                <option value="header">Header: School Name</option>
                <option value="logo">Picture: School Logo</option>
                <option value="title">Header: Exam Title</option>
                <option value="studentTable">1. Student Details Table</option>
                <option value="subjectsTable">2. Subject Marks Table</option>
                <option value="summary">3. Summary Row</option>
                <option value="remarks">4. Teacher Remarks</option>
                <option value="page2">Page 2: Grading &amp; Signs</option>
                <option value="pageSetup">Running Header / Footer</option>
                {(draftTemplate.customBlocks || []).map((b, i) => (
                  <option key={b.id} value={`block:${b.id}`}>
                    #{i + 1} {b.kind === 'table' ? 'Table' : b.kind === 'text' ? 'Text Box' : b.kind}: {(b.title || 'Untitled').slice(0, 18)}
                  </option>
                ))}
              </select>
            </>
          )}

          {selectedBlockIds.length > 1 && (
            <span className="text-[11px] font-medium text-slate-600 px-2">
              {selectedBlockIds.length} selected
            </span>
          )}
        </div>

        {/* Right Quick Document Utilities */}
        <div className="flex items-center gap-1 sm:gap-1.5 py-1 shrink-0 pl-1 border-l border-slate-100 sm:border-l-0">
          {onOpenTemplatesGallery && (
            <button
              type="button"
              onClick={onOpenTemplatesGallery}
              title="Templates Gallery"
              className="inline-flex items-center gap-1.5 h-7 px-2 sm:px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Templates</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSidePanel}
            title="Show or hide Inspector"
            className={`inline-flex items-center gap-1 h-6 px-2 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap transition-colors ${
              showSidePanel
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Inspector</span>
          </button>
        </div>
      </div>
      )}

      {/* GOOGLE DOCS-STYLE PILL SINGLE-ROW FORMATTING TOOLBAR */}
      <div className="px-2 sm:px-3 py-1 bg-white">
      <div
        className={`px-2 py-0.5 flex items-center gap-1 bg-[#EDF2FA] overflow-x-auto no-scrollbar lg:overflow-visible min-h-[34px] transition-all ${
          showMoreHomeTools || activeTab !== 'home' ? 'rounded-xl' : 'rounded-full'
        }`}
      >
        {/* ==================== TAB 1: HOME ==================== */}
        {activeTab === 'home' && (
          <div className="w-full flex flex-col gap-1">
            {/* Primary Single-Row Formatting Bar (never wraps onto extra lines) */}
            <div className="flex flex-nowrap items-center gap-1 w-full">
              {/* Google Docs Quick Actions: Undo, Redo, Print, Zoom Dropdown */}
              <div className="flex items-center gap-px pr-1 border-r border-slate-200/90 shrink-0">
                {onUndo && (
                  <button
                    type="button"
                    data-testid="studio-undo-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onUndo}
                    disabled={!canUndo}
                    title="Undo (Ctrl+Z)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-white/90 disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onRedo && (
                  <button
                    type="button"
                    data-testid="studio-redo-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onRedo}
                    disabled={!canRedo}
                    title="Redo (Ctrl+Y)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-white/90 disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onVectorPrint && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onVectorPrint}
                    title="Print (Ctrl+P)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-white/90 cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Google Docs-style Quick Zoom Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="ribbon-zoom-dropdown-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowZoomDropdown((v) => !v)}
                    title="Change document zoom (or hold Ctrl + Scroll)"
                    className="inline-flex items-center gap-0.5 h-7 px-1 text-xs font-medium tabular-nums text-slate-800 hover:bg-white/90 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <span>{zoomPresetLabel || `${resolvedZoomPct}%`}</span>
                    <ChevronDown className="w-3 h-3 text-slate-500" />
                  </button>
                  {showZoomDropdown && (
                    <div
                      data-testid="ribbon-zoom-dropdown-menu"
                      className="absolute left-0 top-8 z-50 w-36 bg-white border border-slate-200 rounded-lg shadow-xl py-1 text-xs"
                    >
                      {onFitPage && (
                        <button
                          type="button"
                          onClick={() => {
                            onFitPage();
                            setShowZoomDropdown(false);
                          }}
                          className="w-full px-3 py-1.5 text-left font-medium text-slate-800 hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                        >
                          <span>Fit Page</span>
                          <span className="text-[10px] text-slate-400">Whole</span>
                        </button>
                      )}
                      {onFitWidth && (
                        <button
                          type="button"
                          onClick={() => {
                            onFitWidth();
                            setShowZoomDropdown(false);
                          }}
                          className="w-full px-3 py-1.5 text-left font-medium text-slate-800 hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                        >
                          <span>Fit Width</span>
                          <span className="text-[10px] text-slate-400">Wide</span>
                        </button>
                      )}
                      {(onFitPage || onFitWidth) && <div className="my-1 border-t border-slate-100" />}
                      {[50, 75, 90, 100, 125, 150, 200].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            if (onSetZoomPct) {
                              onSetZoomPct(pct);
                            } else if (pct === 75 || pct === 90 || pct === 100 || pct === 115 || pct === 125) {
                              onZoomChange(`${pct}%` as '75%' | '90%' | '100%' | '115%' | '125%');
                            }
                            setShowZoomDropdown(false);
                          }}
                          className={`w-full px-3 py-1 text-left tabular-nums cursor-pointer transition-colors ${
                            resolvedZoomPct === pct
                              ? 'bg-[#EDF2FA] text-[#185ABD] font-semibold'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Google Docs-style Compact Text Style Selector */}
              <div className="flex items-center pr-1 border-r border-slate-200/80 shrink-0" data-testid="ribbon-quick-styles">
                <select
                  aria-label="Text Style"
                  value={
                    canUseActiveEditor && activeEditor
                      ? activeEditor.isActive('heading', { level: 1 }) && currentFontSize >= 22
                        ? 'schoolTitle'
                        : activeEditor.isActive('heading', { level: 1 })
                        ? 'h1'
                        : activeEditor.isActive('heading', { level: 2 })
                        ? 'h2'
                        : currentFontSize <= 10
                        ? 'caption'
                        : 'normal'
                      : 'normal'
                  }
                  onChange={(e) =>
                    applyQuickStyle(e.target.value as 'normal' | 'h1' | 'h2' | 'schoolTitle' | 'caption')
                  }
                  className="h-7 px-1.5 text-xs font-medium text-slate-700 bg-transparent hover:bg-white/90 border border-transparent hover:border-slate-200/80 rounded-md w-[108px] cursor-pointer focus:outline-none focus:bg-white focus:border-slate-300"
                >
                  <option value="normal">Normal text</option>
                  <option value="schoolTitle">Title</option>
                  <option value="h1">Heading 1</option>
                  <option value="h2">Heading 2</option>
                  <option value="caption">Caption</option>
                </select>
              </div>

              {/* Font Family & Size */}
              <div className="flex items-center gap-0.5 pr-1 border-r border-slate-200/80 shrink-0">
                <select
                  aria-label="Font Family"
                  data-testid="ribbon-font-family"
                  value={currentFontFamily}
                  onChange={(e) => runInlineOrBlockFont(e.target.value)}
                  className="h-7 px-1.5 text-xs text-slate-700 bg-white/80 hover:bg-white border border-slate-200/80 rounded-md w-[158px] cursor-pointer focus:outline-none focus:border-slate-400"
                >
                  {availableFontOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Font Size"
                  data-testid="ribbon-font-size"
                  value={currentFontSize}
                  onChange={(e) => runInlineOrBlockSize(Number(e.target.value))}
                  className="h-7 px-1 text-xs font-mono tabular-nums text-slate-700 bg-white/80 hover:bg-white border border-slate-200/80 rounded-md cursor-pointer focus:outline-none focus:border-slate-400"
                >
                  {fontSizeOptions.map((px) => (
                    <option key={px} value={px}>
                      {px}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  title="Increase Font Size"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runInlineOrBlockSize(Math.min(56, currentFontSize + 1))}
                  className="h-7 px-1 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-white/90 rounded-md cursor-pointer"
                >
                  A+
                </button>
                <button
                  type="button"
                  title="Decrease Font Size"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runInlineOrBlockSize(Math.max(8, currentFontSize - 1))}
                  className="h-7 px-1 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-white/90 rounded-md cursor-pointer"
                >
                  A−
                </button>
              </div>

              {/* Core Text Formatting: Bold, Italic, Underline, Strike, Color, Highlight, Clear */}
              <div className="flex items-center gap-px pr-1 border-r border-slate-200/80 shrink-0">
                <button
                  type="button"
                  data-testid="ribbon-bold"
                  title="Bold (Ctrl+B)"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleBold().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, bold: !b.bold }));
                    } else {
                      onUpdateDraft((prev) => ({
                        ...prev,
                        typography: {
                          ...prev.typography,
                          boldTableText: !prev.typography.boldTableText,
                        },
                      }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    (canUseActiveEditor && activeEditor
                      ? activeEditor.isActive('bold')
                      : selectedCustomBlock
                      ? selectedCustomBlock.bold
                      : draftTemplate.typography.boldTableText)
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  data-testid="ribbon-italic"
                  title="Italic (Ctrl+I)"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleItalic().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, italic: !b.italic }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                    (canUseActiveEditor && activeEditor
                      ? activeEditor.isActive('italic')
                      : selectedCustomBlock?.italic)
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="ribbon-underline"
                  title="Underline (Ctrl+U)"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleUnderline().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, underline: !b.underline }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                    (canUseActiveEditor && activeEditor
                      ? activeEditor.isActive('underline')
                      : selectedCustomBlock?.underline)
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="ribbon-strikethrough"
                  title="Strikethrough"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleStrike().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, strikethrough: !b.strikethrough }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                    (canUseActiveEditor && activeEditor
                      ? activeEditor.isActive('strike')
                      : selectedCustomBlock?.strikethrough)
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>

                <label
                  className="inline-flex items-center gap-0.5 px-1 h-7 rounded-md hover:bg-slate-100 cursor-pointer"
                  title="Text Color"
                >
                  <span
                    className="text-xs font-bold leading-none border-b-2 px-0.5 text-slate-800"
                    style={{
                      borderColor: currentTextColor,
                    }}
                  >
                    A
                  </span>
                  <input
                    type="color"
                    aria-label="Font Color"
                    data-testid="ribbon-text-color"
                    value={currentTextColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      if (canUseActiveEditor && activeEditor) {
                        activeEditor.chain().focus().setColor(hex).run();
                      } else if (selectedCustomBlock) {
                        onUpdateSelectedBlock((b) => ({ ...b, textColor: hex }));
                      } else {
                        onUpdateDraft((prev) => ({
                          ...prev,
                          typography: { ...prev.typography, schoolNameColor: hex },
                        }));
                      }
                    }}
                    className="w-3.5 h-3.5 p-0 border-0 bg-transparent cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  title="Clear Formatting"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (activeEditor) {
                      activeEditor.chain().focus().unsetAllMarks().clearNodes().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        bold: false,
                        italic: false,
                        underline: false,
                        strikethrough: false,
                        textTransform: 'none',
                        textEffect: 'none',
                      }));
                    }
                  }}
                  className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <RemoveFormatting className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Alignment & Lists */}
              <div className="flex items-center gap-px pr-1 border-r border-slate-200/80 shrink-0">
                {(['left', 'center', 'right', 'justify'] as WordBlockTextAlignment[]).map((align) => (
                  <button
                    key={align}
                    type="button"
                    data-testid={`ribbon-align-${align}`}
                    title={`Align ${align}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (canUseActiveEditor && activeEditor) {
                        activeEditor.chain().focus().setTextAlign(align).run();
                      }
                      if (selectedCustomBlock) {
                        onUpdateSelectedBlock((b) => ({ ...b, alignment: align }));
                      } else if (align !== 'justify' && !isContinuousWordMode) {
                        if (selectedSection === 'header') {
                          onUpdateDraft((prev) => ({
                            ...prev,
                            schoolHeader: { ...prev.schoolHeader, alignment: align },
                          }));
                        } else if (selectedSection === 'title') {
                          onUpdateDraft((prev) => ({
                            ...prev,
                            titleBlock: { ...prev.titleBlock, alignment: align },
                          }));
                        } else if (selectedSection === 'subjectsTable') {
                          onUpdateDraft((prev) => ({
                            ...prev,
                            subjectsTable: { ...prev.subjectsTable, subjectNameAlign: align },
                          }));
                        }
                      }
                    }}
                    className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                      (canUseActiveEditor && activeEditor
                        ? activeEditor.isActive({ textAlign: align })
                        : (selectedCustomBlock?.alignment || 'left') === align)
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {align === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : align === 'center' ? (
                      <AlignCenter className="w-3.5 h-3.5" />
                    ) : align === 'right' ? (
                      <AlignRight className="w-3.5 h-3.5" />
                    ) : (
                      <AlignJustify className="w-3.5 h-3.5" />
                    )}
                  </button>
                ))}

                <div className="w-px h-4 bg-slate-200 mx-0.5" />

                <button
                  type="button"
                  data-testid="ribbon-list-disc"
                  title="Bullet List"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleBulletList().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        listStyle: b.listStyle === 'disc' ? 'none' : 'disc',
                      }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                    activeEditor?.isActive('bulletList') || selectedCustomBlock?.listStyle === 'disc'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="ribbon-list-decimal"
                  title="Numbered List"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().toggleOrderedList().run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        listStyle: b.listStyle === 'decimal' ? 'none' : 'decimal',
                      }));
                    }
                  }}
                  className={`w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                    activeEditor?.isActive('orderedList') || selectedCustomBlock?.listStyle === 'decimal'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title="Decrease Indent"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (activeEditor?.isActive('taskItem')) {
                      activeEditor.chain().focus().liftListItem('taskItem').run();
                    } else if (activeEditor?.isActive('listItem')) {
                      activeEditor.chain().focus().liftListItem('listItem').run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        firstLineIndentMm: Math.max(0, (b.firstLineIndentMm || 0) - 5),
                      }));
                    } else {
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          firstLineIndentMm: Math.max(0, (prev.pageSetup.firstLineIndentMm || 0) - 5),
                        },
                      }));
                    }
                  }}
                  className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IndentDecrease className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Increase Indent"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (activeEditor?.isActive('taskItem')) {
                      activeEditor.chain().focus().sinkListItem('taskItem').run();
                    } else if (activeEditor?.isActive('listItem')) {
                      activeEditor.chain().focus().sinkListItem('listItem').run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        firstLineIndentMm: Math.min(40, (b.firstLineIndentMm || 0) + 5),
                      }));
                    } else {
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          firstLineIndentMm: Math.min(40, (prev.pageSetup.firstLineIndentMm || 0) + 5),
                        },
                      }));
                    }
                  }}
                  className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IndentIncrease className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Clipboard & Quick Utilities */}
              <div className="flex items-center gap-0.5 shrink-0">
                {onPasteCopiedBlocks && (
                  <button
                    type="button"
                    data-testid="ribbon-paste-blocks"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onPasteCopiedBlocks}
                    title="Paste (Ctrl+V)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-white/90 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                  </button>
                )}
                {onCutSelectedBlocks && (
                  <button
                    type="button"
                    data-testid="ribbon-cut-blocks"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onCutSelectedBlocks}
                    title="Cut (Ctrl+X)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                  </button>
                )}
                {onCopySelectedBlocks && (
                  <button
                    type="button"
                    data-testid="ribbon-copy-blocks"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onCopySelectedBlocks}
                    title="Copy (Ctrl+C)"
                    className="w-[26px] h-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}

                {(onApplyModernTheme || onApplyEditorialFontPairing) && (
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="ribbon-modern-themes-btn"
                      onClick={() => setShowModernThemeMenu((v) => !v)}
                      title="1-Click Soft-Accent Report Card Themes & Editorial Font Pairings"
                      className={`inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        showModernThemeMenu
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 bg-white/85 hover:bg-white hover:text-slate-900 border border-slate-200/80'
                      }`}
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>Theme</span>
                    </button>
                    {showModernThemeMenu && (
                      <div
                        data-testid="ribbon-modern-themes-popover"
                        className="absolute right-0 top-full mt-1.5 w-[310px] bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-[80] space-y-3"
                      >
                        {onApplyModernTheme && (
                          <div>
                            <div className="text-[11px] font-semibold text-slate-800 mb-1.5">
                              Modern Soft-Accent Palettes
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {MODERN_SOFT_ACCENT_THEMES.map((theme) => {
                                const isActive =
                                  draftTemplate.typography.schoolNameColor?.toLowerCase() ===
                                  theme.accentHex.toLowerCase();
                                return (
                                  <button
                                    key={theme.id}
                                    type="button"
                                    onClick={() => {
                                      onApplyModernTheme(theme.id);
                                      setShowModernThemeMenu(false);
                                    }}
                                    title={theme.tagline}
                                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                      isActive
                                        ? 'border-slate-900 bg-slate-50'
                                        : 'border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/70'
                                    }`}
                                  >
                                    <span className="inline-flex items-center shrink-0 -space-x-1">
                                      <span
                                        className="w-3.5 h-3.5 rounded-full border border-white shadow-xs"
                                        style={{ backgroundColor: theme.accentHex }}
                                      />
                                      <span
                                        className="w-3.5 h-3.5 rounded-full border border-slate-200"
                                        style={{ backgroundColor: theme.headerWashHex }}
                                      />
                                      <span
                                        className="w-3.5 h-3.5 rounded-full border border-slate-200"
                                        style={{ backgroundColor: theme.borderHex }}
                                      />
                                    </span>
                                    <span className="text-[11px] font-medium text-slate-800 truncate">
                                      {theme.name}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {onApplyEditorialFontPairing && (
                          <div className="pt-2 border-t border-slate-100">
                            <div className="text-[11px] font-semibold text-slate-800 mb-1.5">
                              Editorial Typography Pairings
                            </div>
                            <div className="space-y-1">
                              {EDITORIAL_FONT_PAIRINGS.map((fp) => {
                                const isActive =
                                  draftTemplate.typography.schoolNameFont === fp.displayFont &&
                                  draftTemplate.typography.bodyFont === fp.bodyFont;
                                return (
                                  <button
                                    key={fp.id}
                                    type="button"
                                    onClick={() => {
                                      onApplyEditorialFontPairing(fp.id);
                                      setShowModernThemeMenu(false);
                                    }}
                                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                      isActive
                                        ? 'border-slate-900 bg-slate-50'
                                        : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className="text-[11px] font-semibold text-slate-800">
                                      {fp.name}
                                    </span>
                                    <span className="text-[10px] text-slate-500 truncate ml-2">
                                      {fp.previewLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {(onApplyLetterheadPreset || onApplyPageFramePreset) && (
                          <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                            {onApplyLetterheadPreset && (
                              <div>
                                <div className="text-[10px] font-semibold text-slate-500 mb-1">
                                  Letterhead Style
                                </div>
                                <select
                                  aria-label="Letterhead Preset"
                                  value={draftTemplate.schoolHeader.letterheadPreset || ''}
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      onApplyLetterheadPreset(
                                        e.target.value as ModernLetterheadPresetId
                                      );
                                      setShowModernThemeMenu(false);
                                    }
                                  }}
                                  className="w-full h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
                                >
                                  <option value="">Choose…</option>
                                  {MODERN_LETTERHEAD_PRESETS.map((lh) => (
                                    <option key={lh.id} value={lh.id}>
                                      {lh.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            {onApplyPageFramePreset && (
                              <div>
                                <div className="text-[10px] font-semibold text-slate-500 mb-1">
                                  Page Frame
                                </div>
                                <select
                                  aria-label="Page Frame Preset"
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      onApplyPageFramePreset(
                                        e.target.value as ModernPageFramePresetId
                                      );
                                      setShowModernThemeMenu(false);
                                    }
                                  }}
                                  className="w-full h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
                                >
                                  <option value="">Choose…</option>
                                  {MODERN_PAGE_FRAME_PRESETS.map((pf) => (
                                    <option key={pf.id} value={pf.id}>
                                      {pf.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Phase 13: Quick Searchable Live Merge Field Chip Picker */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="ribbon-quick-field-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setShowQuickFieldMenu((v) => {
                        if (!v) {
                          setQuickFieldSearch('');
                          setQuickFieldGroup('All');
                        }
                        return !v;
                      });
                    }}
                    title="Insert Live Student / Exam Data Field Chip at Cursor"
                    className={`inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                      showQuickFieldMenu
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 bg-white/85 hover:bg-white hover:text-slate-900 border border-slate-200/80'
                    }`}
                  >
                    <Tags className="w-3.5 h-3.5" />
                    <span>Field</span>
                  </button>
                  {showQuickFieldMenu && (
                    <div
                      data-testid="ribbon-quick-field-popover"
                      onMouseDown={(e) => e.stopPropagation()}
                      className="absolute right-0 top-full mt-1.5 w-[270px] bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-[80] space-y-2"
                    >
                      <div className="text-[11px] font-semibold text-slate-800">
                        Insert Live Report Card Field
                      </div>
                      <div className="relative">
                        <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={quickFieldSearch}
                          onChange={(e) => setQuickFieldSearch(e.target.value)}
                          placeholder="Search student, grade, remarks…"
                          className="w-full h-7 pl-6 pr-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#185ABD] focus:bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                        {(
                          [
                            { id: 'All', label: 'All' },
                            { id: 'Student Info', label: 'Student' },
                            { id: 'Academic Result', label: 'Result' },
                            { id: 'Co-Scholastic', label: 'Co-Schol' },
                            { id: 'School & Exam', label: 'School' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setQuickFieldGroup(tab.id)}
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                              quickFieldGroup === tab.id
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div className="max-h-52 overflow-y-auto space-y-0.5">
                        {searchMergeFieldCatalog(quickFieldSearch, quickFieldGroup).map((field) => (
                          <button
                            key={field.key}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              onInsertDataChip(`{{${field.key}}}`);
                              setShowQuickFieldMenu(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-[11px] rounded-md text-left text-slate-700 hover:bg-[#EEF2FF] hover:text-[#3730A3] cursor-pointer transition-colors"
                          >
                            <span className="font-medium truncate">{field.label}</span>
                            <span className="text-[10px] font-mono text-slate-400 truncate">
                              {`{{${field.key}}}`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {onOpenQualitySuite && (
                  <button
                    type="button"
                    data-testid="ribbon-home-preprint-check"
                    onClick={() => onOpenQualitySuite('preprint')}
                    title="Pre-Print Quality Check, Class Overflow Guard & Starter Gallery"
                    className="inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs font-medium text-slate-700 bg-white/80 hover:bg-white hover:text-[#185ABD] border border-slate-200/80 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#185ABD]" />
                    <span>Check</span>
                  </button>
                )}

                {onTogglePrintPreview && (
                  <button
                    type="button"
                    data-testid="ribbon-home-print-preview"
                    onClick={onTogglePrintPreview}
                    title="Full-screen 1:1 Print Preview"
                    className={`inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors whitespace-nowrap ${
                      isPrintPreview
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'text-slate-700 bg-white/80 hover:bg-white border-slate-200/80'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="ribbon-toggle-more-home-tools"
                  onClick={() => setShowMoreHomeTools((v) => !v)}
                  title="Show or hide additional formatting tools (Case, Line Spacing, Borders, Shading, Fonts)"
                  className={`inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    showMoreHomeTools
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 bg-white/80 hover:bg-white hover:text-slate-900 border border-slate-200/80'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{showMoreHomeTools ? 'Less' : 'More'}</span>
                </button>
              </div>

              {/* Rightmost Google Docs-Style Focus Mode Toggle Chevron */}
              {onToggleFocusMode && (
                <button
                  type="button"
                  data-testid="ribbon-toggle-focus-mode-btn"
                  onClick={onToggleFocusMode}
                  title={
                    focusMode
                      ? 'Show top header & menu tabs (Alt+Shift+F)'
                      : 'Hide top header for peaceful full-page editing (Alt+Shift+F)'
                  }
                  className={`ml-auto w-[26px] h-7 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    focusMode
                      ? 'bg-[#185ABD] text-white hover:bg-[#144B9E]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/90'
                  }`}
                >
                  {focusMode ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>

            {/* Expandable Secondary Row for Advanced Typography, Paragraph & Borders (Hidden by default for a clean UI) */}
            {showMoreHomeTools && (
              <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
                <select
                  aria-label="Change Case (Aa)"
                  data-testid="ribbon-text-transform"
                  value={selectedCustomBlock?.textTransform || 'none'}
                  onChange={(e) => {
                    const nextTransform = e.target.value as WordTextTransform;
                    if (canUseActiveEditor && activeEditor && nextTransform !== 'none') {
                      const { from, to } = activeEditor.state.selection;
                      if (from !== to) {
                        const selectedText = activeEditor.state.doc.textBetween(from, to, ' ');
                        const converted =
                          nextTransform === 'uppercase'
                            ? selectedText.toUpperCase()
                            : nextTransform === 'lowercase'
                            ? selectedText.toLowerCase()
                            : selectedText.replace(/\b\w/g, (c) => c.toUpperCase());
                        activeEditor.chain().focus().insertContentAt({ from, to }, converted).run();
                      }
                    }
                    if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, textTransform: nextTransform }));
                    }
                  }}
                  className="h-7 px-2 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer"
                >
                  <option value="none">Case: Aa</option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="capitalize">Capitalize Words</option>
                  <option value="lowercase">lowercase</option>
                </select>

                <select
                  aria-label="Line Spacing"
                  data-testid="ribbon-line-height"
                  value={currentLineHeight}
                  onChange={(e) => {
                    const lh = Number(e.target.value);
                    if (canUseActiveEditor && activeEditor) {
                      activeEditor.chain().focus().setLineHeight(String(lh)).run();
                    }
                    if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, lineHeight: lh }));
                    }
                  }}
                  className="h-7 px-2 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer"
                >
                  <option value={1}>Spacing: 1.0</option>
                  <option value={1.15}>Spacing: 1.15</option>
                  <option value={1.35}>Spacing: 1.35</option>
                  <option value={1.5}>Spacing: 1.5</option>
                  <option value={1.75}>Spacing: 1.75</option>
                  <option value={2}>Spacing: 2.0</option>
                </select>

                <select
                  aria-label="List Numbering & Devanagari Library"
                  data-testid="ribbon-list-style-library"
                  disabled={!selectedCustomBlock && !canUseActiveEditor}
                  value={
                    selectedCustomBlock?.listStyle ||
                    (activeEditor?.isActive('bulletList')
                      ? 'disc'
                      : activeEditor?.isActive('orderedList')
                      ? 'decimal'
                      : 'none')
                  }
                  onChange={(e) => {
                    const nextStyle = e.target.value as WordListStyle;
                    if (canUseActiveEditor && activeEditor) {
                      if (nextStyle === 'disc') {
                        if (!activeEditor.isActive('bulletList')) {
                          activeEditor.chain().focus().toggleBulletList().run();
                        }
                      } else if (nextStyle === 'none') {
                        if (activeEditor.isActive('bulletList')) {
                          activeEditor.chain().focus().toggleBulletList().run();
                        } else if (activeEditor.isActive('orderedList')) {
                          activeEditor.chain().focus().toggleOrderedList().run();
                        }
                      } else {
                        if (!activeEditor.isActive('orderedList')) {
                          activeEditor.chain().focus().toggleOrderedList().run();
                        }
                      }
                    }
                    if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        listStyle: nextStyle,
                      }));
                    }
                  }}
                  className="h-7 px-2 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer disabled:opacity-40"
                >
                  <option value="none">List: None</option>
                  <option value="disc">• Bullets</option>
                  <option value="decimal">1. 2. 3.</option>
                  <option value="roman">i. ii. iii.</option>
                  <option value="alpha">a) b) c)</option>
                  <option value="devanagari-num">१. २. ३. (मराठी/हिंदी)</option>
                  <option value="devanagari-alpha">अ. ब. क. (देवनागरी)</option>
                </select>

                <label
                  className="inline-flex items-center gap-1 px-2 h-7 bg-slate-50 border border-slate-200/80 rounded-md hover:bg-slate-100 cursor-pointer"
                  title="Shading / Fill Color"
                >
                  <PaintBucket className="w-3.5 h-3.5 text-slate-600" />
                  <input
                    type="color"
                    aria-label="Shading Color"
                    data-testid="ribbon-fill-color"
                    value={
                      selectedCustomBlock?.backgroundColor &&
                      selectedCustomBlock.backgroundColor !== 'transparent'
                        ? selectedCustomBlock.backgroundColor
                        : '#FFFFFF'
                    }
                    onChange={(e) => {
                      const hex = e.target.value;
                      if (canUseActiveEditor && activeEditor) {
                        if (activeEditor.isActive('table')) {
                          activeEditor.chain().focus().setCellAttribute('backgroundColor', hex).run();
                        } else {
                          activeEditor.chain().focus().setHighlight({ color: hex }).run();
                        }
                      } else if (selectedCustomBlock) {
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          backgroundColor: hex,
                          backgroundGradient: undefined,
                        }));
                      } else if (selectedSection === 'studentTable') {
                        onUpdateDraft((prev) => ({
                          ...prev,
                          studentTable: { ...prev.studentTable, headerShading: hex },
                        }));
                      } else if (selectedSection === 'subjectsTable') {
                        onUpdateDraft((prev) => ({
                          ...prev,
                          subjectsTable: { ...prev.subjectsTable, headerShading: hex },
                        }));
                      }
                    }}
                    className="w-3.5 h-3.5 p-0 border-0 bg-transparent cursor-pointer"
                  />
                </label>

                <select
                  aria-label="Border Style"
                  data-testid="ribbon-border-style"
                  value={selectedCustomBlock?.borderStyle || draftTemplate.subjectsTable.borderStyle}
                  onChange={(e) => {
                    const nextBorder = e.target.value as WordBorderStyle;
                    if (canUseActiveEditor && activeEditor && activeEditor.isActive('table')) {
                      const borderMap: Record<WordBorderStyle, string> = {
                        single: 'single',
                        double: 'double',
                        thick: 'single',
                        dashed: 'dashed',
                        none: 'none',
                      };
                      activeEditor
                        .chain()
                        .focus()
                        .updateAttributes('table', {
                          borderStyle: borderMap[nextBorder] || 'single',
                        })
                        .run();
                    } else if (selectedCustomBlock) {
                      onUpdateSelectedBlock((b) => ({ ...b, borderStyle: nextBorder }));
                    } else {
                      onUpdateDraft((prev) => ({
                        ...prev,
                        subjectsTable: { ...prev.subjectsTable, borderStyle: nextBorder },
                      }));
                    }
                  }}
                  className="h-7 px-2 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer"
                >
                  <option value="double">Double Border</option>
                  <option value="single">Single Border</option>
                  <option value="thick">Thick Border</option>
                  <option value="dashed">Dashed Border</option>
                  <option value="none">No Border</option>
                </select>

                {onOpenFontParagraphDialog && (
                  <button
                    type="button"
                    data-testid="ribbon-open-font-dialog"
                    onClick={() => onOpenFontParagraphDialog('fonts')}
                    className="h-7 px-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    All Fonts
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: INSERT ==================== */}
        {activeTab === 'insert' && (
          <div className="w-full flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
            <RibbonGroup label="Pages">
              <button
                type="button"
                data-testid="ribbon-insert-page-break"
                onClick={onAddNewPage}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Add Page</span>
              </button>
            </RibbonGroup>

            <RibbonGroup label="Tables">
              <div className="relative">
                <button
                  type="button"
                  data-testid="ribbon-insert-table-grid-toggle"
                  onClick={() => setShowTableGridPicker((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer ${
                    showTableGridPicker
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Table ▾</span>
                </button>
                {showTableGridPicker && (
                  <div
                    data-testid="ribbon-table-grid-popover"
                    className="absolute left-0 top-8 z-50 w-52 p-2.5 bg-white border border-slate-200/90 rounded-md shadow-lg"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {hoveredGridCell.r} × {hoveredGridCell.c} Table
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowTableGridPicker(false)}
                        className="text-[10px] text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {Array.from({ length: 7 }).map((_, rIdx) =>
                        Array.from({ length: 6 }).map((__, cIdx) => {
                          const r = rIdx + 1;
                          const c = cIdx + 1;
                          const active = r <= hoveredGridCell.r && c <= hoveredGridCell.c;
                          return (
                            <button
                              key={`g-${r}-${c}`}
                              type="button"
                              onMouseEnter={() => setHoveredGridCell({ r, c })}
                              onClick={() => {
                                onAddGridTable(r, c);
                                setShowTableGridPicker(false);
                              }}
                              title={`Insert ${r}×${c} Table`}
                              className={`h-5 border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-slate-900/20 border-slate-900'
                                  : 'bg-white border-slate-200/90 hover:border-slate-900'
                              }`}
                            />
                          );
                        })
                      )}
                    </div>
                    {onOpenInsertTableModal && (
                      <div className="mt-2 pt-1.5 border-t border-slate-200/80">
                        <button
                          type="button"
                          data-testid="ribbon-insert-table-dialog-btn"
                          onClick={() => {
                            setShowTableGridPicker(false);
                            onOpenInsertTableModal();
                          }}
                          className="w-full h-6 px-2 text-left text-[11px] font-medium text-slate-700 hover:bg-slate-100/90 rounded-md cursor-pointer"
                        >
                          Custom Rows &amp; Columns…
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <select
                aria-label="Insert Pre-Built Report Card Table"
                value=""
                onChange={(e) => {
                  if (e.target.value) onAddSmartTable(e.target.value as SmartTablePresetId);
                }}
                className="h-7 px-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer max-w-[135px]"
              >
                <option value="">Quick Tables ▾</option>
                {SMART_TABLE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </RibbonGroup>

            {onInsertAcademicBlock && (
              <RibbonGroup label="Report Card Blocks">
                <button
                  type="button"
                  data-testid="ribbon-insert-coscholastic"
                  onClick={() => onInsertAcademicBlock('co-scholastic')}
                  title="Insert Co-Scholastic & Discipline rating table wired to live student grades"
                  className="h-7 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Co-Scholastic
                </button>
                <button
                  type="button"
                  data-testid="ribbon-insert-signature-strip"
                  onClick={() => onInsertAcademicBlock('signature-strip')}
                  title="Insert aligned 3-column Class Teacher / Parent / Principal signature strip"
                  className="h-7 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Signature Strip
                </button>
                <button
                  type="button"
                  data-testid="ribbon-insert-grading-legend"
                  onClick={() => onInsertAcademicBlock('grading-legend')}
                  title="Insert compact CBSE 8-Point Grading Scale Legend"
                  className="h-7 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Grading Scale
                </button>
                <button
                  type="button"
                  data-testid="ribbon-insert-hairline-divider"
                  onClick={() => onInsertAcademicBlock('hairline-divider')}
                  title="Insert refined section divider rule"
                  className="h-7 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Divider
                </button>
                <button
                  type="button"
                  data-testid="ribbon-insert-perf-bars-toggle"
                  onClick={() =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      subjectsTable: {
                        ...prev.subjectsTable,
                        showPerformanceBars: !prev.subjectsTable.showPerformanceBars,
                      },
                    }))
                  }
                  title="Toggle print-safe visual performance bars beside subject marks"
                  className={`h-7 px-2 text-xs font-medium border rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    draftTemplate.subjectsTable.showPerformanceBars
                      ? 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]'
                      : 'text-slate-700 hover:bg-slate-100 border-slate-200/80'
                  }`}
                >
                  Perf Bars
                </button>
                <button
                  type="button"
                  data-testid="ribbon-insert-verify-qr-toggle"
                  onClick={() =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        verificationQr: {
                          placement:
                            prev.pageSetup.verificationQr?.placement || 'page1BottomRight',
                          sizePx: prev.pageSetup.verificationQr?.sizePx || 58,
                          caption:
                            prev.pageSetup.verificationQr?.caption ||
                            'Scan to Verify · {{Verification_Code}}',
                          enabled: !prev.pageSetup.verificationQr?.enabled,
                        },
                      },
                    }))
                  }
                  title="Toggle verification QR badge on the report card footer"
                  className={`inline-flex items-center gap-1 h-7 px-2 text-xs font-medium border rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    draftTemplate.pageSetup.verificationQr?.enabled
                      ? 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]'
                      : 'text-slate-700 hover:bg-slate-100 border-slate-200/80'
                  }`}
                >
                  <QrCode className="w-3 h-3" />
                  <span>Verify QR</span>
                </button>
              </RibbonGroup>
            )}

            <RibbonGroup label="Elements">
              <button
                type="button"
                onClick={() => onAddWordBlock('image')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>Image</span>
              </button>
              <button
                type="button"
                onClick={() => onAddWordBlock('photo')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-slate-500" />
                <span>Photo</span>
              </button>
              <button
                type="button"
                onClick={() => onAddWordBlock('qr')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <QrCode className="w-3.5 h-3.5 text-slate-500" />
                <span>QR</span>
              </button>
              <button
                type="button"
                onClick={() => onAddWordBlock('shape')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Shapes className="w-3.5 h-3.5 text-slate-500" />
                <span>Badge / Box</span>
              </button>
              <button
                type="button"
                onClick={() => onAddWordBlock('divider')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Minus className="w-3.5 h-3.5 text-slate-500" />
                <span>Line</span>
              </button>
            </RibbonGroup>

            <RibbonGroup label="Text & Fields">
              <button
                type="button"
                onClick={() => onAddWordBlock('text')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Type className="w-3.5 h-3.5 text-slate-500" />
                <span>Text Box</span>
              </button>
              <button
                type="button"
                onClick={() => onAddWordBlock('banner')}
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-slate-500" />
                <span>Banner</span>
              </button>
              <select
                aria-label="Insert Quick Merge Field"
                data-testid="ribbon-insert-chip"
                value=""
                onChange={(e) => {
                  if (e.target.value) onInsertDataChip(e.target.value);
                }}
                className="h-7 px-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer max-w-[125px]"
              >
                <option value="">Merge Fields ▾</option>
                {MERGE_FIELDS.map((c) => (
                  <option key={c.token} value={c.token}>
                    {c.label} ({c.token})
                  </option>
                ))}
              </select>
            </RibbonGroup>

            <RibbonGroup label="Header & Footer">
              <button
                type="button"
                data-testid="ribbon-insert-header-footer"
                onClick={() =>
                  onUpdateDraft((prev) => {
                    const hasHeaderFooter =
                      Boolean(prev.pageSetup.headerText.trim()) ||
                      Boolean(prev.pageSetup.footerText.trim());
                    return {
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        headerText: hasHeaderFooter
                          ? ''
                          : '{{School_Name}} · {{Exam_Heading}}',
                        headerRichHtml: hasHeaderFooter
                          ? undefined
                          : '<p><strong>{{School_Name}}</strong> · {{Exam_Heading}}</p>',
                        footerText: hasHeaderFooter
                          ? ''
                          : 'Academic Session {{Session}} · {{Student_Name}} ({{Class_Section}})',
                        footerRichHtml: hasHeaderFooter
                          ? undefined
                          : '<p>Academic Session {{Session}} · {{Student_Name}} ({{Class_Section}})</p>',
                      },
                    };
                  })
                }
                className={`h-7 px-2.5 text-[11px] font-medium border rounded-md cursor-pointer ${
                  draftTemplate.pageSetup.headerText.trim() || draftTemplate.pageSetup.footerText.trim()
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90'
                }`}
              >
                Header &amp; Footer
              </button>
              <button
                type="button"
                data-testid="ribbon-toggle-page-numbers"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      showPageNumbers: !prev.pageSetup.showPageNumbers,
                    },
                  }))
                }
                className={`h-7 px-2.5 text-xs font-medium border rounded-md cursor-pointer ${
                  draftTemplate.pageSetup.showPageNumbers
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/90'
                }`}
              >
                Page #
              </button>
            </RibbonGroup>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: DESIGN ==================== */}
        {activeTab === 'design' && (
          <>
            {onApplyModernTheme && (
              <RibbonGroup label="Soft-Accent Themes">
                <div className="inline-flex items-center gap-1">
                  {MODERN_SOFT_ACCENT_THEMES.map((theme) => {
                    const isActive =
                      draftTemplate.typography.schoolNameColor?.toLowerCase() ===
                      theme.accentHex.toLowerCase();
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        data-testid={`design-modern-theme-${theme.id}`}
                        onClick={() => onApplyModernTheme(theme.id)}
                        title={`${theme.name} — ${theme.tagline}`}
                        className={`inline-flex items-center gap-1.5 h-7 px-2 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
                          style={{ backgroundColor: theme.accentHex }}
                        />
                        <span>{theme.name}</span>
                      </button>
                    );
                  })}
                </div>
              </RibbonGroup>
            )}

            <RibbonGroup label="Editorial Typography">
              {onApplyEditorialFontPairing && (
                <select
                  aria-label="Editorial Typography Pairing"
                  data-testid="design-editorial-font-pairing"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onApplyEditorialFontPairing(e.target.value as EditorialFontPairingId);
                    }
                  }}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                >
                  <option value="">Editorial Pairings ▾</option>
                  {EDITORIAL_FONT_PAIRINGS.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.name} ({fp.previewLabel})
                    </option>
                  ))}
                </select>
              )}
              {onApplyLetterheadPreset && (
                <select
                  aria-label="Modern School Letterhead Preset"
                  data-testid="design-letterhead-preset"
                  value={draftTemplate.schoolHeader.letterheadPreset || ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      onApplyLetterheadPreset(e.target.value as ModernLetterheadPresetId);
                    }
                  }}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                >
                  <option value="">Letterhead ▾</option>
                  {MODERN_LETTERHEAD_PRESETS.map((lh) => (
                    <option key={lh.id} value={lh.id}>
                      {lh.name}
                    </option>
                  ))}
                </select>
              )}
              {onApplyPageFramePreset && (
                <select
                  aria-label="Modern Page Frame Preset"
                  data-testid="design-page-frame-preset"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onApplyPageFramePreset(e.target.value as ModernPageFramePresetId);
                    }
                  }}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                >
                  <option value="">Page Frame ▾</option>
                  {MODERN_PAGE_FRAME_PRESETS.map((pf) => (
                    <option key={pf.id} value={pf.id}>
                      {pf.name}
                    </option>
                  ))}
                </select>
              )}
              {onApplyGradingLegendPreset && (
                <select
                  aria-label="Grading Scale Legend Preset"
                  data-testid="design-grading-scale-preset"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onApplyGradingLegendPreset(e.target.value as GradingLegendPresetId);
                    }
                  }}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                >
                  <option value="">Grading Scale ▾</option>
                  {GRADING_LEGEND_PRESETS.map((gl) => (
                    <option key={gl.id} value={gl.id}>
                      {gl.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Document Color Theme"
                value=""
                onChange={(e) => {
                  if (e.target.value) onApplyThemePalette(e.target.value as CanvaThemePaletteId);
                }}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
              >
                <option value="">Classic Palettes ▾</option>
                {CANVA_THEME_PALETTES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Document Font Set"
                value=""
                onChange={(e) => {
                  if (e.target.value) onApplyFontPairing(e.target.value as CanvaFontPairingId);
                }}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
              >
                <option value="">Classic Fonts ▾</option>
                {CANVA_FONT_PAIRINGS.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.name} ({fp.previewLabel})
                  </option>
                ))}
              </select>
            </RibbonGroup>

            <RibbonGroup label="Page Background">
              {/* Watermark */}
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  data-testid="ribbon-watermark-toggle"
                  onClick={() =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        watermark: {
                          enabled: !prev.pageSetup.watermark?.enabled,
                          mode: prev.pageSetup.watermark?.mode || 'crest',
                          text: prev.pageSetup.watermark?.text || '{{School_Name}}',
                          opacity: prev.pageSetup.watermark?.opacity ?? 0.08,
                          sizePx: prev.pageSetup.watermark?.sizePx ?? 240,
                          rotationDeg: prev.pageSetup.watermark?.rotationDeg ?? -24,
                        },
                      },
                    }))
                  }
                  className={`h-7 px-2.5 text-[11px] font-medium border rounded-md cursor-pointer ${
                    draftTemplate.pageSetup.watermark?.enabled
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90'
                  }`}
                >
                  Watermark: {draftTemplate.pageSetup.watermark?.enabled ? 'On' : 'Off'}
                </button>
                {draftTemplate.pageSetup.watermark?.enabled && (
                  <>
                    <select
                      aria-label="Watermark Mode"
                      value={draftTemplate.pageSetup.watermark.mode || 'crest'}
                      onChange={(e) =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            watermark: {
                              enabled: true,
                              mode: e.target.value === 'text' ? 'text' : 'crest',
                              text: prev.pageSetup.watermark?.text || '{{School_Name}}',
                              opacity: prev.pageSetup.watermark?.opacity ?? 0.08,
                              sizePx: prev.pageSetup.watermark?.sizePx ?? 240,
                              rotationDeg: prev.pageSetup.watermark?.rotationDeg ?? -24,
                            },
                          },
                        }))
                      }
                      className="h-7 text-[11px] bg-white border border-slate-200/90 rounded-md px-1.5 cursor-pointer"
                    >
                      <option value="crest">School Crest</option>
                      <option value="text">Diagonal Text</option>
                    </select>
                    {draftTemplate.pageSetup.watermark.mode === 'text' && (
                      <input
                        type="text"
                        aria-label="Watermark Text"
                        value={draftTemplate.pageSetup.watermark.text || ''}
                        onChange={(e) =>
                          onUpdateDraft((prev) => ({
                            ...prev,
                            pageSetup: {
                              ...prev.pageSetup,
                              watermark: {
                                ...(prev.pageSetup.watermark || {
                                  enabled: true,
                                  mode: 'text',
                                  opacity: 0.08,
                                  sizePx: 240,
                                  rotationDeg: -24,
                                }),
                                text: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="CONFIDENTIAL"
                        className="h-7 w-28 px-1.5 text-[11px] bg-white border border-slate-200/90 rounded-md"
                      />
                    )}
                    <input
                      type="range"
                      aria-label="Watermark Opacity"
                      title="Watermark Washout Opacity"
                      min={3}
                      max={25}
                      value={Math.round((draftTemplate.pageSetup.watermark.opacity ?? 0.08) * 100)}
                      onChange={(e) =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            watermark: {
                              ...(prev.pageSetup.watermark || {
                                enabled: true,
                                mode: 'crest',
                                text: '{{School_Name}}',
                                sizePx: 240,
                                rotationDeg: -24,
                              }),
                              opacity: Number(e.target.value) / 100,
                            },
                          },
                        }))
                      }
                      className="w-14 accent-[#185ABD] cursor-pointer"
                    />
                  </>
                )}
              </div>

              <div className="h-5 w-px bg-[#E1DFDD] mx-1" />

              {/* Page Color (Solid Paper Tints only — authentic Word) */}
              <div className="inline-flex items-center gap-1">
                <span className="text-[11px] text-slate-500">Page Color:</span>
                {WORD_PAPER_COLORS.map((pc) => (
                  <button
                    key={pc.hex}
                    type="button"
                    title={pc.label}
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          pageBackgroundTint: pc.hex,
                          pageBackgroundGradient: undefined,
                        },
                      }))
                    }
                    className={`w-5 h-5 rounded-md border cursor-pointer ${
                      (draftTemplate.pageSetup.pageBackgroundTint || '#FFFFFF').toUpperCase() === pc.hex
                        ? 'border-slate-900 ring-1 ring-[#185ABD]'
                        : 'border-slate-200/90'
                    }`}
                    style={{ backgroundColor: pc.hex }}
                  />
                ))}
              </div>

              <div className="h-5 w-px bg-[#E1DFDD] mx-1" />

              {/* Page Borders */}
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Page Border Frame"
                  data-testid="ribbon-page-border-preset"
                  value={draftTemplate.pageSetup.pageBorderPreset || 'none'}
                  onChange={(e) => {
                    const preset = e.target.value as NonNullable<
                      ReportCardTemplateConfig['pageSetup']['pageBorderPreset']
                    >;
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: { ...prev.pageSetup, pageBorderPreset: preset },
                    }));
                  }}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                >
                  <option value="none">Page Borders: None</option>
                  <option value="classic-double">Classic Double Frame</option>
                  <option value="certificate-gold">Formal Gold Border</option>
                  <option value="royal-corner">Corner Accents Frame</option>
                  <option value="modern-minimal">Single Hairline Frame</option>
                </select>
                <input
                  type="color"
                  aria-label="Page Border Color"
                  data-testid="ribbon-border-color"
                  title="Page Border Color"
                  value={draftTemplate.pageSetup.pageBorderColor || '#1E3A8A'}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: { ...prev.pageSetup, pageBorderColor: e.target.value },
                    }))
                  }
                  className="w-6 h-6 p-0 border border-slate-200/90 rounded-md cursor-pointer"
                />
                {onOpenBordersShadingModal && (
                  <button
                    type="button"
                    data-testid="ribbon-design-borders-shading"
                    onClick={onOpenBordersShadingModal}
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-100/90 hover:bg-slate-200/70 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Borders &amp; Shading...
                  </button>
                )}
              </div>
            </RibbonGroup>
          </>
        )}

        {/* ==================== TAB 4: LAYOUT ==================== */}
        {activeTab === 'layout' && (
          <>
            <RibbonGroup label="Page Setup">
              <select
                aria-label="Page Margins"
                data-testid="ribbon-layout-margins-select"
                value=""
                onChange={(e) => {
                  const v = e.target.value as PageMarginPresetId | '';
                  if (!v) return;
                  onUpdateDraft((prev) => applyPageMarginPreset(prev, v));
                }}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
              >
                <option value="">
                  Margins ({draftTemplate.pageSetup.margins.leftMm}mm) ▾
                </option>
                {PAGE_MARGIN_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="ribbon-layout-page-numbers-toggle"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      showPageNumbers: !prev.pageSetup.showPageNumbers,
                    },
                  }))
                }
                title="Toggle Page X of Y numbering across multi-page report cards"
                className={`h-7 px-2 text-[11px] font-medium border rounded-md cursor-pointer whitespace-nowrap ${
                  draftTemplate.pageSetup.showPageNumbers
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                }`}
              >
                Page #
              </button>

              <button
                type="button"
                data-testid="ribbon-layout-diff-first-page-toggle"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      differentFirstPageHeaderFooter:
                        !prev.pageSetup.differentFirstPageHeaderFooter,
                    },
                  }))
                }
                title="Use a clean distinct letterhead on Page 1 and running header on Page 2+"
                className={`h-7 px-2 text-[11px] font-medium border rounded-md cursor-pointer whitespace-nowrap ${
                  draftTemplate.pageSetup.differentFirstPageHeaderFooter
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                }`}
              >
                Diff. 1st Page
              </button>

              <div className="inline-flex items-center border border-slate-200/90 rounded-md overflow-hidden h-7">
                {(['portrait', 'landscape'] as const).map((ori) => (
                  <button
                    key={ori}
                    type="button"
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: { ...prev.pageSetup, orientation: ori },
                      }))
                    }
                    className={`px-2.5 h-full text-[11px] font-medium capitalize cursor-pointer ${
                      draftTemplate.pageSetup.orientation === ori
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {ori}
                  </button>
                ))}
              </div>

              <select
                aria-label="Paper Size"
                value={draftTemplate.pageSetup.paperSize || 'A4'}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: { ...prev.pageSetup, paperSize: e.target.value as WordPaperSize },
                  }))
                }
                className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200/90 rounded-md cursor-pointer"
              >
                {(Object.keys(PAPER_SIZE_SPECS) as WordPaperSize[]).map((sz) => (
                  <option key={sz} value={sz}>
                    {PAPER_SIZE_SPECS[sz].shortLabel} ({PAPER_SIZE_SPECS[sz].widthMm}×{PAPER_SIZE_SPECS[sz].heightMm}mm)
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onAutoFitToOnePage}
                title="Adjust padding and typography to fit cleanly on 1 page"
                className="h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer whitespace-nowrap"
              >
                Shrink to 1 Page ({printReadiness.fillPercent}%)
              </button>

              {onOpenPageSetupModal && (
                <button
                  type="button"
                  data-testid="ribbon-layout-page-setup-dialog"
                  onClick={onOpenPageSetupModal}
                  title="Page Setup Dialog (Margins, Paper Size, Orientation)"
                  className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-slate-700 bg-slate-100/90 hover:bg-slate-200/70 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Page Setup</span>
                </button>
              )}
            </RibbonGroup>

            <RibbonGroup label="Arrange">
              {selectedCustomBlock && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        layoutMode: b.layoutMode === 'free' ? 'flow' : 'free',
                        xMm: b.xMm ?? 16,
                        yMm: b.yMm ?? 48,
                      }))
                    }
                    title="Switch between In Line with Text (Flow) and Floating Position"
                    className={`h-7 px-2 text-[11px] font-medium border rounded-md cursor-pointer ${
                      selectedCustomBlock.layoutMode === 'free'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    Wrap: {selectedCustomBlock.layoutMode === 'free' ? 'Floating' : 'In Line'}
                  </button>
                  <button
                    type="button"
                    title="Bring Forward"
                    onClick={onBringForward}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-50 border border-slate-200/90 cursor-pointer"
                  >
                    <BringToFront className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Send Backward"
                    onClick={onSendBackward}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-50 border border-slate-200/90 cursor-pointer"
                  >
                    <SendToBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={selectedCustomBlock.locked ? 'Unlock Element' : 'Lock Element Position'}
                    onClick={() => onUpdateSelectedBlock((b) => ({ ...b, locked: !b.locked }))}
                    className={`w-7 h-7 inline-flex items-center justify-center rounded-md border cursor-pointer ${
                      selectedCustomBlock.locked
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    {selectedCustomBlock.locked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Duplicate Element (Ctrl+D)"
                    onClick={() => onDuplicateBlock(selectedCustomBlock.id)}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-50 border border-slate-200/90 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete Element"
                    disabled={Boolean(selectedCustomBlock.locked)}
                    onClick={() => onDeleteBlock(selectedCustomBlock.id)}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-red-700 hover:bg-red-50 border border-slate-200/90 cursor-pointer disabled:opacity-35"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {onApplyWrapMode && (selectedCustomBlock || selectedSection === 'logo' || isPictureSelected) && (
                <select
                  aria-label="Wrap Text"
                  data-testid="ribbon-wrap-text-select"
                  value={activeWrapMode}
                  onChange={(e) => onApplyWrapMode(e.target.value as WordTextWrapMode)}
                  className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-100/90 border border-slate-300 rounded-md cursor-pointer"
                >
                  <option value="inline">Wrap: In Line with Text</option>
                  <option value="square-left">Wrap: Square (Float Left)</option>
                  <option value="square-right">Wrap: Square (Float Right)</option>
                  <option value="top-bottom">Wrap: Top and Bottom</option>
                  <option value="behind-text">Wrap: Behind Text</option>
                  <option value="in-front-of-text">Wrap: In Front of Text</option>
                </select>
              )}

              <button
                type="button"
                data-testid="ribbon-group-blocks"
                disabled={selectedBlockIds.length < 2}
                onClick={onGroupSelected}
                title="Group Selected Elements (Ctrl+G)"
                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
              >
                <Group className="w-3.5 h-3.5" />
                <span>Group</span>
              </button>
              <button
                type="button"
                data-testid="ribbon-ungroup-blocks"
                disabled={!selectedCustomBlock?.groupId && selectedBlockIds.length === 0}
                onClick={onUngroupSelected}
                title="Ungroup Elements (Ctrl+Shift+G)"
                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
              >
                <Ungroup className="w-3.5 h-3.5" />
                <span>Ungroup</span>
              </button>

              {selectedBlockIds.length >= 2 && (
                <div className="inline-flex items-center gap-0.5 border border-slate-300 bg-[#F0F7FF] rounded-md p-0.5 h-7">
                  {(
                    [
                      { act: 'left', lbl: 'L' },
                      { act: 'center-x', lbl: 'CX' },
                      { act: 'right', lbl: 'R' },
                      { act: 'top', lbl: 'T' },
                      { act: 'center-y', lbl: 'CY' },
                      { act: 'bottom', lbl: 'B' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.act}
                      type="button"
                      title={`Align ${item.act}`}
                      onClick={() => onAlignDistributeSelected(item.act)}
                      className="px-1.5 h-6 text-[10px] font-semibold text-slate-700 hover:bg-white rounded-md cursor-pointer"
                    >
                      {item.lbl}
                    </button>
                  ))}
                  {selectedBlockIds.length >= 3 && (
                    <>
                      <button
                        type="button"
                        title="Distribute Horizontally"
                        onClick={() => onAlignDistributeSelected('distribute-h')}
                        className="p-1 text-slate-700 hover:bg-white rounded-md cursor-pointer"
                      >
                        <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Distribute Vertically"
                        onClick={() => onAlignDistributeSelected('distribute-v')}
                        className="p-1 text-slate-700 hover:bg-white rounded-md cursor-pointer"
                      >
                        <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Built-in Section Reorder when built-in Page 1 section selected */}
              {!selectedCustomBlock &&
                (selectedSection === 'studentTable' ||
                  selectedSection === 'subjectsTable' ||
                  selectedSection === 'summary' ||
                  selectedSection === 'remarks') && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onMovePage1Section(selectedSection as WordPage1SectionId, 'up')}
                      className="inline-flex items-center gap-0.5 h-7 px-2 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                      <span>Move Section Up</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onMovePage1Section(selectedSection as WordPage1SectionId, 'down')}
                      className="inline-flex items-center gap-0.5 h-7 px-2 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                      <span>Move Section Down</span>
                    </button>
                  </div>
                )}
            </RibbonGroup>
          </>
        )}

        {/* ==================== TAB 16: TABLE DESIGN (Contextual) ==================== */}
        {activeTab === 'table-design' && (
          <>
            {!isTableSelected ? (
              <div className="flex items-center gap-2.5 text-xs text-slate-500 py-2">
                <Table2 className="w-4 h-4 text-slate-700" />
                <span>
                  Click inside any table on the document to apply MS Word Table Styles, Banded Rows, and Borders.
                </span>
                <button
                  type="button"
                  onClick={() => onAddGridTable(4, 4)}
                  className="h-7 px-2.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                >
                  Insert 4×4 Table
                </button>
              </div>
            ) : (
              <>
                <RibbonGroup label="Table Style Options">
                  <div className="flex items-center gap-2 text-[11px] text-slate-700">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          isContinuousWordMode && activeEditor
                            ? activeEditor.isActive('tableHeader')
                            : selectedCustomBlock
                            ? Boolean(selectedCustomBlock.firstRowMergedBanner)
                            : true
                        }
                        onChange={(e) => {
                          if (isContinuousWordMode && activeEditor && !activeEditor.isDestroyed) {
                            activeEditor.chain().focus().toggleHeaderRow().run();
                            return;
                          }
                          onUpdateSelectedBlock((b) => ({
                            ...b,
                            firstRowMergedBanner: e.target.checked,
                          }));
                        }}
                        className="accent-[#185ABD]"
                      />
                      <span>Header Row</span>
                    </label>
                    {selectedCustomBlock && (
                      <>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedCustomBlock.highlightLastRow)}
                            onChange={(e) =>
                              onUpdateSelectedBlock((b) => ({
                                ...b,
                                highlightLastRow: e.target.checked,
                              }))
                            }
                            className="accent-[#185ABD]"
                          />
                          <span>Total Row</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={
                              Boolean(selectedCustomBlock.tableZebraColor) &&
                              selectedCustomBlock.tableZebraColor !== '#FFFFFF'
                            }
                            onChange={(e) =>
                              onUpdateSelectedBlock((b) => ({
                                ...b,
                                tableZebraColor: e.target.checked ? '#F8FAFC' : '#FFFFFF',
                              }))
                            }
                            className="accent-[#185ABD]"
                          />
                          <span>Banded Rows</span>
                        </label>
                      </>
                    )}
                  </div>
                </RibbonGroup>

                <RibbonGroup label="Table Styles">
                  <div className="flex items-center gap-1 flex-wrap">
                    {WORD_TABLE_DESIGN_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        data-testid={`ribbon-table-style-${st.id}`}
                        onClick={() => {
                          if (isContinuousWordMode && activeEditor && !activeEditor.isDestroyed) {
                            activeEditor
                              .chain()
                              .focus()
                              .updateAttributes('table', {
                                borderStyle:
                                  st.borderStyle === 'double'
                                    ? 'double'
                                    : st.borderStyle === 'dashed'
                                    ? 'dashed'
                                    : st.borderStyle === 'none'
                                    ? 'none'
                                    : 'single',
                              })
                              .setCellAttribute('backgroundColor', st.headerShading)
                              .run();
                            return;
                          }
                          onUpdateSelectedBlock((b) => ({
                            ...b,
                            tableHeaderShading: st.headerShading,
                            tableHeaderTextColor: st.headerTextColor,
                            tableZebraColor: st.zebraColor,
                            borderColor: st.borderColor,
                            borderStyle: st.borderStyle,
                          }));
                        }}
                        className="inline-flex items-center gap-1.5 h-7 px-2 text-[10.5px] font-medium bg-white hover:bg-slate-100/90 border border-slate-200/90 hover:border-slate-900 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <span
                          className="w-3 h-3 rounded-md border border-black/15 shrink-0"
                          style={{ backgroundColor: st.headerShading }}
                        />
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </RibbonGroup>

                <RibbonGroup label="Borders & Shading">
                  <label className="inline-flex items-center gap-1 h-7 px-2 bg-white border border-slate-200/90 rounded-md cursor-pointer text-[10.5px]">
                    <span>Shading</span>
                    <input
                      type="color"
                      value={selectedCustomBlock?.tableHeaderShading || '#EFF6FC'}
                      onChange={(e) => {
                        if (isContinuousWordMode && activeEditor && !activeEditor.isDestroyed) {
                          activeEditor
                            .chain()
                            .focus()
                            .setCellAttribute('backgroundColor', e.target.value)
                            .run();
                          return;
                        }
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          tableHeaderShading: e.target.value,
                        }));
                      }}
                      className="w-4 h-4 p-0 border-0 cursor-pointer"
                    />
                  </label>
                  {isContinuousWordMode && activeEditor ? (
                    <select
                      aria-label="Table Border Style"
                      value={(activeEditor.getAttributes('table').borderStyle as string) || 'single'}
                      onChange={(e) =>
                        activeEditor
                          .chain()
                          .focus()
                          .updateAttributes('table', { borderStyle: e.target.value })
                          .run()
                      }
                      className="h-7 px-2 text-[10.5px] bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <option value="single">Borders: Single Grid</option>
                      <option value="double">Borders: Double Line</option>
                      <option value="dashed">Borders: Dashed Grid</option>
                      <option value="none">Borders: No Border</option>
                    </select>
                  ) : (
                    selectedCustomBlock && (
                      <label className="inline-flex items-center gap-1 h-7 px-2 bg-white border border-slate-200/90 rounded-md cursor-pointer text-[10.5px]">
                        <span>Border</span>
                        <input
                          type="color"
                          value={selectedCustomBlock.borderColor || '#334155'}
                          onChange={(e) =>
                            onUpdateSelectedBlock((b) => ({
                              ...b,
                              borderColor: e.target.value,
                            }))
                          }
                          className="w-4 h-4 p-0 border-0 cursor-pointer"
                        />
                      </label>
                    )
                  )}
                </RibbonGroup>
              </>
            )}
          </>
        )}

        {/* ==================== TAB 7: TABLE LAYOUT (Contextual) ==================== */}
        {activeTab === 'table' && (
          <>
            {!isTableSelected ? (
              <div className="flex items-center gap-2.5 text-xs text-slate-500 py-2">
                <Grid className="w-4 h-4 text-slate-700" />
                <span>Select any table on the page to edit rows, columns, cell merging, alignment, and borders.</span>
                <button
                  type="button"
                  onClick={() => onAddGridTable(4, 4)}
                  className="h-7 px-2.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                >
                  Insert 4×4 Table
                </button>
              </div>
            ) : (
              <>
                <RibbonGroup label="Rows & Columns">
                  <button
                    type="button"
                    onClick={onTableAddRow}
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                  >
                    + Insert Row
                  </button>
                  <button
                    type="button"
                    onClick={onTableAddCol}
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                  >
                    + Insert Col
                  </button>
                  {onTableDeleteRow && (
                    <button
                      type="button"
                      data-testid="ribbon-table-delete-row"
                      onClick={onTableDeleteRow}
                      className="h-7 px-2 text-[11px] font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      Delete Row
                    </button>
                  )}
                  {onTableDeleteCol && (
                    <button
                      type="button"
                      data-testid="ribbon-table-delete-col"
                      onClick={onTableDeleteCol}
                      className="h-7 px-2 text-[11px] font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      Delete Col
                    </button>
                  )}
                  {onTableAutoFitCols && (
                    <button
                      type="button"
                      data-testid="ribbon-table-autofit-cols"
                      onClick={onTableAutoFitCols}
                      className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      AutoFit Columns
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="ribbon-table-repeat-header-rows"
                    onClick={() =>
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        repeatHeaderRows: !b.repeatHeaderRows,
                      }))
                    }
                    title="Repeat Top Header Row Across Multi-Page Printouts"
                    className={`h-7 px-2 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                      selectedCustomBlock?.repeatHeaderRows
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    Repeat Header Rows
                  </button>
                </RibbonGroup>

                <RibbonGroup label="Merge">
                  <button
                    type="button"
                    data-testid="ribbon-table-merge"
                    disabled={isContinuousWordMode ? !activeEditor?.can().mergeCells() : !selectedCellRange}
                    onClick={onTableMergeCells}
                    title="Drag or Shift+click across 2+ cells, then click Merge Cells"
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
                  >
                    <Merge className="w-3.5 h-3.5 text-slate-700" />
                    <span>Merge Cells</span>
                  </button>
                  <button
                    type="button"
                    data-testid="ribbon-table-split"
                    disabled={isContinuousWordMode ? !activeEditor?.can().splitCell() : !selectedCellRange}
                    onClick={onTableSplitCell}
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
                  >
                    <Split className="w-3.5 h-3.5 text-slate-700" />
                    <span>Split Cell</span>
                  </button>
                  <button
                    type="button"
                    data-testid="ribbon-table-diagonal"
                    disabled={!selectedCellRange}
                    onClick={onTableToggleDiagonal}
                    title="Split header cell diagonally"
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
                  >
                    <Slash className="w-3.5 h-3.5" />
                    <span>Diagonal Split</span>
                  </button>
                  <button
                    type="button"
                    onClick={onTableMergeTopBanner}
                    className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                  >
                    Header Banner Row
                  </button>
                </RibbonGroup>

                <RibbonGroup label="Alignment & Shading">
                  <div className="inline-flex items-center border border-slate-200/90 rounded-md overflow-hidden h-7">
                    {(['top', 'middle', 'bottom'] as const).map((va) => (
                      <button
                        key={va}
                        type="button"
                        disabled={!isContinuousWordMode && !selectedCellRange}
                        onClick={() => onTableRangeVAlign(va)}
                        className="px-2 h-full text-[10.5px] font-medium capitalize text-slate-700 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-40"
                      >
                        {va}
                      </button>
                    ))}
                  </div>
                  <label
                    className="inline-flex items-center gap-1 h-7 px-2 bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    title="Cell Shading Color"
                  >
                    <PaintBucket className="w-3.5 h-3.5 text-slate-700" />
                    <input
                      type="color"
                      aria-label="Cell Shading Color"
                      defaultValue="#EBF3FF"
                      onChange={(e) => onTableRangeShading(e.target.value)}
                      className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </RibbonGroup>

                <RibbonGroup label="Borders">
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="color"
                      aria-label="Table Border Color"
                      value={tableBorderColor}
                      onChange={(e) => setTableBorderColor(e.target.value)}
                      className="w-5 h-6 p-0 border border-slate-200/90 rounded-md cursor-pointer"
                    />
                    <select
                      aria-label="Table Border Width"
                      value={tableBorderWidth}
                      onChange={(e) => setTableBorderWidth(Number(e.target.value))}
                      className="h-7 px-1 text-[10.5px] font-mono bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <option value={1}>1pt</option>
                      <option value={2}>2pt</option>
                      <option value={3}>3pt</option>
                    </select>
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'outside', label: 'Outside' },
                        { id: 'inside', label: 'Inside' },
                        { id: 'top', label: 'Top' },
                        { id: 'bottom', label: 'Bottom' },
                        { id: 'none', label: 'None' },
                      ] as const
                    ).map((bp) => (
                      <button
                        key={bp.id}
                        type="button"
                        data-testid={`ribbon-table-border-${bp.id}`}
                        disabled={!isContinuousWordMode && !selectedCellRange}
                        onClick={() => {
                          if (isContinuousWordMode && activeEditor && !activeEditor.isDestroyed) {
                            const mapped =
                              bp.id === 'none'
                                ? 'none'
                                : bp.id === 'outside'
                                ? 'double'
                                : bp.id === 'top' || bp.id === 'bottom'
                                ? 'dashed'
                                : 'single';
                            activeEditor
                              .chain()
                              .focus()
                              .updateAttributes('table', { borderStyle: mapped })
                              .run();
                            return;
                          }
                          onTableRangeBorder(bp.id, tableBorderColor, tableBorderWidth);
                        }}
                        className="h-7 px-1.5 text-[10.5px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer disabled:opacity-40"
                      >
                        {bp.label}
                      </button>
                    ))}
                  </div>
                </RibbonGroup>

                <RibbonGroup label="Report Card Data">
                  <button
                    type="button"
                    onClick={onTableSyncSubjects}
                    className="h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                  >
                    Sync Exam Subjects
                  </button>
                </RibbonGroup>
              </>
            )}
          </>
        )}

        {/* ==================== TAB 8: PICTURE FORMAT (Contextual) ==================== */}
        {activeTab === 'picture' && (
          <>
            {!isPictureSelected ? (
              <div className="flex items-center gap-3 py-2 text-xs text-slate-500">
                <span>
                  Click the School Logo or any Picture / Photo on the document to drag, resize, and wrap text around it.
                </span>
                <button
                  type="button"
                  onClick={() => onSelectSection('logo')}
                  className="h-7 px-3 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md cursor-pointer"
                >
                  Select School Logo
                </button>
                <button
                  type="button"
                  onClick={() => onAddWordBlock('image')}
                  className="h-7 px-3 text-[11px] font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/90 rounded-md cursor-pointer"
                >
                  + Insert Picture
                </button>
              </div>
            ) : (
              <>
                <RibbonGroup label="Adjust">
                  {onReplaceSelectedPicture && (
                    <button
                      type="button"
                      data-testid="ribbon-picture-change"
                      onClick={onReplaceSelectedPicture}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-semibold text-slate-700 bg-slate-100/90 hover:bg-slate-200/70 border border-slate-300 rounded-md cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Change Picture</span>
                    </button>
                  )}
                  {onResetSelectedPicture && (
                    <button
                      type="button"
                      data-testid="ribbon-picture-reset"
                      onClick={onResetSelectedPicture}
                      className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Size</span>
                    </button>
                  )}
                </RibbonGroup>

                <RibbonGroup label="Wrap Text">
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: 'inline', label: 'In Line' },
                        { id: 'square-left', label: 'Square Left' },
                        { id: 'square-right', label: 'Square Right' },
                        { id: 'top-bottom', label: 'Top & Bottom' },
                        { id: 'behind-text', label: 'Behind Text' },
                        { id: 'in-front-of-text', label: 'In Front' },
                      ] as Array<{ id: WordTextWrapMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`ribbon-picture-wrap-${opt.id}`}
                        onClick={() => onApplyWrapMode?.(opt.id)}
                        className={`h-7 px-2 text-[10.5px] font-medium rounded-md border cursor-pointer ${
                          activeWrapMode === opt.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </RibbonGroup>

                {selectedCustomBlock && (
                  <RibbonGroup label="Picture Border">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'single', label: 'Thin' },
                        { id: 'thick', label: 'Thick' },
                        { id: 'double', label: 'Double' },
                      ] as Array<{ id: WordBorderStyle; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onUpdateSelectedBlock((b) => ({
                            ...b,
                            borderStyle: st.id,
                            borderColor: b.borderColor || '#1E293B',
                          }))
                        }
                        className={`h-7 px-2 text-[10.5px] font-medium rounded-md border cursor-pointer ${
                          (selectedCustomBlock.borderStyle || 'none') === st.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </RibbonGroup>
                )}

                {selectedCustomBlock && (
                  <RibbonGroup label="Picture Styles, Masks & Crop">
                    <select
                      aria-label="Picture Shape Mask"
                      data-testid="ribbon-picture-shape-mask"
                      value={selectedCustomBlock.imageMask || 'none'}
                      onChange={(e) => {
                        const mask = e.target.value as CanvaPhotoMaskId;
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          imageMask: mask === 'none' ? undefined : mask,
                        }));
                      }}
                      className="h-7 px-2 text-[10.5px] font-medium bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <option value="none">Frame: Original Rect</option>
                      <option value="circle">Frame: Circle Seal</option>
                      <option value="rounded">Frame: Rounded Card</option>
                      <option value="arch">Frame: Classic Arch</option>
                      <option value="diamond">Frame: Diamond Badge</option>
                      <option value="hexagon">Frame: Hexagon</option>
                    </select>

                    <select
                      aria-label="Picture Drop Shadow"
                      data-testid="ribbon-picture-shadow"
                      value={selectedCustomBlock.shadow || 'none'}
                      onChange={(e) => {
                        const sh = e.target.value as 'none' | 'sm' | 'md';
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          shadow: sh,
                        }));
                      }}
                      className="h-7 px-2 text-[10.5px] font-medium bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <option value="none">Shadow: None</option>
                      <option value="sm">Shadow: Subtle</option>
                      <option value="md">Shadow: Drop Shadow</option>
                    </select>

                    <select
                      aria-label="Crop Aspect Ratio"
                      data-testid="ribbon-picture-crop-ratio"
                      value=""
                      onChange={(e) => {
                        const ratio = e.target.value;
                        if (!ratio) return;
                        onUpdateSelectedBlock((b) => {
                          const baseH = b.imageHeightPx || 96;
                          if (ratio === '1:1') {
                            return { ...b, widthPercent: 24, imageHeightPx: baseH };
                          }
                          if (ratio === '3:4') {
                            return { ...b, widthPercent: 22, imageHeightPx: Math.round(baseH * 1.25) };
                          }
                          if (ratio === '4:3') {
                            return { ...b, widthPercent: 34, imageHeightPx: baseH };
                          }
                          return { ...b, widthPercent: 48, imageHeightPx: Math.round(baseH * 0.85) };
                        });
                      }}
                      className="h-7 px-2 text-[10.5px] font-medium bg-white border border-slate-200/90 rounded-md cursor-pointer"
                    >
                      <option value="">Crop Ratio ▾</option>
                      <option value="1:1">Crop 1:1 (Square Passport)</option>
                      <option value="3:4">Crop 3:4 (Student Portrait)</option>
                      <option value="4:3">Crop 4:3 (Standard Photo)</option>
                      <option value="16:9">Crop 16:9 (Wide Banner)</option>
                    </select>
                  </RibbonGroup>
                )}

                <RibbonGroup label="Size (px)">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[10.5px] text-slate-500">Height:</span>
                    <input
                      type="number"
                      aria-label="Picture Size Pixels"
                      min={24}
                      max={selectedSection === 'logo' ? 220 : 420}
                      value={
                        selectedSection === 'logo'
                          ? draftTemplate.schoolHeader.logoSizePx
                          : selectedCustomBlock?.imageHeightPx || 92
                      }
                      onChange={(e) => {
                        const val = Math.max(
                          24,
                          Math.min(selectedSection === 'logo' ? 220 : 420, Number(e.target.value) || 72)
                        );
                        if (selectedSection === 'logo') {
                          onUpdateDraft((prev) => ({
                            ...prev,
                            schoolHeader: { ...prev.schoolHeader, logoSizePx: val },
                          }));
                        } else if (selectedCustomBlock) {
                          onUpdateSelectedBlock((b) => ({ ...b, imageHeightPx: val }));
                        }
                      }}
                      className="h-7 w-16 px-1.5 text-[11px] font-mono bg-white border border-slate-200/90 rounded-md"
                    />
                  </div>
                </RibbonGroup>

                {selectedCustomBlock && (
                  <RibbonGroup label="Arrange">
                    <button
                      type="button"
                      onClick={onBringForward}
                      title="Bring Forward"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-50 border border-slate-200/90 cursor-pointer"
                    >
                      <BringToFront className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onSendBackward}
                      title="Send Backward"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-50 border border-slate-200/90 cursor-pointer"
                    >
                      <SendToBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBlock(selectedCustomBlock.id)}
                      title="Delete Picture"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md text-red-700 hover:bg-red-50 border border-slate-200/90 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </RibbonGroup>
                )}
              </>
            )}
          </>
        )}

        {/* ==================== TAB 12: SHAPE FORMAT (Contextual) ==================== */}
        {activeTab === 'shape' && (
          <>
            {!selectedCustomBlock ? (
              <div className="flex items-center gap-3 py-2 text-xs text-slate-500">
                <span>Select any Shape or Banner on the page to customize its geometry, fill, border, and text effect.</span>
                <button
                  type="button"
                  onClick={() => onAddWordBlock('shape')}
                  className="h-7 px-3 text-[11px] font-semibold bg-slate-900 text-white rounded-md cursor-pointer"
                >
                  + Insert Shape
                </button>
              </div>
            ) : (
              <>
                <RibbonGroup label="Shape Geometry">
                  {(
                    [
                      { id: 'rectangle', label: 'Rectangle' },
                      { id: 'rounded', label: 'Rounded' },
                      { id: 'pill', label: 'Pill Badge' },
                      { id: 'circle', label: 'Circle Seal' },
                      { id: 'ribbon', label: 'Award Ribbon' },
                      { id: 'accent-bar', label: 'Accent Bar' },
                    ] as Array<{ id: CanvaShapeType; label: string }>
                  ).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() =>
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          shapeType: sh.id,
                          wordShapePreset: undefined,
                        }))
                      }
                      className={`h-7 px-2 text-[10.5px] font-medium rounded-md border cursor-pointer ${
                        !selectedCustomBlock.wordShapePreset &&
                        (selectedCustomBlock.shapeType || 'rectangle') === sh.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </RibbonGroup>

                <RibbonGroup label="Shape Fill & Outline">
                  <label className="inline-flex items-center gap-1 h-7 px-2 bg-white border border-slate-200/90 rounded-md cursor-pointer text-[11px]">
                    <span>Fill:</span>
                    <input
                      type="color"
                      aria-label="Shape Fill Color"
                      value={selectedCustomBlock.backgroundColor || '#EFF6FC'}
                      onChange={(e) =>
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          backgroundColor: e.target.value,
                        }))
                      }
                      className="w-4 h-4 p-0 border-0 cursor-pointer"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 h-7 px-2 bg-white border border-slate-200/90 rounded-md cursor-pointer text-[11px]">
                    <span>Outline:</span>
                    <input
                      type="color"
                      aria-label="Shape Outline Color"
                      value={selectedCustomBlock.borderColor || '#185ABD'}
                      onChange={(e) =>
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          borderColor: e.target.value,
                          borderStyle: b.borderStyle === 'none' ? 'single' : b.borderStyle || 'single',
                        }))
                      }
                      className="w-4 h-4 p-0 border-0 cursor-pointer"
                    />
                  </label>
                  <select
                    aria-label="Shape Outline Weight"
                    value={selectedCustomBlock.borderWidthPx ?? 2}
                    onChange={(e) =>
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        borderWidthPx: Number(e.target.value),
                        borderStyle: b.borderStyle === 'none' ? 'single' : b.borderStyle || 'single',
                      }))
                    }
                    className="h-7 px-1.5 text-[11px] bg-white border border-slate-200/90 rounded-md cursor-pointer"
                  >
                    <option value={1}>Weight: 1px</option>
                    <option value={2}>Weight: 2px</option>
                    <option value={3}>Weight: 3px</option>
                    <option value={4}>Weight: 4px</option>
                  </select>
                </RibbonGroup>

                <RibbonGroup label="Wrap Text">
                  {(
                    [
                      { id: 'inline', label: 'In Line' },
                      { id: 'square-left', label: 'Square Left' },
                      { id: 'square-right', label: 'Square Right' },
                      { id: 'in-front-of-text', label: 'In Front' },
                      { id: 'behind-text', label: 'Behind' },
                    ] as Array<{ id: WordTextWrapMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onApplyWrapMode?.(opt.id)}
                      className={`h-7 px-2 text-[10.5px] font-medium rounded-md border cursor-pointer ${
                        activeWrapMode === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </RibbonGroup>
              </>
            )}
          </>
        )}

        {/* ==================== TAB 13: HEADER & FOOTER (Contextual) ==================== */}
        {activeTab === 'header-footer' && (
          <>
            <RibbonGroup label="Header & Footer Text">
              <div className="inline-flex items-center gap-1.5">
                <span className="text-[10.5px] font-medium text-slate-500">Header:</span>
                <input
                  type="text"
                  aria-label="Running Header Text"
                  value={draftTemplate.pageSetup.headerText}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        headerText: e.target.value,
                        headerRichHtml: e.target.value ? `<p>${e.target.value}</p>` : undefined,
                      },
                    }))
                  }
                  placeholder="{{School_Name}} · Official Report Card"
                  className="h-7 w-48 px-2 text-[11px] bg-white border border-slate-200/90 rounded-md"
                />
                <span className="text-[10.5px] font-medium text-slate-500 ml-1">Footer:</span>
                <input
                  type="text"
                  aria-label="Running Footer Text"
                  value={draftTemplate.pageSetup.footerText}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        footerText: e.target.value,
                        footerRichHtml: e.target.value ? `<p>${e.target.value}</p>` : undefined,
                      },
                    }))
                  }
                  placeholder="Session {{Session}} · {{Student_Name}}"
                  className="h-7 w-48 px-2 text-[11px] bg-white border border-slate-200/90 rounded-md"
                />
              </div>
            </RibbonGroup>

            <RibbonGroup label="Insert Dynamic Fields">
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      showPageNumbers: !prev.pageSetup.showPageNumbers,
                    },
                  }))
                }
                className={`h-7 px-2.5 text-[11px] font-medium rounded-md border cursor-pointer ${
                  draftTemplate.pageSetup.showPageNumbers
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200/90'
                }`}
              >
                # Page X of Y
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerText:
                        '{{School_Name}} · CBSE Affiliation No. 1131575 · UDISE: 2724100374',
                      headerRichHtml:
                        '<p><strong>{{School_Name}}</strong> · CBSE Affiliation No. 1131575 · UDISE: 2724100374</p>',
                    },
                  }))
                }
                className="h-7 px-2.5 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-200/90 rounded-md cursor-pointer"
              >
                + SVA Affiliation Header
              </button>
              <label className="inline-flex items-center gap-1.5 px-2 h-7 text-[11px] font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draftTemplate.pageSetup.differentFirstPageHeaderFooter)}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        differentFirstPageHeaderFooter: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#185ABD]"
                />
                <span>Different First Page</span>
              </label>
            </RibbonGroup>

            <RibbonGroup label="Close">
              <button
                type="button"
                data-testid="ribbon-close-header-footer"
                onClick={() => {
                  onCloseHeaderFooterMode?.();
                  onTabChange('home');
                }}
                className="h-7 px-3 text-[11px] font-semibold bg-[#C4314B] hover:bg-[#A4263C] text-white rounded-md cursor-pointer"
              >
                × Close Header and Footer (Esc)
              </button>
            </RibbonGroup>
          </>
        )}

        {focusMode && activeTab !== 'home' && onToggleFocusMode && (
          <button
            type="button"
            data-testid="ribbon-toggle-focus-mode-btn"
            onClick={onToggleFocusMode}
            title="Show top header & menu tabs (Alt+Shift+F)"
            className="ml-auto w-7 h-7 inline-flex items-center justify-center rounded-full bg-[#185ABD] text-white hover:bg-[#144B9E] cursor-pointer shrink-0 transition-colors"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        )}
      </div>
      </div>
    </div>
  );
});

export default StudioWordRibbon;
