import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignCustomBlockOnPage,
  analyzeTemplatePrintReadiness,
  applyCustomBlockStyle,
  applyFontPairingToTemplate,
  applyThemePaletteToTemplate,
  applyTsvPasteToCustomTableBlock,
  applyWordTextTransform,
  assembleEditableScratchBlueprint,
  autoFitTemplateToOnePage,
  bringCustomBlockForward,
  buildCustomFontCssRules,
  buildGoogleFontCssUrl,
  buildMailMergeTokenMap,
  buildParentShareSummaryText,
  buildQrMatrix,
  buildReportCardVerificationPayload,
  CANVA_FONT_PAIRINGS,
  CANVA_THEME_PALETTES,
  CANVA_WORD_STARTER_PRESETS,
  clearCustomTableCellStyles,
  computeStudentCumulativeSummary,
  computeTableColumnWidthPercents,
  createCanvaShapeBlock,
  createCanvaWordStarterTemplate,
  createCustomGridTableBlock,
  createOfficialSvaReportCardTemplate,
  createSmartReportCardTableBlock,
  createTrueBlankCanvasTemplate,
  deleteSavedCustomBlock,
  deleteTableColumnAt,
  deleteTableRowAt,
  duplicateCustomBlock,
  extractCustomBlockStyle,
  formatWordListLines,
  getDefaultReportCardTemplates,
  getEffectiveGradingRows,
  getPaperDimensionsMm,
  getWordTableBorderClasses,
  insertTableColumnAt,
  insertTableRowAt,
  instantiateSavedCustomBlock,
  moveCustomBlock,
  movePage1Section,
  moveTableRow,
  normalizePage1SectionOrder,
  nudgeCustomBlockMm,
  OFFICIAL_TEMPLATE_ID,
  parseSavedCustomBlocks,
  populateCustomTableWithExamSubjects,
  PRIMARY_5_POINT_GRADING_ROWS,
  reorderCustomBlocksByIndex,
  resolveActiveTemplateForExam,
  resolveMailMergeText,
  sanitizeReportCardTemplate,
  SCRATCH_BLUEPRINT_PRESETS,
  sendCustomBlockBackward,
  SMART_TABLE_PRESETS,
  snapFreeBlocksWithinPageMargins,
  spliceTokenIntoText,
  SVA_EXAM_INFO,
  toggleTableMergedTopBannerRow,
  tokenizeMailMergeSegments,
  updateCustomTableCellStyle,
  upsertSavedCustomBlock,
} from './report-card-template';
import { ComputedStudentResult, ExamConfig } from './report-card-types';
import { sanitizeAndValidateErpState } from './erp-security';
import { applyMarkDeltasToState } from './marks-delta';
import { createDefaultErpState, parseStoredErpState, SVA_STORAGE_KEYS } from './erp-persistence';
import { generateSingleReportCardPDF } from './fast-pdf';

const mockStudentResult: ComputedStudentResult = {
  student: {
    id: 'STU-2026-0031',
    admissionNo: 'SVA-2026-031',
    rollNo: '1',
    name: 'Aayush Satish Nalawade',
    class: 'Class 9',
    section: 'Diamond',
    dob: '2012-05-14',
    fatherName: 'Satish Nalawade',
    motherName: 'Sunita Nalawade',
    house: 'Sinhagad',
    height: '152',
    weight: '42',
    attendance: '31/31',
    marks: { English: 24, Maths: 25 },
    customRemarks: 'Consistent excellence in all subjects.',
  },
  totalObtained: 49,
  totalMax: 50,
  percentage: 98,
  grade: 'A1',
  status: 'PASS',
  subjectDetails: [
    {
      name: 'English',
      maxMarks: 25,
      passMarks: 8,
      obtained: 24,
      grade: 'A1',
      status: 'PASS',
      remark: 'Outstanding!',
    },
    {
      name: 'Maths',
      maxMarks: 25,
      passMarks: 8,
      obtained: 25,
      grade: 'A1',
      status: 'PASS',
      remark: 'Brilliant!',
    },
  ],
};

test('createOfficialSvaReportCardTemplate preserves exact official SVA fonts, sizes, and double borders', () => {
  const tpl = createOfficialSvaReportCardTemplate({ preset: 'official-pt' });

  // Verify official fonts and exact pixel sizes are strictly preserved
  assert.ok(tpl.typography.schoolNameFont.includes('Rockwell Extra Bold'));
  assert.equal(tpl.typography.schoolNameSizePx, 33.5);
  assert.ok(tpl.typography.affiliationFont.includes('Montserrat'));
  assert.equal(tpl.typography.affiliationSizePx, 11.25);
  assert.ok(tpl.typography.addressFont.includes('Calibri'));
  assert.equal(tpl.typography.addressSizePx, 14.5);
  assert.ok(tpl.typography.bodyFont.includes('Aptos'));
  assert.equal(tpl.typography.bodySizePx, 14.5);
  assert.equal(tpl.typography.subjectTableSizePx, 13.5);
  assert.equal(tpl.typography.reportTitleSizePx, 15);
  assert.equal(tpl.typography.examHeadingSizePx, 20);

  // Verify Phase 1 crisp 2-line MS Word double borders are default on Student & Subject tables
  assert.equal(tpl.studentTable.borderStyle, 'double');
  assert.equal(tpl.subjectsTable.borderStyle, 'double');
  assert.equal(
    getWordTableBorderClasses(tpl.studentTable.borderStyle).tableClassName,
    'rc-word-double-table'
  );
});

test('buildMailMergeTokenMap and resolveMailMergeText resolve student profile and exam tokens', () => {
  const examCfg: ExamConfig = {
    id: 'PT-3',
    name: 'PT-3 (Periodic Test 3)',
    code: 'PT-3',
    totalFormula: 'SUM',
    subjects: [],
  };

  const tokenMap = buildMailMergeTokenMap({
    result: mockStudentResult,
    examId: 'PT-3',
    examConfig: examCfg,
  });

  assert.equal(tokenMap['{{Student_Name}}'], 'Aayush Satish Nalawade');
  assert.equal(tokenMap['{{Roll_No}}'], '1');
  assert.equal(tokenMap['{{House}}'], 'Sinhagad');
  assert.equal(tokenMap['{{Total_Marks}}'], '49/50');
  assert.equal(tokenMap['{{Percentage}}'], '98.00');
  assert.equal(tokenMap['{{Grade}}'], 'A1');
  assert.equal(tokenMap['{{Class_Teacher_Remark}}'], 'Consistent excellence in all subjects.');

  const templateStr =
    'Student {{Student_Name}} (Roll {{Roll_No}}, House {{House}}) scored {{Total_Marks}} ({{Percentage}}%, Grade {{Grade}}).';
  const merged = resolveMailMergeText(templateStr, tokenMap, 'merged');
  assert.equal(
    merged,
    'Student Aayush Satish Nalawade (Roll 1, House Sinhagad) scored 49/50 (98.00%, Grade A1).'
  );

  // In tags mode, placeholders remain visible for template inspection
  const tagsView = resolveMailMergeText(templateStr, tokenMap, 'tags');
  assert.equal(tagsView, templateStr);
});

test('resolveActiveTemplateForExam returns assigned custom template or null for builtin-official', () => {
  const templates = getDefaultReportCardTemplates();
  const ptTpl = templates[0];

  assert.equal(
    resolveActiveTemplateForExam({
      examId: 'PT-1',
      templates,
      assignments: { 'PT-1': OFFICIAL_TEMPLATE_ID },
    }),
    null
  );

  const active = resolveActiveTemplateForExam({
    examId: 'PT-1',
    templates,
    assignments: { 'PT-1': ptTpl.id },
  });
  assert.equal(active?.id, ptTpl.id);
});

