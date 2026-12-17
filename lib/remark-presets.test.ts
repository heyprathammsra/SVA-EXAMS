import { describe, expect, test } from 'bun:test';
import { SqliteSchoolDatabaseAdapter } from './db/sqlite-adapter';
import {
  CustomRemarkPreset,
  getRemarkPresetsForCell,
  isPresetDuplicate,
  sanitizePresetSubject,
  sanitizeRemarkPresetText,
} from './remark-presets';

describe('remark-presets', () => {
  test('sanitizes preset text and subject cleanly', () => {
    expect(sanitizeRemarkPresetText('  <script>alert(1)</script>Great   progress in Algebra!  ')).toBe(
      'Great progress in Algebra!'
    );
    expect(sanitizePresetSubject('All Subjects')).toBeNull();
    expect(sanitizePresetSubject('  Science  ')).toBe('Science');
  });

  test('filters and prioritizes exact subject matches before general presets', () => {
    const presets: CustomRemarkPreset[] = [
      {
        id: 'p1',
        text: 'General subject remark.',
        scope: 'subject',
        subject: null,
        createdBy: 't1',
        createdByName: 'Pratham',
        createdAt: 200,
      },
      {
        id: 'p2',
        text: 'Strong problem-solving in Mathematics.',
        scope: 'subject',
        subject: 'Mathematics',
        createdBy: 't1',
        createdByName: 'Pratham',
        createdAt: 100,
      },
      {
        id: 'p3',
        text: 'Great science lab work.',
        scope: 'subject',
        subject: 'Science',
        createdBy: 't2',
        createdByName: 'Riya',
        createdAt: 300,
      },
      {
        id: 'p4',
        text: 'Polite class monitor.',
        scope: 'class_teacher',
        subject: null,
        createdBy: 'admin',
        createdByName: 'Admin',
        createdAt: 400,
      },
    ];

    const mathList = getRemarkPresetsForCell({
      customPresets: presets,
      scope: 'subject',
      subjectName: 'Mathematics',
    });
    expect(mathList.customPresets.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(mathList.defaultPresets.length).toBeGreaterThan(0);

    const ctList = getRemarkPresetsForCell({
      customPresets: presets,
      scope: 'class_teacher',
    });
    expect(ctList.customPresets.map((p) => p.id)).toEqual(['p4']);
    expect(ctList.defaultPresets.length).toBeGreaterThan(0);
  });

  test('detects duplicates case-insensitively', () => {
    const list: CustomRemarkPreset[] = [
      {
        id: 'p1',
        text: 'Excellent lab work.',
        scope: 'subject',
        subject: 'Science',
        createdBy: 't1',
        createdByName: 'Teacher',
        createdAt: 100,
      },
    ];
    expect(
      isPresetDuplicate(list, {
        text: '  excellent   lab work. ',
        scope: 'subject',
        subject: 'science',
      })
    ).toBe(true);
    expect(
      isPresetDuplicate(list, {
        text: 'Excellent lab work.',
        scope: 'subject',
        subject: 'Mathematics',
      })
    ).toBe(false);
  });

  test('persists, deduplicates, and deletes remark presets in SQLite', () => {
    const db = new SqliteSchoolDatabaseAdapter(':memory:');
    try {
      expect(db.listRemarkPresets()).toEqual([]);

      const afterFirst = db.saveRemarkPreset({
        id: 'rp_1',
        text: 'Neat diagrams and clear explanations.',
        scope: 'subject',
        subject: 'Science',
        createdBy: 'pratham',
        createdByName: 'Pratham',
        createdAt: 1000,
      });
      expect(afterFirst).toHaveLength(1);
      expect(afterFirst[0].text).toBe('Neat diagrams and clear explanations.');

      // Duplicate text + scope + subject replaces cleanly instead of duplicating
      const afterDup = db.saveRemarkPreset({
        id: 'rp_2',
        text: 'Neat diagrams and clear explanations.',
        scope: 'subject',
        subject: 'Science',
        createdBy: 'pratham',
        createdByName: 'Pratham',
        createdAt: 2000,
      });
      expect(afterDup).toHaveLength(1);

      const del = db.deleteRemarkPreset(afterDup[0].id);
      expect(del.deleted).toBe(true);
      expect(del.presets).toHaveLength(0);
    } finally {
      db.close();
    }
  });
});
