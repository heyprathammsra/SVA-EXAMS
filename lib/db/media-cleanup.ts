import type { MediaAssetCategory, MediaAssetRecord } from './adapter';
import type { PersistedErpState } from '../erp-persistence';
import type { ReportCardTemplateConfig } from '../report-card-template';

const ASSET_URL_REGEX = /\/api\/assets\/(ast_[a-zA-Z0-9_-]{8,64})/g;
const DATA_URL_BASE64_REGEX = /^data:([a-zA-Z0-9.+/-]+);base64,[A-Za-z0-9+/=\s]+$/;

function extractAssetIdsFromString(value: unknown, out: Set<string>): void {
  if (typeof value !== 'string' || !value.includes('/api/assets/')) return;
  ASSET_URL_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ASSET_URL_REGEX.exec(value)) !== null) {
    out.add(match[1]);
  }
}

export function isEmbeddedBase64DataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:') && DATA_URL_BASE64_REGEX.test(value.trim());
}

/**
 * Scans the entire School ERP state (students, Word report card templates, custom blocks,
 * logos, signatures, and uploaded fonts) as well as any standalone templates stored directly
 * in SQLite, returning every actively referenced `/api/assets/<id>` ID.
 */
export function collectReferencedServerAssetIds(
  state: PersistedErpState | null | undefined,
  extraTemplates?: ReportCardTemplateConfig[]
): Set<string> {
  const ids = new Set<string>();

  if (state) {
    for (const stu of state.students || []) {
      extractAssetIdsFromString(stu.photoUrl, ids);
    }
  }

  const allTemplates: ReportCardTemplateConfig[] = [
    ...(state?.reportCardTemplates || []),
    ...(extraTemplates || []),
  ];

  for (const tpl of allTemplates) {
    if (!tpl || typeof tpl !== 'object') continue;
    extractAssetIdsFromString(tpl.schoolHeader?.logoUrl, ids);
    extractAssetIdsFromString(tpl.page2?.leftSignatureImageUrl, ids);
    extractAssetIdsFromString(tpl.page2?.centerSignatureImageUrl, ids);
    extractAssetIdsFromString(tpl.page2?.rightSignatureImageUrl, ids);
    extractAssetIdsFromString(tpl.pageSetup?.headerRichHtml, ids);
    extractAssetIdsFromString(tpl.pageSetup?.footerRichHtml, ids);

    for (const block of tpl.customBlocks || []) {
      extractAssetIdsFromString(block.imageUrl, ids);
      extractAssetIdsFromString(block.richHtml, ids);
    }

    for (const font of tpl.customFonts || []) {
      extractAssetIdsFromString(font.dataUrl, ids);
    }
  }

  return ids;
}

/**
 * Counts how many legacy inline base64 `data:...;base64,...` strings remain embedded
 * directly inside student profiles or Word report card templates instead of `.data/assets/`.
 */
export function countEmbeddedBase64AssetsInState(
  state: PersistedErpState | null | undefined
): number {
  if (!state) return 0;
  let count = 0;

  for (const stu of state.students || []) {
    if (isEmbeddedBase64DataUrl(stu.photoUrl)) count += 1;
  }

  for (const tpl of state.reportCardTemplates || []) {
    if (isEmbeddedBase64DataUrl(tpl.schoolHeader?.logoUrl)) count += 1;
    if (isEmbeddedBase64DataUrl(tpl.page2?.leftSignatureImageUrl)) count += 1;
    if (isEmbeddedBase64DataUrl(tpl.page2?.centerSignatureImageUrl)) count += 1;
    if (isEmbeddedBase64DataUrl(tpl.page2?.rightSignatureImageUrl)) count += 1;

    for (const block of tpl.customBlocks || []) {
      if (isEmbeddedBase64DataUrl(block.imageUrl)) count += 1;
    }

    for (const font of tpl.customFonts || []) {
      if (font.sourceType === 'upload' && isEmbeddedBase64DataUrl(font.dataUrl)) {
        count += 1;
      }
    }
  }

  return count;
}

/**
 * Converts any legacy inline base64 `data:` strings in students and templates into
 * server-backed `/api/assets/<id>` URLs via the provided `storeBase64` callback.
 */