test('sanitizeAndValidateErpState allows Admin to save templates and prevents Teacher from overwriting them', () => {
  const baseState = createDefaultErpState(
    {
      'SA-1': {
        id: 'SA-1',
        name: 'SA-1',
        code: 'SA-1',
        totalFormula: 'SUM',
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
    },
    [mockStudentResult.student],
    () => 'Class 9'
  );

  const customTpl = createOfficialSvaReportCardTemplate({
    id: 'custom-sa-1',
    name: 'Admin Custom SA-1 Template',
    preset: 'official-sa',
  });

  const adminIncoming = {
    ...baseState,
    reportCardTemplates: [customTpl],
    examTemplateAssignments: { 'SA-1': 'custom-sa-1' },
  };

  const afterAdminSave = sanitizeAndValidateErpState(
    adminIncoming,
    baseState,
    'admin',
    1000
  );
  assert.equal(afterAdminSave.reportCardTemplates?.length, 1);
  assert.equal(afterAdminSave.reportCardTemplates?.[0].name, 'Admin Custom SA-1 Template');
  assert.equal(afterAdminSave.examTemplateAssignments?.['SA-1'], 'custom-sa-1');

  // Now simulate a Teacher saving marks while attempting to tamper with reportCardTemplates
  const tamperedTpl = sanitizeReportCardTemplate({
    ...customTpl,
    name: 'Tampered By Teacher',
  })!;
  const teacherIncoming = {
    ...afterAdminSave,
    reportCardTemplates: [tamperedTpl],
    examTemplateAssignments: { 'SA-1': OFFICIAL_TEMPLATE_ID },
  };

  const afterTeacherSave = sanitizeAndValidateErpState(
    teacherIncoming,
    afterAdminSave,
    'teacher',
    2000,
    {
      id: 'T1',
      name: 'Teacher One',
      username: 't1',
      assignedSubject: 'English',
      assignedClasses: ['Diamond'],
      classTeacherOf: null,
      assignments: [{ section: 'Diamond', subject: 'English' }],
    }
  );

  assert.equal(afterTeacherSave.reportCardTemplates?.[0].name, 'Admin Custom SA-1 Template');
  assert.equal(afterTeacherSave.examTemplateAssignments?.['SA-1'], 'custom-sa-1');
});

test('parseStoredErpState restores saved reportCardTemplates and examTemplateAssignments', () => {
  const baseState = createDefaultErpState(
    {
      'SA-1': {
        id: 'SA-1',
        name: 'SA-1',
        code: 'SA-1',
        totalFormula: 'SUM',
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
    },
    [mockStudentResult.student],
    () => 'Class 9'
  );

  const customTpl = createOfficialSvaReportCardTemplate({
    id: 'saved-tpl-1',
    name: 'Saved Word Template',
    preset: 'official-pt',
  });

  const parsed = parseStoredErpState(
    {
      [SVA_STORAGE_KEYS.INIT_FLAG]: '1',
      [SVA_STORAGE_KEYS.REPORT_CARD_TEMPLATES]: JSON.stringify([customTpl]),
      [SVA_STORAGE_KEYS.EXAM_TEMPLATE_ASSIGNMENTS]: JSON.stringify({ 'SA-1': 'saved-tpl-1' }),
    },
    baseState,
    ['Diamond']
  );

  assert.equal(parsed.hasSavedData, true);
  assert.equal(parsed.state?.reportCardTemplates?.[0].id, 'saved-tpl-1');
  assert.equal(parsed.state?.examTemplateAssignments?.['SA-1'], 'saved-tpl-1');
});

test('buildCustomFontCssRules and sanitizeReportCardTemplate support Google WebFonts, uploaded fonts, and Canva custom blocks', () => {
  const googleUrl = buildGoogleFontCssUrl('Cinzel Decorative');
  assert.ok(googleUrl.includes('family=Cinzel+Decorative'));

  const cssRules = buildCustomFontCssRules([
    {
      id: 'font-g1',
      familyName: 'Cinzel',
      sourceType: 'google',
      cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700&display=swap',
    },
    {
      id: 'font-u1',
      familyName: 'SVA Custom Serif',
      sourceType: 'upload',
      dataUrl: 'data:font/woff2;base64,AAAA',
      format: 'woff2',
    },
  ]);

  assert.ok(cssRules.includes("@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700&display=swap');"));
  assert.ok(cssRules.includes("font-family: 'SVA Custom Serif'"));
  assert.ok(cssRules.includes("format('woff2')"));

  const baseTpl = createOfficialSvaReportCardTemplate({ preset: 'official-pt' });
  const sanitized = sanitizeReportCardTemplate({
    ...baseTpl,
    pageSetup: {
      ...baseTpl.pageSetup,
      pageBorderStyle: 'double',
      pageBackgroundTint: '#fffdf7',
    },
    customFonts: [
      {
        id: 'font-g1',
        familyName: 'Cinzel',
        sourceType: 'google',
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700&display=swap',
      },
    ],
    customBlocks: [
      {
        id: 'blk-1',
        kind: 'banner',
        page: 1,
        placement: 'afterStudentTable',
        title: 'MERIT ACHIEVEMENT',
        contentTemplate: 'Congratulating {{Student_Name}} of {{House}} House!',
        alignment: 'center',
        fontSizePx: 14,
        bold: true,
        italic: false,
        textColor: '#1e1b4b',
        backgroundColor: '#fef3c7',
        borderStyle: 'double',
      },
    ],
  });

  assert.ok(sanitized);
  assert.equal(sanitized?.pageSetup.pageBorderStyle, 'double');
  assert.equal(sanitized?.pageSetup.pageBackgroundTint, '#fffdf7');
  assert.equal(sanitized?.customFonts?.length, 1);
  assert.equal(sanitized?.customFonts?.[0].familyName, 'Cinzel');
  assert.equal(sanitized?.customBlocks?.length, 1);
  assert.equal(sanitized?.customBlocks?.[0].kind, 'banner');
});

test('createCanvaWordStarterTemplate creates all 9 Canva + MS Word starter designs with WebFonts and custom blocks', () => {
  assert.equal(CANVA_WORD_STARTER_PRESETS.length, 9);

  const cproRoyal = createCanvaWordStarterTemplate('canva-pro-royal-honors');
  assert.equal(cproRoyal.pageSetup.pageBorderPreset, 'certificate-gold');
  assert.ok(cproRoyal.customBlocks?.some((b) => (b.curveAngleDeg || 0) > 20));
  assert.ok(cproRoyal.customBlocks?.some((b) => b.imageMask === 'circle'));
  assert.ok(cproRoyal.customBlocks?.some((b) => b.vectorGraphicId === 'trophy'));

  const cproMag = createCanvaWordStarterTemplate('canva-pro-modern-magazine');
  assert.equal(cproMag.pageSetup.pageBorderPreset, 'modern-minimal');
  assert.ok(cproMag.customBlocks?.some((b) => b.imageMask === 'arch'));

  const blank = createCanvaWordStarterTemplate('blank-canvas');
  assert.equal(blank.pageSetup.showPage2GradingAndSignatures, false);
  assert.equal(blank.studentTable.visible, false);
  assert.equal(blank.summaryAndRemarks.showRemarksTable, false);
  assert.ok((blank.customBlocks?.length ?? 0) >= 2);

  const royal = createCanvaWordStarterTemplate('royal-heritage');
  assert.equal(royal.pageSetup.pageBorderStyle, 'double');
  assert.equal(royal.pageSetup.pageBackgroundTint, '#FFFDF7');
  assert.equal(royal.customFonts?.[0]?.familyName, 'Cinzel');
  assert.ok((royal.customBlocks?.length ?? 0) >= 1);

  const cbse = createCanvaWordStarterTemplate('cbse-holistic');
  assert.equal(cbse.customBlocks?.[0]?.kind, 'table');
  assert.equal(cbse.customBlocks?.[0]?.borderStyle, 'double');

  const annual = createCanvaWordStarterTemplate('annual-cumulative');
  assert.equal(annual.cumulative?.enabled, true);
  assert.equal(annual.cumulative?.terms.length, 4);
  assert.equal(annual.schoolHeader.showStudentPhotoBox, true);
  assert.equal(annual.pageSetup.verificationQr?.enabled, true);

  const singlePage = createCanvaWordStarterTemplate('modern-single-page');
  assert.equal(singlePage.pageSetup.showPage2GradingAndSignatures, false);
  assert.equal(singlePage.customFonts?.[0]?.familyName, 'Poppins');
  assert.equal(singlePage.customBlocks?.[0]?.kind, 'table');
});

test('moveCustomBlock and duplicateCustomBlock reorder and clone Canva/Word blocks accurately', () => {
  const blocks = [
    {
      id: 'b1',
      kind: 'banner' as const,
      page: 1 as const,
      placement: 'afterStudentTable' as const,
      title: 'Block 1',
      contentTemplate: 'One',
      alignment: 'center' as const,
      fontSizePx: 14,
      bold: true,
      italic: false,
      textColor: '#000000',
      backgroundColor: '#ffffff',
      borderStyle: 'double' as const,
    },
    {
      id: 'b2',
      kind: 'text' as const,
      page: 1 as const,
      placement: 'afterSubjectsTable' as const,
      title: 'Block 2',
      contentTemplate: 'Two',
      alignment: 'left' as const,
      fontSizePx: 13,
      bold: false,
      italic: false,
      textColor: '#000000',
      backgroundColor: '#ffffff',
      borderStyle: 'single' as const,
    },
  ];

  const movedDown = moveCustomBlock(blocks, 'b1', 'down');
  assert.equal(movedDown[0].id, 'b2');
  assert.equal(movedDown[1].id, 'b1');

  const duplicated = duplicateCustomBlock(blocks, 'b1');
  assert.equal(duplicated.blocks.length, 3);
  assert.notEqual(duplicated.blocks[1].id, 'b1');
  assert.ok(duplicated.blocks[1].title.includes('(Copy)'));
});

test('generateSingleReportCardPDF renders both 2-page and 1-page custom templates cleanly', () => {
  const royalTpl = createCanvaWordStarterTemplate('royal-heritage');
  const royalPdf = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-1', examCode: 'SA-1' },
    mockStudentResult,
    royalTpl
  );
  assert.equal(royalPdf.getNumberOfPages(), 2);

  const singlePageTpl = createCanvaWordStarterTemplate('modern-single-page');
  const singlePagePdf = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'PT-3', examCode: 'PT-3' },
    mockStudentResult,
    singlePageTpl
  );
  assert.equal(singlePagePdf.getNumberOfPages(), 1);
});

test('generateSingleReportCardPDF supports A4 landscape orientation geometry (297mm x 210mm)', () => {
  const baseTpl = createCanvaWordStarterTemplate('royal-heritage');
  const landscapeTpl = {
    ...baseTpl,
    pageSetup: {
      ...baseTpl.pageSetup,
      orientation: 'landscape' as const,
    },
  };
  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-1', examCode: 'SA-1' },
    mockStudentResult,
    landscapeTpl
  );
  assert.equal(doc.getNumberOfPages(), 2);
  const pageWidth = Math.round(doc.internal.pageSize.getWidth());
  const pageHeight = Math.round(doc.internal.pageSize.getHeight());
  assert.equal(pageWidth, 297);
  assert.equal(pageHeight, 210);
});

test('generateSingleReportCardPDF renders aligned headers, WebFont mappings, and shaded tables safely', () => {
  const customTpl = createCanvaWordStarterTemplate('modern-single-page');
  customTpl.schoolHeader.alignment = 'left';
  customTpl.titleBlock.alignment = 'right';
  customTpl.typography.bodyFont = "'Poppins', sans-serif";
  customTpl.typography.schoolNameFont = "'Cinzel', serif";
  customTpl.studentTable.headerShading = '#EFF6FF';
  customTpl.subjectsTable.headerShading = '#FEF3C7';
  customTpl.summaryAndRemarks.summaryShading = '#ECFDF5';

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'PT-4', examCode: 'PT-4' },
    mockStudentResult,
    customTpl
  );
  assert.equal(doc.getNumberOfPages(), 1);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('resolveActiveTemplateForExam applies multi-exam matrix overrides and reverts cleanly to built-in official', () => {
  const customA = createCanvaWordStarterTemplate({ presetId: 'royal-heritage' });
  const customB = createCanvaWordStarterTemplate({ presetId: 'cbse-holistic' });
  const templates = [customA, customB];
  const matrix = {
    'PT-1': customA.id,
    'PT-2': customA.id,
    'SA-1': customB.id,
    'PT-3': OFFICIAL_TEMPLATE_ID,
  };

  assert.equal(resolveActiveTemplateForExam({ examId: 'PT-1', templates, assignments: matrix })?.id, customA.id);
  assert.equal(resolveActiveTemplateForExam({ examId: 'PT-2', templates, assignments: matrix })?.id, customA.id);
  assert.equal(resolveActiveTemplateForExam({ examId: 'SA-1', templates, assignments: matrix })?.id, customB.id);
  assert.equal(resolveActiveTemplateForExam({ examId: 'PT-3', templates, assignments: matrix }), null);
  assert.equal(resolveActiveTemplateForExam({ examId: 'SA-2', templates, assignments: matrix }), null);
});

