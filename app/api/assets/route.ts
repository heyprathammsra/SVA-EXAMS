import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  decodeBase64DataUrl,
  sanitizeAssetCategory,
  storeMediaAsset,
} from '@/lib/db/asset-store';
import { collectReferencedServerAssetIds } from '@/lib/db/media-cleanup';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const categoryParam = req.nextUrl.searchParams.get('category');
  const category = categoryParam ? sanitizeAssetCategory(categoryParam) : undefined;
  const db = getSchoolDb();
  const records = db.listMediaAssets(category);
  const referencedIds = collectReferencedServerAssetIds(db.readFullState(), db.listTemplates());

  return NextResponse.json({
    assets: records.map((r) => ({
      id: r.id,
      url: `/api/assets/${r.id}`,
      originalName: r.originalName,
      mimeType: r.mimeType,
      byteSize: r.byteSize,
      category: r.category,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      inUse: referencedIds.has(r.id),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }

  try {
    const contentType = req.headers.get('content-type') || '';
    let buffer: Buffer | null = null;
    let originalName = 'upload';
    let categoryRaw: unknown = 'other';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const fileEntry = formData.get('file');
      categoryRaw = formData.get('category') || 'other';
      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { success: false, error: 'Missing file field in multipart upload' },
          { status: 400 }
        );
      }
      originalName = fileEntry.name || 'upload';
      const arrBuf = await fileEntry.arrayBuffer();
      buffer = Buffer.from(arrBuf);
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || typeof body.dataUrl !== 'string') {
        return NextResponse.json(
          { success: false, error: 'Provide either multipart file or JSON dataUrl' },
          { status: 400 }
        );
      }
      buffer = decodeBase64DataUrl(body.dataUrl);
      if (!buffer) {
        return NextResponse.json(
          { success: false, error: 'Invalid base64 dataUrl payload' },
          { status: 400 }
        );
      }
      originalName = typeof body.fileName === 'string' ? body.fileName : 'upload';
      categoryRaw = body.category || 'other';
    }

    const db = getSchoolDb();
    const stored = await storeMediaAsset({
      db,
      buffer,
      originalName,
      category: categoryRaw,
      createdBy: session.sub,
    });

    return NextResponse.json({
      success: true,
      id: stored.record.id,
      url: stored.url,
      mimeType: stored.record.mimeType,
      byteSize: stored.record.byteSize,
      category: stored.record.category,
      deduplicated: stored.deduplicated,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to store asset';
    const isValidationErr =
      message.includes('Unsupported') ||
      message.includes('exceeds') ||
      message.includes('empty');
    return NextResponse.json(
      { success: false, error: message },
      { status: isValidationErr ? 400 : 500 }
    );
  }
}
