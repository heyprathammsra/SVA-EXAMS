import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StudentReportRow } from './report-card-types';
import {
  buildSequentialRollPatches,
  buildAcademicPromotionPlan,
  PROMOTION_GRADUATE_ACTION,
  PROMOTION_KEEP_ACTION,
} from './roster-promotion';

function makeStudent(id: string, rollNo: string, name: string, section = 'Sparkle'): StudentReportRow {
  return {
    id,
    rollNo,
    name,
    section,
    class: 'Class 6',
    attendance: '180/200',
    marks: {},
  } as StudentReportRow;
}

test('buildSequentialRollPatches fixes duplicates and gaps in roll-then-name order', () => {
  const roster: StudentReportRow[] = [
    makeStudent('s1', '05', 'Zara Khan', 'Sparkle'),
    makeStudent('s2', '1', 'Kabir Verma', 'Sparkle'),
    makeStudent('s3', '01', 'Aarav Patel', 'Sparkle'),
    makeStudent('s4', '', 'Meera Nair', 'Sparkle'),
    makeStudent('s5', '01', 'Other Class Student', 'Diamond'),
  ];

  const result = buildSequentialRollPatches(roster, 'Sparkle', 'roll-then-name');
  assert.equal(result.totalInSection, 4);
  // Sorted: s3 (roll 1, Aarav), s2 (roll 1, Kabir), s1 (roll 5, Zara), s4 (no roll, Meera)
  // s3 already has '01' so no patch needed for s3
  assert.equal(result.patchesByStudentId['s3'], undefined);
  assert.deepEqual(result.patchesByStudentId['s2'], { rollNo: '02' });
  assert.deepEqual(result.patchesByStudentId['s1'], { rollNo: '03' });
  assert.deepEqual(result.patchesByStudentId['s4'], { rollNo: '04' });
  assert.equal(result.patchesByStudentId['s5'], undefined);
  assert.equal(result.changes.length, 3);
});

test('buildSequentialRollPatches supports alphabetical sorting and returns 0 changes when already sequential', () => {
  const cleanRoster: StudentReportRow[] = [
    makeStudent('a', '01', 'Aarav'),
    makeStudent('b', '02', 'Bhavya'),
    makeStudent('c', '03', 'Chirag'),
  ];
  const noOp = buildSequentialRollPatches(cleanRoster, 'Sparkle', 'alphabetical');
  assert.equal(noOp.changes.length, 0);
  assert.deepEqual(noOp.patchesByStudentId, {});

  const scrambled: StudentReportRow[] = [
    makeStudent('c', '01', 'Chirag'),
    makeStudent('a', '02', 'Aarav'),
    makeStudent('b', '03', 'Bhavya'),
  ];
  const alpha = buildSequentialRollPatches(scrambled, 'Sparkle', 'alphabetical');
  assert.deepEqual(alpha.patchesByStudentId['a'], { rollNo: '01' });
  assert.deepEqual(alpha.patchesByStudentId['b'], { rollNo: '02' });
  assert.deepEqual(alpha.patchesByStudentId['c'], { rollNo: '03' });
});

test('buildSequentialRollPatches switches to 3-digit zero padding for rosters with 100+ students', () => {
  const bigRoster: StudentReportRow[] = Array.from({ length: 102 }, (_, i) =>
    makeStudent(`s-${i + 1}`, String(i + 1), `Student ${String(i + 1).padStart(3, '0')}`)
  );
  const res = buildSequentialRollPatches(bigRoster, 'Sparkle', 'roll-then-name');
  assert.equal(res.totalInSection, 102);
  assert.deepEqual(res.patchesByStudentId['s-1'], { rollNo: '001' });
  assert.deepEqual(res.patchesByStudentId['s-99'], { rollNo: '099' });
  // s-100..s-102 already '100'..'102'
  assert.equal(res.patchesByStudentId['s-100'], undefined);
  assert.equal(res.changes.length, 99);
});

test('buildAcademicPromotionPlan promotes cohorts, graduates senior classes, normalizes rolls, and optionally resets attendance', () => {
  const roster: StudentReportRow[] = [
    makeStudent('s1', '09', 'Zara', 'Sparkle'),
    makeStudent('s2', '02', 'Aarav', 'Sparkle'),
    makeStudent('s3', '01', 'Senior Student', 'Diamond'),
    makeStudent('s4', '01', 'Stay Student', 'Ruby'),
  ];
  const classes = [
    { id: 'c1', grade: 'Class 6', section: 'Sparkle' },
    { id: 'c2', grade: 'Class 7', section: 'Topaz' },
    { id: 'c3', grade: 'Class 9', section: 'Diamond' },
    { id: 'c4', grade: 'Class 8', section: 'Ruby' },
  ];

  const plan = buildAcademicPromotionPlan({
    students: roster,
    classes,
    mappings: {
      Sparkle: 'Topaz',
      Diamond: PROMOTION_GRADUATE_ACTION,
      Ruby: PROMOTION_KEEP_ACTION,
    },
    normalizeRolls: true,
    resetAttendance: true,
  });

  assert.equal(plan.promotedCount, 2);
  assert.equal(plan.graduatedCount, 1);
  assert.equal(plan.keptCount, 1);
  assert.equal(plan.totalBefore, 4);
  assert.equal(plan.totalAfter, 3);
  assert.deepEqual(plan.graduatedStudentIds, ['s3']);

  const aarav = plan.nextStudents.find((s) => s.id === 's2');
  const zara = plan.nextStudents.find((s) => s.id === 's1');
  assert.ok(aarav && zara);
  assert.equal(aarav.section, 'Topaz');
  assert.equal(aarav.class, '7');
  assert.equal(aarav.rollNo, '01');
  assert.equal(aarav.attendance, '');
  assert.equal(zara.rollNo, '02');
});

