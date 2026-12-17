import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfficialSvaReportCardTemplate } from './report-card-template';
import {
  buildPortableTemplatePackageZip,
  collectTemplateAssetReferences,
  parseAndRestoreTemplatePackage,
  remapTemplateAssetUrls,
} from './template-package';

const TINY_PNG_BYTES = new Uint8Array(
  Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  )
);

test('collectTemplateAssetReferences & remapTemplateAssetUrls handle logos, signatures, blocks, and custom fonts', () => {
  const tpl = createOfficialSvaReportCardTemplate('tpl-100', 'Royal Academy');
  tpl.schoolHeader.logoUrl = '/api/assets/ast_logo1111111111';
  tpl.page2.rightSignatureImageUrl = '/api/assets/ast_sign2222222222';
  tpl.customBlocks = [
    {
      id: 'b1',
      kind: 'image',
      title: 'Badge',
      page: 1,
      imageUrl: '/api/assets/ast_block333333333',
      alignment: 'center',
      contentTemplate: '',
    },
  ];
  tpl.customFonts = [
    {
      id: 'f1',
      familyName: 'SchoolDisplay',
      sourceType: 'upload',
      format: 'woff2',
      dataUrl: '/api/assets/ast_font4444444444',
    },
  ];

  const refs = collectTemplateAssetReferences(tpl);
  assert.equal(refs.length, 4);
  assert.deepEqual(
    refs.map((r) => r.category),
    ['school-logo', 'signature', 'document-image', 'custom-font']
  );

  const remapped = remapTemplateAssetUrls(
    tpl,
    new Map([
      ['/api/assets/ast_logo1111111111', '/api/assets/ast_newlogo9999999'],
      ['/api/assets/ast_font4444444444', '/api/assets/ast_newfont8888888'],
    ])
  );
  assert.equal(remapped.schoolHeader.logoUrl, '/api/assets/ast_newlogo9999999');
  assert.equal(remapped.customFonts?.[0].dataUrl, '/api/assets/ast_newfont8888888');
});

test('buildPortableTemplatePackageZip and parseAndRestoreTemplatePackage round-trip template + media assets', async () => {
  const tpl = createOfficialSvaReportCardTemplate('tpl-export', 'Portable SVA Design');
  tpl.schoolHeader.logoUrl = '/api/assets/ast_origlogo123456';
  tpl.page2.leftSignatureImageUrl = '/api/assets/ast_origsign654321';

  const exported = await buildPortableTemplatePackageZip({
    template: tpl,
    fetchAssetBinary: async () => ({
      bytes: TINY_PNG_BYTES,
      mimeType: 'image/png',
    }),
  });

  assert.equal(exported.bundledAssetCount, 2);
  assert.ok(exported.zipBytes.byteLength > 100);

  let uploadCounter = 0;
  const restored = await parseAndRestoreTemplatePackage({
    bytes: exported.zipBytes,
    uploadAssetBinary: async ({ category }) => {
      uploadCounter += 1;
      return `/api/assets/ast_restored_${category.replace(/-/g, '_')}_${uploadCounter}`;
    },
  });

  assert.equal(restored.sourceFormat, 'zip');
  assert.equal(restored.restoredAssetCount, 2);
  assert.equal(
    restored.template.schoolHeader.logoUrl,
    '/api/assets/ast_restored_school_logo_1'
  );
  assert.equal(
    restored.template.page2.leftSignatureImageUrl,
    '/api/assets/ast_restored_signature_2'
  );
});
