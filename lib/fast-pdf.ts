import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import {
  preloadPdfAssetsForTemplateAndResults,
  resolvePdfImageDataUrl,
  resolveServerAssetDataUrl,
} from './asset-client';
import {
  ComputedStudentResult,
  ExamConfig,
  ExamInfo,
  REPORT_CARD_GRADING_SYSTEM,
  SA_ATTITUDES_VALUES_ITEMS,
  SA_HEALTH_PE_ITEMS,
  SA_LIFE_SKILLS_ITEMS,
  SA_PART3_ACTIVITIES_ITEMS,
  formatPtPercentage,
  getPtExamHeading,
  getPtSubjectDisplayName,
  getSaExamHeading as getSharedSaExamHeading,
  getSaRomanGrade,
  getSaShortCode,
  getStudentPtProfile,
  getStudentSaCoScholasticIndicators,
  hasCsInPtExam,
  isPtExam,
} from './report-card-types';
import {
  extractSaCsRowValues,
  extractSaHindiRowValues,
  extractSaStandardRowValues,
  formatSaPercentage,
  getOrderedSaMarksDetails,
  getOrderedSaRemarksRows,
  isSaComputerScienceSubject,
  isSaHindiSubject,
} from './sa-report-book-helpers';
import {
  getDefaultClassTeacherRemark,
  getDefaultSubjectRemark,
} from './remarks-utils';
import { ROCKWELL_EXTRABOLD_BASE64 } from './rockwell-font';
import { BAUMANS_REGULAR_BASE64 } from './baumans-font';
import { CARLITO_BOLD_BASE64 } from './carlito-bold-font';
import {
  APTOS_COMPLETE_BASE64,
  MONTSERRAT_BOLD_BASE64,
  SCHOOL_LOGO_BASE64,
} from './pdf-assets';
import {
  applyWordTextTransform,
  buildMailMergeTokenMap,
  buildQrMatrix,
  buildReportCardVerificationPayload,
  computeStudentCumulativeSummary,
  computeTableColumnWidthPercents,
  formatWordListLines,
  getEffectiveGradingRows,
  normalizePage1SectionOrder,
  ReportCardTemplateConfig,
  resolveMailMergeText,
  StudentCumulativeSummary,
  WordBorderStyle,
  WordCustomElementBlock,
} from './report-card-template';

export interface MultiExamPdfContext {
  allExamMarks?: Record<string, Record<string, Record<string, number | 'AB' | null>>>;
  examConfigs?: Record<string, ExamConfig>;
}

function ensureReportCardFonts(doc: jsPDF) {
  try {
    const fontList = doc.getFontList() || {};
    if (!fontList['RockwellExtraBold']) {
      doc.addFileToVFS('Rockwell-ExtraBold.ttf', ROCKWELL_EXTRABOLD_BASE64);
      doc.addFont('Rockwell-ExtraBold.ttf', 'RockwellExtraBold', 'normal');
    }
    if (!fontList['Aptos']) {
      doc.addFileToVFS('Aptos-Complete.ttf', APTOS_COMPLETE_BASE64);
      doc.addFileToVFS('Carlito-Bold.ttf', CARLITO_BOLD_BASE64);
      doc.addFont('Aptos-Complete.ttf', 'Aptos', 'normal');
      doc.addFont('Carlito-Bold.ttf', 'Aptos', 'bold');
    }
    if (!fontList['Calibri']) {
      doc.addFileToVFS('Aptos-Complete.ttf', APTOS_COMPLETE_BASE64);
      doc.addFileToVFS('Carlito-Bold.ttf', CARLITO_BOLD_BASE64);
      doc.addFont('Aptos-Complete.ttf', 'Calibri', 'normal');
      doc.addFont('Carlito-Bold.ttf', 'Calibri', 'bold');
    }
    if (!fontList['MontserratBold']) {
      doc.addFileToVFS('Montserrat-Bold.ttf', MONTSERRAT_BOLD_BASE64);
      doc.addFont('Montserrat-Bold.ttf', 'MontserratBold', 'normal');
      doc.addFont('Montserrat-Bold.ttf', 'MontserratBold', 'bold');
    }
    if (!fontList['Baumans']) {
      doc.addFileToVFS('Baumans-Regular.ttf', BAUMANS_REGULAR_BASE64);
      doc.addFont('Baumans-Regular.ttf', 'Baumans', 'normal');
    }
  } catch {
    // Fallback to standard PDF fonts if custom VFS registration fails
  }
}

function setFontSafe(doc: jsPDF, fontName: string, fontStyle: string = 'normal') {
  try {
    const fontList = doc.getFontList() || {};
    if (fontList[fontName]) {
      doc.setFont(fontName, fontStyle);
      return;
    }
  } catch {
    // ignore
  }
  doc.setFont('helvetica', fontStyle === 'bold' ? 'bold' : 'normal');
}

function pxToPdfPt(px: number, fallbackPt = 10.5): number {
  if (!Number.isFinite(px) || px <= 0) return fallbackPt;
  return Number((px * 0.75).toFixed(2));
}

function resolvePdfFontForWebFont(
  doc: jsPDF,
  fontStack?: string
): { fontName: string; isAptos: boolean; fontStyle: 'normal' | 'bold' | 'italic' } {
  const raw = (fontStack || '').trim();
  const lower = raw.toLowerCase();
  try {
    const fontList = doc.getFontList() || {};
    // Check if an uploaded custom TTF font family matches
    const firstFamily = raw.split(',')[0]?.replace(/['"]/g, '').trim() || '';
    const cleanFirst = firstFamily.replace(/[^a-zA-Z0-9_-]/g, '');
    if (cleanFirst && fontList[cleanFirst]) {
      return { fontName: cleanFirst, isAptos: false, fontStyle: 'normal' };
    }
  } catch {
    // fallback to built-in mapping
  }

  if (lower.includes('rockwell')) {
    return { fontName: 'RockwellExtraBold', isAptos: false, fontStyle: 'normal' };
  }
  if (lower.includes('montserrat')) {
    return { fontName: 'MontserratBold', isAptos: false, fontStyle: 'normal' };
  }
  if (lower.includes('calibri')) {
    return { fontName: 'Calibri', isAptos: false, fontStyle: 'normal' };
  }
  if (
    lower.includes('times') ||
    lower.includes('georgia') ||
    lower.includes('cinzel') ||
    lower.includes('playfair') ||
    lower.includes('lora') ||
    lower.includes('merriweather') ||
    lower.includes('garamond') ||
    lower.includes('cormorant') ||
    lower.includes('serif')
  ) {
    return { fontName: 'times', isAptos: false, fontStyle: 'normal' };
  }
  if (lower.includes('mono') || lower.includes('courier')) {
    return { fontName: 'courier', isAptos: false, fontStyle: 'normal' };
  }
  if (
    lower.includes('poppins') ||
    lower.includes('jakarta') ||
    lower.includes('inter') ||
    lower.includes('roboto') ||
    lower.includes('open sans') ||
    lower.includes('lato') ||
    lower.includes('nunito') ||
    lower.includes('raleway') ||
    lower.includes('work sans') ||
    (raw.length > 0 && !lower.includes('aptos'))
  ) {
    return { fontName: 'helvetica', isAptos: false, fontStyle: 'normal' };
  }

  return { fontName: 'Aptos', isAptos: true, fontStyle: 'normal' };
}

/**
 * Draws text with a subtle 0.08mm stroke in addition to fill (`2 Tr`),
 * matching the browser's `-webkit-text-stroke: 0.35px currentColor` on Aptos 12px.
 */
function drawAptosBoldText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  options?: { align?: 'left' | 'center' | 'right'; strokeWidth?: number }
) {
  const { strokeWidth = 0.06, ...textOpts } = options || {};
  setFontSafe(doc, 'Aptos', 'normal');
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(strokeWidth);
  doc.text(text, x, y, {
    ...textOpts,
    renderingMode: 'fillThenStroke',
  } as any);
}

function drawTemplateText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  fontStack: string | undefined,
  options?: { align?: 'left' | 'center' | 'right'; bold?: boolean; italic?: boolean }
) {
  const mapped = resolvePdfFontForWebFont(doc, fontStack);
  if (mapped.isAptos) {
    if (options?.bold) {
      drawAptosBoldText(doc, text, x, y, { align: options?.align });
    } else {
      setFontSafe(doc, 'Aptos', 'normal');
      doc.text(text, x, y, { align: options?.align } as any);
    }
    return;
  }

  const isStdFont = mapped.fontName === 'helvetica' || mapped.fontName === 'times' || mapped.fontName === 'courier';
  const style = isStdFont
    ? options?.bold && options?.italic
      ? 'bolditalic'
      : options?.bold
      ? 'bold'
      : options?.italic
      ? 'italic'
      : mapped.fontStyle
    : mapped.fontStyle;
  setFontSafe(doc, mapped.fontName, style);
  doc.text(text, x, y, { align: options?.align } as any);
}

/**
 * Renders the official Saraswati Vidya Academy A4 header with the school crest logo,
 * Rockwell Extra Bold #27457B title, Montserrat Bold affiliation line, Calibri address
 * and blue underlined email, and horizontal black divider line.
 */
function renderOfficialSvaHeader(doc: jsPDF, exam: ExamInfo): number {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm on A4
  ensureReportCardFonts(doc);

  // 1. Official School Crest Logo on Left (matching HTML preview position & proportions)
  try {
    doc.addImage(
      `data:image/png;base64,${SCHOOL_LOGO_BASE64}`,
      'PNG',
      17.5,
      9.2,
      14.5,
      18.0,
      'SVA_CREST_LOGO',
      'FAST'
    );
  } catch {
    // Fallback crest ring if image decode fails in headless env
    doc.setDrawColor(39, 69, 123);
    doc.setLineWidth(0.6);
    doc.circle(24.5, 18, 6.2, 'S');
  }

  const headerCenterX = pageWidth / 2 + 4.5;

  // 2. School Name in #27457B using exact Rockwell Extra Bold font
  setFontSafe(doc, 'RockwellExtraBold', 'normal');
  doc.setFontSize(25.2);
  doc.setTextColor(39, 69, 123); // #27457B
  doc.text(exam.schoolName || 'Saraswati Vidya Academy', headerCenterX, 15.8, {
    align: 'center',
  });

  // 3. Affiliation / School Code / UDISE Line in Montserrat Bold
  setFontSafe(doc, 'MontserratBold', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  const udiseNo = exam.udiseNo || '2724100374';
  doc.text(
    `CBSE Affiliation No. ${exam.affiliationNo || '1131575'}, School Code. ${exam.schoolCode || '31572'}, UDISE No. ${udiseNo}`,
    headerCenterX,
    20.8,
    { align: 'center' }
  );

  // 4. Address Line in Calibri
  setFontSafe(doc, 'Calibri', 'normal');
  doc.setFontSize(10.8);
  doc.setTextColor(0, 0, 0);
  doc.text(
    `Address: ${exam.schoolAddress || 'Village Shilatne, Maval Dist. Pune, Maharashtra 410405'}`,
    headerCenterX,
    25.5,
    { align: 'center' }
  );

  // 5. Email Line with blue underlined email address in Calibri
  const emailAddress = exam.schoolEmail || 'principal@saraswatividya.academy';
  const emailLabel = 'Email Id: ';
  setFontSafe(doc, 'Calibri', 'normal');
  doc.setFontSize(10.8);
  const labelW = doc.getTextWidth(emailLabel);
  const emailW = doc.getTextWidth(emailAddress);
  const totalEmailW = labelW + emailW;
  const emailStartX = headerCenterX - totalEmailW / 2;

  doc.setTextColor(0, 0, 0);
  doc.text(emailLabel, emailStartX, 30.2);
  doc.setTextColor(0, 0, 255);
  doc.text(emailAddress, emailStartX + labelW, 30.2);
  doc.setDrawColor(0, 0, 255);
  doc.setLineWidth(0.24);
  doc.line(emailStartX + labelW, 30.9, emailStartX + totalEmailW, 30.9);

  // 6. Horizontal Black Rule below Header
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.42);
  doc.line(14, 33.8, pageWidth - 14, 33.8);

  return 33.8;
}

/**
 * Renders a crisp MS Word-style 2-lined double-bordered table (uniform inset cell borders
 * inside a clean outer table frame) matching the official HTML/Print report card 1:1,
 * while strictly preserving Aptos font type and exact font sizes.
 */
function renderDoubleBorderedAptosTable(
  doc: jsPDF,
  options: {
    startY: number;
    marginX: number;
    tableWidth: number;
    head?: any[][];
    body: any[][];
    columnStyles?: Record<number, any>;
    cellPadding?: { top: number; bottom: number; left: number; right: number };
    fontSizePt?: number;
    fontName?: string;
    headerFillColor?: [number, number, number] | false;
    borderColorRgb?: [number, number, number];
  }
): number {
  const fontSizePt = options.fontSizePt ?? 9.2; // 9.2pt = 12.2px on A4
  const fontName = options.fontName || 'Aptos';
  const isAptos = fontName === 'Aptos';
  const cellInset = 0.34; // Creates crisp 0.68mm uniform 2-line border gap between cells
  const headFill = options.headerFillColor !== undefined ? options.headerFillColor : [248, 250, 252];
  const bRgb = options.borderColorRgb || [0, 0, 0];

  const origText = doc.text.bind(doc);
  if (isAptos) {
    (doc as any).text = (text: any, x: number, y: number, opts?: any, transform?: any) => {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.06);
      return origText(
        text,
        x,
        y,
        { ...(opts || {}), renderingMode: 'fillThenStroke' },
        transform
      );
    };
  }

  try {
    autoTable(doc, {
      startY: options.startY,
      margin: { left: options.marginX, right: options.marginX },
      tableWidth: options.tableWidth,
      theme: 'plain',
      head: options.head,
      body: options.body,
      styles: {
        font: fontName,
        fontStyle: 'normal',
        fontSize: fontSizePt,
        textColor: [0, 0, 0],
        lineColor: bRgb,
        lineWidth: 0,
        cellPadding: options.cellPadding || {
          top: 1.55,
          bottom: 1.55,
          left: 2.1,
          right: 2.1,
        },
        valign: 'middle',
      },
      headStyles: {
        fillColor: false,
        textColor: [0, 0, 0],
        font: fontName,
        fontStyle: isAptos ? 'normal' : 'bold',
        fontSize: fontSizePt,
        lineWidth: 0,
        halign: 'center',
        valign: 'middle',
      },
      columnStyles: options.columnStyles,
      willDrawCell: (data) => {
        if (data.section === 'head' && headFill) {
          doc.setFillColor(headFill[0], headFill[1], headFill[2]);
          doc.rect(
            data.cell.x + cellInset,
            data.cell.y + cellInset,
            Math.max(0.5, data.cell.width - cellInset * 2),
            Math.max(0.5, data.cell.height - cellInset * 2),
            'F'
          );
        }
      },
      didDrawCell: (data) => {
        doc.setDrawColor(bRgb[0], bRgb[1], bRgb[2]);
        doc.setLineWidth(0.22);
        doc.rect(
          data.cell.x + cellInset,
          data.cell.y + cellInset,
          Math.max(0.5, data.cell.width - cellInset * 2),
          Math.max(0.5, data.cell.height - cellInset * 2),
          'S'
        );
      },
    });
  } finally {
    (doc as any).text = origText;
  }
  const endY = (doc as any).lastAutoTable?.finalY || options.startY + 20;
  const tableH = endY - options.startY;
  const outerPad = 0.28;

  // Clean outer frame enclosing all inset cell boxes (crisp uniform 2-line border)
  doc.setDrawColor(bRgb[0], bRgb[1], bRgb[2]);
  doc.setLineWidth(0.26);
  doc.rect(
    options.marginX - outerPad,
    options.startY - outerPad,
    options.tableWidth + outerPad * 2,
    tableH + outerPad * 2,
    'S'
  );

  return endY + outerPad;
}

/**
 * Renders a single-bordered collapsed table matching CSS `border-collapse: collapse; border: 1px solid black`
 * used for the centered Grading System table on Page 2 of the official report card.
 */
