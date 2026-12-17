import assert from 'node:assert/strict';
import test from 'node:test';
import type { PersistedErpState } from '../erp-persistence';
import { buildStudentAcademicDossier } from './student-dossier';

function makeSampleState(): PersistedErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 1_700_000_000_000,
    selectedClass: 'Diamond',
    selectedExam: 'SA-2',
    liveExamId: 'SA-2',
    classes: [{ id: 'Diamond', grade: 'Class 9', section: 'Diamond' }],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        code: 'SA-1',
        name: 'Summative Assessment 1',
        totalFormula: 'sum',
        subjects: [
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
        ],
      },
      'SA-2': {
        id: 'SA-2',
        code: 'SA-2',
        name: 'Summative Assessment 2',
        totalFormula: 'sum',
        subjects: [
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
        ],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Aarav Sharma',
        section: 'Diamond',
        class: '9',
        fatherName: 'Rajesh Sharma',
        marks: { English: 90, Mathematics: 96 },
        customRemarks: 'Consistent top performer',
      },
      {
        id: 'stu-2',
        rollNo: '02',
        name: 'Ananya Deshmukh',
        section: 'Diamond',
        class: '9',
        marks: { English: 94, Mathematics: 98 },
      },
    ],
    examMarksStore: {
      'SA-1': {
        'stu-1': { English: 80, Mathematics: 84 },
        'stu-2': { English: 72, Mathematics: 78 },
      },
      'SA-2': {
        'stu-1': { English: 90, Mathematics: 96 },
        'stu-2': { English: 94, Mathematics: 98 },
      },
    },
    examBreakdownsStore: {},
    examRemarksStore: {
      'SA-1': {
        'stu-1': { customRemarks: 'Good start to the term.' },
      },
      'SA-2': {
        'stu-1': { customRemarks: 'Outstanding improvement.' },
      },
    },
  };
}

test('buildStudentAcademicDossier computes multi-exam timeline, class ranks, cumulative stats, and subject mastery trends', () => {
  const state = makeSampleState();
  const dossier = buildStudentAcademicDossier({
    state,
    studentId: 'stu-1',
    nowMs: 1_700_000_001_000,
  });

  assert.ok(dossier);
  assert.equal(dossier.student.name, 'Aarav Sharma');
  assert.equal(dossier.student.gradeLabel, 'Class 9 · Diamond');
  assert.equal(dossier.examsCount, 2);
  assert.equal(dossier.evaluatedExamsCount, 2);

  // SA-1: (80+84)/200 = 82%, peer Ananya = 75% => Rank 1
  const sa1 = dossier.exams.find((e) => e.examId === 'SA-1');
  assert.ok(sa1);
  assert.equal(sa1.percentage, 82);
  assert.equal(sa1.classRank, 1);
  assert.equal(sa1.classSize, 2);
  assert.equal(sa1.classTeacherRemark, 'Good start to the term.');

  // SA-2: (90+96)/200 = 93%, peer Ananya = 96% => Rank 2
  const sa2 = dossier.exams.find((e) => e.examId === 'SA-2');
  assert.ok(sa2);
  assert.equal(sa2.percentage, 93);
  assert.equal(sa2.classRank, 2);
  assert.equal(sa2.classTeacherRemark, 'Outstanding improvement.');

  // Cumulative average: (82 + 93) / 2 = 87.5%
  assert.equal(dossier.cumulativeAveragePercent, 87.5);
  assert.equal(dossier.cumulativeGrade, 'A2');

  // Subject mastery trends
  const math = dossier.subjectMastery.find((m) => m.subject === 'Mathematics');
  assert.ok(math);
  assert.equal(math.examsEvaluated, 2);
  assert.equal(math.averagePercent, 90);
  assert.equal(math.highestPercent, 96);
  assert.equal(math.lowestPercent, 84);
  assert.equal(math.trendDelta, 12);
});

test('buildStudentAcademicDossier returns null for unknown student or empty state', () => {
  const state = makeSampleState();
  assert.equal(buildStudentAcademicDossier({ state, studentId: 'missing-id' }), null);
  assert.equal(buildStudentAcademicDossier({ state: null, studentId: 'stu-1' }), null);
});
