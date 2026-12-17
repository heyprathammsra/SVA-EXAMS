import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  detectValidatedAssetFormat,
  isValidAssetId,
  readMediaAssetBinary,
  removeMediaAsset,
  resolveConfinedAssetPath,
  storeMediaAsset,
} from './asset-store';
import { SqliteSchoolDatabaseAdapter } from './sqlite-adapter';

// Minimal valid 1x1 PNG binary
const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

test('detectValidatedAssetFormat accepts valid PNG and rejects spoofed HTML/SVG scripts', () => {
  const pngInfo = detectValidatedAssetFormat(TINY_PNG_BUFFER);
  assert.deepEqual(pngInfo, { mimeType: 'image/png', extension: 'png', isImage: true });

  const spoofedScript = Buffer.from('<svg onload=alert(1)><script>alert(1)</script></svg>', 'utf8');
  assert.equal(detectValidatedAssetFormat(spoofedScript), null);
});

test('resolveConfinedAssetPath blocks path traversal attempts', () => {
  const base = '/tmp/school-assets';
  assert.throws(() => resolveConfinedAssetPath(base, '../etc/passwd'));
  assert.throws(() => resolveConfinedAssetPath(base, '../../secret.json'));
  assert.equal(isValidAssetId('../etc/passwd'), false);
  assert.equal(isValidAssetId('ast_1234567890abcdef'), true);
});

test('storeMediaAsset deduplicates identical uploads and supports binary read and deletion', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-assets-test-'));
  const assetsDir = path.join(dir, 'assets');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));
  try {
    const first = await storeMediaAsset({
      db,
      buffer: TINY_PNG_BUFFER,
      originalName: 'school-crest.png',
      category: 'school-logo',
      createdBy: 'admin',
      assetsDir,
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.record.mimeType, 'image/png');
    assert.equal(first.url, `/api/assets/${first.record.id}`);

    // Uploading identical bytes again must deduplicate cleanly
    const second = await storeMediaAsset({
      db,
      buffer: TINY_PNG_BUFFER,
      originalName: 'school-crest-copy.png',
      category: 'school-logo',
      createdBy: 'admin',
      assetsDir,
    });
    assert.equal(second.deduplicated, true);
    assert.equal(second.record.id, first.record.id);

    const loaded = await readMediaAssetBinary({ db, id: first.record.id, assetsDir });
    assert.ok(loaded);
    assert.equal(loaded.buffer.equals(TINY_PNG_BUFFER), true);

    const deleted = await removeMediaAsset({
      db,
      id: first.record.id,
      actor: 'admin',
      assetsDir,
    });
    assert.equal(deleted, true);
    assert.equal(await readMediaAssetBinary({ db, id: first.record.id, assetsDir }), null);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