test('sanitizeReportCardTemplate clamps watermark bounds and sanitizes custom image blocks and paddingSize', () => {
  const baseTpl = createOfficialSvaReportCardTemplate({ preset: 'official-pt' });
  const sanitized = sanitizeReportCardTemplate({
    ...baseTpl,
    pageSetup: {
      ...baseTpl.pageSetup,
      watermark: {
        enabled: true,
        mode: 'text',
        text: '{{School_Name}} · OFFICIAL COPY',
        opacity: 0.95,
        sizePx: 900,
        rotationDeg: -80,
      },
    },
    customBlocks: [
      {
        id: 'seal-1',
        kind: 'image',
        page: 1,
        placement: 'afterRemarksTable',
        title: 'OFFICIAL SCHOOL SEAL',
        contentTemplate: 'Session {{Academic_Session}}',
        paddingSize: 'spacious',
        imageHeightPx: 400,
        alignment: 'center',
      },
    ],
  });

  assert.ok(sanitized);
  assert.equal(sanitized?.pageSetup.watermark?.enabled, true);
  assert.equal(sanitized?.pageSetup.watermark?.mode, 'text');
  assert.equal(sanitized?.pageSetup.watermark?.opacity, 0.25);
  assert.equal(sanitized?.pageSetup.watermark?.sizePx, 420);
  assert.equal(sanitized?.pageSetup.watermark?.rotationDeg, -45);

  const sealBlock = sanitized?.customBlocks?.[0];
  assert.equal(sealBlock?.kind, 'image');
  assert.equal(sealBlock?.paddingSize, 'spacious');
  assert.equal(sealBlock?.imageHeightPx, 240);
});

test('generateSingleReportCardPDF renders crest/text watermarks and custom image seal blocks cleanly', () => {
  const crestTpl = createCanvaWordStarterTemplate('modern-single-page');
  crestTpl.pageSetup.watermark = {
    enabled: true,
    mode: 'crest',
    text: '{{School_Name}}',
    opacity: 0.1,
    sizePx: 240,
    rotationDeg: -20,
  };
  crestTpl.customBlocks = [
    ...(crestTpl.customBlocks || []),
    {
      id: 'seal-block',
      kind: 'image',
      page: 1,
      placement: 'afterRemarksTable',
      title: 'Principal Seal',
      contentTemplate: 'Verified for {{Student_Name}}',
      alignment: 'center',
      paddingSize: 'spacious',
      imageHeightPx: 68,
      borderStyle: 'single',
    },
  ];

  const crestDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'PT-1', examCode: 'PT-1' },
    mockStudentResult,
    crestTpl
  );
  assert.equal(crestDoc.getNumberOfPages(), 1);
  assert.ok(crestDoc.output('arraybuffer').byteLength > 2000);

  const textTpl = createCanvaWordStarterTemplate('royal-heritage');
  textTpl.pageSetup.watermark = {
    enabled: true,
    mode: 'text',
    text: '{{School_Name}} · {{House}} HOUSE',
    opacity: 0.08,
    sizePx: 260,
    rotationDeg: -24,
  };
  const textDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-1', examCode: 'SA-1' },
    mockStudentResult,
    textTpl
  );
  assert.equal(textDoc.getNumberOfPages(), 2);
  assert.ok(textDoc.output('arraybuffer').byteLength > 2000);
});

test('Phase 7: normalizePage1SectionOrder, movePage1Section, and sanitization keep all 4 Page 1 sections intact', () => {
  const normalized = normalizePage1SectionOrder([
    'summary',
    'invalid-id',
    'summary',
    'studentTable',
  ]);
  assert.deepEqual(normalized, ['summary', 'studentTable', 'subjectsTable', 'remarks']);

  const movedUp = movePage1Section(normalized, 'remarks', 'up');
  assert.deepEqual(movedUp, ['summary', 'studentTable', 'remarks', 'subjectsTable']);

  const sanitized = sanitizeReportCardTemplate({
    id: 'tpl-order-test',
    name: 'Reordered Template',
    pageSetup: {
      orientation: 'portrait',
      margins: { topMm: 12, rightMm: 15, bottomMm: 16, leftMm: 15 },
      showPage2GradingAndSignatures: true,
      headerText: '',
      footerText: '',
      sectionOrder: ['remarks', 'summary', 'remarks'] as any,
    },
  });
  assert.ok(sanitized);
  assert.deepEqual(sanitized?.pageSetup.sectionOrder, [
    'remarks',
    'summary',
    'studentTable',
    'subjectsTable',
  ]);
});

test('Phase 7: Canva theme palettes and font pairing packs apply cleanly without duplicating WebFonts', () => {
  assert.equal(CANVA_THEME_PALETTES.length, 5);
  assert.equal(CANVA_FONT_PAIRINGS.length, 5);

  const base = createOfficialSvaReportCardTemplate({ id: 'tpl-style-test', preset: 'official-pt' });
  const themed = applyThemePaletteToTemplate(base, 'emerald-academic');
  assert.equal(themed.typography.schoolNameColor, '#065F46');
  assert.equal(themed.pageSetup.pageBackgroundTint, '#F8FFFB');
  assert.equal(themed.subjectsTable.headerShading, '#ECFDF5');

  const pairedOnce = applyFontPairingToTemplate(themed, 'royal-academic');
  assert.ok(pairedOnce.typography.schoolNameFont.includes('Cinzel'));
  assert.ok(pairedOnce.typography.bodyFont.includes('Lora'));
  assert.equal(pairedOnce.customFonts?.length, 2);

  // Applying the same pairing twice must not duplicate registered customFonts
  const pairedTwice = applyFontPairingToTemplate(pairedOnce, 'royal-academic');
  assert.equal(pairedTwice.customFonts?.length, 2);

  // Restoring official SVA theme + font pairing restores exact SVA identity
  const restored = applyFontPairingToTemplate(
    applyThemePaletteToTemplate(pairedTwice, 'official-sva'),
    'official-sva'
  );
  assert.equal(restored.typography.schoolNameColor, '#27457B');
  assert.ok(restored.typography.schoolNameFont.includes('Rockwell Extra Bold'));
  assert.ok(restored.typography.bodyFont.includes('Aptos'));
});

