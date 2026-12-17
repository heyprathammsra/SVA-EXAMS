'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  History,
  LayoutTemplate,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ComputedStudentResult, ExamConfig } from '@/lib/report-card-types';
import type { ReportCardTemplateConfig } from '@/lib/report-card-template';
import {
  auditTemplatePrePrintQuality,
  deleteTemplateVersionSnapshot,
  listTemplateVersionSnapshots,
  MODERN_CLEAN_STARTER_GALLERY,
  saveTemplateVersionSnapshot,
  scanClassBatchOverflowRisk,
  type ModernCleanStarterId,
  type PrePrintAutoFixAction,
  type TemplateVersionSnapshot,
} from '@/lib/word-final-studio-suite';

export type StudioSuiteModalTab = 'preprint' | 'batch-guard' | 'gallery-snapshots';

export interface StudioQualityAndGalleryModalProps {
  open: boolean;
  initialTab: StudioSuiteModalTab;
  onClose: () => void;
  template: ReportCardTemplateConfig;
  activeResult: ComputedStudentResult | null;
  allClassResults: ComputedStudentResult[];
  examId: string;
  examConfig?: ExamConfig;
  onApplyAutoFix: (action: PrePrintAutoFixAction) => void;
  onJumpToStudentId: (studentId: string) => void;
  onApplyModernStarter: (starterId: ModernCleanStarterId) => void;
  onRestoreSnapshot: (snap: TemplateVersionSnapshot) => void;
  onOpenPrintPreview: () => void;
  onBatchExportPdf?: () => void;
}

