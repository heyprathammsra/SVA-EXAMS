import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import type { PersistedServerErpState } from './adapter';
import { storeMediaAsset } from './asset-store';
import {
  buildPortableBackupZipBuffer,
  computeSnapshotDiffSummary,
  createSafetySnapshot,
  DAILY_AUTO_SNAPSHOT_INTERVAL_MS,
  deleteSafetySnapshot,
  discoverLocalLanUrls,
  ensureDailyAutoSnapshot,
  isValidSnapshotId,
  listSafetySnapshots,
  parseBackupUploadBuffer,
  readSafetySnapshotPayload,
  restoreBackupMediaAssets,
  runDatabaseAndMediaIntegrityCheck,
} from './backup-archive';
import { SqliteSchoolDatabaseAdapter } from './sqlite-adapter';

const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function createDefaultSchoolErpState(): PersistedServerErpState {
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
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '1',
        name: 'Aarav Sharma',
        section: 'Diamond',
        marks: { English: 88 },
      },
    ],
    examMarksStore: { 'SA-1': { 'stu-1': { English: 88 } } },
    examBreakdownsStore: {},
    examRemarksStore: {},
  };
}

test('portable zip backup exports & restores full ERP state plus binary media assets', async () => {
  const sourceDir = mkdtempSync(path.join(tmpdir(), 'sva-zip-src-'));
  const targetDir = mkdtempSync(path.join(tmpdir(), 'sva-zip-dst-'));
  const srcAssetsDir = path.join(sourceDir, 'assets');
  const dstAssetsDir = path.join(targetDir, 'assets');
  const srcDb = new SqliteSchoolDatabaseAdapter(path.join(sourceDir, 'school-erp.sqlite'));
  const dstDb = new SqliteSchoolDatabaseAdapter(path.join(targetDir, 'school-erp.sqlite'));

  try {
    const uploaded = await storeMediaAsset({
      db: srcDb,
      buffer: TINY_PNG_BUFFER,
      originalName: 'student-ajinkya.png',
      category: 'student-photo',
      createdBy: 'admin',
      assetsDir: srcAssetsDir,
    });

    const baseState = createDefaultSchoolErpState();
    baseState.students[0].photoUrl = uploaded.url;
    srcDb.writeFullState({ ...baseState, lastModifiedBy: 'admin', lastModifiedRole: 'admin' });

    const exported = await buildPortableBackupZipBuffer({
      db: srcDb,
      teachers: [],
      actor: 'admin',
      assetsDir: srcAssetsDir,
    });
    assert.equal(exported.includedMediaCount, 1);
    assert.equal(exported.missingMediaCount, 0);
    assert.ok(exported.zipBuffer.length > 100);

    const parsed = await parseBackupUploadBuffer({
      buffer: exported.zipBuffer,
      fileName: 'school-erp-backup.zip',
    });
    assert.equal(parsed.sourceFormat, 'zip');
    assert.equal(parsed.mediaFileCount, 1);
    assert.ok(parsed.payload.state);

    dstDb.writeFullState({
      ...parsed.payload.state,
      lastModifiedBy: 'admin',
      lastModifiedRole: 'admin',
    });

    const mediaRestore = await restoreBackupMediaAssets({
      db: dstDb,
      mediaAssetsMetadata: parsed.payload.mediaAssets,
      mediaBuffers: parsed.mediaBuffers,
      actor: 'admin',
      assetsDir: dstAssetsDir,
    });
    assert.equal(mediaRestore.restoredCount, 1);
    assert.equal(mediaRestore.skippedCount, 0);

    const verify = await runDatabaseAndMediaIntegrityCheck({
      db: dstDb,
      assetsDir: dstAssetsDir,
    });
    assert.equal(verify.ok, true);
    assert.equal(verify.sqliteQuickCheck, 'ok');
    assert.equal(verify.verifiedAssetCount, 1);
    assert.equal(verify.missingAssetIds.length, 0);
  } finally {
    srcDb.close();
    dstDb.close();
    rmSync(sourceDir, { recursive: true, force: true });
    rmSync(targetDir, { recursive: true, force: true });
  }
});

