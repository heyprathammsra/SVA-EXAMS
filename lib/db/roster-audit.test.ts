import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PersistedErpState } from '../erp-persistence';
import { computeRosterDataAudit } from './roster-audit';

function createFixtureState(overrides: Partial<PersistedErpState> = {}): PersistedErpState {
  return {
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Aarav Sharma',
        section: 'Sparkle',
        class: 'Class 6',
        dob: '2014-05-12',
        fatherName: 'Rajesh Sharma',
        photoUrl: '/api/assets/stu-1.jpg',
        marks: { Math: 88, Science: 91 },
      },
      {
        id: 'stu-2',
        rollNo: '1', // duplicate of '01' in Sparkle
        name: 'Ananya Verma',
        section: 'Sparkle',
        class: 'Class 6',
        dob: '',
        fatherName: '',
        motherName: '',
        photoUrl: '',
        marks: { Math: 105, Science: -4 }, // out-of-range
      },
      {
        id: 'stu-3',
        rollNo: '02',
        name: '   ', // blank name
        section: 'GhostSection', // unmapped section
        class: 'Class 7',
        dob: '2013-02-01',
        motherName: 'Meera Nair',
        photoUrl: '/api/assets/stu-3.jpg',
        marks: {},
      },
    ],
    classes: [
      { id: 'cls-1', grade: 'Class 6', section: 'Sparkle' },
      { id: 'cls-2', grade: 'Class 6', section: 'Diamond' },
    ],
    exams: [{ id: 'SA-1', name: 'Summative Assessment 1', academicYear: '2025-2026' }],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        name: 'Summative Assessment 1',
        academicYear: '2025-2026',
        subjects: [
          { name: 'Math', maxMarks: 100 },
          { name: 'Science', maxMarks: 100 },
        ],
      },
    },
    examMarksStore: {
      'SA-1': {
        'stu-1': { Math: 88, Science: 91 },
        'stu-2': { Math: 105, Science: -4 },
      },
    },
    liveExamId: 'SA-1',
    schoolSettings: {
      schoolName: 'SVA Test School',
      academicYear: '2025-2026',
    },
    version: 1,
    updatedAt: 1700000000000,
    ...overrides,
  } as PersistedErpState;
}

test('computeRosterDataAudit handles null state gracefully', () => {
  const report = computeRosterDataAudit(null, 1700000000000);
  assert.equal(report.totalStudents, 0);
  assert.equal(report.totalClasses, 0);
  assert.equal(report.criticalCount, 0);
  assert.equal(report.warningCount, 0);
  assert.deepEqual(report.duplicateRolls, []);
  assert.deepEqual(report.outOfRangeMarks, []);
  assert.equal(report.auditedAt, 1700000000000);
});

test('computeRosterDataAudit catches duplicate rolls, out-of-range marks, blank names, unmapped sections, and missing profile fields', () => {
  const state = createFixtureState();
  const report = computeRosterDataAudit(state, 1700000005000);

  assert.equal(report.totalStudents, 3);
  assert.equal(report.totalClasses, 2); // Sparkle + Diamond from classes config

  // Duplicate roll "01" and "1" normalized to "1" in Sparkle
  assert.equal(report.duplicateRolls.length, 1);
  assert.equal(report.duplicateRolls[0].section, 'Sparkle');
  assert.equal(report.duplicateRolls[0].rollNo, '1');
  assert.deepEqual(report.duplicateRolls[0].studentIds, ['stu-1', 'stu-2']);

  // Out-of-range marks: Math=105 (>100) and Science=-4 (<0)
  assert.equal(report.outOfRangeMarks.length, 2);
  assert.equal(report.outOfRangeMarks[0].studentId, 'stu-2');
  assert.equal(report.outOfRangeMarks[0].mark, 105);
  assert.equal(report.outOfRangeMarks[1].mark, -4);

  // Blank name & unmapped section
  assert.deepEqual(report.blankNameStudentIds, ['stu-3']);
  assert.equal(report.unmappedSectionStudents.length, 1);
  assert.equal(report.unmappedSectionStudents[0].section, 'GhostSection');

  // Missing DOB/parents/photo on stu-2 only
  assert.equal(report.missingDobTotal, 1);
  assert.equal(report.missingParentsTotal, 1);
  assert.equal(report.missingPhotoTotal, 1);

  // Totals
  assert.equal(report.criticalCount, 1 + 2 + 1 + 1);
  assert.equal(report.warningCount, 3);

  const sparkle = report.classes.find((c) => c.section === 'Sparkle');
  assert.ok(sparkle);
  assert.equal(sparkle.studentCount, 2);
  assert.equal(sparkle.duplicateRollsCount, 1);
  assert.equal(sparkle.outOfRangeMarksCount, 2);
});

test('computeRosterDataAudit checks per-section classOverrides maxMarks instead of only global maxMarks', () => {
  const state = createFixtureState();
  state.examConfigs['SA-1'].classOverrides = {
    diamond: {
      subjects: [
        { name: 'Math', maxMarks: 50, passMarks: 17 },
        { name: 'Science', maxMarks: 50, passMarks: 17 },
      ],
    },
  };
  state.students.push({
    id: 'stu-diamond-1',
    rollNo: '01',
    name: 'Dev Patel',
    section: 'Diamond',
    class: 'Class 6',
    dob: '2014-03-04',
    fatherName: 'Ramesh',
    photoUrl: '/api/assets/dev.jpg',
    marks: { Math: 65, Science: 45 },
  });
  state.examMarksStore!['SA-1']['stu-diamond-1'] = { Math: 65, Science: 45 };

  const report = computeRosterDataAudit(state, 1700000005000);
  const diamondOor = report.outOfRangeMarks.filter((m) => m.studentId === 'stu-diamond-1');
  assert.equal(diamondOor.length, 1);
  assert.equal(diamondOor[0].subject, 'Math');
  assert.equal(diamondOor[0].maxMarks, 50);
  assert.equal(diamondOor[0].mark, 65);
});
