import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import type { StoredTeacherAccount } from '../auth';
import type { PersistedErpState } from '../erp-persistence';
import type {
  MediaAssetRecord,
  PersistedServerErpState,
  SchoolDatabaseAdapter,
} from './adapter';
import {
  DEFAULT_ASSETS_DIR,
  detectValidatedAssetFormat,
  isValidAssetId,
  MAX_ASSET_BYTES,
  resolveConfinedAssetPath,
  sanitizeAssetCategory,
  sanitizeOriginalFileName,
} from './asset-store';
import { collectReferencedServerAssetIds } from './media-cleanup';

export const BACKUP_ARCHIVE_VERSION = 2;
export const ARCHIVE_MANIFEST_FILENAME = 'school-erp-backup.json';
export const DEFAULT_SNAPSHOTS_DIR = path.join(process.cwd(), '.data', 'backups');
export const MAX_SNAPSHOTS_TO_KEEP = 10;
export const MAX_BACKUP_MANIFEST_BYTES = 24 * 1024 * 1024; // 24 MB JSON manifest guard

const SNAPSHOT_ID_REGEX = /^snap_\d{10,16}_[a-z0-9_-]{3,24}$/;
const SAFE_ZIP_ASSET_BASENAME_REGEX = /^[a-zA-Z0-9._-]{4,128}$/;

export interface BackupPayloadDocument {
  backupVersion: number;
  exportedAt: string;
  exportedBy: string;
  provider: string;
  state: PersistedServerErpState | PersistedErpState | null;
  teachers: StoredTeacherAccount[];
  mediaAssets: MediaAssetRecord[];
}

export interface PortableZipExportResult {
  zipBuffer: Buffer;
  dateStamp: string;
  includedMediaCount: number;
  missingMediaCount: number;
  payload: BackupPayloadDocument;
}

export interface ParsedBackupImport {
  payload: BackupPayloadDocument;
  mediaBuffers: Map<string, Buffer>;
  sourceFormat: 'zip' | 'json';
  mediaFileCount: number;
}

export interface SafetySnapshotSummary {
  id: string;
  fileName: string;
  reason: string;
  createdAt: number;
  createdBy: string;
  byteSize: number;
  studentsCount: number;
  examsCount: number;
  teachersCount: number;
  mediaAssetsCount: number;
}

export interface DatabaseIntegrityIssue {
  assetId: string;
  fileName: string;
  reason: 'missing_metadata' | 'missing_file' | 'empty_file' | 'corrupted_binary';
}

export interface DatabaseVerifyReport {
  ok: boolean;
  checkedAt: number;
  sqliteQuickCheck: string;
  journalMode: string;
  dbFileSizeBytes: number;
  initialized: boolean;
  verifiedAssetCount: number;
  referencedAssetCount: number;
  totalAssetCount: number;
  missingAssetIds: string[];
  corruptedAssetIds: string[];
  issues: DatabaseIntegrityIssue[];
  warnings: string[];
}

export function isValidSnapshotId(id: string): boolean {
  return typeof id === 'string' && SNAPSHOT_ID_REGEX.test(id);
}

export function validateIncomingBackupStateShape(state: unknown): state is PersistedErpState {
  if (!state || typeof state !== 'object') return false;
  const candidate = state as Record<string, unknown>;
  return (
    typeof candidate.examConfigs === 'object' &&
    candidate.examConfigs !== null &&
    Array.isArray(candidate.students) &&
    typeof candidate.examMarksStore === 'object' &&
    candidate.examMarksStore !== null &&
    typeof candidate.examBreakdownsStore === 'object' &&
    candidate.examBreakdownsStore !== null
  );
}

export function resolveConfinedSnapshotPath(snapshotsDir: string, snapshotId: string): string {
  if (!isValidSnapshotId(snapshotId)) {
    throw new Error('Invalid snapshot identifier');
  }
  const resolvedBase = path.resolve(snapshotsDir);
  const fileName = `${snapshotId}.json`;
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Snapshot path escapes storage boundary');
  }
  return resolvedTarget;
}

/**
 * Builds a self-contained portable `.zip` archive containing the complete School ERP
 * JSON manifest (`school-erp-backup.json`) AND every media binary from `.data/assets/`.
 */
