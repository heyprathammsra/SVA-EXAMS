import {
  createOfficialSvaReportCardTemplate,
  resolveMailMergeText,
  type ReportCardTemplateConfig,
  type WordBorderStyle,
  type WordCustomElementBlock,
} from './report-card-template';
import type { ComputedStudentResult } from './report-card-types';
import { resolveMailMergeRichHtml } from './studio-pro-engine';

// ============================================================================
// 1. 6 Classic Microsoft Word WordArt Gallery Presets
// ============================================================================

export interface WordArtStylePreset {
  id: string;
  label: string;
  sampleText: string;
  fontFamily: string;
  fontSizePx: number;
  textColor: string;
  backgroundColor: string;
  backgroundGradient?: string;
  borderColor: string;
  borderStyle: WordBorderStyle;
  textEffect: 'shadow' | 'lift' | 'hollow' | 'gradient' | 'splice' | 'none';
  textEffectColor: string;
  letterSpacingPx: number;
}

export const WORD_ART_STYLE_PRESETS: WordArtStylePreset[] = [
  {
    id: 'wa-classic-blue',
    label: 'Classic Blue Shadow',
    sampleText: 'ACADEMIC EXCELLENCE',
    fontFamily: 'Montserrat',
    fontSizePx: 26,
    textColor: '#185ABD',
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderStyle: 'none',
    textEffect: 'shadow',
    textEffectColor: '#93C5FD',
    letterSpacingPx: 1.5,
  },
  {
    id: 'wa-royal-gold',
    label: 'Royal Gold Crest',
    sampleText: 'CERTIFICATE OF MERIT',
    fontFamily: 'Cinzel',
    fontSizePx: 24,
    textColor: '#92400E',
    backgroundColor: '#FFFBEB',
    backgroundGradient: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
    borderColor: '#D97706',
    borderStyle: 'double',
    textEffect: 'lift',
    textEffectColor: '#B45309',
    letterSpacingPx: 2,
  },
  {
    id: 'wa-sva-navy',
    label: 'SVA Navy Ribbon',
    sampleText: 'SARASWATI VIDYA ACADEMY',
    fontFamily: 'Georgia',
    fontSizePx: 22,
    textColor: '#FFFFFF',
    backgroundColor: '#1E3A8A',
    backgroundGradient: 'linear-gradient(90deg, #1E3A8A 0%, #185ABD 100%)',
    borderColor: '#1E3A8A',
    borderStyle: 'single',
    textEffect: 'shadow',
    textEffectColor: '#0F172A',
    letterSpacingPx: 1.5,
  },
  {
    id: 'wa-crimson-grad',
    label: 'Crimson Distinction',
    sampleText: 'ANNUAL HONOURS ROLL',
    fontFamily: 'Playfair Display',
    fontSizePx: 24,
    textColor: '#991B1B',
    backgroundColor: 'transparent',
    borderColor: '#DC2626',
    borderStyle: 'single',
    textEffect: 'gradient',
    textEffectColor: '#DC2626',
    letterSpacingPx: 1,
  },
  {
    id: 'wa-emerald-outline',
    label: 'Emerald Outline',
    sampleText: 'BEST HOUSE AWARD',
    fontFamily: 'Oswald',
    fontSizePx: 26,
    textColor: '#065F46',
    backgroundColor: '#ECFDF5',
    borderColor: '#059669',
    borderStyle: 'thick',
    textEffect: 'hollow',
    textEffectColor: '#059669',
    letterSpacingPx: 2,
  },
  {
    id: 'wa-marathi-dev',
    label: 'Marathi / Hindi Display',
    sampleText: 'प्रगती पुस्तक · वार्षिक परीक्षा',
    fontFamily: 'Rozha One',
    fontSizePx: 24,
    textColor: '#7C2D12',
    backgroundColor: '#FFF7ED',
    borderColor: '#EA580C',
    borderStyle: 'double',
    textEffect: 'shadow',
    textEffectColor: '#FDBA74',
    letterSpacingPx: 0.5,
  },
];

