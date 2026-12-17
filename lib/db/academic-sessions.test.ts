import assert from 'node:assert/strict';
import test from 'node:test';
import type { PersistedServerErpState } from './adapter';
import {
  buildDefaultPromotionMap,
  planAndBuildNewAcademicSession,
  sanitizeSessionId,
  suggestNextAcademicSessionLabel,
} from './academic-sessions';

function makeSourceState(): PersistedServerErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 1_700_000_000_000,
    academicSession: '2025-2026',
    selectedClass: 'Sparkle',
    selectedExam: 'SA-1',
    liveExamId: 'SA-1',
    classes: [
      { id: 'Sparkle', grade: 'Class 6', section: 'Sparkle' },
      { id: 'Topaz', grade: 'Class 7', section: 'Topaz' },
      { id: 'Diamond', grade: 'Class 8', section: 'Diamond' },
    ],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        code: 'SA-1',
        name: 'Summative Assessment 1',
        totalFormula: 'sum',
        subjects: [
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Maths', maxMarks: 100, passMarks: 33 },
        ],
      },
    },
    students: [
      {
        id: 'stu-6a',
        rollNo: '01',
        name: 'Aarav Sharma',
        admissionNo: 'SVA-1',
        class: 'Class 6',
        section: 'Sparkle',
        attendance: '180/190',
        coScholastic: { workEd: 'A', discipline: 'A' },
        marks: { English: 90, Maths: 95 },
        customRemarks: 'Excellent',
      },
      {
        id: 'stu-7a',
        rollNo: '01',
        name: 'Diya Patel',
        admissionNo: 'SVA-2',
        class: 'Class 7',
        section: 'Topaz',
        marks: { English: 82, Maths: 88 },
      },
      {
        id: 'stu-8a',
        rollNo: '01',
        name: 'Kabir Mehta',
        admissionNo: 'SVA-3',
        class: 'Class 8',
        section: 'Diamond',
        marks: { English: 78, Maths: 84 },
      },
    ],
    examMarksStore: {
      'SA-1': {
        'stu-6a': { English: 90, Maths: 95 },
        'stu-7a': { English: 82, Maths: 88 },
        'stu-8a': { English: 78, Maths: 84 },
      },
    },
    examBreakdownsStore: {},
    examRemarksStore: {
      'SA-1': {
        'stu-6a': { customRemarks: 'Excellent', subjectRemarks: {} },
      },
    },
  };
}

test('suggestNextAcademicSessionLabel and sanitizeSessionId format labels cleanly', () => {
  assert.equal(suggestNextAcademicSessionLabel('2025-2026'), '2026-2027');
  assert.equal(suggestNextAcademicSessionLabel('2025-26'), '2026-27');
  assert.equal(sanitizeSessionId('2026-2027 (CBSE)'), '2026-2027-cbse');
});

test('buildDefaultPromotionMap maps sequential grades up and graduates the highest grade', () => {
  const source = makeSourceState();
  const map = buildDefaultPromotionMap(source.classes);
  assert.equal(map.Sparkle, 'Topaz');
  assert.equal(map.Topaz, 'Diamond');
  assert.equal(map.Diamond, null);
});

test('planAndBuildNewAcademicSession promotes students, graduates top class, clears marks, and preserves exams/classes', () => {
  const source = makeSourceState();
  const { preview, nextState } = planAndBuildNewAcademicSession({
    sourceState: source,
    label: '2026-2027',
    mode: 'promote',
    clearMarks: true,
    actor: 'admin',
    nowMs: 1_710_000_000_000,
  });

  assert.equal(preview.sessionId, '2026-2027');
  assert.equal(preview.promotedCount, 2);
  assert.equal(preview.graduatedCount, 1);
  assert.equal(preview.resultingStudentsCount, 2);

  assert.equal(nextState.academicSession, '2026-2027');
  assert.equal(nextState.students.length, 2);
  const aarav = nextState.students.find((s) => s.id === 'stu-6a');
  assert.ok(aarav);
  assert.equal(aarav.section, 'Topaz');
  assert.equal(aarav.class, 'Class 7');
  assert.equal(aarav.attendance, '');
  assert.equal(aarav.coScholastic, undefined);
  assert.deepEqual(aarav.marks, {});
  assert.deepEqual(nextState.examMarksStore['SA-1'], {});
  assert.equal(Object.keys(nextState.examConfigs).length, 1);
});

test('planAndBuildNewAcademicSession supports carry_roster and fresh_empty modes', () => {
  const source = makeSourceState();

  const carried = planAndBuildNewAcademicSession({
    sourceState: source,
    label: '2026-2027',
    mode: 'carry_roster',
    clearMarks: true,
  });
  assert.equal(carried.preview.resultingStudentsCount, 3);
  assert.equal(carried.preview.retainedCount, 3);
  assert.equal(carried.nextState.students[0].section, 'Sparkle');
  assert.deepEqual(carried.nextState.students[0].marks, {});

  const fresh = planAndBuildNewAcademicSession({
    sourceState: source,
    label: '2026-2027',
    mode: 'fresh_empty',
  });
  assert.equal(fresh.preview.resultingStudentsCount, 0);
  assert.equal(fresh.nextState.students.length, 0);
  assert.equal(fresh.nextState.classes.length, 3);
  assert.equal(Object.keys(fresh.nextState.examConfigs).length, 1);
});