function renderSingleBorderedAptosTable(
  doc: jsPDF,
  options: {
    startY: number;
    marginX: number;
    tableWidth: number;
    head?: any[][];
    body: any[][];
    columnStyles?: Record<number, any>;
    cellPadding?: { top: number; bottom: number; left: number; right: number };
    fontSizePt?: number;
    fontName?: string;
    headerFillColor?: [number, number, number] | false;
    borderColorRgb?: [number, number, number];
  }
): number {
  const fontSizePt = options.fontSizePt ?? 10.8;
  const fontName = options.fontName || 'Aptos';
  const isAptos = fontName === 'Aptos';
  const headFill: [number, number, number] | false =
    options.headerFillColor !== undefined ? options.headerFillColor : [246, 248, 251];
  const bRgb = options.borderColorRgb || [0, 0, 0];

  const origText = doc.text.bind(doc);
  if (isAptos) {
    (doc as any).text = (text: any, x: number, y: number, opts?: any, transform?: any) => {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.06);
      return origText(
        text,
        x,
        y,
        { ...(opts || {}), renderingMode: 'fillThenStroke' },
        transform
      );
    };
  }

  try {
    autoTable(doc, {
      startY: options.startY,
      margin: { left: options.marginX, right: options.marginX },
      tableWidth: options.tableWidth,
      theme: 'grid',
      head: options.head,
      body: options.body,
      styles: {
        font: fontName,
        fontStyle: 'normal',
        fontSize: fontSizePt,
        textColor: [0, 0, 0],
        lineColor: bRgb,
        lineWidth: 0.22,
        cellPadding: options.cellPadding || {
          top: 1.45,
          bottom: 1.45,
          left: 2.2,
          right: 2.2,
        },
        valign: 'middle',
      },
      headStyles: {
        fillColor: headFill,
        textColor: [0, 0, 0],
        font: fontName,
        fontStyle: isAptos ? 'normal' : 'bold',
        fontSize: fontSizePt,
        lineColor: bRgb,
        lineWidth: 0.22,
        halign: 'center',
        valign: 'middle',
      },
      columnStyles: options.columnStyles,
    });
  } finally {
    (doc as any).text = origText;
  }

  const endY = (doc as any).lastAutoTable?.finalY || options.startY + 20;
  doc.setDrawColor(bRgb[0], bRgb[1], bRgb[2]);
  doc.setLineWidth(0.35);
  doc.rect(
    options.marginX,
    options.startY,
    options.tableWidth,
    endY - options.startY,
    'S'
  );
  return endY;
}

/**
 * Renders the 3-column symmetrical Signatures row on Page 2 of the report card.
 */
function renderThreeSignaturesRow(doc: jsPDF, sigTopY: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const ruleY = sigTopY - 5.2;
  const halfRule = 19;

  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.24);
  doc.line(36 - halfRule, ruleY, 36 + halfRule, ruleY);
  doc.line(pageWidth / 2 - halfRule, ruleY, pageWidth / 2 + halfRule, ruleY);
  doc.line(pageWidth - 36 - halfRule, ruleY, pageWidth - 36 + halfRule, ruleY);

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(10.8);

  // Left: Signature of Class Teacher
  drawAptosBoldText(doc, 'Signature of', 36, sigTopY, { align: 'center' });
  drawAptosBoldText(doc, 'Class Teacher', 36, sigTopY + 5.0, { align: 'center' });

  // Center: Signature of Principal with Seal
  drawAptosBoldText(doc, 'Signature of', pageWidth / 2, sigTopY, { align: 'center' });
  drawAptosBoldText(doc, 'Principal with Seal', pageWidth / 2, sigTopY + 5.0, {
    align: 'center',
  });

  // Right: Signature of Parent / Guardian
  drawAptosBoldText(doc, 'Signature of', pageWidth - 36, sigTopY, { align: 'center' });
  drawAptosBoldText(doc, 'Parent / Guardian', pageWidth - 36, sigTopY + 5.0, {
    align: 'center',
  });
}

/**
 * Renders Page 2 of the official Saraswati Vidya Academy Report Card:
 * Centered 9-point Grading System table (single-bordered) and 3-column Signatures.
 */
function renderGradingAndSignaturesSecondPage(doc: jsPDF) {
  doc.addPage();
  const pageWidth = doc.internal.pageSize.getWidth();
  const gradingTableWidth = 86;
  const gradingMarginX = (pageWidth - gradingTableWidth) / 2;

  const gradingTableEndY = renderSingleBorderedAptosTable(doc, {
    startY: 18,
    marginX: gradingMarginX,
    tableWidth: gradingTableWidth,
    fontSizePt: 10.8,
    cellPadding: { top: 1.45, bottom: 1.45, left: 2.2, right: 2.2 },
    columnStyles: {
      0: { cellWidth: 48.0, halign: 'center' },
      1: { cellWidth: 38.0, halign: 'center' },
    },
    body: [
      [{ content: 'Grading System', colSpan: 2, styles: { halign: 'center', fillColor: [246, 248, 251] } }],
      [
        { content: 'Range of Marks', styles: { halign: 'center', fillColor: [246, 248, 251] } },
        { content: 'Grade', styles: { halign: 'center', fillColor: [246, 248, 251] } },
      ],
      ...REPORT_CARD_GRADING_SYSTEM.map((row) => [
        { content: row.range, styles: { halign: 'center' } },
        { content: row.grade, styles: { halign: 'center' } },
      ]),
    ],
  });

  const sigTopY = Math.max(gradingTableEndY + 28, 110);
  renderThreeSignaturesRow(doc, sigTopY);
}

/**
 * Renders the complete 2-Page A4 PT Report Card (210mm x 297mm)
 * matching the official PT Report Card sample PDF and images 1:1.
 */
export function renderPtReportCardPages(
  doc: jsPDF,
  exam: ExamInfo,
  result: ComputedStudentResult,
  options?: {
    showSubjectRemarks?: boolean;
    showClassTeacherRemarks?: boolean;
  }
) {
  const showSubjectRemarks = options?.showSubjectRemarks ?? true;
  const showClassTeacherRemarks = options?.showClassTeacherRemarks ?? true;
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const student = result.student;
  const profile = getStudentPtProfile(student);

  // 1. Official School Header with Crest Logo
  const headerBottomY = renderOfficialSvaHeader(doc, exam);

  // 2. REPORT CARD (11.5pt) & PERIODIC TEST - X (14.5pt) Titles
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(11.5);
  drawAptosBoldText(doc, 'REPORT CARD', pageWidth / 2, headerBottomY + 6.5, {
    align: 'center',
  });

  const ptHeading = getPtExamHeading(exam.examCode || exam.examName);
  doc.setFontSize(14.5);
  drawAptosBoldText(doc, ptHeading, pageWidth / 2, headerBottomY + 12.8, {
    align: 'center',
  });

  const tableMarginX = 14;
  const tableWidth = pageWidth - tableMarginX * 2; // 182mm

  // 3. Table 1: Student Particulars Box (6 rows, 10-column double-bordered table)
  const studentTableStartY = headerBottomY + 16.2;
  const studentTableEndY = renderDoubleBorderedAptosTable(doc, {
    startY: studentTableStartY,
    marginX: tableMarginX,
    tableWidth,
    fontSizePt: 10.8,
    cellPadding: { top: 2.0, bottom: 2.0, left: 2.2, right: 2.2 },
    columnStyles: {
      0: { cellWidth: 21.0, halign: 'left' },
      1: { cellWidth: 25.5, halign: 'left' },
      2: { cellWidth: 27.3, halign: 'left' },
      3: { cellWidth: 5.5, halign: 'left' },
      4: { cellWidth: 20.0, halign: 'left' },
      5: { cellWidth: 14.5, halign: 'left' },
      6: { cellWidth: 12.7, halign: 'left' },
      7: { cellWidth: 11.0, halign: 'left' },
      8: { cellWidth: 14.5, halign: 'left' },
      9: { cellWidth: 30.0, halign: 'left' },
    },
    body: [
      [
        'Roll No.',
        profile.rollNoDisplay,
        { content: 'Class & Section:', colSpan: 2 },
        { content: profile.classSectionDisplay, colSpan: 3 },
        { content: 'DOB:', colSpan: 2 },
        profile.dobDisplay,
      ],
      [
        { content: 'Name of the Student:', colSpan: 2 },
        { content: student.name, colSpan: 8 },
      ],
      [
        { content: 'Father’s Name:', colSpan: 2 },
        { content: profile.fatherNameDisplay, colSpan: 8 },
      ],
      [
        { content: 'Mother’s Name:', colSpan: 2 },
        { content: profile.motherNameDisplay, colSpan: 8 },
      ],
      [
        { content: 'House:', colSpan: 2 },
        profile.house,
        { content: 'Height:', colSpan: 2 },
        { content: profile.height, colSpan: 2 },
        { content: 'Weight:', colSpan: 2 },
        profile.weight,
      ],
      [
        { content: 'Attendance:', colSpan: 2 },
        { content: profile.attendance, colSpan: 8 },
      ],
    ],
  });

  // 4. Table 2: Subject Marks Table (6 subjects for Classes 6-8; 7 subjects with CS for Class 9)
  const includeCs = hasCsInPtExam(student.section || student.class);
  const ptSubjectRows = result.subjectDetails
    .filter((s) => {
      if (includeCs) return true;
      const lower = s.name.trim().toLowerCase();
      return lower !== 'computer science' && lower !== 'cs';
    })
    .map((sub, idx) => {
      const markStr =
        sub.obtained === 'AB'
          ? 'AB'
          : sub.obtained !== null && sub.obtained !== undefined
          ? String(sub.obtained)
          : '-';
      const subRemark =
        sub.remark && sub.remark.trim().length > 0
          ? sub.remark.trim()
          : getDefaultSubjectRemark(sub.obtained, sub.maxMarks);

      return showSubjectRemarks
        ? [String(idx + 1), getPtSubjectDisplayName(sub.name), markStr, subRemark]
        : [String(idx + 1), getPtSubjectDisplayName(sub.name), markStr];
    });

  const marksTableStartY = studentTableEndY + 6.2;
  const marksTableEndY = renderDoubleBorderedAptosTable(doc, {
    startY: marksTableStartY,
    marginX: tableMarginX,
    tableWidth,
    fontSizePt: 11.2,
    cellPadding: { top: 2.3, bottom: 2.3, left: 2.2, right: 2.2 },
    head: showSubjectRemarks
      ? [['SL.\nNO.', 'NAME OF THE SUBJECT', 'MARKS\nOBTAINED', 'REMARKS']]
      : [['SL.\nNO.', 'NAME OF THE SUBJECT', 'MARKS\nOBTAINED']],
    body: ptSubjectRows,
    columnStyles: showSubjectRemarks
      ? {
          0: { cellWidth: 20.9, halign: 'center' },
          1: { cellWidth: 52.8, halign: 'center' },
          2: { cellWidth: 40.1, halign: 'center' },
          3: { cellWidth: 68.2, halign: 'left' },
        }
      : {
          0: { cellWidth: 24.0, halign: 'center' },
          1: { cellWidth: 108.0, halign: 'center' },
          2: { cellWidth: 50.0, halign: 'center' },
        },
  });

  // 5. Table 3: Summary Strip (TOTAL / PERCENTAGE / GRADE — crisp 2-lined border)
  const pctFormatted = formatPtPercentage(result.totalObtained, result.totalMax);
  const summaryTableStartY = marksTableEndY + 6.0;
  const summaryTableEndY = renderDoubleBorderedAptosTable(doc, {
    startY: summaryTableStartY,
    marginX: tableMarginX,
    tableWidth,
    fontSizePt: 10.8,
    cellPadding: { top: 2.0, bottom: 2.0, left: 2.2, right: 2.2 },
    columnStyles: {
      0: { cellWidth: 25.5, halign: 'left' },
      1: { cellWidth: 23.7, halign: 'center' },
      2: { cellWidth: 34.6, halign: 'center' },
      3: { cellWidth: 43.7, halign: 'center' },
      4: { cellWidth: 29.1, halign: 'left' },
      5: { cellWidth: 25.4, halign: 'center' },
    },
    body: [
      [
        'TOTAL:',
        `${result.totalObtained}/${result.totalMax}`,
        'PERCENTAGE:',
        pctFormatted,
        'GRADE:',
        result.grade,
      ],
    ],
  });

  // 6. Table 4: Class Teacher's Remarks Box (crisp 2-lined border)
  if (showClassTeacherRemarks) {
    const hasAnyMarks = result.subjectDetails.some(
      (s) => s.obtained !== null && s.obtained !== undefined
    );
    const teacherRemarkText =
      student.customRemarks && student.customRemarks.trim().length > 0
        ? student.customRemarks.trim()
        : hasAnyMarks
        ? getDefaultClassTeacherRemark(result.percentage, result.status)
        : '';

    const remarksTableStartY = summaryTableEndY + 5.8;
    renderDoubleBorderedAptosTable(doc, {
      startY: remarksTableStartY,
      marginX: tableMarginX,
      tableWidth,
      fontSizePt: 10.8,
      cellPadding: { top: 2.3, bottom: 2.3, left: 2.2, right: 2.2 },
      columnStyles: {
        0: { cellWidth: 60.0, halign: 'left' },
        1: { cellWidth: 122.0, halign: 'left' },
      },
      body: [['CLASS TEACHER’S REMARKS:', teacherRemarkText]],
    });
  }

  // 7. Page 2: Centered Grading System Table & Symmetrical 3-Column Signatures Row
  renderGradingAndSignaturesSecondPage(doc);
}

const SA_DEVANAGARI_RE = /[\u0900-\u097F]/;

interface SaRichRun {
  text: string;
  bold?: boolean;
}

/**
 * Renders text containing Devanagari (Marathi/Hindi) glyphs crisply via an offscreen canvas
 * so jsPDF exports display Marathi remarks cleanly without missing-glyph boxes.
 */
function renderUnicodeTextToDataUrl(
  text: string,
  widthMm: number,
  fontSizePt: number,
  isBold: boolean
): { dataUrl: string; widthMm: number; heightMm: number } | null {
  if (typeof document === 'undefined') return null;
  try {
    const pxPerMm = 3.7795275591;
    const scale = 3.5;
    const maxWpx = Math.max(20, Math.round(widthMm * pxPerMm));
    const fontPx = fontSizePt * (96 / 72);
    const lineH = Math.ceil(fontPx * 1.32);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const fontSpec = `${isBold ? '700' : '400'} ${fontPx}px "Calibri", "Carlito", "Noto Sans Devanagari", "Segoe UI", sans-serif`;
    ctx.font = fontSpec;

    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWpx - 2 || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);

    const totalHpx = Math.max(lineH, lines.length * lineH + 2);
    canvas.width = Math.ceil(maxWpx * scale);
    canvas.height = Math.ceil(totalHpx * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#000000';
    ctx.font = fontSpec;
    ctx.textBaseline = 'top';
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, 0, idx * lineH + 1);
    });

    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm: maxWpx / pxPerMm,
      heightMm: totalHpx / pxPerMm,
    };
  } catch {
    return null;
  }
}

/**
 * Draws crisp mixed regular + bold runs horizontally inside an autoTable cell.
 */
function drawSaRichRunsInCell(
  doc: jsPDF,
  runs: SaRichRun[],
  cellX: number,
  cellY: number,
  cellW: number,
  cellH: number,
  options: {
    fontName: 'Aptos' | 'Calibri' | 'helvetica';
    fontSizePt: number;
    align: 'left' | 'center';
    padLeft?: number;
  }
) {
  const { fontName, fontSizePt, align, padLeft = 2.1 } = options;
  doc.setFontSize(fontSizePt);
  doc.setTextColor(0, 0, 0);

  let totalW = 0;
  const measured = runs.map((run) => {
    setFontSafe(doc, fontName, run.bold ? 'bold' : 'normal');
    const w = doc.getTextWidth(run.text);
    totalW += w;
    return { ...run, w };
  });

  let cursorX = align === 'center' ? cellX + (cellW - totalW) / 2 : cellX + padLeft;
  const baselineY = cellY + cellH / 2 + fontSizePt * 0.125;

  for (const seg of measured) {
    setFontSafe(doc, fontName, seg.bold ? 'bold' : 'normal');
    doc.text(seg.text, cursorX, baselineY);
    cursorX += seg.w;
  }
}

/**
 * Renders a crisp single-bordered SA Report Book table with optional mixed bold/regular runs,
 * left+right split cells, and automatic Devanagari Unicode canvas rendering.
 */
