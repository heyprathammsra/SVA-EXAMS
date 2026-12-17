import { getAdminAuthHeaders } from './auth-client';
import type { MediaAssetCategory } from './db/adapter';
import type {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
} from './report-card-template';
import type { ComputedStudentResult } from './report-card-types';

const assetDataUrlCache = new Map<string, string>();
const inFlightFetches = new Map<string, Promise<string | null>>();

export function isServerAssetUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && /^\/api\/assets\/[a-zA-Z0-9_-]{8,64}$/.test(url.trim());
}

export function isSafeDisplayImageUrl(url: string | null | undefined): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed === '/school_logo.png' ||
    trimmed.startsWith('/assets/') ||
    isServerAssetUrl(trimmed)
  );
}

/**
 * Synchronously resolves a server asset URL or data URL into a `data:...` string
 * (works for both images and custom font binaries).
 */
export function resolveServerAssetDataUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (isServerAssetUrl(trimmed)) {
    return assetDataUrlCache.get(trimmed) ?? null;
  }
  return null;
}

/**
 * Synchronously resolves an image URL into a `data:image/...` string for jsPDF.
 * Returns immediately for data URLs or server assets already primed in cache.
 */
export function resolvePdfImageDataUrl(url: string | null | undefined): string | null {
  const resolved = resolveServerAssetDataUrl(url);
  if (resolved && resolved.startsWith('data:image/')) {
    return resolved;
  }
  return null;
}

export function primeAssetDataUrlCache(assetUrl: string, dataUrl: string): void {
  if (isServerAssetUrl(assetUrl) && dataUrl.startsWith('data:')) {
    assetDataUrlCache.set(assetUrl.trim(), dataUrl);
  }
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as data URL'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  try {
    const mime = match[1];
    const binary = atob(match[2]);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export interface ServerMediaAssetSummary {
  id: string;
  url: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  category: MediaAssetCategory;
  createdBy: string;
  createdAt: number;
  inUse?: boolean;
}

export function extractUploadedAssetUrl(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const rec = json as Record<string, unknown>;
  if (typeof rec.url === 'string' && isServerAssetUrl(rec.url)) {
    return rec.url.trim();
  }
  const nested = rec.asset as Record<string, unknown> | undefined;
  if (nested && typeof nested.url === 'string' && isServerAssetUrl(nested.url)) {
    return nested.url.trim();
  }
  return '';
}

export async function listServerMediaAssets(
  category?: MediaAssetCategory
): Promise<ServerMediaAssetSummary[]> {
  try {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    const res = await fetch(`/api/assets${query}`, {
      cache: 'no-store',
      headers: {
        ...getAdminAuthHeaders(),
      },
    });
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    if (!json || !Array.isArray(json.assets)) return [];
    return json.assets as ServerMediaAssetSummary[];
  } catch {
    return [];
  }
}

export interface DeleteServerMediaAssetResult {
  ok: boolean;
  inUse?: boolean;
  error?: string;
}

export async function deleteServerMediaAssetWithResult(
  assetId: string
): Promise<DeleteServerMediaAssetResult> {
  if (!assetId || typeof assetId !== 'string') {
    return { ok: false, error: 'Invalid media file identifier.' };
  }
  try {
    const res = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
      headers: {
        ...getAdminAuthHeaders(),
      },
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success !== false) {
      assetDataUrlCache.delete(`/api/assets/${assetId}`);
      return { ok: true };
    }
    return {
      ok: false,
      inUse: Boolean(data?.inUse || res.status === 409),
      error:
        typeof data?.error === 'string' && data.error.trim()
          ? data.error
          : res.status === 403
            ? 'Administrator privileges required to delete school media files.'
            : 'Could not delete media file from the server.',
    };
  } catch {
    return { ok: false, error: 'Network error while deleting media file.' };
  }
}

export async function deleteServerMediaAsset(assetId: string): Promise<boolean> {
  const result = await deleteServerMediaAssetWithResult(assetId);
  return result.ok;
}

/**
 * Uploads an image/font binary directly to the school server asset store (`/api/assets`).
 * Returns `/api/assets/<id>` on success and primes the local PDF cache so instant PDF export works.
 * Falls back cleanly to a local Data URL if the server upload cannot be completed.
 */
export async function uploadMediaFileToServer(
  file: File | Blob,
  category: MediaAssetCategory,
  fallbackFileName: string = 'upload.png'
): Promise<string> {
  const dataUrlPromise = readFileAsDataUrl(file).catch(() => '');

  try {
    const formData = new FormData();
    const name = file instanceof File && file.name ? file.name : fallbackFileName;
    formData.append('file', file, name);
    formData.append('category', category);

    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: {
        ...getAdminAuthHeaders(),
      },
      body: formData,
    });

    if (res.ok) {
      const json = await res.json().catch(() => null);
      const assetUrl = extractUploadedAssetUrl(json);
      if (isServerAssetUrl(assetUrl)) {
        const dataUrl = await dataUrlPromise;
        if (dataUrl.startsWith('data:')) {
          assetDataUrlCache.set(assetUrl, dataUrl);
        }
        return assetUrl;
      }
    }
  } catch {
    // Fall back cleanly to data URL if network/upload fails
  }

  return dataUrlPromise;
}

