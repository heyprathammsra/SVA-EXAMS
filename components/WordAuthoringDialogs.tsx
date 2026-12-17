'use client';

import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  ClipboardPaste,
  FileUp,
  Hash,
  Link2,
  Paintbrush,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { readFileAsDataUrl, uploadMediaFileToServer } from '@/lib/asset-client';
import type {
  CustomFontAsset,
  ReportCardTemplateConfig,
  WordBlockTextAlignment,
  WordBookmarkItem,
  WordCustomStyleDefinition,
  WordIndexEntry,
} from '@/lib/report-card-template';
import {
  BUILTIN_WORD_STYLES,
  buildCrossReferenceText,
  transformPastedContent,
  type WordPasteSpecialMode,
} from '@/lib/word-authoring-extras';
import { parseSpreadsheetPasteToTableBlock } from '@/lib/word-final-parity';
import {
  createCustomConfiguredTableBlock,
  type WordTableAutoFitBehavior,
} from '@/lib/word-advanced-tools';
import type { WordCustomElementBlock } from '@/lib/report-card-template';

// ============================================================================
// 1. Styles Manager Dialog (Home > Styles ↘)
// ============================================================================

export interface WordStylesManagerModalProps {
  open: boolean;
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  fontOptions: Array<{ value: string; label: string }>;
  hasSelectedBlock: boolean;
  onApplyStyle: (style: WordCustomStyleDefinition) => void;
  onSaveCustomStyle: (style: WordCustomStyleDefinition) => void;
  onDeleteCustomStyle: (styleId: string) => void;
}