function renderSaExactTable(
  doc: jsPDF,
  options: {
    startY: number;
    marginX: number;
    tableWidth: number;
    head?: any[][];
    body: any[][];
    columnStyles?: Record<number, any>;
    cellPadding?: { top: number; bottom: number; left: number; right: number };
    fontSizePt?: number;
    fontName?: 'Aptos' | 'Calibri' | 'helvetica';
    minCellHeight?: number;
  }
): number {
  const fontName = options.fontName || 'Aptos';
  const fontSizePt = options.fontSizePt ?? 10.0;
  const pad = options.cellPadding || { top: 1.4, bottom: 1.4, left: 2.0, right: 2.0 };

  autoTable(doc, {
    startY: options.startY,
    margin: { left: options.marginX, right: options.marginX },
    tableWidth: options.tableWidth,
    theme: 'grid',
    head: options.head,
    body: options.body,
    styles: {
      font: fontName,
      fontStyle: 'normal',
      fontSize: fontSizePt,
      textColor: [0, 0, 0],
      fillColor: [255, 255, 255],
      lineColor: [0, 0, 0],
      lineWidth: 0.24,
      cellPadding: pad,
      valign: 'middle',
      minCellHeight: options.minCellHeight,
    },
    headStyles: {
      font: fontName,
      fontStyle: 'bold',
      fontSize: fontSizePt,
      textColor: [0, 0, 0],
      fillColor: [255, 255, 255],
      lineColor: [0, 0, 0],
      lineWidth: 0.24,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: options.columnStyles,
    didParseCell: (data) => {
      const raw: any = data.cell.raw;
      if (raw && typeof raw === 'object' && (raw._saRuns || raw._saSplit || raw._saAptosBold)) {
        // Reserve cell height via content while suppressing default text draw
        data.cell.text = [' '];
      } else if (
        typeof data.cell.text?.join === 'function' &&
        SA_DEVANAGARI_RE.test(data.cell.text.join(' '))
      ) {
        (data.cell as any)._saDevanagariText = data.cell.text.join(' ');
        data.cell.text = [' '];
      }
    },
    didDrawCell: (data) => {
      const raw: any = data.cell.raw;
      const cellX = data.cell.x;
      const cellY = data.cell.y;
      const cellW = data.cell.width;
      const cellH = data.cell.height;
      const cellFontPt = data.cell.styles.fontSize || fontSizePt;

      if (raw && typeof raw === 'object' && Array.isArray(raw._saRuns)) {
        drawSaRichRunsInCell(doc, raw._saRuns, cellX, cellY, cellW, cellH, {
          fontName,
          fontSizePt: cellFontPt,
          align: raw._saAlign || 'left',
          padLeft: pad.left,
        });
        return;
      }

      if (raw && typeof raw === 'object' && raw._saSplit) {
        const { left, right } = raw._saSplit as { left: string; right: string };
        const baselineY = cellY + cellH / 2 + cellFontPt * 0.125;
        doc.setFontSize(cellFontPt);
        doc.setTextColor(0, 0, 0);
        setFontSafe(doc, fontName, 'bold');
        doc.text(left, cellX + pad.left, baselineY);
        doc.text(right, cellX + cellW - pad.right, baselineY, { align: 'right' });
        return;
      }

      if (raw && typeof raw === 'object' && raw._saAptosBold) {
        const txt = String(raw._saAptosBold);
        const baselineY = cellY + cellH / 2 + cellFontPt * 0.125;
        doc.setFontSize(cellFontPt);
        doc.setTextColor(0, 0, 0);
        setFontSafe(doc, fontName, 'bold');
        const align = raw._saAlign === 'center' ? 'center' : 'left';
        const tx = align === 'center' ? cellX + cellW / 2 : cellX + pad.left;
        doc.text(txt, tx, baselineY, { align });
        return;
      }

      const devText: string | undefined = (data.cell as any)._saDevanagariText;
      if (devText) {
        const rendered = renderUnicodeTextToDataUrl(
          devText,
          Math.max(10, cellW - pad.left - pad.right),
          cellFontPt,
          false
        );
        if (rendered) {
          const imgY = cellY + Math.max(0.6, (cellH - rendered.heightMm) / 2);
          doc.addImage(
            rendered.dataUrl,
            'PNG',
            cellX + pad.left,
            imgY,
            rendered.widthMm,
            Math.min(rendered.heightMm, cellH - 0.8)
          );
        }
      }
    },
  });

  return (doc as any).lastAutoTable?.finalY || options.startY + 14;
}

/**
 * Renders the exact 3-Page A4 Summative Assessment Report Book (SA-1 & SA-2)
 * matching /public/assets/aistudio/full_report_card_d901dc3c.pdf 1:1.
 */
export function renderSaReportBookPages(
  doc: jsPDF,
  exam: ExamInfo,
  result: ComputedStudentResult,
  options?: {
    showSubjectRemarks?: boolean;
    showClassTeacherRemarks?: boolean;
  }
) {
  const showSubjectRemarks = options?.showSubjectRemarks ?? true;
  const showClassTeacherRemarks = options?.showClassTeacherRemarks ?? true;
  ensureReportCardFonts(doc);

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const student = result.student;
  const profile = getStudentPtProfile(student);
  const romanGrade = getSaRomanGrade(student);
  const sectionUpper = (student.section || '').trim().toUpperCase();
  const saHeading = getSharedSaExamHeading(exam.examCode || exam.examName);
  const saShortCode = getSaShortCode(exam.examCode || exam.examName);
  const orderedMarks = getOrderedSaMarksDetails(result);
  const remarksRows = getOrderedSaRemarksRows(result);
  const indicators = getStudentSaCoScholasticIndicators(student);
  const pctFormatted = formatSaPercentage(result.totalObtained, result.totalMax);

  const mobileDisplay = exam.schoolMobile || '+91 8655706526 / 022 41770000';
  const supportEmail = exam.supportEmail || 'support@saraswatividya.academy';
  const cleanHeight = (profile.height || '').trim().replace(/\s*cm$/i, '');
  const cleanWeight = (profile.weight || '').trim().replace(/\s*kg$/i, '');
  const heightDisplay = cleanHeight ? `${cleanHeight} cm` : '';
  const weightDisplay = cleanWeight ? `${cleanWeight} kg` : '';

  // =========================================================================
  // PAGE 1 — COVER, STUDENT PROFILE, HEALTH STATUS, ATTENDANCE & SIGNATURES
  // =========================================================================
  const p1MarginX = 19.5;
  const p1Width = pageWidth - p1MarginX * 2; // 171mm

  // 1. Centered School Crest Emblem
  try {
    doc.addImage(SCHOOL_LOGO_BASE64, 'PNG', (pageWidth - 47.5) / 2, 14, 47.5, 47.5);
  } catch {
    // skip if logo fails
  }

  // 2. School Name in Rockwell Extra Bold (#27457B)
  setFontSafe(doc, 'RockwellExtraBold', 'normal');
  doc.setFontSize(26.8);
  doc.setTextColor(39, 69, 123);
  doc.text(exam.schoolName || 'Saraswati Vidya Academy', pageWidth / 2, 74.5, {
    align: 'center',
  });

  // 3. CBSE Affiliation Line (True Aptos Bold 8.4pt)
  setFontSafe(doc, 'Aptos', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text(
    `CBSE AFFILIATION NUMBER - ${exam.affiliationNo || '1131575'}`,
    pageWidth / 2,
    80.2,
    { align: 'center' }
  );

  // 4. Address Line (Aptos Regular 10.2pt)
  setFontSafe(doc, 'Aptos', 'normal');
  doc.setFontSize(10.2);
  doc.setTextColor(0, 0, 0);
  doc.text(
    `Address: ${exam.schoolAddress || 'Village Shilatne, Maval Dist. Pune, Maharashtra 410405'}`,
    pageWidth / 2,
    85.2,
    { align: 'center' }
  );

  // 5. Mobile No. + Blue Underlined Support Email Line
  const contactPrefix = `Mobile No.: ${mobileDisplay} Email Id: `;
  setFontSafe(doc, 'Aptos', 'normal');
  doc.setFontSize(10.2);
  const prefixW = doc.getTextWidth(contactPrefix);
  const emailW = doc.getTextWidth(supportEmail);
  const contactStartX = pageWidth / 2 - (prefixW + emailW) / 2;
  doc.setTextColor(0, 0, 0);
  doc.text(contactPrefix, contactStartX, 90.2);
  doc.setTextColor(0, 0, 255);
  doc.text(supportEmail, contactStartX + prefixW, 90.2);
  doc.setDrawColor(0, 0, 255);
  doc.setLineWidth(0.22);
  doc.line(contactStartX + prefixW, 90.9, contactStartX + prefixW + emailW, 90.9);

  // 6. REPORT BOOK / SUMMATIVE ASSESSMENT - 1 (or 2) in Baumans Regular
  setFontSafe(doc, 'Baumans', 'normal');
  doc.setFontSize(17.8);
  doc.setTextColor(0, 0, 0);
  doc.text('REPORT BOOK', pageWidth / 2, 102.0, { align: 'center' });
  doc.text(saHeading, pageWidth / 2, 111.0, { align: 'center' });

  // 7. Table 1: Student Profile / Health Status / Attendance (#BFBFBF section bars)
  const p1ProfileEndY = renderSaExactTable(doc, {
    startY: 119.5,
    marginX: p1MarginX,
    tableWidth: p1Width,
    fontName: 'Aptos',
    fontSizePt: 10.2,
    cellPadding: { top: 1.5, bottom: 1.5, left: 2.2, right: 2.2 },
    minCellHeight: 7.2,
    columnStyles: {
      0: { cellWidth: p1Width / 2, halign: 'left' },
      1: { cellWidth: p1Width / 2, halign: 'left' },
    },
    body: [
      [
        {
          content: `Class: ${romanGrade}`,
          _saRuns: [
            { text: 'Class: ', bold: false },
            { text: romanGrade, bold: true },
          ],
        },
        {
          content: `Session: ${exam.academicSession || '2026-2027'}`,
          _saRuns: [
            { text: 'Session: ', bold: false },
            { text: exam.academicSession || '2026-2027', bold: true },
          ],
        },
      ],
      [
        {
          content: 'Student’s Profile:',
          colSpan: 2,
          _saAptosBold: 'Student’s Profile:',
          styles: { fillColor: [191, 191, 191] },
        },
      ],
      [{ content: `Name of the student: ${student.name}`, colSpan: 2 }],
      [{ content: `Section: ${sectionUpper}`, colSpan: 2 }],
      [`Roll No: ${profile.rollNoDisplay}`, `House: ${profile.house}`],
      [
        {
          content: 'Health Status:',
          colSpan: 2,
          _saAptosBold: 'Health Status:',
          styles: { fillColor: [191, 191, 191] },
        },
      ],
      [`Height: ${heightDisplay}`, `Weight: ${weightDisplay}`],
      [
        {
          content: 'Attendance:',
          colSpan: 2,
          _saAptosBold: 'Attendance:',
          styles: { fillColor: [191, 191, 191] },
        },
      ],
      [{ content: `Total attendance of the student: ${profile.attendance}`, colSpan: 2 }],
    ],
  });

  // 8. Table 2: 2x2 Signatures Box
  renderSaExactTable(doc, {
    startY: p1ProfileEndY + 7.5,
    marginX: p1MarginX,
    tableWidth: p1Width,
    fontName: 'Aptos',
    fontSizePt: 10.2,
    cellPadding: { top: 2.0, bottom: 2.0, left: 2.2, right: 2.2 },
    minCellHeight: 14.4,
    columnStyles: {
      0: { cellWidth: p1Width / 2, halign: 'left' },
      1: { cellWidth: p1Width / 2, halign: 'left' },
    },
    body: [
      ['Signature of Teacher:', 'Signature of Vice Principal:'],
      ['Signature of the Principal:', 'Signature of Parent:'],
    ],
  });

  // =========================================================================
  // PAGE 2 — PART – 1: ACADEMIC PERFORMANCE: SCHOLASTIC AREAS*
  // =========================================================================
  doc.addPage();
  const p2MarginX = 19.5;
  const p2Width = pageWidth - p2MarginX * 2; // 171mm

  setFontSafe(doc, 'Calibri', 'bold');
  doc.setFontSize(10.0);
  doc.setTextColor(0, 0, 0);
  doc.text('PART – 1: ACADEMIC PERFORMANCE: SCHOLASTIC AREAS*', p2MarginX, 15.0);
  setFontSafe(doc, 'Calibri', 'normal');
  doc.text('A.', p2MarginX, 19.6);

  // 10-track exact column widths summing to 171.00mm
  const tWidths = [27.87, 16.25, 16.25, 11.63, 20.86, 4.79, 23.08, 14.02, 20.86, 15.39];
  const marksBody: any[][] = orderedMarks.map((detail) => {
    if (isSaHindiSubject(detail.name)) {
      const hv = extractSaHindiRowValues(detail);
      return [
        { content: 'Hindi', colSpan: 1, styles: { fontStyle: 'bold', halign: 'left' } },
        {
          content: `Listening:${hv.listening} /20`,
          colSpan: 2,
          _saAlign: 'center',
          _saRuns: [
            { text: 'Listening:', bold: true },
            { text: `${hv.listening} /20`, bold: false },
          ],
        },
        {
          content: `Speaking:${hv.speaking}/20`,
          colSpan: 2,
          _saAlign: 'center',
          _saRuns: [
            { text: 'Speaking:', bold: true },
            { text: `${hv.speaking}/20`, bold: false },
          ],
        },
        {
          content: `Project:${hv.project} /15`,
          colSpan: 2,
          _saAlign: 'center',
          _saRuns: [
            { text: 'Project:', bold: true },
            { text: `${hv.project} /15`, bold: false },
          ],
        },
        { content: `${hv.saExam}/45`, colSpan: 1, styles: { halign: 'center' } },
        { content: hv.obtained, colSpan: 1, styles: { halign: 'center' } },
        { content: hv.grade, colSpan: 1, styles: { halign: 'center' } },
      ];
    }

    if (isSaComputerScienceSubject(detail.name)) {
      const cv = extractSaCsRowValues(detail);
      return [
        { content: 'Computer\nScience', colSpan: 1, styles: { fontStyle: 'bold', halign: 'left' } },
        {
          content: `Practical: ${cv.practical}/20`,
          colSpan: 4,
          _saAlign: 'center',
          _saRuns: [
            { text: 'Practical:', bold: true },
            { text: ` ${cv.practical}/20`, bold: false },
          ],
        },
        {
          content: `Theory: ${cv.theory}`,
          colSpan: 3,
          _saAlign: 'center',
          _saRuns: [
            { text: 'Theory:', bold: true },
            { text: ` ${cv.theory}`, bold: false },
          ],
        },
        { content: cv.obtained, colSpan: 1, styles: { halign: 'center' } },
        { content: cv.grade, colSpan: 1, styles: { halign: 'center' } },
      ];
    }

    const sv = extractSaStandardRowValues(detail);
    return [
      { content: sv.label, colSpan: 1, styles: { fontStyle: 'bold', halign: 'left' } },
      { content: sv.penPaper, colSpan: 1, styles: { halign: 'center' } },
      { content: sv.multipleAssessment, colSpan: 2, styles: { halign: 'center' } },
      { content: sv.subjectEnrichment, colSpan: 2, styles: { halign: 'center' } },
      { content: sv.portfolio, colSpan: 1, styles: { halign: 'center' } },
      { content: sv.writtenExam, colSpan: 1, styles: { halign: 'center' } },
      { content: sv.obtained, colSpan: 1, styles: { halign: 'center' } },
      { content: sv.grade, colSpan: 1, styles: { halign: 'center' } },
    ];
  });

  const marksEndY = renderSaExactTable(doc, {
    startY: 21.5,
    marginX: p2MarginX,
    tableWidth: p2Width,
    fontName: 'Calibri',
    fontSizePt: 9.8,
    cellPadding: { top: 1.5, bottom: 1.5, left: 1.4, right: 1.4 },
    columnStyles: Object.fromEntries(
      tWidths.map((w, idx) => [idx, { cellWidth: w }])
    ),
    head: [
      [
        { content: 'Subject', rowSpan: 2, colSpan: 1 },
        { content: 'Pen\nand\nPaper\nTest', colSpan: 1 },
        { content: 'Multiple\nAssessments\n/Listening', colSpan: 2 },
        { content: 'Subject\nEnrichment\nActivity\n/Speaking', colSpan: 2 },
        { content: 'Portfolio\n/Project', colSpan: 1 },
        { content: saShortCode, colSpan: 1 },
        { content: 'Marks\nobtained', colSpan: 1 },
        { content: 'Grade', rowSpan: 2, colSpan: 1 },
      ],
      [
        { content: '5M', colSpan: 1 },
        { content: '5M', colSpan: 2 },
        { content: '5M', colSpan: 2 },
        { content: '5M', colSpan: 1 },
        { content: '80M', colSpan: 1 },
        { content: '100M', colSpan: 1 },
      ],
    ],
    body: marksBody,
  });

  // Table 2: Summary Strip
  const summaryEndY = renderSaExactTable(doc, {
    startY: marksEndY + 4.4,
    marginX: p2MarginX,
    tableWidth: p2Width,
    fontName: 'Calibri',
    fontSizePt: 10.0,
    cellPadding: { top: 1.6, bottom: 1.6, left: 2.1, right: 2.1 },
    columnStyles: {
      0: { cellWidth: 88.6, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: 82.4, halign: 'left', fontStyle: 'bold' },
    },
    body: [
      [
        `Total marks Obtained: ${result.totalObtained}/${result.totalMax}`,
        {
          content: `PERCENTAGE: ${pctFormatted}   GRADE: ${result.grade}`,
          _saSplit: {
            left: `PERCENTAGE: ${pctFormatted}`,
            right: `GRADE: ${result.grade}`,
          },
        },
      ],
    ],
  });

  // Table 3: Subject-wise Remarks Table
  let currentBlockBottomY = summaryEndY;
  if (showSubjectRemarks) {
    currentBlockBottomY = renderSaExactTable(doc, {
      startY: currentBlockBottomY + 4.4,
      marginX: p2MarginX,
      tableWidth: p2Width,
      fontName: 'Calibri',
      fontSizePt: 9.8,
      cellPadding: { top: 1.5, bottom: 1.5, left: 1.9, right: 1.9 },
      columnStyles: {
        0: { cellWidth: 15.9, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 43.9, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 111.2, halign: 'left', fontStyle: 'normal' },
      },
      head: [['SL. NO.', 'NAME OF THE SUBJECT', 'REMARKS']],
      body: remarksRows.map((row) => [String(row.slNo), row.subjectUpper, row.remark]),
    });
  }

  // Table 4: Class Teacher's Remarks Box
  if (showClassTeacherRemarks) {
    const hasAnyMarks = result.subjectDetails.some(
      (s) => s.obtained !== null && s.obtained !== undefined
    );
    const teacherRemarkText =
      student.customRemarks && student.customRemarks.trim().length > 0
        ? student.customRemarks.trim()
        : hasAnyMarks
        ? getDefaultClassTeacherRemark(result.percentage, result.status)
        : '';

    currentBlockBottomY = renderSaExactTable(doc, {
      startY: currentBlockBottomY + 4.4,
      marginX: p2MarginX,
      tableWidth: p2Width,
      fontName: 'Calibri',
      fontSizePt: 9.8,
      cellPadding: { top: 2.0, bottom: 2.0, left: 2.0, right: 2.0 },
      columnStyles: {
        0: { cellWidth: 60.0, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 111.0, halign: 'left', fontStyle: 'normal' },
      },
      body: [['CLASS TEACHER’S REMARKS:', teacherRemarkText]],
    });
  }

  // Table 5: Grading System Table (exact slightly left-of-center placement matching original PDF)
  const gradingW = 86.8;
  const gradingMarginX = Number((p2MarginX + p2Width * 0.201).toFixed(1));
  renderSaExactTable(doc, {
    startY: currentBlockBottomY + 4.4,
    marginX: gradingMarginX,
    tableWidth: gradingW,
    fontName: 'Calibri',
    fontSizePt: 9.2,
    cellPadding: { top: 0.9, bottom: 0.9, left: 1.8, right: 1.8 },
    columnStyles: {
      0: { cellWidth: 51.3, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 35.5, halign: 'center', fontStyle: 'bold' },
    },
    body: [
      [{ content: 'Grading System', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } }],
      [
        { content: 'Range of Marks', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'Grade', styles: { halign: 'center', fontStyle: 'bold' } },
      ],
      ...REPORT_CARD_GRADING_SYSTEM.map((row) => [
        { content: row.range, styles: { halign: 'center', fontStyle: 'bold' } },
        { content: row.grade, styles: { halign: 'center', fontStyle: 'bold' } },
      ]),
    ],
  });

  // =========================================================================
  // PAGE 3 — CO-SCHOLASTIC AREAS (PARTS 2 & 3 DESCRIPTIVE INDICATORS)
  // =========================================================================
  doc.addPage();
  const p3MarginX = 18.5;
  const p3Width = pageWidth - p3MarginX * 2; // 173mm

  // Top Student Header Box
  const p3HeaderEndY = renderSaExactTable(doc, {
    startY: 14.0,
    marginX: p3MarginX,
    tableWidth: p3Width,
    fontName: 'Aptos',
    fontSizePt: 10.0,
    cellPadding: { top: 1.4, bottom: 1.4, left: 2.0, right: 2.0 },
    columnStyles: {
      0: { cellWidth: 39.8, halign: 'left' },
      1: { cellWidth: 133.2, halign: 'left' },
    },
    body: [
      [
        { content: 'Name of the student:', _saAptosBold: 'Name of the student:' },
        student.name,
      ],
      [
        {
          content: `Roll No.: ${profile.rollNoDisplay}`,
          _saAptosBold: `Roll No.: ${profile.rollNoDisplay}`,
        },
        {
          content: `Class & Section:${romanGrade} ${sectionUpper}`,
          _saAptosBold: `Class & Section:${romanGrade} ${sectionUpper}`,
        },
      ],
    ],
  });

  // PART – 2: CO – SCHOLASTIC AREAS
  setFontSafe(doc, 'Aptos', 'bold');
  doc.setFontSize(10.0);
  doc.setTextColor(0, 0, 0);
  doc.text('PART – 2: CO – SCHOLASTIC AREAS', p3MarginX, p3HeaderEndY + 7.2);
  doc.text('A: LIFE SKILLS', p3MarginX, p3HeaderEndY + 11.8);

  const lifeSkillsEndY = renderSaExactTable(doc, {
    startY: p3HeaderEndY + 13.4,
    marginX: p3MarginX,
    tableWidth: p3Width,
    fontName: 'Aptos',
    fontSizePt: 9.8,
    cellPadding: { top: 1.5, bottom: 1.5, left: 2.0, right: 2.0 },
    minCellHeight: 9.2,
    columnStyles: {
      0: { cellWidth: 30.5, halign: 'left' },
      1: { cellWidth: 142.5, halign: 'left' },
    },
    head: [['SKILL', 'DESCRIPTIVE INDICATORS']],
    body: SA_LIFE_SKILLS_ITEMS.map((item) => [item.label, indicators[item.key]]),
  });

  // B. ATTITUDES & VALUES
  setFontSafe(doc, 'Aptos', 'bold');
  doc.setFontSize(10.0);
  doc.text('B. ATTITUDES & VALUES', p3MarginX, lifeSkillsEndY + 6.5);

  const attitudesEndY = renderSaExactTable(doc, {
    startY: lifeSkillsEndY + 8.0,
    marginX: p3MarginX,
    tableWidth: p3Width,
    fontName: 'Aptos',
    fontSizePt: 9.8,
    cellPadding: { top: 1.4, bottom: 1.4, left: 2.0, right: 2.0 },
    minCellHeight: 8.8,
    columnStyles: {
      0: { cellWidth: 11.4, halign: 'left' },
      1: { cellWidth: 35.5, halign: 'left' },
      2: { cellWidth: 126.1, halign: 'left' },
    },
    head: [
      [
        { content: 'S.No', styles: { halign: 'left' } },
        { content: 'Attitude Towards', styles: { halign: 'left' } },
        { content: 'DESCRIPTIVE INDICATORS', styles: { halign: 'center' } },
      ],
    ],
    body: SA_ATTITUDES_VALUES_ITEMS.map((item) => [
      item.sno || '',
      item.label,
      indicators[item.key],
    ]),
  });

  // PART – 3: CO – SCHOLASTIC AREAS
  setFontSafe(doc, 'Aptos', 'bold');
  doc.setFontSize(10.0);
  doc.text('PART – 3: CO – SCHOLASTIC AREAS', p3MarginX, attitudesEndY + 7.2);
  doc.text('A:', p3MarginX, attitudesEndY + 11.8);

  const part3ActEndY = renderSaExactTable(doc, {
    startY: attitudesEndY + 13.4,
    marginX: p3MarginX,
    tableWidth: p3Width,
    fontName: 'Aptos',
    fontSizePt: 9.8,
    cellPadding: { top: 1.5, bottom: 1.5, left: 2.0, right: 2.0 },
    minCellHeight: 9.2,
    columnStyles: {
      0: { cellWidth: 47.4, halign: 'left' },
      1: { cellWidth: 125.6, halign: 'left' },
    },
    head: [['ACTIVITY', 'DESCRIPTIVE INDICATORS']],
    body: SA_PART3_ACTIVITIES_ITEMS.map((item) => [item.label, indicators[item.key]]),
  });

  // B: Health & Physical Education
  setFontSafe(doc, 'Aptos', 'bold');
  doc.setFontSize(10.0);
  doc.text('B: Health & Physical Education', p3MarginX, part3ActEndY + 6.5);

  renderSaExactTable(doc, {
    startY: part3ActEndY + 8.0,
    marginX: p3MarginX,
    tableWidth: p3Width,
    fontName: 'Aptos',
    fontSizePt: 9.8,
    cellPadding: { top: 1.5, bottom: 1.5, left: 2.0, right: 2.0 },
    minCellHeight: 9.2,
    columnStyles: {
      0: { cellWidth: 18.2, halign: 'left' },
      1: { cellWidth: 154.8, halign: 'left' },
    },
    head: [['ACTIVITY', 'DESCRIPTIVE INDICATORS']],
    body: SA_HEALTH_PE_ITEMS.map((item) => [item.label, indicators[item.key]]),
  });
}

/**
 * Renders the Official Report Card (2-Page PT or 3-Page SA Report Book)
 * matching Saraswati Vidya Academy's official documents 1:1.
 */
export function renderReportCardPage(
  doc: jsPDF,
  exam: ExamInfo,
  result: ComputedStudentResult
) {
  if (isPtExam(exam.examCode || exam.examName)) {
    renderPtReportCardPages(doc, exam, result);
    return;
  }

  renderSaReportBookPages(doc, exam, result);
}

function hexToRgbTuple(hex?: string, fallback: [number, number, number] = [255, 255, 255]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return fallback;
}

function registerUploadedTemplateFonts(doc: jsPDF, template: ReportCardTemplateConfig) {
  ensureReportCardFonts(doc);
  try {
    const fontList = doc.getFontList() || {};
    for (const font of template.customFonts || []) {
      if (font.sourceType === 'upload' && font.dataUrl && font.familyName) {
        const cleanFamily = font.familyName.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!cleanFamily || fontList[cleanFamily]) continue;
        const resolvedDataUrl = resolveServerAssetDataUrl(font.dataUrl) || font.dataUrl;
        const base64Idx = resolvedDataUrl.indexOf('base64,');
        if (base64Idx !== -1) {
          const b64 = resolvedDataUrl.slice(base64Idx + 7).trim();
          if (b64) {
            const vfsFile = `${cleanFamily}.ttf`;
            doc.addFileToVFS(vfsFile, b64);
            doc.addFont(vfsFile, cleanFamily, 'normal');
            doc.addFont(vfsFile, cleanFamily, 'bold');
          }
        }
      }
    }
  } catch {
    // Fallback to embedded Aptos/Rockwell if browser font cannot be parsed by jsPDF VFS
  }
}

