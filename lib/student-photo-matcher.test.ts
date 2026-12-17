import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchPhotoFilesToStudents,
  parseStudentPhotoFileName,
} from './student-photo-matcher';
import type { StudentReportRow } from './report-card-types';

const SAMPLE_STUDENTS: StudentReportRow[] = [
  {
    id: 'stu-1',
    rollNo: '01',
    name: 'Ajinkya Balu Gurav',
    section: 'Sparkle',
    marks: {},
  },
  {
    id: 'stu-2',
    rollNo: '02',
    name: 'Rohan Sharma',
    section: 'Sparkle',
    marks: {},
  },
  {
    id: 'stu-3',
    rollNo: '12',
    name: 'Ananya Deshmukh',
    section: 'Sparkle',
    marks: {},
  },
  {
    id: 'stu-4',
    rollNo: '15',
    name: 'Rohan Verma',
    section: 'Sparkle',
    marks: {},
  },
];

test('parseStudentPhotoFileName extracts roll numbers and clean name tokens from common school naming styles', () => {
  const p1 = parseStudentPhotoFileName('01_Ajinkya.jpg');
  assert.deepEqual(p1.candidateRolls, ['1']);
  assert.deepEqual(p1.nameTokens, ['ajinkya']);

  const p2 = parseStudentPhotoFileName('Roll_12_Ananya.png');
  assert.deepEqual(p2.candidateRolls, ['12']);
  assert.deepEqual(p2.nameTokens, ['ananya']);

  const p3 = parseStudentPhotoFileName('VI-Sparkle-02.webp');
  assert.deepEqual(p3.candidateRolls, ['2']);

  const p4 = parseStudentPhotoFileName('Photo_2026_Ajinkya_Gurav.jpg');
  assert.deepEqual(p4.candidateRolls, []);
  assert.equal(p4.normalizedName, 'ajinkya gurav');
});

test('matchPhotoFilesToStudents matches by roll number, exact name, unambiguous partial name, and flags duplicates', () => {
  const results = matchPhotoFilesToStudents(
    [
      { id: 'f1', fileName: '01.jpg', fileSize: 12000 },
      { id: 'f2', fileName: 'Ananya_Deshmukh.png', fileSize: 14000 },
      { id: 'f3', fileName: 'Rohan_Verma_Photo.jpg', fileSize: 11000 },
      { id: 'f4', fileName: 'Rohan.jpg', fileSize: 9000 },
      { id: 'f5', fileName: 'Roll_01_duplicate.jpg', fileSize: 10000 },
    ],
    SAMPLE_STUDENTS
  );

  assert.equal(results[0].matchedStudentId, 'stu-1');
  assert.equal(results[0].matchReason, 'roll-exact');

  assert.equal(results[1].matchedStudentId, 'stu-3');
  assert.equal(results[1].matchReason, 'name-exact');

  assert.equal(results[2].matchedStudentId, 'stu-4');
  assert.equal(results[2].matchReason, 'name-exact');

  assert.equal(results[3].matchedStudentId, null);
  assert.equal(results[3].matchReason, 'unmatched');

  assert.equal(results[4].matchedStudentId, null);
  assert.equal(results[4].matchReason, 'unmatched');
  assert.ok(results[4].conflictWarning?.includes('01.jpg'));
});