test('Phase 7: generateSingleReportCardPDF renders reordered Page 1 sections and themed templates cleanly', () => {
  let tpl = createOfficialSvaReportCardTemplate({ id: 'tpl-reordered-pdf', preset: 'official-sa' });
  tpl = applyThemePaletteToTemplate(tpl, 'crimson-crest');
  tpl = applyFontPairingToTemplate(tpl, 'editorial-classic');
  tpl.pageSetup.sectionOrder = ['summary', 'studentTable', 'subjectsTable', 'remarks'];

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-1', examCode: 'SA-1' },
    mockStudentResult,
    tpl
  );
  assert.equal(doc.getNumberOfPages(), 2);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('Phase 8: sanitization preserves photo box, zebra striping, subject align, and custom grading rows', () => {
  const sanitized = sanitizeReportCardTemplate({
    id: 'tpl-p8-sanitize',
    name: 'Phase 8 Styled Template',
    schoolHeader: {
      showLogo: true,
      logoUrl: '/school_logo.png',
      logoSizePx: 54,
      schoolName: 'Saraswati Vidya Academy',
      affiliationLine: '',
      addressLine: '',
      emailLine: '',
      showBottomRule: true,
      alignment: 'center',
      showStudentPhotoBox: true,
      studentPhotoLabel: 'Student Passport Photo',
    },
    subjectsTable: {
      visible: true,
      borderStyle: 'double',
      headerShading: '#EFF6FF',
      zebraStripeColor: '#F8FAFC',
      subjectNameAlign: 'left',
      cellDensity: 'normal',
      showSlNo: true,
      showInternalExamBreakdown: 'auto',
      showMaxMarks: true,
      showObtainedMarks: true,
      showGrade: true,
      showRemarks: true,
      columnHeaders: {
        slNo: 'SL',
        subjectName: 'SUBJECT',
        internal: 'INT',
        exam: 'EXAM',
        maxMarks: 'MAX',
        obtainedMarks: 'OBT',
        grade: 'GR',
        remarks: 'REM',
      },
    },
    page2: {
      showGradingTable: true,
      gradingTableTitle: 'Primary Grading Scale',
      rangeColumnHeader: 'Marks %',
      gradeColumnHeader: 'Grade',
      gradingBorderStyle: 'single',
      customGradingRows: PRIMARY_5_POINT_GRADING_ROWS,
      customNoteParagraph: '',
      showSignatures: true,
      leftSignatureTop: 'Signature of',
      leftSignatureBottom: 'Class Teacher',
      centerSignatureTop: 'Signature of',
      centerSignatureBottom: 'Principal',
      rightSignatureTop: 'Signature of',
      rightSignatureBottom: 'Parent',
    },
  });

  assert.ok(sanitized);
  assert.equal(sanitized?.schoolHeader.showStudentPhotoBox, true);
  assert.equal(sanitized?.schoolHeader.studentPhotoLabel, 'Student Passport Photo');
  assert.equal(sanitized?.subjectsTable.zebraStripeColor, '#F8FAFC');
  assert.equal(sanitized?.subjectsTable.subjectNameAlign, 'left');
  assert.equal(getEffectiveGradingRows(sanitized?.page2).length, 5);

  const officialDefault = createOfficialSvaReportCardTemplate({ id: 'tpl-default-cbse' });
  assert.equal(getEffectiveGradingRows(officialDefault.page2).length, 9);
});

test('Phase 8: analyzeTemplatePrintReadiness detects overflow and autoFitTemplateToOnePage compacts layout', () => {
  const crowded = createCanvaWordStarterTemplate('cbse-holistic');
  crowded.studentTable.cellDensity = 'spacious';
  crowded.subjectsTable.cellDensity = 'spacious';
  crowded.typography.bodySizePx = 16;
  crowded.pageSetup.margins = { topMm: 20, rightMm: 18, bottomMm: 22, leftMm: 18 };
  crowded.customBlocks = [
    ...(crowded.customBlocks || []),
    {
      id: 'extra-banner-1',
      kind: 'banner',
      page: 1,
      placement: 'afterRemarksTable',
      title: 'MERIT',
      contentTemplate: '{{Student_Name}}',
      paddingSize: 'spacious',
    },
    {
      id: 'extra-image-1',
      kind: 'image',
      page: 1,
      placement: 'afterRemarksTable',
      title: 'SEAL',
      contentTemplate: '',
      imageHeightPx: 140,
      paddingSize: 'spacious',
    },
  ];

  const beforeFit = analyzeTemplatePrintReadiness(crowded, 9);
  assert.equal(beforeFit.status, 'overflow');
  assert.ok(beforeFit.fillPercent > 100);
  assert.ok(beforeFit.suggestions.length > 0);

  const fitted = autoFitTemplateToOnePage(crowded);
  const afterFit = analyzeTemplatePrintReadiness(fitted, 9);
  assert.ok(afterFit.fillPercent < beforeFit.fillPercent);
  assert.equal(fitted.studentTable.cellDensity, 'compact');
  assert.equal(fitted.subjectsTable.cellDensity, 'compact');
  assert.ok(fitted.pageSetup.margins.topMm <= 8);
});

test('Phase 8: generateSingleReportCardPDF renders photo box, zebra striping, left-aligned subjects, and custom grading scale', () => {
  const tpl = createOfficialSvaReportCardTemplate({ id: 'tpl-p8-pdf', preset: 'official-pt' });
  tpl.schoolHeader.showStudentPhotoBox = true;
  tpl.schoolHeader.studentPhotoLabel = 'Affix Photo';
  tpl.subjectsTable.zebraStripeColor = '#EFF6FF';
  tpl.subjectsTable.subjectNameAlign = 'left';
  tpl.page2.customGradingRows = PRIMARY_5_POINT_GRADING_ROWS;

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'PT-1', examCode: 'PT-1' },
    mockStudentResult,
    tpl
  );
  assert.equal(doc.getNumberOfPages(), 2);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('Phase 9: student photoUrl & coScholastic grades persist through security sanitization, delta patches, and Mail Merge', () => {
  const sampleTinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const studentWithExtras = {
    ...mockStudentResult.student,
    photoUrl: sampleTinyPng,
    coScholastic: {
      workEd: 'A · Outstanding',
      artEd: 'A',
      healthPe: 'A · House Captain',
      discipline: 'A · Exemplary',
    },
  };

  const baseState = createDefaultErpState(
    {
      'SA-1': {
        id: 'SA-1',
        name: 'SA-1',
        code: 'SA-1',
        totalFormula: 'SUM',
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
    },
    [mockStudentResult.student],
    () => 'Class 9'
  );

  // Admin state sanitization preserves valid data:image/ photoUrl and coScholastic grades
  const sanitized = sanitizeAndValidateErpState(
    { ...baseState, students: [studentWithExtras] },
    baseState,
    'admin',
    5000
  );
  assert.equal(sanitized.students[0].photoUrl, sampleTinyPng);
  assert.equal(sanitized.students[0].coScholastic?.workEd, 'A · Outstanding');
  assert.equal(sanitized.students[0].coScholastic?.discipline, 'A · Exemplary');

  // Invalid non-image photoUrl is stripped safely
  const sanitizedBadPhoto = sanitizeAndValidateErpState(
    {
      ...baseState,
      students: [{ ...studentWithExtras, photoUrl: 'javascript:alert(1)' }],
    },
    baseState,
    'admin',
    6000
  );
  assert.equal(sanitizedBadPhoto.students[0].photoUrl, undefined);

  // Delta patch updates photoUrl and coScholastic cleanly
  const deltaRes = applyMarkDeltasToState({
    existingState: baseState,
    deltas: [
      {
        kind: 'student_patch',
        studentId: mockStudentResult.student.id,
        patch: {
          photoUrl: sampleTinyPng,
          coScholastic: { workEd: 'A', artEd: 'B', healthPe: 'A', discipline: 'A' },
        },
      },
    ],
    role: 'admin',
    nowMs: 7000,
  });
  assert.equal(deltaRes.appliedCount, 1);
  assert.equal(deltaRes.nextState.students[0].photoUrl, sampleTinyPng);
  assert.equal(deltaRes.nextState.students[0].coScholastic?.artEd, 'B');

  // Mail Merge tokens resolve all Co-Scholastic tags + Promotion + Verification Code
  const tokens = buildMailMergeTokenMap({
    result: { ...mockStudentResult, student: studentWithExtras },
    examId: 'SA-1',
  });
  assert.equal(tokens['{{CoScholastic_WorkEd}}'], 'A · Outstanding');
  assert.equal(tokens['{{CoScholastic_Art}}'], 'A');
  assert.equal(tokens['{{CoScholastic_PE}}'], 'A · House Captain');
  assert.equal(tokens['{{CoScholastic_Discipline}}'], 'A · Exemplary');
  assert.equal(tokens['{{Promotion_Status}}'], 'Promoted to Next Class');
  assert.ok(/^VER-[A-F0-9]{6}$/.test(tokens['{{Verification_Code}}']));
});

test('Phase 10: computeStudentCumulativeSummary calculates weighted multi-term final %/grade and promotion status', () => {
  const annualTpl = createCanvaWordStarterTemplate('annual-cumulative');
  const examConfigs: Record<string, ExamConfig> = {
    'PT-1': {
      id: 'PT-1',
      name: 'PT-1',
      code: 'PT-1',
      totalFormula: 'SUM',
      subjects: [
        { name: 'English', maxMarks: 20, passMarks: 7 },
        { name: 'Maths', maxMarks: 20, passMarks: 7 },
      ],
    },
    'SA-1': {
      id: 'SA-1',
      name: 'SA-1',
      code: 'SA-1',
      totalFormula: 'SUM',
      subjects: [
        { name: 'English', maxMarks: 100, passMarks: 33 },
        { name: 'Maths', maxMarks: 100, passMarks: 33 },
      ],
    },
    'PT-2': {
      id: 'PT-2',
      name: 'PT-2',
      code: 'PT-2',
      totalFormula: 'SUM',
      subjects: [
        { name: 'English', maxMarks: 20, passMarks: 7 },
        { name: 'Maths', maxMarks: 20, passMarks: 7 },
      ],
    },
    'SA-2': {
      id: 'SA-2',
      name: 'SA-2',
      code: 'SA-2',
      totalFormula: 'SUM',
      subjects: [
        { name: 'English', maxMarks: 100, passMarks: 33 },
        { name: 'Maths', maxMarks: 100, passMarks: 33 },
      ],
    },
  };
  const allExamMarks = {
    'PT-1': { [mockStudentResult.student.id]: { English: 18, Maths: 20 } }, // 90%, 100%
    'SA-1': { [mockStudentResult.student.id]: { English: 80, Maths: 90 } }, // 80%, 90%
    'PT-2': { [mockStudentResult.student.id]: { English: 16, Maths: 18 } }, // 80%, 90%
    'SA-2': { [mockStudentResult.student.id]: { English: 90, Maths: 95 } }, // 90%, 95%
  };

  const summary = computeStudentCumulativeSummary({
    studentId: mockStudentResult.student.id,
    studentSection: 'Diamond',
    subjects: ['English', 'Maths'],
    allExamMarks,
    examConfigs,
    cumulative: annualTpl.cumulative!,
    fallbackResult: mockStudentResult,
  });

  // English weighted: 90*0.1 + 80*0.4 + 80*0.1 + 90*0.4 = 9 + 32 + 8 + 36 = 85%
  // Maths weighted:  100*0.1 + 90*0.4 + 90*0.1 + 95*0.4 = 10 + 36 + 9 + 38 = 93%
  assert.equal(summary.rows[0].weightedPercent, 85);
  assert.equal(summary.rows[0].finalGrade, 'A2');
  assert.equal(summary.rows[1].weightedPercent, 93);
  assert.equal(summary.rows[1].finalGrade, 'A1');
  assert.equal(summary.overallWeightedPercent, 89);
  assert.equal(summary.overallFinalGrade, 'A2');
  assert.equal(summary.overallStatus, 'PASS');
  assert.ok(summary.promotionText.includes('Promoted to Next Class'));

  // Verify Annual Cumulative PDF renders cleanly with multiExamContext
  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Annual Consolidated', examCode: 'SA-2' },
    mockStudentResult,
    annualTpl,
    { allExamMarks, examConfigs }
  );
  assert.equal(doc.getNumberOfPages(), 2);
  assert.ok(doc.output('arraybuffer').byteLength > 2500);
});

test('Phase 11: Verification QR matrix, deterministic verification code, Parent Share Slip, and QR+Photo PDF export', () => {
  const v1 = buildReportCardVerificationPayload({
    examId: 'SA-1',
    examInfo: SVA_EXAM_INFO,
    result: mockStudentResult,
  });
  const v2 = buildReportCardVerificationPayload({
    examId: 'SA-1',
    examInfo: SVA_EXAM_INFO,
    result: mockStudentResult,
  });
  assert.equal(v1.code, v2.code);
  assert.ok(/^VER-[A-F0-9]{6}$/.test(v1.code));
  assert.ok(v1.payload.includes(v1.code));
  assert.ok(v1.payload.includes('Aayush Satish Nalawade'));

  const qr = buildQrMatrix(v1.payload);
  assert.ok(qr.size >= 21);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0].length, qr.size);

  const slip = buildParentShareSummaryText({
    examId: 'SA-1',
    examInfo: SVA_EXAM_INFO,
    result: mockStudentResult,
  });
  assert.ok(slip.includes('Saraswati Vidya Academy'));
  assert.ok(slip.includes('Aayush Satish Nalawade'));
  assert.ok(slip.includes('English: 24/25 (A1)'));
  assert.ok(slip.includes(v1.code));

  // Verify QR + Photo rendering in jsPDF
  const sampleTinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const tpl = createCanvaWordStarterTemplate('annual-cumulative');
  tpl.pageSetup.verificationQr = {
    enabled: true,
    placement: 'page2BottomRight',
    sizePx: 68,
    caption: 'Verify · {{Verification_Code}}',
  };
  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-2', examCode: 'SA-2' },
    { ...mockStudentResult, student: { ...mockStudentResult.student, photoUrl: sampleTinyPng } },
    tpl
  );
  assert.equal(doc.getNumberOfPages(), 2);
  assert.ok(doc.output('arraybuffer').byteLength > 2500);
});

test('Phase 12-14: Blank Canvas scratch mode, School Header & Title Block visibility toggles, and PDF export', () => {
  const scratchTpl = createCanvaWordStarterTemplate('blank-canvas');
  scratchTpl.schoolHeader.visible = false;
  scratchTpl.titleBlock.visible = false;

  const sanitized = sanitizeReportCardTemplate(scratchTpl);
  assert.ok(sanitized);
  assert.equal(sanitized?.schoolHeader.visible, false);
  assert.equal(sanitized?.titleBlock.visible, false);
  assert.equal(sanitized?.studentTable.visible, false);

  const readinessHidden = analyzeTemplatePrintReadiness(sanitized!, 7);
  const readinessShown = analyzeTemplatePrintReadiness(
    {
      ...sanitized!,
      schoolHeader: { ...sanitized!.schoolHeader, visible: true },
      titleBlock: { ...sanitized!.titleBlock, visible: true },
    },
    7
  );
  assert.ok(readinessHidden.estimatedHeightMm < readinessShown.estimatedHeightMm);

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Custom Scratch Exam', examCode: 'PT-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(doc.getNumberOfPages(), 1);
  assert.ok(doc.output('arraybuffer').byteLength > 1500);
});