export async function buildPortableBackupZipBuffer(params: {
  db: SchoolDatabaseAdapter;
  teachers: StoredTeacherAccount[];
  actor: string;
  assetsDir?: string;
  now?: Date;
}): Promise<PortableZipExportResult> {
  const { db, teachers, actor, assetsDir = DEFAULT_ASSETS_DIR, now = new Date() } = params;
  const state = db.readFullState();
  const mediaAssets = db.listMediaAssets();
  const dateStamp = now.toISOString().slice(0, 10);

  const payload: BackupPayloadDocument = {
    backupVersion: BACKUP_ARCHIVE_VERSION,
    exportedAt: now.toISOString(),
    exportedBy: actor,
    provider: db.provider,
    state,
    teachers,
    mediaAssets,
  };

  const zip = new JSZip();
  zip.file(ARCHIVE_MANIFEST_FILENAME, JSON.stringify(payload, null, 2));

  let includedMediaCount = 0;
  let missingMediaCount = 0;
  const assetsFolder = zip.folder('assets');

  for (const asset of mediaAssets) {
    try {
      const assetPath = resolveConfinedAssetPath(assetsDir, asset.fileName);
      const bin = await readFile(assetPath);
      if (bin.length > 0 && assetsFolder) {
        assetsFolder.file(asset.fileName, bin, { binary: true });
        includedMediaCount += 1;
      } else {
        missingMediaCount += 1;
      }
    } catch {
      missingMediaCount += 1;
    }
  }

  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    zipBuffer,
    dateStamp,
    includedMediaCount,
    missingMediaCount,
    payload,
  };
}

function isZipMagicBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06))
  );
}

/**
 * Parses either a portable `.zip` archive or legacy `.json` backup into a validated
 * manifest plus confined `mediaBuffers` map.
 */
export async function parseBackupUploadBuffer(params: {
  buffer: Buffer;
  fileName?: string;
}): Promise<ParsedBackupImport> {
  const { buffer } = params;
  if (!buffer || buffer.length < 2) {
    throw new Error('Backup file is empty.');
  }

  const mediaBuffers = new Map<string, Buffer>();

  if (isZipMagicBuffer(buffer)) {
    const zip = await JSZip.loadAsync(buffer);
    const manifestEntry =
      zip.file(ARCHIVE_MANIFEST_FILENAME) ||
      zip.file(/(^|\/)school-erp-backup\.json$/i)[0] ||
      zip.file(/\.json$/i).find((f) => !f.dir && !f.name.startsWith('__MACOSX'));

    if (!manifestEntry) {
      throw new Error('ZIP archive does not contain school-erp-backup.json.');
    }

    const manifestBuf = await manifestEntry.async('nodebuffer');
    if (manifestBuf.length > MAX_BACKUP_MANIFEST_BYTES) {
      throw new Error('Backup manifest exceeds maximum allowed size.');
    }

    const parsed = JSON.parse(manifestBuf.toString('utf8')) as Partial<BackupPayloadDocument> | null;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid JSON manifest inside ZIP archive.');
    }

    const stateObj =
      parsed.state && typeof parsed.state === 'object'
        ? parsed.state
        : (parsed as unknown as PersistedErpState);

    if (!validateIncomingBackupStateShape(stateObj)) {
      throw new Error(
        'Backup archive does not contain valid school records (examConfigs, students, examMarksStore).'
      );
    }

    for (const [entryPath, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      if (!entryPath.startsWith('assets/')) continue;
      const relName = entryPath.slice('assets/'.length);
      if (
        !relName ||
        relName.includes('/') ||
        relName.includes('\\') ||
        relName.includes('..') ||
        !SAFE_ZIP_ASSET_BASENAME_REGEX.test(relName)
      ) {
        continue;
      }
      const assetBin = await entry.async('nodebuffer');
      if (assetBin.length === 0 || assetBin.length > MAX_ASSET_BYTES) {
        continue;
      }
      mediaBuffers.set(relName, assetBin);
    }

    return {
      payload: {
        backupVersion: Number(parsed.backupVersion) || BACKUP_ARCHIVE_VERSION,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
        exportedBy: typeof parsed.exportedBy === 'string' ? parsed.exportedBy : 'backup',
        provider: typeof parsed.provider === 'string' ? parsed.provider : 'sqlite-wal',
        state: stateObj,
        teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
        mediaAssets: Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets : [],
      },
      mediaBuffers,
      sourceFormat: 'zip',
      mediaFileCount: mediaBuffers.size,
    };
  }

  // Raw JSON fallback
  if (buffer.length > MAX_BACKUP_MANIFEST_BYTES) {
    throw new Error('Backup JSON exceeds maximum allowed size.');
  }
  const parsed = JSON.parse(buffer.toString('utf8')) as Partial<BackupPayloadDocument> | null;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }

  const stateObj =
    parsed.state && typeof parsed.state === 'object'
      ? parsed.state
      : (parsed as unknown as PersistedErpState);

  if (!validateIncomingBackupStateShape(stateObj)) {
    throw new Error(
      'Backup file does not contain valid school records (examConfigs, students, examMarksStore).'
    );
  }

  return {
    payload: {
      backupVersion: Number(parsed.backupVersion) || 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      exportedBy: typeof parsed.exportedBy === 'string' ? parsed.exportedBy : 'backup',
      provider: typeof parsed.provider === 'string' ? parsed.provider : 'sqlite-wal',
      state: stateObj,
      teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
      mediaAssets: Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets : [],
    },
    mediaBuffers,
    sourceFormat: 'json',
    mediaFileCount: 0,
  };
}