export default function StudioQualityAndGalleryModal({
  open,
  initialTab,
  onClose,
  template,
  activeResult,
  allClassResults,
  examId,
  examConfig,
  onApplyAutoFix,
  onJumpToStudentId,
  onApplyModernStarter,
  onRestoreSnapshot,
  onOpenPrintPreview,
  onBatchExportPdf,
}: StudioQualityAndGalleryModalProps) {
  const [activeTab, setActiveTab] = useState<StudioSuiteModalTab>(initialTab);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [snapshotTick, setSnapshotTick] = useState(0);

  React.useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSnapshotTick((t) => t + 1);
    }
  }, [open, initialTab]);

  const auditReport = useMemo(
    () =>
      auditTemplatePrePrintQuality({
        template,
        result: activeResult,
        examId,
        examConfig,
      }),
    [template, activeResult, examId, examConfig]
  );

  const batchScan = useMemo(
    () =>
      scanClassBatchOverflowRisk({
        template,
        results: allClassResults,
        examConfig,
      }),
    [template, allClassResults, examConfig]
  );

  const snapshots = useMemo(() => {
    void snapshotTick;
    return listTemplateVersionSnapshots(template.id);
  }, [template.id, snapshotTick]);

  if (!open) return null;

  return (
    <div
      data-testid="studio-quality-gallery-modal"
      className="fixed inset-0 z-[120] bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[86vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/90 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#185ABD] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              Report Card Print Studio · Quality, Class Guard &amp; Templates
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="flex items-center gap-1 px-5 pt-2.5 border-b border-slate-200/80 bg-white">
          {(
            [
              {
                id: 'preprint',
                label: 'Pre-Print Check',
                icon: ShieldCheck,
                meta: `${auditReport.score}/100`,
              },
              {
                id: 'batch-guard',
                label: 'Class Overflow Guard',
                icon: Users,
                meta:
                  batchScan.overflowCount > 0
                    ? `${batchScan.overflowCount} overflow`
                    : `${batchScan.safeCount}/${batchScan.totalStudents} safe`,
              },
              {
                id: 'gallery-snapshots',
                label: 'Modern Gallery & Snapshots',
                icon: LayoutTemplate,
                meta: `${snapshots.length} saved`,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`studio-suite-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#185ABD] text-[#185ABD]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span className="text-[10px] text-slate-400 tabular-nums ml-0.5">
                  · {tab.meta}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* TAB 1: PRE-PRINT QUALITY CHECK (Phase 20 & 21) */}
          {activeTab === 'preprint' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div>
                  <div className="text-xs font-medium text-slate-500">Print Readiness Score</div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">
                      {auditReport.score}
                      <span className="text-sm font-normal text-slate-400">/100</span>
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        auditReport.status === 'ready'
                          ? 'text-emerald-700'
                          : auditReport.status === 'review'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {auditReport.status === 'ready'
                        ? 'Ready for Crisp A4 Print'
                        : auditReport.status === 'review'
                        ? 'Ready with Optional Polish'
                        : 'Action Recommended Before Printing'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="modal-open-print-preview"
                    onClick={() => {
                      onClose();
                      onOpenPrintPreview();
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>1:1 Print Preview</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {auditReport.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200/90 bg-white"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {issue.severity === 'pass' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : issue.severity === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">{issue.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{issue.detail}</div>
                      </div>
                    </div>
                    {issue.autoFixAction && (
                      <button
                        type="button"
                        onClick={() => onApplyAutoFix(issue.autoFixAction!)}
                        className="shrink-0 h-7 px-2.5 rounded-md bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF] text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        {issue.autoFixLabel || 'Auto-Fix'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: CLASS BATCH OVERFLOW GUARD (Phase 23) */}
          {activeTab === 'batch-guard' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Clean 1-Page Fit</div>
                  <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                    {batchScan.safeCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Tight / Multi-Line Remarks</div>
                  <div className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
                    {batchScan.warningCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Overflow Risk</div>
                  <div className="text-xl font-bold text-red-700 tabular-nums mt-0.5">
                    {batchScan.overflowCount}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[10px]">Alt + ←</kbd>{' '}
                  /{' '}
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[10px]">Alt + →</kbd>{' '}
                  on the canvas anytime to scrub students rapidly.
                </span>
                {onBatchExportPdf && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBatchExportPdf();
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#185ABD] text-white text-xs font-medium hover:bg-[#144B9E] cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Class PDF ({batchScan.totalStudents})</span>
                  </button>
                )}
              </div>

              {batchScan.flagged.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/40">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
                  <div className="text-xs font-semibold text-emerald-900">
                    All {batchScan.totalStudents} students fit cleanly within Page 1 bounds
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Safe to run batch class PDF export with zero clipped remarks.
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {batchScan.flagged.map((item) => (
                    <div
                      key={item.studentId}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200/90 hover:border-slate-300 bg-white"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                          <span className="tabular-nums text-slate-500">Roll {item.rollNo}</span>
                          <span className="truncate">{item.studentName}</span>
                          <span
                            className={`text-[10px] font-semibold tabular-nums ${
                              item.risk === 'overflow' ? 'text-red-600' : 'text-amber-600'
                            }`}
                          >
                            · {item.estimatedFillPct}% fill
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.reasons.join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToStudentId(item.studentId);
                          onClose();
                        }}
                        className="shrink-0 h-7 px-2.5 rounded-md bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MODERN CLEAN GALLERY & VERSION SNAPSHOTS (Phase 24) */}
          {activeTab === 'gallery-snapshots' && (
            <div className="space-y-5">
              {/* Curated Modern Soft-Accent Starter Gallery */}
              <div>
                <div className="text-xs font-semibold text-slate-900 mb-2">
                  Modern Clean Soft-Accent Starter Templates
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MODERN_CLEAN_STARTER_GALLERY.map((starter) => (
                    <div
                      key={starter.id}
                      className="p-3 rounded-xl border border-slate-200/90 hover:border-slate-300 bg-white flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {starter.name}
                          </span>
                          <span className="inline-flex items-center -space-x-1 shrink-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white shadow-xs"
                              style={{ backgroundColor: starter.accentHex }}
                            />
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-200"
                              style={{ backgroundColor: starter.washHex }}
                            />
                          </span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-400 mt-0.5">
                          {starter.category}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                          {starter.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`apply-modern-starter-${starter.id}`}
                        onClick={() => {
                          onApplyModernStarter(starter.id);
                          onClose();
                        }}
                        className="w-full h-7 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        Use Starter Layout
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Version Snapshots & Restore */}
              <div className="pt-4 border-t border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <History className="w-3.5 h-3.5 text-slate-600" />
                    <span>Template Version Snapshots</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Saved locally per template ({snapshots.length}/12)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Checkpoint name (e.g., Before Term-2 layout tweak)…"
                    className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#185ABD] focus:bg-white"
                  />
                  <button
                    type="button"
                    data-testid="save-template-snapshot-btn"
                    onClick={() => {
                      saveTemplateVersionSnapshot(template, snapshotLabel);
                      setSnapshotLabel('');
                      setSnapshotTick((t) => t + 1);
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#185ABD] text-white text-xs font-medium hover:bg-[#144B9E] cursor-pointer shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Snapshot</span>
                  </button>
                </div>

                {snapshots.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-slate-400 rounded-xl border border-dashed border-slate-200">
                    No snapshots yet for &ldquo;{template.name}&rdquo;. Save a checkpoint before making major layout changes.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 bg-slate-50/50"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-800 truncate">
                            {snap.label}
                          </div>
                          <div className="flex items-center gap-1 text-[10px] text-slate-400 tabular-nums mt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(snap.createdAt).toLocaleString()}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onRestoreSnapshot(snap);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-900 hover:text-white text-slate-700 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            title="Delete snapshot"
                            onClick={() => {
                              deleteTemplateVersionSnapshot(template.id, snap.id);
                              setSnapshotTick((t) => t + 1);
                            }}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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
        </div>
      </div>
    </div>
  );
}
