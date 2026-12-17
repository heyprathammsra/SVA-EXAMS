import test from 'node:test';
import assert from 'node:assert/strict';
import { PersistedErpState } from './erp-persistence';
import { applyMarkDeltasToState, buildDiffMarkDeltasForStudents } from './marks-delta';
import { TeacherProfile } from './teacher-permissions';

function buildFixtureState(): PersistedErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 1000,
    selectedClass: 'Sparkle',
    selectedExam: 'SA-1',
    classes: [{ id: 'Sparkle', section: 'Sparkle', grade: 'Class 6' }],
    examConfigs: {
      'PT-1': {
        id: 'PT-1',
        name: 'Periodic Test 1',
        code: 'PT-1',
        totalFormula: 'SUM',
        subjects: [
          { name: 'English', maxMarks: 25, passMarks: 8 },
          { name: 'Science', maxMarks: 25, passMarks: 8 },
          { name: 'Maths', maxMarks: 25, passMarks: 8 },
        ],
      },
      'SA-1': {
        id: 'SA-1',
        name: 'Summative Assessment 1',
        code: 'SA-1',
        totalFormula: 'SUM',
        subjects: [
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Science', maxMarks: 100, passMarks: 33 },
          { name: 'Maths', maxMarks: 100, passMarks: 33 },
        ],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Ajinkya',
        section: 'Sparkle',
        class: 'Class 6',
        height: '129',
        marks: { English: 80, Science: 85, Maths: 90 },
        breakdowns: {},
        subjectRemarks: {},
      },
    ],
    examMarksStore: {
      'PT-1': { 'stu-1': { English: 20, Science: 21, Maths: 22 } },
      'SA-1': { 'stu-1': { English: 80, Science: 85, Maths: 90 } },
    },
    examBreakdownsStore: {
      'PT-1': {},
      'SA-1': {},
    },
  };
}

const prathamTeacher: TeacherProfile = {
  id: 't-pratham',
  name: 'Pratham',
  username: 'pratham',
  assignedSubject: 'Science',
  assignedClasses: ['Sparkle'],
  classTeacherOf: 'Sparkle',
  assignments: [{ section: 'Sparkle', subject: 'Science' }],
  createdAt: 100,
  updatedAt: 100,
};

test('applyMarkDeltasToState applies authorized subject mark immediately and clamps to maxMarks', () => {
  const base = buildFixtureState();
  base.liveExamId = 'PT-1';
  const res = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 2000,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        value: 99, // exceeds PT-1 max 25 -> clamps to 25
      },
    ],
  });

  assert.equal(res.appliedCount, 1);
  assert.equal(res.rejectedCount, 0);
  assert.deepEqual(res.dirtyExams, ['PT-1']);
  assert.equal(res.nextState.examMarksStore['PT-1']['stu-1'].Science, 25);
  // Active exam SA-1 on student row stays untouched when editing PT-1
  assert.equal(res.nextState.students[0].marks.Science, 85);
});

test('applyMarkDeltasToState rejects unauthorized subject mark for teacher while preserving other subjects', () => {
  const base = buildFixtureState();
  const res = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 2000,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'Maths', // pratham only teaches Science
        value: 12,
      },
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'Science',
        value: 'AB',
      },
    ],
  });

  assert.equal(res.appliedCount, 1);
  assert.equal(res.rejectedCount, 1);
  assert.equal(res.nextState.students[0].marks.Maths, 90);
  assert.equal(res.nextState.students[0].marks.Science, 'AB');
  assert.equal(res.nextState.examMarksStore['SA-1']['stu-1'].Science, 'AB');
});

test('applyMarkDeltasToState merges sequential updates from different users without overwriting', () => {
  const base = buildFixtureState();
  const step1 = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 2000,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'Science',
        value: 94,
      },
    ],
  });

  const step2 = applyMarkDeltasToState({
    existingState: step1.nextState,
    role: 'admin',
    nowMs: 2005,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'Maths',
        value: 96,
      },
    ],
  });

  assert.equal(step2.nextState.students[0].marks.Science, 94);
  assert.equal(step2.nextState.students[0].marks.Maths, 96);
  assert.equal(step2.nextState.examMarksStore['SA-1']['stu-1'].Science, 94);
  assert.equal(step2.nextState.examMarksStore['SA-1']['stu-1'].Maths, 96);
});

test('applyMarkDeltasToState allows Class Teacher student_patch only for their section and clears zombie breakdown on null mark', () => {
  const base = buildFixtureState();
  base.students[0].breakdowns = { Science: { penPaper: 5, writtenExam: 80 } };
  base.examBreakdownsStore['SA-1'] = { 'stu-1': { Science: { penPaper: 5, writtenExam: 80 } } };

  const res = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 3000,
    deltas: [
      {
        kind: 'student_patch',
        studentId: 'stu-1',
        patch: { height: '132' },
      },
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'Science',
        value: null,
      },
    ],
  });

  assert.equal(res.appliedCount, 2);
  assert.equal(res.nextState.students[0].height, '132');
  assert.equal(res.nextState.students[0].marks.Science, null);
  assert.equal(res.nextState.students[0].breakdowns?.Science, undefined);
  assert.equal(res.nextState.examBreakdownsStore['SA-1']['stu-1']?.Science, undefined);
});

