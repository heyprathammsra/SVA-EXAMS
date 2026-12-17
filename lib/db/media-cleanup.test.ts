import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMediaCleanupReport,
  collectReferencedServerAssetIds,
  countEmbeddedBase64AssetsInState,
  migrateEmbeddedBase64AssetsInState,
} from './media-cleanup';
import type { MediaAssetRecord } from './adapter';
import type { PersistedErpState } from '../erp-persistence';
import { createOfficialSvaReportCardTemplate } from '../report-card-template';

test('collectReferencedServerAssetIds finds student photos, logos, signatures, blocks, and fonts', () => {
  const tpl = createOfficialSvaReportCardTemplate('tpl-1', 'Official');
  tpl.schoolHeader.logoUrl = '/api/assets/ast_logo1111111111';
  tpl.page2.rightSignatureImageUrl = '/api/assets/ast_sign2222222222';
  tpl.customBlocks = [
    {
      id: 'blk-1',
      kind: 'image',
      title: 'Seal',
      page: 1,
      imageUrl: '/api/assets/ast_seal3333333333',
      alignment: 'center',
      contentTemplate: '',
    },
  ];
  tpl.customFonts = [
    {
      id: 'f1',
      familyName: 'SchoolSerif',
      sourceType: 'upload',
      format: 'woff2',
      dataUrl: '/api/assets/ast_font4444444444',
    },
  ];

  const state = {
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Ajinkya',
        section: 'Sparkle',
        photoUrl: '/api/assets/ast_photo555555555',
        marks: {},
      },
    ],
    reportCardTemplates: [tpl],
  } as unknown as PersistedErpState;

  const ids = collectReferencedServerAssetIds(state);
  assert.equal(ids.has('ast_logo1111111111'), true);
  assert.equal(ids.has('ast_sign2222222222'), true);
  assert.equal(ids.has('ast_seal3333333333'), true);
  assert.equal(ids.has('ast_font4444444444'), true);
  assert.equal(ids.has('ast_photo555555555'), true);
  assert.equal(ids.size, 5);

  const standaloneTpl = createOfficialSvaReportCardTemplate('tpl-standalone', 'Standalone SQLite Template');
  standaloneTpl.schoolHeader.logoUrl = '/api/assets/ast_extra_logo_66666';
  const idsWithExtra = collectReferencedServerAssetIds(state, [standaloneTpl]);
  assert.equal(idsWithExtra.has('ast_extra_logo_66666'), true);
  assert.equal(idsWithExtra.size, 6);
});

test('buildMediaCleanupReport identifies orphaned assets accurately and honors grace window', () => {
  const now = 1_700_000_000_000;
  const allAssets: MediaAssetRecord[] = [
    {
      id: 'ast_used1111111111',
      sha256: 'aaa',
      originalName: 'logo.png',
      mimeType: 'image/png',
      byteSize: 20000,
      category: 'school-logo',
      fileName: 'ast_used1111111111.png',
      createdBy: 'admin',
      createdAt: now - 600_000,
    },
    {
      id: 'ast_old_orphan2222',
      sha256: 'bbb',
      originalName: 'old-pic.jpg',
      mimeType: 'image/jpeg',
      byteSize: 45000,
      category: 'student-photo',
      fileName: 'ast_old_orphan2222.jpg',
      createdBy: 'admin',
      createdAt: now - 600_000,
    },
    {
      id: 'ast_recent_temp333',
      sha256: 'ccc',
      originalName: 'just-uploaded.png',
      mimeType: 'image/png',
      byteSize: 15000,
      category: 'document-image',
      fileName: 'ast_recent_temp333.png',
      createdBy: 'admin',
      createdAt: now - 5_000,
    },
  ];

  const referenced = new Set(['ast_used1111111111']);
  const reportAll = buildMediaCleanupReport(allAssets, referenced, { nowMs: now });
  assert.equal(reportAll.totalAssets, 3);
  assert.equal(reportAll.referencedCount, 1);
  assert.equal(reportAll.orphanedCount, 2);
  assert.equal(reportAll.reclaimableBytes, 60000);

  const reportGrace = buildMediaCleanupReport(allAssets, referenced, {
    minAgeMs: 60_000,
    nowMs: now,
  });
  assert.equal(reportGrace.orphanedCount, 1);
  assert.equal(reportGrace.orphanedAssets[0].id, 'ast_old_orphan2222');
  assert.equal(reportGrace.reclaimableBytes, 45000);
});

test('countEmbeddedBase64AssetsInState & migrateEmbeddedBase64AssetsInState convert inline base64 to /api/assets/<id>', async () => {
  const tpl = createOfficialSvaReportCardTemplate('tpl-1', 'Official');
  tpl.schoolHeader.logoUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  tpl.customFonts = [
    {
      id: 'f1',
      familyName: 'CustomSchool',
      sourceType: 'upload',
      format: 'woff2',
      dataUrl: 'data:font/woff2;base64,d09GMgABAAAAAA==',
    },
  ];

  const state = {
    students: [
      {
        id: 'stu-1',
        rollNo: '01',
        name: 'Ajinkya',
        section: 'Sparkle',
        photoUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        marks: {},
      },
    ],
    reportCardTemplates: [tpl],
  } as unknown as PersistedErpState;

  assert.equal(countEmbeddedBase64AssetsInState(state), 3);

  let idx = 0;
  const { migratedState, migratedCount } = await migrateEmbeddedBase64AssetsInState({
    state,
    storeBase64: async ({ category }) => {
      idx += 1;
      return `/api/assets/ast_migrated_${category.replace(/-/g, '_')}_${idx}`;
    },
  });

  assert.equal(migratedCount, 3);
  assert.equal(countEmbeddedBase64AssetsInState(migratedState), 0);
  assert.ok(migratedState.students[0].photoUrl?.startsWith('/api/assets/ast_migrated_'));
  assert.ok(
    migratedState.reportCardTemplates?.[0].schoolHeader.logoUrl?.startsWith(
      '/api/assets/ast_migrated_'
    )
  );
  assert.ok(
    migratedState.reportCardTemplates?.[0].customFonts?.[0].dataUrl?.startsWith(
      '/api/assets/ast_migrated_'
    )
  );
});