export async function uploadDataUrlImageToServer(
  dataUrl: string,
  category: MediaAssetCategory,
  fileName: string = 'image.jpg'
): Promise<string> {
  if (!dataUrl.startsWith('data:')) {
    return dataUrl;
  }
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return dataUrl;

  try {
    const formData = new FormData();
    formData.append('file', blob, fileName);
    formData.append('category', category);

    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: {
        ...getAdminAuthHeaders(),
      },
      body: formData,
    });

    if (res.ok) {
      const json = await res.json().catch(() => null);
      const assetUrl = extractUploadedAssetUrl(json);
      if (isServerAssetUrl(assetUrl)) {
        assetDataUrlCache.set(assetUrl, dataUrl);
        return assetUrl;
      }
    }
  } catch {
    // Fallback to original dataUrl
  }

  return dataUrl;
}

export async function fetchAndCacheServerAsset(assetUrl: string): Promise<string | null> {
  if (!isServerAssetUrl(assetUrl)) {
    return assetUrl.startsWith('data:') ? assetUrl : null;
  }
  const cleanUrl = assetUrl.trim();
  const cached = assetDataUrlCache.get(cleanUrl);
  if (cached) return cached;

  const existing = inFlightFetches.get(cleanUrl);
  if (existing) return existing;

  const promise = (async () => {
    try {
      if (typeof fetch !== 'function' || typeof FileReader === 'undefined') {
        return null;
      }
      const res = await fetch(cleanUrl, {
        headers: {
          ...getAdminAuthHeaders(),
        },
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const dataUrl = await readFileAsDataUrl(blob);
      if (dataUrl.startsWith('data:')) {
        assetDataUrlCache.set(cleanUrl, dataUrl);
        return dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightFetches.delete(cleanUrl);
    }
  })();

  inFlightFetches.set(cleanUrl, promise);
  return promise;
}

export async function preloadPdfAssetsForTemplateAndResults(
  template?: ReportCardTemplateConfig | null,
  results?: ComputedStudentResult[]
): Promise<void> {
  const urls = new Set<string>();

  if (template) {
    if (template.schoolHeader?.logoUrl && isServerAssetUrl(template.schoolHeader.logoUrl)) {
      urls.add(template.schoolHeader.logoUrl);
    }
    if (
      template.page2?.leftSignatureImageUrl &&
      isServerAssetUrl(template.page2.leftSignatureImageUrl)
    ) {
      urls.add(template.page2.leftSignatureImageUrl);
    }
    if (
      template.page2?.centerSignatureImageUrl &&
      isServerAssetUrl(template.page2.centerSignatureImageUrl)
    ) {
      urls.add(template.page2.centerSignatureImageUrl);
    }
    if (
      template.page2?.rightSignatureImageUrl &&
      isServerAssetUrl(template.page2.rightSignatureImageUrl)
    ) {
      urls.add(template.page2.rightSignatureImageUrl);
    }
    for (const block of template.customBlocks || []) {
      if (block.imageUrl && isServerAssetUrl(block.imageUrl)) {
        urls.add(block.imageUrl);
      }
    }
    for (const font of template.customFonts || []) {
      if (font.sourceType === 'upload' && font.dataUrl && isServerAssetUrl(font.dataUrl)) {
        urls.add(font.dataUrl);
      }
    }
  }

  if (Array.isArray(results)) {
    for (const r of results) {
      if (r.student?.photoUrl && isServerAssetUrl(r.student.photoUrl)) {
        urls.add(r.student.photoUrl);
      }
    }
  }

  const uncached = Array.from(urls).filter((u) => !assetDataUrlCache.has(u));
  if (uncached.length === 0) return;

  await Promise.all(uncached.map((u) => fetchAndCacheServerAsset(u)));
}

/**
 * Directly persists Word Report Card Templates and Exam Template Assignments
 * to the School Server SQLite `word_templates` & `exam_template_assignments` tables
 * via `/api/templates` in <3ms without rewriting the entire student marks database.
 */
export async function persistTemplatesAndAssignmentsToServer(params: {
  templates: ReportCardTemplateConfig[];
  examTemplateAssignments: ExamTemplateAssignmentMap;
  previousTemplates?: ReportCardTemplateConfig[];
}): Promise<{ ok: boolean; updatedAt?: number }> {
  const { templates, examTemplateAssignments, previousTemplates } = params;
  try {
    if (Array.isArray(previousTemplates)) {
      const nextIds = new Set(templates.map((t) => t.id));
      const removedIds = previousTemplates
        .map((t) => t.id)
        .filter((id) => id && !nextIds.has(id));
      for (const id of removedIds) {
        await fetch(`/api/templates/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { ...getAdminAuthHeaders() },
        }).catch(() => null);
      }
    }

    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        templates,
        examTemplateAssignments,
      }),
    });
    if (!res.ok) return { ok: false };
    const data = await res.json().catch(() => null);
    return {
      ok: Boolean(data?.success),
      updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
    };
  } catch {
    return { ok: false };
  }
}
