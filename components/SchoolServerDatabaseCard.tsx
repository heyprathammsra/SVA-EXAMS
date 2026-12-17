'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileArchive,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import { markBackupCompletedToday } from '@/lib/exam-safety-helpers';

interface DbHealthResponse {
  ok: boolean;
  provider?: string;
  journalMode?: string;
  fileSizeBytes?: number;
  initialized?: boolean;
  updatedAt?: number | null;
  counts?: {
    classes: number;
    exams: number;
    students: number;
    marks: number;
    remarks: number;
    templates: number;
    teachers: number;
    mediaAssets: number;
    auditLogs: number;
  };
  activeAcademicSession?: {
    sessionId: string;
    label: string;
  };
}

interface SnapshotDiffPreview {
  snapshotId: string;
  currentStudentsCount: number;
  snapshotStudentsCount: number;
  studentsDelta: number;
  studentsRestoredCount: number;
  studentsRemovedCount: number;
  currentExamsCount: number;
  snapshotExamsCount: number;
  examsDelta: number;
  currentTeachersCount: number;
  snapshotTeachersCount: number;
  teachersDelta: number;
}

interface SnapshotSummaryItem {
  id: string;
  fileName: string;
  reason: string;
  createdAt: number;
  createdBy: string;
  byteSize: number;
  studentsCount: number;
  examsCount: number;
  teachersCount: number;
  mediaAssetsCount?: number;
}

interface AutoRepairActionItem {
  id: string;
  category: string;
  severity: 'info' | 'warning' | 'fixed' | 'critical';
  code: string;
  description: string;
  count: number;
  fixed: boolean;
}

interface AutoRepairRunReport {
  ok: boolean;
  ranAt: number;
  durationMs: number;
  dryRun: boolean;
  reason: string;
  actor: string;
  sqliteQuickCheck: string;
  issuesDetected: number;
  issuesFixed: number;
  stateRepaired: boolean;
  teachersRepaired: boolean;
  snapshotCreatedId: string | null;
  walCheckpointed: boolean;
  walPagesCheckpointed: number;
  prunedAuditLogs: number;
  cleanedOrphanedAssets: number;
  freedMediaBytes: number;
  actions: AutoRepairActionItem[];
  summary: string;
}

interface WatchdogStatusPayload {
  active: boolean;
  startedAt: number | null;
  intervalMs: number;
  lastCheckAt: number | null;
  lastRepairAt: number | null;
  lastStatus: 'healthy' | 'repaired' | 'warning' | 'idle';
  lastSummary: string;
  totalChecksRun: number;
  totalIssuesFixed: number;
  recentRepairs: Array<{
    id: string;
    ranAt: number;
    durationMs: number;
    reason: string;
    actor: string;
    ok: boolean;
    issuesDetected: number;
    issuesFixed: number;
    snapshotCreatedId: string | null;
    summary: string;
    actions: AutoRepairActionItem[];
  }>;
  recentClientRecoveries: Array<{
    id: string;
    recordedAt: number;
    actor: string;
    role: string;
    source: string;
    message: string;
    recoveryAction: string;
    route: string;
    stack?: string;
  }>;
}

interface ModuleProbeItem {
  id: string;
  module: string;
  status: 'healthy' | 'warning' | 'error';
  latencyMs: number;
  summary: string;
  detail?: string;
}

interface ModuleProbesReport {
  ok: boolean;
  checkedAt: number;
  totalDurationMs: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  probes: ModuleProbeItem[];
}

interface BugDiagnosisPayload {
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  probableArea: string;
  rootCause: string;
  immediateSteps: string[];
  developerFixPrompt: string;
  diagnosedAt: number;
  model: string;
}

