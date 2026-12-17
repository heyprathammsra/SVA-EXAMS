'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  GitCompare,
  Languages,
  Link2,
  RotateCcw,
  SlidersHorizontal,
  SpellCheck,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ReportCardTemplateConfig,
  WordBorderStyle,
  WordCustomElementBlock,
  WordMailMergeRule,
  WordPaperSize,
} from '@/lib/report-card-template';
import { createOfficialSvaReportCardTemplate } from '@/lib/report-card-template';
import type { ComputedStudentResult } from '@/lib/report-card-types';
import {
  ACADEMIC_THESAURUS_ENTRIES,
  BILINGUAL_REPORT_CARD_DICTIONARY,
  compareTemplateAgainstOfficialBaseline,
  evaluateMailMergeRule,
  scanTemplateForSpellingAndGrammar,
  type WordBaselineDiffItem,
  type WordSpellIssue,
} from '@/lib/word-proofing-and-rules';

// ============================================================================
// 1. Microsoft Word Page Setup Dialog (Layout Tab ↘ Launcher)
// ============================================================================

export interface WordPageSetupModalProps {
  open: boolean;
  onClose: () => void;
  template: ReportCardTemplateConfig;
  onUpdateDraft: (updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig) => void;
}

export function WordPageSetupModal({
  open,
  onClose,
  template,
  onUpdateDraft,
}: WordPageSetupModalProps) {
  const [tab, setTab] = useState<'margins' | 'paper' | 'layout'>('margins');

  if (!open) return null;

  const ps = template.pageSetup;
  const margins = ps.margins;

  const setMargin = (key: 'topMm' | 'rightMm' | 'bottomMm' | 'leftMm', val: number) => {
    const clamped = Math.max(4, Math.min(35, Math.round(val)));
    onUpdateDraft((prev) => ({
      ...prev,
      pageSetup: {
        ...prev.pageSetup,
        margins: { ...prev.pageSetup.margins, [key]: clamped },
      },
    }));
  };

  return (
    <div
      data-testid="word-page-setup-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] bg-white border border-[#C8C6C4] rounded-sm shadow-2xl overflow-hidden text-xs text-[#323130]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <SlidersHorizontal className="w-4 h-4" />
            <span>Page Setup</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#F3F2F1] border-b border-[#E1DFDD] px-4 pt-2 flex items-center gap-1">
          {(
            [
              ['margins', 'Margins'],
              ['paper', 'Paper'],
              ['layout', 'Layout & Line Numbers'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'border-[#185ABD] text-[#185ABD] bg-white'
                  : 'border-transparent text-[#605E5C] hover:text-[#323130]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4">
          {tab === 'margins' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['topMm', 'Top (mm)'],
                    ['bottomMm', 'Bottom (mm)'],
                    ['leftMm', 'Left (mm)'],
                    ['rightMm', 'Right (mm)'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-2 border border-[#E1DFDD] rounded-xs px-3 py-2 bg-[#FAF9F8]">
                    <span className="font-medium text-[#323130]">{label}</span>
                    <input
                      type="number"
                      min={4}
                      max={35}
                      value={margins[key]}
                      onChange={(e) => setMargin(key, Number(e.target.value) || 10)}
                      className="w-16 h-7 px-2 border border-[#C8C6C4] bg-white rounded-xs text-right tabular-nums"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#605E5C]">Quick Margin Presets</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Narrow (6 mm)', m: { topMm: 6, rightMm: 6, bottomMm: 6, leftMm: 6 } },
                    { label: 'SVA Standard (10 mm)', m: { topMm: 10, rightMm: 10, bottomMm: 10, leftMm: 10 } },
                    { label: 'Moderate (15 mm)', m: { topMm: 15, rightMm: 12, bottomMm: 15, leftMm: 12 } },
                    { label: 'Normal Word (25 mm)', m: { topMm: 25, rightMm: 25, bottomMm: 25, leftMm: 25 } },
                    { label: 'Binding Left (22 / 10 mm)', m: { topMm: 12, rightMm: 10, bottomMm: 12, leftMm: 22 } },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: { ...prev.pageSetup, margins: preset.m },
                        }))
                      }
                      className="h-7 px-2.5 border border-[#C8C6C4] bg-white hover:bg-[#EDF3FC] hover:border-[#185ABD] rounded-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E1DFDD]">
                <div className="text-[11px] font-semibold text-[#605E5C]">Orientation</div>
                <div className="grid grid-cols-2 gap-2">
                  {(['portrait', 'landscape'] as const).map((orient) => (
                    <button
                      key={orient}
                      type="button"
                      onClick={() =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: { ...prev.pageSetup, orientation: orient },
                        }))
                      }
                      className={`h-9 px-3 border rounded-xs font-semibold capitalize cursor-pointer whitespace-nowrap ${
                        ps.orientation === orient
                          ? 'border-[#185ABD] bg-[#EDF3FC] text-[#185ABD]'
                          : 'border-[#C8C6C4] bg-white hover:bg-[#F3F2F1]'
                      }`}
                    >
                      {orient}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'paper' && (
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-[#605E5C]">Paper Size</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['A4', 'A4 (210 × 297 mm) — Official India / CBSE'],
                    ['LETTER', 'US Letter (215.9 × 279.4 mm)'],
                    ['LEGAL', 'Legal (215.9 × 355.6 mm)'],
                    ['A5', 'A5 Half-Sheet (148 × 210 mm)'],
                  ] as Array<[WordPaperSize, string]>
                ).map(([sizeId, desc]) => (
                  <button
                    key={sizeId}
                    type="button"
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: { ...prev.pageSetup, paperSize: sizeId },
                      }))
                    }
                    className={`p-2.5 text-left border rounded-xs cursor-pointer ${
                      (ps.paperSize || 'A4') === sizeId
                        ? 'border-[#185ABD] bg-[#EDF3FC] text-[#185ABD]'
                        : 'border-[#C8C6C4] bg-white hover:bg-[#F3F2F1]'
                    }`}
                  >
                    <div className="font-semibold">{sizeId}</div>
                    <div className="text-[11px] text-[#605E5C] mt-0.5 tabular-nums">{desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'layout' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2 border border-[#E1DFDD] rounded-xs px-3 py-2 bg-[#FAF9F8]">
                  <span className="font-medium">Header from edge (mm)</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={ps.headerDistanceMm ?? 8}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          headerDistanceMm: Math.max(2, Math.min(30, Number(e.target.value) || 8)),
                        },
                      }))
                    }
                    className="w-16 h-7 px-2 border border-[#C8C6C4] bg-white rounded-xs text-right tabular-nums"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 border border-[#E1DFDD] rounded-xs px-3 py-2 bg-[#FAF9F8]">
                  <span className="font-medium">Footer from edge (mm)</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={ps.footerDistanceMm ?? 8}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          footerDistanceMm: Math.max(2, Math.min(30, Number(e.target.value) || 8)),
                        },
                      }))
                    }
                    className="w-16 h-7 px-2 border border-[#C8C6C4] bg-white rounded-xs text-right tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#605E5C]">Text Columns</div>
                  <select
                    value={ps.columnsCount || 1}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          columnsCount: Number(e.target.value) as 1 | 2 | 3,
                        },
                      }))
                    }
                    className="w-full h-8 px-2 border border-[#C8C6C4] bg-white rounded-xs"
                  >
                    <option value={1}>One Column (Standard)</option>
                    <option value={2}>Two Columns</option>
                    <option value={3}>Three Columns</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#605E5C]">Line Numbers</div>
                  <select
                    data-testid="page-setup-line-numbers-select"
                    value={ps.lineNumbersMode || 'none'}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...prev.pageSetup,
                          lineNumbersMode: e.target.value as 'none' | 'continuous' | 'restart-page',
                        },
                      }))
                    }
                    className="w-full h-8 px-2 border border-[#C8C6C4] bg-white rounded-xs"
                  >
                    <option value="none">None</option>
                    <option value="continuous">Continuous Across Pages</option>
                    <option value="restart-page">Restart Each Page</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(ps.differentFirstPageHeaderFooter)}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        differentFirstPageHeaderFooter: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="font-medium">Different First Page Header &amp; Footer</span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E1DFDD]">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0"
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
// 2. Microsoft Word Borders and Shading Dialog
// ============================================================================