test('True Blank Canvas, R×C Word Table Grid Picker, Paper Sizes, Subject Live Data Chips, and Hybrid Free-Drag PDF export', () => {
  // 1. createTrueBlankCanvasTemplate creates a 100% empty white sheet
  const blankSheet = createTrueBlankCanvasTemplate({
    paperSize: 'LETTER',
    orientation: 'portrait',
  });
  assert.equal(blankSheet.pageSetup.paperSize, 'LETTER');
  assert.equal(blankSheet.schoolHeader.visible, false);
  assert.equal(blankSheet.titleBlock.visible, false);
  assert.equal(blankSheet.studentTable.visible, false);
  assert.equal(blankSheet.subjectsTable.visible, false);
  assert.equal(blankSheet.summaryAndRemarks.showSummaryTable, false);
  assert.equal(blankSheet.summaryAndRemarks.showRemarksTable, false);
  assert.equal(blankSheet.pageSetup.showPage2GradingAndSignatures, false);
  assert.equal(blankSheet.customBlocks?.length ?? 0, 0);

  // 2. getPaperDimensionsMm supports A4, LETTER, LEGAL, and A5 in portrait and landscape
  const a4Portrait = getPaperDimensionsMm({ paperSize: 'A4', orientation: 'portrait' });
  assert.equal(a4Portrait.widthMm, 210);
  assert.equal(a4Portrait.heightMm, 297);

  const letterLandscape = getPaperDimensionsMm({ paperSize: 'LETTER', orientation: 'landscape' });
  assert.equal(Math.round(letterLandscape.widthMm), 279);
  assert.equal(Math.round(letterLandscape.heightMm), 216);

  const legalPortrait = getPaperDimensionsMm({ paperSize: 'LEGAL', orientation: 'portrait' });
  assert.equal(Math.round(legalPortrait.widthMm), 216);
  assert.equal(Math.round(legalPortrait.heightMm), 356);

  const a5Portrait = getPaperDimensionsMm({ paperSize: 'A5', orientation: 'portrait' });
  assert.equal(a5Portrait.widthMm, 148);
  assert.equal(a5Portrait.heightMm, 210);

  // 3. createCustomGridTableBlock creates an R×C 2-line bordered Word table
  const gridTable = createCustomGridTableBlock({
    rows: 4,
    cols: 3,
    page: 1,
    placement: 'beforeStudentTable',
  });
  assert.equal(gridTable.kind, 'table');
  assert.equal(gridTable.borderStyle, 'double');
  assert.equal(gridTable.tableRows?.length, 4);
  assert.equal(gridTable.tableRows?.[0].cells.length, 3);

  // 4. Per-subject live data chips and Class Rank resolve in buildMailMergeTokenMap
  const tokenMap = buildMailMergeTokenMap({
    result: mockStudentResult,
    examId: 'PT-1',
    examInfo: SVA_EXAM_INFO,
  });
  assert.equal(tokenMap['{{Subject_English_Obtained}}'], '24');
  assert.equal(tokenMap['{{Subject_English_Grade}}'], 'A1');
  assert.equal(tokenMap['{{Subject_Maths_Obtained}}'], '25');
  assert.equal(tokenMap['{{Subject_1_Name}}'], 'English');
  assert.equal(tokenMap['{{Subject_1_Obtained}}'], '24');
  assert.ok(tokenMap['{{Class_Rank}}'].length > 0);

  // 5. Hybrid free-drag block + flow table sanitize and render to LETTER PDF accurately
  const hybridTemplate = sanitizeReportCardTemplate({
    ...blankSheet,
    customBlocks: [
      {
        id: 'free-header-box',
        kind: 'banner',
        page: 1,
        placement: 'beforeStudentTable',
        layoutMode: 'free',
        xMm: 18,
        yMm: 16,
        widthPercent: 80,
        minHeightPx: 54,
        title: '{{School_Name}}',
        contentTemplate: 'Student: {{Student_Name}} | English: {{Subject_English_Obtained}}',
        alignment: 'center',
        borderStyle: 'double',
      },
      {
        ...gridTable,
        layoutMode: 'flow',
        widthPercent: 90,
      },
    ],
  });
  assert.ok(hybridTemplate);
  assert.equal(hybridTemplate?.pageSetup.paperSize, 'LETTER');
  assert.equal(hybridTemplate?.customBlocks?.[0].layoutMode, 'free');
  assert.equal(hybridTemplate?.customBlocks?.[0].xMm, 18);
  assert.equal(hybridTemplate?.customBlocks?.[0].yMm, 16);
  assert.equal(hybridTemplate?.customBlocks?.[0].widthPercent, 80);
  assert.equal(hybridTemplate?.customBlocks?.[1].layoutMode, 'flow');
  assert.equal(hybridTemplate?.customBlocks?.[1].widthPercent, 90);

  const pdfDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Blank Canvas Hybrid Design', examCode: 'PT-1' },
    mockStudentResult,
    hybridTemplate!
  );
  assert.equal(pdfDoc.getNumberOfPages(), 1);
  assert.equal(Math.round(pdfDoc.internal.pageSize.getWidth()), 216);
  assert.equal(Math.round(pdfDoc.internal.pageSize.getHeight()), 279);
});

