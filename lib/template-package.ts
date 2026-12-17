import JSZip from 'jszip';
import type { MediaAssetCategory } from './db/adapter';
import {
  type ReportCardTemplateConfig,
  sanitizeReportCardTemplate,
} from './report-card-template';

export const TEMPLATE_PACKAGE_VERSION = 1;
export const TEMPLATE_JSON_FILENAME = 'template.json';
export const TEMPLATE_MANIFEST_FILENAME = 'package-manifest.json';

const SERVER_ASSET_URL_REGEX = /\/api\/assets\/(ast_[a-zA-Z0-9_-]{8,64})/g;
const SAFE_PACKAGE_ASSET_FILENAME_REGEX = /^[a-zA-Z0-9._-]{4,128}$/;

export interface TemplateAssetReference {
  assetId: string;
  assetUrl: string;
  category: MediaAssetCategory;
}

export interface TemplatePackageManifestAsset {
  assetId: string;
  assetUrl: string;
  fileName: string;
  category: MediaAssetCategory;
  mimeType: string;
}

export interface TemplatePackageManifest {
  packageVersion: number;
  exportedAt: string;
  templateId: string;
  templateName: string;
  assets: TemplatePackageManifestAsset[];
}

function inferExtensionFromMimeType(mimeType: string): string {
  const clean = (mimeType || '').toLowerCase();
  if (clean.includes('png')) return 'png';
  if (clean.includes('jpeg') || clean.includes('jpg')) return 'jpg';
  if (clean.includes('webp')) return 'webp';
  if (clean.includes('gif')) return 'gif';
  if (clean.includes('woff2')) return 'woff2';
  if (clean.includes('otf') || clean.includes('opentype')) return 'otf';
  if (clean.includes('ttf') || clean.includes('truetype')) return 'ttf';
  return 'bin';
}

/**
 * Collects every `/api/assets/<id>` reference used inside a single Report Card Template
 * along with its semantic MediaAssetCategory so portable template packages preserve
 * logos, signatures, custom block images, and uploaded fonts across computers.
 */
export function collectTemplateAssetReferences(
  template: ReportCardTemplateConfig | null | undefined
): TemplateAssetReference[] {
  if (!template) return [];
  const byId = new Map<string, TemplateAssetReference>();

  const recordStringUrls = (raw: string | undefined, category: MediaAssetCategory) => {
    if (typeof raw !== 'string' || !raw.includes('/api/assets/')) return;
    SERVER_ASSET_URL_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SERVER_ASSET_URL_REGEX.exec(raw)) !== null) {
      const assetId = match[1];
      if (!byId.has(assetId)) {
        byId.set(assetId, {
          assetId,
          assetUrl: `/api/assets/${assetId}`,
          category,
        });
      }
    }
  };

  recordStringUrls(template.schoolHeader?.logoUrl, 'school-logo');
  recordStringUrls(template.page2?.leftSignatureImageUrl, 'signature');
  recordStringUrls(template.page2?.centerSignatureImageUrl, 'signature');
  recordStringUrls(template.page2?.rightSignatureImageUrl, 'signature');
  recordStringUrls(template.pageSetup?.headerRichHtml, 'document-image');
  recordStringUrls(template.pageSetup?.footerRichHtml, 'document-image');

  for (const block of template.customBlocks || []) {
    recordStringUrls(block.imageUrl, 'document-image');
    recordStringUrls(block.richHtml, 'document-image');
  }

  for (const font of template.customFonts || []) {
    if (font.sourceType === 'upload') {
      recordStringUrls(font.dataUrl, 'custom-font');
    }
  }

  return Array.from(byId.values());
}

/**
 * Replaces `/api/assets/<oldId>` references throughout a Report Card Template
 * according to `urlMap` (used when importing a portable template package onto a server).
 */