export interface WordBordersAndShadingModalProps {
  open: boolean;
  onClose: () => void;
  template: ReportCardTemplateConfig;
  selectedBlock: WordCustomElementBlock | null;
  onUpdateDraft: (updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig) => void;
  onUpdateSelectedBlock: (patcher: (blk: WordCustomElementBlock) => WordCustomElementBlock) => void;
}

export function WordBordersAndShadingModal({
  open,
  onClose,
  template,
  selectedBlock,
  onUpdateDraft,
  onUpdateSelectedBlock,
}: WordBordersAndShadingModalProps) {
  const [tab, setTab] = useState<'borders' | 'page-border' | 'shading'>('page-border');

  if (!open) return null;

  const ps = template.pageSetup;
  const swatchColors = ['#0F172A', '#1E3A8A', '#185ABD', '#B45309', '#991B1B', '#065F46', '#64748B', '#CBD5E1'];
  const fillSwatches = ['#FFFFFF', '#F8FAFC', '#EFF6FF', '#FEFCE8', '#FFFBEB', '#F0FDF4', '#FEF2F2', '#F3F4F6'];

  return (
    <div
      data-testid="word-borders-shading-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] bg-white border border-[#C8C6C4] rounded-sm shadow-2xl overflow-hidden text-xs text-[#323130]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Square className="w-4 h-4" />
            <span>Borders and Shading</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#F3F2F1] border-b border-[#E1DFDD] px-4 pt-2 flex items-center gap-1">
          {(
            [
              ['borders', 'Block Borders'],
              ['page-border', 'Page Border'],
              ['shading', 'Shading'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'border-[#185ABD] text-[#185ABD] bg-white'
                  : 'border-transparent text-[#605E5C] hover:text-[#323130]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4">
          {tab === 'borders' && (
            selectedBlock ? (
              <div className="space-y-3">
                <div className="text-[11px] text-[#605E5C]">
                  Selected Element: <strong className="text-[#323130]">{selectedBlock.title || selectedBlock.kind}</strong>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">Border Style</label>
                    <select
                      value={selectedBlock.borderStyle || 'single'}
                      onChange={(e) =>
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          borderStyle: e.target.value as WordBorderStyle,
                        }))
                      }
                      className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs bg-white"
                    >
                      <option value="none">None</option>
                      <option value="single">Single Line</option>
                      <option value="thick">Thick Line</option>
                      <option value="dashed">Dashed Line</option>
                      <option value="double">Double Line</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">Line Width (px)</label>
                    <input
                      type="number"
                      min={0}
                      max={8}
                      value={selectedBlock.borderWidthPx ?? 1}
                      onChange={(e) =>
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          borderWidthPx: Math.max(0, Math.min(8, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">Border Color</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {swatchColors.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdateSelectedBlock((b) => ({ ...b, borderColor: hex }))}
                        className={`w-6 h-6 rounded-xs border cursor-pointer ${
                          selectedBlock.borderColor === hex ? 'ring-2 ring-[#185ABD] border-white' : 'border-[#C8C6C4]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 border border-[#E1DFDD] bg-[#FAF9F8] rounded-xs text-[#605E5C]">
                Select any text box, banner, shape, or custom table on the page to customize its individual block borders, or switch to the <strong>Page Border</strong> tab to style the document page frame.
              </div>
            )
          )}

          {tab === 'page-border' && (
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">Page Border Art / Preset</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['none', 'None (Clean Page)'],
                      ['modern-minimal', 'Box — Crisp Hairline Frame'],
                      ['classic-double', 'Double-Line Academic Frame'],
                      ['certificate-gold', 'Certificate Gold Ornamental'],
                      ['royal-corner', 'Royal Institutional Corner Frame'],
                    ] as const
                  ).map(([presetId, label]) => (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            pageBorderPreset: presetId,
                            pageBorderStyle: presetId === 'none' ? 'none' : presetId === 'classic-double' ? 'double' : 'single',
                          },
                        }))
                      }
                      className={`p-2 text-left border rounded-xs cursor-pointer ${
                        (ps.pageBorderPreset || 'none') === presetId
                          ? 'border-[#185ABD] bg-[#EDF3FC] text-[#185ABD] font-semibold'
                          : 'border-[#C8C6C4] bg-white hover:bg-[#F3F2F1]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">Page Border Color</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {swatchColors.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: { ...prev.pageSetup, pageBorderColor: hex },
                        }))
                      }
                      className={`w-6 h-6 rounded-xs border cursor-pointer ${
                        (ps.pageBorderColor || '#1E3A8A') === hex
                          ? 'ring-2 ring-[#185ABD] border-white'
                          : 'border-[#C8C6C4]'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'shading' && (
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-[#605E5C]">
                {selectedBlock
                  ? `Fill Shading for "${selectedBlock.title || selectedBlock.kind}"`
                  : 'Page Paper Background Shading'}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {fillSwatches.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      if (selectedBlock) {
                        onUpdateSelectedBlock((b) => ({
                          ...b,
                          backgroundColor: hex,
                          backgroundGradient: undefined,
                        }));
                      } else {
                        onUpdateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            pageBackgroundTint: hex,
                            pageBackgroundGradient: undefined,
                          },
                        }));
                      }
                    }}
                    className="w-7 h-7 rounded-xs border border-[#C8C6C4] cursor-pointer hover:ring-2 hover:ring-[#185ABD]"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
              {selectedBlock && (
                <label className="flex items-center justify-between border border-[#E1DFDD] rounded-xs px-3 py-2 bg-[#FAF9F8]">
                  <span className="font-medium">Inner Padding Density</span>
                  <select
                    value={selectedBlock.paddingSize || 'normal'}
                    onChange={(e) =>
                      onUpdateSelectedBlock((b) => ({
                        ...b,
                        paddingSize: e.target.value as 'compact' | 'normal' | 'spacious',
                      }))
                    }
                    className="h-7 px-2 border border-[#C8C6C4] bg-white rounded-xs"
                  >
                    <option value="compact">Compact</option>
                    <option value="normal">Normal</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="flex items-center justify-end pt-3 border-t border-[#E1DFDD]">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. Proofing: Spelling & Grammar, Academic Thesaurus & Bilingual Translator
// ============================================================================

export interface WordProofingAndTranslateModalProps {
  open: boolean;
  initialTab: 'spelling' | 'thesaurus' | 'translate';
  onClose: () => void;
  template: ReportCardTemplateConfig;
  onApplySpellingFix: (issue: WordSpellIssue, replacement: string) => void;
  onInsertPhraseToDocument: (text: string, label?: string) => void;
}

export function WordProofingAndTranslateModal({
  open,
  initialTab,
  onClose,
  template,
  onApplySpellingFix,
  onInsertPhraseToDocument,
}: WordProofingAndTranslateModalProps) {
  const [tabOverride, setTabOverride] = useState<'spelling' | 'thesaurus' | 'translate' | null>(null);
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dictCategory, setDictCategory] = useState<string>('All');
  const [insertedToast, setInsertedToast] = useState<string | null>(null);

  const tab = tabOverride ?? initialTab;

  const issues = useMemo(
    () =>
      open
        ? scanTemplateForSpellingAndGrammar(template).filter((i) => !ignoredIds.includes(i.id))
        : [],
    [open, template, ignoredIds]
  );

  const filteredThesaurus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ACADEMIC_THESAURUS_ENTRIES;
    return ACADEMIC_THESAURUS_ENTRIES.filter(
      (e) =>
        e.word.toLowerCase().includes(q) ||
        e.synonyms.some((s) => s.toLowerCase().includes(q)) ||
        e.sampleRemark.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const filteredDictionary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BILINGUAL_REPORT_CARD_DICTIONARY.filter((row) => {
      if (dictCategory !== 'All' && row.category !== dictCategory) return false;
      if (!q) return true;
      return (
        row.english.toLowerCase().includes(q) ||
        row.marathi.toLowerCase().includes(q) ||
        row.hindi.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, dictCategory]);

  const handleCloseModal = () => {
    setTabOverride(null);
    setSearchQuery('');
    setInsertedToast(null);
    onClose();
  };

  if (!open) return null;

  const triggerInsert = (text: string, label?: string) => {
    onInsertPhraseToDocument(text, label);
    setInsertedToast(`Inserted "${text.slice(0, 38)}"`);
  };

  return (
    <div
      data-testid="word-proofing-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={handleCloseModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[760px] max-h-[85vh] bg-white border border-[#C8C6C4] rounded-sm shadow-2xl overflow-hidden flex flex-col text-xs text-[#323130]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-semibold">
            <SpellCheck className="w-4 h-4" />
            <span>Editor · Proofing, Thesaurus &amp; English–Marathi–Hindi Translator</span>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#F3F2F1] border-b border-[#E1DFDD] px-4 pt-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTabOverride('spelling')}
              className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'spelling'
                  ? 'border-[#185ABD] text-[#185ABD] bg-white'
                  : 'border-transparent text-[#605E5C] hover:text-[#323130]'
              }`}
            >
              <SpellCheck className="w-3.5 h-3.5" />
              Spelling &amp; Grammar ({issues.length})
            </button>
            <button
              type="button"
              onClick={() => setTabOverride('thesaurus')}
              className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'thesaurus'
                  ? 'border-[#185ABD] text-[#185ABD] bg-white'
                  : 'border-transparent text-[#605E5C] hover:text-[#323130]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Academic Thesaurus
            </button>
            <button
              type="button"
              onClick={() => setTabOverride('translate')}
              className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'translate'
                  ? 'border-[#185ABD] text-[#185ABD] bg-white'
                  : 'border-transparent text-[#605E5C] hover:text-[#323130]'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              English ↔ Marathi ↔ Hindi
            </button>
          </div>
          {insertedToast && (
            <span className="text-[11px] font-medium text-[#107C10] truncate max-w-[220px]">
              {insertedToast}
            </span>
          )}
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {tab === 'spelling' && (
            issues.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-[#E1DFDD] rounded-xs bg-[#FAF9F8]">
                <CheckCircle2 className="w-8 h-8 text-[#107C10] mx-auto" />
                <div className="font-semibold text-sm text-[#323130]">
                  Spelling and grammar check is complete
                </div>
                <div className="text-[#605E5C]">
                  No misspellings, repeated words, or spacing issues detected across headers, paragraphs, or tables.
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="p-3 border border-[#E1DFDD] rounded-xs bg-[#FAF9F8] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[11px] text-[#605E5C]">
                        <span className="font-semibold uppercase text-[#C4314B]">{issue.kind}</span>
                        <span>·</span>
                        <span>{issue.locationLabel}</span>
                      </div>
                      <div className="text-xs text-[#323130]">
                        Found <strong className="text-[#C4314B] underline decoration-wavy">{issue.foundText}</strong> — {issue.explanation}
                      </div>
                      <div className="text-[11px] text-[#605E5C] italic truncate">
                        “{issue.contextSnippet}”
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {issue.suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => onApplySpellingFix(issue, sug)}
                          className="h-7 px-2.5 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          Change to “{sug}”
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setIgnoredIds((prev) => [...prev, issue.id])}
                        className="h-7 px-2.5 border border-[#C8C6C4] bg-white hover:bg-[#F3F2F1] rounded-xs cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Ignore
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'thesaurus' && (
            <div className="space-y-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search academic word or remark (e.g., excellent, diligent, leadership, improved)..."
                className="w-full h-8 px-3 border border-[#C8C6C4] rounded-xs bg-white"
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredThesaurus.map((entry) => (
                  <div
                    key={entry.word}
                    className="p-3 border border-[#E1DFDD] rounded-xs bg-[#FAF9F8] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm text-[#185ABD] capitalize">{entry.word}</span>
                        <span className="text-[11px] text-[#605E5C] ml-1.5">{entry.partOfSpeech}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerInsert(entry.sampleRemark, `Remark: ${entry.word}`)}
                        className="h-6 px-2 border border-[#185ABD] text-[#185ABD] hover:bg-[#EDF3FC] rounded-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Insert Remark
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {entry.synonyms.map((syn) => (
                        <button
                          key={syn}
                          type="button"
                          onClick={() => triggerInsert(syn)}
                          className="px-2 py-0.5 border border-[#D2D0CE] bg-white hover:border-[#185ABD] hover:text-[#185ABD] rounded-xs text-[11px] cursor-pointer"
                          title="Click to insert synonym into active block"
                        >
                          {syn}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-[#605E5C] leading-relaxed">
                      {entry.sampleRemark}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'translate' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search English, Marathi (मराठी) or Hindi (हिन्दी) school term..."
                  className="flex-1 min-w-[220px] h-8 px-3 border border-[#C8C6C4] rounded-xs bg-white"
                />
                <div className="flex items-center gap-1">
                  {['All', 'Header', 'Student Info', 'Marks & Grades', 'Remarks & Status', 'Signatures'].map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setDictCategory(cat)}
                        className={`h-7 px-2.5 border rounded-xs cursor-pointer whitespace-nowrap shrink-0 ${
                          dictCategory === cat
                            ? 'border-[#185ABD] bg-[#EDF3FC] text-[#185ABD] font-semibold'
                            : 'border-[#C8C6C4] bg-white hover:bg-[#F3F2F1]'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="border border-[#E1DFDD] rounded-xs overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#F3F2F1] border-b border-[#E1DFDD] text-[11px] text-[#605E5C]">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">English</th>
                      <th className="py-2 px-2.5 font-semibold">Marathi (मराठी)</th>
                      <th className="py-2 px-2.5 font-semibold">Hindi (हिन्दी)</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Insert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDECEA]">
                    {filteredDictionary.map((row) => (
                      <tr key={row.english} className="hover:bg-[#FAF9F8]">
                        <td className="py-2 px-2.5 font-medium">{row.english}</td>
                        <td className="py-2 px-2.5">{row.marathi}</td>
                        <td className="py-2 px-2.5">{row.hindi}</td>
                        <td className="py-2 px-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => triggerInsert(row.marathi, row.english)}
                              className="h-6 px-2 border border-[#C8C6C4] bg-white hover:border-[#185ABD] hover:text-[#185ABD] rounded-xs cursor-pointer"
                            >
                              + मराठी
                            </button>
                            <button
                              type="button"
                              onClick={() => triggerInsert(row.hindi, row.english)}
                              className="h-6 px-2 border border-[#C8C6C4] bg-white hover:border-[#185ABD] hover:text-[#185ABD] rounded-xs cursor-pointer"
                            >
                              + हिन्दी
                            </button>
                            <button
                              type="button"
                              onClick={() => triggerInsert(`${row.english} / ${row.marathi}`, row.english)}
                              className="h-6 px-2 bg-[#EDF3FC] border border-[#185ABD] text-[#185ABD] rounded-xs font-semibold cursor-pointer"
                            >
                              + Both
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. Insert Hyperlink (Ctrl+K) & Mail Merge If...Then...Else Rule Modal
// ============================================================================

export interface WordHyperlinkAndRuleModalProps {
  open: boolean;
  initialTab: 'hyperlink' | 'rule';
  onClose: () => void;
  previewResult: ComputedStudentResult | null;
  onInsertHyperlink: (displayText: string, url: string) => void;
  onInsertMailMergeRule: (title: string, rule: WordMailMergeRule) => void;
}

export function WordHyperlinkAndRuleModal({
  open,
  initialTab,
  onClose,
  previewResult,
  onInsertHyperlink,
  onInsertMailMergeRule,
}: WordHyperlinkAndRuleModalProps) {
  const [tabOverride, setTabOverride] = useState<'hyperlink' | 'rule' | null>(null);
  const tab = tabOverride ?? initialTab;

  // Hyperlink form state
  const [linkText, setLinkText] = useState('Verify Official SVA Result Online');
  const [linkUrl, setLinkUrl] = useState('https://saraswatividyaacademy.edu.in/verify');

  // Mail Merge If...Then...Else form state
  const [ruleTitle, setRuleTitle] = useState('Conditional Academic Commendation');
  const [field, setField] = useState<WordMailMergeRule['field']>('percentage');
  const [operator, setOperator] = useState<WordMailMergeRule['operator']>('gte');
  const [compareValue, setCompareValue] = useState('85');
  const [trueText, setTrueText] = useState(
    'Distinction Honors: {{Student_Name}} achieved an outstanding {{Percentage}} (Grade {{Grade}}).'
  );
  const [falseText, setFalseText] = useState(
    '{{Student_Name}} achieved {{Percentage}} (Grade {{Grade}}) and is encouraged to aim higher next term.'
  );

  const handleCloseModal = () => {
    setTabOverride(null);
    onClose();
  };

  if (!open) return null;

  const liveRule: WordMailMergeRule = {
    field,
    operator,
    compareValue,
    trueText,
    falseText,
  };
  const liveEvaluatedText = evaluateMailMergeRule(liveRule, previewResult);

  return (
    <div
      data-testid="word-hyperlink-rule-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={handleCloseModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] bg-white border border-[#C8C6C4] rounded-sm shadow-2xl overflow-hidden text-xs text-[#323130]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            {tab === 'hyperlink' ? <Link2 className="w-4 h-4" /> : <Wand2 className="w-4 h-4" />}
            <span>{tab === 'hyperlink' ? 'Insert Hyperlink (Ctrl+K)' : 'Mail Merge Rule · If...Then...Else'}</span>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#F3F2F1] border-b border-[#E1DFDD] px-4 pt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTabOverride('hyperlink')}
            className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'hyperlink'
                ? 'border-[#185ABD] text-[#185ABD] bg-white'
                : 'border-transparent text-[#605E5C] hover:text-[#323130]'
            }`}
          >
            Insert Hyperlink
          </button>
          <button
            type="button"
            onClick={() => setTabOverride('rule')}
            className={`px-3 py-1.5 font-semibold border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'rule'
                ? 'border-[#185ABD] text-[#185ABD] bg-white'
                : 'border-transparent text-[#605E5C] hover:text-[#323130]'
            }`}
          >
            Mail Merge If...Then...Else Rule
          </button>
        </div>

        <div className="p-4 space-y-3">
          {tab === 'hyperlink' ? (
            <>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#605E5C]">Text to display</label>
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  className="w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#605E5C]">Address (URL, mailto:, or #bookmark)</label>
                <input
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://... or mailto:principal@sva.edu.in"
                  className="w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs bg-white font-mono text-[11px]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E1DFDD]">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="h-7 px-3 border border-[#C8C6C4] bg-white hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!linkText.trim() || !/^(https?:\/\/|mailto:|#)/i.test(linkUrl.trim())) return;
                    onInsertHyperlink(linkText.trim(), linkUrl.trim());
                    handleCloseModal();
                  }}
                  className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer"
                >
                  Insert Hyperlink
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#605E5C]">Rule Block Heading</label>
                <input
                  type="text"
                  value={ruleTitle}
                  onChange={(e) => setRuleTitle(e.target.value)}
                  className="w-full h-8 px-2.5 border border-[#C8C6C4] rounded-xs bg-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">Field Name</label>
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value as WordMailMergeRule['field'])}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs bg-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="grade">Final Grade</option>
                    <option value="status">Result Status (PASS/FAIL)</option>
                    <option value="house">Student House</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">Comparison</label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value as WordMailMergeRule['operator'])}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs bg-white"
                  >
                    <option value="gte">Greater than or equal (≥)</option>
                    <option value="lte">Less than or equal (≤)</option>
                    <option value="eq">Equal to (=)</option>
                    <option value="neq">Not equal to (≠)</option>
                    <option value="contains">Contains</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">Compare To</label>
                  <input
                    type="text"
                    value={compareValue}
                    onChange={(e) => setCompareValue(e.target.value)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs bg-white tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#605E5C]">Insert this text if condition is TRUE</label>
                <textarea
                  rows={2}
                  value={trueText}
                  onChange={(e) => setTrueText(e.target.value)}
                  className="w-full p-2 border border-[#C8C6C4] rounded-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#605E5C]">Otherwise insert this text (ELSE)</label>
                <textarea
                  rows={2}
                  value={falseText}
                  onChange={(e) => setFalseText(e.target.value)}
                  className="w-full p-2 border border-[#C8C6C4] rounded-xs bg-white"
                />
              </div>

              <div className="p-2.5 border border-[#E1DFDD] bg-[#FAF9F8] rounded-xs">
                <div className="text-[10px] font-semibold text-[#605E5C] mb-1">
                  Live Preview for {previewResult?.student?.name || 'Current Student'} ({previewResult ? `${previewResult.percentage.toFixed(1)}% · ${previewResult.grade}` : 'Sample'})
                </div>
                <div className="text-xs text-[#185ABD] font-medium">{liveEvaluatedText}</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E1DFDD]">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="h-7 px-3 border border-[#C8C6C4] bg-white hover:bg-[#F3F2F1] rounded-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onInsertMailMergeRule(ruleTitle.trim() || 'Conditional Rule', liveRule);
                    handleCloseModal();
                  }}
                  className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer"
                >
                  Insert Live Rule Block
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
// 5. Review -> Compare Against Official SVA Baseline Modal
// ============================================================================

export interface WordCompareBaselineModalProps {
  open: boolean;
  onClose: () => void;
  template: ReportCardTemplateConfig;
  onUpdateDraft: (updater: (prev: ReportCardTemplateConfig) => ReportCardTemplateConfig) => void;
}

export function WordCompareBaselineModal({
  open,
  onClose,
  template,
  onUpdateDraft,
}: WordCompareBaselineModalProps) {
  const diffs = useMemo(
    () => (open ? compareTemplateAgainstOfficialBaseline(template) : []),
    [open, template]
  );

  if (!open) return null;

  const restoreSection = (item: WordBaselineDiffItem) => {
    const baseline = createOfficialSvaReportCardTemplate();
    onUpdateDraft((prev) => {
      if (item.sectionKey === 'pageSetup') {
        return {
          ...prev,
          pageSetup: {
            ...prev.pageSetup,
            paperSize: baseline.pageSetup.paperSize,
            orientation: baseline.pageSetup.orientation,
            margins: baseline.pageSetup.margins,
          },
        };
      }
      if (item.sectionKey === 'typography') {
        return { ...prev, typography: { ...baseline.typography } };
      }
      if (item.sectionKey === 'schoolHeader') {
        return { ...prev, schoolHeader: { ...baseline.schoolHeader } };
      }
      if (item.sectionKey === 'titleBlock') {
        return { ...prev, titleBlock: { ...baseline.titleBlock } };
      }
      if (item.sectionKey === 'subjectsTable') {
        return {
          ...prev,
          subjectsTable: {
            ...prev.subjectsTable,
            headerShading: baseline.subjectsTable.headerShading,
            borderStyle: baseline.subjectsTable.borderStyle,
          },
        };
      }
      return prev;
    });
  };

  return (
    <div
      data-testid="word-compare-baseline-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[82vh] bg-white border border-[#C8C6C4] rounded-sm shadow-2xl overflow-hidden flex flex-col text-xs text-[#323130]"
      >
        <div className="bg-[#185ABD] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-semibold">
            <GitCompare className="w-4 h-4" />
            <span>Compare Document · Active Draft vs. Official SVA Baseline</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          <div className="flex items-center justify-between text-[11px] text-[#605E5C]">
            <span>
              Comparing <strong className="text-[#323130]">{template.name}</strong> against Official SVA Report Card Baseline
            </span>
            <span className="tabular-nums font-semibold text-[#185ABD]">
              {diffs.length} difference{diffs.length === 1 ? '' : 's'}
            </span>
          </div>

          {diffs.length === 0 ? (
            <div className="py-10 text-center border border-[#E1DFDD] bg-[#FAF9F8] rounded-xs space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[#107C10] mx-auto" />
              <div className="font-semibold text-sm">Matches Official SVA Baseline</div>
              <div className="text-[#605E5C]">
                All core layout, typography, header, and marks table settings match the official SVA standard.
              </div>
            </div>
          ) : (
            <div className="border border-[#E1DFDD] rounded-xs overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F3F2F1] border-b border-[#E1DFDD] text-[11px] text-[#605E5C]">
                  <tr>
                    <th className="py-2 px-2.5 font-semibold">Section</th>
                    <th className="py-2 px-2.5 font-semibold">Official Baseline</th>
                    <th className="py-2 px-2.5 font-semibold">Current Draft</th>
                    <th className="py-2 px-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDECEA]">
                  {diffs.map((item) => (
                    <tr key={item.id} className="hover:bg-[#FAF9F8]">
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-[#323130]">{item.sectionLabel}</div>
                        <div className="text-[11px] text-[#605E5C]">{item.fieldLabel}</div>
                      </td>
                      <td className="py-2 px-2.5 text-[#605E5C] tabular-nums">{item.baselineValue}</td>
                      <td className="py-2 px-2.5 font-medium text-[#185ABD] tabular-nums">{item.currentValue}</td>
                      <td className="py-2 px-2.5 text-right">
                        {item.sectionKey !== 'customBlocks' && (
                          <button
                            type="button"
                            onClick={() => restoreSection(item)}
                            className="h-6 px-2 border border-[#C8C6C4] bg-white hover:border-[#185ABD] hover:text-[#185ABD] rounded-xs cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#FAF9F8] border-t border-[#E1DFDD] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer"
          >
            Close Compare
          </button>
        </div>
      </div>
    </div>
  );
}