test('applyMarkDeltasToState blocks teachers from editing non-live archived exams while allowing Admin', () => {
  const base = buildFixtureState();
  base.liveExamId = 'SA-1';
  base.examRemarksStore = {
    'PT-1': { 'stu-1': { customRemarks: '', subjectRemarks: { Science: 'Old PT-1 remark' } } },
    'SA-1': { 'stu-1': { customRemarks: '', subjectRemarks: { Science: 'Live SA-1 remark' } } },
  };

  // Teacher attempts to edit archived PT-1 mark and remark -> rejected
  const teacherBlocked = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 3500,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        value: 15,
      },
      {
        kind: 'student_remark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        remark: 'Should be blocked',
      },
    ],
  });

  assert.equal(teacherBlocked.appliedCount, 0);
  assert.equal(teacherBlocked.rejectedCount, 2);
  assert.equal(teacherBlocked.nextState.examMarksStore['PT-1']['stu-1'].Science, 21);
  assert.equal(
    teacherBlocked.nextState.examRemarksStore?.['PT-1']?.['stu-1']?.subjectRemarks?.Science,
    'Old PT-1 remark'
  );

  // Admin edits archived PT-1 mark and remark -> allowed
  const adminAllowed = applyMarkDeltasToState({
    existingState: base,
    role: 'admin',
    nowMs: 3600,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        value: 19,
      },
      {
        kind: 'student_remark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        remark: 'Admin updated PT-1 remark',
      },
    ],
  });

  assert.equal(adminAllowed.appliedCount, 2);
  assert.equal(adminAllowed.rejectedCount, 0);
  assert.equal(adminAllowed.nextState.examMarksStore['PT-1']['stu-1'].Science, 19);
  assert.equal(
    adminAllowed.nextState.examRemarksStore?.['PT-1']?.['stu-1']?.subjectRemarks?.Science,
    'Admin updated PT-1 remark'
  );
});

test('applyMarkDeltasToState locks archived exams for teachers even on legacy server state without explicit liveExamId', () => {
  const legacyBase = buildFixtureState();
  delete legacyBase.liveExamId;
  // selectedExam is SA-1, so resolved live exam is SA-1; teacher editing PT-1 must be blocked
  const res = applyMarkDeltasToState({
    existingState: legacyBase,
    role: 'teacher',
    teacherProfile: prathamTeacher,
    nowMs: 4000,
    deltas: [
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'PT-1',
        subject: 'Science',
        value: 10,
      },
    ],
  });

  assert.equal(res.appliedCount, 0);
  assert.equal(res.rejectedCount, 1);
  assert.equal(res.nextState.examMarksStore['PT-1']['stu-1'].Science, 21);
});

test('applyMarkDeltasToState enforces class-teacher scope on student_upsert/student_delete and admin-only on exam_config_upsert/live_exam_change', () => {
  const base = buildFixtureState();

  const teacherAttempt = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: prathamTeacher, // Class Teacher of Sparkle
    nowMs: 5000,
    deltas: [
      {
        kind: 'student_upsert',
        student: {
          id: 'stu-new-sparkle',
          rollNo: '02',
          name: 'Riya',
          section: 'Sparkle',
          class: 'Class 6',
          marks: {},
        },
      },
      {
        kind: 'student_upsert',
        student: {
          id: 'stu-new-diamond',
          rollNo: '01',
          name: 'Unauthorized',
          section: 'Diamond',
          class: 'Class 6',
          marks: {},
        },
      },
      {
        kind: 'live_exam_change',
        liveExamId: 'PT-1',
      },
    ],
  });

  assert.equal(teacherAttempt.appliedCount, 1);
  assert.equal(teacherAttempt.rejectedCount, 2);
  assert.equal(teacherAttempt.nextState.students.length, 2);
  assert.equal(teacherAttempt.nextState.students[1].id, 'stu-new-sparkle');
});

test('buildDiffMarkDeltasForStudents emits minimal subject_mark and student_remark deltas for changed fields only', () => {
  const base = buildFixtureState();
  const prevStudents = base.students;
  const nextStudents = [
    {
      ...prevStudents[0],
      marks: { ...prevStudents[0].marks, Science: 97 },
      customRemarks: 'Excellent improvement in Science.',
      subjectRemarks: { Science: 'Well prepared lab record.' },
    },
  ];

  const deltas = buildDiffMarkDeltasForStudents({
    prevStudents,
    nextStudents,
    examId: 'SA-1',
  });

  assert.equal(deltas.length, 3);
  assert.deepEqual(deltas[0], {
    kind: 'subject_mark',
    studentId: 'stu-1',
    examId: 'SA-1',
    subject: 'Science',
    value: 97,
  });
  assert.deepEqual(deltas[1], {
    kind: 'student_remark',
    studentId: 'stu-1',
    examId: 'SA-1',
    remark: 'Excellent improvement in Science.',
  });
  assert.deepEqual(deltas[2], {
    kind: 'student_remark',
    studentId: 'stu-1',
    examId: 'SA-1',
    subject: 'Science',
    remark: 'Well prepared lab record.',
  });
});

