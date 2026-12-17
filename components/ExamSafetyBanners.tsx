'use client';

import React, { useMemo, useState } from 'react';
import {
  WifiOff,
  RefreshCw,
  Download,
  FileSpreadsheet,
  X,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  HardDrive,
  Trash2,
} from 'lucide-react';
import { formatBackupAgeLabel } from '@/lib/exam-safety-helpers';
import type { MarkDeltaItem } from '@/lib/marks-delta-shared';
import { describeOfflineDeltaItem } from '@/lib/offline-marks-queue';

interface ExamSafetyBannersProps {
  isOffline: boolean;
  unsavedChangesCount: number;
  queuedDeltas?: MarkDeltaItem[];
  studentLookup?: Map<string, { name: string; rollNo: string; section: string }>;
  isRetryingSaves: boolean;
  onRetrySaves: () => void;
  onDiscardQueuedDeltas?: () => void;
  showDailyBackupReminder: boolean;
  lastBackupDate: string | null;
  isDownloadingFullBackup: boolean;
  isDownloadingExcelBackup: boolean;
  onDownloadFullBackup: () => void;
  onDownloadExcelBackup: () => void;
  onDismissBackupReminder: () => void;
}

/**
 * Clean, single-elevation safety strips placed quietly above the workspace:
 * 1. Offline / Durable Queue Banner (appears ONLY when Wi-Fi drops or edits are queued in IndexedDB)
 * 2. Daily Admin Backup Strip (appears ONLY for Admins, once per day, when online)
 */
