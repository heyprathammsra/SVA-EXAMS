import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { PersistedErpState } from './erp-persistence';
import {
  collectChangedExamIdsForSnapshot,
  haveErpSnapshotDataChanged,
  isStaleBaseUpdatedAt,
  resolveDirtyExamWriteScope,
} from './erp-state-guard';
import { sanitizeAndValidateErpState } from './erp-security';
import { SqliteSchoolDatabaseAdapter } from './db/sqlite-adapter';
import type { PersistedServerErpState } from './db/adapter';

function makeBaseState(): PersistedErpState {
  return {
    version: 1,
    initialized: true,
    updatedAt: 2000,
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
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
        ],
      },
      'PT-3': {
        id: 'PT-3',
        code: 'PT-3',
        name: 'Periodic Test 3',
        totalFormula: 'sum',
        subjects: [{ name: 'English', maxMarks: 25, passMarks: 9 }],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '1',
        name: 'Ajinkya',
        section: 'Diamond',
        class: '9',
        marks: { English: 5, Mathematics: 82 },
        breakdowns: { English: { writtenExam: 5 } },
        customRemarks: 'Good focus',
        subjectRemarks: { English: 'Improving' },
      },
    ],
    examMarksStore: {
      'SA-1': { 'stu-1': { English: 5, Mathematics: 82 } },
      'PT-3': { 'stu-1': { English: 18 } },
    },
    examBreakdownsStore: {
      'SA-1': { 'stu-1': { English: { writtenExam: 5 } } },
      'PT-3': {},
    },
    examRemarksStore: {
      'SA-1': {
        'stu-1': {
          customRemarks: 'Good focus',
          subjectRemarks: { English: 'Improving' },
        },
      },
      'PT-3': {
        'stu-1': {
          customRemarks: 'Neat test',
          subjectRemarks: { English: 'Strong' },
        },
      },
    },
  };
}

test('haveErpSnapshotDataChanged treats slim omitted fields as equivalent to empty containers', () => {
  const base = makeBaseState();
  const hydratedSlim = {
    ...base,
    examRemarksStore: {},
    reportCardTemplates: [],
    examTemplateAssignments: {},
  };
  const omitted = {
    ...base,
    examRemarksStore: undefined,
    reportCardTemplates: undefined,
    examTemplateAssignments: undefined,
  };

  assert.equal(haveErpSnapshotDataChanged(omitted, hydratedSlim), false);

  const mutated = {
    ...hydratedSlim,
    reportCardTemplates: [{ id: 'tpl-1', name: 'A4' } as never],
  };
  assert.equal(haveErpSnapshotDataChanged(hydratedSlim, mutated), true);
});

test('collectChangedExamIdsForSnapshot scopes edits only to modified exams', () => {
  const base = makeBaseState();
  const nextSameMarks = {
    ...base,
    students: [{ ...base.students[0], fatherName: 'Updated Parent' }],
  };
  assert.deepEqual(collectChangedExamIdsForSnapshot(base, nextSameMarks, 'SA-1'), []);

  const nextPt3Edit = {
    ...base,
    examMarksStore: {
      ...base.examMarksStore,
      'PT-3': { 'stu-1': { English: 21 } },
    },
  };
  assert.deepEqual(collectChangedExamIdsForSnapshot(base, nextPt3Edit, 'SA-1'), ['PT-3']);
});

test('isStaleBaseUpdatedAt rejects older client snapshots cleanly', () => {
  assert.equal(isStaleBaseUpdatedAt({ baseUpdatedAt: 1000, serverUpdatedAt: 2000 }), true);
  assert.equal(isStaleBaseUpdatedAt({ baseUpdatedAt: 2000, serverUpdatedAt: 2000 }), false);
  assert.equal(isStaleBaseUpdatedAt({ baseUpdatedAt: undefined, serverUpdatedAt: 2000 }), false);
});

