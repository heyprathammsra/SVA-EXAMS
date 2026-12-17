import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIT_RETENTION_MS,
  MARK_EDIT_GRACE_MS,
  buildStaffSessionSummaries,
  evaluateMarkCellChange,
  formatAuditActionLabel,
  formatDurationCompact,
  formatEditedMarkTooltip,
  formatPagePathLabel,
  formatRelativeTimeCompact,
  getActionsForAuditCategory,
  isEditedMarkHighlightActive,
  maskClientIpForAudit,
  sanitizeCsvCellForAudit,
  summarizeMarkDeltasForAudit,
} from './audit-retention';

test('maskClientIpForAudit redacts final octet for IPv4 and preserves loopback markers cleanly', () => {
  assert.equal(maskClientIpForAudit('192.168.1.42'), '192.168.1.*');
  assert.equal(maskClientIpForAudit('::ffff:10.0.4.88'), '10.0.4.*');
  assert.equal(maskClientIpForAudit('127.0.0.1'), '127.0.0.*');
  assert.equal(maskClientIpForAudit('::1'), 'local-loopback');
  assert.equal(maskClientIpForAudit(''), 'local-client');
});

test('evaluateMarkCellChange treats initial fill as baseline without highlight', () => {
  const now = 1_800_000_000_000;
  const res = evaluateMarkCellChange({
    existingFirstFilledAt: null,
    existingCurrentValue: '',
    existingEditedAfter1h: false,
    existingEditedAt: null,
    existingPrevValue: '',
    nextValue: '18',
    nowMs: now,
  });

  assert.equal(res.shouldKeepRow, true);
  assert.equal(res.firstFilledAt, now);
  assert.equal(res.currentValue, '18');
  assert.equal(res.editedAfter1h, false);
  assert.equal(res.shouldEmitAuditEvent, false);
});

test('evaluateMarkCellChange suppresses highlight for edits within 1 hour', () => {
  const filledAt = 1_800_000_000_000;
  const withinGrace = filledAt + MARK_EDIT_GRACE_MS - 1_000;
  const res = evaluateMarkCellChange({
    existingFirstFilledAt: filledAt,
    existingCurrentValue: '18',
    existingEditedAfter1h: false,
    existingEditedAt: null,
    existingPrevValue: '',
    nextValue: '19',
    nowMs: withinGrace,
  });

  assert.equal(res.shouldKeepRow, true);
  assert.equal(res.firstFilledAt, filledAt);
  assert.equal(res.currentValue, '19');
  assert.equal(res.editedAfter1h, false);
  assert.equal(res.editedAt, null);
  assert.equal(res.shouldEmitAuditEvent, false);
});

test('evaluateMarkCellChange flags edits at or after 1 hour and emits audit event', () => {
  const filledAt = 1_800_000_000_000;
  const afterGrace = filledAt + MARK_EDIT_GRACE_MS;
  const res = evaluateMarkCellChange({
    existingFirstFilledAt: filledAt,
    existingCurrentValue: '18',
    existingEditedAfter1h: false,
    existingEditedAt: null,
    existingPrevValue: '',
    nextValue: '15',
    nowMs: afterGrace,
  });

  assert.equal(res.shouldKeepRow, true);
  assert.equal(res.firstFilledAt, filledAt);
  assert.equal(res.currentValue, '15');
  assert.equal(res.prevValue, '18');
  assert.equal(res.editedAfter1h, true);
  assert.equal(res.editedAt, afterGrace);
  assert.equal(res.shouldEmitAuditEvent, true);
});

test('isEditedMarkHighlightActive expires automatically after 7 days', () => {
  const now = 1_800_000_000_000;
  assert.equal(isEditedMarkHighlightActive(true, now - 6 * 24 * 3_600_000, now), true);
  assert.equal(isEditedMarkHighlightActive(true, now - AUDIT_RETENTION_MS - 1, now), false);
  assert.equal(isEditedMarkHighlightActive(false, now, now), false);
});

test('audit category filters, labels, and tooltips map consistently', () => {
  const alerts = getActionsForAuditCategory('alerts');
  assert.ok(alerts?.includes('marks.edited'));
  assert.ok(alerts?.includes('auth.failed'));
  assert.equal(getActionsForAuditCategory('all'), null);
  assert.equal(formatAuditActionLabel('auth.close'), 'App Closed');
  assert.equal(formatAuditActionLabel('marks.edited'), 'Marks Edited (>1h)');
  const tip = formatEditedMarkTooltip({
    prevValue: '18',
    newValue: '15',
    editedBy: 'admin',
    editedAt: 1_800_000_000_000,
  });
  assert.ok(tip.includes('Changed after 1h: 18 → 15 by admin'));
});