const sportsSpecialist: TeacherProfile = {
  id: 't-sports',
  name: 'Coach Vikram',
  username: 'sports',
  teacherType: 'co_scholastic',
  allowedCoScholasticKeys: ['sports', 'yoga'],
  assignedSubject: 'Sports Teacher',
  assignedClasses: [],
  classTeacherOf: null,
  assignments: [],
  createdAt: 100,
  updatedAt: 100,
};

test('applyMarkDeltasToState enforces specialist Page 3 key allowlist and Live SA exam scope', () => {
  const base = buildFixtureState();
  base.examConfigs['SA-2'] = {
    id: 'SA-2',
    name: 'Summative Assessment 2',
    code: 'SA-2',
    totalFormula: 'SUM',
    subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
  };
  base.liveExamId = 'PT-1';
  base.liveCoScholasticExamIds = ['SA-1'];

  // Allowed keys in Live SA-1 succeed; unauthorized keys (artEdIndicator, workEd, height) are stripped
  const liveSaRes = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: sportsSpecialist,
    nowMs: 6000,
    deltas: [
      {
        kind: 'student_patch',
        studentId: 'stu-1',
        examId: 'SA-1',
        patch: {
          name: 'Tampered Name',
          height: '999',
          coScholastic: {
            workEd: 'A+',
            sports: 'Excellent stamina in athletics',
            yoga: 'Practices sun salutations calmly',
            artEdIndicator: 'Unauthorized art edit',
          },
        },
      },
    ],
  });

  assert.equal(liveSaRes.appliedCount, 1);
  assert.equal(liveSaRes.rejectedCount, 0);
  assert.equal(liveSaRes.nextState.students[0].name, 'Ajinkya');
  assert.equal(liveSaRes.nextState.students[0].height, '129');
  assert.equal(liveSaRes.nextState.students[0].coScholastic?.sports, 'Excellent stamina in athletics');
  assert.equal(liveSaRes.nextState.students[0].coScholastic?.yoga, 'Practices sun salutations calmly');
  assert.equal(liveSaRes.nextState.students[0].coScholastic?.artEdIndicator, undefined);
  assert.equal(liveSaRes.nextState.students[0].coScholastic?.workEd, undefined);

  // PT-1 and non-live SA-2 are blocked; subject_mark & student_remark are always blocked for specialists
  const blockedRes = applyMarkDeltasToState({
    existingState: liveSaRes.nextState,
    role: 'teacher',
    teacherProfile: sportsSpecialist,
    nowMs: 6100,
    deltas: [
      {
        kind: 'student_patch',
        studentId: 'stu-1',
        examId: 'PT-1',
        patch: { coScholastic: { sports: 'Blocked in PT' } },
      },
      {
        kind: 'student_patch',
        studentId: 'stu-1',
        examId: 'SA-2',
        patch: { coScholastic: { sports: 'Blocked in non-live SA-2' } },
      },
      {
        kind: 'student_patch',
        studentId: 'stu-1',
        examId: 'SA-1',
        patch: { coScholastic: { artEdIndicator: 'Only unauthorized key' } },
      },
      {
        kind: 'subject_mark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'English',
        value: 100,
      },
      {
        kind: 'student_remark',
        studentId: 'stu-1',
        examId: 'SA-1',
        subject: 'English',
        remark: 'Blocked',
      },
    ],
  });

  assert.equal(blockedRes.appliedCount, 0);
  assert.equal(blockedRes.rejectedCount, 5);
  assert.equal(blockedRes.nextState.students[0].coScholastic?.sports, 'Excellent stamina in athletics');
  assert.equal(blockedRes.nextState.students[0].marks.English, 80);
});

test('applyMarkDeltasToState restricts live_coscholastic_exams_change to Admin and strips PT exams', () => {
  const base = buildFixtureState();
  base.examConfigs['SA-2'] = {
    id: 'SA-2',
    name: 'Summative Assessment 2',
    code: 'SA-2',
    totalFormula: 'SUM',
    subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
  };

  const teacherAttempt = applyMarkDeltasToState({
    existingState: base,
    role: 'teacher',
    teacherProfile: sportsSpecialist,
    nowMs: 7000,
    deltas: [{ kind: 'live_coscholastic_exams_change', examIds: ['SA-1', 'SA-2'] }],
  });
  assert.equal(teacherAttempt.appliedCount, 0);
  assert.equal(teacherAttempt.rejectedCount, 1);

  const adminAttempt = applyMarkDeltasToState({
    existingState: base,
    role: 'admin',
    nowMs: 7100,
    deltas: [{ kind: 'live_coscholastic_exams_change', examIds: ['PT-1', 'SA-1', 'SA-2'] }],
  });
  assert.equal(adminAttempt.appliedCount, 1);
  assert.equal(adminAttempt.rejectedCount, 0);
  assert.deepEqual(adminAttempt.nextState.liveCoScholasticExamIds, ['SA-1', 'SA-2']);
});