interface SchoolServerDatabaseCardProps {
  showToast: (msg: string) => void;
  lastSyncTime?: string | null;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  onBackupRestored?: () => void;
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SchoolServerDatabaseCard({
  showToast,
  lastSyncTime,
  syncStatus = 'synced',
  onBackupRestored,
}: SchoolServerDatabaseCardProps) {
  const [health, setHealth] = useState<DbHealthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'zip' | 'json' | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{
    name: string;
    file: File;
    sourceFormat: 'zip' | 'json';
    exportedAt?: string;
    studentCount: number;
    examCount: number;
    teacherCount: number;
    mediaFileCount: number;
    diff?: SnapshotDiffPreview | null;
  } | null>(null);

  // 24/7 Self-Healing & Auto-Repair state
  const [isAutoRepairing, setIsAutoRepairing] = useState(false);
  const [isScanningRepair, setIsScanningRepair] = useState(false);
  const [showSelfHealing, setShowSelfHealing] = useState(false);
  const [isLoadingWatchdog, setIsLoadingWatchdog] = useState(false);
  const [watchdogStatus, setWatchdogStatus] = useState<WatchdogStatusPayload | null>(null);
  const [latestRepairReport, setLatestRepairReport] = useState<AutoRepairRunReport | null>(null);
  const [moduleProbes, setModuleProbes] = useState<ModuleProbesReport | null>(null);
  const [bugDoctorInput, setBugDoctorInput] = useState('');
  const [isDiagnosingBug, setIsDiagnosingBug] = useState(false);
  const [bugDiagnosis, setBugDiagnosis] = useState<BugDiagnosisPayload | null>(null);
  const [bugDoctorError, setBugDoctorError] = useState<string | null>(null);
  const [copiedFixPrompt, setCopiedFixPrompt] = useState(false);

  // Safety Snapshots state
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotSummaryItem[]>([]);
  const [isLoadingSnapshots, setIsLoadingSnapshots] = useState(false);
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState(false);
  const [customSnapshotReason, setCustomSnapshotReason] = useState('');
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [rollbackDiffPreview, setRollbackDiffPreview] = useState<SnapshotDiffPreview | null>(null);
  const [isLoadingRollbackDiff, setIsLoadingRollbackDiff] = useState(false);
  const [isRollingBackId, setIsRollingBackId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadHealth = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (res.ok) {
        const data = (await res.json()) as DbHealthResponse;
        setHealth(data);
      }
    } catch {
      // keep previous health state
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let idleId: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const win =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            cancelIdleCallback?: (id: number) => void;
          })
        : null;