test('duration, relative time, and page path labels format cleanly', () => {
  assert.equal(formatDurationCompact(18_000), '18s');
  assert.equal(formatDurationCompact(14 * 60_000), '14m');
  assert.equal(formatDurationCompact(95 * 60_000), '1h 35m');
  assert.equal(formatDurationCompact(27 * 3_600_000), '1d 3h');

  const now = 1_800_000_000_000;
  assert.equal(formatRelativeTimeCompact(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeTimeCompact(now - 7 * 60_000, now), '7m ago');
  assert.equal(formatRelativeTimeCompact(now - 3 * 3_600_000, now), '3h ago');
  assert.equal(formatRelativeTimeCompact(now - 2 * 24 * 3_600_000, now), '2d ago');

  assert.equal(formatPagePathLabel('/'), 'Marks Entry');
  assert.equal(formatPagePathLabel('/settings'), 'Settings');
  assert.equal(formatPagePathLabel('/designer?exam=PT-3'), 'Report Card Designer');
});

test('summarizeMarkDeltasForAudit formats clear human-readable staff work descriptions', () => {
  const single = summarizeMarkDeltasForAudit({
    marksCount: 1,
    subjects: ['Maths'],
    examIds: ['PT-3'],
    sections: ['Class 6 Sparkle'],
    singleMarkDetail: {
      studentLabel: 'Aarav (Roll 1)',
      subjectName: 'Maths',
      examId: 'PT-3',
      valueLabel: '18',
      section: 'Class 6 Sparkle',
    },
    remarksCount: 0,
    studentPatchesCount: 0,
    studentUpsertsCount: 0,
    studentDeletesCount: 0,
    examConfigIds: [],
  });
  assert.equal(single, 'Entered Maths (PT-3) for Aarav (Roll 1) · Class 6 Sparkle: 18');

  const batch = summarizeMarkDeltasForAudit({
    marksCount: 12,
    subjects: ['Science'],
    examIds: ['SA-1'],
    sections: ['Class 7 Topaz'],
    remarksCount: 2,
    studentPatchesCount: 0,
    studentUpsertsCount: 0,
    studentDeletesCount: 0,
    examConfigIds: [],
  });
  assert.equal(
    batch,
    'Saved 12 Science marks in SA-1 · Class 7 Topaz · Updated remarks for 2 students in SA-1'
  );
});

test('buildStaffSessionSummaries rolls up sign-ins, close times, work, and post-1h edits per staff', () => {
  const base = 1_800_000_000_000;
  const summaries = buildStaffSessionSummaries([
    { actor: 'ravi', role: 'teacher', action: 'auth.login', summary: 'ravi signed in', source: '10.0.0.*', createdAt: base - 3_600_000 },
    { actor: 'ravi', role: 'teacher', action: 'delta_update', summary: 'Saved 10 Maths marks in PT-3', source: '10.0.0.*', createdAt: base - 1_800_000 },
    { actor: 'ravi', role: 'teacher', action: 'marks.edited', summary: 'Changed Maths (PT-3): 15 → 18', source: '10.0.0.*', createdAt: base - 900_000 },
    { actor: 'ravi', role: 'teacher', action: 'auth.close', summary: 'ravi closed the webapp', source: '10.0.0.*', createdAt: base - 60_000 },
    { actor: 'unknown', role: 'anonymous', action: 'auth.failed', summary: 'Failed login', source: '1.2.3.*', createdAt: base },
  ]);

  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].actor, 'ravi');
  assert.equal(summaries[0].lastLoginAt, base - 3_600_000);
  assert.equal(summaries[0].lastCloseAt, base - 60_000);
  assert.equal(summaries[0].lastCloseAction, 'auth.close');
  assert.equal(summaries[0].workEventsCount, 2);
  assert.equal(summaries[0].post1hMarkEditsCount, 1);
  assert.equal(summaries[0].latestWorkSummary, 'Changed Maths (PT-3): 15 → 18');
});

test('sanitizeCsvCellForAudit neutralizes formula injection prefixes and escapes quotes', () => {
  assert.equal(sanitizeCsvCellForAudit('=CMD()'), '"\'=CMD()"');
  assert.equal(sanitizeCsvCellForAudit('+1234'), '"\'+1234"');
  assert.equal(sanitizeCsvCellForAudit('Normal "quoted" text'), '"Normal ""quoted"" text"');
});

