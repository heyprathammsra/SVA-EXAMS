export const AUDIT_RETENTION_DAYS = 7;
export const AUDIT_RETENTION_MS = AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const MARK_EDIT_GRACE_MS = 60 * 60 * 1000;

export type AuditCategoryFilter = 'all' | 'access' | 'marks' | 'exports' | 'admin' | 'alerts';

export function maskClientIpForAudit(rawIp: string | null | undefined): string {
  const cleaned = String(rawIp || '').trim();
  if (!cleaned || cleaned === 'local-client') {
    return 'local-client';
  }
  const withoutMappedPrefix = cleaned.toLowerCase().startsWith('::ffff:')
    ? cleaned.slice(7)
    : cleaned;

  if (withoutMappedPrefix === '::1' || withoutMappedPrefix === '127.0.0.1') {
    return withoutMappedPrefix === '::1' ? 'local-loopback' : '127.0.0.*';
  }

  const ipv4Match = withoutMappedPrefix.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return `${ipv4Match[1]}.${ipv4Match[2]}.${ipv4Match[3]}.*`;
  }

  if (withoutMappedPrefix.includes(':')) {
    const parts = withoutMappedPrefix.split(':').filter(Boolean);
    const prefix = parts.slice(0, 3).join(':') || 'ipv6';
    return `${prefix}:****`.slice(0, 40);
  }

  return withoutMappedPrefix.slice(0, 40);
}

export function normalizeMarkValueForAudit(
  value: number | 'AB' | string | null | undefined
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const trimmed = String(value).trim();
  if (!trimmed) return '';
  if (trimmed.toUpperCase() === 'AB') return 'AB';
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? String(parsed) : trimmed;
}

export interface MarkCellChangeEvaluationInput {
  existingFirstFilledAt: number | null;
  existingCurrentValue: string;
  existingEditedAfter1h: boolean;
  existingEditedAt: number | null;
  existingPrevValue: string;
  nextValue: string;
  nowMs: number;
  graceMs?: number;
}

export interface MarkCellChangeEvaluationResult {
  shouldKeepRow: boolean;
  firstFilledAt: number;
  currentValue: string;
  editedAfter1h: boolean;
  editedAt: number | null;
  prevValue: string;
  shouldEmitAuditEvent: boolean;
}

export function evaluateMarkCellChange(
  input: MarkCellChangeEvaluationInput
): MarkCellChangeEvaluationResult {
  const graceMs =
    typeof input.graceMs === 'number' && Number.isFinite(input.graceMs) && input.graceMs >= 0
      ? input.graceMs
      : MARK_EDIT_GRACE_MS;

  const prev = normalizeMarkValueForAudit(input.existingCurrentValue);
  const next = normalizeMarkValueForAudit(input.nextValue);
  const nowMs = Math.floor(input.nowMs);

  // Never filled before
  if (input.existingFirstFilledAt === null || !Number.isFinite(input.existingFirstFilledAt)) {
    if (!next) {
      return {
        shouldKeepRow: false,
        firstFilledAt: nowMs,
        currentValue: '',
        editedAfter1h: false,
        editedAt: null,
        prevValue: '',
        shouldEmitAuditEvent: false,
      };
    }
    return {
      shouldKeepRow: true,
      firstFilledAt: nowMs,
      currentValue: next,
      editedAfter1h: false,
      editedAt: null,
      prevValue: '',
      shouldEmitAuditEvent: false,
    };
  }

  const firstFilledAt = Math.floor(input.existingFirstFilledAt);

  // Value unchanged
  if (prev === next) {
    return {
      shouldKeepRow: Boolean(next) || input.existingEditedAfter1h,
      firstFilledAt,
      currentValue: next,
      editedAfter1h: input.existingEditedAfter1h,
      editedAt: input.existingEditedAt,
      prevValue: input.existingPrevValue,
      shouldEmitAuditEvent: false,
    };
  }

  const elapsedMs = nowMs - firstFilledAt;
  const isPostGraceEdit = elapsedMs >= graceMs;

  if (isPostGraceEdit) {
    return {
      shouldKeepRow: true,
      firstFilledAt,
      currentValue: next,
      editedAfter1h: true,
      editedAt: nowMs,
      prevValue: prev,
      shouldEmitAuditEvent: true,
    };
  }

  // Within 1-hour grace window
  if (!next && !input.existingEditedAfter1h) {
    return {
      shouldKeepRow: false,
      firstFilledAt: nowMs,
      currentValue: '',
      editedAfter1h: false,
      editedAt: null,
      prevValue: '',
      shouldEmitAuditEvent: false,
    };
  }

  return {
    shouldKeepRow: true,
    firstFilledAt,
    currentValue: next,
    editedAfter1h: input.existingEditedAfter1h,
    editedAt: input.existingEditedAt,
    prevValue: input.existingPrevValue,
    shouldEmitAuditEvent: false,
  };
}