export async function migrateEmbeddedBase64AssetsInState(params: {
  state: PersistedErpState;
  storeBase64: (info: {
    dataUrl: string;
    category: MediaAssetCategory;
    originalName: string;
  }) => Promise<string | null>;
}): Promise<{
  migratedState: PersistedErpState;
  migratedCount: number;
}> {
  const { state, storeBase64 } = params;
  const cloned: PersistedErpState = JSON.parse(JSON.stringify(state));
  let migratedCount = 0;

  for (const stu of cloned.students || []) {
    if (isEmbeddedBase64DataUrl(stu.photoUrl)) {
      const url = await storeBase64({
        dataUrl: stu.photoUrl,
        category: 'student-photo',
        originalName: `student-${stu.rollNo || stu.id}.jpg`,
      });
      if (url) {
        stu.photoUrl = url;
        migratedCount += 1;
      }
    }
  }

  for (const tpl of cloned.reportCardTemplates || []) {
    if (tpl.schoolHeader && isEmbeddedBase64DataUrl(tpl.schoolHeader.logoUrl)) {
      const url = await storeBase64({
        dataUrl: tpl.schoolHeader.logoUrl,
        category: 'school-logo',
        originalName: `${tpl.id}-logo.png`,
      });
      if (url) {
        tpl.schoolHeader.logoUrl = url;
        migratedCount += 1;
      }
    }

    if (tpl.page2) {
      if (isEmbeddedBase64DataUrl(tpl.page2.leftSignatureImageUrl)) {
        const url = await storeBase64({
          dataUrl: tpl.page2.leftSignatureImageUrl,
          category: 'signature',
          originalName: `${tpl.id}-left-signature.png`,
        });
        if (url) {
          tpl.page2.leftSignatureImageUrl = url;
          migratedCount += 1;
        }
      }
      if (isEmbeddedBase64DataUrl(tpl.page2.centerSignatureImageUrl)) {
        const url = await storeBase64({
          dataUrl: tpl.page2.centerSignatureImageUrl,
          category: 'signature',
          originalName: `${tpl.id}-center-signature.png`,
        });
        if (url) {
          tpl.page2.centerSignatureImageUrl = url;
          migratedCount += 1;
        }
      }
      if (isEmbeddedBase64DataUrl(tpl.page2.rightSignatureImageUrl)) {
        const url = await storeBase64({
          dataUrl: tpl.page2.rightSignatureImageUrl,
          category: 'signature',
          originalName: `${tpl.id}-right-signature.png`,
        });
        if (url) {
          tpl.page2.rightSignatureImageUrl = url;
          migratedCount += 1;
        }
      }
    }

    for (const block of tpl.customBlocks || []) {
      if (isEmbeddedBase64DataUrl(block.imageUrl)) {
        const url = await storeBase64({
          dataUrl: block.imageUrl,
          category: 'document-image',
          originalName: `${block.id || 'block'}.png`,
        });
        if (url) {
          block.imageUrl = url;
          migratedCount += 1;
        }
      }
    }

    for (const font of tpl.customFonts || []) {
      if (font.sourceType === 'upload' && isEmbeddedBase64DataUrl(font.dataUrl)) {
        const ext = font.format === 'woff2' ? 'woff2' : font.format === 'opentype' ? 'otf' : 'ttf';
        const url = await storeBase64({
          dataUrl: font.dataUrl,
          category: 'custom-font',
          originalName: `${font.familyName || 'font'}.${ext}`,
        });
        if (url) {
          font.dataUrl = url;
          migratedCount += 1;
        }
      }
    }
  }

  return {
    migratedState: cloned,
    migratedCount,
  };
}

export interface MediaCleanupReport {
  totalAssets: number;
  referencedCount: number;
  orphanedCount: number;
  totalBytes: number;
  reclaimableBytes: number;
  orphanedAssets: MediaAssetRecord[];
}

/**
 * Computes which media files stored on the school server are unreferenced by any
 * student profile or report card template.
 */
export function buildMediaCleanupReport(
  allAssets: MediaAssetRecord[],
  referencedIds: Set<string>,
  options?: { minAgeMs?: number; nowMs?: number }
): MediaCleanupReport {
  const minAgeMs = options?.minAgeMs ?? 0;
  const nowMs = options?.nowMs ?? Date.now();

  let totalBytes = 0;
  let reclaimableBytes = 0;
  let referencedCount = 0;
  const orphanedAssets: MediaAssetRecord[] = [];

  for (const asset of allAssets) {
    const size = Number.isFinite(asset.byteSize) ? asset.byteSize : 0;
    totalBytes += size;
    if (referencedIds.has(asset.id)) {
      referencedCount += 1;
      continue;
    }
    const ageMs = nowMs - (asset.createdAt || 0);
    if (minAgeMs > 0 && ageMs < minAgeMs) {
      referencedCount += 1;
      continue;
    }
    orphanedAssets.push(asset);
    reclaimableBytes += size;
  }

  return {
    totalAssets: allAssets.length,
    referencedCount,
    orphanedCount: orphanedAssets.length,
    totalBytes,
    reclaimableBytes,
    orphanedAssets,
  };
}