test('parseBackupUploadBuffer blocks zip-slip paths and spoofed media binaries cleanly', async () => {
  const baseState = createDefaultSchoolErpState();
  const zip = new JSZip();
  zip.file(
    'school-erp-backup.json',
    JSON.stringify({
      backupVersion: 2,
      exportedAt: new Date().toISOString(),
      exportedBy: 'admin',
      provider: 'sqlite-wal',
      state: baseState,
      teachers: [],
      mediaAssets: [],
    })
  );
  zip.file('assets/../../evil.png', TINY_PNG_BUFFER);
  zip.file('assets/valid.png', TINY_PNG_BUFFER);

  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const parsed = await parseBackupUploadBuffer({ buffer: zipBuf });
  assert.equal(parsed.mediaBuffers.has('valid.png'), true);
  assert.equal(parsed.mediaBuffers.has('../../evil.png'), false);
  assert.equal(parsed.mediaBuffers.size, 1);
});

test('safety snapshots create, list, prune older than maxKeep, read, and delete', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-snap-test-'));
  const snapshotsDir = path.join(dir, 'backups');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));

  try {
    const state = createDefaultSchoolErpState();
    db.writeFullState({ ...state, lastModifiedBy: 'admin', lastModifiedRole: 'admin' });

    const s1 = await createSafetySnapshot({
      db,
      teachers: [],
      reason: 'Before Restore',
      actor: 'admin',
      snapshotsDir,
      maxKeep: 2,
      nowMs: 1_700_000_001_000,
    });
    const s2 = await createSafetySnapshot({
      db,
      teachers: [],
      reason: 'Before Rollback',
      actor: 'admin',
      snapshotsDir,
      maxKeep: 2,
      nowMs: 1_700_000_002_000,
    });
    const s3 = await createSafetySnapshot({
      db,
      teachers: [],
      reason: 'Manual Checkpoint',
      actor: 'admin',
      snapshotsDir,
      maxKeep: 2,
      nowMs: 1_700_000_003_000,
    });

    assert.equal(isValidSnapshotId(s3.id), true);
    assert.equal(isValidSnapshotId('../etc/passwd'), false);

    const listed = await listSafetySnapshots(snapshotsDir);
    assert.equal(listed.length, 2);
    assert.equal(listed[0].id, s3.id);
    assert.equal(listed[1].id, s2.id);
    assert.equal(listed.some((item) => item.id === s1.id), false);

    const loaded = await readSafetySnapshotPayload(s3.id, snapshotsDir);
    assert.ok(loaded);
    assert.equal(loaded.state?.students.length, state.students.length);

    const removed = await deleteSafetySnapshot(s2.id, snapshotsDir);
    assert.equal(removed, true);
    assert.equal((await listSafetySnapshots(snapshotsDir)).length, 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ensureDailyAutoSnapshot creates a checkpoint once per 24-hour interval', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-daily-snap-test-'));
  const snapshotsDir = path.join(dir, 'backups');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));

  try {
    // Uninitialized DB skips auto snapshot
    const skippedEmpty = await ensureDailyAutoSnapshot({
      db,
      teachers: [],
      actor: 'admin',
      snapshotsDir,
      nowMs: 1_700_000_000_000,
    });
    assert.equal(skippedEmpty, null);

    const state = createDefaultSchoolErpState();
    db.writeFullState({ ...state, lastModifiedBy: 'admin', lastModifiedRole: 'admin' });

    const first = await ensureDailyAutoSnapshot({
      db,
      teachers: [],
      actor: 'admin',
      snapshotsDir,
      nowMs: 1_700_000_000_000,
    });
    assert.ok(first);
    assert.equal(first.reason, 'Daily Auto Checkpoint');

    // Within 24 hours: skips
    const second = await ensureDailyAutoSnapshot({
      db,
      teachers: [],
      actor: 'admin',
      snapshotsDir,
      nowMs: 1_700_000_000_000 + DAILY_AUTO_SNAPSHOT_INTERVAL_MS - 1000,
    });
    assert.equal(second, null);

    // After 24 hours: creates a new checkpoint
    const third = await ensureDailyAutoSnapshot({
      db,
      teachers: [],
      actor: 'admin',
      snapshotsDir,
      nowMs: 1_700_000_000_000 + DAILY_AUTO_SNAPSHOT_INTERVAL_MS + 1000,
    });
    assert.ok(third);
    assert.notEqual(third.id, first.id);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runDatabaseAndMediaIntegrityCheck detects missing disk media files accurately', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-verify-test-'));
  const assetsDir = path.join(dir, 'assets');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));

  try {
    const state = createDefaultSchoolErpState();
    state.students[0].photoUrl = '/api/assets/ast_missing00000001';
    db.writeFullState({ ...state, lastModifiedBy: 'admin', lastModifiedRole: 'admin' });

    const report = await runDatabaseAndMediaIntegrityCheck({ db, assetsDir });
    assert.equal(report.ok, false);
    assert.equal(report.sqliteQuickCheck, 'ok');
    assert.deepEqual(report.missingAssetIds, ['ast_missing00000001']);
    assert.ok(report.warnings.length > 0);

    const lanUrls = discoverLocalLanUrls(3000);
    assert.ok(Array.isArray(lanUrls));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('computeSnapshotDiffSummary calculates restored, removed, and exam deltas accurately', () => {
  const currentState = createDefaultSchoolErpState();
  currentState.students.push({
    id: 'stu-2',
    rollNo: '2',
    name: 'Diya Patel',
    section: 'Diamond',
    marks: { English: 92 },
  });

  const snapState = createDefaultSchoolErpState();
  snapState.students.push({
    id: 'stu-old',
    rollNo: '3',
    name: 'Rohan Verma',
    section: 'Diamond',
    marks: { English: 75 },
  });
  snapState.examConfigs['PT-1'] = {
    id: 'PT-1',
    code: 'PT-1',
    name: 'Periodic Test 1',
    totalFormula: 'sum',
    subjects: [{ name: 'English', maxMarks: 25, passMarks: 8 }],
  };

  const diff = computeSnapshotDiffSummary({
    currentState,
    currentTeachersCount: 2,
    currentTemplatesCount: 1,
    snapshot: {
      id: 'snap_1700000005000_manual',
      reason: 'Before Term Change',
      createdAt: 1700000005000,
      backupVersion: 2,
      exportedAt: new Date(1700000005000).toISOString(),
      exportedBy: 'admin',
      provider: 'sqlite-wal',
      state: snapState,
      teachers: [],
      mediaAssets: [],
    },
  });

  assert.equal(diff.currentStudentsCount, 2);
  assert.equal(diff.snapshotStudentsCount, 2);
  assert.equal(diff.studentsRestoredCount, 1);
  assert.equal(diff.studentsRemovedCount, 1);
  assert.equal(diff.examsDelta, 1);
  assert.deepEqual(diff.examsAddedInSnapshot, ['PT-1']);
  assert.equal(diff.teachersDelta, -2);
});

test('createSafetySnapshot and listSafetySnapshots include mediaAssetsCount and custom label', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-snap-media-test-'));
  const snapshotsDir = path.join(dir, 'backups');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));

  try {
    const state = createDefaultSchoolErpState();
    db.writeFullState({ ...state, lastModifiedBy: 'admin', lastModifiedRole: 'admin' });
    db.insertMediaAsset({
      id: 'ast_media00000000001',
      sha256: 'a'.repeat(64),
      originalName: 'crest.png',
      mimeType: 'image/png',
      byteSize: 128,
      category: 'school-logo',
      fileName: 'ast_media00000000001.png',
      createdBy: 'admin',
      createdAt: 1_700_000_000_000,
    });

    const created = await createSafetySnapshot({
      db,
      teachers: [],
      reason: 'Before Term 2 Promotion',
      actor: 'admin',
      snapshotsDir,
      nowMs: 1_700_000_010_000,
    });
    assert.equal(created.reason, 'Before Term 2 Promotion');
    assert.equal(created.mediaAssetsCount, 1);

    const listed = await listSafetySnapshots(snapshotsDir);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].reason, 'Before Term 2 Promotion');
    assert.equal(listed[0].mediaAssetsCount, 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