function renderTemplatePageBackgroundAndFrame(
  doc: jsPDF,
  template: ReportCardTemplateConfig,
  tokenMap: Record<string, string>
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const tint = template.pageSetup.pageBackgroundTint;
  if (tint && tint.toUpperCase() !== '#FFFFFF') {
    const [r, g, b] = hexToRgbTuple(tint, [255, 255, 255]);
    doc.setFillColor(r, g, b);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
  }

  const borderStyle = template.pageSetup.pageBorderStyle || 'none';
  if (borderStyle !== 'none') {
    const pageBorderRgb = hexToRgbTuple(template.pageSetup.pageBorderColor, [0, 0, 0]);
    doc.setDrawColor(pageBorderRgb[0], pageBorderRgb[1], pageBorderRgb[2]);
    if (borderStyle === 'double') {
      doc.setLineWidth(0.32);
      doc.rect(6, 6, pageWidth - 12, pageHeight - 12, 'S');
      doc.rect(7.2, 7.2, pageWidth - 14.4, pageHeight - 14.4, 'S');
    } else if (borderStyle === 'thick') {
      doc.setLineWidth(0.75);
      doc.rect(6.5, 6.5, pageWidth - 13, pageHeight - 13, 'S');
    } else {
      doc.setLineWidth(0.32);
      doc.rect(6.5, 6.5, pageWidth - 13, pageHeight - 13, 'S');
    }
  }

  const wm = template.pageSetup.watermark;
  if (wm?.enabled) {
    const wmOpacity = Math.min(0.25, Math.max(0.03, wm.opacity ?? 0.08));
    const wmSizeMm = Math.min(115, Math.max(18, (wm.sizePx ?? 260) * 0.264583));
    const wmAngle = -(Math.min(45, Math.max(-45, wm.rotationDeg ?? -24)));
    try {
      (doc as any).saveGraphicsState?.();
      if (typeof (doc as any).GState === 'function' && typeof (doc as any).setGState === 'function') {
        (doc as any).setGState(new (doc as any).GState({ opacity: wmOpacity }));
      }
      if (wm.mode === 'text') {
        const wmText = resolveMailMergeText(wm.text || '{{School_Name}}', tokenMap, 'merged').trim();
        if (wmText) {
          doc.setFontSize(Math.max(18, Math.min(58, pxToPdfPt((wm.sizePx ?? 260) * 0.18, 34))));
          doc.setTextColor(120, 132, 150);
          const mappedWmFont = resolvePdfFontForWebFont(doc, template.typography.schoolNameFont);
          setFontSafe(doc, mappedWmFont.fontName, mappedWmFont.fontStyle);
          doc.text(wmText, pageWidth / 2, pageHeight / 2, {
            align: 'center',
            baseline: 'middle',
            angle: wmAngle,
          } as any);
        }
      } else {
        const logoSrc =
          resolvePdfImageDataUrl(template.schoolHeader.logoUrl) ||
          `data:image/png;base64,${SCHOOL_LOGO_BASE64}`;
        const fmt = logoSrc.includes('image/jpeg') || logoSrc.includes('image/jpg') ? 'JPEG' : 'PNG';
        const wmW = wmSizeMm * 0.85;
        const wmH = wmSizeMm;
        doc.addImage(
          logoSrc,
          fmt,
          pageWidth / 2 - wmW / 2,
          pageHeight / 2 - wmH / 2,
          wmW,
          wmH,
          'SVA_WATERMARK_CREST',
          'FAST'
        );
      }
    } catch {
      // Skip watermark gracefully if headless PDF image/GState call fails
    } finally {
      try {
        (doc as any).restoreGraphicsState?.();
      } catch {
        // ignore
      }
    }
  }

  if (template.pageSetup.headerText.trim()) {
    doc.setFontSize(8.2);
    doc.setTextColor(90, 90, 90);
    drawTemplateText(
      doc,
      resolveMailMergeText(template.pageSetup.headerText, tokenMap, 'merged'),
      pageWidth / 2,
      5.2,
      template.typography.bodyFont,
      { align: 'center' }
    );
  }

  if (template.pageSetup.footerText.trim()) {
    doc.setFontSize(8.2);
    doc.setTextColor(90, 90, 90);
    drawTemplateText(
      doc,
      resolveMailMergeText(template.pageSetup.footerText, tokenMap, 'merged'),
      pageWidth / 2,
      pageHeight - 4.2,
      template.typography.bodyFont,
      { align: 'center' }
    );
  }
}

function renderTableByBorderStyle(
  doc: jsPDF,
  borderStyle: WordBorderStyle,
  options: {
    startY: number;
    marginX: number;
    tableWidth: number;
    head?: any[][];
    body: any[][];
    columnStyles?: Record<number, any>;
    cellPadding?: { top: number; bottom: number; left: number; right: number };
    fontSizePt?: number;
    fontName?: string;
    headerFillColor?: [number, number, number] | false;
    borderColorRgb?: [number, number, number];
  }
): number {
  if (borderStyle === 'double') {
    return renderDoubleBorderedAptosTable(doc, options);
  }
  return renderSingleBorderedAptosTable(doc, options);
}