export function remapTemplateAssetUrls(
  template: ReportCardTemplateConfig,
  urlMap: Map<string, string>
): ReportCardTemplateConfig {
  if (urlMap.size === 0) return template;

  const replaceInString = (val: string): string => {
    if (typeof val !== 'string' || !val.includes('/api/assets/')) return val;
    let next = val;
    for (const [oldUrl, newUrl] of urlMap.entries()) {
      if (next.includes(oldUrl)) {
        next = next.split(oldUrl).join(newUrl);
      }
    }
    return next;
  };

  const replaceInOptionalString = (val: string | undefined): string | undefined => {
    if (typeof val !== 'string') return val;
    return replaceInString(val);
  };

  const cloned: ReportCardTemplateConfig = JSON.parse(JSON.stringify(template));
  if (cloned.schoolHeader?.logoUrl) {
    cloned.schoolHeader.logoUrl = replaceInString(cloned.schoolHeader.logoUrl);
  }
  if (cloned.page2) {
    cloned.page2.leftSignatureImageUrl = replaceInOptionalString(cloned.page2.leftSignatureImageUrl);
    cloned.page2.centerSignatureImageUrl = replaceInOptionalString(cloned.page2.centerSignatureImageUrl);
    cloned.page2.rightSignatureImageUrl = replaceInOptionalString(cloned.page2.rightSignatureImageUrl);
  }
  if (cloned.pageSetup) {
    cloned.pageSetup.headerRichHtml = replaceInOptionalString(cloned.pageSetup.headerRichHtml);
    cloned.pageSetup.footerRichHtml = replaceInOptionalString(cloned.pageSetup.footerRichHtml);
  }
  for (const block of cloned.customBlocks || []) {
    block.imageUrl = replaceInOptionalString(block.imageUrl);
    block.richHtml = replaceInOptionalString(block.richHtml);
  }
  for (const font of cloned.customFonts || []) {
    if (font.sourceType === 'upload') {
      font.dataUrl = replaceInOptionalString(font.dataUrl);
    }
  }
  return cloned;
}

export async function buildPortableTemplatePackageZip(params: {
  template: ReportCardTemplateConfig;
  fetchAssetBinary: (
    assetUrl: string
  ) => Promise<{ bytes: Uint8Array; mimeType: string } | null>;
  now?: Date;
}): Promise<{
  zipBytes: Uint8Array;
  bundledAssetCount: number;
  manifest: TemplatePackageManifest;
}> {
  const { template, fetchAssetBinary, now = new Date() } = params;
  const refs = collectTemplateAssetReferences(template);
  const zip = new JSZip();
  const assetsFolder = zip.folder('assets');
  const manifestAssets: TemplatePackageManifestAsset[] = [];

  for (const ref of refs) {
    try {
      const loaded = await fetchAssetBinary(ref.assetUrl);
      if (!loaded || !loaded.bytes || loaded.bytes.byteLength === 0 || !assetsFolder) {
        continue;
      }
      const ext = inferExtensionFromMimeType(loaded.mimeType);
      const fileName = `${ref.assetId}.${ext}`;
      assetsFolder.file(fileName, loaded.bytes, { binary: true });
      manifestAssets.push({
        assetId: ref.assetId,
        assetUrl: ref.assetUrl,
        fileName,
        category: ref.category,
        mimeType: loaded.mimeType || 'application/octet-stream',
      });
    } catch {
      // Skip missing asset gracefully so template layout still exports
    }
  }

  const manifest: TemplatePackageManifest = {
    packageVersion: TEMPLATE_PACKAGE_VERSION,
    exportedAt: now.toISOString(),
    templateId: template.id,
    templateName: template.name,
    assets: manifestAssets,
  };

  zip.file(TEMPLATE_JSON_FILENAME, JSON.stringify(template, null, 2));
  zip.file(TEMPLATE_MANIFEST_FILENAME, JSON.stringify(manifest, null, 2));

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    zipBytes,
    bundledAssetCount: manifestAssets.length,
    manifest,
  };
}