/**
 * Restores binary media files from a portable `.zip` backup into `.data/assets/`
 * and registers missing metadata rows in SQLite while validating every binary buffer.
 */
export async function restoreBackupMediaAssets(params: {
  db: SchoolDatabaseAdapter;
  mediaAssetsMetadata: MediaAssetRecord[];
  mediaBuffers: Map<string, Buffer>;
  actor: string;
  assetsDir?: string;
}): Promise<{ restoredCount: number; skippedCount: number }> {
  const { db, mediaAssetsMetadata, mediaBuffers, actor, assetsDir = DEFAULT_ASSETS_DIR } = params;
  if (mediaBuffers.size === 0) {
    return { restoredCount: 0, skippedCount: 0 };
  }

  await mkdir(assetsDir, { recursive: true });
  const metaByFileName = new Map<string, MediaAssetRecord>();
  for (const meta of mediaAssetsMetadata) {
    if (meta && typeof meta.fileName === 'string') {
      metaByFileName.set(meta.fileName, meta);
    }
  }

  let restoredCount = 0;
  let skippedCount = 0;

  for (const [entryFileName, buffer] of mediaBuffers.entries()) {
    const detected = detectValidatedAssetFormat(buffer);
    if (!detected) {
      skippedCount += 1;
      continue;
    }

    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const meta = metaByFileName.get(entryFileName);
    const candidateId =
      meta && isValidAssetId(meta.id) ? meta.id : `ast_${sha256.slice(0, 20)}`;

    const existingById = db.getMediaAssetById(candidateId);
    const existingBySha = db.findMediaAssetBySha256(sha256);
    const targetRecord: MediaAssetRecord = existingById ||
      existingBySha || {
        id: candidateId,
        sha256,
        originalName: sanitizeOriginalFileName(meta?.originalName, detected.extension),
        mimeType: detected.mimeType,
        byteSize: buffer.length,
        category: sanitizeAssetCategory(meta?.category),
        fileName: `${candidateId}.${detected.extension}`,
        createdBy: meta?.createdBy || actor || 'restore',
        createdAt:
          typeof meta?.createdAt === 'number' && meta.createdAt > 0
            ? meta.createdAt
            : Date.now(),
      };

    const targetPath = resolveConfinedAssetPath(assetsDir, targetRecord.fileName);
    let alreadyOnDisk = false;
    try {
      const existingBytes = await readFile(targetPath);
      if (existingBytes.length === buffer.length) {
        alreadyOnDisk = true;
      }
    } catch {
      alreadyOnDisk = false;
    }

    if (!alreadyOnDisk) {
      const tmpPath = `${targetPath}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(tmpPath, buffer);
      await rename(tmpPath, targetPath);
    }

    if (!existingById && !existingBySha) {
      db.insertMediaAsset(targetRecord);
    }
    restoredCount += 1;
  }

  return { restoredCount, skippedCount };
}

function sanitizeReasonSlug(reason: string): string {
  const cleaned = reason
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return cleaned || 'manual';
}

/**
 * Saves an atomic JSON checkpoint of the current SQLite state + teachers + media manifest
 * inside `.data/backups/` and prunes snapshots older than `maxKeep`.
 */
export async function createSafetySnapshot(params: {
  db: SchoolDatabaseAdapter;
  teachers: StoredTeacherAccount[];
  reason: string;
  actor: string;
  snapshotsDir?: string;
  maxKeep?: number;
  nowMs?: number;
}): Promise<SafetySnapshotSummary> {
  const {
    db,
    teachers,
    reason,
    actor,
    snapshotsDir = DEFAULT_SNAPSHOTS_DIR,
    maxKeep = MAX_SNAPSHOTS_TO_KEEP,
    nowMs = Date.now(),
  } = params;

  const state = db.readFullState();
  const mediaAssets = db.listMediaAssets();
  const id = `snap_${nowMs}_${sanitizeReasonSlug(reason)}`;
  const targetPath = resolveConfinedSnapshotPath(snapshotsDir, id);

  const snapshotPayload = {
    snapshotVersion: 1,
    id,
    reason: reason.trim() || 'Manual checkpoint',
    createdAt: nowMs,
    createdBy: actor || 'admin',
    backupVersion: BACKUP_ARCHIVE_VERSION,
    exportedAt: new Date(nowMs).toISOString(),
    exportedBy: actor || 'admin',
    provider: db.provider,
    state,
    teachers,
    mediaAssets,
  };

  await mkdir(snapshotsDir, { recursive: true });
  const serialized = JSON.stringify(snapshotPayload);
  const tmpPath = `${targetPath}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmpPath, serialized, 'utf8');
  await rename(tmpPath, targetPath);

  await pruneOldSnapshots(snapshotsDir, maxKeep);

  return {
    id,
    fileName: `${id}.json`,
    reason: snapshotPayload.reason,
    createdAt: nowMs,
    createdBy: snapshotPayload.createdBy,
    byteSize: Buffer.byteLength(serialized, 'utf8'),
    studentsCount: state?.students?.length || 0,
    examsCount: state?.examConfigs ? Object.keys(state.examConfigs).length : 0,
    teachersCount: teachers.length,
    mediaAssetsCount: mediaAssets.length,
  };
}

async function pruneOldSnapshots(snapshotsDir: string, maxKeep: number): Promise<void> {
  if (maxKeep < 1) return;
  const list = await listSafetySnapshots(snapshotsDir);
  if (list.length <= maxKeep) return;
  const excess = list.slice(maxKeep);
  for (const item of excess) {
    try {
      const targetPath = resolveConfinedSnapshotPath(snapshotsDir, item.id);
      await unlink(targetPath);
    } catch {
      // Ignore concurrent prune deletion
    }
  }
}

export const DAILY_AUTO_SNAPSHOT_INTERVAL_MS = 24 * 60 * 60 * 1000;

const lastDailySnapshotByKey = new Map<string, number>();

/**
 * Automatically creates a non-blocking daily safety checkpoint in `.data/backups/`
 * if the database is initialized and no snapshot has been saved within `intervalMs` (default 24h).
 */
export async function ensureDailyAutoSnapshot(params: {
  db: SchoolDatabaseAdapter;
  teachers: StoredTeacherAccount[] | (() => StoredTeacherAccount[]);
  actor: string;
  snapshotsDir?: string;
  intervalMs?: number;
  nowMs?: number;
}): Promise<SafetySnapshotSummary | null> {
  const {
    db,
    teachers,
    actor,
    snapshotsDir = DEFAULT_SNAPSHOTS_DIR,
    intervalMs = DAILY_AUTO_SNAPSHOT_INTERVAL_MS,
    nowMs = Date.now(),
  } = params;

  const cacheKey = `${db.dbPath}|${snapshotsDir}`;
  const cachedLatestAt = lastDailySnapshotByKey.get(cacheKey);
  if (
    cachedLatestAt !== undefined &&
    nowMs >= cachedLatestAt &&
    nowMs - cachedLatestAt < intervalMs
  ) {
    return null;
  }

  const health = db.getHealth();
  if (!health.initialized || health.counts.students === 0) {
    return null;
  }

  const existing = await listSafetySnapshots(snapshotsDir);
  if (existing.length > 0) {
    lastDailySnapshotByKey.set(cacheKey, existing[0].createdAt);
    if (nowMs >= existing[0].createdAt && nowMs - existing[0].createdAt < intervalMs) {
      return null;
    }
  }

  const resolvedTeachers = typeof teachers === 'function' ? teachers() : teachers;
  const created = await createSafetySnapshot({
    db,
    teachers: resolvedTeachers,
    reason: 'Daily Auto Checkpoint',
    actor: actor || 'system',
    snapshotsDir,
    nowMs,
  });
  lastDailySnapshotByKey.set(cacheKey, created.createdAt);
  return created;
}

export async function listSafetySnapshots(
  snapshotsDir: string = DEFAULT_SNAPSHOTS_DIR
): Promise<SafetySnapshotSummary[]> {
  let entries: string[] = [];
  try {
    entries = await readdir(snapshotsDir);
  } catch {
    return [];
  }

  const summaries: SafetySnapshotSummary[] = [];
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const candidateId = name.slice(0, -5);
    if (!isValidSnapshotId(candidateId)) continue;
    try {
      const filePath = resolveConfinedSnapshotPath(snapshotsDir, candidateId);
      const [fileStat, raw] = await Promise.all([stat(filePath), readFile(filePath, 'utf8')]);
      const parsed = JSON.parse(raw) as {
        id?: string;
        reason?: string;
        createdAt?: number;
        createdBy?: string;
        state?: PersistedErpState | null;
        teachers?: StoredTeacherAccount[];
        mediaAssets?: MediaAssetRecord[];
      };
      summaries.push({
        id: candidateId,
        fileName: name,
        reason: typeof parsed.reason === 'string' ? parsed.reason : 'Checkpoint',
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : fileStat.mtimeMs,
        createdBy: typeof parsed.createdBy === 'string' ? parsed.createdBy : 'admin',
        byteSize: fileStat.size,
        studentsCount: Array.isArray(parsed.state?.students) ? parsed.state.students.length : 0,
        examsCount:
          parsed.state?.examConfigs && typeof parsed.state.examConfigs === 'object'
            ? Object.keys(parsed.state.examConfigs).length
            : 0,
        teachersCount: Array.isArray(parsed.teachers) ? parsed.teachers.length : 0,
        mediaAssetsCount: Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets.length : 0,
      });
    } catch {
      // Skip malformed snapshot files cleanly
    }
  }

  summaries.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  return summaries;
}