export function createWordArtBlock(
  presetId: string,
  page: 1 | 2 = 1
): WordCustomElementBlock {
  const preset =
    WORD_ART_STYLE_PRESETS.find((p) => p.id === presetId) || WORD_ART_STYLE_PRESETS[0];
  return {
    id: `wordart-${Date.now().toString(36)}`,
    kind: 'text',
    page,
    placement: 'beforeStudentTable',
    layoutMode: 'flow',
    title: '',
    contentTemplate: preset.sampleText,
    fontFamily: preset.fontFamily,
    fontSizePx: preset.fontSizePx,
    textColor: preset.textColor,
    backgroundColor: preset.backgroundColor,
    backgroundGradient: preset.backgroundGradient,
    borderColor: preset.borderColor,
    borderStyle: preset.borderStyle,
    borderWidthPx: preset.borderStyle === 'none' ? 0 : 2,
    borderRadiusPx: 4,
    alignment: 'center',
    bold: true,
    letterSpacingPx: preset.letterSpacingPx,
    textEffect: preset.textEffect,
    textEffectColor: preset.textEffectColor,
    paddingSize: 'normal',
    shadow: preset.textEffect === 'lift' ? 'md' : 'sm',
  };
}

// ============================================================================
// 2. 6 Microsoft Word Table Design Style Presets (Contextual Table Design Tab)
// ============================================================================

export interface WordTableDesignStylePreset {
  id: string;
  label: string;
  headerShading: string;
  headerTextColor: string;
  zebraColor: string;
  borderColor: string;
  borderStyle: WordBorderStyle;
}

export const WORD_TABLE_DESIGN_STYLES: WordTableDesignStylePreset[] = [
  {
    id: 'plain-grid',
    label: 'Plain Grid',
    headerShading: '#F8FAFC',
    headerTextColor: '#0F172A',
    zebraColor: '#FFFFFF',
    borderColor: '#334155',
    borderStyle: 'single',
  },
  {
    id: 'sva-navy',
    label: 'SVA Navy',
    headerShading: '#1E3A8A',
    headerTextColor: '#FFFFFF',
    zebraColor: '#EFF6FF',
    borderColor: '#1E3A8A',
    borderStyle: 'single',
  },
  {
    id: 'word-blue',
    label: 'Word Blue',
    headerShading: '#185ABD',
    headerTextColor: '#FFFFFF',
    zebraColor: '#F0F7FF',
    borderColor: '#185ABD',
    borderStyle: 'single',
  },
  {
    id: 'emerald-scholastic',
    label: 'Emerald',
    headerShading: '#065F46',
    headerTextColor: '#FFFFFF',
    zebraColor: '#ECFDF5',
    borderColor: '#047857',
    borderStyle: 'single',
  },
  {
    id: 'maroon-classic',
    label: 'Maroon',
    headerShading: '#7F1D1D',
    headerTextColor: '#FFFFFF',
    zebraColor: '#FEF2F2',
    borderColor: '#991B1B',
    borderStyle: 'double',
  },
  {
    id: 'amber-merit',
    label: 'Amber Gold',
    headerShading: '#B45309',
    headerTextColor: '#FFFFFF',
    zebraColor: '#FFFBEB',
    borderColor: '#D97706',
    borderStyle: 'single',
  },
];

// ============================================================================
// 3. Excel / Google Sheets TSV / CSV Paste → MS Word Table Block
// ============================================================================

export function parseSpreadsheetPasteToTableBlock(
  rawText: string,
  title: string = 'Imported Spreadsheet Table',
  page: 1 | 2 = 1
): WordCustomElementBlock {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 20);

  const usesTabs = lines.some((l) => l.includes('\t'));
  const parsedRows = lines.map((line) =>
    (usesTabs ? line.split('\t') : line.split(',')).map((c) => c.trim()).slice(0, 10)
  );

  const maxCols = Math.max(2, ...parsedRows.map((r) => r.length));
  const normalizedRows =
    parsedRows.length > 0
      ? parsedRows.map((cells, idx) => ({
          id: `xl-r-${idx}-${Date.now().toString(36)}`,
          cells: Array.from({ length: maxCols }, (_, ci) => cells[ci] || ''),
        }))
      : [
          { id: 'xl-r-0', cells: ['Subject / Item', 'Max Marks', 'Obtained', 'Grade'] },
          { id: 'xl-r-1', cells: ['Mathematics', '100', '94', 'A1'] },
          { id: 'xl-r-2', cells: ['Science', '100', '91', 'A1'] },
        ];

  return {
    id: `excel-tbl-${Date.now().toString(36)}`,
    kind: 'table',
    page,
    placement: 'afterSubjectsTable',
    layoutMode: 'flow',
    title: title.trim() || 'Spreadsheet Table',
    contentTemplate: '',
    tableRows: normalizedRows,
    tableHeaderShading: '#1E3A8A',
    tableHeaderTextColor: '#FFFFFF',
    tableZebraColor: '#F8FAFC',
    borderStyle: 'single',
    borderColor: '#334155',
    borderWidthPx: 1,
    fontSizePx: 11,
    paddingSize: 'compact',
    highlightLastRow: false,
  };
}