test('Smart Table Presets, Side-by-Side 2-Column Row Layout, MS Word Table Header/Zebra Shading, Row/Col Editing, and Canvas Snap/Nudge', () => {
  assert.equal(SMART_TABLE_PRESETS.length, 7);

  // 1. Smart Subject Marks Table & Side-by-Side 48% Cards
  const marksGrid = createSmartReportCardTableBlock({ presetId: 'subject-marks-grid' });
  assert.equal(marksGrid.kind, 'table');
  assert.equal(marksGrid.tableHeaderShading, '#EFF6FF');
  assert.equal(marksGrid.tableZebraColor, '#F8FAFC');
  assert.equal(marksGrid.tableRows?.length, 8);
  assert.equal(marksGrid.tableRows?.[1].cells[2], '{{Subject_English_Obtained}}');

  const attCard = createSmartReportCardTableBlock({ presetId: 'attendance-health-card' });
  const houseCard = createSmartReportCardTableBlock({ presetId: 'house-merit-card' });
  assert.equal(attCard.blockAlign, 'inline-row');
  assert.equal(attCard.widthPercent, 48);
  assert.equal(houseCard.blockAlign, 'inline-row');
  assert.equal(houseCard.widthPercent, 48);

  // 2. Row & Column manipulation helpers
  let editedTable = insertTableRowAt(marksGrid, 1, 'below');
  assert.equal(editedTable.tableRows?.length, 9);
  editedTable = moveTableRow(editedTable, 2, 'up');
  assert.equal(editedTable.tableRows?.[1].cells[0], '');
  editedTable = deleteTableRowAt(editedTable, 1);
  assert.equal(editedTable.tableRows?.length, 8);
  editedTable = insertTableColumnAt(editedTable, 1, 'right');
  assert.equal(editedTable.tableRows?.[0].cells.length, 5);
  editedTable = deleteTableColumnAt(editedTable, 2);
  assert.equal(editedTable.tableRows?.[0].cells.length, 4);

  // 3. Canvas 1-Click Page Snap & 1mm Nudge
  const pageSetup = {
    paperSize: 'A4' as const,
    orientation: 'portrait' as const,
    margins: { topMm: 12, rightMm: 15, bottomMm: 16, leftMm: 15 },
  };
  const freeBox = {
    ...attCard,
    layoutMode: 'free' as const,
    widthPercent: 50,
    xMm: 20,
    yMm: 30,
  };
  const centeredBox = alignCustomBlockOnPage(freeBox, 'center', pageSetup);
  // A4 width 210mm, content width 180mm, 50% width = 90mm -> center X = (210 - 90)/2 = 60mm
  assert.equal(centeredBox.xMm, 60);

  const nudgedBox = nudgeCustomBlockMm(centeredBox, 3.5, -2, pageSetup);
  assert.equal(nudgedBox.xMm, 63.5);
  assert.equal(nudgedBox.yMm, 28);

  // 4. Sanitization & PDF rendering of side-by-side inline-row blocks + header/zebra shading
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  const sanitized = sanitizeReportCardTemplate({
    ...blank,
    customBlocks: [marksGrid, attCard, houseCard],
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.customBlocks?.[0].tableHeaderShading, '#EFF6FF');
  assert.equal(sanitized?.customBlocks?.[0].tableZebraColor, '#F8FAFC');
  assert.equal(sanitized?.customBlocks?.[1].blockAlign, 'inline-row');
  assert.equal(sanitized?.customBlocks?.[2].blockAlign, 'inline-row');

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Smart Tables & Side-by-Side Layout', examCode: 'PT-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(doc.getNumberOfPages(), 1);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('100%-Editable Scratch Blueprints, Word Table Column Width Proportions, Totals Row Highlight, and PDF export', () => {
  assert.equal(SCRATCH_BLUEPRINT_PRESETS.length, 3);

  // 1. computeTableColumnWidthPercents distributes percentages accurately
  assert.deepEqual(computeTableColumnWidthPercents(4, 'equal'), [25, 25, 25, 25]);
  assert.deepEqual(computeTableColumnWidthPercents(2, 'label-value'), [34, 66]);
  assert.deepEqual(computeTableColumnWidthPercents(4, 'profile-4col'), [20, 30, 20, 30]);
  const subjectWide4 = computeTableColumnWidthPercents(4, 'subject-wide');
  assert.equal(subjectWide4[0], 38);
  assert.equal(Math.round(subjectWide4.reduce((a, b) => a + b, 0)), 100);

  // 2. assembleEditableScratchBlueprint produces 100%-editable custom blocks on a clean blank sheet
  for (const preset of SCRATCH_BLUEPRINT_PRESETS) {
    const blueprintTpl = assembleEditableScratchBlueprint({
      blueprintId: preset.id,
      paperSize: 'A4',
      orientation: 'portrait',
    });
    assert.equal(blueprintTpl.schoolHeader.visible, false);
    assert.equal(blueprintTpl.titleBlock.visible, false);
    assert.equal(blueprintTpl.studentTable.visible, false);
    assert.equal(blueprintTpl.subjectsTable.visible, false);
    assert.ok((blueprintTpl.customBlocks?.length ?? 0) >= 3);

    const sanitized = sanitizeReportCardTemplate(blueprintTpl);
    assert.ok(sanitized);
    const bannerBlock = sanitized?.customBlocks?.find((b) => b.kind === 'banner');
    assert.ok(bannerBlock);
    assert.equal(bannerBlock?.showBannerLogo, true);

    const marksTable = sanitized?.customBlocks?.find(
      (b) => b.kind === 'table' && b.tableColumnRatioPreset === 'subject-wide'
    );
    assert.ok(marksTable);
    assert.equal(marksTable?.highlightLastRow, true);

    const pdf = generateSingleReportCardPDF(
      { ...SVA_EXAM_INFO, examName: `Scratch Blueprint ${preset.id}`, examCode: 'PT-1' },
      mockStudentResult,
      sanitized!
    );
    assert.equal(pdf.getNumberOfPages(), 1);
    assert.ok(pdf.output('arraybuffer').byteLength > 2000);
  }
});

test('Exam Subject Table Sync, Excel TSV Paste into Custom Tables, 3-Column Row Layout, Format Painter, and Layer Lock', () => {
  // 1. populateCustomTableWithExamSubjects populates rows for all exam subjects + TOTAL row
  const baseTable = createCustomGridTableBlock({ rows: 2, cols: 2 });
  const customExam: ExamConfig = {
    id: 'SA-1',
    name: 'SA-1',
    code: 'SA-1',
    totalFormula: 'SUM',
    subjects: [
      { name: 'English', maxMarks: 100, passMarks: 33 },
      { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
      { name: 'Science', maxMarks: 100, passMarks: 33 },
      { name: 'Computer Science', maxMarks: 100, passMarks: 33 },
    ],
  };
  const syncedTable = populateCustomTableWithExamSubjects(baseTable, customExam);
  // 1 header row + 4 subject rows + 1 total row = 6 rows
  assert.equal(syncedTable.tableRows?.length, 6);
  assert.equal(syncedTable.tableColumnRatioPreset, 'subject-wide');
  assert.equal(syncedTable.highlightLastRow, true);
  assert.equal(syncedTable.tableRows?.[1].cells[0], 'English');
  assert.equal(syncedTable.tableRows?.[1].cells[2], '{{Subject_1_Obtained}}');
  assert.equal(syncedTable.tableRows?.[4].cells[0], 'Computer Science');
  assert.equal(syncedTable.tableRows?.[5].cells[0], 'TOTAL / OVERALL');

  // 2. applyTsvPasteToCustomTableBlock expands and fills cells starting at (rowIdx, colIdx)
  const smallGrid = createCustomGridTableBlock({ rows: 2, cols: 2 });
  const pastedGrid = applyTsvPasteToCustomTableBlock(
    smallGrid,
    1,
    1,
    'Physics\t95\tA1\nChemistry\t88\tA2'
  );
  // Started at row 1, col 1 with 2 rows x 3 cols -> expands to 3 rows x 4 cols
  assert.equal(pastedGrid.tableRows?.length, 3);
  assert.equal(pastedGrid.tableRows?.[0].cells.length, 4);
  assert.equal(pastedGrid.tableRows?.[1].cells[1], 'Physics');
  assert.equal(pastedGrid.tableRows?.[1].cells[2], '95');
  assert.equal(pastedGrid.tableRows?.[1].cells[3], 'A1');
  assert.equal(pastedGrid.tableRows?.[2].cells[1], 'Chemistry');
  assert.equal(pastedGrid.tableRows?.[2].cells[3], 'A2');

  // 3. Format Painter (extractCustomBlockStyle & applyCustomBlockStyle)
  const styledSource = {
    ...syncedTable,
    fontFamily: "'Georgia', serif",
    fontSizePx: 15,
    textColor: '#1E3A8A',
    tableHeaderShading: '#FEF3C7',
    tableHeaderTextColor: '#92400E',
    tableZebraColor: '#FFFBEB',
    locked: true,
  };
  const clip = extractCustomBlockStyle(styledSource);
  const paintedTarget = applyCustomBlockStyle(pastedGrid, clip);
  assert.equal(paintedTarget.fontFamily, "'Georgia', serif");
  assert.equal(paintedTarget.fontSizePx, 15);
  assert.equal(paintedTarget.tableHeaderShading, '#FEF3C7');
  assert.equal(paintedTarget.tableZebraColor, '#FFFBEB');

  // 4. 3-Column inline-3col row layout & locked block sanitization + PDF export
  const col1 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), blockAlign: 'inline-3col' as const, widthPercent: 32, locked: true };
  const col2 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), blockAlign: 'inline-3col' as const, widthPercent: 32 };
  const col3 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), blockAlign: 'inline-3col' as const, widthPercent: 32 };

  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  const sanitized = sanitizeReportCardTemplate({
    ...blank,
    customBlocks: [col1, col2, col3],
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.customBlocks?.[0].blockAlign, 'inline-3col');
  assert.equal(sanitized?.customBlocks?.[0].locked, true);
  assert.equal(sanitized?.customBlocks?.[1].blockAlign, 'inline-3col');
  assert.equal(sanitized?.customBlocks?.[2].blockAlign, 'inline-3col');

  const doc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: '3-Column Row Layout', examCode: 'PT-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(doc.getNumberOfPages(), 1);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('Positional SA Breakdown Subject Tokens, 3-Mode Exam Subject Sync, Merged Top Table Banner Row, and My Saved Blocks Library', () => {
  // 1. Positional SA Breakdown Subject Tokens ({{Subject_1_Internal}}, {{Subject_1_Exam}}, {{Subject_1_Remarks}})
  const tokenMap = buildMailMergeTokenMap({
    result: mockStudentResult,
    examId: 'SA-1',
    examInfo: SVA_EXAM_INFO,
  });
  // English has obtained=24, maxMarks=25 -> internal=Math.round(24*0.2)=5, exam=19, remark='Outstanding!'
  assert.equal(tokenMap['{{Subject_1_Internal}}'], '5');
  assert.equal(tokenMap['{{Subject_1_Exam}}'], '19');
  assert.equal(tokenMap['{{Subject_1_Remarks}}'], 'Outstanding!');
  assert.equal(tokenMap['{{Subject_15_Internal}}'], '-');

  // 2. 3-Mode populateCustomTableWithExamSubjects ('compact-4col', 'remarks-5col', 'sa-breakdown-6col')
  const baseTable = createCustomGridTableBlock({ rows: 2, cols: 2 });
  const saExam: ExamConfig = {
    id: 'SA-1',
    name: 'SA-1',
    code: 'SA-1',
    totalFormula: 'SUM',
    subjects: [
      { name: 'English', maxMarks: 100, passMarks: 33 },
      { name: 'Maths', maxMarks: 100, passMarks: 33 },
    ],
  };

  const compact4 = populateCustomTableWithExamSubjects(baseTable, saExam, 'compact-4col');
  assert.equal(compact4.tableRows?.[0].cells.length, 4);

  const remarks5 = populateCustomTableWithExamSubjects(baseTable, saExam, 'remarks-5col');
  assert.equal(remarks5.tableRows?.[0].cells.length, 5);
  assert.equal(remarks5.tableRows?.[1].cells[4], '{{Subject_1_Remarks}}');

  const saBreakdown6 = populateCustomTableWithExamSubjects(baseTable, saExam, 'sa-breakdown-6col');
  assert.equal(saBreakdown6.tableRows?.[0].cells.length, 6);
  assert.equal(saBreakdown6.tableRows?.[1].cells[1], '{{Subject_1_Internal}}');
  assert.equal(saBreakdown6.tableRows?.[1].cells[2], '{{Subject_1_Exam}}');
  assert.equal(saBreakdown6.tableRows?.[1].cells[3], '{{Subject_1_Obtained}} / {{Subject_1_Max}}');

  // 3. toggleTableMergedTopBannerRow & PDF rendering of firstRowMergedBanner
  const withBannerRow = toggleTableMergedTopBannerRow(
    saBreakdown6,
    'PART I: SCHOLASTIC PERFORMANCE ({{Exam_Heading}})'
  );
  assert.equal(withBannerRow.firstRowMergedBanner, true);
  assert.equal(withBannerRow.tableRows?.length, (saBreakdown6.tableRows?.length || 0) + 1);
  assert.equal(
    withBannerRow.tableRows?.[0].cells[0],
    'PART I: SCHOLASTIC PERFORMANCE ({{Exam_Heading}})'
  );

  // Syncing while firstRowMergedBanner is active preserves the merged top row and matches column count
  const resyncedWithBanner = populateCustomTableWithExamSubjects(
    withBannerRow,
    saExam,
    'remarks-5col'
  );
  assert.equal(resyncedWithBanner.firstRowMergedBanner, true);
  assert.equal(resyncedWithBanner.tableRows?.[0].cells.length, 5);
  assert.equal(resyncedWithBanner.tableRows?.[1].cells.length, 5);

  // Toggling off removes Row 0 banner
  const toggledOff = toggleTableMergedTopBannerRow(withBannerRow);
  assert.equal(toggledOff.firstRowMergedBanner, false);
  assert.equal(toggledOff.tableRows?.length, saBreakdown6.tableRows?.length);

  // 4. Reusable "My Saved Blocks" library helpers
  let savedList = upsertSavedCustomBlock([], withBannerRow, 'CBSE SA-1 Merged Marks Grid');
  assert.equal(savedList.length, 1);
  assert.equal(savedList[0].label, 'CBSE SA-1 Merged Marks Grid');
  assert.equal(savedList[0].block.firstRowMergedBanner, true);

  const roundTripSaved = parseSavedCustomBlocks(JSON.stringify(savedList));
  assert.equal(roundTripSaved.length, 1);

  const instantiated = instantiateSavedCustomBlock(roundTripSaved[0]);
  assert.notEqual(instantiated.id, withBannerRow.id);
  assert.equal(instantiated.firstRowMergedBanner, true);
  assert.equal(instantiated.tableRows?.length, withBannerRow.tableRows?.length);

  savedList = deleteSavedCustomBlock(savedList, roundTripSaved[0].id);
  assert.equal(savedList.length, 0);

  // 5. Verify PDF export with firstRowMergedBanner table
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  const sanitized = sanitizeReportCardTemplate({
    ...blank,
    customBlocks: [withBannerRow],
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.customBlocks?.[0].firstRowMergedBanner, true);

  const pdfDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'SA-1 Merged Banner Table', examCode: 'SA-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(pdfDoc.getNumberOfPages(), 1);
  assert.ok(pdfDoc.output('arraybuffer').byteLength > 2000);
});

