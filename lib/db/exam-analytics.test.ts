import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PersistedErpState } from '../erp-persistence';
import { computeExamAnalyticsReport } from './exam-analytics';

function createAnalyticsFixture(): PersistedErpState {
  return {
    students: [
      {
        id: 's1',
        rollNo: '01',
        name: 'Aarav Sharma',
        admissionNo: 'ADM01',
        section: 'Sparkle',
        class: '6',
        marks: {},
      },
      {
        id: 's2',
        rollNo: '02',
        name: 'Bhavya Nair',
        admissionNo: 'ADM02',
        section: 'Sparkle',
        class: '6',
        marks: {},
      },
      {
        id: 's3',
        rollNo: '03',
        name: 'Chirag Verma',
        admissionNo: 'ADM03',
        section: 'Diamond',
        class: '7',
        marks: {},
      },
    ],
    classes: [
      { id: 'c1', grade: 'Class 6', section: 'Sparkle' },
      { id: 'c2', grade: 'Class 7', section: 'Diamond' },
    ],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        code: 'SA-1',
        name: 'Summative Assessment 1',
        subjects: [
          { name: 'Maths', maxMarks: 100, passMarks: 33 },
          { name: 'Science', maxMarks: 100, passMarks: 33 },
        ],
        totalFormula: 'SUM_ALL',
      },
    },
    examMarksStore: {
      'SA-1': {
        s1: { Maths: 94, Science: 92 }, // 93% Distinction, Pass
        s2: { Maths: 25, Science: 55 }, // 40%, Failed Maths
        s3: { Maths: 80, Science: 'AB' }, // 80/200 = 40%, Absent Science
      },
    },
    liveExamId: 'SA-1',
    selectedExam: 'SA-1',
    selectedClass: 'Sparkle',
    initialized: true,
    updatedAt: 1700000000000,
  } as unknown as PersistedErpState;
}

test('computeExamAnalyticsReport computes averages, pass rates, grades, subject stats, and attention lists accurately', () => {
  const state = createAnalyticsFixture();
  const report = computeExamAnalyticsReport({
    state,
    examId: 'SA-1',
    passThresholdPercent: 33,
    nowMs: 1700000011000,
  });

  assert.equal(report.examId, 'SA-1');
  assert.equal(report.totalStudents, 3);
  assert.equal(report.evaluatedStudents, 3);
  assert.equal(report.distinctionCount, 1);
  assert.equal(report.passCount, 2); // s1 and s3 (>=33% and 0 failed numeric subjects)
  assert.equal(report.failCount, 1); // s2 failed Maths
  assert.equal(report.topPerformers[0].studentId, 's1');
  assert.equal(report.topPerformers[0].percentage, 93);
  assert.equal(report.topPerformers[0].rank, 1);

  const maths = report.subjects.find((s) => s.subject === 'Maths');
  assert.ok(maths);
  assert.equal(maths.appearedCount, 3);
  assert.equal(maths.highestMarks, 94);
  assert.equal(maths.lowestMarks, 25);
  assert.equal(maths.failCount, 1);

  const science = report.subjects.find((s) => s.subject === 'Science');
  assert.ok(science);
  assert.equal(science.appearedCount, 2);
  assert.equal(science.absentCount, 1);

  // s2 should appear in needsAttention due to Maths failure
  assert.ok(report.needsAttention.some((e) => e.studentId === 's2'));
});

test('computeExamAnalyticsReport enforces allowedSections scoping cleanly', () => {
  const state = createAnalyticsFixture();
  const report = computeExamAnalyticsReport({
    state,
    examId: 'SA-1',
    allowedSections: ['Sparkle'],
  });

  assert.equal(report.totalStudents, 2);
  assert.equal(report.classes.length, 1);
  assert.equal(report.classes[0].section, 'Sparkle');
});

test('computeExamAnalyticsReport handles null state gracefully', () => {
  const report = computeExamAnalyticsReport({ state: null });
  assert.equal(report.totalStudents, 0);
  assert.equal(report.evaluatedStudents, 0);
  assert.deepEqual(report.subjects, []);
});

test('computeExamAnalyticsReport resolves section-specific classOverrides accurately', () => {
  const state = createAnalyticsFixture();
  state.examConfigs['SA-1'].classOverrides = {
    diamond: {
      subjects: [
        { name: 'Maths', maxMarks: 80, passMarks: 27 },
        { name: 'Science', maxMarks: 80, passMarks: 27 },
      ],
    },
  };
  // Chirag (s3) is in Diamond with Maths: 80, Science: 'AB' -> 80 / 160 = 50% instead of 80 / 200 = 40%
  const report = computeExamAnalyticsReport({
    state,
    examId: 'SA-1',
    sectionFilter: 'Diamond',
  });
  assert.equal(report.evaluatedStudents, 1);
  assert.equal(report.topPerformers[0].studentId, 's3');
  assert.equal(report.topPerformers[0].percentage, 50);
});
