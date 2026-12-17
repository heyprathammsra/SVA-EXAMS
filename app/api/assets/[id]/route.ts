import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  isValidAssetId,
  readMediaAssetBinary,
  removeMediaAsset,
} from '@/lib/db/asset-store';
import { collectReferencedServerAssetIds } from '@/lib/db/media-cleanup';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isValidAssetId(id)) {
    return NextResponse.json({ error: 'Invalid asset ID' }, { status: 400 });
  }

  const db = getSchoolDb();
  const asset = await readMediaAssetBinary({ db, id });
  if (!asset) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(asset.buffer), {
    status: 200,
    headers: {
      'Content-Type': asset.record.mimeType,
      'Content-Length': String(asset.buffer.length),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Administrator privileges required to delete assets' },
      { status: 403 }
    );
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!isValidAssetId(id)) {
    return NextResponse.json({ success: false, error: 'Invalid asset ID' }, { status: 400 });
  }

  const db = getSchoolDb();
  const force = req.nextUrl.searchParams.get('force') === '1';
  if (!force) {
    const referencedIds = collectReferencedServerAssetIds(db.readFullState(), db.listTemplates());
    if (referencedIds.has(id)) {
      return NextResponse.json(
        {
          success: false,
          inUse: true,
          error: 'This file is currently used by a student profile or report card template.',
        },
        { status: 409 }
      );
    }
  }

  const deleted = await removeMediaAsset({ db, id, actor: session.sub });
  if (!deleted) {
    return NextResponse.json({ success: false, error: 'Asset not found' }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