function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

export async function parseAndRestoreTemplatePackage(params: {
  bytes: Uint8Array;
  uploadAssetBinary: (info: {
    bytes: Uint8Array;
    fileName: string;
    category: MediaAssetCategory;
    mimeType: string;
  }) => Promise<string | null>;
  newIdPrefix?: string;
}): Promise<{
  template: ReportCardTemplateConfig;
  restoredAssetCount: number;
  sourceFormat: 'zip' | 'json';
}> {
  const { bytes, uploadAssetBinary, newIdPrefix = 'imported' } = params;
  if (!bytes || bytes.byteLength < 2) {
    throw new Error('Template file is empty.');
  }

  if (isZipMagicBytes(bytes)) {
    const zip = await JSZip.loadAsync(bytes);
    const tplEntry =
      zip.file(TEMPLATE_JSON_FILENAME) ||
      zip.file(/(^|\/)template\.json$/i)[0] ||
      zip
        .file(/\.json$/i)
        .find((f) => !f.dir && !f.name.endsWith(TEMPLATE_MANIFEST_FILENAME));

    if (!tplEntry) {
      throw new Error('Template package (.zip) does not contain template.json.');
    }

    const rawTemplateText = await tplEntry.async('string');
    const parsedJson = JSON.parse(rawTemplateText);

    const manifestEntry = zip.file(TEMPLATE_MANIFEST_FILENAME);
    let manifest: TemplatePackageManifest | null = null;
    if (manifestEntry) {
      try {
        manifest = JSON.parse(await manifestEntry.async('string')) as TemplatePackageManifest;
      } catch {
        manifest = null;
      }
    }

    const urlMap = new Map<string, string>();
    let restoredAssetCount = 0;

    if (manifest && Array.isArray(manifest.assets)) {
      for (const item of manifest.assets) {
        if (
          !item ||
          typeof item.fileName !== 'string' ||
          item.fileName.includes('..') ||
          item.fileName.includes('/') ||
          item.fileName.includes('\\') ||
          !SAFE_PACKAGE_ASSET_FILENAME_REGEX.test(item.fileName)
        ) {
          continue;
        }
        const entry = zip.file(`assets/${item.fileName}`);
        if (!entry) continue;
        const assetBytes = await entry.async('uint8array');
        if (!assetBytes || assetBytes.byteLength === 0) continue;

        const uploadedUrl = await uploadAssetBinary({
          bytes: assetBytes,
          fileName: item.fileName,
          category: item.category || 'other',
          mimeType: item.mimeType || 'image/png',
        });
        if (uploadedUrl && item.assetUrl) {
          urlMap.set(item.assetUrl, uploadedUrl);
          restoredAssetCount += 1;
        }
      }
    }

    const sanitized = sanitizeReportCardTemplate({
      ...parsedJson,
      id: `${newIdPrefix}-${Date.now().toString(36)}`,
      name: parsedJson?.name ? `${parsedJson.name} (Imported)` : 'Imported Report Card Template',
    });
    if (!sanitized) {
      throw new Error('Template JSON inside package is invalid.');
    }

    return {
      template: remapTemplateAssetUrls(sanitized, urlMap),
      restoredAssetCount,
      sourceFormat: 'zip',
    };
  }

  // Fallback: plain JSON template file
  const rawText = new TextDecoder('utf-8').decode(bytes);
  const parsedJson = JSON.parse(rawText);
  const sanitized = sanitizeReportCardTemplate({
    ...parsedJson,
    id: `${newIdPrefix}-${Date.now().toString(36)}`,
    name: parsedJson?.name ? `${parsedJson.name} (Imported)` : 'Imported Report Card Template',
  });
  if (!sanitized) {
    throw new Error('Selected JSON file is not a valid Report Card Template.');
  }

  return {
    template: sanitized,
    restoredAssetCount: 0,
    sourceFormat: 'json',
  };
}