// ============================================================================
// 4. 4 Official SVA Institutional Document Starters (File > Home & New)
// ============================================================================

export type SvaDocumentStarterId =
  | 'bilingual-marathi'
  | 'certificate'
  | 'question-paper'
  | 'parent-circular';

export const SVA_INSTITUTIONAL_STARTERS: Array<{
  id: SvaDocumentStarterId;
  title: string;
  subtitle: string;
  badge: string;
}> = [
  {
    id: 'bilingual-marathi',
    title: 'Bilingual Marathi / Hindi Report Card',
    subtitle: 'सरस्वती विद्या अकादमी · प्रगती पुस्तक (EN + मराठी)',
    badge: 'Devanagari',
  },
  {
    id: 'certificate',
    title: 'Academic Excellence Certificate',
    subtitle: 'Landscape A4 gold ornamental merit certificate',
    badge: 'Landscape',
  },
  {
    id: 'question-paper',
    title: 'Exam Question Paper',
    subtitle: 'Board-style header, instructions & Section A / B blocks',
    badge: 'Question Paper',
  },
  {
    id: 'parent-circular',
    title: 'Official Parent Circular / Notice',
    subtitle: 'SVA letterhead, Ref No., bilingual notice & Principal sign-off',
    badge: 'Circular',
  },
];

