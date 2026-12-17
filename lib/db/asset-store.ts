import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { MediaAssetCategory, MediaAssetRecord, SchoolDatabaseAdapter } from './adapter';

export const MAX_ASSET_BYTES = 8 * 1024 * 1024; // 8 MB
export const DEFAULT_ASSETS_DIR = path.join(process.cwd(), '.data', 'assets');

const SAFE_ASSET_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

const VALID_CATEGORIES = new Set<MediaAssetCategory>([
  'school-logo',
  'student-photo',
  'signature',
  'stamp',
  'document-image',
  'watermark',
  'custom-font',
  'other',
]);

export interface DetectedAssetFormat {
  mimeType: string;
  extension: string;
  isImage: boolean;
}

/**
 * Strictly inspects leading binary magic bytes so spoofed HTML/SVG/JS scripts
 * can never be uploaded disguised as images or fonts.
 */
export function detectValidatedAssetFormat(buffer: Buffer): DetectedAssetFormat | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png', isImage: true };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg', isImage: true };
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { mimeType: 'image/gif', extension: 'gif', isImage: true };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: 'image/webp', extension: 'webp', isImage: true };
  }

  // WOFF2 font: wOF2
  if (
    buffer[0] === 0x77 &&
    buffer[1] === 0x4f &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x32
  ) {
    return { mimeType: 'font/woff2', extension: 'woff2', isImage: false };
  }

  // OpenType font (OTF): OTTO
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x54 &&
    buffer[2] === 0x54 &&
    buffer[3] === 0x4f
  ) {
    return { mimeType: 'font/otf', extension: 'otf', isImage: false };
  }

  // TrueType font (TTF): 00 01 00 00 or 'true'
  if (
    (buffer[0] === 0x00 && buffer[1] === 0x01 && buffer[2] === 0x00 && buffer[3] === 0x00) ||
    (buffer[0] === 0x74 && buffer[1] === 0x72 && buffer[2] === 0x75 && buffer[3] === 0x65)
  ) {
    return { mimeType: 'font/ttf', extension: 'ttf', isImage: false };
  }

  return null;
}

export function isValidAssetId(id: string): boolean {
  return typeof id === 'string' && SAFE_ASSET_ID_REGEX.test(id);
}

export function sanitizeAssetCategory(raw: unknown): MediaAssetCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as MediaAssetCategory)) {
    return raw as MediaAssetCategory;
  }
  return 'other';
}

export function sanitizeOriginalFileName(raw: unknown, fallbackExt: string): string {
  const base =
    typeof raw === 'string'
      ? path.basename(raw).replace(/[^a-zA-Z0-9._ -]/g, '_').trim().slice(0, 120)
      : '';
  return base || `asset.${fallbackExt}`;
}

export function resolveConfinedAssetPath(assetsDir: string, fileName: string): string {
  const resolvedBase = path.resolve(assetsDir);
  const cleanName = path.basename(fileName);
  if (cleanName !== fileName || cleanName.includes('..') || cleanName.includes('\0')) {
    throw new Error('Invalid asset file name');
  }
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Asset path escapes storage boundary');
  }
  return resolvedTarget;
}

export interface StoreAssetResult {
  record: MediaAssetRecord;
  url: string;
  deduplicated: boolean;
}

