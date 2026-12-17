import { describe, expect, test } from 'bun:test';
import { runAllModuleProbes } from './module-probes';
import { SqliteSchoolDatabaseAdapter } from './sqlite-adapter';
import type { PersistedErpState } from '../erp-persistence';

function makeSampleState(): PersistedErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 1700000000000,
    selectedClass: 'Sparkle',
    selectedExam: 'PT-1',
    liveExamId: 'PT-1',
    classes: [{ id: 'Sparkle', section: 'Sparkle', grade: 'Class 6' }],
    examConfigs: {
      'PT-1': {
        id: 'PT-1',
        name: 'Periodic Test 1',
        code: 'PT-1',
        totalFormula: 'SUM',
        subjects: [
          { name: 'English', maxMarks: 25, passMarks: 8 },
          { name: 'Maths', maxMarks: 25, passMarks: 8 },
        ],
      },
    },
    students: [
      {
        id: 'STU-1',
        rollNo: '01',
        name: 'Aarav Sharma',
        admissionNo: 'ADM-01',
        class: 'Class 6',
        section: 'Sparkle',
        marks: { English: 22, Maths: 24 },
        breakdowns: {},
        subjectRemarks: {},
      },
    ],
    examMarksStore: {
      'PT-1': { 'STU-1': { English: 22, Maths: 24 } },
    },
    examBreakdownsStore: { 'PT-1': {} },
    examRemarksStore: { 'PT-1': {} },
  };
}

describe('Full-App Module Health Probes', () => {
  test('reports all 6 core ERP modules healthy on valid SQLite database', () => {
    const db = new SqliteSchoolDatabaseAdapter(':memory:');
    try {
      db.writeFullState(makeSampleState());
      const report = runAllModuleProbes(db);

      expect(report.ok).toBe(true);
      expect(report.probes).toHaveLength(6);
      expect(report.errorCount).toBe(0);
      expect(report.warningCount).toBe(0);
      expect(report.healthyCount).toBe(6);
    } finally {
      db.close();
    }
  });

  test('flags unmapped student sections as a warning in roster_classes probe', () => {
    const db = new SqliteSchoolDatabaseAdapter(':memory:');
    try {
      const state = makeSampleState();
      state.students[0].section = 'GhostSection';
      db.writeFullState(state);

      const report = runAllModuleProbes(db);
      const rosterProbe = report.probes.find((p) => p.id === 'roster_classes');
      expect(rosterProbe?.status).toBe('warning');
      expect(rosterProbe?.summary).toContain('1 unmapped section');
    } finally {
      db.close();
    }
  });
});