export function createSvaDocumentStarterTemplate(
  starterId: SvaDocumentStarterId
): ReportCardTemplateConfig {
  const base = createOfficialSvaReportCardTemplate({ preset: 'official-sa' });
  const suffix = Date.now().toString(36);

  if (starterId === 'bilingual-marathi') {
    return {
      ...base,
      id: `starter-marathi-${suffix}`,
      name: 'SVA Bilingual Marathi / Hindi Report Card (प्रगती पुस्तक)',
      description: 'Official English & Marathi Devanagari bilingual student progress report',
      typography: {
        ...base.typography,
        bodyFont: 'Noto Sans Devanagari',
      },
      schoolHeader: {
        ...base.schoolHeader,
        schoolName: 'SARASWATI VIDYA ACADEMY · सरस्वती विद्या अकादमी',
      },
      titleBlock: {
        ...base.titleBlock,
        reportTitle: 'STUDENT PROGRESS REPORT · विद्यार्थी प्रगती पुस्तक',
        subtitleText: 'शैक्षणिक वर्ष {{Session}} · Academic Session {{Session}}',
      },
      customBlocks: [
        {
          id: `mr-banner-${suffix}`,
          kind: 'text',
          page: 1,
          placement: 'afterRemarksTable',
          layoutMode: 'flow',
          title: 'वर्ग शिक्षक व पालक अभिप्राय (Teacher & Parent Note)',
          contentTemplate:
            'विद्यार्थ्याची शैक्षणिक प्रगती समाधानकारक असून नियमित उपस्थिती व अभ्यासातील सातत्य कौतुकास्पद आहे.\nपालकांनी सदर प्रगती पुस्तकाची पाहणी करून स्वाक्षरी करावी.',
          fontFamily: 'Noto Sans Devanagari',
          fontSizePx: 11,
          textColor: '#1E293B',
          backgroundColor: '#FFFBEB',
          borderColor: '#D97706',
          borderStyle: 'single',
          borderWidthPx: 1,
          paddingSize: 'normal',
          alignment: 'left',
          lineHeight: 1.5,
        },
      ],
    };
  }

  if (starterId === 'certificate') {
    return {
      ...base,
      id: `starter-cert-${suffix}`,
      name: 'SVA Academic Excellence Certificate',
      description: 'Landscape gold-bordered certificate of academic merit',
      pageSetup: {
        ...base.pageSetup,
        orientation: 'landscape',
        showPage2GradingAndSignatures: false,
        pageBorderPreset: 'certificate-gold',
        pageBorderColor: '#B45309',
        pageBackgroundTint: '#FFFDF7',
        margins: { topMm: 16, rightMm: 18, bottomMm: 16, leftMm: 18 },
      },
      studentTable: { ...base.studentTable, visible: false },
      subjectsTable: { ...base.subjectsTable, visible: false },
      summaryAndRemarks: {
        ...base.summaryAndRemarks,
        showSummaryTable: false,
        showRemarksTable: false,
      },
      titleBlock: {
        ...base.titleBlock,
        reportTitle: 'CERTIFICATE OF ACADEMIC EXCELLENCE',
        examHeadingTemplate: 'ANNUAL MERIT HONOURS · {{Session}}',
        subtitleText: 'Proudly Presented by Saraswati Vidya Academy',
      },
      customBlocks: [
        {
          id: `cert-body-${suffix}`,
          kind: 'text',
          page: 1,
          placement: 'beforeStudentTable',
          layoutMode: 'flow',
          title: '',
          contentTemplate:
            'This is to certify that\n\n{{Student_Name}}\n\nof {{Class_Section}} (Roll No. {{Roll_No}} · {{House}} House)\nhas achieved {{Percentage}}% ({{Grade}}) in {{Exam_Heading}} and is hereby commended for outstanding scholastic dedication and exemplary conduct.',
          fontFamily: 'Georgia',
          fontSizePx: 15,
          textColor: '#1E293B',
          backgroundColor: 'transparent',
          borderColor: 'transparent',
          borderStyle: 'none',
          borderWidthPx: 0,
          alignment: 'center',
          lineHeight: 1.75,
          paddingSize: 'spacious',
        },
        {
          id: `cert-signs-${suffix}`,
          kind: 'table',
          page: 1,
          placement: 'afterRemarksTable',
          layoutMode: 'flow',
          title: '',
          contentTemplate: '',
          tableRows: [
            {
              id: 'cs-1',
              cells: [
                '_________________________\nClass Teacher',
                'Date: {{Current_Date}}\nOfficial School Seal',
                '_________________________\nPrincipal, SVA',
              ],
            },
          ],
          tableHeaderShading: 'transparent',
          tableHeaderTextColor: '#0F172A',
          borderStyle: 'none',
          borderColor: 'transparent',
          fontSizePx: 11,
          paddingSize: 'normal',
        },
      ],
    };
  }

  if (starterId === 'question-paper') {
    return {
      ...base,
      id: `starter-qp-${suffix}`,
      name: 'SVA Official Examination Question Paper',
      description: 'Structured CBSE examination question paper with sections and marks',
      pageSetup: {
        ...base.pageSetup,
        showPage2GradingAndSignatures: false,
        showPageNumbers: true,
        headerText: 'SARASWATI VIDYA ACADEMY · EXAMINATION QUESTION PAPER',
        footerText: 'Turn Over / Please check total printed questions before answering',
      },
      studentTable: { ...base.studentTable, visible: false },
      subjectsTable: { ...base.subjectsTable, visible: false },
      summaryAndRemarks: {
        ...base.summaryAndRemarks,
        showSummaryTable: false,
        showRemarksTable: false,
      },
      titleBlock: {
        ...base.titleBlock,
        reportTitle: 'ANNUAL EXAMINATION · QUESTION PAPER',
        examHeadingTemplate: 'SUBJECT: MATHEMATICS · CLASS: VIII · TIME: 3 HOURS · MAX MARKS: 80',
        subtitleText: 'General Instructions: All questions are compulsory. Show clear working steps.',
      },
      customBlocks: [
        {
          id: `qp-sec-a-${suffix}`,
          kind: 'text',
          page: 1,
          placement: 'beforeStudentTable',
          layoutMode: 'flow',
          title: 'SECTION A — Multiple Choice & Short Answer Questions (10 × 2 = 20 Marks)',
          contentTemplate:
            'Find the value of x if 3(x − 4) + 5 = 20.\nCalculate the compound interest on ₹12,000 at 8% per annum for 2 years.\nState and verify Euler’s formula for a regular octahedron.\nFactorise completely: 4x² − 25y².',
          listStyle: 'decimal',
          fontFamily: 'Times New Roman',
          fontSizePx: 12,
          textColor: '#0F172A',
          backgroundColor: '#FFFFFF',
          borderColor: '#CBD5E1',
          borderStyle: 'single',
          borderWidthPx: 1,
          paddingSize: 'normal',
          alignment: 'left',
          lineHeight: 1.65,
        },
        {
          id: `qp-sec-b-${suffix}`,
          kind: 'text',
          page: 1,
          placement: 'afterRemarksTable',
          layoutMode: 'flow',
          title: 'SECTION B — Long Answer & Application Problems (6 × 5 = 30 Marks)',
          contentTemplate:
            'A cylindrical water tank has radius 3.5 m and height 6 m. Find its total surface area and capacity in litres.\nConstruct a frequency distribution table and histogram for the marks obtained by 40 students.\nSolve graphically: x + y = 7 and 2x − y = 5.',
          listStyle: 'decimal',
          fontFamily: 'Times New Roman',
          fontSizePx: 12,
          textColor: '#0F172A',
          backgroundColor: '#FFFFFF',
          borderColor: '#CBD5E1',
          borderStyle: 'single',
          borderWidthPx: 1,
          paddingSize: 'normal',
          alignment: 'left',
          lineHeight: 1.65,
        },
      ],
    };
  }

  // Default: 'parent-circular'
  return {
    ...base,
    id: `starter-circular-${suffix}`,
    name: 'SVA Official Parent Circular / Notice',
    description: 'Formal institutional circular on Saraswati Vidya Academy letterhead',
    pageSetup: {
      ...base.pageSetup,
      showPage2GradingAndSignatures: false,
      footerText: 'Saraswati Vidya Academy · Shilatne, Maval, Dist. Pune · Official Circular',
    },
    studentTable: { ...base.studentTable, visible: false },
    subjectsTable: { ...base.subjectsTable, visible: false },
    summaryAndRemarks: {
      ...base.summaryAndRemarks,
      showSummaryTable: false,
      showRemarksTable: false,
    },
    titleBlock: {
      ...base.titleBlock,
      reportTitle: 'CIRCULAR / NOTICE TO PARENTS',
      examHeadingTemplate: 'Ref. No.: SVA/2026-27/CIR-014   |   Date: {{Current_Date}}',
      subtitleText: 'Subject: Parent-Teacher Meeting & Report Card Distribution Schedule',
    },
    customBlocks: [
      {
        id: `cir-body-${suffix}`,
        kind: 'text',
        page: 1,
        placement: 'beforeStudentTable',
        layoutMode: 'flow',
        title: 'Dear Parents / Guardians,',
        contentTemplate:
          'Greetings from Saraswati Vidya Academy!\n\nWe are pleased to invite you to the Parent-Teacher Meeting (PTM) for {{Class_Section}} to review the academic progress of your ward {{Student_Name}} (Roll No. {{Roll_No}}).\n\nDate: Saturday, 19 December 2026\nTimings: 09:00 AM to 12:30 PM\nVenue: Respective Classrooms, Main Academic Block\n\nKindly carry the student almanac and sign the progress report during the interaction.',
        fontFamily: 'Calibri',
        fontSizePx: 12,
        textColor: '#0F172A',
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        borderStyle: 'single',
        borderWidthPx: 1,
        paddingSize: 'spacious',
        alignment: 'left',
        lineHeight: 1.65,
      },
      {
        id: `cir-sign-${suffix}`,
        kind: 'text',
        page: 1,
        placement: 'afterRemarksTable',
        layoutMode: 'flow',
        title: '',
        contentTemplate: 'Warm Regards,\n\nDr. Ramesh Chandra Sharma\nPrincipal, Saraswati Vidya Academy',
        fontFamily: 'Calibri',
        fontSizePx: 12,
        bold: true,
        textColor: '#1E3A8A',
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        borderStyle: 'none',
        borderWidthPx: 0,
        alignment: 'right',
        paddingSize: 'normal',
      },
    ],
  };
}

