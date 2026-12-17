import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SA_PAGE3_ITEMS,
  SA_CO_SCHOLASTIC_TIER_PRESETS,
  SA_PAGE3_SECTION_GROUPS,
  applyTierToStudentIndicators,
  countCustomizedSaIndicators,
  getSaIndicatorOptions,
  parseSaIndicatorsTsv,
  serializeSaIndicatorsToTsv,
} from './sa-coscholastic-presets';
import {
  DEFAULT_SA_CO_SCHOLASTIC_INDICATORS,
  SA_CO_SCHOLASTIC_INDICATOR_KEYS,
  StudentReportRow,
  getStudentSaCoScholasticIndicators,
} from './report-card-types';

const SAMPLE_STUDENTS: StudentReportRow[] = [
  {
    id: 'stu-1',
    rollNo: '01',
    name: 'Aarav Deshmukh',
    admissionNo: '101',
    class: '7th',
    section: 'Topaz',
    marks: {},
    coScholastic: {
      thinkingSkills: 'Custom analytical note',
    },
  },
  {
    id: 'stu-2',
    rollNo: '02',
    name: 'Diya Patil',
    admissionNo: '102',
    class: '7th',
    section: 'Topaz',
    marks: {},
  },
];

test('SA_CO_SCHOLASTIC_TIER_PRESETS covers all 15 Page 3 keys across 4 tiers and very_good matches SVA defaults', () => {
  assert.equal(ALL_SA_PAGE3_ITEMS.length, 15);
  const totalGrouped = SA_PAGE3_SECTION_GROUPS.reduce((sum, g) => sum + g.items.length, 0);
  assert.equal(totalGrouped, 15);

  for (const key of SA_CO_SCHOLASTIC_INDICATOR_KEYS) {
    assert.equal(
      SA_CO_SCHOLASTIC_TIER_PRESETS.very_good[key],
      DEFAULT_SA_CO_SCHOLASTIC_INDICATORS[key]
    );
    assert.ok(SA_CO_SCHOLASTIC_TIER_PRESETS.outstanding[key].length > 5);
    assert.ok(SA_CO_SCHOLASTIC_TIER_PRESETS.good[key].length > 5);
    assert.ok(SA_CO_SCHOLASTIC_TIER_PRESETS.developing[key].length > 5);
    assert.ok(getSaIndicatorOptions(key).length >= 3);
  }
});

test('applyTierToStudentIndicators respects onlyEmpty flag cleanly', () => {
  const existing = { thinkingSkills: 'Solved Olympiad puzzles' };
  const fillEmptyOnly = applyTierToStudentIndicators(existing, 'outstanding', true);
  assert.equal(fillEmptyOnly.thinkingSkills, 'Solved Olympiad puzzles');
  assert.equal(
    fillEmptyOnly.socialSkills,
    SA_CO_SCHOLASTIC_TIER_PRESETS.outstanding.socialSkills
  );

  const overwriteAll = applyTierToStudentIndicators(existing, 'good', false);
  assert.equal(overwriteAll.thinkingSkills, SA_CO_SCHOLASTIC_TIER_PRESETS.good.thinkingSkills);
  assert.equal(countCustomizedSaIndicators(overwriteAll), 15);
});

test('serializeSaIndicatorsToTsv and parseSaIndicatorsTsv round-trip student indicators cleanly', () => {
  const tsv = serializeSaIndicatorsToTsv(SAMPLE_STUDENTS);
  const lines = tsv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0].split('\t').length, 17);

  const modifiedTsv = [
    lines[0],
    `01\tAarav Deshmukh\tUpdated thinking\tUpdated social`,
    `02\tDiya Patil\tDiya thinking`,
  ].join('\n');

  const parsed = parseSaIndicatorsTsv(modifiedTsv, SAMPLE_STUDENTS);
  assert.equal(parsed.matchedStudents, 2);
  assert.equal(parsed.updatedCells, 3);
  assert.equal(parsed.patchesByStudentId['stu-1']?.thinkingSkills, 'Updated thinking');
  assert.equal(parsed.patchesByStudentId['stu-1']?.socialSkills, 'Updated social');
  assert.equal(parsed.patchesByStudentId['stu-2']?.thinkingSkills, 'Diya thinking');
});

test('getStudentSaCoScholasticIndicators leaves unfilled indicators empty and keeps filled ones', () => {
  const emptyResult = getStudentSaCoScholasticIndicators(SAMPLE_STUDENTS[1]);
  for (const key of SA_CO_SCHOLASTIC_INDICATOR_KEYS) {
    assert.equal(emptyResult[key], '');
  }

  const partialResult = getStudentSaCoScholasticIndicators(SAMPLE_STUDENTS[0]);
  assert.equal(partialResult.thinkingSkills, 'Custom analytical note');
  assert.equal(partialResult.socialSkills, '');
});
