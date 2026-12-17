import type { MarkDeltaItem } from './marks-delta-shared';

export const LAST_BACKUP_DATE_STORAGE_KEY = 'sva_erp_last_backup_download_date';
export const BACKUP_SNOOZE_DATE_STORAGE_KEY = 'sva_erp_backup_reminder_snoozed_date';

/**
 * Returns local calendar date in YYYY-MM-DD format so daily backup reminders
 * align with the school's local day rather than UTC midnight.
 */
export function getLocalDateStamp(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a YYYY-MM-DD backup date stamp into plain, friendly text.
 */
export function formatBackupAgeLabel(
  lastBackupDate: string | null | undefined,
  now: Date = new Date()
): string {
  if (!lastBackupDate || !/^\d{4}-\d{2}-\d{2}$/.test(lastBackupDate)) {
    return 'Not saved yet';
  }
  const todayStamp = getLocalDateStamp(now);
  if (lastBackupDate === todayStamp) {
    return 'Saved today';
  }
  const [y, m, d] = lastBackupDate.split('-').map(Number);
  const lastMidnight = new Date(y, m - 1, d).getTime();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((todayMidnight - lastMidnight) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Saved today';
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
}

/**
 * Returns true if the daily backup reminder should be shown for today.
 */
export function shouldShowDailyBackupReminder(params: {
  lastBackupDate: string | null | undefined;
  snoozedDate: string | null | undefined;
  now?: Date;
}): boolean {
  const todayStamp = getLocalDateStamp(params.now);
  if (params.lastBackupDate === todayStamp) return false;
  if (params.snoozedDate === todayStamp) return false;
  return true;
}

/**
 * Computes a deduplication key for a mark delta item so repeated offline edits
 * to the exact same student cell collapse into the latest value.
 */
function getMarkDeltaMergeKey(item: MarkDeltaItem): string | null {
  if (item.kind === 'subject_mark') {
    return `m:${item.examId}:${item.studentId}:${item.subject}`;
  }
  if (item.kind === 'student_remark') {
    return `r:${item.examId || ''}:${item.studentId}:${item.subject || ''}`;
  }
  if (item.kind === 'internal_breakdown') {
    return `b:${item.examId}:${item.studentId}:${item.subject}`;
  }
  if (item.kind === 'student_upsert') {
    return `su:${item.student.id}`;
  }
  if (item.kind === 'student_delete') {
    return `sd:${item.studentId}`;
  }
  if (item.kind === 'exam_config_upsert') {
    return `ec:${item.examId}`;
  }
  if (item.kind === 'live_exam_change') {
    return 'live_exam_change';
  }
  return null;
}

/**
 * Merges incoming failed deltas into an existing offline retry queue while
 * keeping the newest value for any repeated cell edit.
 */
export function mergePendingMarkDeltas(
  existing: MarkDeltaItem[],
  incoming: MarkDeltaItem[]
): MarkDeltaItem[] {
  if (incoming.length === 0) return existing.slice();
  const merged: MarkDeltaItem[] = [];
  const keyToIndex = new Map<string, number>();

  for (const item of [...existing, ...incoming]) {
    const key = getMarkDeltaMergeKey(item);
    if (key && keyToIndex.has(key)) {
      merged[keyToIndex.get(key)!] = item;
    } else {
      if (key) {
        keyToIndex.set(key, merged.length);
      }
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Records today's date in localStorage when the admin downloads a backup or Excel sheet.
 */
export function markBackupCompletedToday(now: Date = new Date()): string {
  const today = getLocalDateStamp(now);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LAST_BACKUP_DATE_STORAGE_KEY, today);
    } catch {}
  }
  return today;
}

/**
 * Snoozes the daily backup reminder for the rest of today.
 */
export function snoozeBackupReminderToday(now: Date = new Date()): string {
  const today = getLocalDateStamp(now);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BACKUP_SNOOZE_DATE_STORAGE_KEY, today);
    } catch {}
  }
  return today;
}