// ============================================================================
// 5. Standalone Self-Contained HTML Exporter & Batch Class Word Booklet
// ============================================================================

function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStudentSectionHtml(
  template: ReportCardTemplateConfig,
  result: ComputedStudentResult,
  examName: string
): string {
  const tokenMap: Record<string, string> = {
    '{{Student_Name}}': result.student.name || '',
    '{{Class_Section}}': `${result.student.class || ''} - ${result.student.section || ''}`,
    '{{Roll_No}}': String(result.student.rollNo ?? ''),
    '{{House}}': result.student.house || '—',
    '{{Father_Name}}': result.student.fatherName || '',
    '{{Mother_Name}}': result.student.motherName || '',
    '{{Total_Marks}}': `${result.totalObtained} / ${result.totalMax}`,
    '{{Percentage}}': result.percentage.toFixed(1),
    '{{Grade}}': result.grade || '',
    '{{Class_Rank}}': result.rank ? String(result.rank) : '—',
    '{{Attendance}}': result.student.attendance || '—',
    '{{Result_Status}}': result.status || 'PASS',
    '{{School_Name}}': template.schoolHeader.schoolName || 'Saraswati Vidya Academy',
    '{{Exam_Heading}}': examName || 'Annual Examination',
    '{{Session}}': '2025-2026',
    '{{Current_Date}}': new Date().toLocaleDateString('en-IN'),
  };

  const resolve = (txt: string) => resolveMailMergeText(txt, tokenMap, 'merged');

  const rowsHtml = result.subjectDetails
    .map(
      (sr, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${escapeHtml(sr.name)}</td>
        <td style="text-align:center;">${sr.maxMarks}</td>
        <td style="text-align:center;font-weight:600;">${sr.obtained === null ? '—' : sr.obtained}</td>
        <td style="text-align:center;">${escapeHtml(sr.grade)}</td>
        <td>${escapeHtml(sr.remark || '')}</td>
      </tr>`
    )
    .join('');

  const customBlocksHtml = (template.customBlocks || [])
    .map((blk) => {
      if (blk.kind === 'table' && blk.tableRows) {
        const trs = blk.tableRows
          .map(
            (r, ri) =>
              `<tr>${r.cells
                .map((c) =>
                  ri === 0
                    ? `<th style="background:${blk.tableHeaderShading || '#EFF6FF'};color:${blk.tableHeaderTextColor || '#0F172A'};">${escapeHtml(resolve(c))}</th>`
                    : `<td>${escapeHtml(resolve(c))}</td>`
                )
                .join('')}</tr>`
          )
          .join('');
        return `<div style="margin-top:12px;">${blk.title ? `<div style="font-weight:700;margin-bottom:4px;">${escapeHtml(resolve(blk.title))}</div>` : ''}<table>${trs}</table></div>`;
      }
      return `<div style="margin-top:12px;padding:10px;border:${blk.borderStyle === 'none' ? 'none' : `1px solid ${blk.borderColor || '#CBD5E1'}`};background:${blk.backgroundColor || 'transparent'};text-align:${blk.alignment || 'left'};color:${blk.textColor || '#0F172A'};font-family:'${escapeHtml(blk.fontFamily || template.typography.bodyFont)}',sans-serif;font-size:${blk.fontSizePx || 12}px;">
        ${blk.title ? `<div style="font-weight:700;margin-bottom:4px;">${escapeHtml(resolve(blk.title))}</div>` : ''}
        <div style="white-space:pre-wrap;">${escapeHtml(resolve(blk.contentTemplate || ''))}</div>
      </div>`;
    })
    .join('');

  const markupHtml =
    template.pageSetup.printMarkup &&
    ((template.pageSetup.comments?.length || 0) > 0 ||
      (template.pageSetup.trackedRevisions?.length || 0) > 0)
      ? `<div style="margin-top:16px;padding:10px;border:1px dashed #DC2626;background:#FEF2F2;font-size:11px;">
          <div style="font-weight:700;color:#991B1B;margin-bottom:4px;">Review Markup (Comments & Tracked Changes)</div>
          ${(template.pageSetup.comments || [])
            .map((c) => `<div>• Comment by ${escapeHtml(c.author)}: ${escapeHtml(c.text)}</div>`)
            .join('')}
          ${(template.pageSetup.trackedRevisions || [])
            .map((r) => `<div>• [${escapeHtml(r.type.toUpperCase())}] ${escapeHtml(r.summary)} (${escapeHtml(r.status)})</div>`)
            .join('')}
        </div>`
      : '';

  if (template.pageSetup.documentFlowMode === 'continuous-word') {
    const resolvedDocHtml = resolveMailMergeRichHtml(
      template.pageSetup.continuousDocumentHtml || '',
      tokenMap,
      'merged'
    );
    return `
    <section class="sva-page">
      ${resolvedDocHtml}
      ${markupHtml}
    </section>`;
  }

  return `
    <section class="sva-page">
      <header style="text-align:${template.schoolHeader.alignment};border-bottom:2px solid #1E3A8A;padding-bottom:8px;margin-bottom:12px;">
        <div style="font-size:${template.typography.schoolNameSizePx}px;font-weight:800;color:${template.typography.schoolNameColor};">
          ${escapeHtml(resolve(template.schoolHeader.schoolName))}
        </div>
        <div style="font-size:11px;color:#475569;">${escapeHtml(resolve(template.schoolHeader.affiliationLine))}</div>
        <div style="font-size:11px;color:#475569;">${escapeHtml(resolve(template.schoolHeader.addressLine))}</div>
      </header>
      <div style="text-align:${template.titleBlock.alignment};margin-bottom:12px;">
        <div style="font-size:${template.typography.reportTitleSizePx}px;font-weight:700;">${escapeHtml(resolve(template.titleBlock.reportTitle))}</div>
        <div style="font-size:${template.typography.examHeadingSizePx}px;font-weight:600;color:#1E3A8A;">${escapeHtml(resolve(template.titleBlock.examHeadingTemplate))}</div>
      </div>
      ${
        template.studentTable.visible
          ? `<table style="margin-bottom:12px;">
              <tr>
                <th>Student Name</th><td>${escapeHtml(result.student.name)}</td>
                <th>Class &amp; Section</th><td>${escapeHtml(result.student.class)} - ${escapeHtml(result.student.section)}</td>
              </tr>
              <tr>
                <th>Roll No.</th><td>${escapeHtml(String(result.student.rollNo))}</td>
                <th>House</th><td>${escapeHtml(result.student.house || '—')}</td>
              </tr>
            </table>`
          : ''
      }
      ${
        template.subjectsTable.visible
          ? `<table>
              <thead>
                <tr>
                  <th>Sl.</th><th>Subject</th><th>Max Marks</th><th>Obtained</th><th>Grade</th><th>Remarks</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
              <tfoot>
                <tr>
                  <th colspan="2">Total / Percentage / Grade</th>
                  <th>${result.totalMax}</th>
                  <th>${result.totalObtained} (${result.percentage.toFixed(1)}%)</th>
                  <th>${escapeHtml(result.grade)}</th>
                  <th>${escapeHtml(result.status)}</th>
                </tr>
              </tfoot>
            </table>`
          : ''
      }
      ${customBlocksHtml}
      ${markupHtml}
    </section>`;
}

export function buildStandaloneHtmlDocument(
  template: ReportCardTemplateConfig,
  results: ComputedStudentResult[],
  examName: string
): string {
  const sections = results.map((r) => buildStudentSectionHtml(template, r, examName)).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(template.name)} — Saraswati Vidya Academy</title>
  <style>
    body { margin: 0; padding: 24px; background: #F1F5F9; font-family: '${escapeHtml(template.typography.bodyFont)}', Calibri, sans-serif; color: #0F172A; }
    .sva-page { max-width: 794px; margin: 0 auto 24px auto; background: #FFFFFF; padding: 36px; border: 1px solid #CBD5E1; page-break-after: always; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #334155; padding: 5px 8px; text-align: left; }
    th { background: #F1F5F9; font-weight: 700; }
    @media print { body { background: #FFFFFF; padding: 0; } .sva-page { border: none; margin: 0; padding: 14mm; } }
  </style>
</head>
<body>
${sections}
</body>
</html>`;
}

export function buildBatchClassWordDocxHtml(
  template: ReportCardTemplateConfig,
  results: ComputedStudentResult[],
  examName: string
): string {
  const sections = results.map((r) => buildStudentSectionHtml(template, r, examName)).join('\n');
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(template.name)} — Class Booklet</title>
  <style>
    @page { size: ${template.pageSetup.orientation === 'landscape' ? 'A4 landscape' : 'A4 portrait'}; margin: 14mm; }
    body { font-family: '${escapeHtml(template.typography.bodyFont)}', Calibri, sans-serif; color: #0F172A; }
    .sva-page { page-break-after: always; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
    th, td { border: 1px solid #334155; padding: 4pt 6pt; text-align: left; }
    th { background: #EFF6FF; font-weight: 700; }
  </style>
</head>
<body>
${sections}
</body>
</html>`;
}