export async function storeMediaAsset(params: {
  db: SchoolDatabaseAdapter;
  buffer: Buffer;
  originalName?: string;
  category?: unknown;
  createdBy: string;
  assetsDir?: string;
}): Promise<StoreAssetResult> {
  const { db, buffer, originalName, createdBy, assetsDir = DEFAULT_ASSETS_DIR } = params;

  if (!buffer || buffer.length === 0) {
    throw new Error('Asset file is empty');
  }
  if (buffer.length > MAX_ASSET_BYTES) {
    throw new Error('Asset exceeds maximum allowed size of 8 MB');
  }

  const detected = detectValidatedAssetFormat(buffer);
  if (!detected) {
    throw new Error('Unsupported or invalid file format. Allowed: PNG, JPG, WEBP, GIF, TTF, OTF, WOFF2');
  }

  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const existing = db.findMediaAssetBySha256(sha256);
  if (existing) {
    // Ensure file still exists on disk; if missing, rewrite it atomically
    const existingPath = resolveConfinedAssetPath(assetsDir, existing.fileName);
    try {
      await readFile(existingPath);
    } catch {
      await mkdir(assetsDir, { recursive: true });
      const tmpPath = `${existingPath}.${Date.now()}.tmp`;
      await writeFile(tmpPath, buffer);
      await rename(tmpPath, existingPath);
    }
    return {
      record: existing,
      url: `/api/assets/${existing.id}`,
      deduplicated: true,
    };
  }

  const id = `ast_${sha256.slice(0, 20)}`;
  const fileName = `${id}.${detected.extension}`;
  const targetPath = resolveConfinedAssetPath(assetsDir, fileName);

  await mkdir(assetsDir, { recursive: true });
  const tmpPath = `${targetPath}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmpPath, buffer);
  await rename(tmpPath, targetPath);

  const record: MediaAssetRecord = {
    id,
    sha256,
    originalName: sanitizeOriginalFileName(originalName, detected.extension),
    mimeType: detected.mimeType,
    byteSize: buffer.length,
    category: sanitizeAssetCategory(params.category),
    fileName,
    createdBy: createdBy || 'system',
    createdAt: Date.now(),
  };

  db.insertMediaAsset(record);
  db.appendAuditLog({
    actor: createdBy || 'system',
    role: 'user',
    action: 'upload_asset',
    entityType: 'media_asset',
    entityId: record.id,
    summary: `Uploaded ${record.category} (${record.originalName}, ${record.byteSize} bytes)`,
    createdAt: record.createdAt,
  });

  return {
    record,
    url: `/api/assets/${record.id}`,
    deduplicated: false,
  };
}

export async function readMediaAssetBinary(params: {
  db: SchoolDatabaseAdapter;
  id: string;
  assetsDir?: string;
}): Promise<{ record: MediaAssetRecord; buffer: Buffer } | null> {
  const { db, id, assetsDir = DEFAULT_ASSETS_DIR } = params;
  if (!isValidAssetId(id)) return null;

  const record = db.getMediaAssetById(id);
  if (!record) return null;

  const filePath = resolveConfinedAssetPath(assetsDir, record.fileName);
  try {
    const buffer = await readFile(filePath);
    return { record, buffer };
  } catch {
    return null;
  }
}

export async function removeMediaAsset(params: {
  db: SchoolDatabaseAdapter;
  id: string;
  actor: string;
  assetsDir?: string;
}): Promise<boolean> {
  const { db, id, actor, assetsDir = DEFAULT_ASSETS_DIR } = params;
  if (!isValidAssetId(id)) return false;

  const record = db.getMediaAssetById(id);
  if (!record) return false;

  const filePath = resolveConfinedAssetPath(assetsDir, record.fileName);
  try {
    await unlink(filePath);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== 'ENOENT') {
      throw err;
    }
  }

  const deleted = db.deleteMediaAsset(id);
  if (deleted) {
    db.appendAuditLog({
      actor,
      role: 'admin',
      action: 'delete_asset',
      entityType: 'media_asset',
      entityId: id,
      summary: `Deleted ${record.category} (${record.originalName})`,
      createdAt: Date.now(),
    });
  }
  return deleted;
}

/**
 * Helper to accept a data URL (e.g., data:image/png;base64,...) and decode it into a Buffer.
 */
export function decodeBase64DataUrl(dataUrl: string): Buffer | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const rawBase64 = match[2].replace(/\s+/g, '');
  if (!rawBase64 || rawBase64.length > Math.ceil((MAX_ASSET_BYTES * 4) / 3) + 16) {
    return null;
  }
  return Buffer.from(rawBase64, 'base64');
}