test('Per-Cell Word Table Styling, Canva Rounded Cards & Border Colors, Z-Index Layer Stacking, Page Frame Color, and Free-Block Preflight Snap', () => {
  // 1. Per-cell Word table styling helpers
  let grid = createCustomGridTableBlock({ rows: 3, cols: 3 });
  grid = updateCustomTableCellStyle(grid, 1, 2, {
    bold: true,
    align: 'right',
    bgColor: '#FEF9C3',
    textColor: '#1E3A8A',
  });
  assert.equal(grid.cellStyles?.['1:2']?.bold, true);
  assert.equal(grid.cellStyles?.['1:2']?.align, 'right');
  assert.equal(grid.cellStyles?.['1:2']?.bgColor, '#FEF9C3');

  const clearedGrid = clearCustomTableCellStyles(grid);
  assert.equal(clearedGrid.cellStyles, undefined);

  // 2. Z-Index layer stacking (bringCustomBlockForward / sendCustomBlockBackward)
  const cardA = {
    ...createCustomGridTableBlock({ rows: 2, cols: 2 }),
    id: 'blk-a',
    kind: 'banner' as const,
    title: 'MERIT ACHIEVEMENT',
    contentTemplate: '{{Student_Name}} · {{Percentage}}%',
    borderStyle: 'thick' as const,
    borderColor: '#1E3A8A',
    borderRadiusPx: 12,
    shadow: 'md' as const,
    backgroundColor: '#EFF6FF',
    layoutMode: 'free' as const,
    xMm: 2, // intentionally out of bounds (< 4mm)
    yMm: 2,
    widthPercent: 55,
    zIndex: 10,
  };
  const cardB = {
    ...grid,
    id: 'blk-b',
    borderColor: '#92400E',
    zIndex: 12,
  };

  const brought = bringCustomBlockForward([cardA, cardB], 'blk-a');
  assert.ok((brought.find((b) => b.id === 'blk-a')?.zIndex ?? 0) > 12);
  const sentBack = sendCustomBlockBackward(brought, 'blk-a');
  assert.ok((sentBack.find((b) => b.id === 'blk-a')?.zIndex ?? 99) < 12);

  // 3. Format Painter copies borderColor, borderRadiusPx, shadow
  const clip = extractCustomBlockStyle(cardA);
  const painted = applyCustomBlockStyle(cardB, clip);
  assert.equal(painted.borderColor, '#1E3A8A');
  assert.equal(painted.borderRadiusPx, 12);
  assert.equal(painted.shadow, 'md');

  // 4. Print preflight catches out-of-bounds free-drag blocks and snapFreeBlocksWithinPageMargins fixes them
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  blank.pageSetup.pageBorderStyle = 'double';
  blank.pageSetup.pageBorderColor = '#92400E';
  blank.customBlocks = [cardA, cardB];

  const preflightBefore = analyzeTemplatePrintReadiness(blank, 6);
  assert.equal(preflightBefore.status, 'overflow');
  assert.ok(preflightBefore.suggestions.some((s) => s.includes('Snap Inside Margins')));

  const snapped = snapFreeBlocksWithinPageMargins(blank);
  const snappedCardA = snapped.customBlocks?.find((b) => b.id === 'blk-a');
  assert.ok((snappedCardA?.xMm ?? 0) >= blank.pageSetup.margins.leftMm);
  assert.ok((snappedCardA?.yMm ?? 0) >= blank.pageSetup.margins.topMm);

  const preflightAfter = analyzeTemplatePrintReadiness(snapped, 6);
  assert.equal(preflightAfter.status, 'optimal');

  // 5. Sanitization & PDF export preserve pageBorderColor, rounded card, colored borders, zIndex, and cellStyles
  const sanitized = sanitizeReportCardTemplate(snapped);
  assert.ok(sanitized);
  assert.equal(sanitized?.pageSetup.pageBorderColor, '#92400E');
  assert.equal(sanitized?.customBlocks?.[0].borderRadiusPx, 12);
  assert.equal(sanitized?.customBlocks?.[0].borderColor, '#1E3A8A');
  assert.equal(sanitized?.customBlocks?.[1].cellStyles?.['1:2']?.bgColor, '#FEF9C3');

  const pdfDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Enterprise Canva + Word Studio', examCode: 'SA-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(pdfDoc.getNumberOfPages(), 1);
  assert.ok(pdfDoc.output('arraybuffer').byteLength > 2000);
});

test('Modular Photo & QR Custom Blocks, Drag-Reorder Layers, Caret-Aware Chip Splicing, Design Mode Pill Segments, and 1:1 PDF Export', () => {
  // 1. Caret-aware token splicing
  const midSplice = spliceTokenIntoText('Awarded to of Class 9.', '{{Student_Name}}', 10, 10);
  assert.equal(midSplice.nextText, 'Awarded to {{Student_Name}} of Class 9.');
  assert.ok(midSplice.nextCaret > 10);

  const selectionReplace = spliceTokenIntoText('Student: PLACEHOLDER (Pass)', '{{Student_Name}}', 9, 20);
  assert.equal(selectionReplace.nextText, 'Student: {{Student_Name}} (Pass)');

  const appendFallback = spliceTokenIntoText('Total Marks:', '{{Total_Marks}}');
  assert.equal(appendFallback.nextText, 'Total Marks: {{Total_Marks}}');

  // 2. Design Mode visual chip segmentizer
  const segments = tokenizeMailMergeSegments('Name: {{Student_Name}} ({{House}} House)');
  assert.equal(segments.length, 5);
  assert.deepEqual(segments[0], { type: 'text', value: 'Name: ' });
  assert.deepEqual(segments[1], {
    type: 'token',
    value: '{{Student_Name}}',
    label: 'Student Name',
  });
  assert.deepEqual(segments[3], {
    type: 'token',
    value: '{{House}}',
    label: 'House',
  });

  // 3. Drag-and-drop layer reordering
  const b1 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), id: 'layer-1' };
  const b2 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), id: 'layer-2' };
  const b3 = { ...createCustomGridTableBlock({ rows: 2, cols: 2 }), id: 'layer-3' };
  const reordered = reorderCustomBlocksByIndex([b1, b2, b3], 0, 2);
  assert.deepEqual(
    reordered.map((b) => b.id),
    ['layer-2', 'layer-3', 'layer-1']
  );
  // Out-of-bounds is a safe no-op
  assert.deepEqual(
    reorderCustomBlocksByIndex([b1, b2], 0, 9).map((b) => b.id),
    ['layer-1', 'layer-2']
  );

  // 4. Modular photo & qr custom blocks survive sanitization & render cleanly in 1:1 PDF
  const sampleTinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  blank.customBlocks = [
    {
      id: 'blk-photo-1',
      kind: 'photo',
      page: 1,
      placement: 'beforeStudentTable',
      title: '{{Student_Name}}',
      contentTemplate: '',
      borderStyle: 'single',
      borderColor: '#1E293B',
      borderRadiusPx: 6,
      alignment: 'center',
      backgroundColor: '#F8FAFC',
      imageHeightPx: 96,
      widthPercent: 28,
      layoutMode: 'free',
      xMm: 156,
      yMm: 18,
    },
    {
      id: 'blk-qr-1',
      kind: 'qr',
      page: 1,
      placement: 'afterRemarksTable',
      title: 'Verify · {{Verification_Code}}',
      contentTemplate: '',
      borderStyle: 'single',
      borderColor: '#64748B',
      borderRadiusPx: 6,
      alignment: 'center',
      backgroundColor: '#FFFFFF',
      imageHeightPx: 72,
      widthPercent: 28,
      layoutMode: 'flow',
    },
  ];

  const sanitized = sanitizeReportCardTemplate(blank);
  assert.ok(sanitized);
  assert.equal(sanitized?.customBlocks?.[0].kind, 'photo');
  assert.equal(sanitized?.customBlocks?.[1].kind, 'qr');

  const pdfDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'Blank Canvas Photo + QR Blocks', examCode: 'SA-1' },
    { ...mockStudentResult, student: { ...mockStudentResult.student, photoUrl: sampleTinyPng } },
    sanitized!
  );
  assert.equal(pdfDoc.getNumberOfPages(), 1);
  assert.ok(pdfDoc.output('arraybuffer').byteLength > 2000);
});

