'use client';

import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  BookOpen,
  BringToFront,
  Calculator,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Highlighter,
  Image as ImageIcon,
  Italic,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Printer,
  Replace,
  RotateCcw,
  Save,
  Scissors,
  Search,
  SendToBack,
  Sigma,
  Sparkles,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteTemplateSnapshot,
  loadTemplateSnapshots,
  saveTemplateSnapshot,
  type WordVersionSnapshot,
} from '@/lib/word-authoring-extras';
import {
  SVA_INSTITUTIONAL_STARTERS,
  type SvaDocumentStarterId,
} from '@/lib/word-final-parity';
import {
  MARATHI_PHONETIC_EXAMPLES,
  transliterateRomanToDevanagari,
} from '@/lib/word-advanced-tools';
import {
  CURATED_GOOGLE_WEBFONTS,
  type CanvaWordStarterPresetId,
  type CuratedFontCategory,
  type ReportCardTemplateConfig,
  type WordBlockTextAlignment,
  type WordCustomElementBlock,
  type WordTextWrapMode,
} from '@/lib/report-card-template';
import {
  computeDetailedWordStats,
  DEVANAGARI_AKSHAR_PALETTE,
  MARATHI_HINDI_SCHOOL_PHRASES,
  WORD_EQUATION_TEMPLATES,
  WORD_SMARTART_TEMPLATES,
  type WordChartConfig,
  type WordChartType,
  type WordDocumentComment,
  type WordSmartArtConfig,
  type WordSmartArtLayout,
  type WordSmartArtNode,
  type WordTrackedRevision,
} from '@/lib/studio-pro-engine';
import {
  WordChartSvgRender,
  WordSmartArtRender,
  type WordChartSeriesItem,
} from '@/components/CanvaVisualElements';
import {
  countTemplateWords,
  findAndReplaceInTemplate,
  WORD_WRAP_OPTIONS,
  type WordTemplateMatchResult,
} from '@/lib/word-overlay-utils';

export {
  countTemplateWords,
  findAndReplaceInTemplate,
  WORD_WRAP_OPTIONS,
  type WordTemplateMatchResult,
};

/* ============================================================================
   1. MICROSOFT WORD DESKTOP FILE BACKSTAGE VIEW
   ============================================================================ */

export interface WordFileBackstageProps {
  open: boolean;
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  allTemplates: ReportCardTemplateConfig[];
  selectedExam: string;
  wordCount: number;
  printReadiness: {
    status: 'optimal' | 'tight' | 'overflow';
    fillPercent: number;
    summary: string;
  };
  starterPresets: Array<{
    id: CanvaWordStarterPresetId;
    name: string;
    subtitle: string;
    accentColor: string;
    layoutBadge: string;
  }>;
  onRenameTemplate: (name: string) => void;
  onSelectTemplate: (id: string) => void;
  onCreateBlankDocument: () => void;
  onCreateOfficialTemplate: (variant: 'pt' | 'sa') => void;
  onCreateFromStarterPreset: (presetId: CanvaWordStarterPresetId) => void;
  onCreateInstitutionalStarter?: (starterId: SvaDocumentStarterId) => void;
  onSaveAndAssign: () => void;
  onDuplicateTemplate: () => void;
  onResetCurrentTemplate: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
  onExportDocx?: () => void;
  onExportBatchClassDocx?: () => void;
  onExportHtml?: () => void;
  onImportDocxClick?: () => void;
  onTogglePrintMarkup?: (enabled: boolean) => void;
  onVectorPrint: () => void;
  onDownloadSinglePdf: () => void;
  onDownloadClassPdf: () => void;
  onDownloadSchoolPdf: () => void;
  onRestoreTemplateSnapshot?: (snapshot: ReportCardTemplateConfig) => void;
  onExitDesigner: () => void;
}

type BackstageSection = 'home' | 'info' | 'print' | 'export';