    if (win && typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(
        () => {
          if (!cancelled) void loadHealth();
        },
        { timeout: 1200 }
      );
    } else {
      timer = setTimeout(() => {
        if (!cancelled) void loadHealth();
      }, 650);
    }
    return () => {
      cancelled = true;
      if (idleId !== null) win?.cancelIdleCallback?.(idleId);
      if (timer !== null) clearTimeout(timer);
    };
  }, [loadHealth, lastSyncTime]);

  const loadSnapshots = useCallback(async () => {
    setIsLoadingSnapshots(true);
    try {
      const res = await fetch('/api/db/snapshots', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.snapshots)) {
        setSnapshots(data.snapshots);
      }
    } catch {
      // keep existing snapshots list
    } finally {
      setIsLoadingSnapshots(false);
    }
  }, []);

  const loadWatchdogStatus = useCallback(
    async (runScan: boolean = false) => {
      if (runScan) {
        setIsScanningRepair(true);
      } else {
        setIsLoadingWatchdog(true);
      }
      try {
        const query = runScan ? '?scan=1&probes=1' : '?probes=1';
        const res = await fetch(`/api/db/auto-repair${query}`, {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok) {
          if (data.watchdog) {
            setWatchdogStatus(data.watchdog as WatchdogStatusPayload);
          }
          if (data.moduleProbes) {
            setModuleProbes(data.moduleProbes as ModuleProbesReport);
          }
          if (data.report) {
            setLatestRepairReport(data.report as AutoRepairRunReport);
            if (runScan) {
              showToast(data.report.summary || 'Diagnostic scan complete.');
            }
          }
        } else if (runScan) {
          showToast(data?.error || 'Diagnostic scan failed.');
        }
      } catch {
        if (runScan) {
          showToast('Network error while running diagnostic scan.');
        }
      } finally {
        setIsLoadingWatchdog(false);
        setIsScanningRepair(false);
      }
    },
    [showToast]
  );

  const handleDiagnoseBug = async (opts?: { eventId?: string; customIssue?: string }) => {
    const customIssue = (opts?.customIssue ?? bugDoctorInput).trim();
    if (!opts?.eventId && !customIssue) {
      showToast('Describe a bug or click Diagnose on a captured error.');
      return;
    }
    setIsDiagnosingBug(true);
    setBugDoctorError(null);
    try {
      const res = await fetch('/api/db/bug-doctor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          ...(opts?.eventId ? { eventId: opts.eventId } : {}),
          ...(customIssue ? { customIssue } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.diagnosis) {
        const msg = data?.error || 'Could not diagnose this issue right now.';
        setBugDoctorError(msg);
        showToast(msg);
        return;
      }
      setBugDiagnosis(data.diagnosis as BugDiagnosisPayload);
      if (data.moduleProbes) {
        setModuleProbes(data.moduleProbes as ModuleProbesReport);
      }
      showToast(`Diagnosis ready: ${data.diagnosis.title}`);
    } catch {
      const msg = 'Network error while contacting AI Bug Doctor.';
      setBugDoctorError(msg);
      showToast(msg);
    } finally {
      setIsDiagnosingBug(false);
    }
  };

  const handleCopyFixPrompt = async (promptText: string) => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedFixPrompt(true);
      showToast('Copied developer fix prompt — paste it in chat to patch the code.');
      setTimeout(() => setCopiedFixPrompt(false), 2500);
    } catch {
      showToast('Copy failed. Select and copy the prompt text manually.');
    }
  };

  const handleAutoRepair = async () => {
    setIsAutoRepairing(true);
    try {
      const res = await fetch('/api/db/auto-repair', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({ action: 'repair' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.report) {
        showToast(data?.error || 'Auto-repair failed to complete.');
        return;
      }
      const report = data.report as AutoRepairRunReport;
      setLatestRepairReport(report);
      if (data.watchdog) {
        setWatchdogStatus(data.watchdog as WatchdogStatusPayload);
      }
      if (data.moduleProbes) {
        setModuleProbes(data.moduleProbes as ModuleProbesReport);
      }
      setShowSelfHealing(true);
      showToast(report.summary);
      void loadHealth();
      if (report.stateRepaired) {
        onBackupRestored?.();
      }
    } catch {
      showToast('Network error while running auto-repair.');
    } finally {
      setIsAutoRepairing(false);
    }
  };

  const handleDownloadBackup = async (format: 'zip' | 'json') => {
    setDownloadingFormat(format);
    try {
      const res = await fetch(`/api/db/backup?format=${format}`, {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        showToast(errData?.error || 'Could not export school database backup.');
        return;
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'zip'
          ? `school-erp-archive-${dateStamp}.zip`
          : `school-erp-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      markBackupCompletedToday();
      showToast(
        format === 'zip'
          ? 'Downloaded complete School Server archive (.zip with DB + media)'
          : 'Downloaded School Server database JSON backup'
      );
      void loadHealth();
    } catch {
      showToast('Failed to download backup file.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/db/backup?preview=1', {
        method: 'POST',
        headers: { ...getAdminAuthHeaders() },
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.valid) {
        showToast(data?.error || 'Selected file is not a valid School ERP backup (.zip or .json).');
        return;
      }

      setPendingRestoreFile({
        name: file.name,
        file,
        sourceFormat: data.sourceFormat === 'zip' ? 'zip' : 'json',
        exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : undefined,
        studentCount: data.studentsCount ?? 0,
        examCount: data.examsCount ?? 0,
        teacherCount: data.teachersCount ?? 0,
        mediaFileCount: data.mediaFileCount ?? 0,
        diff: data.diff ? (data.diff as SnapshotDiffPreview) : null,
      });
    } catch {
      showToast('Could not read backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile) return;
    setIsRestoring(true);
    try {
      const formData = new FormData();
      formData.append('file', pendingRestoreFile.file);
      const res = await fetch('/api/db/backup', {
        method: 'POST',
        headers: { ...getAdminAuthHeaders() },
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showToast(data?.error || 'Restore failed. Existing database was not modified.');
        return;
      }
      setPendingRestoreFile(null);
      showToast(
        `Restored ${data.studentsCount} students, ${data.examsCount} exams${
          data.restoredMediaCount > 0 ? `, and ${data.restoredMediaCount} media files` : ''
        }. Safety snapshot saved.`
      );
      await loadHealth();
      if (showSnapshots) {
        await loadSnapshots();
      }
      onBackupRestored?.();
    } catch {
      showToast('Network error while restoring backup.');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleCreateSnapshot = async () => {
    setIsCreatingSnapshot(true);
    try {
      const reason = customSnapshotReason.trim() || 'Manual Checkpoint';
      const res = await fetch('/api/db/snapshots', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'create',
          reason,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showToast(data?.error || 'Could not create safety snapshot.');
        return;
      }
      if (Array.isArray(data.snapshots)) {
        setSnapshots(data.snapshots);
      } else {
        await loadSnapshots();
      }
      setCustomSnapshotReason('');
      showToast(`Saved server checkpoint "${reason}".`);
      void loadHealth();
    } catch {
      showToast('Network error while saving snapshot.');
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  const handlePreviewRollback = async (snapshotId: string) => {
    setConfirmRollbackId(snapshotId);
    setRollbackDiffPreview(null);
    setIsLoadingRollbackDiff(true);
    try {
      const res = await fetch(
        `/api/db/snapshots?id=${encodeURIComponent(snapshotId)}&compare=1`,
        {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.diff) {
        setRollbackDiffPreview(data.diff as SnapshotDiffPreview);
      }
    } catch {
      // Non-blocking preview
    } finally {
      setIsLoadingRollbackDiff(false);
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    setIsRollingBackId(snapshotId);
    try {
      const res = await fetch('/api/db/snapshots', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'restore',
          snapshotId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showToast(data?.error || 'Rollback failed.');
        return;
      }
      setConfirmRollbackId(null);
      setRollbackDiffPreview(null);
      showToast(`Rolled back database (${data.studentsCount} students, ${data.examsCount} exams).`);
      await Promise.all([loadHealth(), loadSnapshots()]);
      onBackupRestored?.();
    } catch {
      showToast('Network error while rolling back database.');
    } finally {
      setIsRollingBackId(null);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    try {
      const res = await fetch(`/api/db/snapshots?id=${encodeURIComponent(snapshotId)}`, {
        method: 'DELETE',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.snapshots)) {
        setSnapshots(data.snapshots);
        showToast('Removed old checkpoint.');
      }
    } catch {
      showToast('Could not remove checkpoint.');
    }
  };

  const handleDownloadSnapshot = async (snapshotId: string) => {
    try {
      const res = await fetch(
        `/api/db/snapshots?id=${encodeURIComponent(snapshotId)}&download=1`,
        {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        }
      );
      if (!res.ok) {
        showToast('Could not download checkpoint file.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `checkpoint-${snapshotId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Downloaded checkpoint backup (.json)');
    } catch {
      showToast('Network error while downloading checkpoint.');
    }
  };

  const counts = health?.counts;
  const lastUpdatedLabel =
    lastSyncTime ||
    (health?.updatedAt
      ? new Date(health.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Ready');

  return (
    <div
      data-testid="school-server-db-card"
      className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4"
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-[260px]">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-900">
                School Server Database
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                SQLite WAL · Primary DB
                {health?.activeAcademicSession?.label
                  ? ` · Session ${health.activeAcademicSession.label}`
                  : ''}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              All students, marks, remarks, report card templates, teacher accounts, and photos are
              stored securely on your school server.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="db-auto-repair-btn"
            onClick={() => void handleAutoRepair()}
            disabled={isAutoRepairing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 shadow-xs"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${isAutoRepairing ? 'animate-spin' : ''}`} />
            {isAutoRepairing ? 'Repairing...' : 'Auto-Repair & Clean'}
          </button>

          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Storage Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500">Students</div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {counts ? counts.students : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500">Mark Rows</div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {counts ? counts.marks : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500">Word Templates</div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {counts ? counts.templates : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500">Teachers</div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {counts ? counts.teachers : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500">Media Files</div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {counts ? counts.mediaAssets : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-[11px] text-slate-500 flex items-center gap-1">
            <HardDrive className="w-3 h-3 text-slate-400" />
            DB Size
          </div>
          <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {health ? formatBytes(health.fileSizeBytes) : '—'}
          </div>
        </div>
      </div>

      {/* Portable ZIP Archive & JSON Backup / Restore Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            {syncStatus === 'syncing'
              ? 'Saving changes to local SQLite...'
              : `Saved directly to school server · Last write: ${lastUpdatedLabel}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="download-zip-archive-btn"
            onClick={() => void handleDownloadBackup('zip')}
            disabled={downloadingFormat !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <FileArchive className="w-3.5 h-3.5" />
            {downloadingFormat === 'zip' ? 'Packing Archive...' : 'Download Full Archive (.zip)'}
          </button>

          <button
            type="button"
            data-testid="download-json-backup-btn"
            onClick={() => void handleDownloadBackup('json')}
            disabled={downloadingFormat !== null}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingFormat === 'json' ? 'Exporting...' : 'JSON'}
          </button>

          <button
            type="button"
            data-testid="restore-backup-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRestoring}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore (.zip / .json)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            className="hidden"
            onChange={handleSelectRestoreFile}
          />
        </div>
      </div>

      {/* Inline Restore Confirmation Banner */}
      {pendingRestoreFile && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <div className="font-semibold">
                Confirm Restore: {pendingRestoreFile.name} ({pendingRestoreFile.sourceFormat.toUpperCase()})
              </div>
              <p className="mt-0.5 text-amber-800">
                This will restore <strong>{pendingRestoreFile.studentCount} students</strong>,{' '}
                <strong>{pendingRestoreFile.examCount} exams</strong>
                {pendingRestoreFile.teacherCount > 0
                  ? `, ${pendingRestoreFile.teacherCount} teacher accounts`
                  : ''}
                {pendingRestoreFile.mediaFileCount > 0
                  ? `, and ${pendingRestoreFile.mediaFileCount} photos/logos`
                  : ''}
                . An automatic rollback snapshot will be saved right before replacing live data.
              </p>
              {pendingRestoreFile.diff && (
                <div
                  data-testid="restore-backup-diff"
                  className="mt-2 px-2.5 py-1.5 rounded-lg bg-white/80 border border-amber-200/80 text-[11px] text-amber-950 tabular-nums"
                >
                  <strong>Live vs Backup:</strong>{' '}
                  {pendingRestoreFile.diff.currentStudentsCount} →{' '}
                  <strong>{pendingRestoreFile.diff.snapshotStudentsCount}</strong> students
                  {(pendingRestoreFile.diff.studentsRestoredCount > 0 ||
                    pendingRestoreFile.diff.studentsRemovedCount > 0) && (
                    <span>
                      {' '}
                      (+{pendingRestoreFile.diff.studentsRestoredCount} added, -
                      {pendingRestoreFile.diff.studentsRemovedCount} removed)
                    </span>
                  )}
                  <span className="mx-1.5 opacity-50">·</span>
                  {pendingRestoreFile.diff.currentExamsCount} →{' '}
                  <strong>{pendingRestoreFile.diff.snapshotExamsCount}</strong> exams
                  <span className="mx-1.5 opacity-50">·</span>
                  {pendingRestoreFile.diff.currentTeachersCount} →{' '}
                  <strong>{pendingRestoreFile.diff.snapshotTeachersCount}</strong> teachers
                  {pendingRestoreFile.exportedAt && (
                    <>
                      <span className="mx-1.5 opacity-50">·</span>
                      <span>
                        Exported {formatTimestamp(Date.parse(pendingRestoreFile.exportedAt) || Date.now())}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingRestoreFile(null)}
              disabled={isRestoring}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRestore()}
              disabled={isRestoring}
              className="px-3 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {isRestoring ? 'Restoring...' : 'Confirm & Restore Database'}
            </button>
          </div>
        </div>
      )}

      {/* Safety Snapshots & One-Click Rollback */}
      <div className="pt-2 border-t border-slate-100">
        <button
          type="button"
          data-testid="safety-snapshots-toggle"
          onClick={() => {
            const next = !showSnapshots;
            setShowSnapshots(next);
            if (next) {
              void loadSnapshots();
            }
          }}
          className="w-full flex items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            Safety Snapshots &amp; Rollback
          </span>
          {showSnapshots ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {showSnapshots && (
          <div
            data-testid="safety-snapshots-panel"
            className="mt-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600">
                Automatic checkpoints are created before every restore. Save a labeled checkpoint
                before major term edits (up to 10 recent checkpoints kept).
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="text"
                  data-testid="snapshot-reason-input"
                  value={customSnapshotReason}
                  onChange={(e) => setCustomSnapshotReason(e.target.value)}
                  maxLength={80}
                  placeholder="Optional label (e.g. Before Term 2)"
                  className="w-48 sm:w-52 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  data-testid="create-snapshot-now-btn"
                  onClick={() => void handleCreateSnapshot()}
                  disabled={isCreatingSnapshot}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isCreatingSnapshot ? 'Saving...' : 'Save Checkpoint'}
                </button>
              </div>
            </div>

            {isLoadingSnapshots ? (
              <div className="text-xs text-slate-500 py-2">Loading server checkpoints...</div>
            ) : snapshots.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No checkpoints saved yet. Click Save Checkpoint to create your first rollback point.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 border border-slate-200/80 rounded-lg bg-white overflow-hidden">
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    data-testid="snapshot-row"
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{snap.reason}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatTimestamp(snap.createdAt)} · {snap.studentsCount} students ·{' '}
                        {snap.examsCount} exams
                        {typeof snap.mediaAssetsCount === 'number'
                          ? ` · ${snap.mediaAssetsCount} media`
                          : ''}{' '}
                        · {formatBytes(snap.byteSize)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {confirmRollbackId === snap.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmRollbackId(null);
                              setRollbackDiffPreview(null);
                            }}
                            disabled={isRollingBackId === snap.id}
                            className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRestoreSnapshot(snap.id)}
                            disabled={isRollingBackId === snap.id}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer disabled:opacity-60"
                          >
                            {isRollingBackId === snap.id ? 'Restoring...' : 'Confirm Rollback'}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDownloadSnapshot(snap.id)}
                            title="Download checkpoint JSON"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePreviewRollback(snap.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Rollback
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete checkpoint ${snap.reason}`}
                            onClick={() => void handleDeleteSnapshot(snap.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    {confirmRollbackId === snap.id && (
                      <div
                        data-testid="snapshot-diff-preview"
                        className="w-full mt-1.5 px-2.5 py-2 rounded-lg bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 tabular-nums"
                      >
                        {isLoadingRollbackDiff ? (
                          <span>Comparing checkpoint against current school database...</span>
                        ) : rollbackDiffPreview && rollbackDiffPreview.snapshotId === snap.id ? (
                          <span>
                            <strong>Rollback Preview:</strong>{' '}
                            {rollbackDiffPreview.currentStudentsCount} →{' '}
                            <strong>{rollbackDiffPreview.snapshotStudentsCount}</strong> students
                            {(rollbackDiffPreview.studentsRestoredCount > 0 ||
                              rollbackDiffPreview.studentsRemovedCount > 0) && (
                              <span>
                                {' '}
                                (+{rollbackDiffPreview.studentsRestoredCount} restored, -
                                {rollbackDiffPreview.studentsRemovedCount} removed)
                              </span>
                            )}
                            <span className="mx-1.5 opacity-50">·</span>
                            {rollbackDiffPreview.currentExamsCount} →{' '}
                            <strong>{rollbackDiffPreview.snapshotExamsCount}</strong> exams
                            <span className="mx-1.5 opacity-50">·</span>
                            {rollbackDiffPreview.currentTeachersCount} →{' '}
                            <strong>{rollbackDiffPreview.snapshotTeachersCount}</strong> teachers
                          </span>
                        ) : (
                          <span>
                            A fresh Pre-Rollback Auto checkpoint will be saved automatically before
                            restoring this version.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible 24/7 Self-Healing & Auto-Repair Guardian */}
      <div className="pt-2 border-t border-slate-100">
        <button
          type="button"
          data-testid="self-healing-toggle"
          onClick={() => {
            const next = !showSelfHealing;
            setShowSelfHealing(next);
            if (next && !watchdogStatus) {
              void loadWatchdogStatus(false);
            }
          }}
          className="w-full flex items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            24/7 Self-Healing &amp; Auto-Repair Guardian
            {watchdogStatus && watchdogStatus.totalIssuesFixed > 0 ? (
              <span className="text-[11px] font-semibold text-blue-700">
                ({watchdogStatus.totalIssuesFixed} auto-fixed)
              </span>
            ) : null}
          </span>
          {showSelfHealing ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {showSelfHealing && (
          <div
            data-testid="self-healing-panel"
            className="mt-2 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <div className="font-semibold text-slate-900 flex items-center gap-2">
                  <span>
                    {watchdogStatus?.active
                      ? '24/7 Background Watchdog Active'
                      : 'Self-Healing Guardian Ready'}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-700">
                    · Checks every 5 min
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Continuously validates SQLite integrity, student/class links, marks bounds,
                  report card templates, media files, and browser caches — automatically saving a
                  safety snapshot before repairing any anomaly.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="self-healing-scan-btn"
                  onClick={() => void loadWatchdogStatus(true)}
                  disabled={isScanningRepair || isAutoRepairing}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <Activity className={`w-3 h-3 ${isScanningRepair ? 'animate-pulse text-blue-600' : ''}`} />
                  {isScanningRepair ? 'Scanning...' : 'Scan Only'}
                </button>
                <button
                  type="button"
                  data-testid="self-healing-repair-btn"
                  onClick={() => void handleAutoRepair()}
                  disabled={isAutoRepairing}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className={`w-3 h-3 ${isAutoRepairing ? 'animate-spin' : ''}`} />
                  {isAutoRepairing ? 'Repairing...' : 'Scan & Auto-Repair Now'}
                </button>
                <button
                  type="button"
                  onClick={() => void loadWatchdogStatus(false)}
                  disabled={isLoadingWatchdog}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingWatchdog ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {watchdogStatus && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/80">
                  <div className="text-slate-500">Current Health</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5 capitalize">
                    {watchdogStatus.lastStatus}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/80">
                  <div className="text-slate-500">Checks Run</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">
                    {watchdogStatus.totalChecksRun}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/80">
                  <div className="text-slate-500">Issues Auto-Fixed</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">
                    {watchdogStatus.totalIssuesFixed}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/80">
                  <div className="text-slate-500">Last Check</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">
                    {watchdogStatus.lastCheckAt ? formatTimestamp(watchdogStatus.lastCheckAt) : 'Pending'}
                  </div>
                </div>
              </div>
            )}

            {latestRepairReport && (
              <div
                data-testid="latest-repair-report"
                className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                  latestRepairReport.ok && latestRepairReport.issuesDetected === 0
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-blue-50/70 border-blue-200 text-blue-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{latestRepairReport.summary}</span>
                  <span className="text-[11px] opacity-75 tabular-nums shrink-0">
                    {latestRepairReport.durationMs} ms · SQLite {latestRepairReport.sqliteQuickCheck}
                  </span>
                </div>
                {latestRepairReport.actions.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-current/10 text-[11px]">
                    {latestRepairReport.actions.map((act) => (
                      <li key={act.id} className="flex items-center justify-between gap-2">
                        <span>{act.description}</span>
                        <span className="font-medium shrink-0">
                          {act.fixed ? 'Repaired' : act.severity === 'critical' ? 'Action Needed' : 'Detected'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {moduleProbes && moduleProbes.probes.length > 0 && (
              <div data-testid="module-probes-grid" className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">
                    Live ERP Module Probes ({moduleProbes.healthyCount}/{moduleProbes.probes.length} healthy)
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {moduleProbes.totalDurationMs} ms
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                  {moduleProbes.probes.map((probe) => (
                    <div
                      key={probe.id}
                      className={`px-2.5 py-2 rounded-lg border bg-white ${
                        probe.status === 'healthy'
                          ? 'border-slate-200/80'
                          : probe.status === 'warning'
                            ? 'border-amber-200 bg-amber-50/40'
                            : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-800 truncate">{probe.module}</span>
                        <span
                          className={`text-[10px] font-semibold uppercase shrink-0 ${
                            probe.status === 'healthy'
                              ? 'text-emerald-700'
                              : probe.status === 'warning'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {probe.status}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 truncate" title={probe.summary}>
                        {probe.summary}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {watchdogStatus && watchdogStatus.recentClientRecoveries.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700">
                  Recent Browser &amp; API Auto-Recoveries ({watchdogStatus.recentClientRecoveries.length})
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg bg-white max-h-40 overflow-y-auto">
                  {watchdogStatus.recentClientRecoveries.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800">{ev.actor}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="text-slate-600">{ev.recoveryAction}</span>
                        <span className="text-slate-400 mx-1">—</span>
                        <span className="text-slate-500">{ev.message}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleDiagnoseBug({ eventId: ev.id })}
                          disabled={isDiagnosingBug}
                          className="text-[10px] font-semibold text-blue-700 hover:text-blue-900 underline cursor-pointer disabled:opacity-50"
                        >
                          Diagnose
                        </button>
                        <span className="text-slate-400 tabular-nums">
                          {formatTimestamp(ev.recordedAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Bug Doctor & Developer Fix Prompt Generator */}
            <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
              <div className="text-[11px] font-semibold text-slate-800">
                AI Bug Doctor &amp; Code Fix Report
              </div>
              <p className="text-[11px] text-slate-500">
                Describe any issue or click <strong>Diagnose</strong> on a captured error above to
                identify the likely code cause and generate a ready-to-paste fix prompt.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-testid="bug-doctor-input"
                  value={bugDoctorInput}
                  onChange={(e) => setBugDoctorInput(e.target.value)}
                  placeholder="Describe a bug or paste an error message..."
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  data-testid="bug-doctor-submit-btn"
                  onClick={() => void handleDiagnoseBug()}
                  disabled={isDiagnosingBug || !bugDoctorInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Activity className={`w-3.5 h-3.5 ${isDiagnosingBug ? 'animate-pulse' : ''}`} />
                  {isDiagnosingBug ? 'Diagnosing...' : 'Diagnose Bug'}
                </button>
              </div>

              {bugDoctorError && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  {bugDoctorError}
                </div>
              )}

              {bugDiagnosis && (
                <div
                  data-testid="bug-doctor-result"
                  className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      {bugDiagnosis.title}
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-slate-600 font-medium">{bugDiagnosis.probableArea}</span>
                    </div>
                    <span className="text-[11px] font-semibold uppercase text-blue-700">
                      {bugDiagnosis.severity} priority
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    <strong className="text-slate-800">Likely Cause:</strong> {bugDiagnosis.rootCause}
                  </p>
                  {bugDiagnosis.immediateSteps.length > 0 && (
                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div className="font-semibold text-slate-800">Safe Steps Right Now:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {bugDiagnosis.immediateSteps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-800">
                        Ready-to-Paste Developer Fix Prompt
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyFixPrompt(bugDiagnosis.developerFixPrompt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                      >
                        {copiedFixPrompt ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy Fix Prompt
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-700 whitespace-pre-wrap font-mono">
                      {bugDiagnosis.developerFixPrompt}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