function renderCustomBlocksForPlacementPdf(
  doc: jsPDF,
  template: ReportCardTemplateConfig,
  page: 1 | 2,
  placement: WordCustomElementBlock['placement'],
  startY: number,
  marginX: number,
  tableWidth: number,
  tokenMap: Record<string, string>,
  studentCtx?: { examCode: string; exam: ExamInfo; result: ComputedStudentResult }
): number {
  const blocks = (template.customBlocks || [])
    .filter((b) => b.page === page && b.placement === placement)
    .sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));
  if (blocks.length === 0) return startY;

  let curY = startY;
  const pageWidth = doc.internal.pageSize.getWidth();
  let inlineRowActive = false;
  let inlineRowStartY = curY;
  let inlineRowMaxEndY = curY;
  let inlineCursorX = marginX;
  const inlineColGapMm = 3.2;

  for (const block of blocks) {
    const isFree = block.layoutMode === 'free';
    const isInlineRow =
      !isFree &&
      (block.blockAlign === 'inline-row' || block.blockAlign === 'inline-3col') &&
      (block.widthPercent || 100) < 95;
    const gapMm = block.paddingSize === 'compact' ? 2.0 : block.paddingSize === 'spacious' ? 5.2 : 3.2;
    const cellPadY = block.paddingSize === 'compact' ? 1.3 : block.paddingSize === 'spacious' ? 3.2 : 2.0;

    const widthRatio = Math.max(0.15, Math.min(1, (block.widthPercent || 100) / 100));
    const blockTableWidth = Number((tableWidth * widthRatio).toFixed(2));
    const align: 'left' | 'center' | 'right' =
      block.alignment === 'center' || block.alignment === 'right' ? block.alignment : 'left';
    const effectiveHorizAlign =
      block.blockAlign && block.blockAlign !== 'inline-row' && block.blockAlign !== 'inline-3col'
        ? block.blockAlign
        : align;

    let blockMarginX = marginX;
    let blockY = curY + gapMm;

    if (isFree) {
      blockMarginX =
        typeof block.xMm === 'number'
          ? Math.max(4, Math.min(pageWidth - blockTableWidth - 4, block.xMm))
          : marginX;
      blockY = typeof block.yMm === 'number' ? Math.max(6, block.yMm) : curY + gapMm;
    } else if (isInlineRow) {
      if (!inlineRowActive) {
        inlineRowActive = true;
        inlineRowStartY = curY + gapMm;
        inlineRowMaxEndY = inlineRowStartY;
        inlineCursorX = marginX;
      } else if (inlineCursorX + blockTableWidth > marginX + tableWidth + 1.5) {
        // Wrap to next inline row
        curY = inlineRowMaxEndY;
        inlineRowStartY = curY + gapMm;
        inlineRowMaxEndY = inlineRowStartY;
        inlineCursorX = marginX;
      }
      blockMarginX = inlineCursorX;
      blockY = inlineRowStartY;
    } else {
      if (inlineRowActive) {
        curY = inlineRowMaxEndY;
        inlineRowActive = false;
      }
      blockMarginX =
        effectiveHorizAlign === 'center'
          ? marginX + (tableWidth - blockTableWidth) / 2
          : effectiveHorizAlign === 'right'
          ? marginX + (tableWidth - blockTableWidth)
          : marginX;
      blockY = curY + gapMm;
    }

    const blockFontStack = block.fontFamily || template.typography.bodyFont;
    const mappedBlockFont = resolvePdfFontForWebFont(doc, blockFontStack);
    const blockFontPt = pxToPdfPt(block.fontSizePx || template.typography.bodySizePx, 9.8);
    const titleX =
      align === 'center'
        ? blockMarginX + blockTableWidth / 2
        : align === 'right'
        ? blockMarginX + blockTableWidth
        : blockMarginX;

    if (block.kind === 'divider') {
      const divRgb = hexToRgbTuple(block.borderColor, [0, 0, 0]);
      doc.setDrawColor(divRgb[0], divRgb[1], divRgb[2]);
      if (block.borderStyle === 'double') {
        doc.setLineWidth(0.24);
        doc.line(blockMarginX, blockY, blockMarginX + blockTableWidth, blockY);
        doc.line(blockMarginX, blockY + 0.75, blockMarginX + blockTableWidth, blockY + 0.75);
        blockY += 2.2;
      } else {
        doc.setLineWidth(block.borderStyle === 'thick' ? 0.6 : 0.28);
        doc.line(blockMarginX, blockY, blockMarginX + blockTableWidth, blockY);
        blockY += 1.6;
      }
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    if (block.kind === 'image') {
      const imgH = Math.max(8, Math.min(64, (block.imageHeightPx || 72) * 0.264583));
      const imgW = imgH;
      const imgX =
        isFree && typeof block.xMm === 'number'
          ? blockMarginX
          : align === 'center'
          ? blockMarginX + blockTableWidth / 2 - imgW / 2
          : align === 'right'
          ? blockMarginX + blockTableWidth - imgW
          : blockMarginX;
      const imgSrc =
        resolvePdfImageDataUrl(block.imageUrl) ||
        `data:image/png;base64,${SCHOOL_LOGO_BASE64}`;
      const fmt = imgSrc.includes('image/jpeg') || imgSrc.includes('image/jpg') ? 'JPEG' : 'PNG';
      try {
        doc.addImage(imgSrc, fmt, imgX, blockY, imgW, imgH, `BLK_IMG_${block.id}`, 'FAST');
      } catch {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.35);
        doc.rect(imgX, blockY, imgW, imgH, 'S');
      }
      blockY += imgH + 2.2;
      const captionTitle = resolveMailMergeText(block.title, tokenMap, 'merged').trim();
      const captionBody = resolveMailMergeText(block.contentTemplate, tokenMap, 'merged').trim();
      if (captionTitle) {
        doc.setTextColor(...hexToRgbTuple(block.textColor, [0, 0, 0]));
        doc.setFontSize(Math.min(blockFontPt, 11));
        drawTemplateText(doc, captionTitle, titleX, blockY + 2.4, blockFontStack, {
          align,
          bold: Boolean(block.bold),
          italic: Boolean(block.italic),
        });
        blockY += 4.2;
      }
      if (captionBody) {
        doc.setTextColor(...hexToRgbTuple(block.textColor, [50, 50, 50]));
        doc.setFontSize(Math.min(blockFontPt, 9.8));
        drawTemplateText(doc, captionBody, titleX, blockY + 2.2, blockFontStack, {
          align,
          italic: Boolean(block.italic),
        });
        blockY += 4.0;
      }
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    if (block.kind === 'photo') {
      const photoH = Math.max(18, Math.min(58, (block.imageHeightPx || 96) * 0.264583));
      const photoW = Number((photoH * 0.78).toFixed(2));
      const photoX =
        isFree && typeof block.xMm === 'number'
          ? blockMarginX
          : align === 'center'
          ? blockMarginX + blockTableWidth / 2 - photoW / 2
          : align === 'right'
          ? blockMarginX + blockTableWidth - photoW
          : blockMarginX;
      const borderRgb = hexToRgbTuple(block.borderColor, [15, 23, 42]);
      const radiusMm = block.borderRadiusPx ? Math.min(4, block.borderRadiusPx * 0.22) : 0;
      const bgRgb = hexToRgbTuple(block.backgroundColor, [248, 250, 252]);

      doc.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
      doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
      doc.setLineWidth(block.borderStyle === 'thick' ? 0.55 : block.borderStyle === 'none' ? 0 : 0.3);
      if (block.borderStyle !== 'none') {
        if (radiusMm > 0) {
          doc.roundedRect(photoX, blockY, photoW, photoH, radiusMm, radiusMm, 'FD');
        } else {
          doc.rect(photoX, blockY, photoW, photoH, 'FD');
        }
      } else {
        doc.rect(photoX, blockY, photoW, photoH, 'F');
      }

      const photoSrc =
        resolvePdfImageDataUrl(block.imageUrl) ||
        resolvePdfImageDataUrl(studentCtx?.result?.student?.photoUrl) ||
        undefined;
      if (photoSrc) {
        const fmt = photoSrc.includes('image/jpeg') || photoSrc.includes('image/jpg') ? 'JPEG' : 'PNG';
        try {
          doc.addImage(photoSrc, fmt, photoX + 0.6, blockY + 0.6, photoW - 1.2, photoH - 1.2, `BLK_PHOTO_${block.id}`, 'FAST');
        } catch {
          // keep clean framed box
        }
      } else {
        doc.setFontSize(7.2);
        doc.setTextColor(100, 116, 139);
        doc.text('Student Photo', photoX + photoW / 2, blockY + photoH / 2 + 1.2, { align: 'center' });
      }

      blockY += photoH + 2.2;
      const photoCaption = resolveMailMergeText(block.title || '', tokenMap, 'merged').trim();
      if (photoCaption) {
        doc.setTextColor(...hexToRgbTuple(block.textColor, [15, 23, 42]));
        doc.setFontSize(Math.min(blockFontPt, 8.5));
        drawTemplateText(doc, photoCaption, photoX + photoW / 2, blockY + 1.8, blockFontStack, {
          align: 'center',
          bold: Boolean(block.bold),
        });
        blockY += 3.6;
      }
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    if (block.kind === 'qr') {
      const qrSizeMm = Math.max(14, Math.min(36, (block.imageHeightPx || 72) * 0.264583));
      const padMm = 1.6;
      const caption = resolveMailMergeText(
        block.title || 'Scan to Verify · {{Verification_Code}}',
        tokenMap,
        'merged'
      ).trim();
      const captionH = caption ? 4.4 : 0;
      const boxW = Math.max(qrSizeMm + padMm * 2, isFree ? Math.min(blockTableWidth, qrSizeMm + 12) : qrSizeMm + padMm * 2);
      const boxH = qrSizeMm + padMm * 2 + captionH;
      const boxX =
        isFree && typeof block.xMm === 'number'
          ? blockMarginX
          : align === 'center'
          ? blockMarginX + blockTableWidth / 2 - boxW / 2
          : align === 'right'
          ? blockMarginX + blockTableWidth - boxW
          : blockMarginX;

      const qrPayload = studentCtx
        ? buildReportCardVerificationPayload({
            examId: studentCtx.examCode,
            examInfo: studentCtx.exam,
            result: studentCtx.result,
          }).payload
        : resolveMailMergeText(
            block.contentTemplate || 'SVA|{{Student_Name}}|{{Roll_No}}|{{Verification_Code}}',
            tokenMap,
            'merged'
          );
      const matrix = buildQrMatrix(qrPayload);

      const bgRgb = hexToRgbTuple(block.backgroundColor, [255, 255, 255]);
      const borderRgb = hexToRgbTuple(block.borderColor, [148, 163, 184]);
      const radiusMm = block.borderRadiusPx ? Math.min(4, block.borderRadiusPx * 0.22) : 0;
      doc.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
      doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
      doc.setLineWidth(block.borderStyle === 'none' ? 0 : 0.3);
      if (block.borderStyle !== 'none') {
        if (radiusMm > 0) {
          doc.roundedRect(boxX, blockY, boxW, boxH, radiusMm, radiusMm, 'FD');
        } else {
          doc.rect(boxX, blockY, boxW, boxH, 'FD');
        }
      } else {
        doc.rect(boxX, blockY, boxW, boxH, 'F');
      }

      if (matrix.size > 0) {
        const cellMm = qrSizeMm / matrix.size;
        const originX = boxX + (boxW - qrSizeMm) / 2;
        const originY = blockY + padMm;
        doc.setFillColor(15, 23, 42);
        for (let r = 0; r < matrix.size; r++) {
          for (let c = 0; c < matrix.size; c++) {
            if (matrix.modules[r][c]) {
              doc.rect(originX + c * cellMm, originY + r * cellMm, cellMm + 0.02, cellMm + 0.02, 'F');
            }
          }
        }
      }

      if (caption) {
        doc.setFontSize(5.8);
        doc.setTextColor(...hexToRgbTuple(block.textColor, [51, 65, 85]));
        doc.text(caption.slice(0, 38), boxX + boxW / 2, blockY + qrSizeMm + padMm + 3.0, {
          align: 'center',
        });
        doc.setTextColor(0, 0, 0);
      }

      blockY += boxH + 1.8;
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    if (block.kind === 'table') {
      if (block.title.trim()) {
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(blockFontPt);
        drawTemplateText(
          doc,
          resolveMailMergeText(block.title, tokenMap, 'merged'),
          titleX,
          blockY + 2.8,
          blockFontStack,
          { align, bold: true }
        );
        blockY += 4.2;
      }
      const headerFillHex =
        block.tableHeaderShading && block.tableHeaderShading.toUpperCase() !== '#FFFFFF'
          ? block.tableHeaderShading
          : block.backgroundColor && block.backgroundColor.toUpperCase() !== '#FFFFFF'
          ? block.backgroundColor
          : undefined;
      const zebraFillHex =
        block.tableZebraColor && block.tableZebraColor.toUpperCase() !== '#FFFFFF'
          ? block.tableZebraColor
          : undefined;
      const bodyFillHex =
        block.backgroundColor && block.backgroundColor.toUpperCase() !== '#FFFFFF'
          ? block.backgroundColor
          : undefined;
      const headerTextRgb = hexToRgbTuple(block.tableHeaderTextColor || block.textColor, [0, 0, 0]);
      const bodyTextRgb = hexToRgbTuple(block.textColor, [0, 0, 0]);

      const totalRows = (block.tableRows || []).length;
      const colCount = (block.tableRows || [])[0]?.cells.length || 1;
      const colWidthPercents = computeTableColumnWidthPercents(
        colCount,
        block.tableColumnRatioPreset
      );
      const customColumnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right' }> = {};
      colWidthPercents.forEach((pct, cIdx) => {
        customColumnStyles[cIdx] = {
          cellWidth: Number(((blockTableWidth * pct) / 100).toFixed(2)),
          halign:
            block.tableColumnRatioPreset === 'subject-wide' && cIdx === 0
              ? 'left'
              : block.alignment === 'justify'
              ? 'left'
              : block.alignment || 'center',
        };
      });

      const blockBorderRgb = hexToRgbTuple(block.borderColor, [0, 0, 0]);
      const isStdFont =
        mappedBlockFont.fontName === 'helvetica' ||
        mappedBlockFont.fontName === 'times' ||
        mappedBlockFont.fontName === 'courier';

      const rows = (block.tableRows || []).map((r, rIdx) => {
        const hasMergedTopBanner = Boolean(block.firstRowMergedBanner) && totalRows >= 2;
        const isMergedTopBannerRow = hasMergedTopBanner && rIdx === 0;
        const isHeaderRow = rIdx === 0 || (hasMergedTopBanner && rIdx === 1);
        const isHighlightedFooterRow =
          Boolean(block.highlightLastRow) && totalRows > 1 && rIdx === totalRows - 1;
        const bodyRowOffset = hasMergedTopBanner ? rIdx - 1 : rIdx;
        const isZebraRow = !isHeaderRow && !isHighlightedFooterRow && bodyRowOffset > 0 && bodyRowOffset % 2 === 0;
        const rowFill =
          isHeaderRow || isHighlightedFooterRow
            ? headerFillHex
              ? hexToRgbTuple(headerFillHex)
              : isHighlightedFooterRow
              ? hexToRgbTuple('#F1F5F9')
              : false
            : isZebraRow && zebraFillHex
            ? hexToRgbTuple(zebraFillHex)
            : bodyFillHex && !block.tableHeaderShading
            ? false
            : bodyFillHex
            ? hexToRgbTuple(bodyFillHex)
            : false;
        const rowTextRgb = isHeaderRow || isHighlightedFooterRow ? headerTextRgb : bodyTextRgb;

        if (isMergedTopBannerRow) {
          const bannerCellOverride = block.cellStyles?.['0:0'];
          const bannerFill =
            bannerCellOverride?.bgColor && bannerCellOverride.bgColor.toUpperCase() !== '#FFFFFF'
              ? hexToRgbTuple(bannerCellOverride.bgColor)
              : rowFill;
          const bannerTextRgb = bannerCellOverride?.textColor
            ? hexToRgbTuple(bannerCellOverride.textColor, rowTextRgb)
            : rowTextRgb;
          return [
            {
              content: resolveMailMergeText(r.cells[0] || '', tokenMap, 'merged'),
              colSpan: Math.max(1, r.cells.length),
              styles: {
                halign: bannerCellOverride?.align || ('center' as const),
                fillColor: bannerFill,
                textColor: bannerTextRgb,
                fontStyle: isStdFont ? 'bold' : 'normal',
              },
            },
          ];
        }

        return r.cells.map((c, cIdx) => {
          const cellOverride = block.cellStyles?.[`${rIdx}:${cIdx}`];
          const cellFill =
            cellOverride?.bgColor && cellOverride.bgColor.toUpperCase() !== '#FFFFFF'
              ? hexToRgbTuple(cellOverride.bgColor)
              : rowFill;
          const cellTextRgb = cellOverride?.textColor
            ? hexToRgbTuple(cellOverride.textColor, rowTextRgb)
            : rowTextRgb;
          const cellBold =
            cellOverride?.bold !== undefined
              ? cellOverride.bold
              : Boolean(block.bold) || isHeaderRow || isHighlightedFooterRow;
          const cellAlign =
            cellOverride?.align ||
            (block.tableColumnRatioPreset === 'subject-wide' && cIdx === 0
              ? 'left'
              : block.alignment === 'justify'
              ? 'left'
              : block.alignment || 'center');
          return {
            content: resolveMailMergeText(c, tokenMap, 'merged'),
            styles: {
              halign: cellAlign,
              fillColor: cellFill,
              textColor: cellTextRgb,
              fontStyle: isStdFont && cellBold ? 'bold' : 'normal',
            },
          };
        });
      });
      if (rows.length > 0) {
        blockY = renderTableByBorderStyle(doc, block.borderStyle || 'double', {
          startY: blockY,
          marginX: blockMarginX,
          tableWidth: blockTableWidth,
          fontSizePt: Math.min(blockFontPt, 10.5),
          fontName: mappedBlockFont.fontName,
          cellPadding: { top: cellPadY, bottom: cellPadY, left: 2.2, right: 2.2 },
          columnStyles: customColumnStyles,
          borderColorRgb: blockBorderRgb,
          body: rows,
        });
      }
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    if (block.kind === 'shape') {
      const shapeTitle = applyWordTextTransform(
        resolveMailMergeText(block.title, tokenMap, 'merged').trim(),
        block.textTransform
      );
      const shapeBody = applyWordTextTransform(
        formatWordListLines(
          resolveMailMergeText(block.contentTemplate, tokenMap, 'merged').trim(),
          block.listStyle
        ).join('\n'),
        block.textTransform
      ).trim();

      const shapeH = Math.max(
        block.shapeType === 'accent-bar' ? 2.5 : 8,
        (block.minHeightPx || (block.shapeType === 'circle' ? 88 : 44)) * 0.264583
      );
      const fillHex = block.backgroundColor && block.backgroundColor !== 'transparent' ? block.backgroundColor : undefined;
      const borderRgb = hexToRgbTuple(block.borderColor, [15, 23, 42]);
      const strokeW =
        block.borderStyle === 'none'
          ? 0
          : block.borderWidthPx !== undefined
          ? Math.max(0.18, block.borderWidthPx * 0.24)
          : block.borderStyle === 'thick'
          ? 0.6
          : 0.3;

      if (fillHex) {
        const fRgb = hexToRgbTuple(fillHex, [239, 246, 255]);
        doc.setFillColor(fRgb[0], fRgb[1], fRgb[2]);
      }
      if (strokeW > 0) {
        doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
        doc.setLineWidth(strokeW);
      }
      const mode = fillHex && strokeW > 0 ? 'FD' : fillHex ? 'F' : strokeW > 0 ? 'S' : null;
      if (mode) {
        if (block.shapeType === 'circle') {
          const rx = blockTableWidth / 2;
          const ry = shapeH / 2;
          doc.ellipse(blockMarginX + rx, blockY + ry, rx, ry, mode);
        } else {
          const rMm =
            block.shapeType === 'pill'
              ? shapeH / 2
              : Math.min(shapeH / 2, Math.max(0, (block.borderRadiusPx || 0) * 0.264583));
          if (rMm >= 0.5) {
            doc.roundedRect(blockMarginX, blockY, blockTableWidth, shapeH, rMm, rMm, mode);
          } else {
            doc.rect(blockMarginX, blockY, blockTableWidth, shapeH, mode);
          }
        }
      }

      if (shapeTitle || shapeBody) {
        const textRgb = hexToRgbTuple(block.textColor, [15, 23, 42]);
        doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
        doc.setFontSize(blockFontPt);
        const cx =
          align === 'center'
            ? blockMarginX + blockTableWidth / 2
            : align === 'right'
            ? blockMarginX + blockTableWidth - 2.4
            : blockMarginX + 2.4;
        const midY = blockY + shapeH / 2;
        if (shapeTitle && shapeBody) {
          drawTemplateText(doc, shapeTitle, cx, midY - 1.2, blockFontStack, {
            align,
            bold: true,
            italic: Boolean(block.italic),
          });
          doc.setFontSize(Math.max(7.5, blockFontPt - 1.5));
          drawTemplateText(doc, shapeBody, cx, midY + 3.4, blockFontStack, {
            align,
            bold: Boolean(block.bold),
            italic: Boolean(block.italic),
          });
        } else {
          drawTemplateText(doc, shapeTitle || shapeBody, cx, midY + 1.4, blockFontStack, {
            align,
            bold: Boolean(block.bold) || Boolean(shapeTitle),
            italic: Boolean(block.italic),
          });
        }
        doc.setTextColor(0, 0, 0);
      }

      blockY += shapeH + 1.4;
      if (!isFree) {
        if (isInlineRow) {
          inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
          inlineCursorX += blockTableWidth + inlineColGapMm;
        } else {
          curY = blockY;
        }
      }
      continue;
    }

    // banner or text block
    const resolvedTitle = applyWordTextTransform(
      resolveMailMergeText(block.title, tokenMap, 'merged').trim(),
      block.textTransform
    );
    const resolvedBodyRaw = resolveMailMergeText(block.contentTemplate, tokenMap, 'merged').trim();
    const resolvedBody = applyWordTextTransform(
      formatWordListLines(resolvedBodyRaw, block.listStyle).join('\n'),
      block.textTransform
    );
    const combinedRows: any[][] = [];
    const blockBorderRgb = hexToRgbTuple(block.borderColor, [0, 0, 0]);
    const radiusMm = Math.min(8, Math.max(0, (block.borderRadiusPx || 0) * 0.264583));

    if (resolvedTitle) {
      combinedRows.push([
        {
          content: resolvedTitle,
          styles: {
            halign: align,
            fillColor:
              block.backgroundColor && block.backgroundColor.toUpperCase() !== '#FFFFFF'
                ? hexToRgbTuple(block.backgroundColor)
                : false,
            textColor: hexToRgbTuple(block.textColor, [0, 0, 0]),
          },
        },
      ]);
    }
    if (resolvedBody) {
      combinedRows.push([
        {
          content: resolvedBody,
          styles: {
            halign: align,
            fillColor:
              block.backgroundColor && block.backgroundColor.toUpperCase() !== '#FFFFFF'
                ? hexToRgbTuple(block.backgroundColor)
                : false,
            textColor: hexToRgbTuple(block.textColor, [0, 0, 0]),
          },
        },
      ]);
    }
    if (combinedRows.length > 0) {
      const bannerStartY = blockY;
      const hasBannerCrest = Boolean(block.showBannerLogo);
      const bannerPadLeft = hasBannerCrest ? 14.5 : 2.2;
      if (radiusMm >= 0.8) {
        // Rounded Canva card container with optional fill + colored border
        const textLines: string[] = [];
        doc.setFontSize(blockFontPt);
        if (resolvedTitle) {
          textLines.push(
            ...doc.splitTextToSize(resolvedTitle, Math.max(20, blockTableWidth - bannerPadLeft - 4))
          );
        }
        if (resolvedBody) {
          textLines.push(
            ...doc.splitTextToSize(resolvedBody, Math.max(20, blockTableWidth - bannerPadLeft - 4))
          );
        }
        const lineHeightMult = block.lineHeight ? Math.max(1, Math.min(2.4, block.lineHeight)) : 1.35;
        const lineStepMm = Math.max(3.6, blockFontPt * 0.34 * lineHeightMult);
        const cardH = Math.max(
          (block.minHeightPx || 0) * 0.264583,
          textLines.length * lineStepMm + cellPadY * 2 + 2.5
        );
        const hasFill =
          Boolean(block.backgroundColor) && block.backgroundColor?.toUpperCase() !== '#FFFFFF';
        if (hasFill) {
          const fillRgb = hexToRgbTuple(block.backgroundColor, [248, 250, 252]);
          doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
        }
        if (block.borderStyle !== 'none') {
          doc.setDrawColor(blockBorderRgb[0], blockBorderRgb[1], blockBorderRgb[2]);
          doc.setLineWidth(
            block.borderWidthPx !== undefined
              ? Math.max(0.18, block.borderWidthPx * 0.24)
              : block.borderStyle === 'thick'
              ? 0.6
              : 0.28
          );
        }
        const drawMode =
          hasFill && block.borderStyle !== 'none'
            ? 'FD'
            : hasFill
            ? 'F'
            : block.borderStyle !== 'none'
            ? 'S'
            : null;
        if (drawMode) {
          doc.roundedRect(
            blockMarginX,
            bannerStartY,
            blockTableWidth,
            cardH,
            radiusMm,
            radiusMm,
            drawMode
          );
        }
        const textRgb = hexToRgbTuple(block.textColor, [0, 0, 0]);
        doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
        let lineY = bannerStartY + cellPadY + lineStepMm * 0.78;
        const textX =
          align === 'center'
            ? blockMarginX + (hasBannerCrest ? bannerPadLeft / 2 : 0) + blockTableWidth / 2
            : align === 'right'
            ? blockMarginX + blockTableWidth - 2.4
            : blockMarginX + bannerPadLeft;
        const titleLineCount = resolvedTitle
          ? doc.splitTextToSize(resolvedTitle, Math.max(20, blockTableWidth - bannerPadLeft - 4)).length
          : 0;
        textLines.forEach((ln, idx) => {
          drawTemplateText(doc, ln, textX, lineY, blockFontStack, {
            align,
            bold: Boolean(block.bold) || idx < titleLineCount,
            italic: Boolean(block.italic),
          });
          lineY += lineStepMm;
        });
        blockY = bannerStartY + cardH;
      } else {
        blockY = renderTableByBorderStyle(doc, block.borderStyle || 'double', {
          startY: blockY,
          marginX: blockMarginX,
          tableWidth: blockTableWidth,
          fontSizePt: blockFontPt,
          fontName: mappedBlockFont.fontName,
          cellPadding: { top: cellPadY, bottom: cellPadY, left: bannerPadLeft, right: 2.2 },
          borderColorRgb: blockBorderRgb,
          body: combinedRows,
        });
      }

      if (hasBannerCrest) {
        try {
          const logoSrc =
            resolvePdfImageDataUrl(block.imageUrl) ||
            resolvePdfImageDataUrl(template.schoolHeader.logoUrl) ||
            `data:image/png;base64,${SCHOOL_LOGO_BASE64}`;
          const bannerH = Math.max(8, blockY - bannerStartY);
          const logoMm = Math.max(
            7.5,
            Math.min(bannerH - 1.8, ((block.bannerLogoSizePx || 44) * 0.24))
          );
          const logoY = bannerStartY + Math.max(0.8, (bannerH - logoMm) / 2);
          doc.addImage(
            logoSrc,
            'PNG',
            blockMarginX + 2.4,
            logoY,
            logoMm,
            logoMm,
            `BLK_BANNER_LOGO_${block.id}`,
            'FAST'
          );
        } catch {
          // Safe fallback if logo data URL fails
        }
      }
    }
    if (!isFree) {
      if (isInlineRow) {
        inlineRowMaxEndY = Math.max(inlineRowMaxEndY, blockY);
        inlineCursorX += blockTableWidth + inlineColGapMm;
      } else {
        curY = blockY;
      }
    }
  }

  if (inlineRowActive) {
    curY = inlineRowMaxEndY;
  }

  return curY;
}

function renderVerificationQrPdf(
  doc: jsPDF,
  template: ReportCardTemplateConfig,
  examCode: string,
  exam: ExamInfo,
  result: ComputedStudentResult,
  pageWidth: number,
  pageHeight: number,
  tableMarginX: number,
  tokenMap: Record<string, string>,
  targetPage: 1 | 2
) {
  const qrCfg = template.pageSetup.verificationQr;
  if (!qrCfg?.enabled) return;
  const effectivePlacement =
    qrCfg.placement === 'page2BottomRight' && !template.pageSetup.showPage2GradingAndSignatures
      ? 'page1BottomRight'
      : qrCfg.placement;
  if (
    (targetPage === 1 && effectivePlacement !== 'page1BottomRight') ||
    (targetPage === 2 && effectivePlacement !== 'page2BottomRight')
  ) {
    return;
  }

  const { payload } = buildReportCardVerificationPayload({
    examId: examCode,
    examInfo: exam,
    result,
  });
  const matrix = buildQrMatrix(payload);
  if (matrix.size <= 0) return;

  const qrSizeMm = Math.max(12, Math.min(26, (qrCfg.sizePx || 64) * 0.264));
  const padMm = 1.4;
  const captionH = 4.2;
  const boxW = qrSizeMm + padMm * 2;
  const boxH = qrSizeMm + padMm * 2 + captionH;
  const boxX = pageWidth - tableMarginX - boxW;
  const footerReserve = template.pageSetup.footerText?.trim() ? 15 : 10;
  const boxY = pageHeight - footerReserve - boxH;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.28);
  doc.rect(boxX, boxY, boxW, boxH, 'FD');

  const cellMm = qrSizeMm / matrix.size;
  const originX = boxX + padMm;
  const originY = boxY + padMm;
  doc.setFillColor(15, 23, 42);
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.modules[r][c]) {
        doc.rect(originX + c * cellMm, originY + r * cellMm, cellMm + 0.02, cellMm + 0.02, 'F');
      }
    }
  }

  const caption = resolveMailMergeText(
    qrCfg.caption || 'Scan to Verify · {{Verification_Code}}',
    tokenMap,
    'merged'
  ).trim();
  if (caption) {
    doc.setFontSize(5.4);
    doc.setTextColor(51, 65, 85);
    doc.text(caption.slice(0, 32), boxX + boxW / 2, boxY + qrSizeMm + padMm + 2.8, {
      align: 'center',
    });
    doc.setTextColor(0, 0, 0);
  }
}

