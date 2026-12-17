import assert from 'node:assert/strict';
import test from 'node:test';
import type { PersistedErpState } from '../erp-persistence';
import { computeTeacherProgressReport } from './teacher-progress';

function makeProgressState(): PersistedErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 1_700_000_000_000,
    selectedClass: 'Diamond',
    selectedExam: 'SA-1',
    liveExamId: 'SA-1',
    classes: [{ id: 'Diamond', grade: 'Class 9', section: 'Diamond' }],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        code: 'SA-1',
        name: 'Summative Assessment 1',
        totalFormula: 'sum',
        subjects: [
          { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
          { name: 'Science', maxMarks: 100, passMarks: 33 },
        ],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Aarav',
        section: 'Diamond',
        marks: { Mathematics: 90, Science: 85 },
      },
      {
        id: 'stu-2',
        rollNo: '02',
        name: 'Ananya',
        section: 'Diamond',
        marks: { Mathematics: 'AB', Science: null },
      },
    ],
    examMarksStore: {
      'SA-1': {
        'stu-1': { Mathematics: 90, Science: 85 },
        'stu-2': { Mathematics: 'AB', Science: null },
      },
    },
    examBreakdownsStore: {},
    examRemarksStore: {
      'SA-1': {
        'stu-1': { customRemarks: 'Excellent term.' },
      },
    },
  };
}

test('computeTeacherProgressReport tracks subject aliases, AB counts, pending remarks, and sorts lowest completion first', () => {
  const state = makeProgressState();
  const report = computeTeacherProgressReport({
    state,
    examId: 'SA-1',
    teachers: [
      {
        id: 't-math',
        name: 'Neha Verma',
        username: 'neha',
        assignedSubject: 'Maths', // alias for Mathematics
        assignedClasses: ['Diamond'],
        classTeacherOf: 'Diamond',
        assignments: [{ section: 'Diamond', subject: 'Maths' }],
      },
      {
        id: 't-sci',
        name: 'Pratham Sharma',
        username: 'pratham',
        assignedSubject: 'Science',
        assignedClasses: ['Diamond'],
        classTeacherOf: null,
        assignments: [{ section: 'Diamond', subject: 'Science' }],
      },
    ],
    nowMs: 1_700_000_002_000,
  });

  assert.equal(report.examId, 'SA-1');
  assert.equal(report.totalTeachers, 2);
  assert.equal(report.completedTeachersCount, 1); // Neha has 2/2 (90 and AB)
  assert.equal(report.overallCompletionPercent, 75); // 3 of 4 cells

  // Lowest completion first -> Pratham (50%) before Neha (100%)
  assert.equal(report.teachers[0].username, 'pratham');
  assert.equal(report.teachers[0].completionPercent, 50);
  assert.equal(report.teachers[0].pendingPairs.length, 1);
  assert.equal(report.teachers[0].pendingRemarksCount, 0);

  assert.equal(report.teachers[1].username, 'neha');
  assert.equal(report.teachers[1].completionPercent, 100);
  assert.equal(report.teachers[1].assignments[0].subject, 'Mathematics');
  assert.equal(report.teachers[1].pendingPairs.length, 0);
  assert.equal(report.teachers[1].pendingRemarksCount, 1); // stu-2 has no class teacher remark
});