export function WordStylesManagerModal({
  open,
  onClose,
  draftTemplate,
  fontOptions,
  hasSelectedBlock,
  onApplyStyle,
  onSaveCustomStyle,
  onDeleteCustomStyle,
}: WordStylesManagerModalProps) {
  const [editingId, setEditingId] = useState<string>('');
  const [name, setName] = useState<string>('Custom Remark Style');
  const [fontFamily, setFontFamily] = useState<string>(
    draftTemplate.typography.bodyFont || 'Calibri'
  );
  const [fontSizePx, setFontSizePx] = useState<number>(12);
  const [textColor, setTextColor] = useState<string>('#1E3A8A');
  const [backgroundColor, setBackgroundColor] = useState<string>('#FFFFFF');
  const [bold, setBold] = useState<boolean>(true);
  const [italic, setItalic] = useState<boolean>(false);
  const [underline, setUnderline] = useState<boolean>(false);
  const [alignment, setAlignment] = useState<WordBlockTextAlignment>('left');
  const [lineHeight, setLineHeight] = useState<number>(1.4);

  if (!open) return null;

  const customStyles = draftTemplate.pageSetup.customStyles || [];
  const allStyles = [...BUILTIN_WORD_STYLES, ...customStyles];

  const loadIntoEditor = (st: WordCustomStyleDefinition, isCustom: boolean) => {
    setEditingId(isCustom ? st.id : '');
    setName(isCustom ? st.name : `${st.name} (Copy)`);
    setFontFamily(st.fontFamily);
    setFontSizePx(st.fontSizePx);
    setTextColor(st.textColor);
    setBackgroundColor(
      st.backgroundColor && st.backgroundColor !== 'transparent'
        ? st.backgroundColor
        : '#FFFFFF'
    );
    setBold(Boolean(st.bold));
    setItalic(Boolean(st.italic));
    setUnderline(Boolean(st.underline));
    setAlignment(st.alignment || 'left');
    setLineHeight(st.lineHeight || 1.35);
  };

  const handleSave = () => {
    const cleanName = name.trim() || 'Custom Style';
    const nextStyle: WordCustomStyleDefinition = {
      id: editingId || `cstyle-${Date.now().toString(36)}`,
      name: cleanName,
      fontFamily,
      fontSizePx,
      textColor,
      backgroundColor: backgroundColor === '#FFFFFF' ? 'transparent' : backgroundColor,
      bold,
      italic,
      underline,
      alignment,
      lineHeight,
    };
    onSaveCustomStyle(nextStyle);
    setEditingId(nextStyle.id);
  };

  return (
    <div
      data-testid="word-styles-manager-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Microsoft Word Styles Manager"
    >
      <div className="bg-white border border-[#C8C6C4] rounded-xs shadow-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden text-[#323130]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#F3F2F1] border-b border-[#E1DFDD]">
          <div className="flex items-center gap-2">
            <Paintbrush className="w-4 h-4 text-[#185ABD]" />
            <h3 className="text-sm font-semibold text-[#201F1E]">
              Styles Manager &amp; Quick Style Gallery
            </h3>
            <span className="text-xs text-[#605E5C]">
              · {allStyles.length} styles available
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#605E5C] hover:text-[#201F1E] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden">
          {/* Left: Style Gallery */}
          <div className="md:col-span-7 border-r border-[#E1DFDD] overflow-y-auto p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#323130]">
                Click any style to apply {hasSelectedBlock ? 'to selected block' : 'as a new styled block'}
              </div>
              <span className="text-[11px] text-[#605E5C]">
                {customStyles.length} custom
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {allStyles.map((st) => {
                const isCustom = customStyles.some((c) => c.id === st.id);
                return (
                  <div
                    key={st.id}
                    className="border border-[#E1DFDD] hover:border-[#185ABD] rounded-xs p-2.5 bg-white flex flex-col justify-between gap-2 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyStyle(st)}
                      className="text-left cursor-pointer"
                    >
                      <div
                        className="truncate px-1.5 py-1 rounded-xs"
                        style={{
                          fontFamily: st.fontFamily,
                          fontSize: `${Math.min(18, Math.max(10, st.fontSizePx))}px`,
                          color: st.textColor,
                          backgroundColor:
                            st.backgroundColor && st.backgroundColor !== 'transparent'
                              ? st.backgroundColor
                              : 'transparent',
                          fontWeight: st.bold ? 700 : 400,
                          fontStyle: st.italic ? 'italic' : 'normal',
                          textDecoration: st.underline ? 'underline' : 'none',
                        }}
                      >
                        AaBbCc · {st.name}
                      </div>
                      <div className="mt-1 text-[10.5px] text-[#605E5C] tabular-nums">
                        {st.fontFamily} · {st.fontSizePx}px
                        {isCustom ? ' · Custom' : ''}
                      </div>
                    </button>

                    <div className="flex items-center justify-between pt-1.5 border-t border-[#F3F2F1]">
                      <button
                        type="button"
                        onClick={() => onApplyStyle(st)}
                        className="text-[11px] font-semibold text-[#185ABD] hover:underline cursor-pointer"
                      >
                        Apply
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadIntoEditor(st, isCustom)}
                          className="text-[11px] text-[#605E5C] hover:text-[#201F1E] cursor-pointer"
                        >
                          {isCustom ? 'Modify' : 'Clone'}
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomStyle(st.id)}
                            className="text-red-600 hover:text-red-700 cursor-pointer"
                            title="Delete custom style"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Create / Modify Style Form */}
          <div className="md:col-span-5 overflow-y-auto p-4 bg-[#FAF9F8] space-y-3">
            <div className="text-xs font-semibold text-[#201F1E]">
              {editingId ? 'Modify Custom Style' : 'Create New Style'}
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="block">
                <span className="text-[11px] font-medium text-[#605E5C]">Style Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full h-8 px-2.5 bg-white border border-[#C8C6C4] rounded-xs text-xs focus:outline-none focus:border-[#185ABD]"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-medium text-[#605E5C]">Font Family</span>
                <select
                  value={fontFamily}
                  onChange={(e) => setFontFamily(e.target.value)}
                  className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                >
                  {fontOptions.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Size (px)</span>
                  <input
                    type="number"
                    min={8}
                    max={48}
                    value={fontSizePx}
                    onChange={(e) => setFontSizePx(Number(e.target.value) || 12)}
                    className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Line Height</span>
                  <input
                    type="number"
                    step={0.1}
                    min={1}
                    max={2.5}
                    value={lineHeight}
                    onChange={(e) => setLineHeight(Number(e.target.value) || 1.35)}
                    className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Text Color</span>
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => setTextColor(e.target.value)}
                    className="mt-1 w-full h-8 p-0.5 bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Shading Fill</span>
                  <input
                    type="color"
                    value={backgroundColor}
                    onChange={(e) => setBackgroundColor(e.target.value)}
                    className="mt-1 w-full h-8 p-0.5 bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
                  />
                </label>
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setBold((v) => !v)}
                  className={`h-7 px-2.5 text-xs font-bold border rounded-xs cursor-pointer ${
                    bold
                      ? 'bg-[#D2E3FC] text-[#185ABD] border-[#185ABD]'
                      : 'bg-white text-[#323130] border-[#C8C6C4]'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => setItalic((v) => !v)}
                  className={`h-7 px-2.5 text-xs italic border rounded-xs cursor-pointer ${
                    italic
                      ? 'bg-[#D2E3FC] text-[#185ABD] border-[#185ABD]'
                      : 'bg-white text-[#323130] border-[#C8C6C4]'
                  }`}
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => setUnderline((v) => !v)}
                  className={`h-7 px-2.5 text-xs underline border rounded-xs cursor-pointer ${
                    underline
                      ? 'bg-[#D2E3FC] text-[#185ABD] border-[#185ABD]'
                      : 'bg-white text-[#323130] border-[#C8C6C4]'
                  }`}
                >
                  U
                </button>
                <select
                  value={alignment}
                  onChange={(e) => setAlignment(e.target.value as WordBlockTextAlignment)}
                  className="h-7 px-2 text-xs bg-white border border-[#C8C6C4] rounded-xs ml-auto"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                  <option value="justify">Justify</option>
                </select>
              </div>

              <div className="p-3 bg-white border border-[#E1DFDD] rounded-xs">
                <div className="text-[10px] text-[#605E5C] mb-1">Live Preview</div>
                <div
                  style={{
                    fontFamily,
                    fontSize: `${Math.min(22, fontSizePx)}px`,
                    color: textColor,
                    backgroundColor: backgroundColor === '#FFFFFF' ? 'transparent' : backgroundColor,
                    fontWeight: bold ? 700 : 400,
                    fontStyle: italic ? 'italic' : 'normal',
                    textDecoration: underline ? 'underline' : 'none',
                    textAlign: alignment,
                    lineHeight,
                  }}
                >
                  Saraswati Vidya Academy · सरस्वती विद्या अकादमी
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="styles-save-custom-btn"
                  onClick={handleSave}
                  className="flex-1 h-8 px-3 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
                >
                  {editingId ? 'Update Style' : 'Save New Style'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId('');
                      setName('New Style');
                    }}
                    className="h-8 px-2.5 text-xs text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
                  >
                    New
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. Bookmarks, Cross-References & Index Dialog (Insert / References)
// ============================================================================

export type WordLinksIndexTab = 'bookmarks' | 'cross-ref' | 'index';

export interface WordLinksAndIndexModalProps {
  open: boolean;
  initialTab: WordLinksIndexTab;
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  selectedSection: string;
  onAddBookmark: (bookmark: WordBookmarkItem) => void;
  onDeleteBookmark: (id: string) => void;
  onJumpToSection: (targetSection: string) => void;
  onInsertCrossReference: (referenceText: string) => void;
  onAddIndexEntry: (entry: WordIndexEntry) => void;
  onDeleteIndexEntry: (id: string) => void;
  onGenerateIndexBlock: () => void;
}

export function WordLinksAndIndexModal({
  open,
  initialTab,
  onClose,
  draftTemplate,
  selectedSection,
  onAddBookmark,
  onDeleteBookmark,
  onJumpToSection,
  onInsertCrossReference,
  onAddIndexEntry,
  onDeleteIndexEntry,
  onGenerateIndexBlock,
}: WordLinksAndIndexModalProps) {
  const [tab, setTab] = useState<WordLinksIndexTab>(initialTab);
  const [prevInitial, setPrevInitial] = useState<WordLinksIndexTab>(initialTab);
  if (initialTab !== prevInitial) {
    setPrevInitial(initialTab);
    setTab(initialTab);
  }

  const [bookmarkName, setBookmarkName] = useState<string>('Principal_Approval');
  const [bookmarkPage, setBookmarkPage] = useState<number>(1);
  const [refType, setRefType] = useState<'bookmark' | 'table' | 'figure' | 'heading'>('table');
  const [selectedTargetIdx, setSelectedTargetIdx] = useState<number>(0);

  const [indexTerm, setIndexTerm] = useState<string>('Scholastic Grading Scale');
  const [indexSub, setIndexSub] = useState<string>('CBSE 8-Point System');
  const [indexPage, setIndexPage] = useState<number>(2);

  const bookmarks = useMemo(
    () => draftTemplate.pageSetup.bookmarks || [],
    [draftTemplate.pageSetup.bookmarks]
  );
  const indexEntries = useMemo(
    () => draftTemplate.pageSetup.indexEntries || [],
    [draftTemplate.pageSetup.indexEntries]
  );

  const referenceTargets = useMemo(() => {
    if (refType === 'bookmark') {
      return bookmarks.map((b) => ({ label: b.name, page: b.pageNumber }));
    }
    if (refType === 'table') {
      const items: Array<{ label: string; page: number }> = [
        { label: 'Table 1 — Student Details', page: 1 },
        { label: 'Table 2 — Scholastic Marks & Grades', page: 1 },
      ];
      (draftTemplate.customBlocks || [])
        .filter((b) => b.kind === 'table')
        .forEach((b, i) =>
          items.push({ label: `Table ${i + 3} — ${b.title || 'Custom Table'}`, page: b.pageNumber || b.page || 1 })
        );
      return items;
    }
    if (refType === 'figure') {
      const items: Array<{ label: string; page: number }> = [
        { label: 'Figure 1 — School Crest', page: 1 },
      ];
      (draftTemplate.customBlocks || [])
        .filter((b) => b.kind === 'image' || b.kind === 'chart' || b.kind === 'smartart' || b.kind === 'shape')
        .forEach((b, i) =>
          items.push({ label: `Figure ${i + 2} — ${b.title || b.kind}`, page: b.pageNumber || b.page || 1 })
        );
      return items;
    }
    return [
      { label: draftTemplate.schoolHeader.schoolName || 'School Header', page: 1 },
      { label: draftTemplate.titleBlock.reportTitle || 'Progress Report', page: 1 },
      { label: 'Class Teacher Remarks', page: 1 },
      { label: 'Grading System & Signatures', page: 2 },
    ];
  }, [bookmarks, draftTemplate, refType]);

  if (!open) return null;

  const activeTarget = referenceTargets[selectedTargetIdx] || referenceTargets[0];
  const previewRefText = activeTarget
    ? buildCrossReferenceText(activeTarget.label, refType, activeTarget.page)
    : 'No targets available for this reference type.';

  return (
    <div
      data-testid="word-links-index-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bookmarks, Cross-References and Index"
    >
      <div className="bg-white border border-[#C8C6C4] rounded-xs shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden text-[#323130]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#F3F2F1] border-b border-[#E1DFDD]">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#185ABD]" />
            <h3 className="text-sm font-semibold text-[#201F1E]">
              Bookmarks, Cross-References &amp; Index
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#605E5C] hover:text-[#201F1E] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-4 pt-3 border-b border-[#E1DFDD] bg-[#FAF9F8]">
          {(
            [
              { id: 'bookmarks', label: `Bookmarks (${bookmarks.length})`, icon: Bookmark },
              { id: 'cross-ref', label: 'Cross-Reference', icon: Link2 },
              { id: 'index', label: `Index Entries (${indexEntries.length})`, icon: Hash },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#185ABD] text-[#185ABD] bg-white font-semibold'
                    : 'border-transparent text-[#605E5C] hover:text-[#201F1E]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {tab === 'bookmarks' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <label className="sm:col-span-6 block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Bookmark Name</span>
                  <input
                    type="text"
                    value={bookmarkName}
                    onChange={(e) => setBookmarkName(e.target.value)}
                    placeholder="e.g. Principal_Signature"
                    className="mt-1 w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs text-xs"
                  />
                </label>
                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Page #</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={bookmarkPage}
                    onChange={(e) => setBookmarkPage(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full h-8 px-2 border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  data-testid="bookmarks-add-btn"
                  onClick={() => {
                    const clean = bookmarkName.trim().replace(/\s+/g, '_');
                    if (!clean) return;
                    onAddBookmark({
                      id: `bm-${Date.now().toString(36)}`,
                      name: clean,
                      targetSection: selectedSection || 'header',
                      pageNumber: bookmarkPage,
                      createdAt: new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    });
                    setBookmarkName('');
                  }}
                  className="sm:col-span-3 h-8 px-3 inline-flex items-center justify-center gap-1 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="text-[11px] text-[#605E5C]">
                Anchors to active section: <span className="font-mono text-[#201F1E]">{selectedSection}</span>
              </div>

              {bookmarks.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#605E5C] border border-dashed border-[#D2D0CE] rounded-xs">
                  No bookmarks yet. Add a bookmark above to jump quickly between key report card sections.
                </div>
              ) : (
                <div className="divide-y divide-[#EDEBE9] border border-[#E1DFDD] rounded-xs">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between px-3 py-2 text-xs hover:bg-[#FAF9F8]"
                    >
                      <div>
                        <div className="font-semibold text-[#201F1E]">{bm.name}</div>
                        <div className="text-[11px] text-[#605E5C] tabular-nums">
                          Target: {bm.targetSection} · Page {bm.pageNumber} · {bm.createdAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToSection(bm.targetSection);
                            onClose();
                          }}
                          className="h-7 px-2.5 text-[11px] font-semibold text-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] border border-[#185ABD]/30 rounded-xs cursor-pointer"
                        >
                          Go To
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          className="p-1 text-red-600 hover:bg-red-50 rounded-xs cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'cross-ref' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Reference Type</span>
                  <select
                    value={refType}
                    onChange={(e) => {
                      setRefType(e.target.value as 'bookmark' | 'table' | 'figure' | 'heading');
                      setSelectedTargetIdx(0);
                    }}
                    className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  >
                    <option value="table">Table</option>
                    <option value="figure">Figure / Visual</option>
                    <option value="heading">Document Section / Heading</option>
                    <option value="bookmark">Bookmark ({bookmarks.length})</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Target Item</span>
                  <select
                    value={selectedTargetIdx}
                    onChange={(e) => setSelectedTargetIdx(Number(e.target.value) || 0)}
                    className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  >
                    {referenceTargets.map((item, idx) => (
                      <option key={`${item.label}-${idx}`} value={idx}>
                        {item.label} (p. {item.page})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="p-3 bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs">
                <div className="text-[10.5px] text-[#605E5C] mb-1">Formatted Cross-Reference Output</div>
                <div className="text-xs font-medium text-[#185ABD]">{previewRefText}</div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!activeTarget}
                  onClick={() => {
                    if (!activeTarget) return;
                    onInsertCrossReference(previewRefText);
                    onClose();
                  }}
                  className="h-8 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] disabled:opacity-40 rounded-xs cursor-pointer"
                >
                  Insert Cross-Reference
                </button>
              </div>
            </div>
          )}

          {tab === 'index' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <label className="sm:col-span-5 block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Main Index Term</span>
                  <input
                    type="text"
                    value={indexTerm}
                    onChange={(e) => setIndexTerm(e.target.value)}
                    placeholder="e.g. Attendance Criteria"
                    className="mt-1 w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs text-xs"
                  />
                </label>
                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Sub-Entry (Opt.)</span>
                  <input
                    type="text"
                    value={indexSub}
                    onChange={(e) => setIndexSub(e.target.value)}
                    placeholder="e.g. Term I"
                    className="mt-1 w-full h-8 px-2 border border-[#C8C6C4] rounded-xs text-xs"
                  />
                </label>
                <label className="sm:col-span-2 block">
                  <span className="text-[11px] font-medium text-[#605E5C]">Page</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={indexPage}
                    onChange={(e) => setIndexPage(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full h-8 px-2 border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  data-testid="index-mark-entry-btn"
                  onClick={() => {
                    if (!indexTerm.trim()) return;
                    onAddIndexEntry({
                      id: `idx-${Date.now().toString(36)}`,
                      term: indexTerm.trim(),
                      subEntry: indexSub.trim() || undefined,
                      pageNumber: indexPage,
                    });
                    setIndexTerm('');
                    setIndexSub('');
                  }}
                  className="sm:col-span-2 h-8 px-2 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
                >
                  Mark
                </button>
              </div>

              {indexEntries.length > 0 && (
                <div className="divide-y divide-[#EDEBE9] border border-[#E1DFDD] rounded-xs max-h-48 overflow-y-auto">
                  {indexEntries.map((ix) => (
                    <div
                      key={ix.id}
                      className="flex items-center justify-between px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#201F1E]">{ix.term}</span>
                        {ix.subEntry && (
                          <span className="text-[#605E5C]"> — {ix.subEntry}</span>
                        )}
                        <span className="text-[#605E5C] tabular-nums"> · Page {ix.pageNumber}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteIndexEntry(ix.id)}
                        className="p-1 text-red-600 hover:bg-red-50 rounded-xs cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#EDEBE9]">
                <span className="text-[11px] text-[#605E5C]">
                  Inserts a formatted 2-column alphabetical index block at the end of the document.
                </span>
                <button
                  type="button"
                  data-testid="index-insert-block-btn"
                  onClick={() => {
                    onGenerateIndexBlock();
                    onClose();
                  }}
                  className="h-8 px-3.5 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer whitespace-nowrap"
                >
                  Insert Index Block
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. Paste Special Dialog (Home > Clipboard > Paste Special)
// ============================================================================

export interface WordPasteSpecialModalProps {
  open: boolean;
  onClose: () => void;
  onPasteTransformed: (text: string, mode: WordPasteSpecialMode) => void;
}

export function WordPasteSpecialModal({
  open,
  onClose,
  onPasteTransformed,
}: WordPasteSpecialModalProps) {
  const [mode, setMode] = useState<WordPasteSpecialMode>('keep-text-only');
  const [rawInput, setRawInput] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('');

  if (!open) return null;

  const transformed = transformPastedContent(rawInput, mode);

  const handleReadClipboard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const txt = await navigator.clipboard.readText();
        setRawInput(txt);
        setStatusMsg(txt ? 'Loaded text from system clipboard.' : 'System clipboard is empty.');
      } else {
        setStatusMsg('Paste directly into the box below with Ctrl+V.');
      }
    } catch {
      setStatusMsg('Browser blocked auto-read — press Ctrl+V inside the box below.');
    }
  };

  return (
    <div
      data-testid="word-paste-special-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Paste Special"
    >
      <div className="bg-white border border-[#C8C6C4] rounded-xs shadow-xl w-full max-w-xl overflow-hidden text-[#323130]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#F3F2F1] border-b border-[#E1DFDD]">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-[#185ABD]" />
            <h3 className="text-sm font-semibold text-[#201F1E]">Paste Special</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#605E5C] hover:text-[#201F1E] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'keep-source', label: 'Keep Source Formatting' },
                { id: 'merge-formatting', label: 'Merge Formatting' },
                { id: 'keep-text-only', label: 'Keep Text Only' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`flex-1 h-8 px-2 text-[11px] font-medium border rounded-xs cursor-pointer whitespace-nowrap ${
                  mode === opt.id
                    ? 'bg-[#D2E3FC] text-[#185ABD] border-[#185ABD] font-semibold'
                    : 'bg-white text-[#323130] border-[#C8C6C4] hover:bg-[#F3F2F1]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#605E5C]">
              Paste text or HTML from Word, Excel, or Email:
            </span>
            <button
              type="button"
              onClick={handleReadClipboard}
              className="h-7 px-2.5 text-[11px] font-semibold text-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] border border-[#185ABD]/30 rounded-xs cursor-pointer"
            >
              Read Clipboard
            </button>
          </div>

          <textarea
            rows={4}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Press Ctrl+V here to paste formatted remarks, circulars, or Devanagari text..."
            className="w-full p-2.5 border border-[#C8C6C4] rounded-xs text-xs focus:outline-none focus:border-[#185ABD]"
          />

          {statusMsg && <div className="text-[11px] text-[#185ABD]">{statusMsg}</div>}

          {transformed && (
            <div className="p-2.5 bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs max-h-28 overflow-y-auto">
              <div className="text-[10px] text-[#605E5C] mb-1">Result Preview</div>
              <div className="text-xs whitespace-pre-wrap text-[#201F1E]">{transformed}</div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EDEBE9]">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 text-xs font-medium text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="paste-special-confirm-btn"
              disabled={!transformed}
              onClick={() => {
                onPasteTransformed(transformed, mode);
                setRawInput('');
                onClose();
              }}
              className="h-8 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] disabled:opacity-40 rounded-xs cursor-pointer"
            >
              Paste into Document
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. Custom Legacy School Font Uploader (.ttf / .otf / .woff2)
//    Supports Kruti Dev 010, DevLys 010, Shivaji01/02, Shree-Dev, Custom Fonts
// ============================================================================

export interface WordCustomFontUploadModalProps {
  open: boolean;
  onClose: () => void;
  installedCustomFonts: CustomFontAsset[];
  onInstallCustomFont: (asset: CustomFontAsset) => void;
  onApplyFontFamily: (familyName: string) => void;
  onRemoveCustomFont: (id: string) => void;
}

export function WordCustomFontUploadModal({
  open,
  onClose,
  installedCustomFonts,
  onInstallCustomFont,
  onApplyFontFamily,
  onRemoveCustomFont,
}: WordCustomFontUploadModalProps) {
  const [familyName, setFamilyName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  if (!open) return null;

  const uploadedFonts = installedCustomFonts.filter((f) => f.sourceType === 'upload');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setSuccessMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setErrorMsg('Font file must be under 1.5 MB so it embeds cleanly in your report card template.');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const format: CustomFontAsset['format'] =
      ext === 'woff2'
        ? 'woff2'
        : ext === 'woff'
        ? 'woff'
        : ext === 'otf'
        ? 'opentype'
        : 'truetype';

    const derivedName =
      familyName.trim() ||
      file.name
        .replace(/\.(ttf|otf|woff2|woff)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();

    void (async () => {
      try {
        const localDataUrl = await readFileAsDataUrl(file);
        if (!localDataUrl) {
          setErrorMsg('Could not read the font file.');
          return;
        }

        try {
          if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
            const face = new FontFace(derivedName, `url(${localDataUrl})`);
            const loaded = await face.load();
            document.fonts.add(loaded);
          }
        } catch {
          // Fallback @font-face rule injected via buildCustomFontCssRules handles rendering
        }

        const serverUrl = await uploadMediaFileToServer(file, 'custom-font', file.name);
        const asset: CustomFontAsset = {
          id: `upload-font-${Date.now().toString(36)}`,
          familyName: derivedName,
          sourceType: 'upload',
          dataUrl: serverUrl || localDataUrl,
          format,
          fallbackStack: "'Noto Sans Devanagari', sans-serif",
        };
        onInstallCustomFont(asset);
        setFamilyName('');
        setSuccessMsg(`Installed "${derivedName}". Stored on School Server and ready in Font picker.`);
      } catch {
        setErrorMsg('Failed to read or upload font file.');
      }
    })();
  };

  return (
    <div
      data-testid="word-custom-font-upload-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload Custom School Font"
    >
      <div className="bg-white border border-[#C8C6C4] rounded-xs shadow-xl w-full max-w-xl overflow-hidden text-[#323130]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#F3F2F1] border-b border-[#E1DFDD]">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-[#185ABD]" />
            <h3 className="text-sm font-semibold text-[#201F1E]">
              Upload Custom Font (.ttf / .otf / .woff2)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#605E5C] hover:text-[#201F1E] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-[#605E5C] leading-relaxed">
            Embed legacy Marathi/Hindi school fonts such as <strong>Kruti Dev 010</strong>,{' '}
            <strong>DevLys 010</strong>, <strong>Shivaji01</strong>, or <strong>Shree-Dev</strong>{' '}
            alongside our 120 built-in English &amp; Devanagari fonts.
          </p>

          <label className="block">
            <span className="text-[11px] font-medium text-[#605E5C]">
              Font Family Display Name (optional — auto-detected from filename)
            </span>
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="e.g. Kruti Dev 010 or Shivaji01"
              className="mt-1 w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs text-xs"
            />
          </label>

          <label className="flex items-center justify-center gap-2 px-4 py-5 border border-dashed border-[#185ABD]/50 bg-[#EFF6FC]/60 hover:bg-[#EFF6FC] rounded-xs cursor-pointer transition-colors">
            <FileUp className="w-4 h-4 text-[#185ABD]" />
            <span className="font-semibold text-[#185ABD]">
              Choose .ttf, .otf, or .woff2 Font File
            </span>
            <input
              type="file"
              accept=".ttf,.otf,.woff2,.woff"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {errorMsg && <div className="text-xs text-red-600">{errorMsg}</div>}
          {successMsg && <div className="text-xs text-emerald-700 font-medium">{successMsg}</div>}

          <div className="pt-2 border-t border-[#EDEBE9] space-y-2">
            <div className="text-[11px] font-semibold text-[#323130]">
              Embedded Custom Fonts ({uploadedFonts.length})
            </div>
            {uploadedFonts.length === 0 ? (
              <div className="text-[11px] text-[#605E5C]">
                No custom uploaded font files yet. All 100 English + 20 Hindi/Marathi fonts are already active.
              </div>
            ) : (
              <div className="divide-y divide-[#EDEBE9] border border-[#E1DFDD] rounded-xs max-h-44 overflow-y-auto">
                {uploadedFonts.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between px-3 py-2"
                  >
                    <div>
                      <div className="font-semibold text-[#201F1E]">{f.familyName}</div>
                      <div
                        className="text-xs text-[#605E5C] mt-0.5"
                        style={{ fontFamily: `'${f.familyName}', sans-serif` }}
                      >
                        Saraswati Vidya Academy · सरस्वती विद्या अकादमी
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyFontFamily(f.familyName);
                          onClose();
                        }}
                        className="h-7 px-2.5 text-[11px] font-semibold text-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] border border-[#185ABD]/30 rounded-xs cursor-pointer"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveCustomFont(f.id)}
                        className="p-1 text-red-600 hover:bg-red-50 rounded-xs cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. Excel / Google Sheets TSV Paste → MS Word Table Dialog (Insert > Tables)
// ============================================================================

export interface WordExcelTsvModalProps {
  open: boolean;
  onClose: () => void;
  onInsertTableBlock: (block: WordCustomElementBlock) => void;
}

export function WordExcelTsvModal({
  open,
  onClose,
  onInsertTableBlock,
}: WordExcelTsvModalProps) {
  const [tableTitle, setTableTitle] = useState<string>('Co-Scholastic & Activity Assessment');
  const [rawTsv, setRawTsv] = useState<string>(
    'Activity\tTerm I\tTerm II\tGrade\nWork Education\tA\tA\tA\nArt Education\tA\tA\tA\nHealth & Physical Ed.\tA\tA\tA'
  );

  const previewBlock = useMemo(
    () => parseSpreadsheetPasteToTableBlock(rawTsv, tableTitle, 1),
    [rawTsv, tableTitle]
  );

  if (!open) return null;

  const previewRows = previewBlock.tableRows || [];

  return (
    <div
      data-testid="word-excel-tsv-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Paste Excel Spreadsheet as Word Table"
    >
      <div className="bg-white border border-[#C8C6C4] rounded-xs shadow-xl w-full max-w-2xl overflow-hidden text-[#323130]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#F3F2F1] border-b border-[#E1DFDD]">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-[#185ABD]" />
            <h3 className="text-sm font-semibold text-[#201F1E]">
              Paste Excel / Spreadsheet Data as Word Table
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#605E5C] hover:text-[#201F1E] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <label className="block">
            <span className="text-[11px] font-medium text-[#605E5C]">Table Title</span>
            <input
              type="text"
              value={tableTitle}
              onChange={(e) => setTableTitle(e.target.value)}
              className="mt-1 w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs text-xs"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-medium text-[#605E5C]">
              Paste tab-separated (Excel / Google Sheets) or comma-separated rows:
            </span>
            <textarea
              rows={5}
              value={rawTsv}
              onChange={(e) => setRawTsv(e.target.value)}
              className="mt-1 w-full p-2.5 border border-[#C8C6C4] rounded-xs text-xs font-mono focus:outline-none focus:border-[#185ABD]"
            />
          </label>

          <div className="border border-[#E1DFDD] rounded-xs overflow-x-auto max-h-40">
            <table className="w-full text-[11px] border-collapse">
              <tbody>
                {previewRows.map((row, ri) => (
                  <tr
                    key={row.id}
                    className={
                      ri === 0
                        ? 'bg-[#1E3A8A] text-white font-semibold'
                        : ri % 2 === 1
                        ? 'bg-white'
                        : 'bg-[#F8FAFC]'
                    }
                  >
                    {row.cells.map((cell, ci) => (
                      <td key={`${row.id}-${ci}`} className="border border-[#CBD5E1] px-2 py-1">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#EDEBE9]">
            <span className="text-[11px] text-[#605E5C] tabular-nums">
              Detected {previewRows.length} rows × {previewRows[0]?.cells.length || 0} columns
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 text-xs font-medium text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="excel-tsv-insert-btn"
                onClick={() => {
                  onInsertTableBlock(parseSpreadsheetPasteToTableBlock(rawTsv, tableTitle, 1));
                  onClose();
                }}
                className="h-8 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
              >
                Insert Word Table
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 11. Microsoft Word Custom Zoom Dialog (View -> Zoom...)
// ============================================================================

export function WordZoomDialogModal({
  open,
  currentZoomPct,
  currentPageMovementMode,
  onClose,
  onApplyZoom,
}: {
  open: boolean;
  currentZoomPct: number;
  currentPageMovementMode: 'single' | 'side-by-side';
  onClose: () => void;
  onApplyZoom: (zoomPct: number, pageMovementMode?: 'single' | 'side-by-side') => void;
}) {
  const [zoomVal, setZoomVal] = useState<number>(currentZoomPct || 100);
  const [mode, setMode] = useState<'preset' | 'page-width' | 'whole-page' | 'many-pages'>(
    currentPageMovementMode === 'side-by-side' ? 'many-pages' : 'preset'
  );

  if (!open) return null;

  const effectivePreviewScale =
    mode === 'many-pages'
      ? 0.45
      : mode === 'whole-page'
      ? 0.65
      : mode === 'page-width'
      ? 1.1
      : Math.max(0.45, Math.min(1.4, zoomVal / 100));

  const handleConfirm = () => {
    if (mode === 'many-pages') {
      onApplyZoom(Math.min(80, zoomVal), 'side-by-side');
    } else if (mode === 'whole-page') {
      onApplyZoom(70, 'single');
    } else if (mode === 'page-width') {
      onApplyZoom(115, 'single');
    } else {
      onApplyZoom(Math.max(30, Math.min(250, zoomVal)), 'single');
    }
    onClose();
  };

  return (
    <div
      data-testid="word-zoom-dialog-modal"
      className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="text-xs font-semibold">Zoom</div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/15 rounded-xs cursor-pointer"
            aria-label="Close Zoom Dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-[#605E5C] border-b border-[#EDEBE9] pb-1">
              Zoom to
            </div>
            {[
              { label: '200%', val: 200 },
              { label: '150%', val: 150 },
              { label: '100%', val: 100 },
              { label: '75%', val: 75 },
              { label: '50%', val: 50 },
            ].map((opt) => (
              <label key={opt.val} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="word-zoom-preset"
                  checked={mode === 'preset' && zoomVal === opt.val}
                  onChange={() => {
                    setMode('preset');
                    setZoomVal(opt.val);
                  }}
                />
                <span className="tabular-nums">{opt.label}</span>
              </label>
            ))}

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-zoom-preset"
                checked={mode === 'page-width'}
                onChange={() => {
                  setMode('page-width');
                  setZoomVal(115);
                }}
              />
              <span>Page width</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-zoom-preset"
                checked={mode === 'whole-page'}
                onChange={() => {
                  setMode('whole-page');
                  setZoomVal(65);
                }}
              />
              <span>Whole page</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-zoom-preset"
                checked={mode === 'many-pages'}
                onChange={() => {
                  setMode('many-pages');
                  setZoomVal(75);
                }}
              />
              <span>Many pages (2-Up)</span>
            </label>

            <div className="pt-2 border-t border-[#EDEBE9] flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#323130]">Percent:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={30}
                  max={250}
                  step={5}
                  value={zoomVal}
                  onChange={(e) => {
                    setMode('preset');
                    setZoomVal(Math.max(30, Math.min(250, Number(e.target.value) || 100)));
                  }}
                  className="w-16 h-7 px-2 border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums text-right"
                />
                <span className="text-[11px] text-[#605E5C]">%</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div>
              <div className="text-[11px] font-semibold text-[#605E5C] border-b border-[#EDEBE9] pb-1 mb-2">
                Preview
              </div>
              <div className="h-36 bg-[#E6E6E6] border border-[#C8C6C4] rounded-xs flex items-center justify-center overflow-hidden p-3">
                {mode === 'many-pages' ? (
                  <div className="flex items-center gap-2">
                    <div className="w-12 h-16 bg-white border border-[#94A3B8] shadow-xs p-1.5 space-y-1">
                      <div className="h-1 bg-[#185ABD] w-3/4" />
                      <div className="h-0.5 bg-[#CBD5E1] w-full" />
                      <div className="h-0.5 bg-[#CBD5E1] w-5/6" />
                      <div className="h-4 border border-[#E2E8F0] mt-1" />
                    </div>
                    <div className="w-12 h-16 bg-white border border-[#94A3B8] shadow-xs p-1.5 space-y-1">
                      <div className="h-1 bg-[#185ABD] w-2/3" />
                      <div className="h-0.5 bg-[#CBD5E1] w-full" />
                      <div className="h-0.5 bg-[#CBD5E1] w-4/5" />
                      <div className="h-4 border border-[#E2E8F0] mt-1" />
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      transform: `scale(${effectivePreviewScale})`,
                    }}
                    className="w-16 h-22 bg-white border border-[#94A3B8] shadow-xs p-2 space-y-1 transition-transform"
                  >
                    <div className="h-1.5 bg-[#185ABD] w-3/4 mx-auto" />
                    <div className="h-0.5 bg-[#94A3B8] w-full" />
                    <div className="h-0.5 bg-[#CBD5E1] w-5/6" />
                    <div className="h-5 border border-[#CBD5E1] mt-1" />
                    <div className="h-0.5 bg-[#CBD5E1] w-2/3" />
                  </div>
                )}
              </div>
              <div className="mt-1.5 text-[10px] text-[#605E5C] text-center tabular-nums">
                {mode === 'many-pages' ? '2-Page Side-by-Side Spread' : `${zoomVal}% Canvas Scale`}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EDEBE9] mt-3">
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-3 text-xs font-medium text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="word-zoom-apply-btn"
                onClick={handleConfirm}
                className="h-7 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 12. Microsoft Word Insert Table Dialog (Insert -> Tables -> Insert Table...)
// ============================================================================

export function WordInsertTableModal({
  open,
  onClose,
  onInsertTableBlock,
}: {
  open: boolean;
  onClose: () => void;
  onInsertTableBlock: (block: WordCustomElementBlock) => void;
}) {
  const [cols, setCols] = useState<number>(5);
  const [rows, setRows] = useState<number>(4);
  const [title, setTitle] = useState<string>('');
  const [autoFit, setAutoFit] = useState<WordTableAutoFitBehavior>('autofit-window');
  const [repeatHeaderRows, setRepeatHeaderRows] = useState<boolean>(true);
  const [headerShading, setHeaderShading] = useState<string>('#1E3A8A');

  if (!open) return null;

  return (
    <div
      data-testid="word-insert-table-modal"
      className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="text-xs font-semibold">Insert Table</div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/15 rounded-xs cursor-pointer"
            aria-label="Close Insert Table Dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs text-[#323130]">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-[#605E5C] border-b border-[#EDEBE9] pb-1">
              Table size
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2">
                <span>Number of columns:</span>
                <input
                  type="number"
                  data-testid="insert-table-cols-input"
                  min={1}
                  max={12}
                  value={cols}
                  onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 4)))}
                  className="w-16 h-7 px-2 border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums text-right"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span>Number of rows:</span>
                <input
                  type="number"
                  data-testid="insert-table-rows-input"
                  min={1}
                  max={25}
                  value={rows}
                  onChange={(e) => setRows(Math.max(1, Math.min(25, Number(e.target.value) || 4)))}
                  className="w-16 h-7 px-2 border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums text-right"
                />
              </label>
            </div>
            <label className="block pt-1">
              <span className="text-[11px] text-[#605E5C]">Optional Table Caption / Heading:</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Co-Scholastic Activity Assessment"
                className="mt-1 w-full h-7 px-2 border border-[#C8C6C4] rounded-xs text-xs"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[#605E5C] border-b border-[#EDEBE9] pb-1">
              AutoFit behavior
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-table-autofit"
                checked={autoFit === 'fixed-column-width'}
                onChange={() => setAutoFit('fixed-column-width')}
              />
              <span>Fixed column width (Equal columns)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-table-autofit"
                checked={autoFit === 'autofit-contents'}
                onChange={() => setAutoFit('autofit-contents')}
              />
              <span>AutoFit to contents (Compact width)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="word-table-autofit"
                checked={autoFit === 'autofit-window'}
                onChange={() => setAutoFit('autofit-window')}
              />
              <span>AutoFit to window (100% page width)</span>
            </label>
          </div>

          <div className="pt-1 border-t border-[#EDEBE9] flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={repeatHeaderRows}
                onChange={(e) => setRepeatHeaderRows(e.target.checked)}
                className="accent-[#185ABD]"
              />
              <span className="text-[11px]">Repeat header row across pages</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px]">
              <span>Header color:</span>
              <input
                type="color"
                value={headerShading}
                onChange={(e) => setHeaderShading(e.target.value)}
                className="w-5 h-5 p-0 border border-[#C8C6C4] rounded-xs cursor-pointer"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EDEBE9]">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 text-xs font-medium text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="insert-table-confirm-btn"
              onClick={() => {
                onInsertTableBlock(
                  createCustomConfiguredTableBlock({
                    rows,
                    cols,
                    title,
                    autoFitBehavior: autoFit,
                    repeatHeaderRows,
                    headerShading,
                    page: 1,
                  })
                );
                onClose();
              }}
              className="h-7 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 13. Microsoft Word Mailings > Finish & Merge > Edit Individual Documents Modal
// ============================================================================

export function WordEditIndividualDocsModal({
  open,
  onClose,
  studentsList,
  activeStudentId,
  onSelectStudentId,
  onPrintCurrent,
  onExportBatchClassPdf,
  onExportBatchClassDocx,
}: {
  open: boolean;
  onClose: () => void;
  studentsList: Array<{ id: string; rollNo: string; name: string; summary: string }>;
  activeStudentId?: string;
  onSelectStudentId?: (id: string) => void;
  onPrintCurrent: () => void;
  onExportBatchClassPdf?: () => void;
  onExportBatchClassDocx?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [mergeRange, setMergeRange] = useState<'all' | 'current'>('all');

  if (!open) return null;

  const filtered = studentsList.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.rollNo.toLowerCase().includes(q) ||
      s.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div
      data-testid="word-edit-individual-docs-modal"
      className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="text-xs font-semibold">
            Merge to New Document — Edit Individual Student Report Cards ({studentsList.length} Records)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/15 rounded-xs cursor-pointer"
            aria-label="Close Edit Individual Documents Dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-[#323130] overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EDEBE9]">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-[#605E5C]">Merge records:</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="merge-records-scope"
                  checked={mergeRange === 'all'}
                  onChange={() => setMergeRange('all')}
                />
                <span>All ({studentsList.length} students)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="merge-records-scope"
                  checked={mergeRange === 'current'}
                  onChange={() => setMergeRange('current')}
                />
                <span>Current record only</span>
              </label>
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by Roll No. or Student Name..."
              className="h-7 w-56 px-2.5 border border-[#C8C6C4] rounded-xs text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
            {filtered.map((stu, idx) => {
              const isSelected = stu.id === activeStudentId;
              return (
                <div
                  key={stu.id}
                  data-testid={`individual-doc-card-${stu.id}`}
                  className={`flex items-center justify-between p-2.5 border rounded-xs transition-colors ${
                    isSelected
                      ? 'border-[#185ABD] bg-[#EFF6FC]'
                      : 'border-[#E1DFDD] bg-[#FAF9F8] hover:border-[#185ABD]/60'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-[10px] font-mono text-[#605E5C]">
                      Doc #{idx + 1} · Roll No. {stu.rollNo}
                    </div>
                    <div className="text-xs font-semibold text-[#201F1E] truncate">{stu.name}</div>
                    <div className="text-[11px] text-[#185ABD] font-mono tabular-nums">
                      Marks: {stu.summary}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStudentId?.(stu.id);
                      onClose();
                    }}
                    className="h-7 px-2.5 text-[11px] font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer shrink-0"
                  >
                    Open on Canvas
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#F3F2F1] border-t border-[#E1DFDD] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {onExportBatchClassDocx && (
              <button
                type="button"
                data-testid="edit-individual-export-docx-btn"
                onClick={() => {
                  onExportBatchClassDocx();
                  onClose();
                }}
                className="h-7 px-3 text-xs font-semibold text-[#185ABD] bg-white hover:bg-[#EFF6FC] border border-[#185ABD]/40 rounded-xs cursor-pointer"
              >
                Download Merged Class Word (.doc)
              </button>
            )}
            {onExportBatchClassPdf && (
              <button
                type="button"
                onClick={() => {
                  onExportBatchClassPdf();
                  onClose();
                }}
                className="h-7 px-3 text-xs font-medium text-[#323130] bg-white hover:bg-[#E1DFDD]/50 border border-[#C8C6C4] rounded-xs cursor-pointer"
              >
                Merge All to Class PDF
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPrintCurrent();
              }}
              className="h-7 px-3 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer"
            >
              Print Active Document
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 text-xs font-medium text-[#323130] bg-white border border-[#C8C6C4] hover:bg-[#E1DFDD]/40 rounded-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}