export function renderCustomWordTemplateReportCardPages(
  doc: jsPDF,
  exam: ExamInfo,
  result: ComputedStudentResult,
  template: ReportCardTemplateConfig,
  multiExamContext?: MultiExamPdfContext
) {
  // Exact 1:1 delegation for Saraswati Vidya Academy Official SA Report Book & Official PT Report Card
  if (template.officialExactLayout === 'sva-sa-book') {
    const cleanAddr = template.schoolHeader.addressLine
      ? template.schoolHeader.addressLine.replace(/^Address:\s*/i, '').trim()
      : '';
    const mergedExam: ExamInfo = {
      ...exam,
      schoolName: template.schoolHeader.schoolName?.trim() || exam.schoolName,
      schoolAddress: cleanAddr || exam.schoolAddress,
      schoolEmail: template.schoolHeader.emailLine?.trim() || exam.schoolEmail,
    };
    renderSaReportBookPages(doc, mergedExam, result, {
      showSubjectRemarks: template.subjectsTable.showRemarks,
      showClassTeacherRemarks: template.summaryAndRemarks.showRemarksTable,
    });
    return;
  }

  if (
    template.officialExactLayout === 'sva-pt-card' &&
    (!template.customBlocks || template.customBlocks.length === 0) &&
    (!template.pageSetup.canvaLayoutStyle || template.pageSetup.canvaLayoutStyle === 'classic') &&
    !template.schoolHeader.showStudentPhotoBox &&
    !template.page2.customGradingRows
  ) {
    const cleanAddr = template.schoolHeader.addressLine
      ? template.schoolHeader.addressLine.replace(/^Address:\s*/i, '').trim()
      : '';
    const mergedExam: ExamInfo = {
      ...exam,
      schoolName: template.schoolHeader.schoolName?.trim() || exam.schoolName,
      schoolAddress: cleanAddr || exam.schoolAddress,
      schoolEmail: template.schoolHeader.emailLine?.trim() || exam.schoolEmail,
    };
    renderPtReportCardPages(doc, mergedExam, result, {
      showSubjectRemarks: template.subjectsTable.showRemarks,
      showClassTeacherRemarks: template.summaryAndRemarks.showRemarksTable,
    });
    return;
  }

  registerUploadedTemplateFonts(doc, template);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const examCode = exam.examCode || exam.examName || 'PT-1';
  const tokenMap = buildMailMergeTokenMap({
    result,
    examId: examCode,
    examInfo: exam,
  });

  // Precompute cumulative summary if Annual Multi-Term Mode is enabled
  let cumulativeSummary: StudentCumulativeSummary | null = null;
  if (template.cumulative?.enabled && template.cumulative.terms.length > 0) {
    const isPt = isPtExam(examCode);
    const includeCs = hasCsInPtExam(result.student.section || result.student.class);
    const subjNames = result.subjectDetails
      .filter((s) => {
        if (!isPt || includeCs) return true;
        const lower = s.name.trim().toLowerCase();
        return lower !== 'computer science' && lower !== 'cs';
      })
      .map((s) => s.name);
    cumulativeSummary = computeStudentCumulativeSummary({
      studentId: result.student.id,
      studentSection: result.student.section || result.student.class,
      subjects: subjNames,
      allExamMarks: multiExamContext?.allExamMarks,
      examConfigs: multiExamContext?.examConfigs,
      cumulative: template.cumulative,
      fallbackResult: result,
    });
    if (cumulativeSummary.rows.some((r) => r.finalGrade !== '-')) {
      tokenMap['{{Percentage}}'] = `${cumulativeSummary.overallWeightedPercent.toFixed(2)}%`;
      tokenMap['{{Grade}}'] = cumulativeSummary.overallFinalGrade;
      tokenMap['{{Result_Status}}'] = cumulativeSummary.overallStatus;
      tokenMap['{{Promotion_Status}}'] =
        cumulativeSummary.overallStatus === 'PASS'
          ? 'Promoted to Next Class'
          : cumulativeSummary.overallStatus === 'ABSENT'
          ? 'Result Withheld (Absent)'
          : 'Needs Improvement / Compartment';
    }
  }

  // Page 1 background & outer frame
  renderTemplatePageBackgroundAndFrame(doc, template, tokenMap);

  const { schoolHeader, typography, titleBlock, studentTable, subjectsTable, summaryAndRemarks, page2 } = template;
  const tableMarginX = Math.max(10, Math.min(24, template.pageSetup.margins.leftMm || 14));
  const tableWidth = pageWidth - tableMarginX * 2;
  const mappedBodyFont = resolvePdfFontForWebFont(doc, typography.bodyFont);
  const bodyFontSizePt = pxToPdfPt(typography.bodySizePx, 10.5);
  const subjectFontSizePt = pxToPdfPt(typography.subjectTableSizePx, 10.2);

  let curY = Math.max(10, template.pageSetup.margins.topMm || 12);

  // 1. Custom School Header
  if (schoolHeader.visible !== false) {
    if (schoolHeader.showLogo) {
      try {
        const logoSrc =
          resolvePdfImageDataUrl(schoolHeader.logoUrl) ||
          `data:image/png;base64,${SCHOOL_LOGO_BASE64}`;
        const hasCustomLogoPos =
          typeof schoolHeader.logoXMm === 'number' && typeof schoolHeader.logoYMm === 'number';
        const logoMm = hasCustomLogoPos
          ? Math.max(8, Math.min(70, (schoolHeader.logoSizePx || 68) / 3.7795275591))
          : Math.max(10, Math.min(28, (schoolHeader.logoSizePx || 68) * 0.24));
        const logoX = hasCustomLogoPos
          ? Math.max(0, Math.min(pageWidth - logoMm, schoolHeader.logoXMm!))
          : tableMarginX + 3;
        const logoY = hasCustomLogoPos
          ? Math.max(0, Math.min(pageHeight - logoMm, schoolHeader.logoYMm!))
          : 9.2;
        const logoFmt =
          logoSrc.includes('image/jpeg') || logoSrc.includes('image/jpg') ? 'JPEG' : 'PNG';
        doc.addImage(
          logoSrc,
          logoFmt,
          logoX,
          logoY,
          logoMm,
          hasCustomLogoPos ? logoMm : logoMm * 1.15,
          `SVA_TPL_LOGO_${Math.round(logoMm)}`,
          'FAST'
        );
      } catch {
        doc.setDrawColor(39, 69, 123);
        doc.setLineWidth(0.6);
        doc.circle(tableMarginX + 10, 18, 6.2, 'S');
      }
    }

    const headerAlign = schoolHeader.alignment || 'center';
    const headerAnchorX =
      headerAlign === 'left'
        ? tableMarginX + (schoolHeader.showLogo ? 22 : 0)
        : headerAlign === 'right'
        ? pageWidth - tableMarginX
        : pageWidth / 2 + (schoolHeader.showLogo ? 4.5 : 0);

    const [sr, sg, sb] = hexToRgbTuple(typography.schoolNameColor, [39, 69, 123]);
    doc.setFontSize(pxToPdfPt(typography.schoolNameSizePx, 25.2));
    doc.setTextColor(sr, sg, sb);
    drawTemplateText(
      doc,
      resolveMailMergeText(schoolHeader.schoolName || exam.schoolName, tokenMap, 'merged'),
      headerAnchorX,
      15.8,
      typography.schoolNameFont,
      { align: headerAlign, bold: true }
    );

    doc.setFontSize(pxToPdfPt(typography.affiliationSizePx, 8.4));
    doc.setTextColor(0, 0, 0);
    drawTemplateText(
      doc,
      resolveMailMergeText(schoolHeader.affiliationLine, tokenMap, 'merged'),
      headerAnchorX,
      20.8,
      typography.affiliationFont,
      { align: headerAlign, bold: true }
    );

    doc.setFontSize(pxToPdfPt(typography.addressSizePx, 10.8));
    drawTemplateText(
      doc,
      resolveMailMergeText(schoolHeader.addressLine, tokenMap, 'merged'),
      headerAnchorX,
      25.5,
      typography.addressFont,
      { align: headerAlign }
    );

    const emailAddress = resolveMailMergeText(schoolHeader.emailLine.replace(/^Email Id:\s*/i, ''), tokenMap, 'merged');
    const emailLabel = 'Email Id: ';
    const mappedAddr = resolvePdfFontForWebFont(doc, typography.addressFont);
    setFontSafe(doc, mappedAddr.fontName, mappedAddr.fontStyle);
    doc.setFontSize(pxToPdfPt(typography.addressSizePx, 10.8));
    const labelW = doc.getTextWidth(emailLabel);
    const emailW = doc.getTextWidth(emailAddress);
    const totalEmailW = labelW + emailW;
    const emailStartX =
      headerAlign === 'left'
        ? headerAnchorX
        : headerAlign === 'right'
        ? headerAnchorX - totalEmailW
        : headerAnchorX - totalEmailW / 2;
    doc.setTextColor(0, 0, 0);
    doc.text(emailLabel, emailStartX, 30.2);
    doc.setTextColor(0, 0, 255);
    doc.text(emailAddress, emailStartX + labelW, 30.2);
    doc.setDrawColor(0, 0, 255);
    doc.setLineWidth(0.24);
    doc.line(emailStartX + labelW, 30.9, emailStartX + totalEmailW, 30.9);

    if (schoolHeader.showStudentPhotoBox) {
      const boxW = Math.max(
        10,
        Math.min(64, (schoolHeader.studentPhotoWidthPx ?? 70) / 3.7795275591)
      );
      const boxH = Math.max(
        10,
        Math.min(76, (schoolHeader.studentPhotoHeightPx ?? 82) / 3.7795275591)
      );
      const hasCustomPhotoPos =
        typeof schoolHeader.studentPhotoXMm === 'number' &&
        typeof schoolHeader.studentPhotoYMm === 'number';
      const boxX = hasCustomPhotoPos
        ? Math.max(0, Math.min(pageWidth - boxW, schoolHeader.studentPhotoXMm!))
        : pageWidth - tableMarginX - boxW;
      const boxY = hasCustomPhotoPos
        ? Math.max(0, Math.min(pageHeight - boxH, schoolHeader.studentPhotoYMm!))
        : 9.5;
      const [br, bg, bb] = hexToRgbTuple(
        schoolHeader.studentPhotoBorderColor || '#475569',
        [71, 85, 105]
      );
      const borderWidthMm =
        schoolHeader.studentPhotoBorderWidthPx !== undefined
          ? Math.max(0, Math.min(1.6, schoolHeader.studentPhotoBorderWidthPx * 0.28))
          : 0.32;
      const photoShape = schoolHeader.studentPhotoShape || 'rect';

      let photoRendered = false;
      const resolvedStudentPhoto = resolvePdfImageDataUrl(result.student.photoUrl);
      if (resolvedStudentPhoto) {
        try {
          const imgFmt = resolvedStudentPhoto.includes('image/png') ? 'PNG' : 'JPEG';
          doc.addImage(
            resolvedStudentPhoto,
            imgFmt,
            boxX + 0.5,
            boxY + 0.5,
            Math.max(4, boxW - 1),
            Math.max(4, boxH - 1),
            `STU_PHOTO_${result.student.id}`,
            'FAST'
          );
          photoRendered = true;
        } catch {
          photoRendered = false;
        }
      }

      if (borderWidthMm > 0) {
        doc.setDrawColor(br, bg, bb);
        doc.setLineWidth(borderWidthMm);
        if (photoShape === 'rounded') {
          doc.roundedRect(boxX, boxY, boxW, boxH, 2.5, 2.5, 'S');
        } else if (photoShape === 'circle' || photoShape === 'oval') {
          doc.ellipse(boxX + boxW / 2, boxY + boxH / 2, boxW / 2, boxH / 2, 'S');
        } else {
          doc.rect(boxX, boxY, boxW, boxH, 'S');
        }
      }

      if (!photoRendered) {
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        const photoLabel = (schoolHeader.studentPhotoLabel || 'Paste Student Photo').trim();
        const lines = doc.splitTextToSize(photoLabel, Math.max(8, boxW - 2.5));
        doc.text(lines, boxX + boxW / 2, boxY + boxH / 2, {
          align: 'center',
          baseline: 'middle',
        });
        doc.setTextColor(0, 0, 0);
      }
    }

    if (schoolHeader.showBottomRule) {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.42);
      doc.line(tableMarginX, 33.8, pageWidth - tableMarginX, 33.8);
    }

    curY = 33.8;
  }

  // 2. Title Block
  if (titleBlock.visible !== false) {
    const titleAlign = titleBlock.alignment || 'center';
    const titleX =
      titleAlign === 'left'
        ? tableMarginX
        : titleAlign === 'right'
        ? pageWidth - tableMarginX
        : pageWidth / 2;
    doc.setTextColor(0, 0, 0);
    if (titleBlock.reportTitle.trim()) {
      doc.setFontSize(pxToPdfPt(typography.reportTitleSizePx, 11.5));
      drawTemplateText(
        doc,
        resolveMailMergeText(titleBlock.reportTitle, tokenMap, 'merged'),
        titleX,
        curY + 6.5,
        typography.bodyFont,
        { align: titleAlign, bold: true }
      );
    }
    const resolvedExamHeading = resolveMailMergeText(
      titleBlock.examHeadingTemplate,
      tokenMap,
      'merged'
    );
    if (resolvedExamHeading.trim()) {
      doc.setFontSize(pxToPdfPt(typography.examHeadingSizePx, 14.5));
      drawTemplateText(
        doc,
        resolvedExamHeading,
        titleX,
        curY + 12.8,
        typography.bodyFont,
        { align: titleAlign, bold: true }
      );
    }
    curY += 15.8;

    if (titleBlock.subtitleText.trim()) {
      doc.setFontSize(10.0);
      drawTemplateText(
        doc,
        resolveMailMergeText(titleBlock.subtitleText, tokenMap, 'merged'),
        titleX,
        curY + 3.0,
        typography.bodyFont,
        { align: titleAlign, bold: true }
      );
      curY += 4.8;
    }
  }

  if (summaryAndRemarks.customParagraphBeforeTables.trim()) {
    doc.setFontSize(9.8);
    drawTemplateText(
      doc,
      resolveMailMergeText(summaryAndRemarks.customParagraphBeforeTables, tokenMap, 'merged'),
      tableMarginX,
      curY + 3.2,
      typography.bodyFont,
      { align: 'left', bold: typography.boldTableText }
    );
    curY += 5.2;
  }

  // Custom Blocks: beforeStudentTable
  curY = renderCustomBlocksForPlacementPdf(
    doc,
    template,
    1,
    'beforeStudentTable',
    curY,
    tableMarginX,
    tableWidth,
    tokenMap,
    { examCode, exam, result }
  );

  const page1SectionOrder = normalizePage1SectionOrder(template.pageSetup.sectionOrder);

  for (let sIdx = 0; sIdx < page1SectionOrder.length; sIdx++) {
    const sectionId = page1SectionOrder[sIdx];

    if (sectionId === 'studentTable') {
      // 3. Student Particulars Table
      if (studentTable.visible) {
        const f = studentTable.fields;
        const studentShadingTuple =
          studentTable.headerShading && studentTable.headerShading.toUpperCase() !== '#FFFFFF'
            ? hexToRgbTuple(studentTable.headerShading)
            : null;
        const withCellFill = (cell: any) =>
          studentShadingTuple
            ? typeof cell === 'object'
              ? { ...cell, styles: { ...(cell.styles || {}), fillColor: studentShadingTuple } }
              : { content: cell, styles: { fillColor: studentShadingTuple } }
            : cell;

        const studentRows: any[][] = [
          [
            withCellFill(resolveMailMergeText(f.rollNoLabel, tokenMap, 'merged')),
            withCellFill(resolveMailMergeText(f.rollNoTemplate, tokenMap, 'merged')),
            withCellFill({ content: resolveMailMergeText(f.classSectionLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.classSectionTemplate, tokenMap, 'merged'), colSpan: 3 }),
            withCellFill({ content: resolveMailMergeText(f.dobLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill(resolveMailMergeText(f.dobTemplate, tokenMap, 'merged')),
          ],
          [
            withCellFill({ content: resolveMailMergeText(f.studentNameLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.studentNameTemplate, tokenMap, 'merged'), colSpan: 8 }),
          ],
          [
            withCellFill({ content: resolveMailMergeText(f.fatherNameLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.fatherNameTemplate, tokenMap, 'merged'), colSpan: 8 }),
          ],
          [
            withCellFill({ content: resolveMailMergeText(f.motherNameLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.motherNameTemplate, tokenMap, 'merged'), colSpan: 8 }),
          ],
          [
            withCellFill({ content: resolveMailMergeText(f.houseLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill(resolveMailMergeText(f.houseTemplate, tokenMap, 'merged')),
            withCellFill({ content: resolveMailMergeText(f.heightLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.heightTemplate, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.weightLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill(resolveMailMergeText(f.weightTemplate, tokenMap, 'merged')),
          ],
          [
            withCellFill({ content: resolveMailMergeText(f.attendanceLabel, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(f.attendanceTemplate, tokenMap, 'merged'), colSpan: 8 }),
          ],
          ...studentTable.customExtraRows.map((row) => [
            withCellFill({ content: resolveMailMergeText(row.label, tokenMap, 'merged'), colSpan: 2 }),
            withCellFill({ content: resolveMailMergeText(row.valueTemplate, tokenMap, 'merged'), colSpan: 8 }),
          ]),
        ];

        curY = renderTableByBorderStyle(doc, studentTable.borderStyle, {
          startY: sIdx === 0 ? curY + 0.5 : curY + 5.0,
          marginX: tableMarginX,
          tableWidth,
          fontSizePt: bodyFontSizePt,
          fontName: mappedBodyFont.fontName,
          cellPadding:
            studentTable.cellDensity === 'compact'
              ? { top: 1.4, bottom: 1.4, left: 2.0, right: 2.0 }
              : studentTable.cellDensity === 'spacious'
              ? { top: 2.5, bottom: 2.5, left: 2.4, right: 2.4 }
              : { top: 1.9, bottom: 1.9, left: 2.2, right: 2.2 },
          body: studentRows,
        });
      }

      // Custom Blocks: afterStudentTable
      curY = renderCustomBlocksForPlacementPdf(
        doc,
        template,
        1,
        'afterStudentTable',
        curY,
        tableMarginX,
        tableWidth,
        tokenMap,
        { examCode, exam, result }
      );
    } else if (sectionId === 'subjectsTable') {
      // 4. Subject Marks Table (Single Exam OR Annual Multi-Term Cumulative Mode)
      if (subjectsTable.visible) {
        const zebraTuple =
          subjectsTable.zebraStripeColor &&
          subjectsTable.zebraStripeColor.toUpperCase() !== '#FFFFFF'
            ? hexToRgbTuple(subjectsTable.zebraStripeColor)
            : null;
        const subjectNameHalign = subjectsTable.subjectNameAlign || 'center';
        const subjHeaderFill: [number, number, number] | false =
          subjectsTable.headerShading && subjectsTable.headerShading.toUpperCase() !== '#FFFFFF'
            ? hexToRgbTuple(subjectsTable.headerShading)
            : [248, 250, 252];

        if (cumulativeSummary && template.cumulative?.enabled) {
          const cumHead: string[] = [];
          if (subjectsTable.showSlNo) cumHead.push(subjectsTable.columnHeaders.slNo);
          cumHead.push(subjectsTable.columnHeaders.subjectName);
          for (const term of cumulativeSummary.terms) {
            cumHead.push(`${term.label || term.examId} (${term.weightPercent}%)`);
          }
          if (template.cumulative.showWeightedFinalColumn) {
            cumHead.push('FINAL %');
          }
          cumHead.push('GRADE');

          const cumBody = cumulativeSummary.rows.map((rowData, idx) => {
            const isStriped = Boolean(zebraTuple && idx % 2 === 1);
            const wrapCell = (content: string, halign?: 'left' | 'center' | 'right') => {
              if (!isStriped && !halign) return content;
              return {
                content,
                styles: {
                  ...(isStriped && zebraTuple ? { fillColor: zebraTuple } : {}),
                  ...(halign ? { halign } : {}),
                },
              };
            };
            const r: any[] = [];
            if (subjectsTable.showSlNo) r.push(wrapCell(String(idx + 1), 'center'));
            r.push(wrapCell(getPtSubjectDisplayName(rowData.subjectName), subjectNameHalign));
            for (const ts of rowData.termScores) {
              r.push(wrapCell(ts.display, 'center'));
            }
            if (template.cumulative?.showWeightedFinalColumn) {
              r.push(
                wrapCell(
                  rowData.finalGrade === '-' ? '-' : `${rowData.weightedPercent.toFixed(1)}%`,
                  'center'
                )
              );
            }
            r.push(wrapCell(rowData.finalGrade, 'center'));
            return r;
          });

          curY = renderTableByBorderStyle(doc, subjectsTable.borderStyle, {
            startY: sIdx === 0 ? curY + 0.5 : curY + 5.2,
            marginX: tableMarginX,
            tableWidth,
            fontSizePt: Math.max(8.2, subjectFontSizePt - 0.6),
            fontName: mappedBodyFont.fontName,
            headerFillColor: subjHeaderFill,
            cellPadding:
              subjectsTable.cellDensity === 'compact'
                ? { top: 1.4, bottom: 1.4, left: 1.4, right: 1.4 }
                : subjectsTable.cellDensity === 'spacious'
                ? { top: 2.3, bottom: 2.3, left: 1.8, right: 1.8 }
                : { top: 1.8, bottom: 1.8, left: 1.6, right: 1.6 },
            head: [cumHead],
            body: cumBody,
          });

          if (template.cumulative.showPromotionLine && cumulativeSummary.promotionText.trim()) {
            curY = renderTableByBorderStyle(doc, summaryAndRemarks.summaryBorderStyle, {
              startY: curY + 3.2,
              marginX: tableMarginX,
              tableWidth,
              fontSizePt: Math.max(8.8, bodyFontSizePt - 0.5),
              fontName: mappedBodyFont.fontName,
              body: [
                [
                  {
                    content: cumulativeSummary.promotionText,
                    styles: {
                      halign: 'center',
                      fontStyle: 'bold',
                      fillColor: [239, 246, 255] as [number, number, number],
                      textColor: [30, 58, 138] as [number, number, number],
                    },
                  },
                ],
              ],
            });
          }
        } else {
          const isPt = isPtExam(examCode);
          const showBreakdownCols =
            subjectsTable.showInternalExamBreakdown === 'always'
              ? true
              : subjectsTable.showInternalExamBreakdown === 'never'
              ? false
              : !isPt;

          const headRow: string[] = [];
          if (subjectsTable.showSlNo) headRow.push(subjectsTable.columnHeaders.slNo);
          headRow.push(subjectsTable.columnHeaders.subjectName);
          if (showBreakdownCols) {
            headRow.push(subjectsTable.columnHeaders.internal);
            headRow.push(subjectsTable.columnHeaders.exam);
          }
          if (subjectsTable.showMaxMarks) headRow.push(subjectsTable.columnHeaders.maxMarks);
          if (subjectsTable.showObtainedMarks) headRow.push(subjectsTable.columnHeaders.obtainedMarks);
          if (subjectsTable.showGrade) headRow.push(subjectsTable.columnHeaders.grade);
          if (subjectsTable.showRemarks) headRow.push(subjectsTable.columnHeaders.remarks);

          const includeCs = hasCsInPtExam(result.student.section || result.student.class);
          const filteredSubjects = result.subjectDetails.filter((s) => {
            if (!isPt || includeCs) return true;
            const lower = s.name.trim().toLowerCase();
            return lower !== 'computer science' && lower !== 'cs';
          });

          const subjectBody = filteredSubjects.map((detail, idx) => {
            const isStriped = Boolean(zebraTuple && idx % 2 === 1);
            const wrapCell = (content: string, halign?: 'left' | 'center' | 'right') => {
              if (!isStriped && !halign) return content;
              return {
                content,
                styles: {
                  ...(isStriped && zebraTuple ? { fillColor: zebraTuple } : {}),
                  ...(halign ? { halign } : {}),
                },
              };
            };

            const row: any[] = [];
            if (subjectsTable.showSlNo) row.push(wrapCell(String(idx + 1), 'center'));
            row.push(wrapCell(getPtSubjectDisplayName(detail.name), subjectNameHalign));
            if (showBreakdownCols) {
              const internalLabel =
                detail.internalMax && detail.internalMax > 0 && detail.breakdown
                  ? `${detail.internalObtained ?? '-'}/${detail.internalMax}`
                  : '-';
              const writtenLabel =
                detail.mainMax && detail.mainMax > 0 && detail.breakdown
                  ? `${detail.mainObtained ?? '-'}/${detail.mainMax}`
                  : '-';
              row.push(wrapCell(internalLabel, 'center'));
              row.push(wrapCell(writtenLabel, 'center'));
            }
            if (subjectsTable.showMaxMarks) row.push(wrapCell(String(detail.maxMarks), 'center'));
            if (subjectsTable.showObtainedMarks) {
              const markStr =
                detail.obtained === 'AB'
                  ? 'AB'
                  : detail.obtained !== null && detail.obtained !== undefined
                  ? String(detail.obtained)
                  : '-';
              row.push(wrapCell(markStr, 'center'));
            }
            if (subjectsTable.showGrade) row.push(wrapCell(detail.grade, 'center'));
            if (subjectsTable.showRemarks) {
              const remarkText =
                detail.remark && detail.remark.trim().length > 0
                  ? detail.remark.trim()
                  : getDefaultSubjectRemark(detail.obtained, detail.maxMarks);
              row.push(wrapCell(remarkText, 'left'));
            }
            return row;
          });

          curY = renderTableByBorderStyle(doc, subjectsTable.borderStyle, {
            startY: sIdx === 0 ? curY + 0.5 : curY + 5.2,
            marginX: tableMarginX,
            tableWidth,
            fontSizePt: subjectFontSizePt,
            fontName: mappedBodyFont.fontName,
            headerFillColor: subjHeaderFill,
            cellPadding:
              subjectsTable.cellDensity === 'compact'
                ? { top: 1.5, bottom: 1.5, left: 1.8, right: 1.8 }
                : subjectsTable.cellDensity === 'spacious'
                ? { top: 2.6, bottom: 2.6, left: 2.2, right: 2.2 }
                : { top: 2.0, bottom: 2.0, left: 2.0, right: 2.0 },
            head: [headRow],
            body: subjectBody,
          });
        }
      }

      // Custom Blocks: afterSubjectsTable
      curY = renderCustomBlocksForPlacementPdf(
        doc,
        template,
        1,
        'afterSubjectsTable',
        curY,
        tableMarginX,
        tableWidth,
        tokenMap,
        { examCode, exam, result }
      );
    } else if (sectionId === 'summary') {
      // 5. Summary Strip
      if (summaryAndRemarks.showSummaryTable) {
        const summaryShadingTuple =
          summaryAndRemarks.summaryShading &&
          summaryAndRemarks.summaryShading.toUpperCase() !== '#FFFFFF'
            ? hexToRgbTuple(summaryAndRemarks.summaryShading)
            : null;
        const summaryRow = [
          summaryAndRemarks.totalLabel,
          resolveMailMergeText(summaryAndRemarks.totalValueTemplate, tokenMap, 'merged'),
          summaryAndRemarks.percentageLabel,
          resolveMailMergeText(summaryAndRemarks.percentageValueTemplate, tokenMap, 'merged'),
          summaryAndRemarks.gradeLabel,
          resolveMailMergeText(summaryAndRemarks.gradeValueTemplate, tokenMap, 'merged'),
        ].map((val) =>
          summaryShadingTuple ? { content: val, styles: { fillColor: summaryShadingTuple } } : val
        );

        curY = renderTableByBorderStyle(doc, summaryAndRemarks.summaryBorderStyle, {
          startY: sIdx === 0 ? curY + 0.5 : curY + 5.0,
          marginX: tableMarginX,
          tableWidth,
          fontSizePt: bodyFontSizePt,
          fontName: mappedBodyFont.fontName,
          body: [summaryRow],
        });
      }
    } else if (sectionId === 'remarks') {
      // 6. Remarks Box
      if (summaryAndRemarks.showRemarksTable) {
        const remarksLabelColW = Math.min(72, Math.round(tableWidth * 0.33));
        curY = renderTableByBorderStyle(doc, summaryAndRemarks.remarksBorderStyle, {
          startY: sIdx === 0 ? curY + 0.5 : curY + 4.8,
          marginX: tableMarginX,
          tableWidth,
          fontSizePt: bodyFontSizePt,
          fontName: mappedBodyFont.fontName,
          columnStyles: {
            0: { cellWidth: remarksLabelColW, halign: 'left' },
            1: { cellWidth: tableWidth - remarksLabelColW, halign: 'left' },
          },
          body: [
            [
              summaryAndRemarks.remarksLabel,
              resolveMailMergeText(summaryAndRemarks.remarksValueTemplate, tokenMap, 'merged'),
            ],
          ],
        });
      }
    }
  }

  if (summaryAndRemarks.customParagraphAfterTables.trim()) {
    doc.setFontSize(9.8);
    drawTemplateText(
      doc,
      resolveMailMergeText(summaryAndRemarks.customParagraphAfterTables, tokenMap, 'merged'),
      tableMarginX,
      curY + 4.5,
      typography.bodyFont,
      { align: 'left', bold: typography.boldTableText }
    );
    curY += 5.5;
  }

  // Custom Blocks: afterRemarksTable
  renderCustomBlocksForPlacementPdf(
    doc,
    template,
    1,
    'afterRemarksTable',
    curY,
    tableMarginX,
    tableWidth,
    tokenMap,
    { examCode, exam, result }
  );

  // Verification QR Seal on Page 1 (if configured)
  renderVerificationQrPdf(
    doc,
    template,
    examCode,
    exam,
    result,
    pageWidth,
    pageHeight,
    tableMarginX,
    tokenMap,
    1
  );

  // 7. Page 2: Grading Scale & Signatures (if enabled)
  if (template.pageSetup.showPage2GradingAndSignatures) {
    doc.addPage();
    renderTemplatePageBackgroundAndFrame(doc, template, tokenMap);

    let p2Y = 18;
    if (page2.showGradingTable) {
      const gradingTableWidth = 86;
      const gradingMarginX = (pageWidth - gradingTableWidth) / 2;
      p2Y = renderTableByBorderStyle(doc, page2.gradingBorderStyle, {
        startY: 18,
        marginX: gradingMarginX,
        tableWidth: gradingTableWidth,
        fontSizePt: 10.8,
        fontName: mappedBodyFont.fontName,
        columnStyles: {
          0: { cellWidth: 48.0, halign: 'center' },
          1: { cellWidth: 38.0, halign: 'center' },
        },
        body: [
          [
            {
              content: page2.gradingTableTitle || 'Grading System',
              colSpan: 2,
              styles: { halign: 'center', fillColor: [246, 248, 251] },
            },
          ],
          [
            {
              content: page2.rangeColumnHeader || 'Range of Marks',
              styles: { halign: 'center', fillColor: [246, 248, 251] },
            },
            {
              content: page2.gradeColumnHeader || 'Grade',
              styles: { halign: 'center', fillColor: [246, 248, 251] },
            },
          ],
          ...getEffectiveGradingRows(page2).map((row) => [
            { content: row.range, styles: { halign: 'center' } },
            { content: row.grade, styles: { halign: 'center' } },
          ]),
        ],
      });
    }

    if (page2.customNoteParagraph.trim()) {
      p2Y += 8;
      doc.setFontSize(10.2);
      drawTemplateText(
        doc,
        resolveMailMergeText(page2.customNoteParagraph, tokenMap, 'merged'),
        pageWidth / 2,
        p2Y,
        typography.bodyFont,
        { align: 'center', bold: true }
      );
      p2Y += 6;
    }

    p2Y = renderCustomBlocksForPlacementPdf(
      doc,
      template,
      2,
      'page2Bottom',
      p2Y,
      tableMarginX,
      tableWidth,
      tokenMap,
      { examCode, exam, result }
    );

    if (page2.showSignatures) {
      const sigTopY = Math.min(pageHeight - 16, Math.max(p2Y + 24, pageHeight > 220 ? 110 : p2Y + 24));
      const ruleY = sigTopY - 5.2;
      const halfRule = 19;

      // Optional uploaded signature images above the signature line
      const tryDrawSigImg = (rawUrl: string | undefined, centerX: number, alias: string) => {
        const dataUrl = resolvePdfImageDataUrl(rawUrl);
        if (!dataUrl) return;
        try {
          const fmt = dataUrl.includes('image/jpeg') || dataUrl.includes('image/jpg') ? 'JPEG' : 'PNG';
          doc.addImage(dataUrl, fmt, centerX - 14, ruleY - 14.5, 28, 13, alias, 'FAST');
        } catch {
          // ignore invalid image format
        }
      };

      tryDrawSigImg(page2.leftSignatureImageUrl, 36, 'SIG_LEFT');
      tryDrawSigImg(page2.centerSignatureImageUrl, pageWidth / 2, 'SIG_CENTER');
      tryDrawSigImg(page2.rightSignatureImageUrl, pageWidth - 36, 'SIG_RIGHT');

      doc.setDrawColor(40, 40, 40);
      doc.setLineWidth(0.24);
      doc.line(36 - halfRule, ruleY, 36 + halfRule, ruleY);
      doc.line(pageWidth / 2 - halfRule, ruleY, pageWidth / 2 + halfRule, ruleY);
      doc.line(pageWidth - 36 - halfRule, ruleY, pageWidth - 36 + halfRule, ruleY);

      doc.setTextColor(0, 0, 0);
      doc.setFontSize(10.8);
      drawTemplateText(
        doc,
        resolveMailMergeText(page2.leftSignatureTop, tokenMap, 'merged'),
        36,
        sigTopY,
        typography.bodyFont,
        { align: 'center', bold: true }
      );
      drawTemplateText(
        doc,
        resolveMailMergeText(page2.leftSignatureBottom, tokenMap, 'merged'),
        36,
        sigTopY + 5.0,
        typography.bodyFont,
        { align: 'center', bold: true }
      );

      drawTemplateText(
        doc,
        resolveMailMergeText(page2.centerSignatureTop, tokenMap, 'merged'),
        pageWidth / 2,
        sigTopY,
        typography.bodyFont,
        { align: 'center', bold: true }
      );
      drawTemplateText(
        doc,
        resolveMailMergeText(page2.centerSignatureBottom, tokenMap, 'merged'),
        pageWidth / 2,
        sigTopY + 5.0,
        typography.bodyFont,
        { align: 'center', bold: true }
      );

      drawTemplateText(
        doc,
        resolveMailMergeText(page2.rightSignatureTop, tokenMap, 'merged'),
        pageWidth - 36,
        sigTopY,
        typography.bodyFont,
        { align: 'center', bold: true }
      );
      drawTemplateText(
        doc,
        resolveMailMergeText(page2.rightSignatureBottom, tokenMap, 'merged'),
        pageWidth - 36,
        sigTopY + 5.0,
        typography.bodyFont,
        { align: 'center', bold: true }
      );
    }

    // Verification QR Seal on Page 2 (if configured)
    renderVerificationQrPdf(
      doc,
      template,
      examCode,
      exam,
      result,
      pageWidth,
      pageHeight,
      tableMarginX,
      tokenMap,
      2
    );
  }
}

function resolveJsPdfPaperFormat(
  paperSize?: ReportCardTemplateConfig['pageSetup']['paperSize']
): string {
  switch (paperSize) {
    case 'LETTER':
      return 'letter';
    case 'LEGAL':
      return 'legal';
    case 'A5':
      return 'a5';
    case 'A4':
    default:
      return 'a4';
  }
}

export function generateSingleReportCardPDF(
  exam: ExamInfo,
  result: ComputedStudentResult,
  template?: ReportCardTemplateConfig | null,
  multiExamContext?: MultiExamPdfContext
): jsPDF {
  const doc = new jsPDF({
    orientation: template?.pageSetup.orientation === 'landscape' ? 'landscape' : 'portrait',
    unit: 'mm',
    format: resolveJsPdfPaperFormat(template?.pageSetup.paperSize),
  });
  if (template) {
    renderCustomWordTemplateReportCardPages(doc, exam, result, template, multiExamContext);
  } else {
    renderReportCardPage(doc, exam, result);
  }
  return doc;
}

export async function downloadSinglePDF(
  exam: ExamInfo,
  result: ComputedStudentResult,
  template?: ReportCardTemplateConfig | null,
  multiExamContext?: MultiExamPdfContext
) {
  await preloadPdfAssetsForTemplateAndResults(template, [result]);
  const doc = generateSingleReportCardPDF(exam, result, template, multiExamContext);
  const safeName = result.student.name.replace(/\s+/g, '_');
  doc.save(`ReportCard_${result.student.rollNo}_${safeName}.pdf`);
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Generates a SINGLE combined multi-page PDF containing all student report cards.
 * Easy for printing all report cards in one continuous A4 print job!
 */
export async function downloadAllReportCardsSinglePDF(
  exam: ExamInfo,
  results: ComputedStudentResult[],
  customPdfName?: string,
  template?: ReportCardTemplateConfig | null,
  multiExamContext?: MultiExamPdfContext
) {
  if (results.length === 0) return;

  await preloadPdfAssetsForTemplateAndResults(template, results);

  const doc = new jsPDF({
    orientation: template?.pageSetup.orientation === 'landscape' ? 'landscape' : 'portrait',
    unit: 'mm',
    format: resolveJsPdfPaperFormat(template?.pageSetup.paperSize),
  });

  for (let index = 0; index < results.length; index++) {
    const res = results[index];
    if (index > 0) {
      doc.addPage();
    }
    if (template) {
      renderCustomWordTemplateReportCardPages(doc, exam, res, template, multiExamContext);
    } else {
      renderReportCardPage(doc, exam, res);
    }
    if (index > 0 && index % 2 === 0) {
      await yieldToMainThread();
    }
  }

  const fileName = customPdfName
    ? customPdfName.endsWith('.pdf')
      ? customPdfName
      : `${customPdfName}.pdf`
    : `All_ReportCards_${exam.examName.replace(/\s+/g, '_')}_${results.length}_Students.pdf`;

  doc.save(fileName);
}

export async function downloadAllPDFsAsZip(
  exam: ExamInfo,
  results: ComputedStudentResult[],
  customZipName?: string,
  template?: ReportCardTemplateConfig | null,
  multiExamContext?: MultiExamPdfContext
) {
  await preloadPdfAssetsForTemplateAndResults(template, results);
  const zip = new JSZip();

  for (let index = 0; index < results.length; index++) {
    const res = results[index];
    const doc = generateSingleReportCardPDF(exam, res, template, multiExamContext);
    const pdfBlob = doc.output('blob');
    const safeName = res.student.name.replace(/\s+/g, '_');
    const sectionName = res.student.section ? `_${res.student.section}` : '';
    zip.file(`ReportCard${sectionName}_${res.student.rollNo}_${safeName}.pdf`, pdfBlob);
    if (index > 0 && index % 2 === 0) {
      await yieldToMainThread();
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = customZipName
    ? customZipName.endsWith('.zip')
      ? customZipName
      : `${customZipName}.zip`
    : `ReportCards_${exam.examName.replace(/\s+/g, '_')}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
