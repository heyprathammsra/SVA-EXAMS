import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dataUrlToBlob,
  extractUploadedAssetUrl,
  isSafeDisplayImageUrl,
  isServerAssetUrl,
  primeAssetDataUrlCache,
  resolvePdfImageDataUrl,
  resolveServerAssetDataUrl,
} from './asset-client';

test('extractUploadedAssetUrl parses both top-level /api/assets response and nested asset object safely', () => {
  assert.equal(
    extractUploadedAssetUrl({
      success: true,
      id: 'ast_abc123456789',
      url: '/api/assets/ast_abc123456789',
    }),
    '/api/assets/ast_abc123456789'
  );
  assert.equal(
    extractUploadedAssetUrl({
      asset: { url: '/api/assets/ast_nested987654' },
    }),
    '/api/assets/ast_nested987654'
  );
  assert.equal(extractUploadedAssetUrl({ url: 'javascript:alert(1)' }), '');
  assert.equal(extractUploadedAssetUrl(null), '');
});

test('isSafeDisplayImageUrl and PDF cache resolution support server asset URLs for images and fonts', () => {
  const assetUrl = '/api/assets/ast_photo_99887766';
  assert.equal(isServerAssetUrl(assetUrl), true);
  assert.equal(isSafeDisplayImageUrl(assetUrl), true);
  assert.equal(isSafeDisplayImageUrl('https://evil.example/x.png'), false);

  const sampleData = 'data:image/png;base64,iVBORw0KGgo=';
  primeAssetDataUrlCache(assetUrl, sampleData);
  assert.equal(resolvePdfImageDataUrl(assetUrl), sampleData);
  assert.equal(resolveServerAssetDataUrl(assetUrl), sampleData);

  const fontAssetUrl = '/api/assets/ast_font_1122334455';
  const fontData = 'data:font/woff2;base64,d09GMgABAAAAAA==';
  primeAssetDataUrlCache(fontAssetUrl, fontData);
  assert.equal(resolveServerAssetDataUrl(fontAssetUrl), fontData);
  assert.equal(resolvePdfImageDataUrl(fontAssetUrl), null);

  const blob = dataUrlToBlob(sampleData);
  assert.ok(blob);
  assert.equal(blob.type, 'image/png');
});