export function WordFileBackstageModal({
  open,
  onClose,
  draftTemplate,
  allTemplates,
  selectedExam,
  wordCount,
  printReadiness,
  starterPresets,
  onRenameTemplate,
  onSelectTemplate,
  onCreateBlankDocument,
  onCreateOfficialTemplate,
  onCreateFromStarterPreset,
  onCreateInstitutionalStarter,
  onSaveAndAssign,
  onDuplicateTemplate,
  onResetCurrentTemplate,
  onExportJson,
  onImportJsonClick,
  onExportDocx,
  onExportBatchClassDocx,
  onExportHtml,
  onImportDocxClick,
  onTogglePrintMarkup,
  onVectorPrint,
  onDownloadSinglePdf,
  onDownloadClassPdf,
  onDownloadSchoolPdf,
  onRestoreTemplateSnapshot,
  onExitDesigner,
}: WordFileBackstageProps) {
  const [section, setSection] = useState<BackstageSection>('home');
  const [snapshotNote, setSnapshotNote] = useState<string>('');
  const [snapshotVersion, setSnapshotVersion] = useState<number>(0);

  const snapshots: WordVersionSnapshot[] = useMemo(() => {
    void snapshotVersion;
    if (!open) return [];
    return loadTemplateSnapshots(draftTemplate.id);
  }, [open, draftTemplate.id, snapshotVersion]);

  if (!open) return null;

  const totalPages =
    (draftTemplate.pageSetup.showPage2GradingAndSignatures ? 2 : 1) +
    (draftTemplate.pageSetup.extraPages?.length || 0);

  return (
    <div
      data-testid="word-file-backstage"
      className="fixed inset-0 z-50 flex bg-[#FAF9F8] text-[#323130] select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Microsoft Word File Backstage"
    >
      {/* Left Microsoft Word Blue Sidebar */}
      <aside className="w-[210px] shrink-0 bg-[#185ABD] text-white flex flex-col py-3">
        <div className="px-4 pb-4">
          <button
            type="button"
            data-testid="backstage-close-btn"
            onClick={onClose}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-white/50 hover:bg-white/15 cursor-pointer transition-colors"
            title="Back to Document (Esc)"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 flex flex-col text-[13px]">
          {(
            [
              { id: 'home', label: 'Home & New', icon: FilePlus2 },
              { id: 'info', label: 'Info', icon: FileText },
              { id: 'print', label: 'Print & PDF', icon: Printer },
              { id: 'export', label: 'Manage & JSON', icon: FolderOpen },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-3 px-5 py-2.5 text-left cursor-pointer transition-colors ${
                  active ? 'bg-[#104A9E] font-semibold' : 'hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 opacity-90" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="my-2 mx-4 border-t border-white/20" />

          <button
            type="button"
            onClick={() => {
              onSaveAndAssign();
              onClose();
            }}
            className="flex items-center gap-3 px-5 py-2.5 text-left hover:bg-white/10 cursor-pointer"
          >
            <Save className="w-4 h-4 opacity-90" />
            <span>Save &amp; Use ({selectedExam})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicateTemplate();
              onClose();
            }}
            className="flex items-center gap-3 px-5 py-2.5 text-left hover:bg-white/10 cursor-pointer"
          >
            <Copy className="w-4 h-4 opacity-90" />
            <span>Save a Copy</span>
          </button>

          <div className="mt-auto pt-4 border-t border-white/20 mx-4" />
          <button
            type="button"
            onClick={onExitDesigner}
            className="flex items-center gap-3 px-5 py-2.5 text-left hover:bg-white/10 cursor-pointer text-white/90"
          >
            <X className="w-4 h-4" />
            <span>Close Designer</span>
          </button>
        </nav>
      </aside>

      {/* Right Backstage Workspace */}
      <main className="flex-1 overflow-y-auto p-8 bg-white">
        {section === 'home' && (
          <div className="max-w-5xl space-y-8">
            <div>
              <h2 className="text-2xl font-light text-[#323130] mb-4">New Report Card Document</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    onCreateBlankDocument();
                    onClose();
                  }}
                  className="group text-left border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs p-3.5 cursor-pointer transition-colors"
                >
                  <div className="h-24 border border-dashed border-[#C8C6C4] bg-[#FAF9F8] flex items-center justify-center mb-2.5">
                    <FilePlus2 className="w-7 h-7 text-[#185ABD]" />
                  </div>
                  <div className="text-xs font-semibold text-[#323130] group-hover:text-[#185ABD]">
                    Blank Document
                  </div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">Clean empty A4 Word sheet</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onCreateOfficialTemplate('pt');
                    onClose();
                  }}
                  className="group text-left border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs p-3.5 cursor-pointer transition-colors"
                >
                  <div className="h-24 border border-[#1E3A8A]/30 bg-blue-50/40 flex flex-col items-center justify-center mb-2.5 px-2 text-center">
                    <span className="text-[11px] font-bold text-[#1E3A8A]">OFFICIAL SVA</span>
                    <span className="text-[10px] text-[#605E5C]">Periodic Test (PT)</span>
                  </div>
                  <div className="text-xs font-semibold text-[#323130] group-hover:text-[#185ABD]">
                    Official SVA PT Format
                  </div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">Standard 2-page CBSE layout</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onCreateOfficialTemplate('sa');
                    onClose();
                  }}
                  className="group text-left border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs p-3.5 cursor-pointer transition-colors"
                >
                  <div className="h-24 border border-[#1E3A8A]/30 bg-slate-50 flex flex-col items-center justify-center mb-2.5 px-2 text-center">
                    <span className="text-[11px] font-bold text-[#1E3A8A]">OFFICIAL SVA</span>
                    <span className="text-[10px] text-[#605E5C]">Summative (SA)</span>
                  </div>
                  <div className="text-xs font-semibold text-[#323130] group-hover:text-[#185ABD]">
                    Official SVA SA Format
                  </div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">Full Term Breakdown layout</div>
                </button>

                {starterPresets.slice(0, 5).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onCreateFromStarterPreset(preset.id);
                      onClose();
                    }}
                    className="group text-left border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs p-3.5 cursor-pointer transition-colors"
                  >
                    <div
                      className="h-24 border border-[#E1DFDD] flex flex-col justify-between p-2.5 mb-2.5 bg-[#FAF9F8]"
                      style={{ borderTopWidth: 4, borderTopColor: preset.accentColor }}
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#605E5C]">
                        {preset.layoutBadge}
                      </span>
                      <div className="space-y-1">
                        <div className="h-1.5 w-3/4 bg-[#C8C6C4]" />
                        <div className="h-1.5 w-1/2 bg-[#E1DFDD]" />
                      </div>
                    </div>
                    <div className="text-xs font-semibold text-[#323130] group-hover:text-[#185ABD] truncate">
                      {preset.name}
                    </div>
                    <div className="text-[11px] text-[#605E5C] mt-0.5 line-clamp-1">{preset.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {onCreateInstitutionalStarter && (
              <div>
                <h3 className="text-base font-semibold text-[#323130] mb-3">
                  SVA Institutional Documents (Bilingual, Certificates, Question Papers &amp; Circulars)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {SVA_INSTITUTIONAL_STARTERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      data-testid={`backstage-starter-${st.id}`}
                      onClick={() => {
                        onCreateInstitutionalStarter(st.id);
                        onClose();
                      }}
                      className="group text-left border border-[#D2D0CE] hover:border-[#185ABD] bg-[#FAF9F8] hover:bg-white rounded-xs p-3.5 cursor-pointer transition-colors"
                    >
                      <div className="text-[10.5px] font-semibold text-[#185ABD] mb-1">
                        {st.badge}
                      </div>
                      <div className="text-xs font-semibold text-[#201F1E] group-hover:text-[#185ABD]">
                        {st.title}
                      </div>
                      <div className="text-[11px] text-[#605E5C] mt-1">{st.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-base font-semibold text-[#323130] mb-3">Saved Report Card Templates</h3>
              <div className="border border-[#E1DFDD] divide-y divide-[#EDEBE9]">
                {allTemplates.map((tpl) => {
                  const isActive = tpl.id === draftTemplate.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onSelectTemplate(tpl.id);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-left cursor-pointer transition-colors ${
                        isActive ? 'bg-[#EFF6FC]' : 'hover:bg-[#FAF9F8]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="w-4 h-4 text-[#185ABD] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#323130] truncate">{tpl.name}</div>
                          <div className="text-[11px] text-[#605E5C]">
                            {(tpl.pageSetup.paperSize || 'A4').toUpperCase()} · {tpl.pageSetup.orientation}
                          </div>
                        </div>
                      </div>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#185ABD]">
                          <Check className="w-3.5 h-3.5" /> Open
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {section === 'info' && (
          <div className="max-w-2xl space-y-6">
            <h2 className="text-2xl font-light text-[#323130]">Document Info &amp; Properties</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#605E5C] mb-1">
                  Template Document Title
                </label>
                <input
                  type="text"
                  data-testid="backstage-info-title-input"
                  value={draftTemplate.name}
                  onChange={(e) => onRenameTemplate(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-[#C8C6C4] focus:border-[#185ABD] focus:outline-none rounded-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#605E5C] mb-1">
                  Author / Examination Cell
                </label>
                <input
                  type="text"
                  data-testid="backstage-info-author-input"
                  defaultValue="Saraswati Vidya Academy Examination Cell"
                  className="w-full h-9 px-3 text-sm border border-[#C8C6C4] focus:border-[#185ABD] focus:outline-none rounded-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#605E5C] mb-1">
                  School Affiliation &amp; Board Code
                </label>
                <input
                  type="text"
                  readOnly
                  value={draftTemplate.schoolHeader.affiliationLine || 'CBSE Affiliation No. 1131426'}
                  className="w-full h-9 px-3 text-xs bg-[#FAF9F8] text-[#323130] border border-[#E1DFDD] rounded-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#605E5C] mb-1">
                  Protection &amp; Track Changes Status
                </label>
                <div className="h-9 px-3 flex items-center justify-between text-xs bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs">
                  <span className="font-semibold text-[#323130] capitalize">
                    {draftTemplate.pageSetup.restrictEditingMode || 'Unrestricted'}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-xs text-[10px] font-semibold ${
                      draftTemplate.pageSetup.trackChangesEnabled
                        ? 'bg-red-100 text-red-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {draftTemplate.pageSetup.trackChangesEnabled ? 'Tracking ON' : 'Ready'}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border border-[#E1DFDD] p-4 bg-[#FAF9F8] text-xs">
              <div>
                <div className="text-[#605E5C]">Pages</div>
                <div className="font-semibold text-[#323130] mt-0.5 tabular-nums">{totalPages}</div>
              </div>
              <div>
                <div className="text-[#605E5C]">Words</div>
                <div className="font-semibold text-[#323130] mt-0.5 tabular-nums">{wordCount}</div>
              </div>
              <div>
                <div className="text-[#605E5C]">Paper Size &amp; Orientation</div>
                <div className="font-semibold text-[#323130] mt-0.5 capitalize">
                  {(draftTemplate.pageSetup.paperSize || 'A4').toUpperCase()} · {draftTemplate.pageSetup.orientation}
                </div>
              </div>
              <div>
                <div className="text-[#605E5C]">Active Exam Assignment</div>
                <div className="font-semibold text-[#185ABD] mt-0.5">{selectedExam}</div>
              </div>
              <div className="col-span-2 sm:col-span-4 pt-2 border-t border-[#E1DFDD]">
                <div className="text-[#605E5C]">Print Readiness &amp; Layout Density</div>
                <div className="font-semibold text-[#323130] mt-0.5">
                  ~{printReadiness.fillPercent}% Page Fill — {printReadiness.summary}
                </div>
              </div>
            </div>

            {/* Version History Snapshots */}
            <div className="border border-[#E1DFDD] rounded-xs p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#201F1E]">Version History Snapshots</h3>
                  <p className="text-[11px] text-[#605E5C]">
                    Save named checkpoints of this report card and restore any earlier layout in one click.
                  </p>
                </div>
                <span className="text-[11px] text-[#605E5C] tabular-nums whitespace-nowrap">
                  {snapshots.length} saved
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={snapshotNote}
                  onChange={(e) => setSnapshotNote(e.target.value)}
                  placeholder="Checkpoint label (e.g. Before Term II table edits)"
                  className="flex-1 h-8 px-2.5 text-xs border border-[#C8C6C4] rounded-xs focus:outline-none focus:border-[#185ABD]"
                />
                <button
                  type="button"
                  data-testid="backstage-save-snapshot-btn"
                  onClick={() => {
                    saveTemplateSnapshot(draftTemplate, snapshotNote);
                    setSnapshotNote('');
                    setSnapshotVersion((v) => v + 1);
                  }}
                  className="h-8 px-3 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#104A9E] rounded-xs cursor-pointer whitespace-nowrap"
                >
                  Save Snapshot
                </button>
              </div>

              {snapshots.length === 0 ? (
                <div className="text-xs text-[#605E5C] py-3 text-center border border-dashed border-[#D2D0CE] rounded-xs">
                  No snapshots saved for this template yet.
                </div>
              ) : (
                <div className="divide-y divide-[#EDEBE9] border border-[#E1DFDD] rounded-xs max-h-56 overflow-y-auto">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#FAF9F8]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#201F1E] truncate">{snap.label}</div>
                        <div className="text-[11px] text-[#605E5C] tabular-nums">
                          {snap.savedAtDisplay} · {snap.pageCount} pg · {snap.blockCount} blocks
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onRestoreTemplateSnapshot && (
                          <button
                            type="button"
                            onClick={() => {
                              onRestoreTemplateSnapshot(snap.snapshot);
                              onClose();
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold text-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] border border-[#185ABD]/30 rounded-xs cursor-pointer"
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            deleteTemplateSnapshot(draftTemplate.id, snap.id);
                            setSnapshotVersion((v) => v + 1);
                          }}
                          className="p-1 text-red-600 hover:bg-red-50 rounded-xs cursor-pointer"
                          title="Delete snapshot"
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
        )}

        {section === 'print' && (
          <div className="max-w-3xl space-y-5">
            <h2 className="text-2xl font-light text-[#323130]">Print &amp; PDF Export</h2>
            <p className="text-xs text-[#605E5C]">
              Configure Microsoft Word print settings, duplex mode, page range, and generate vector PDF files for the current student, class, or entire school.
            </p>

            {/* Authentic MS Word Print Settings Panel (Printer, Copies, Page Range, 1-Sided/2-Sided, Collate) */}
            <div
              data-testid="backstage-print-settings-panel"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 border border-[#E1DFDD] bg-[#FAF9F8] rounded-xs text-xs"
            >
              <label className="block">
                <span className="text-[11px] font-semibold text-[#605E5C]">Printer Destination</span>
                <select
                  aria-label="Printer Destination"
                  defaultValue="vector-pdf"
                  className="mt-1 w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                >
                  <option value="vector-pdf">Microsoft Print to PDF (High-DPI Vector)</option>
                  <option value="system-printer">SVA Office Laser Printer (A4/Duplex)</option>
                  <option value="color-inkjet">SVA Color Certificate Printer (300 DPI)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-[#605E5C]">Copies &amp; Collation</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    aria-label="Print Copies"
                    min={1}
                    max={100}
                    defaultValue={1}
                    className="w-16 h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs font-mono tabular-nums"
                  />
                  <select
                    aria-label="Collate Mode"
                    defaultValue="collated"
                    className="flex-1 h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  >
                    <option value="collated">Collated (1,2,3)</option>
                    <option value="uncollated">Uncollated (1,1,1)</option>
                  </select>
                </div>
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-[#605E5C]">Page Range &amp; Duplex</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <select
                    aria-label="Print Page Range"
                    defaultValue="all"
                    className="flex-1 h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  >
                    <option value="all">Print All Pages ({totalPages} pg)</option>
                    <option value="current">Print Current Page</option>
                    <option value="page1">Page 1 Only (Front)</option>
                  </select>
                  <select
                    aria-label="Duplex Sides Mode"
                    defaultValue="two-sided"
                    className="flex-1 h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  >
                    <option value="one-sided">Print One Sided</option>
                    <option value="two-sided">Both Sides (Flip Long Edge)</option>
                  </select>
                </div>
              </label>
            </div>

            {onTogglePrintMarkup && (
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-[#E1DFDD] bg-[#FAF9F8] rounded-xs text-xs text-[#323130] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draftTemplate.pageSetup.printMarkup)}
                  onChange={(e) => onTogglePrintMarkup(e.target.checked)}
                  className="accent-[#185ABD] cursor-pointer"
                />
                <span>Print Markup (Include Comments &amp; Tracked Changes in Print / HTML Export)</span>
              </label>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onVectorPrint();
                }}
                className="flex items-start gap-3 p-4 border border-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] rounded-xs text-left cursor-pointer"
              >
                <Printer className="w-5 h-5 text-[#185ABD] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-[#185ABD]">Print Document (Vector)</div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">
                    High-DPI browser print / Save as PDF matching every font &amp; border
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDownloadSinglePdf();
                }}
                className="flex items-start gap-3 p-4 border border-[#D2D0CE] hover:border-[#185ABD] bg-white hover:bg-[#FAF9F8] rounded-xs text-left cursor-pointer"
              >
                <Download className="w-5 h-5 text-[#185ABD] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-[#323130]">Export Single Student PDF</div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">
                    Download report card PDF for the currently previewed student
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDownloadClassPdf();
                }}
                className="flex items-start gap-3 p-4 border border-[#D2D0CE] hover:border-[#185ABD] bg-white hover:bg-[#FAF9F8] rounded-xs text-left cursor-pointer"
              >
                <FileSpreadsheet className="w-5 h-5 text-[#185ABD] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-[#323130]">Batch Export Whole Class PDF</div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">
                    Generate merged report cards for every student in this class
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDownloadSchoolPdf();
                }}
                className="flex items-start gap-3 p-4 border border-[#D2D0CE] hover:border-[#185ABD] bg-white hover:bg-[#FAF9F8] rounded-xs text-left cursor-pointer"
              >
                <Sparkles className="w-5 h-5 text-[#185ABD] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-[#323130]">Batch Export Whole School PDF</div>
                  <div className="text-[11px] text-[#605E5C] mt-0.5">
                    Generate complete school report card booklet
                  </div>
                </div>
              </button>
            </div>
          </div>
        )}

        {section === 'export' && (
          <div className="max-w-2xl space-y-5">
            <h2 className="text-2xl font-light text-[#323130]">Manage, Word (.docx) &amp; Backup</h2>
            <div className="space-y-3">
              {onExportDocx && (
                <button
                  type="button"
                  data-testid="backstage-export-docx"
                  onClick={() => {
                    onExportDocx();
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 p-3.5 border border-[#185ABD]/40 hover:border-[#185ABD] bg-[#EFF6FC] rounded-xs text-left cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#185ABD]" />
                  <div>
                    <div className="text-xs font-semibold text-[#185ABD]">
                      Export Microsoft Word Document (.doc / .docx compatible)
                    </div>
                    <div className="text-[11px] text-[#605E5C]">
                      Download editable Word document with live student report card tables, fonts, and headers
                    </div>
                  </div>
                </button>
              )}

              {onExportBatchClassDocx && (
                <button
                  type="button"
                  data-testid="backstage-export-batch-docx"
                  onClick={() => {
                    onExportBatchClassDocx();
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 p-3.5 border border-[#D2D0CE] hover:border-[#185ABD] bg-white hover:bg-[#FAF9F8] rounded-xs text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#185ABD]" />
                  <div>
                    <div className="text-xs font-semibold text-[#201F1E]">
                      Batch Export Whole Class Word Booklet (.doc)
                    </div>
                    <div className="text-[11px] text-[#605E5C]">
                      Mail-merge every student in this section into one multi-page editable Word booklet
                    </div>
                  </div>
                </button>
              )}

              {onExportHtml && (
                <button
                  type="button"
                  data-testid="backstage-export-html"
                  onClick={() => {
                    onExportHtml();
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 p-3.5 border border-[#D2D0CE] hover:border-[#185ABD] bg-white hover:bg-[#FAF9F8] rounded-xs text-left cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#185ABD]" />
                  <div>
                    <div className="text-xs font-semibold text-[#201F1E]">
                      Download Standalone Web Page (.html)
                    </div>
                    <div className="text-[11px] text-[#605E5C]">
                      Self-contained printable HTML document with resolved marks, fonts, and optional markup
                    </div>
                  </div>
                </button>
              )}

              {onImportDocxClick && (
                <button
                  type="button"
                  data-testid="backstage-import-docx"
                  onClick={() => {
                    onClose();
                    onImportDocxClick();
                  }}
                  className="w-full flex items-center gap-3 p-3.5 border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs text-left cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-[#185ABD]" />
                  <div>
                    <div className="text-xs font-semibold text-[#323130]">
                      Open / Import Word Document (.docx, .doc, .html, .txt)
                    </div>
                    <div className="text-[11px] text-[#605E5C]">
                      Import paragraphs and tables from an existing Word document onto the page
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onExportJson();
                  onClose();
                }}
                className="w-full flex items-center gap-3 p-3.5 border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs text-left cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#185ABD]" />
                <div>
                  <div className="text-xs font-semibold text-[#323130]">Export Template File (.json)</div>
                  <div className="text-[11px] text-[#605E5C]">Save a backup copy of this report card layout</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onImportJsonClick();
                }}
                className="w-full flex items-center gap-3 p-3.5 border border-[#D2D0CE] hover:border-[#185ABD] bg-white rounded-xs text-left cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#185ABD]" />
                <div>
                  <div className="text-xs font-semibold text-[#323130]">Import Template File (.json)</div>
                  <div className="text-[11px] text-[#605E5C]">Load a previously saved Word report card template</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetCurrentTemplate();
                  onClose();
                }}
                className="w-full flex items-center gap-3 p-3.5 border border-red-200 hover:border-red-400 bg-red-50/40 rounded-xs text-left cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-red-600" />
                <div>
                  <div className="text-xs font-semibold text-red-700">Reset to Official SVA Defaults</div>
                  <div className="text-[11px] text-red-600/80">Restore original margins, fonts, and table geometry</div>
                </div>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/* ============================================================================
   2. MICROSOFT WORD FIND & REPLACE BAR (Ctrl+F / Ctrl+H)
   ============================================================================ */

export interface WordFindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  onToggleShowReplace: () => void;
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  onApplyReplaceAll: (query: string, replacement: string, caseSensitive: boolean) => number;
}

export function WordFindReplaceBar({
  open,
  showReplace,
  onToggleShowReplace,
  onClose,
  draftTemplate,
  onApplyReplaceAll,
}: WordFindReplaceBarProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [lastReplacedCount, setLastReplacedCount] = useState<number | null>(null);

  const liveMatchCount = useMemo(() => {
    if (!open || !query) return 0;
    return findAndReplaceInTemplate(draftTemplate, query, query, caseSensitive).matchCount;
  }, [open, draftTemplate, query, caseSensitive]);

  if (!open) return null;

  return (
    <div
      data-testid="word-find-replace-bar"
      className="bg-[#FAF9F8] border-b border-[#D2D0CE] px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-[#323130] shadow-xs"
    >
      <div className="inline-flex items-center gap-1.5 font-semibold text-[#185ABD]">
        <Search className="w-3.5 h-3.5" />
        <span>{showReplace ? 'Find & Replace' : 'Find'}</span>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLastReplacedCount(null);
        }}
        placeholder="Find text in document..."
        className="h-7 w-48 px-2 text-xs bg-white border border-[#C8C6C4] focus:border-[#185ABD] focus:outline-none rounded-xs"
        autoFocus
      />

      {query && (
        <span className="text-[11px] font-medium tabular-nums text-[#605E5C]">
          {liveMatchCount} {liveMatchCount === 1 ? 'match' : 'matches'}
        </span>
      )}

      {showReplace && (
        <>
          <Replace className="w-3.5 h-3.5 text-[#605E5C]" />
          <input
            type="text"
            value={replacement}
            onChange={(e) => {
              setReplacement(e.target.value);
              setLastReplacedCount(null);
            }}
            placeholder="Replace with..."
            className="h-7 w-44 px-2 text-xs bg-white border border-[#C8C6C4] focus:border-[#185ABD] focus:outline-none rounded-xs"
          />
          <button
            type="button"
            disabled={!query || liveMatchCount === 0}
            onClick={() => {
              const count = onApplyReplaceAll(query, replacement, caseSensitive);
              setLastReplacedCount(count);
            }}
            className="h-7 px-2.5 text-[11px] font-semibold bg-[#185ABD] hover:bg-[#104A9E] text-white rounded-xs disabled:opacity-40 cursor-pointer"
          >
            Replace All
          </button>
        </>
      )}

      <label className="inline-flex items-center gap-1 text-[11px] text-[#605E5C] cursor-pointer ml-1">
        <input
          type="checkbox"
          checked={caseSensitive}
          onChange={(e) => setCaseSensitive(e.target.checked)}
          className="accent-[#185ABD]"
        />
        <span>Match case</span>
      </label>

      <button
        type="button"
        onClick={onToggleShowReplace}
        className="h-7 px-2 text-[11px] font-medium text-[#185ABD] hover:bg-[#E1DFDD] rounded-xs cursor-pointer"
      >
        {showReplace ? 'Hide Replace' : 'Replace...'}
      </button>

      {lastReplacedCount !== null && (
        <span className="text-[11px] font-semibold text-emerald-700">
          Replaced {lastReplacedCount} occurrence{lastReplacedCount === 1 ? '' : 's'}
        </span>
      )}

      <button
        type="button"
        onClick={onClose}
        title="Close Find Bar (Esc)"
        className="ml-auto w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#E1DFDD] text-[#605E5C] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/* ============================================================================
   3. MICROSOFT WORD LEFT NAVIGATION PANE (Pages & Headings Outline)
   ============================================================================ */

export interface WordNavigationPaneProps {
  open: boolean;
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  selectedSection: string;
  onSelectSection: (sec: string) => void;
  onJumpToPage: (pageNum: number) => void;
  onAddNewPage: () => void;
}

export function WordNavigationPane({
  open,
  onClose,
  draftTemplate,
  selectedSection,
  onSelectSection,
  onJumpToPage,
  onAddNewPage,
}: WordNavigationPaneProps) {
  const [navTab, setNavTab] = useState<'pages' | 'headings'>('pages');

  if (!open) return null;

  const hasPage2 = Boolean(draftTemplate.pageSetup.showPage2GradingAndSignatures);
  const extraPages = draftTemplate.pageSetup.extraPages || [];
  const customBlocks = draftTemplate.customBlocks || [];

  const pagesList: Array<{ pageNum: number; title: string; blockCount: number }> = [
    {
      pageNum: 1,
      title: 'Page 1 — Main Report Card',
      blockCount: customBlocks.filter((b) => (b.pageNumber ?? b.page ?? 1) === 1).length,
    },
  ];
  if (hasPage2) {
    pagesList.push({
      pageNum: 2,
      title: 'Page 2 — Grading & Signatures',
      blockCount: customBlocks.filter((b) => (b.pageNumber ?? b.page ?? 1) === 2).length,
    });
  }
  extraPages.forEach((ep, idx) => {
    const pNum = (hasPage2 ? 2 : 1) + idx + 1;
    pagesList.push({
      pageNum: pNum,
      title: ep.label || `Page ${pNum}`,
      blockCount: customBlocks.filter((b) => (b.pageNumber ?? b.page ?? 1) === pNum).length,
    });
  });

  const outlineItems: Array<{ id: string; label: string; sub: string }> = [
    ...(draftTemplate.schoolHeader?.visible !== false
      ? [{ id: 'header', label: 'School Header & Emblem', sub: 'Page 1' }]
      : []),
    ...(draftTemplate.titleBlock?.visible !== false
      ? [{ id: 'title', label: 'Document Title & Exam Banner', sub: 'Page 1' }]
      : []),
    ...(draftTemplate.studentTable?.visible !== false
      ? [{ id: 'studentTable', label: 'Student Particulars Table', sub: 'Page 1' }]
      : []),
    ...(draftTemplate.subjectsTable?.visible !== false
      ? [{ id: 'subjectsTable', label: 'Academic Marks Table', sub: 'Page 1' }]
      : []),
    ...(hasPage2
      ? [{ id: 'page2', label: 'Grading Scale & Signatures', sub: 'Page 2' }]
      : []),
    ...customBlocks.map((b, i) => ({
      id: `block:${b.id}`,
      label:
        b.title?.trim() || `${b.kind.charAt(0).toUpperCase() + b.kind.slice(1)} Element #${i + 1}`,
      sub: `Page ${b.pageNumber ?? b.page ?? 1}`,
    })),
  ];

  return (
    <aside
      data-testid="word-navigation-pane"
      className="w-[232px] shrink-0 bg-[#FAF9F8] border-r border-[#D2D0CE] flex flex-col select-none print:hidden"
    >
      <div className="px-3 py-2 border-b border-[#E1DFDD] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#323130]">Navigation</span>
        <button
          type="button"
          onClick={onClose}
          title="Close Navigation Pane"
          className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#E1DFDD] text-[#605E5C] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tabs: Headings / Pages */}
      <div className="flex border-b border-[#E1DFDD] px-2 pt-1.5 gap-3 text-[11px]">
        <button
          type="button"
          onClick={() => setNavTab('pages')}
          className={`pb-1.5 cursor-pointer border-b-2 transition-colors ${
            navTab === 'pages'
              ? 'border-[#185ABD] text-[#185ABD] font-semibold'
              : 'border-transparent text-[#605E5C] hover:text-[#323130]'
          }`}
        >
          Pages ({pagesList.length})
        </button>
        <button
          type="button"
          onClick={() => setNavTab('headings')}
          className={`pb-1.5 cursor-pointer border-b-2 transition-colors ${
            navTab === 'headings'
              ? 'border-[#185ABD] text-[#185ABD] font-semibold'
              : 'border-transparent text-[#605E5C] hover:text-[#323130]'
          }`}
        >
          Outline ({outlineItems.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {navTab === 'pages' ? (
          <>
            {pagesList.map((pg) => (
              <button
                key={`nav-pg-${pg.pageNum}`}
                type="button"
                onClick={() => onJumpToPage(pg.pageNum)}
                className="w-full text-left group cursor-pointer"
              >
                <div className="bg-white border border-[#C8C6C4] group-hover:border-[#185ABD] shadow-2xs p-2.5 aspect-[210/140] flex flex-col justify-between transition-colors">
                  <div className="space-y-1">
                    <div className="h-1.5 w-2/3 bg-[#185ABD]/30" />
                    <div className="h-1 w-full bg-[#E1DFDD]" />
                    <div className="h-1 w-5/6 bg-[#E1DFDD]" />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#605E5C]">
                    <span>{pg.blockCount} block{pg.blockCount === 1 ? '' : 's'}</span>
                    <LayoutGrid className="w-3 h-3 opacity-50" />
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-[#484644] group-hover:text-[#185ABD]">
                  <span className="truncate font-medium">{pg.title}</span>
                  <span className="tabular-nums text-[10px] text-[#605E5C] ml-1">{pg.pageNum}</span>
                </div>
              </button>
            ))}

            <button
              type="button"
              onClick={onAddNewPage}
              className="w-full py-1.5 px-2.5 text-[11px] font-semibold text-[#185ABD] bg-white hover:bg-[#EFF6FC] border border-dashed border-[#185ABD]/50 rounded-xs cursor-pointer"
            >
              + Insert Blank Page
            </button>
          </>
        ) : (
          <div className="space-y-0.5">
            {outlineItems.map((item) => {
              const active = selectedSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`w-full text-left px-2 py-1.5 rounded-xs text-[11px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#D2E3FC] text-[#185ABD] font-semibold'
                      : 'text-[#323130] hover:bg-[#EDEBE9]'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="text-[10px] text-[#605E5C] shrink-0">{item.sub}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

/* ============================================================================
   4. MICROSOFT WORD RIGHT-CLICK CONTEXT MENU
   ============================================================================ */

export interface WordContextMenuState {
  x: number;
  y: number;
  targetType: 'block' | 'logo' | 'page';
  blockId?: string;
}

export interface WordContextMenuProps {
  menu: WordContextMenuState | null;
  onClose: () => void;
  activeWrapMode: WordTextWrapMode;
  isPictureTarget: boolean;
  canModifyTarget: boolean;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate?: () => void;
  onApplyWrapMode: (mode: WordTextWrapMode) => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onReplacePicture?: () => void;
  onDelete?: () => void;
  onOpenFontDialog?: () => void;
  onOpenParagraphDialog?: () => void;
  onOpenBordersShading?: () => void;
  onAddComment?: () => void;
  onInsertHyperlink?: () => void;
}

export function WordContextMenu({
  menu,
  onClose,
  activeWrapMode,
  isPictureTarget,
  canModifyTarget,
  onCut,
  onCopy,
  onPaste,
  onDuplicate,
  onApplyWrapMode,
  onBringForward,
  onSendBackward,
  onReplacePicture,
  onDelete,
  onOpenFontDialog,
  onOpenParagraphDialog,
  onOpenBordersShading,
  onAddComment,
  onInsertHyperlink,
}: WordContextMenuProps) {
  if (!menu) return null;

  const safeLeft = typeof window !== 'undefined' ? Math.min(menu.x, window.innerWidth - 235) : menu.x;
  const safeTop = typeof window !== 'undefined' ? Math.min(menu.y, window.innerHeight - 420) : menu.y;

  return (
    <div
      data-testid="word-context-menu"
      className="fixed inset-0 z-[80]"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ left: Math.max(8, safeLeft), top: Math.max(8, safeTop) }}
        className="fixed w-[224px] bg-white border border-[#C8C6C4] shadow-xl rounded-xs py-1 text-xs text-[#323130] select-none"
      >
        <button
          type="button"
          onClick={() => {
            onCut();
            onClose();
          }}
          className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Scissors className="w-3.5 h-3.5 text-[#605E5C]" /> Cut
          </span>
          <span className="text-[10px] text-[#605E5C]">Ctrl+X</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCopy();
            onClose();
          }}
          className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Copy className="w-3.5 h-3.5 text-[#605E5C]" /> Copy
          </span>
          <span className="text-[10px] text-[#605E5C]">Ctrl+C</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onPaste();
            onClose();
          }}
          className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <ClipboardPaste className="w-3.5 h-3.5 text-[#185ABD]" /> Paste
          </span>
          <span className="text-[10px] text-[#605E5C]">Ctrl+V</span>
        </button>

        {canModifyTarget && onDuplicate && (
          <button
            type="button"
            onClick={() => {
              onDuplicate();
              onClose();
            }}
            className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Copy className="w-3.5 h-3.5 text-[#185ABD]" /> Duplicate
            </span>
            <span className="text-[10px] text-[#605E5C]">Ctrl+D</span>
          </button>
        )}

        {(onOpenFontDialog ||
          onOpenParagraphDialog ||
          onOpenBordersShading ||
          onAddComment ||
          onInsertHyperlink) && (
          <>
            <div className="my-1 border-t border-[#EDEBE9]" />
            {onOpenFontDialog && (
              <button
                type="button"
                data-testid="context-menu-font"
                onClick={() => {
                  onOpenFontDialog();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Type className="w-3.5 h-3.5 text-[#185ABD]" /> Font…
                </span>
                <span className="text-[10px] text-[#605E5C]">Ctrl+Shift+F</span>
              </button>
            )}
            {onOpenParagraphDialog && (
              <button
                type="button"
                data-testid="context-menu-paragraph"
                onClick={() => {
                  onOpenParagraphDialog();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <AlignLeft className="w-3.5 h-3.5 text-[#185ABD]" /> Paragraph…
                </span>
                <span className="text-[10px] text-[#605E5C]">↘</span>
              </button>
            )}
            {onOpenBordersShading && (
              <button
                type="button"
                data-testid="context-menu-borders-shading"
                onClick={() => {
                  onOpenBordersShading();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <LayoutGrid className="w-3.5 h-3.5 text-[#605E5C]" /> Borders &amp; Shading…
                </span>
              </button>
            )}
            {onInsertHyperlink && (
              <button
                type="button"
                data-testid="context-menu-hyperlink"
                onClick={() => {
                  onInsertHyperlink();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#185ABD]" /> Link / Hyperlink…
                </span>
                <span className="text-[10px] text-[#605E5C]">Ctrl+K</span>
              </button>
            )}
            {onAddComment && (
              <button
                type="button"
                data-testid="context-menu-new-comment"
                onClick={() => {
                  onAddComment();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#185ABD]" /> New Comment
                </span>
              </button>
            )}
          </>
        )}

        {(menu.targetType === 'block' || menu.targetType === 'logo') && (
          <>
            <div className="my-1 border-t border-[#EDEBE9]" />
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#605E5C]">
              Wrap Text
            </div>
            {WORD_WRAP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onApplyWrapMode(opt.id);
                  onClose();
                }}
                className={`w-full px-3 py-1 flex items-center justify-between hover:bg-[#EFF6FC] cursor-pointer ${
                  activeWrapMode === opt.id ? 'text-[#185ABD] font-semibold bg-[#EFF6FC]/60' : ''
                }`}
              >
                <span>{opt.label}</span>
                {activeWrapMode === opt.id && <Check className="w-3.5 h-3.5 text-[#185ABD]" />}
              </button>
            ))}
          </>
        )}

        {isPictureTarget && onReplacePicture && (
          <>
            <div className="my-1 border-t border-[#EDEBE9]" />
            <button
              type="button"
              onClick={() => {
                onReplacePicture();
                onClose();
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#EFF6FC] cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#185ABD]" /> Change Picture...
            </button>
          </>
        )}

        {canModifyTarget && (onBringForward || onSendBackward) && (
          <>
            <div className="my-1 border-t border-[#EDEBE9]" />
            {onBringForward && (
              <button
                type="button"
                onClick={() => {
                  onBringForward();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#EFF6FC] cursor-pointer"
              >
                <BringToFront className="w-3.5 h-3.5 text-[#605E5C]" /> Bring Forward
              </button>
            )}
            {onSendBackward && (
              <button
                type="button"
                onClick={() => {
                  onSendBackward();
                  onClose();
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#EFF6FC] cursor-pointer"
              >
                <SendToBack className="w-3.5 h-3.5 text-[#605E5C]" /> Send Backward
              </button>
            )}
          </>
        )}

        {canModifyTarget && onDelete && (
          <>
            <div className="my-1 border-t border-[#EDEBE9]" />
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between text-red-700 hover:bg-red-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </span>
              <span className="text-[10px]">Del</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   6. MICROSOFT WORD FLOATING SELECTION MINI TOOLBAR
   ============================================================================ */

export interface WordFloatingMiniToolbarState {
  x: number;
  y: number;
  selectedText: string;
}

export interface WordFloatingMiniToolbarProps {
  toolbar: WordFloatingMiniToolbarState | null;
  availableFontOptions: Array<{ label: string; value: string }>;
  currentFontFamily: string;
  currentFontSize: number;
  onChangeFontFamily: (fontStack: string) => void;
  onChangeFontSize: (sizePx: number) => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
  onToggleUnderline: () => void;
  onToggleStrikethrough: () => void;
  onApplyTextColor: (hex: string) => void;
  onApplyHighlight: (hex: string) => void;
  onApplyAlignment: (align: WordBlockTextAlignment) => void;
  onToggleBulletList: () => void;
  onAddCommentForSelection?: (selectedText: string) => void;
  onClose: () => void;
}

export function WordFloatingMiniToolbar({
  toolbar,
  availableFontOptions,
  currentFontFamily,
  currentFontSize,
  onChangeFontFamily,
  onChangeFontSize,
  onToggleBold,
  onToggleItalic,
  onToggleUnderline,
  onToggleStrikethrough,
  onApplyTextColor,
  onApplyHighlight,
  onApplyAlignment,
  onToggleBulletList,
  onAddCommentForSelection,
  onClose,
}: WordFloatingMiniToolbarProps) {
  if (!toolbar) return null;

  const safeLeft =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(toolbar.x - 190, window.innerWidth - 430))
      : Math.max(12, toolbar.x - 190);
  const safeTop = Math.max(12, toolbar.y - 54);

  return (
    <div
      data-testid="word-floating-mini-toolbar"
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: safeLeft, top: safeTop }}
      className="fixed z-[75] bg-white border border-[#C8C6C4] shadow-xl rounded-xs px-2 py-1.5 flex items-center gap-1 text-xs text-[#323130] select-none print:hidden"
    >
      <select
        aria-label="Mini Toolbar Font Family"
        value={currentFontFamily}
        onChange={(e) => onChangeFontFamily(e.target.value)}
        className="h-6 max-w-[135px] px-1 text-[11px] bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
      >
        {availableFontOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <select
        aria-label="Mini Toolbar Font Size"
        value={currentFontSize}
        onChange={(e) => onChangeFontSize(Number(e.target.value))}
        className="h-6 px-1 text-[11px] font-mono tabular-nums bg-white border border-[#C8C6C4] rounded-xs cursor-pointer"
      >
        {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((sz) => (
          <option key={sz} value={sz}>
            {sz}
          </option>
        ))}
      </select>

      <div className="h-4 w-px bg-[#E1DFDD] mx-0.5" />

      <button
        type="button"
        onClick={onToggleBold}
        title="Bold (Ctrl+B)"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <Bold className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleItalic}
        title="Italic (Ctrl+I)"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <Italic className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleUnderline}
        title="Underline (Ctrl+U)"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <Underline className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleStrikethrough}
        title="Strikethrough"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <Strikethrough className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onApplyHighlight('#FEF08A')}
        title="Yellow Text Highlight"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#FEF08A] cursor-pointer"
      >
        <Highlighter className="w-3.5 h-3.5 text-amber-600" />
      </button>

      <input
        type="color"
        aria-label="Mini Toolbar Text Color"
        defaultValue="#185ABD"
        onChange={(e) => onApplyTextColor(e.target.value)}
        title="Font Color"
        className="w-5 h-5 p-0 border border-[#C8C6C4] rounded-xs cursor-pointer"
      />

      <div className="h-4 w-px bg-[#E1DFDD] mx-0.5" />

      <button
        type="button"
        onClick={() => onApplyAlignment('left')}
        title="Align Left"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <AlignLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onApplyAlignment('center')}
        title="Align Center"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <AlignCenter className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onApplyAlignment('right')}
        title="Align Right"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <AlignRight className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleBulletList}
        title="Bulleted List"
        className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-[#EFF6FC] cursor-pointer"
      >
        <List className="w-3.5 h-3.5" />
      </button>

      {onAddCommentForSelection && (
        <>
          <div className="h-4 w-px bg-[#E1DFDD] mx-0.5" />
          <button
            type="button"
            onClick={() => {
              onAddCommentForSelection(toolbar.selectedText);
              onClose();
            }}
            title="New Comment on Selection"
            className="h-6 px-1.5 inline-flex items-center gap-1 rounded-xs bg-[#EFF6FC] text-[#185ABD] hover:bg-[#DEECF9] font-medium cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span className="text-[10.5px]">Comment</span>
          </button>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   7. MICROSOFT WORD FONT (100 ENGLISH + 20 MARATHI/HINDI) & PARAGRAPH DIALOG (↘)
   ============================================================================ */

export interface WordFontAndParagraphModalProps {
  open: boolean;
  initialTab?: 'fonts' | 'marathi-hindi' | 'paragraph';
  onClose: () => void;
  draftTemplate: ReportCardTemplateConfig;
  selectedCustomBlock: WordCustomElementBlock | null;
  onApplyFontStack: (fontStack: string) => void;
  onInsertBilingualText: (text: string) => void;
  onUploadCustomFontClick: () => void;
  onUpdateIndentsAndSpacing: (params: {
    firstLineIndentMm: number;
    hangingIndentMm: number;
    rightIndentMm: number;
    lineHeight: number;
    letterSpacingPx: number;
  }) => void;
}

export function WordFontAndParagraphModal({
  open,
  initialTab = 'fonts',
  onClose,
  draftTemplate,
  selectedCustomBlock,
  onApplyFontStack,
  onInsertBilingualText,
  onUploadCustomFontClick,
  onUpdateIndentsAndSpacing,
}: WordFontAndParagraphModalProps) {
  const [activeTab, setActiveTab] = useState<'fonts' | 'marathi-hindi' | 'paragraph'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [phoneticInput, setPhoneticInput] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CuratedFontCategory>('ALL');

  const [firstLineMm, setFirstLineMm] = useState<number>(
    draftTemplate.pageSetup.firstLineIndentMm ?? 0
  );
  const [hangingMm, setHangingMm] = useState<number>(
    draftTemplate.pageSetup.hangingIndentMm ?? 0
  );
  const [rightMm, setRightMm] = useState<number>(
    draftTemplate.pageSetup.rightIndentMm ?? 0
  );
  const [lineHeightVal, setLineHeightVal] = useState<number>(
    selectedCustomBlock?.lineHeight ?? 1.35
  );
  const [letterSpacingVal, setLetterSpacingVal] = useState<number>(
    selectedCustomBlock?.letterSpacingPx ?? 0
  );

  const filteredFonts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CURATED_GOOGLE_WEBFONTS.filter((f) => {
      if (categoryFilter !== 'ALL' && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.familyName.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter]);

  if (!open) return null;

  return (
    <div
      data-testid="word-font-paragraph-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Title Bar */}
        <div className="px-4 py-2.5 bg-[#185ABD] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Type className="w-4 h-4" />
            <span>
              Microsoft Word Font &amp; Paragraph Studio — 100 English Fonts + 20 Hindi &amp; Marathi Fonts
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-4 pt-2 bg-[#F3F2F1] border-b border-[#E1DFDD] flex items-center gap-1 text-xs">
          {(
            [
              { id: 'fonts', label: '120 Font Catalog (100 English + 20 Marathi/Hindi)' },
              { id: 'marathi-hindi', label: 'मराठी / हिंदी Typing & School Phrases' },
              { id: 'paragraph', label: 'Paragraph Indents & Character Spacing' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-t-xs cursor-pointer ${
                activeTab === t.id
                  ? 'bg-white text-[#185ABD] font-semibold border-x border-t border-[#E1DFDD] -mb-px'
                  : 'text-[#323130] hover:bg-[#E1DFDD]/60'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-4 text-xs text-[#323130]">
          {activeTab === 'fonts' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[#605E5C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search 100 English + 20 Marathi/Hindi fonts (e.g., Calibri, Tiro Devanagari Marathi, Mukta, Kalam, Cinzel)..."
                    className="w-full h-8 pl-8 pr-3 text-xs border border-[#C8C6C4] rounded-xs focus:outline-none focus:border-[#185ABD]"
                  />
                </div>
                <button
                  type="button"
                  onClick={onUploadCustomFontClick}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#185ABD] bg-[#EFF6FC] hover:bg-[#DEECF9] border border-[#185ABD]/40 rounded-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Custom .TTF / .OTF (Shivaji / Kruti Dev)</span>
                </button>
              </div>

              {/* Category Filter Bar */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    'ALL',
                    'Hindi & Marathi (Devanagari)',
                    'Office Classic',
                    'Serif',
                    'Sans-Serif',
                    'Display',
                    'Handwriting & Script',
                    'Monospace',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 text-[11px] rounded-xs border cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-[#185ABD] text-white border-[#185ABD] font-semibold'
                        : 'bg-white text-[#323130] border-[#D2D0CE] hover:bg-[#F3F2F1]'
                    }`}
                  >
                    {cat === 'ALL' ? `All Fonts (${CURATED_GOOGLE_WEBFONTS.length})` : cat}
                  </button>
                ))}
              </div>

              {/* Font Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                {filteredFonts.map((font) => (
                  <button
                    key={font.familyName}
                    type="button"
                    onClick={() => {
                      onApplyFontStack(font.fontStack);
                      onClose();
                    }}
                    className="p-2.5 border border-[#E1DFDD] hover:border-[#185ABD] bg-white hover:bg-[#EFF6FC]/50 rounded-xs text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#201F1E] truncate">
                        {font.familyName}
                      </div>
                      <div
                        className="text-sm text-[#323130] truncate mt-0.5"
                        style={{ fontFamily: font.fontStack }}
                      >
                        {font.script === 'devanagari'
                          ? 'सरस्वती विद्या अकादमी — प्रगती पुस्तक १२३'
                          : 'Saraswati Vidya Academy — Report Card 123'}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#605E5C] px-1.5 py-0.5 bg-[#F3F2F1] rounded-xs">
                      {font.script === 'devanagari' ? 'मराठी/हिंदी' : font.category}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {activeTab === 'marathi-hindi' && (
            <div className="space-y-4">
              <div className="p-3 bg-[#EFF6FC] border border-[#185ABD]/30 rounded-xs flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#185ABD]">
                    One-Click Marathi &amp; Hindi Report Card Phrases + Devanagari Akshar Pad
                  </div>
                  <div className="text-[11px] text-[#605E5C]">
                    Click any phrase or Devanagari character below to insert it directly into the active text box, table, or copy it to clipboard.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onApplyFontStack("'Tiro Devanagari Marathi', 'Noto Sans Devanagari', 'Mangal', serif")
                  }
                  className="shrink-0 h-7 px-2.5 bg-[#185ABD] text-white text-[11px] font-semibold rounded-xs cursor-pointer"
                >
                  Use Marathi Font
                </button>
              </div>

              {/* Live Marathi / Hindi Phonetic Transliterator */}
              <div className="p-3 bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    Phonetic Marathi / Hindi Typing (Type in English → Live Devanagari)
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    {MARATHI_PHONETIC_EXAMPLES.slice(0, 3).map((ex) => (
                      <button
                        key={ex.roman}
                        type="button"
                        onClick={() => setPhoneticInput(ex.roman)}
                        className="px-1.5 py-0.5 text-[10px] text-[#185ABD] bg-white border border-[#D2D0CE] hover:border-[#185ABD] rounded-xs cursor-pointer"
                      >
                        {ex.roman}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    data-testid="marathi-phonetic-input"
                    value={phoneticInput}
                    onChange={(e) => setPhoneticInput(e.target.value)}
                    placeholder="Type e.g. saraswati vidya academy, atiuttam pragati, uttirna..."
                    className="flex-1 h-8 px-2.5 text-xs bg-white border border-[#C8C6C4] rounded-xs focus:outline-none focus:border-[#185ABD]"
                  />
                  <div
                    data-testid="marathi-phonetic-preview"
                    className="flex-1 min-h-[32px] px-2.5 py-1.5 bg-white border border-[#185ABD]/40 rounded-xs text-sm font-semibold text-[#0F172A]"
                  >
                    {phoneticInput.trim()
                      ? transliterateRomanToDevanagari(phoneticInput)
                      : 'सरस्वती विद्या अकादमी'}
                  </div>
                  <button
                    type="button"
                    data-testid="marathi-phonetic-insert-btn"
                    onClick={() => {
                      const out = transliterateRomanToDevanagari(
                        phoneticInput.trim() || 'saraswati vidya academy'
                      );
                      onInsertBilingualText(out);
                    }}
                    className="shrink-0 h-8 px-3 bg-[#185ABD] hover:bg-[#104A9E] text-white text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    Insert Devanagari
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">
                  Official Marathi &amp; Hindi Report Card Phrases (Click to Insert):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto">
                  {MARATHI_HINDI_SCHOOL_PHRASES.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => onInsertBilingualText(ph.text)}
                      className="p-2 border border-[#E1DFDD] hover:border-[#185ABD] bg-white hover:bg-[#EFF6FC] rounded-xs text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#201F1E]">{ph.text}</div>
                        <div className="text-[10px] text-[#605E5C]">{ph.englishMeaning}</div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#185ABD]">{ph.language}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">
                  Devanagari Akshar, Matra &amp; Numerals Pad (Click to Type):
                </div>
                <div className="flex flex-wrap gap-1 p-2 bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs">
                  {DEVANAGARI_AKSHAR_PALETTE.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => onInsertBilingualText(ch)}
                      className="w-7 h-7 inline-flex items-center justify-center text-sm font-medium bg-white hover:bg-[#185ABD] hover:text-white border border-[#D2D0CE] rounded-xs cursor-pointer"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'paragraph' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    First-Line Indent (mm)
                  </span>
                  <input
                    type="number"
                    min={-10}
                    max={60}
                    value={firstLineMm}
                    onChange={(e) => setFirstLineMm(Number(e.target.value) || 0)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    Hanging / Left Indent (mm)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={hangingMm}
                    onChange={(e) => setHangingMm(Number(e.target.value) || 0)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    Right Paragraph Indent (mm)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={rightMm}
                    onChange={(e) => setRightMm(Number(e.target.value) || 0)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    Line Spacing Multiple (1.0 – 2.5)
                  </span>
                  <input
                    type="number"
                    step={0.05}
                    min={1.0}
                    max={2.5}
                    value={lineHeightVal}
                    onChange={(e) => setLineHeightVal(Number(e.target.value) || 1.35)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#323130]">
                    Character Kerning / Spacing (px)
                  </span>
                  <input
                    type="number"
                    step={0.5}
                    min={-1}
                    max={10}
                    value={letterSpacingVal}
                    onChange={(e) => setLetterSpacingVal(Number(e.target.value) || 0)}
                    className="w-full h-8 px-2 border border-[#C8C6C4] rounded-xs font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E1DFDD]">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3 text-xs border border-[#C8C6C4] rounded-xs hover:bg-[#F3F2F1] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateIndentsAndSpacing({
                      firstLineIndentMm: firstLineMm,
                      hangingIndentMm: hangingMm,
                      rightIndentMm: rightMm,
                      lineHeight: lineHeightVal,
                      letterSpacingPx: letterSpacingVal,
                    });
                    onClose();
                  }}
                  className="h-8 px-4 text-xs font-semibold bg-[#185ABD] text-white rounded-xs hover:bg-[#104A9E] cursor-pointer"
                >
                  Apply Paragraph &amp; Font Spacing
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   8. MICROSOFT WORD EQUATION EDITOR & SYMBOL DIALOG
   ============================================================================ */

export interface WordEquationAndSymbolModalProps {
  open: boolean;
  onClose: () => void;
  onInsertEquationBlock: (expression: string, title?: string) => void;
  onInsertSymbolText: (symbol: string) => void;
}

const MATH_AND_ACADEMIC_SYMBOLS: string[] = [
  '±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∛', '∑', '∏', '∫', '∂', '∆', '∇',
  'π', 'θ', 'α', 'β', 'γ', 'δ', 'λ', 'μ', 'σ', 'ω', 'Ω', '°', '′', '″', '‰', '₹',
  '½', '⅓', '⅔', '¼', '¾', '⅛', '²', '³', 'ⁿ', '₁', '₂', '₃', '→', '←', '↑', '↓',
  '↔', '⇒', '⇔', '∀', '∃', '∈', '∉', '⊂', '⊆', '∪', '∩', '∅', '∴', '∵', '∠', '⊥',
  '✓', '✔', '✗', '★', '☆', '❖', '§', '¶', '©', '®', '™', '।', '॥', 'ॐ',
];

export function WordEquationAndSymbolModal({
  open,
  onClose,
  onInsertEquationBlock,
  onInsertSymbolText,
}: WordEquationAndSymbolModalProps) {
  const [customEquation, setCustomEquation] = useState(
    'Percentage (%) = (∑ Obtained Marks ÷ ∑ Maximum Marks) × 100'
  );

  if (!open) return null;

  return (
    <div
      data-testid="word-equation-symbol-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="px-4 py-2.5 bg-[#185ABD] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Sigma className="w-4 h-4" />
            <span>Microsoft Word Equation Editor &amp; Symbol Library (π / Ω / ₹)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs text-[#323130]">
          {/* Custom Equation Composer */}
          <div className="p-3 bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs space-y-2">
            <div className="font-semibold text-[#185ABD]">
              Build or Edit Mathematical Equation:
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customEquation}
                onChange={(e) => setCustomEquation(e.target.value)}
                className="flex-1 h-8 px-2.5 font-mono text-xs bg-white border border-[#C8C6C4] rounded-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (customEquation.trim()) {
                    onInsertEquationBlock(customEquation.trim(), 'Equation');
                    onClose();
                  }
                }}
                className="h-8 px-3 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer"
              >
                Insert Equation Block
              </button>
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {MATH_AND_ACADEMIC_SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => {
                    setCustomEquation((prev) => `${prev}${sym}`);
                    onInsertSymbolText(sym);
                  }}
                  title={`Insert ${sym}`}
                  className="w-6 h-6 inline-flex items-center justify-center text-xs font-mono bg-white hover:bg-[#185ABD] hover:text-white border border-[#D2D0CE] rounded-xs cursor-pointer"
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          {/* Built-in Word Equations */}
          <div>
            <div className="text-[11px] font-semibold text-[#605E5C] mb-1.5">
              Built-In Microsoft Word &amp; Academic Equations (Click to Insert on Page):
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WORD_EQUATION_TEMPLATES.map((eq) => (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => {
                    onInsertEquationBlock(eq.expression, eq.label);
                    onClose();
                  }}
                  className="p-2.5 border border-[#E1DFDD] hover:border-[#185ABD] bg-white hover:bg-[#EFF6FC] rounded-xs text-left cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-[#185ABD]">{eq.label}</div>
                  <div className="font-mono text-xs text-[#201F1E] mt-1">{eq.expression}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   9. MICROSOFT WORD REVIEW PANE: TRACK CHANGES & THREADED COMMENTS MODAL
   ============================================================================ */

export interface WordReviewAndCommentsModalProps {
  open: boolean;
  onClose: () => void;
  trackChangesEnabled: boolean;
  onToggleTrackChanges: () => void;
  revisions: WordTrackedRevision[];
  onAcceptRevision: (id: string) => void;
  onRejectRevision: (id: string) => void;
  onAcceptAllRevisions: () => void;
  onRejectAllRevisions: () => void;
  comments: WordDocumentComment[];
  onAddComment: (text: string, author: string) => void;
  onToggleResolveComment: (id: string) => void;
  onDeleteComment: (id: string) => void;
}

export function WordReviewAndCommentsModal({
  open,
  onClose,
  trackChangesEnabled,
  onToggleTrackChanges,
  revisions,
  onAcceptRevision,
  onRejectRevision,
  onAcceptAllRevisions,
  onRejectAllRevisions,
  comments,
  onAddComment,
  onToggleResolveComment,
  onDeleteComment,
}: WordReviewAndCommentsModalProps) {
  const [newCommentText, setNewCommentText] = useState('');
  const [authorName, setAuthorName] = useState('SVA Class Teacher');

  if (!open) return null;

  return (
    <div
      data-testid="word-review-comments-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="px-4 py-2.5 bg-[#185ABD] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <BookOpen className="w-4 h-4" />
            <span>Microsoft Word Reviewing Pane — Track Changes &amp; Threaded Comments</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#323130]">
          {/* Left Column: Track Changes */}
          <div className="space-y-3 border border-[#E1DFDD] rounded-xs p-3 bg-[#FAF9F8]">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold text-[#201F1E]">Track Changes</div>
                <div className="text-[11px] text-[#605E5C]">
                  Record all template &amp; text edits for Principal review
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleTrackChanges}
                className={`h-7 px-3 rounded-xs font-semibold cursor-pointer ${
                  trackChangesEnabled
                    ? 'bg-[#C4314B] text-white'
                    : 'bg-white border border-[#C8C6C4] text-[#323130]'
                }`}
              >
                {trackChangesEnabled ? 'Tracking: ON' : 'Track Changes: OFF'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAcceptAllRevisions}
                disabled={revisions.length === 0}
                className="h-7 px-2.5 bg-emerald-700 text-white rounded-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Accept All ({revisions.length})
              </button>
              <button
                type="button"
                onClick={onRejectAllRevisions}
                disabled={revisions.length === 0}
                className="h-7 px-2.5 bg-red-700 text-white rounded-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Reject All
              </button>
            </div>

            <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
              {revisions.length === 0 ? (
                <div className="p-4 text-center text-[#605E5C] bg-white border border-dashed border-[#D2D0CE] rounded-xs">
                  No tracked revisions pending. Turn on Track Changes to log edits.
                </div>
              ) : (
                revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-2 bg-white border border-[#E1DFDD] rounded-xs flex items-start justify-between gap-2"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#C4314B] shrink-0" />
                      <div>
                        <div className="font-semibold text-[#201F1E]">{rev.summary}</div>
                        <div className="text-[10px] text-[#605E5C]">
                          {rev.author} · {rev.timestamp} · {rev.targetSection}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAcceptRevision(rev.id)}
                        className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-xs text-[10px] font-semibold cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectRevision(rev.id)}
                        className="px-2 py-0.5 bg-red-50 text-red-800 border border-red-300 rounded-xs text-[10px] font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Column: Threaded Comments */}
          <div className="space-y-3 border border-[#E1DFDD] rounded-xs p-3 bg-[#FAF9F8]">
            <div>
              <div className="font-semibold text-[#201F1E]">Document Comments ({comments.length})</div>
              <div className="text-[11px] text-[#605E5C]">
                Attach review notes to report card sections or text selections
              </div>
            </div>

            <div className="space-y-1.5">
              <input
                type="text"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Reviewer Name..."
                className="w-full h-7 px-2 bg-white border border-[#C8C6C4] rounded-xs text-[11px]"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder="Write a review comment (e.g., Verify Marathi header spelling)..."
                  className="flex-1 h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newCommentText.trim()) {
                      onAddComment(newCommentText.trim(), authorName.trim() || 'SVA Reviewer');
                      setNewCommentText('');
                    }
                  }}
                  className="h-8 px-3 bg-[#185ABD] text-white font-semibold rounded-xs cursor-pointer"
                >
                  Post
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
              {comments.length === 0 ? (
                <div className="p-4 text-center text-[#605E5C] bg-white border border-dashed border-[#D2D0CE] rounded-xs">
                  No comments yet. Select text or click New Comment in the Review tab.
                </div>
              ) : (
                comments.map((cmt) => (
                  <div
                    key={cmt.id}
                    className={`p-2 bg-white border rounded-xs space-y-1 ${
                      cmt.resolved ? 'border-emerald-300 opacity-75' : 'border-[#C8C6C4]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#185ABD]">
                        {cmt.author} · <span className="text-[10px] text-[#605E5C]">{cmt.targetLabel}</span>
                      </span>
                      <span className="text-[10px] text-[#605E5C]">{cmt.createdAt}</span>
                    </div>
                    <div className="text-xs text-[#201F1E]">{cmt.text}</div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onToggleResolveComment(cmt.id)}
                        className="px-2 py-0.5 text-[10px] font-medium border border-[#C8C6C4] rounded-xs hover:bg-[#F3F2F1] cursor-pointer"
                      >
                        {cmt.resolved ? 'Reopen' : 'Resolve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteComment(cmt.id)}
                        className="px-2 py-0.5 text-[10px] font-medium text-red-700 border border-red-200 rounded-xs hover:bg-red-50 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   8. MICROSOFT WORD REVIEW > WORD COUNT DIALOG
   ============================================================================ */

export interface WordWordCountModalProps {
  open: boolean;
  onClose: () => void;
  template: ReportCardTemplateConfig;
}

export function WordWordCountModal({ open, onClose, template }: WordWordCountModalProps) {
  const [includeFootnotes, setIncludeFootnotes] = useState(true);
  const stats = useMemo(() => {
    const base = computeDetailedWordStats(template);
    if (!includeFootnotes) return base;
    const extraText = [
      template.pageSetup.headerText || '',
      template.pageSetup.footerText || '',
      ...(template.pageSetup.footnotes || []).map((f) => f.text || ''),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const extraWords = extraText ? extraText.split(/\s+/).filter(Boolean).length : 0;
    const extraChars = extraText.length;
    const extraCharsNoSpaces = extraText.replace(/\s+/g, '').length;
    return {
      ...base,
      words: base.words + extraWords,
      charactersWithSpaces: base.charactersWithSpaces + extraChars,
      charactersNoSpaces: base.charactersNoSpaces + extraCharsNoSpaces,
    };
  }, [template, includeFootnotes]);

  if (!open) return null;

  const rows: Array<{ label: string; value: number }> = [
    { label: 'Pages', value: stats.pages },
    { label: 'Words', value: stats.words },
    { label: 'Characters (no spaces)', value: stats.charactersNoSpaces },
    { label: 'Characters (with spaces)', value: stats.charactersWithSpaces },
    { label: 'Paragraphs', value: stats.paragraphs },
    { label: 'Tables', value: stats.tables },
    { label: 'Footnotes & Endnotes', value: template.pageSetup.footnotes?.length || 0 },
    { label: 'Comments', value: template.pageSetup.comments?.length || 0 },
  ];

  return (
    <div
      data-testid="word-word-count-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#185ABD] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Calculator className="w-4 h-4" />
            <span>Word Count</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-[#323130]">
          <div className="text-[11px] font-semibold text-[#605E5C] uppercase tracking-wide">
            Statistics — {template.name}
          </div>
          <div className="border border-[#E1DFDD] rounded-xs divide-y divide-[#EDEBE9] bg-[#FAF9F8]">
            {rows.map((r) => (
              <div key={r.label} className="px-3 py-1.5 flex items-center justify-between">
                <span className="text-[#323130]">{r.label}</span>
                <span className="font-mono font-semibold text-[#201F1E] tabular-nums">
                  {r.value.toLocaleString()}
                </span>
              </div>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] text-[#323130] cursor-pointer">
            <input
              type="checkbox"
              checked={includeFootnotes}
              onChange={(e) => setIncludeFootnotes(e.target.checked)}
              className="accent-[#185ABD] cursor-pointer"
            />
            <span>Include headers, footers, and footnotes</span>
          </label>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   9. MICROSOFT WORD INSERT > CHART & SMARTART GRAPHICS MODAL
   ============================================================================ */

export interface WordChartAndSmartArtModalProps {
  open: boolean;
  initialTab?: 'chart' | 'smartart';
  onClose: () => void;
  subjectSeries: WordChartSeriesItem[];
  onInsertChart: (config: WordChartConfig) => void;
  onInsertSmartArt: (config: WordSmartArtConfig, title: string) => void;
}

const ACCENT_SWATCHES = ['#185ABD', '#0284C7', '#059669', '#D97706', '#7C3AED', '#B91C1C'];

export function WordChartAndSmartArtModal({
  open,
  initialTab = 'chart',
  onClose,
  subjectSeries,
  onInsertChart,
  onInsertSmartArt,
}: WordChartAndSmartArtModalProps) {
  const [tabOverride, setTabOverride] = useState<'chart' | 'smartart' | null>(null);
  const tab = tabOverride ?? initialTab;
  const [chartType, setChartType] = useState<WordChartType>('column');
  const [chartTitle, setChartTitle] = useState('Subject-Wise Marks Performance ({{Student_Name}})');
  const [chartAccent, setChartAccent] = useState('#185ABD');
  const [showDataLabels, setShowDataLabels] = useState(true);

  const [smartArtLayout, setSmartArtLayout] = useState<WordSmartArtLayout>('process');
  const [smartArtAccent, setSmartArtAccent] = useState('#185ABD');
  const [smartArtNodes, setSmartArtNodes] = useState<WordSmartArtNode[]>(
    WORD_SMARTART_TEMPLATES[0].defaultNodes.map((n) => ({ ...n }))
  );

  const handleCloseModal = () => {
    setTabOverride(null);
    onClose();
  };

  if (!open) return null;

  const activeTemplateMeta =
    WORD_SMARTART_TEMPLATES.find((t) => t.layout === smartArtLayout) || WORD_SMARTART_TEMPLATES[0];

  const previewSeries: WordChartSeriesItem[] =
    subjectSeries.length > 0
      ? subjectSeries
      : [
          { label: 'English', value: 88, max: 100 },
          { label: 'Hindi', value: 84, max: 100 },
          { label: 'Maths', value: 94, max: 100 },
          { label: 'Science', value: 90, max: 100 },
          { label: 'Social St.', value: 86, max: 100 },
        ];

  return (
    <div
      data-testid="word-chart-smartart-modal"
      className="fixed inset-0 z-[75] bg-black/40 flex items-center justify-center p-4 select-none"
      onClick={handleCloseModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white border border-[#C8C6C4] shadow-2xl rounded-xs overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="px-4 py-2.5 bg-[#185ABD] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <LayoutGrid className="w-4 h-4" />
            <span>Insert Live Data Chart &amp; SmartArt Graphics</span>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="w-6 h-6 inline-flex items-center justify-center rounded-xs hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-2 bg-[#F3F2F1] border-b border-[#E1DFDD] flex items-center gap-1">
          <button
            type="button"
            data-testid="modal-tab-chart"
            onClick={() => setTabOverride('chart')}
            className={`px-3 py-1.5 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
              tab === 'chart'
                ? 'border-[#185ABD] text-[#185ABD] bg-white'
                : 'border-transparent text-[#605E5C] hover:text-[#201F1E]'
            }`}
          >
            Live Subject Marks Chart
          </button>
          <button
            type="button"
            data-testid="modal-tab-smartart"
            onClick={() => setTabOverride('smartart')}
            className={`px-3 py-1.5 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
              tab === 'smartart'
                ? 'border-[#185ABD] text-[#185ABD] bg-white'
                : 'border-transparent text-[#605E5C] hover:text-[#201F1E]'
            }`}
          >
            SmartArt Diagram
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs text-[#323130]">
          {tab === 'chart' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">
                    Chart Style
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'column', label: 'Clustered Column' },
                        { id: 'bar', label: 'Horizontal Bar' },
                        { id: 'pie', label: 'Subject Share Pie' },
                        { id: 'radar', label: 'Competency Radar' },
                      ] as Array<{ id: WordChartType; label: string }>
                    ).map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        data-testid={`chart-type-opt-${ct.id}`}
                        onClick={() => setChartType(ct.id)}
                        className={`px-2.5 py-2 text-left rounded-xs border text-[11px] font-medium cursor-pointer ${
                          chartType === ct.id
                            ? 'bg-[#EFF6FC] border-[#185ABD] text-[#185ABD] font-semibold'
                            : 'bg-white border-[#C8C6C4] hover:bg-[#F3F2F1]'
                        }`}
                      >
                        {ct.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">
                    Chart Title (Supports Mail Merge Tokens)
                  </label>
                  <input
                    type="text"
                    value={chartTitle}
                    onChange={(e) => setChartTitle(e.target.value)}
                    className="w-full h-8 px-2 bg-white border border-[#C8C6C4] rounded-xs text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#605E5C] mb-1">
                    Primary Accent Color
                  </label>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setChartAccent(hex)}
                        className={`w-6 h-6 rounded-xs border cursor-pointer ${
                          chartAccent === hex ? 'ring-2 ring-offset-1 ring-[#185ABD] border-white' : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showDataLabels}
                    onChange={(e) => setShowDataLabels(e.target.checked)}
                    className="accent-[#185ABD]"
                  />
                  <span>Show percentage data labels on bars</span>
                </label>
              </div>

              <div className="md:col-span-7 flex flex-col justify-between bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs p-3">
                <div>
                  <div className="text-[10.5px] font-semibold text-[#605E5C] mb-2">
                    Live Student Data Preview ({previewSeries.length} subjects auto-bound)
                  </div>
                  <WordChartSvgRender
                    config={{
                      chartType,
                      title: chartTitle,
                      dataSource: 'live-subjects',
                      accentColor: chartAccent,
                      showDataLabels,
                    }}
                    subjectSeries={previewSeries}
                    resolvedTitle={chartTitle.replace('{{Student_Name}}', 'Active Student')}
                  />
                </div>
                <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-[#E1DFDD]">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="h-7 px-3 border border-[#C8C6C4] bg-white hover:bg-[#F3F2F1] rounded-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="modal-confirm-insert-chart"
                    onClick={() => {
                      onInsertChart({
                        chartType,
                        title: chartTitle.trim() || 'Subject-Wise Marks Performance',
                        dataSource: 'live-subjects',
                        accentColor: chartAccent,
                        showDataLabels,
                      });
                      handleCloseModal();
                    }}
                    className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    Insert Live Chart
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 space-y-2.5">
                <div className="text-[11px] font-semibold text-[#605E5C]">
                  Choose SmartArt Layout
                </div>
                <div className="space-y-1.5">
                  {WORD_SMARTART_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.layout}
                      type="button"
                      data-testid={`smartart-layout-opt-${tpl.layout}`}
                      onClick={() => {
                        setSmartArtLayout(tpl.layout);
                        setSmartArtNodes(tpl.defaultNodes.map((n) => ({ ...n })));
                      }}
                      className={`w-full px-2.5 py-2 text-left rounded-xs border cursor-pointer ${
                        smartArtLayout === tpl.layout
                          ? 'bg-[#EFF6FC] border-[#185ABD] text-[#185ABD]'
                          : 'bg-white border-[#C8C6C4] hover:bg-[#F3F2F1]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{tpl.label}</div>
                      <div className="text-[10px] text-[#605E5C]">{tpl.description}</div>
                    </button>
                  ))}
                </div>
                <div className="pt-1">
                  <div className="text-[11px] font-semibold text-[#605E5C] mb-1">Diagram Accent</div>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setSmartArtAccent(hex)}
                        className={`w-5 h-5 rounded-xs border cursor-pointer ${
                          smartArtAccent === hex ? 'ring-2 ring-offset-1 ring-[#185ABD] border-white' : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="md:col-span-7 flex flex-col justify-between bg-[#FAF9F8] border border-[#E1DFDD] rounded-xs p-3 space-y-3">
                <div>
                  <div className="text-[10.5px] font-semibold text-[#605E5C] mb-1.5">
                    Live SmartArt Preview &amp; Node Labels
                  </div>
                  <div className="bg-white border border-[#E1DFDD] rounded-xs p-2.5 mb-2.5">
                    <WordSmartArtRender
                      config={{
                        layout: smartArtLayout,
                        accentColor: smartArtAccent,
                        nodes: smartArtNodes,
                      }}
                      resolveText={(raw) => raw}
                    />
                  </div>
                  <div className="space-y-1.5 max-h-[150px] overflow-y-auto pr-1">
                    {smartArtNodes.map((node, idx) => (
                      <div key={node.id} className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={node.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSmartArtNodes((prev) =>
                              prev.map((n, i) => (i === idx ? { ...n, title: val } : n))
                            );
                          }}
                          placeholder={`Step ${idx + 1} Title`}
                          className="h-7 px-2 bg-white border border-[#C8C6C4] rounded-xs text-[11px]"
                        />
                        <input
                          type="text"
                          value={node.subtitle || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSmartArtNodes((prev) =>
                              prev.map((n, i) => (i === idx ? { ...n, subtitle: val } : n))
                            );
                          }}
                          placeholder="Subtitle / {{Token}}"
                          className="h-7 px-2 bg-white border border-[#C8C6C4] rounded-xs text-[11px]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E1DFDD]">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="h-7 px-3 border border-[#C8C6C4] bg-white hover:bg-[#F3F2F1] rounded-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="modal-confirm-insert-smartart"
                    onClick={() => {
                      onInsertSmartArt(
                        {
                          layout: smartArtLayout,
                          accentColor: smartArtAccent,
                          nodes: smartArtNodes,
                        },
                        activeTemplateMeta.label
                      );
                      handleCloseModal();
                    }}
                    className="h-7 px-4 bg-[#185ABD] hover:bg-[#104A9E] text-white font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    Insert SmartArt
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

