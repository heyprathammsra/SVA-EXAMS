import { describe, expect, test } from 'bun:test';
import {
  formatBackupAgeLabel,
  getLocalDateStamp,
  mergePendingMarkDeltas,
  shouldShowDailyBackupReminder,
} from './exam-safety-helpers';
import type { MarkDeltaItem } from './marks-delta';

describe('exam-safety-helpers', () => {
  test('getLocalDateStamp formats YYYY-MM-DD using local calendar fields', () => {
    const d = new Date(2026, 2, 5, 14, 30, 0); // March 5, 2026 local
    expect(getLocalDateStamp(d)).toBe('2026-03-05');
  });

  test('formatBackupAgeLabel returns plain human-readable backup age', () => {
    const now = new Date(2026, 11, 11, 10, 0, 0); // 2026-12-11
    expect(formatBackupAgeLabel(null, now)).toBe('Not saved yet');
    expect(formatBackupAgeLabel('2026-12-11', now)).toBe('Saved today');
    expect(formatBackupAgeLabel('2026-12-10', now)).toBe('Yesterday');
    expect(formatBackupAgeLabel('2026-12-07', now)).toBe('4 days ago');
  });

  test('shouldShowDailyBackupReminder hides after today backup or today snooze', () => {
    const now = new Date(2026, 11, 11, 10, 0, 0);
    expect(shouldShowDailyBackupReminder({ lastBackupDate: null, snoozedDate: null, now })).toBe(true);
    expect(
      shouldShowDailyBackupReminder({ lastBackupDate: '2026-12-11', snoozedDate: null, now })
    ).toBe(false);
    expect(
      shouldShowDailyBackupReminder({ lastBackupDate: '2026-12-09', snoozedDate: '2026-12-11', now })
    ).toBe(false);
    expect(
      shouldShowDailyBackupReminder({ lastBackupDate: '2026-12-10', snoozedDate: '2026-12-10', now })
    ).toBe(true);
  });

  test('mergePendingMarkDeltas deduplicates repeated offline edits to the same student cell', () => {
    const existing: MarkDeltaItem[] = [
      { kind: 'subject_mark', examId: 'SA-1', studentId: 's1', subject: 'Maths', value: 7 },
      { kind: 'student_remark', examId: 'SA-1', studentId: 's1', remark: 'Good' },
    ];
    const incoming: MarkDeltaItem[] = [
      { kind: 'subject_mark', examId: 'SA-1', studentId: 's1', subject: 'Maths', value: 78 },
      { kind: 'subject_mark', examId: 'SA-1', studentId: 's2', subject: 'Science', value: 92 },
    ];

    const merged = mergePendingMarkDeltas(existing, incoming);
    expect(merged).toHaveLength(3);
    expect(merged[0]).toEqual({
      kind: 'subject_mark',
      examId: 'SA-1',
      studentId: 's1',
      subject: 'Maths',
      value: 78,
    });
    expect(merged[1]).toEqual({
      kind: 'student_remark',
      examId: 'SA-1',
      studentId: 's1',
      remark: 'Good',
    });
    expect(merged[2]).toEqual({
      kind: 'subject_mark',
      examId: 'SA-1',
      studentId: 's2',
      subject: 'Science',
      value: 92,
    });
  });
});