test('sanitizeAndValidateErpState preserves untouched exams when admin saves scoped or empty dirtyExams', () => {
  const serverState = makeBaseState();

  // Stale client enters SA-1 edit with empty PT-3 and scoped dirtyExams: ['SA-1']
  const staleClientSavingSa1: PersistedErpState = {
    ...serverState,
    selectedExam: 'SA-1',
    students: [
      {
        ...serverState.students[0],
        marks: { English: 77, Mathematics: 82 },
      },
    ],
    examMarksStore: {
      'SA-1': { 'stu-1': { English: 77, Mathematics: 82 } },
      'PT-3': {},
    },
    examRemarksStore: {
      'SA-1': serverState.examRemarksStore!['SA-1'],
      'PT-3': {},
    },
  };

  const sa1Scoped = sanitizeAndValidateErpState(
    staleClientSavingSa1,
    serverState,
    'admin',
    3000,
    null,
    { writeScope: resolveDirtyExamWriteScope(['SA-1']) }
  );
  assert.equal(sa1Scoped.examMarksStore['SA-1']['stu-1'].English, 77);
  assert.equal(sa1Scoped.examMarksStore['PT-3']['stu-1'].English, 18);
  assert.equal(sa1Scoped.examRemarksStore?.['PT-3']?.['stu-1']?.customRemarks, 'Neat test');

  // Admin edits student profile with dirtyExams: [] while student row had stale empty marks
  const rosterOnlyUpdate: PersistedErpState = {
    ...serverState,
    selectedExam: 'SA-1',
    students: [
      {
        ...serverState.students[0],
        fatherName: 'Rajesh',
        marks: {},
        breakdowns: {},
        customRemarks: '',
        subjectRemarks: {},
      },
    ],
    examMarksStore: { 'SA-1': {}, 'PT-3': {} },
    examBreakdownsStore: { 'SA-1': {}, 'PT-3': {} },
    examRemarksStore: {},
  };

  const preservedAll = sanitizeAndValidateErpState(
    rosterOnlyUpdate,
    serverState,
    'admin',
    4000,
    null,
    { writeScope: resolveDirtyExamWriteScope([]) }
  );
  assert.equal(preservedAll.students[0].fatherName, 'Rajesh');
  assert.equal(preservedAll.examMarksStore['SA-1']['stu-1'].English, 5);
  assert.equal(preservedAll.examMarksStore['PT-3']['stu-1'].English, 18);
  assert.equal(preservedAll.students[0].marks.English, 5);
  assert.deepEqual(preservedAll.students[0].breakdowns?.English, { writtenExam: 5 });
  assert.equal(preservedAll.students[0].customRemarks, 'Good focus');

  // Verify stale serverState.students[0].marks does NOT overwrite newer serverState.examMarksStore['SA-1']
  // when saving a scoped PT-3 edit
  const serverWithUpdatedStore: PersistedErpState = {
    ...serverState,
    selectedExam: 'SA-1',
    students: [
      {
        ...serverState.students[0],
        marks: { English: 10, Mathematics: 50 }, // stale roster snapshot on SA-1
      },
    ],
    examMarksStore: {
      'SA-1': { 'stu-1': { English: 91.5, Mathematics: 88 } }, // authoritative SA-1 marks
      'PT-3': { 'stu-1': { English: 18 } },
    },
  };
  const pt3OnlyClient: PersistedErpState = {
    ...serverWithUpdatedStore,
    selectedExam: 'PT-3',
    students: [
      {
        ...serverWithUpdatedStore.students[0],
        marks: { English: 20.5 },
      },
    ],
    examMarksStore: {
      'SA-1': {},
      'PT-3': { 'stu-1': { English: 20.5 } },
    },
  };
  const mergedPt3 = sanitizeAndValidateErpState(
    pt3OnlyClient,
    serverWithUpdatedStore,
    'admin',
    5000,
    null,
    { writeScope: resolveDirtyExamWriteScope(['PT-3']) }
  );
  assert.equal(mergedPt3.examMarksStore['PT-3']['stu-1'].English, 20.5);
  assert.equal(mergedPt3.examMarksStore['SA-1']['stu-1'].English, 91.5);
});

test('SqliteSchoolDatabaseAdapter checkpoints WAL frames after writes and truncates on close', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-wal-durability-'));
  const dbPath = path.join(dir, 'school-erp.sqlite');
  const db = new SqliteSchoolDatabaseAdapter(dbPath);

  try {
    const serverState: PersistedServerErpState = {
      ...makeBaseState(),
      lastModifiedBy: 'admin',
      lastModifiedRole: 'admin',
    };
    db.writeFullState(serverState);

    // Copy ONLY the base .sqlite file (ignoring -wal/-shm) to simulate base-file snapshot durability
    const baseCopyPath = path.join(dir, 'base-only-copy.sqlite');
    copyFileSync(dbPath, baseCopyPath);
    const copyDb = new SqliteSchoolDatabaseAdapter(baseCopyPath);
    const loadedFromBase = copyDb.readFullState();
    copyDb.close();

    assert.ok(loadedFromBase);
    assert.equal(loadedFromBase.examMarksStore['PT-3']['stu-1'].English, 18);
    assert.equal(loadedFromBase.examMarksStore['SA-1']['stu-1'].English, 5);

    db.close();
    const walPath = `${dbPath}-wal`;
    if (existsSync(walPath)) {
      assert.equal(statSync(walPath).size, 0);
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