test('MS Word + Canva Pro Formatting Ribbon: Text Case, Bullet/Numbered Lists, Canva Shapes, Extended Format Painter, and 1:1 PDF Export', () => {
  // 1. Change Case (applyWordTextTransform)
  assert.equal(applyWordTextTransform('Saraswati Vidya Academy', 'uppercase'), 'SARASWATI VIDYA ACADEMY');
  assert.equal(applyWordTextTransform('SARASWATI VIDYA', 'lowercase'), 'saraswati vidya');
  assert.equal(applyWordTextTransform('sinhagad house captain', 'capitalize'), 'Sinhagad House Captain');
  assert.equal(applyWordTextTransform('Original Case', 'none'), 'Original Case');

  // 2. Bullet & Numbered Lists (formatWordListLines)
  const rawNotes = 'Punctual and disciplined\nActive in Sinhagad House\n\nExcellent English marks';
  assert.deepEqual(formatWordListLines(rawNotes, 'disc'), [
    '• Punctual and disciplined',
    '• Active in Sinhagad House',
    '',
    '• Excellent English marks',
  ]);
  assert.deepEqual(formatWordListLines(rawNotes, 'decimal'), [
    '1. Punctual and disciplined',
    '2. Active in Sinhagad House',
    '',
    '3. Excellent English marks',
  ]);
  assert.deepEqual(formatWordListLines('Line A\nLine B', 'none'), ['Line A', 'Line B']);

  // 3. All 6 Canva Shapes (createCanvaShapeBlock)
  const shapes = (
    ['rectangle', 'rounded', 'pill', 'circle', 'ribbon', 'accent-bar'] as const
  ).map((shapeType) => createCanvaShapeBlock(shapeType, { page: 1 }));
  assert.equal(shapes.length, 6);
  for (const s of shapes) {
    assert.equal(s.kind, 'shape');
  }
  assert.equal(shapes[0].layoutMode, 'free');
  assert.equal(shapes[2].borderRadiusPx, 999);
  assert.equal(shapes[3].shapeType, 'circle');
  assert.equal(shapes[3].layoutMode, 'free');
  assert.equal(shapes[4].shapeType, 'ribbon');
  assert.equal(shapes[5].shapeType, 'accent-bar');

  // 4. Extended Format Painter copies strikethrough, textTransform, lineHeight, letterSpacingPx, opacity, borderWidthPx, listStyle, justify alignment
  const styledBlock = {
    ...shapes[1],
    fontFamily: "'Montserrat', sans-serif",
    fontSizePx: 16,
    bold: true,
    italic: true,
    underline: true,
    strikethrough: true,
    textTransform: 'uppercase' as const,
    alignment: 'justify' as const,
    lineHeight: 1.75,
    letterSpacingPx: 2,
    opacity: 0.75,
    borderWidthPx: 4,
    listStyle: 'decimal' as const,
  };
  const clip = extractCustomBlockStyle(styledBlock);
  const targetTextBlock = {
    id: 'blk-target-notes',
    kind: 'text' as const,
    page: 1 as const,
    placement: 'afterRemarksTable' as const,
    title: 'Teacher Observations',
    contentTemplate: 'Regular attendance\nStrong analytical skills',
  };
  const painted = applyCustomBlockStyle(targetTextBlock, clip);
  assert.equal(painted.strikethrough, true);
  assert.equal(painted.textTransform, 'uppercase');
  assert.equal(painted.alignment, 'justify');
  assert.equal(painted.lineHeight, 1.75);
  assert.equal(painted.letterSpacingPx, 2);
  assert.equal(painted.opacity, 0.75);
  assert.equal(painted.borderWidthPx, 4);
  assert.equal(painted.listStyle, 'decimal');

  // 5. Sanitization preserves all new properties and clamps out-of-range values
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  const sanitized = sanitizeReportCardTemplate({
    ...blank,
    customBlocks: [
      ...shapes,
      {
        ...painted,
        rotationDeg: 15,
        opacity: 2, // clamps to 1
        borderWidthPx: 20, // clamps to 8
      },
    ],
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.customBlocks?.length, 7);
  const sanitizedText = sanitized?.customBlocks?.[6];
  assert.equal(sanitizedText?.alignment, 'justify');
  assert.equal(sanitizedText?.strikethrough, true);
  assert.equal(sanitizedText?.textTransform, 'uppercase');
  assert.equal(sanitizedText?.listStyle, 'decimal');
  assert.equal(sanitizedText?.rotationDeg, 15);
  assert.equal(sanitizedText?.opacity, 1);
  assert.equal(sanitizedText?.borderWidthPx, 8);

  // 6. 1:1 PDF Export with all 6 Canva shapes + bullet/numbered text + transformed case succeeds cleanly
  const pdfDoc = generateSingleReportCardPDF(
    { ...SVA_EXAM_INFO, examName: 'MS Word + Canva Pro Shapes & Styling', examCode: 'SA-1' },
    mockStudentResult,
    sanitized!
  );
  assert.equal(pdfDoc.getNumberOfPages(), 1);
  assert.ok(pdfDoc.output('arraybuffer').byteLength > 2500);
});

test('MS Word Rulers: margin-zero origin numbering in cm & inches and 0..60mm margin sanitization', async () => {
  const { buildWordRulerTicks, formatRulerMeasurement } = await import('./studio-pro-engine');

  // A4 width 210mm, left margin 25mm, right margin 25mm -> printable 160mm (16cm)
  const cmTicks = buildWordRulerTicks(210, 25, 25, 'cm');
  const majorCm = cmTicks.filter((t) => t.kind === 'major');
  // Left margin ticks count outward from margin origin (25mm): 15mm -> "1", 5mm -> "2"
  assert.ok(majorCm.some((t) => t.posMm === 15 && t.label === '1' && t.inMargin === true));
  assert.ok(majorCm.some((t) => t.posMm === 5 && t.label === '2' && t.inMargin === true));
  // Printable track ticks count rightward from 25mm: 35mm -> "1", 45mm -> "2", ..., 175mm -> "15"
  assert.ok(majorCm.some((t) => t.posMm === 35 && t.label === '1' && t.inMargin === false));
  assert.ok(majorCm.some((t) => t.posMm === 175 && t.label === '15' && t.inMargin === false));
  // Right margin continues numbering past 185mm
  assert.ok(majorCm.some((t) => t.posMm === 195 && t.label === '17' && t.inMargin === true));
  // Quarter dots (2.5mm) and half ticks (5mm) exist
  assert.ok(cmTicks.some((t) => t.kind === 'half'));
  assert.ok(cmTicks.some((t) => t.kind === 'quarter'));

  // Inch mode
  const inTicks = buildWordRulerTicks(210, 25.4, 25.4, 'in');
  const majorIn = inTicks.filter((t) => t.kind === 'major');
  assert.ok(majorIn.some((t) => Math.abs(t.posMm - 50.8) < 0.05 && t.label === '1'));
  assert.equal(formatRulerMeasurement(25.4, 'in'), '1.00 in');
  assert.equal(formatRulerMeasurement(15, 'cm'), '1.5 cm');

  // Sanitization allows 0mm edge-to-edge margins and up to 60mm wide margins
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  blank.pageSetup.margins = { topMm: 0, rightMm: 0, bottomMm: 50, leftMm: 0 };
  const sanitized = sanitizeReportCardTemplate(blank);
  assert.equal(sanitized?.pageSetup.margins.leftMm, 0);
  assert.equal(sanitized?.pageSetup.margins.rightMm, 0);
  assert.equal(sanitized?.pageSetup.margins.bottomMm, 50);
});

test('Full-Page-Width Side-Handle Resizing: free-mode e/w handles & flow-mode bleed up to full paper width', async () => {
  const { computeResizedBlockGeometry } = await import('./studio-pro-engine');

  // 1. Free-mode textbox at x=24mm, width=40% (84mm) -> drag right handle ('e') all the way to right paper edge (210mm)
  const scale = 794 / 210; // ~3.78 px/mm
  const freeRight = computeResizedBlockGeometry({
    mode: 'e',
    layoutMode: 'free',
    startXMm: 24,
    startYMm: 40,
    startWidthPct: 40,
    startMinHeightPx: 60,
    dxPx: 120 * scale, // pull +120mm right
    dyPx: 0,
    scalePxPerMmX: scale,
    scalePxPerMmY: scale,
    paperWidthMm: 210,
    paperHeightMm: 297,
    leftMarginMm: 15,
    rightMarginMm: 15,
  });
  assert.equal(freeRight.xMm, 24);
  assert.equal(Math.round(freeRight.widthMm), 186); // 210 - 24 = 186mm right to edge!
  assert.ok(freeRight.widthPercent > 88);

  // 2. Now drag left handle ('w') all the way to left edge (0mm) -> spans full 210mm (100% of page width!)
  const freeLeft = computeResizedBlockGeometry({
    mode: 'w',
    layoutMode: 'free',
    startXMm: 24,
    startYMm: 40,
    startWidthPct: freeRight.widthPercent,
    startMinHeightPx: 60,
    dxPx: -30 * scale, // pull past 0mm
    dyPx: 0,
    scalePxPerMmX: scale,
    scalePxPerMmY: scale,
    paperWidthMm: 210,
    paperHeightMm: 297,
    leftMarginMm: 15,
    rightMarginMm: 15,
  });
  assert.equal(freeLeft.xMm, 0);
  assert.equal(freeLeft.widthPercent, 100);
  assert.equal(freeLeft.widthMm, 210);

  // 3. Flow-mode inline-row table (48%) dragged right past printable width expands cleanly to full paper bleed (210mm)
  const flowFull = computeResizedBlockGeometry({
    mode: 'e',
    layoutMode: 'flow',
    blockAlign: 'inline-row',
    startXMm: 15,
    startYMm: 40,
    startWidthPct: 48,
    startMinHeightPx: 80,
    dxPx: 200 * scale,
    dyPx: 0,
    scalePxPerMmX: scale,
    scalePxPerMmY: scale,
    paperWidthMm: 210,
    paperHeightMm: 297,
    leftMarginMm: 15,
    rightMarginMm: 15,
  });
  assert.equal(flowFull.shouldClearInlineColumn, true);
  assert.ok(flowFull.widthPercent > 115); // 210 / 180 = 116.7% = full 210mm edge-to-edge!
  assert.equal(Math.round(flowFull.widthMm), 210);

  // 4. Sanitization preserves flow bleed widthPercent (>100 up to 150)
  const blank = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  blank.customBlocks = [
    {
      id: 'blk-bleed',
      kind: 'table',
      page: 1,
      placement: 'beforeStudentTable',
      layoutMode: 'flow',
      widthPercent: 116.7,
    },
  ];
  const sanitized = sanitizeReportCardTemplate(blank);
  assert.equal(sanitized?.customBlocks?.[0].widthPercent, 116.7);
});

test('Track 1: sanitizeReportCardTemplate preserves & clamps School Logo and draggable Student Photo Box fields', () => {
  const base = createTrueBlankCanvasTemplate({ paperSize: 'A4', orientation: 'portrait' });
  const mutated = {
    ...base,
    schoolHeader: {
      ...base.schoolHeader,
      showLogo: true,
      logoXMm: 88.5,
      logoYMm: 14,
      logoSizePx: 140,
      logoRotationDeg: 15,
      logoOpacity: 0.75,
      logoLocked: true,
      showStudentPhotoBox: true,
      studentPhotoXMm: 162.5,
      studentPhotoYMm: 14,
      studentPhotoWidthPx: 84,
      studentPhotoHeightPx: 102,
      studentPhotoShape: 'rounded' as const,
      studentPhotoBorderColor: '#185ABD',
      studentPhotoBorderWidthPx: 2,
      studentPhotoRotationDeg: -5,
      studentPhotoLocked: true,
      studentPhotoFit: 'contain' as const,
    },
  };

  const sanitized = sanitizeReportCardTemplate(mutated);
  assert.ok(sanitized);
  assert.equal(sanitized.schoolHeader.logoXMm, 88.5);
  assert.equal(sanitized.schoolHeader.logoYMm, 14);
  assert.equal(sanitized.schoolHeader.logoSizePx, 140);
  assert.equal(sanitized.schoolHeader.logoRotationDeg, 15);
  assert.equal(sanitized.schoolHeader.logoOpacity, 0.75);
  assert.equal(sanitized.schoolHeader.logoLocked, true);

  assert.equal(sanitized.schoolHeader.studentPhotoXMm, 162.5);
  assert.equal(sanitized.schoolHeader.studentPhotoYMm, 14);
  assert.equal(sanitized.schoolHeader.studentPhotoWidthPx, 84);
  assert.equal(sanitized.schoolHeader.studentPhotoHeightPx, 102);
  assert.equal(sanitized.schoolHeader.studentPhotoShape, 'rounded');
  assert.equal(sanitized.schoolHeader.studentPhotoBorderColor, '#185ABD');
  assert.equal(sanitized.schoolHeader.studentPhotoBorderWidthPx, 2);
  assert.equal(sanitized.schoolHeader.studentPhotoRotationDeg, -5);
  assert.equal(sanitized.schoolHeader.studentPhotoLocked, true);
  assert.equal(sanitized.schoolHeader.studentPhotoFit, 'contain');

  const extreme = sanitizeReportCardTemplate({
    ...mutated,
    schoolHeader: {
      ...mutated.schoolHeader,
      logoOpacity: 99,
      studentPhotoWidthPx: 9999,
      studentPhotoHeightPx: 4,
      studentPhotoShape: 'triangle' as unknown as 'rect',
    },
  });
  assert.ok(extreme);
  assert.equal(extreme.schoolHeader.logoOpacity, 1);
  assert.equal(extreme.schoolHeader.studentPhotoWidthPx, 240);
  assert.equal(extreme.schoolHeader.studentPhotoHeightPx, 36);
  assert.equal(extreme.schoolHeader.studentPhotoShape, undefined);
});