export function isAuditRecordExpired(createdAt: number, nowMs: number = Date.now()): boolean {
  if (!Number.isFinite(createdAt)) return true;
  return createdAt < nowMs - AUDIT_RETENTION_MS;
}

export function isEditedMarkHighlightActive(
  editedAfter1h: boolean,
  editedAt: number | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!editedAfter1h || typeof editedAt !== 'number' || !Number.isFinite(editedAt)) {
    return false;
  }
  return editedAt >= nowMs - AUDIT_RETENTION_MS;
}

const ACCESS_ACTIONS = new Set([
  'auth.login',
  'auth.logout',
  'auth.close',
  'auth.failed',
  'auth.rate_limited',
]);

const MARKS_ACTIONS = new Set(['delta_update', 'erp_state.save', 'marks.edited']);

const EXPORT_ACTIONS = new Set([
  'export.excel',
  'export.csv',
  'export.pdf',
  'backup.json',
  'backup.zip',
  'db.backup_export',
  'roster.export',
]);

const ADMIN_ACTIONS = new Set([
  'exam.lock',
  'exam.unlock',
  'erp_state.reset',
  'backup.restore',
  'db.backup_restore',
  'auto_repair.run',
  'teachers.update',
  'session.switch',
  'session.archive',
]);

const ALERT_ACTIONS = new Set([
  'marks.edited',
  'auth.failed',
  'auth.rate_limited',
  'exam.lock',
  'exam.unlock',
  'erp_state.reset',
  'backup.restore',
  'db.backup_restore',
]);

export function getActionsForAuditCategory(category: AuditCategoryFilter): string[] | null {
  switch (category) {
    case 'access':
      return Array.from(ACCESS_ACTIONS);
    case 'marks':
      return Array.from(MARKS_ACTIONS);
    case 'exports':
      return Array.from(EXPORT_ACTIONS);
    case 'admin':
      return Array.from(ADMIN_ACTIONS);
    case 'alerts':
      return Array.from(ALERT_ACTIONS);
    default:
      return null;
  }
}