export async function readSafetySnapshotPayload(
  snapshotId: string,
  snapshotsDir: string = DEFAULT_SNAPSHOTS_DIR
): Promise<(BackupPayloadDocument & { id: string; reason: string; createdAt: number }) | null> {
  if (!isValidSnapshotId(snapshotId)) return null;
  try {
    const filePath = resolveConfinedSnapshotPath(snapshotsDir, snapshotId);
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as BackupPayloadDocument & {
      id?: string;
      reason?: string;
      createdAt?: number;
    };
    if (!parsed || !validateIncomingBackupStateShape(parsed.state)) {
      return null;
    }
    return {
      ...parsed,
      id: snapshotId,
      reason: typeof parsed.reason === 'string' ? parsed.reason : 'Snapshot restore',
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function deleteSafetySnapshot(
  snapshotId: string,
  snapshotsDir: string = DEFAULT_SNAPSHOTS_DIR
): Promise<boolean> {
  if (!isValidSnapshotId(snapshotId)) return false;
  try {
    const filePath = resolveConfinedSnapshotPath(snapshotsDir, snapshotId);
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
}

export interface SnapshotDiffSummary {
  snapshotId: string;
  reason: string;
  createdAt: number;
  currentStudentsCount: number;
  snapshotStudentsCount: number;
  studentsDelta: number;
  studentsRestoredCount: number;
  studentsRemovedCount: number;
  currentExamsCount: number;
  snapshotExamsCount: number;
  examsDelta: number;
  examsAddedInSnapshot: string[];
  examsMissingInSnapshot: string[];
  currentTeachersCount: number;
  snapshotTeachersCount: number;
  teachersDelta: number;
  currentTemplatesCount: number;
  snapshotTemplatesCount: number;
}

/**
 * Compares a safety snapshot against the current live SQLite state and teacher count
 * so administrators can review exact changes before confirming a database rollback.
 */
export function computeSnapshotDiffSummary(params: {
  currentState: PersistedErpState | null;
  currentTeachersCount: number;
  currentTemplatesCount?: number;
  snapshot: BackupPayloadDocument & { id: string; reason: string; createdAt: number };
}): SnapshotDiffSummary {
  const { currentState, currentTeachersCount, snapshot } = params;
  const currentStudents = currentState?.students || [];
  const snapStudents = snapshot.state?.students || [];

  const currentStudentIds = new Set(currentStudents.map((s) => s.id));
  const snapStudentIds = new Set(snapStudents.map((s) => s.id));

  let studentsRestoredCount = 0;
  for (const id of snapStudentIds) {
    if (!currentStudentIds.has(id)) studentsRestoredCount += 1;
  }
  let studentsRemovedCount = 0;
  for (const id of currentStudentIds) {
    if (!snapStudentIds.has(id)) studentsRemovedCount += 1;
  }

  const currentExamIds = Object.keys(currentState?.examConfigs || {});
  const snapExamIds = Object.keys(snapshot.state?.examConfigs || {});
  const currentExamSet = new Set(currentExamIds);
  const snapExamSet = new Set(snapExamIds);

  const examsAddedInSnapshot = snapExamIds.filter((id) => !currentExamSet.has(id));
  const examsMissingInSnapshot = currentExamIds.filter((id) => !snapExamSet.has(id));

  const snapshotTeachersCount = Array.isArray(snapshot.teachers) ? snapshot.teachers.length : 0;
  const currentTemplatesCount =
    typeof params.currentTemplatesCount === 'number'
      ? params.currentTemplatesCount
      : currentState?.reportCardTemplates?.length || 0;
  const snapshotTemplatesCount = snapshot.state?.reportCardTemplates?.length || 0;

  return {
    snapshotId: snapshot.id,
    reason: snapshot.reason,
    createdAt: snapshot.createdAt,
    currentStudentsCount: currentStudents.length,
    snapshotStudentsCount: snapStudents.length,
    studentsDelta: snapStudents.length - currentStudents.length,
    studentsRestoredCount,
    studentsRemovedCount,
    currentExamsCount: currentExamIds.length,
    snapshotExamsCount: snapExamIds.length,
    examsDelta: snapExamIds.length - currentExamIds.length,
    examsAddedInSnapshot,
    examsMissingInSnapshot,
    currentTeachersCount,
    snapshotTeachersCount,
    teachersDelta: snapshotTeachersCount - currentTeachersCount,
    currentTemplatesCount,
    snapshotTemplatesCount,
  };
}

/**
 * Runs a comprehensive SQLite + binary media integrity audit:
 * 1) Executes SQLite `PRAGMA quick_check`
 * 2) Scans all student photos, logos, signatures, and template images for `/api/assets/<id>` refs
 * 3) Confirms each referenced asset exists in SQLite `media_assets` AND on disk with valid binary magic bytes.
 */
export async function runDatabaseAndMediaIntegrityCheck(params: {
  db: SchoolDatabaseAdapter;
  assetsDir?: string;
}): Promise<DatabaseVerifyReport> {
  const { db, assetsDir = DEFAULT_ASSETS_DIR } = params;
  const checkedAt = Date.now();
  const sqliteQuickCheck = db.runQuickCheck();
  const health = db.getHealth();
  const state = db.readFullState();
  const allAssets = db.listMediaAssets();
  const assetMap = new Map<string, MediaAssetRecord>();
  for (const asset of allAssets) {
    assetMap.set(asset.id, asset);
  }

  const referencedIds = collectReferencedServerAssetIds(state, db.listTemplates());
  const missingAssetIds: string[] = [];
  const corruptedAssetIds: string[] = [];
  const issues: DatabaseIntegrityIssue[] = [];
  const warnings: string[] = [];

  if (sqliteQuickCheck.toLowerCase() !== 'ok') {
    warnings.push(`SQLite quick_check reported: ${sqliteQuickCheck}`);
  }

  let verifiedAssetCount = 0;

  const checkedIds = new Set<string>();

  for (const refId of referencedIds) {
    checkedIds.add(refId);
    const meta = assetMap.get(refId);
    if (!meta) {
      missingAssetIds.push(refId);
      issues.push({
        assetId: refId,
        fileName: refId,
        reason: 'missing_metadata',
      });
      continue;
    }

    try {
      const targetPath = resolveConfinedAssetPath(assetsDir, meta.fileName);
      const bin = await readFile(targetPath);
      if (bin.length === 0) {
        corruptedAssetIds.push(refId);
        issues.push({ assetId: refId, fileName: meta.fileName, reason: 'empty_file' });
      } else if (!detectValidatedAssetFormat(bin)) {
        corruptedAssetIds.push(refId);
        issues.push({ assetId: refId, fileName: meta.fileName, reason: 'corrupted_binary' });
      } else {
        verifiedAssetCount += 1;
      }
    } catch {
      missingAssetIds.push(refId);
      issues.push({ assetId: refId, fileName: meta.fileName, reason: 'missing_file' });
    }
  }

  for (const asset of allAssets) {
    if (checkedIds.has(asset.id)) continue;
    try {
      const targetPath = resolveConfinedAssetPath(assetsDir, asset.fileName);
      const bin = await readFile(targetPath);
      if (bin.length === 0 || !detectValidatedAssetFormat(bin)) {
        corruptedAssetIds.push(asset.id);
        issues.push({
          assetId: asset.id,
          fileName: asset.fileName,
          reason: bin.length === 0 ? 'empty_file' : 'corrupted_binary',
        });
      } else {
        verifiedAssetCount += 1;
      }
    } catch {
      missingAssetIds.push(asset.id);
      issues.push({ assetId: asset.id, fileName: asset.fileName, reason: 'missing_file' });
    }
  }

  if (missingAssetIds.length > 0) {
    warnings.push(
      `${missingAssetIds.length} media file(s) referenced in the database could not be found on disk.`
    );
  }
  if (corruptedAssetIds.length > 0) {
    warnings.push(`${corruptedAssetIds.length} media file(s) failed binary validation.`);
  }

  const ok =
    sqliteQuickCheck.toLowerCase() === 'ok' &&
    missingAssetIds.length === 0 &&
    corruptedAssetIds.length === 0;

  return {
    ok,
    checkedAt,
    sqliteQuickCheck,
    journalMode: health.journalMode,
    dbFileSizeBytes: health.fileSizeBytes,
    initialized: health.initialized,
    verifiedAssetCount,
    referencedAssetCount: referencedIds.size,
    totalAssetCount: allAssets.length,
    missingAssetIds,
    corruptedAssetIds,
    issues,
    warnings,
  };
}

function isPrivateLanIpv4(address: string): boolean {
  if (address.startsWith('192.168.') || address.startsWith('10.')) return true;
  if (address.startsWith('172.')) {
    const second = Number(address.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

/**
 * Discovers active local LAN IPv4 addresses so non-IT admins can copy and share
 * the School Server login link with teachers on the same Wi-Fi network.
 */
export function discoverLocalLanUrls(port: number | string = process.env.PORT || 3000): string[] {
  const numericPort = Number(port) || 3000;
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ address: string; isPrivate: boolean }> = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (!info.address || info.address.startsWith('169.254.')) continue;
      candidates.push({
        address: info.address,
        isPrivate: isPrivateLanIpv4(info.address),
      });
    }
  }

  candidates.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate) || a.address.localeCompare(b.address));

  const seen = new Set<string>();
  const urls: string[] = [];
  for (const c of candidates) {
    const suffix = numericPort === 80 ? '' : `:${numericPort}`;
    const url = `http://${c.address}${suffix}`;
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }

  return urls;
}