export default function ExamSafetyBanners({
  isOffline,
  unsavedChangesCount,
  queuedDeltas = [],
  studentLookup,
  isRetryingSaves,
  onRetrySaves,
  onDiscardQueuedDeltas,
  showDailyBackupReminder,
  lastBackupDate,
  isDownloadingFullBackup,
  isDownloadingExcelBackup,
  onDownloadFullBackup,
  onDownloadExcelBackup,
  onDismissBackupReminder,
}: ExamSafetyBannersProps) {
  const [showQueueDetails, setShowQueueDetails] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const previewItems = useMemo(() => {
    if (!showQueueDetails || queuedDeltas.length === 0) return [];
    return queuedDeltas.slice(0, 20).map((item, idx) => ({
      id: `${item.kind}-${idx}`,
      ...describeOfflineDeltaItem(item, studentLookup),
    }));
  }, [showQueueDetails, queuedDeltas, studentLookup]);

  const showConnectionBanner = isOffline || unsavedChangesCount > 0;

  if (!showConnectionBanner && !showDailyBackupReminder) {
    return null;
  }

  // Priority rule: never stack competing banners. Connection/offline queue takes focus.
  if (showConnectionBanner) {
    const pluralChanges = unsavedChangesCount === 1 ? 'edit' : 'edits';
    const isWarningTone = isOffline && unsavedChangesCount === 0;
    const containerTone = isWarningTone
      ? 'border-amber-200/90 bg-amber-50/85 text-amber-950'
      : 'border-rose-200/90 bg-rose-50/90 text-rose-950';
    const iconBoxTone = isWarningTone
      ? 'border-amber-200/80 text-amber-700'
      : 'border-rose-200/80 text-rose-600';
    const bodyTextTone = isWarningTone ? 'text-amber-900/90' : 'text-rose-800/90';

    return (
      <div
        role="alert"
        aria-live="assertive"
        data-testid="offline-safety-banner"
        className={`mb-3 rounded-2xl border ${containerTone} shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-opacity duration-200 no-print overflow-hidden`}
      >
        <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl bg-white border ${iconBoxTone} flex items-center justify-center shrink-0 mt-0.5 sm:mt-0`}
            >
              {isOffline ? (
                <WifiOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-[13px] leading-snug">
                <span className="font-semibold">
                  {isOffline
                    ? 'Offline mode — device storage active'
                    : 'Pending edits waiting to sync'}
                </span>
                {unsavedChangesCount > 0 && (
                  <>
                    <span className="opacity-40 select-none" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-medium tabular-nums">
                      {unsavedChangesCount} queued {pluralChanges}
                    </span>
                  </>
                )}
              </div>
              <p className={`text-xs ${bodyTextTone} leading-relaxed`}>
                {unsavedChangesCount > 0 ? (
                  <>
                    Stored safely in this device&apos;s offline queue—even if you close the tab.{' '}
                    {isOffline
                      ? 'Edits will sync automatically as soon as Wi-Fi returns.'
                      : 'Click Sync Now or wait a few seconds for automatic sync.'}
                  </>
                ) : (
                  'You can keep entering marks and remarks. Every change is saved to this device and will sync automatically when Wi-Fi returns.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {queuedDeltas.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowQueueDetails((prev) => !prev);
                  setConfirmDiscard(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium text-slate-700 bg-white/95 hover:bg-white border border-slate-200/90 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <HardDrive className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span>{showQueueDetails ? 'Hide Queue' : 'Review Queue'}</span>
                {showQueueDetails ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onRetrySaves}
              disabled={isRetryingSaves || isOffline}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 disabled:text-slate-50 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-slate-900 focus-visible:outline-offset-2"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${isRetryingSaves ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isRetryingSaves ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>
        </div>

        {/* Clean hairline-divided expandable offline queue ledger */}
        {showQueueDetails && queuedDeltas.length > 0 && (
          <div className="border-t border-rose-200/70 bg-white/95 px-4 py-3 text-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <p className="text-xs font-semibold text-slate-900">
                Queued on this device{' '}
                <span className="font-normal text-slate-500 tabular-nums">
                  ({queuedDeltas.length} cell {queuedDeltas.length === 1 ? 'edit' : 'edits'})
                </span>
              </p>
              {onDiscardQueuedDeltas && (
                <div className="flex items-center gap-2">
                  {confirmDiscard ? (
                    <>
                      <span className="text-xs text-rose-700 font-medium">
                        Discard unsynced edits?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDiscard(false);
                          setShowQueueDetails(false);
                          onDiscardQueuedDeltas();
                        }}
                        className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Yes, Discard
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscard(false)}
                        className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Clear Queue</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
              {previewItems.map((entry) => (
                <div
                  key={entry.id}
                  className="py-1.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-medium text-slate-900 truncate">{entry.title}</span>
                    <span className="text-slate-300 select-none" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 truncate">{entry.detail}</span>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                    {entry.valueLabel}
                  </span>
                </div>
              ))}
              {queuedDeltas.length > 20 && (
                <div className="pt-2 text-xs text-slate-500 tabular-nums">
                  + {queuedDeltas.length - 20} more queued edits ready to sync
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const backupAgeText = formatBackupAgeLabel(lastBackupDate);

  return (
    <div
      role="region"
      aria-label="Daily safety backup reminder"
      data-testid="daily-backup-reminder-banner"
      className="mb-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 transition-opacity duration-200 no-print"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0">
          <Download className="w-4 h-4 text-slate-600" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-semibold text-slate-900">Daily safety backup</span>
            <span className="text-slate-300 select-none" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 tabular-nums">
              Last copy: {backupAgeText}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            Save a quick copy of today&apos;s exam marks on your computer.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <button
          type="button"
          onClick={onDownloadExcelBackup}
          disabled={isDownloadingExcelBackup || isDownloadingFullBackup}
          className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 hover:text-slate-900 border border-slate-200/90 hover:border-slate-300 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
        >
          {isDownloadingExcelBackup ? (
            <RefreshCw className="w-3.5 h-3.5 text-slate-500 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          )}
          <span>{isDownloadingExcelBackup ? 'Exporting...' : 'Excel Sheet'}</span>
        </button>

        <button
          type="button"
          onClick={onDownloadFullBackup}
          disabled={isDownloadingFullBackup || isDownloadingExcelBackup}
          className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
        >
          {isDownloadingFullBackup ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{isDownloadingFullBackup ? 'Downloading...' : 'Full Backup'}</span>
        </button>

        <button
          type="button"
          onClick={onDismissBackupReminder}
          aria-label="Remind me tomorrow"
          title="Remind me tomorrow"
          className="inline-flex items-center justify-center h-8 w-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