export function formatAuditActionLabel(action: string): string {
  switch (action) {
    case 'auth.login':
      return 'Sign In';
    case 'auth.logout':
      return 'Sign Out';
    case 'auth.close':
      return 'App Closed';
    case 'auth.failed':
      return 'Failed Login';
    case 'auth.rate_limited':
      return 'Rate Limited';
    case 'marks.edited':
      return 'Marks Edited (>1h)';
    case 'delta_update':
      return 'Marks / Roster Saved';
    case 'erp_state.save':
      return 'Full State Saved';
    case 'erp_state.reset':
      return 'Database Reset';
    case 'export.excel':
      return 'Excel Export';
    case 'export.csv':
      return 'CSV Export';
    case 'export.pdf':
      return 'PDF Export';
    case 'backup.json':
      return 'JSON Backup';
    case 'backup.zip':
    case 'db.backup_export':
      return 'Backup Export';
    case 'backup.restore':
    case 'db.backup_restore':
      return 'Backup Restored';
    case 'roster.export':
      return 'Roster Export';
    case 'exam.lock':
      return 'Exam Locked';
    case 'exam.unlock':
      return 'Exam Unlocked';
    case 'auto_repair.run':
      return 'Auto-Repair';
    default:
      return action.replace(/[._]/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
}

export function formatEditedMarkTooltip(info: {
  prevValue: string;
  newValue: string;
  editedBy: string;
  editedAt: number | null;
}): string {
  const prevLabel = info.prevValue || 'blank';
  const nextLabel = info.newValue || 'blank';
  const actorLabel = info.editedBy || 'staff';
  const timeStr =
    typeof info.editedAt === 'number' && Number.isFinite(info.editedAt)
      ? new Date(info.editedAt).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  return `Changed after 1h: ${prevLabel} → ${nextLabel} by ${actorLabel}${timeStr ? ` (${timeStr})` : ''}`;
}

export function formatDurationCompact(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) return '';
  const totalSec = Math.floor(durationMs / 1000);
  if (totalSec < 60) return `${Math.max(1, totalSec)}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatRelativeTimeCompact(timestampMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(timestampMs)) return '';
  const diffMs = Math.max(0, nowMs - timestampMs);
  if (diffMs < 45_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatPagePathLabel(rawPath: string | null | undefined): string {
  const cleaned = String(rawPath || '').trim().split('?')[0].replace(/\/+$/, '') || '/';
  switch (cleaned) {
    case '/':
      return 'Marks Entry';
    case '/settings':
      return 'Settings';
    case '/designer':
    case '/report-card-designer':
      return 'Report Card Designer';
    case '/report-cards':
      return 'Report Cards';
    default:
      return cleaned.slice(0, 60);
  }
}

export interface MarkDeltaAuditSummaryInput {
  marksCount: number;
  subjects: string[];
  examIds: string[];
  sections: string[];
  singleMarkDetail?: {
    studentLabel: string;
    subjectName: string;
    examId: string;
    valueLabel: string;
    section?: string;
  } | null;
  remarksCount: number;
  singleRemarkStudent?: string | null;
  studentPatchesCount: number;
  studentUpsertsCount: number;
  singleUpsertStudent?: string | null;
  studentDeletesCount: number;
  examConfigIds: string[];
  liveExamChangedTo?: string | null;
}

export function summarizeMarkDeltasForAudit(input: MarkDeltaAuditSummaryInput): string {
  const parts: string[] = [];

  if (input.marksCount === 1 && input.singleMarkDetail) {
    const d = input.singleMarkDetail;
    const secPart = d.section ? ` · ${d.section}` : '';
    parts.push(
      `Entered ${d.subjectName} (${d.examId}) for ${d.studentLabel}${secPart}: ${d.valueLabel || 'cleared'}`
    );
  } else if (input.marksCount > 0) {
    const subLabel =
      input.subjects.length === 1
        ? `${input.subjects[0]} `
        : input.subjects.length > 1 && input.subjects.length <= 3
          ? `${input.subjects.join(', ')} `
          : '';
    const examLabel = input.examIds.length === 1 ? ` in ${input.examIds[0]}` : '';
    const secLabel = input.sections.length === 1 ? ` · ${input.sections[0]}` : '';
    parts.push(
      `Saved ${input.marksCount} ${subLabel}mark${input.marksCount === 1 ? '' : 's'}${examLabel}${secLabel}`
    );
  }

  if (input.remarksCount === 1 && input.singleRemarkStudent) {
    const examLabel = input.examIds.length === 1 ? ` (${input.examIds[0]})` : '';
    parts.push(`Updated remarks for ${input.singleRemarkStudent}${examLabel}`);
  } else if (input.remarksCount > 0) {
    const examLabel = input.examIds.length === 1 ? ` in ${input.examIds[0]}` : '';
    parts.push(`Updated remarks for ${input.remarksCount} students${examLabel}`);
  }

  if (input.studentUpsertsCount === 1 && input.singleUpsertStudent) {
    parts.push(`Saved student ${input.singleUpsertStudent}`);
  } else if (input.studentUpsertsCount > 0) {
    parts.push(`Saved ${input.studentUpsertsCount} students`);
  }

  if (input.studentPatchesCount > 0) {
    parts.push(
      `Updated ${input.studentPatchesCount} student profile${input.studentPatchesCount === 1 ? '' : 's'}`
    );
  }

  if (input.studentDeletesCount > 0) {
    parts.push(
      `Removed ${input.studentDeletesCount} student${input.studentDeletesCount === 1 ? '' : 's'}`
    );
  }

  if (input.examConfigIds.length > 0) {
    parts.push(`Updated exam settings (${input.examConfigIds.slice(0, 3).join(', ')})`);
  }

  if (input.liveExamChangedTo) {
    parts.push(`Switched live exam to ${input.liveExamChangedTo}`);
  }

  return parts.length > 0 ? parts.join(' · ') : 'Saved marks and roster changes';
}

export interface StaffAuditSummary {
  actor: string;
  role: string;
  lastLoginAt: number | null;
  lastCloseAt: number | null;
  lastCloseAction: 'auth.logout' | 'auth.close' | null;
  lastActivityAt: number;
  workEventsCount: number;
  post1hMarkEditsCount: number;
  exportsCount: number;
  latestWorkSummary: string;
  lastSource: string;
}

export function buildStaffSessionSummaries(
  logs: Array<{
    actor: string;
    role: string;
    action: string;
    summary: string;
    source?: string;
    createdAt: number;
  }>
): StaffAuditSummary[] {
  const map = new Map<string, StaffAuditSummary>();

  // Process newest first so first-seen timestamps represent latest events
  const sorted = [...logs].sort((a, b) => b.createdAt - a.createdAt);

  for (const log of sorted) {
    const actor = String(log.actor || '').trim();
    if (!actor || log.role === 'anonymous') continue;

    let entry = map.get(actor);
    if (!entry) {
      entry = {
        actor,
        role: log.role || 'staff',
        lastLoginAt: null,
        lastCloseAt: null,
        lastCloseAction: null,
        lastActivityAt: log.createdAt,
        workEventsCount: 0,
        post1hMarkEditsCount: 0,
        exportsCount: 0,
        latestWorkSummary: '',
        lastSource: log.source || '',
      };
      map.set(actor, entry);
    }

    if (log.createdAt > entry.lastActivityAt) {
      entry.lastActivityAt = log.createdAt;
    }
    if (!entry.lastSource && log.source) {
      entry.lastSource = log.source;
    }

    if (log.action === 'auth.login' && entry.lastLoginAt === null) {
      entry.lastLoginAt = log.createdAt;
    } else if (
      (log.action === 'auth.close' || log.action === 'auth.logout') &&
      entry.lastCloseAt === null
    ) {
      entry.lastCloseAt = log.createdAt;
      entry.lastCloseAction = log.action;
    }

    if (log.action === 'marks.edited') {
      entry.post1hMarkEditsCount += 1;
      entry.workEventsCount += 1;
      if (!entry.latestWorkSummary) {
        entry.latestWorkSummary = log.summary;
      }
    } else if (EXPORT_ACTIONS.has(log.action)) {
      entry.exportsCount += 1;
      entry.workEventsCount += 1;
      if (!entry.latestWorkSummary) {
        entry.latestWorkSummary = log.summary;
      }
    } else if (!ACCESS_ACTIONS.has(log.action)) {
      entry.workEventsCount += 1;
      if (!entry.latestWorkSummary) {
        entry.latestWorkSummary = log.summary;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
}

export function sanitizeCsvCellForAudit(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

