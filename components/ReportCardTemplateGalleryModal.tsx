'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  LayoutGrid,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ALL_REPORT_CARD_CATALOG_TEMPLATES,
  getCatalogVisualStyle,
  REPORT_CARD_CATALOG_CATEGORIES,
  SVA_OFFICIAL_CATALOG_TEMPLATES,
  type ReportCardCatalogCategoryId,
  type ReportCardCatalogSpec,
  type ReportCardRemarksOption,
} from '@/lib/report-card-catalog-50';
import {
  CanvaReportCardBackdrop,
  isDarkBannerLayout,
} from '@/components/CanvaReportCardBackdrop';
import SaReportBookSheet from '@/components/SaReportBookSheet';
import {
  REPORT_CARD_GRADING_SYSTEM,
  type ComputedStudentResult,
  type ExamInfo,
} from '@/lib/report-card-types';

interface ReportCardTemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  selectedExamLabel?: string;
  initialRemarksOption?: ReportCardRemarksOption;
  onApplyTemplate: (
    spec: ReportCardCatalogSpec,
    remarksOption: ReportCardRemarksOption,
    openInDesigner: boolean
  ) => void;
  onStartBlankDocument?: () => void;
}

const SAMPLE_SUBJECTS = [
  { name: 'English', max: 100, obt: 92, grade: 'A1', remark: 'Articulate & fluent' },
  { name: 'Mathematics', max: 100, obt: 96, grade: 'A1', remark: 'Outstanding accuracy' },
  { name: 'Science', max: 100, obt: 89, grade: 'A2', remark: 'Strong lab curiosity' },
  { name: 'Social Science', max: 100, obt: 91, grade: 'A1', remark: 'Clear analysis' },
  { name: 'Hindi', max: 100, obt: 88, grade: 'A2', remark: 'Consistent effort' },
];

const SERIF_DISPLAY_FONTS = new Set([
  'Playfair Display',
  'Cinzel',
  'Merriweather',
  'Cormorant Garamond',
  'Libre Baskerville',
  'Source Serif 4',
  'Lora',
  'Fraunces',
  'Noto Serif Devanagari',
]);

const CATALOG_VISUAL_CACHE = new Map<string, ReturnType<typeof getCatalogVisualStyle>>();
function getCachedVisualStyle(spec: ReportCardCatalogSpec) {
  let cached = CATALOG_VISUAL_CACHE.get(spec.id);
  if (!cached) {
    cached = getCatalogVisualStyle(spec);
    CATALOG_VISUAL_CACHE.set(spec.id, cached);
  }
  return cached;
}

const INITIAL_VIEWPORT_PREVIEW_COUNT = 12;

const PDF_EXACT_SA_EXAM_INFO: ExamInfo = {
  schoolName: 'Saraswati Vidya Academy',
  schoolAddress: 'Village Shilatne, Maval Dist. Pune, Maharashtra 410405',
  schoolCode: '31572',
  affiliationNo: '1131575',
  udiseNo: '2724100374',
  schoolMobile: '+91 8655706526 / 022 41770000',
  schoolEmail: 'support@saraswatividya.academy',
  supportEmail: 'support@saraswatividya.academy',
  examName: 'SUMMATIVE ASSESSMENT - 1',
  examCode: 'SA-1',
  academicSession: '2026-2027',
  principalName: 'Principal',
  classTeacherName: 'Class Teacher',
};

const PDF_EXACT_SA_SAMPLE_RESULT: ComputedStudentResult = {
  student: {
    id: 'preview-akshara-sa',
    rollNo: '1',
    admissionNo: 'SVA-IX-01',
    name: 'Akshara Shadanan Masure',
    class: 'Class 9',
    section: 'RUBY',
    house: 'Torna',
    height: '150',
    weight: '51',
    attendance: '127 /127',
    marks: {
      English: 60,
      Marathi: 86,
      Mathematics: 82,
      Science: 77,
      'Social Science': 77,
      Hindi: 93,
      'Computer Science': 79,
    },
    subjectRemarks: {
      English: 'Needs improvement. Please read the literature lessons thoroughly to perform better.',
      Hindi: 'Very good  performance',
      Marathi: 'प्रयत्न चांगला आहे',
      Mathematics: 'Regular time management and focused practice will help you attempt every section and complete the paper.',
      Science: 'Good attempt. Try to manage your time well.',
      'Social Science': 'Focus on spelling accuracy, recheck your answers carefully, prepare your own notes and read the textbook thoroughly.',
    },
    customRemarks:
      'Shows steady progress and good potential. Regular revision and greater attention to English will help improve the overall result.',
    coScholastic: {
      thinkingSkills: 'Demonstrates strong logical reasoning and solves problems independently.',
      socialSkills: 'Demonstrates excellent cooperation and maintains positive relationships with peers.',
      emotionalSkills: 'Demonstrates emotional maturity and responds calmly to challenging situations.',
      attitudeTeachers: 'Shows respect towards teachers and responds positively to their guidance.',
      attitudeSchoolMates: 'Treats classmates with respect and maintains positive relationships.',
      attitudeSchoolProgrammes: 'Is gradually building confidence and involvement in school programmes.',
      attitudeEnvironment: 'Demonstrates strong care for nature and environmental protection.',
      valueSystem: 'Demonstrates honesty, responsibility, kindness, and respect consistently.',
      workEdIndicator: 'Helpful and participates well during class and school activities.',
      artEdIndicator:
        'Demonstrate exceptional Creativity and artistic skills. Produce neat, detailed and visually appealing artwork.',
      literaryCreativeSkills:
        'Is making steady progress in literary understanding and creative expression.',
      scientificSkills: 'Is developing observation skills and logical scientific thinking.',
      aestheticPerformingArts: 'Keep Practicing',
      sports: 'Shows enthusiasm and active participation in sports.',
      yoga: 'Practices yoga with good focus and balance.',
    },
  },
  subjectDetails: [
    {
      name: 'English',
      obtained: 60,
      maxMarks: 100,
      passMarks: 33,
      grade: 'C1',
      status: 'PASS',
      remark: 'Needs improvement. Please read the literature lessons thoroughly to perform better.',
      breakdown: {
        penPaper: 4,
        multipleAssessment: 4,
        subjectEnrichment: 5,
        portfolio: 5,
        writtenExam: 42,
      },
    },
    {
      name: 'Marathi',
      obtained: 86,
      maxMarks: 100,
      passMarks: 33,
      grade: 'A2',
      status: 'PASS',
      remark: 'प्रयत्न चांगला आहे',
      breakdown: {
        penPaper: 5,
        multipleAssessment: 5,
        subjectEnrichment: 5,
        portfolio: 5,
        writtenExam: 66,
      },
    },
    {
      name: 'Mathematics',
      obtained: 82,
      maxMarks: 100,
      passMarks: 33,
      grade: 'A2',
      status: 'PASS',
      remark:
        'Regular time management and focused practice will help you attempt every section and complete the paper.',
      breakdown: {
        penPaper: 5,
        multipleAssessment: 5,
        subjectEnrichment: 5,
        portfolio: 5,
        writtenExam: 62,
      },
    },
    {
      name: 'Science',
      obtained: 77,
      maxMarks: 100,
      passMarks: 33,
      grade: 'B1',
      status: 'PASS',
      remark: 'Good attempt. Try to manage your time well.',
      breakdown: {
        penPaper: 4,
        multipleAssessment: 5,
        subjectEnrichment: 5,
        portfolio: 5,
        writtenExam: 58,
      },
    },
    {
      name: 'Social Science',
      obtained: 77,
      maxMarks: 100,
      passMarks: 33,
      grade: 'B1',
      status: 'PASS',
      remark:
        'Focus on spelling accuracy, recheck your answers carefully, prepare your own notes and read the textbook thoroughly.',
      breakdown: {
        penPaper: 4,
        multipleAssessment: 4,
        subjectEnrichment: 4,
        portfolio: 5,
        writtenExam: 60,
      },
    },
    {
      name: 'Hindi',
      obtained: 93,
      maxMarks: 100,
      passMarks: 33,
      grade: 'A1',
      status: 'PASS',
      remark: 'Very good  performance',
      breakdown: {
        listening: 19,
        speaking: 20,
        project: 15,
        saExam: 39,
      },
    },
    {
      name: 'Computer Science',
      obtained: 79,
      maxMarks: 100,
      passMarks: 33,
      grade: 'B1',
      status: 'PASS',
      breakdown: {
        internalMarks: 15,
        writtenExam: 64,
        practical: 15,
        theory: 64,
      },
    },
  ],
  totalObtained: 554,
  totalMax: 700,
  percentage: 79.142857,
  grade: 'B1',
  status: 'PASS',
};

const SVA_PT_SAMPLE_ROWS = [
  { sl: 1, name: 'English', obt: '28', remark: 'Articulate & neat' },
  { sl: 2, name: 'Hindi', obt: '27', remark: 'Very good performance' },
  { sl: 3, name: 'Marathi', obt: '26', remark: 'Consistent effort' },
  { sl: 4, name: 'Mathematics', obt: '29', remark: 'Outstanding accuracy' },
  { sl: 5, name: 'Science', obt: '28', remark: 'Strong concepts' },
  { sl: 6, name: 'Social Science', obt: '27', remark: 'Very attentive' },
];

function SvaOfficialPtCardPreview({
  pageNum,
  includeSubjectRemarks,
  includeClassTeacherRemarks,
}: {
  pageNum: 1 | 2;
  includeSubjectRemarks: boolean;
  includeClassTeacherRemarks: boolean;
}) {
  if (pageNum === 2) {
    return (
      <div
        className="w-[520px] h-[736px] bg-white text-black px-[34px] pt-[30px] pb-[44px] flex flex-col justify-between"
        style={{ fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif" }}
      >
        <div className="flex justify-center">
          <table className="w-[220px] border-collapse text-[10px] font-bold text-black border border-black">
            <colgroup>
              <col style={{ width: '58%' }} />
              <col style={{ width: '42%' }} />
            </colgroup>
            <thead>
              <tr>
                <th colSpan={2} className="border border-black px-2 py-0.5 text-center">
                  Grading System
                </th>
              </tr>
              <tr>
                <th className="border border-black px-2 py-0.5 text-center">Range of Marks</th>
                <th className="border border-black px-2 py-0.5 text-center">Grade</th>
              </tr>
            </thead>
            <tbody>
              {REPORT_CARD_GRADING_SYSTEM.map((row) => (
                <tr key={row.grade}>
                  <td className="border border-black px-2 py-0.5 text-center">{row.range}</td>
                  <td className="border border-black px-2 py-0.5 text-center">{row.grade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-3 items-start w-full px-3 pb-16 text-center text-[10px] font-bold leading-snug">
          <div className="justify-self-start text-center">
            <div>Signature of</div>
            <div>Class Teacher</div>
          </div>
          <div className="justify-self-center text-center">
            <div>Signature of</div>
            <div>Principal with Seal</div>
          </div>
          <div className="justify-self-end text-center">
            <div>Signature of</div>
            <div>Parent / Guardian</div>
          </div>
        </div>
      </div>
    );
  }

  // Page 1 — Exact SVA PT Report Card (4-column marks table + double borders)
  return (
    <div
      className="w-[520px] h-[736px] bg-white text-black px-[32px] pt-[22px] pb-[28px] flex flex-col justify-between"
      style={{ fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif" }}
    >
      <div className="flex flex-col">
        {/* Official SVA Header with Left Crest + Rockwell Extra Bold */}
        <div className="relative pb-2 border-b-[1.5px] border-black text-center">
          <Image
            src="/school_logo.png"
            alt="SVA Crest"
            width={38}
            height={38}
            className="w-[38px] h-[38px] object-contain absolute left-2 top-0.5"
          />
          <div className="pl-7">
            <div
              className="text-[22px] leading-[1.12] text-[#27457B] whitespace-nowrap"
              style={{
                fontFamily: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
                fontWeight: 800,
              }}
            >
              Saraswati Vidya Academy
            </div>
            <div
              className="text-[7.5px] font-bold text-black mt-0.5"
              style={{ fontFamily: "'Montserrat', 'Aptos', 'Calibri', sans-serif" }}
            >
              CBSE Affiliation No. 1131575, School Code. 31572, UDISE No. 2724100374
            </div>
            <div
              className="text-[9.5px] text-black leading-snug"
              style={{ fontFamily: "'Calibri', 'Aptos', sans-serif" }}
            >
              Address: Village Shilatne, Maval Dist. Pune, Maharashtra 410405
            </div>
            <div
              className="text-[9.5px] text-black leading-snug"
              style={{ fontFamily: "'Calibri', 'Aptos', sans-serif" }}
            >
              Email Id:{' '}
              <span className="text-[#0000FF] underline">principal@saraswatividya.academy</span>
            </div>
          </div>
        </div>

        {/* Title */}
        <div className="text-center my-2">
          <div className="text-[10px] font-bold uppercase tracking-normal">REPORT CARD</div>
          <div className="text-[13.5px] font-bold uppercase tracking-normal">
            PERIODIC TEST - 1 (2025-2026)
          </div>
        </div>

        {/* Double-bordered Student Particulars Table */}
        <table className="w-full border-collapse text-[9.5px] font-bold mb-3.5">
          <tbody>
            <tr>
              <td className="border-[3px] border-double border-black px-2 py-1">Roll No.</td>
              <td className="border-[3px] border-double border-black px-2 py-1">1</td>
              <td className="border-[3px] border-double border-black px-2 py-1">Class &amp; Section:</td>
              <td className="border-[3px] border-double border-black px-2 py-1">IX - RUBY</td>
              <td className="border-[3px] border-double border-black px-2 py-1">DOB:</td>
              <td className="border-[3px] border-double border-black px-2 py-1">14-05-2012</td>
            </tr>
            <tr>
              <td colSpan={2} className="border-[3px] border-double border-black px-2 py-1">
                Name of the Student:
              </td>
              <td colSpan={4} className="border-[3px] border-double border-black px-2 py-1">
                Akshara Shadanan Masure
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="border-[3px] border-double border-black px-2 py-1">
                Father&rsquo;s Name:
              </td>
              <td colSpan={4} className="border-[3px] border-double border-black px-2 py-1">
                Shadanan Masure
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="border-[3px] border-double border-black px-2 py-1">
                Mother&rsquo;s Name:
              </td>
              <td colSpan={4} className="border-[3px] border-double border-black px-2 py-1">
                Sunita Masure
              </td>
            </tr>
            <tr>
              <td className="border-[3px] border-double border-black px-2 py-1">House:</td>
              <td className="border-[3px] border-double border-black px-2 py-1">Torna</td>
              <td className="border-[3px] border-double border-black px-2 py-1">Height:</td>
              <td className="border-[3px] border-double border-black px-2 py-1">150 cm</td>
              <td className="border-[3px] border-double border-black px-2 py-1">Weight:</td>
              <td className="border-[3px] border-double border-black px-2 py-1">51 kg</td>
            </tr>
            <tr>
              <td colSpan={2} className="border-[3px] border-double border-black px-2 py-1">
                Attendance:
              </td>
              <td colSpan={4} className="border-[3px] border-double border-black px-2 py-1">
                127 /127
              </td>
            </tr>
          </tbody>
        </table>

        {/* Exact 4-Column Double-bordered Subjects Marks Table */}
        <table className="w-full border-collapse text-[9.5px] font-bold mb-4">
          <colgroup>
            <col style={{ width: '11.5%' }} />
            <col style={{ width: includeSubjectRemarks ? '29%' : '58.5%' }} />
            <col style={{ width: includeSubjectRemarks ? '22%' : '30%' }} />
            {includeSubjectRemarks && <col style={{ width: '37.5%' }} />}
          </colgroup>
          <thead>
            <tr>
              <th className="border-[3px] border-double border-black px-1.5 py-1.5 text-center leading-tight">
                <div>SL.</div>
                <div>NO.</div>
              </th>
              <th className="border-[3px] border-double border-black px-2 py-1.5 text-center">
                NAME OF THE SUBJECT
              </th>
              <th className="border-[3px] border-double border-black px-1.5 py-1.5 text-center leading-tight">
                <div>MARKS</div>
                <div>OBTAINED</div>
              </th>
              {includeSubjectRemarks && (
                <th className="border-[3px] border-double border-black px-1.5 py-1.5 text-center">
                  REMARKS
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {SVA_PT_SAMPLE_ROWS.map((r) => (
              <tr key={r.sl}>
                <td className="border-[3px] border-double border-black px-1.5 py-1.5 text-center">
                  {r.sl}
                </td>
                <td className="border-[3px] border-double border-black px-2 py-1.5 text-center">
                  {r.name}
                </td>
                <td className="border-[3px] border-double border-black px-1.5 py-1.5 text-center">
                  {r.obt}
                </td>
                {includeSubjectRemarks && (
                  <td className="border-[3px] border-double border-black px-2 py-1.5 text-left">
                    {r.remark}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Exact 6-Cell Double-bordered Summary Table */}
        <table className="w-full border-collapse text-[9.5px] font-bold mb-4">
          <tbody>
            <tr>
              <td className="border-[3px] border-double border-black px-2 py-1 text-left">TOTAL:</td>
              <td className="border-[3px] border-double border-black px-2 py-1 text-center">165/180</td>
              <td className="border-[3px] border-double border-black px-2 py-1 text-center">PERCENTAGE:</td>
              <td className="border-[3px] border-double border-black px-2 py-1 text-center">91.67</td>
              <td className="border-[3px] border-double border-black px-2 py-1 text-left">GRADE:</td>
              <td className="border-[3px] border-double border-black px-2 py-1 text-center">A1</td>
            </tr>
          </tbody>
        </table>

        {/* Exact Double-bordered Class Teacher's Remarks */}
        {includeClassTeacherRemarks && (
          <table className="w-full border-collapse text-[9.5px] font-bold">
            <colgroup>
              <col style={{ width: '34%' }} />
              <col style={{ width: '66%' }} />
            </colgroup>
            <tbody>
              <tr>
                <td className="border-[3px] border-double border-black px-2 py-2 text-left whitespace-nowrap">
                  CLASS TEACHER&rsquo;S REMARKS:
                </td>
                <td className="border-[3px] border-double border-black px-2 py-2 text-left leading-snug">
                  Shows steady progress and good potential across all subjects.
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/**
 * Renders an authentic, real-typography miniature Report Card page
 * at native sheet proportions (520×736 portrait or 736×520 landscape) scaled cleanly
 * into either a gallery thumbnail card or a full-size preview lightbox.
 */
const LiveReportCardVisualPreview = React.memo(function LiveReportCardVisualPreview({
  spec,
  includeSubjectRemarks,
  includeClassTeacherRemarks,
  targetWidthPx,
  officialPreviewPage = 1,
}: {
  spec: ReportCardCatalogSpec;
  includeSubjectRemarks: boolean;
  includeClassTeacherRemarks: boolean;
  targetWidthPx: number;
  officialPreviewPage?: 1 | 2 | 3;
}) {
  const isLandscape = spec.orientation === 'landscape';
  const nativeW = isLandscape ? 736 : 520;
  const nativeH = isLandscape ? 520 : 736;
  const scale = targetWidthPx / nativeW;
  const scaledH = Math.round(nativeH * scale);

  if (spec.officialExactLayout === 'sva-sa-book') {
    const saNativeW = 794;
    const saNativeH = 1123;
    const saScale = targetWidthPx / saNativeW;
    const saScaledH = Math.round(saNativeH * saScale);
    return (
      <div
        style={{ width: `${targetWidthPx}px`, height: `${saScaledH}px` }}
        className="relative overflow-hidden rounded-[6px] shadow-[0_8px_24px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/10 bg-white shrink-0 select-none"
      >
        <div
          style={{
            width: `${saNativeW}px`,
            height: `${saNativeH}px`,
            transform: `scale(${saScale})`,
            transformOrigin: 'top left',
          }}
        >
          <SaReportBookSheet
            result={PDF_EXACT_SA_SAMPLE_RESULT}
            examCodeOrName="SA-1"
            schoolExamInfo={PDF_EXACT_SA_EXAM_INFO}
            schoolLogoSrc="/school_logo.png"
            showSubjectRemarks={includeSubjectRemarks}
            showClassTeacherRemarks={includeClassTeacherRemarks}
            disablePrintRoot
            onlyPage={officialPreviewPage}
          />
        </div>
      </div>
    );
  }

  if (spec.officialExactLayout === 'sva-pt-card') {
    return (
      <div
        style={{ width: `${targetWidthPx}px`, height: `${scaledH}px` }}
        className="relative overflow-hidden rounded-[6px] shadow-[0_8px_24px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/10 bg-white shrink-0 select-none"
      >
        <div
          style={{
            width: `${nativeW}px`,
            height: `${nativeH}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <SvaOfficialPtCardPreview
            pageNum={officialPreviewPage === 2 ? 2 : 1}
            includeSubjectRemarks={includeSubjectRemarks}
            includeClassTeacherRemarks={includeClassTeacherRemarks}
          />
        </div>
      </div>
    );
  }

  const visual = getCachedVisualStyle(spec);
  const darkHeader = isDarkBannerLayout(visual.layoutStyle);
  const isSidebar = visual.layoutStyle === 'sidebar-accent';
  const isSleekMinimal =
    visual.layoutStyle === 'sleek-pill-bar' ||
    visual.layoutStyle === 'minimal-duo-line' ||
    visual.layoutStyle === 'studio-floating-card';
  const isDoubleBorder =
    spec.tableBorder === 'double' || spec.borderPreset === 'classic-double';
  const displayFontFamily = SERIF_DISPLAY_FONTS.has(spec.displayFont)
    ? `'${spec.displayFont}', Georgia, 'Times New Roman', serif`
    : `'${spec.displayFont}', 'Inter', system-ui, sans-serif`;
  const bodyFontFamily = SERIF_DISPLAY_FONTS.has(spec.bodyFont)
    ? `'${spec.bodyFont}', Georgia, serif`
    : `'${spec.bodyFont}', 'Inter', system-ui, sans-serif`;

  const subjectsToShow = isLandscape ? SAMPLE_SUBJECTS.slice(0, 4) : SAMPLE_SUBJECTS;
  const headerBannerH = isLandscape ? 92 : 108;

  return (
    <div
      style={{ width: `${targetWidthPx}px`, height: `${scaledH}px` }}
      className="relative overflow-hidden rounded-[6px] shadow-[0_8px_24px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/10 bg-white shrink-0 select-none"
    >
      <div
        style={{
          width: `${nativeW}px`,
          height: `${nativeH}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background: spec.pageBgGradient || spec.pageBgTint || '#FFFFFF',
          fontFamily: bodyFontFamily,
          paddingTop: darkHeader ? '16px' : visual.layoutStyle === 'montessori-fun' ? '26px' : '24px',
          paddingRight: visual.layoutStyle === 'heritage-gold' ? '28px' : '24px',
          paddingBottom: '20px',
          paddingLeft: isSidebar ? '32px' : visual.layoutStyle === 'heritage-gold' ? '28px' : '24px',
        }}
        className="relative flex flex-col justify-between text-slate-900 overflow-hidden"
      >
        {/* Shared Graphic Backdrop */}
        <CanvaReportCardBackdrop
          layoutStyle={visual.layoutStyle}
          accentColor={spec.accentColor}
          secondaryColor={visual.secondaryColor}
          headerHeightPx={headerBannerH}
        />

        {/* Classic / Minimal outer border frame when not heritage-gold or sleek minimal */}
        {spec.borderPreset !== 'none' &&
          visual.layoutStyle !== 'heritage-gold' &&
          !isSleekMinimal && (
            <div
              style={{
                borderColor: `${spec.accentColor}55`,
                boxShadow:
                  spec.borderPreset === 'classic-double'
                    ? `inset 0 0 0 3px #FFFFFF, inset 0 0 0 4.5px ${spec.accentColor}44`
                    : undefined,
              }}
              className="pointer-events-none absolute inset-[9px] border-[1.5px] z-[1]"
            />
          )}

        {/* Watermark text if defined */}
        {spec.watermarkText && (
          <div
            style={{ color: spec.accentColor }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center z-[1] opacity-[0.045] -rotate-[26deg] text-[42px] font-black tracking-[0.2em] uppercase whitespace-nowrap"
          >
            {spec.watermarkText}
          </div>
        )}

        {/* TOP SECTION: School Masthead */}
        <div className="relative z-10 flex flex-col gap-2.5">
          <div
            className={`flex items-center justify-between gap-3 ${
              darkHeader ? 'pb-2.5' : 'pb-2.5 border-b'
            }`}
            style={{
              borderColor: darkHeader ? 'transparent' : `${spec.accentColor}28`,
              minHeight: darkHeader ? `${headerBannerH - 22}px` : undefined,
            }}
          >
            {/* Real School Crest */}
            <div
              className={`w-[46px] h-[46px] shrink-0 flex items-center justify-center rounded-full overflow-hidden ${
                darkHeader ? 'bg-white/95 p-1 shadow-xs' : ''
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/school_logo.png"
                alt="SVA Crest"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-contain"
              />
            </div>

            {/* School Name & Affiliation */}
            <div
              className={`flex-1 min-w-0 ${
                isSidebar || isSleekMinimal ? 'text-left' : 'text-center'
              }`}
            >
              <div
                style={{
                  fontFamily: displayFontFamily,
                  color: darkHeader ? '#FFFFFF' : spec.accentColor,
                }}
                className="text-[18.5px] font-extrabold tracking-[-0.015em] leading-tight truncate"
              >
                SARASWATI VIDYA ACADEMY
              </div>
              <div
                className={`text-[9.5px] font-medium mt-0.5 truncate ${
                  darkHeader ? 'text-white/85' : 'text-slate-500'
                }`}
              >
                CBSE Affiliation No. 1131575 · School Code 31572 · Pune
              </div>
              <div
                className={`text-[8.5px] truncate ${
                  darkHeader ? 'text-white/70' : 'text-slate-400'
                }`}
              >
                Academic Session 2025–2026 · {spec.origin}
              </div>
            </div>

            {/* Optional Passport Photo Frame */}
            {spec.showPhotoBox ? (
              <div
                className={`w-[44px] h-[52px] shrink-0 rounded-[4px] border flex flex-col items-center justify-center text-[7px] font-semibold leading-tight text-center ${
                  darkHeader
                    ? 'border-white/60 bg-white/15 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-400'
                }`}
              >
                <div
                  className={`w-3.5 h-3.5 rounded-full mb-0.5 ${
                    darkHeader ? 'bg-white/40' : 'bg-slate-200'
                  }`}
                />
                <span>PHOTO</span>
              </div>
            ) : !isSidebar && !isSleekMinimal ? (
              <div className="w-[34px] shrink-0" />
            ) : null}
          </div>

          {/* Report Title Strip */}
          <div
            className={`flex items-baseline justify-between gap-2 ${
              isSidebar || isSleekMinimal ? 'text-left' : 'flex-col items-center text-center'
            } ${darkHeader ? 'pt-1' : ''}`}
          >
            {spec.addons?.includes('honors-banner') || visual.layoutStyle === 'ribbon-shield' ? (
              <div
                style={{
                  backgroundColor: spec.accentColor,
                  borderBottom: `2px solid ${visual.secondaryColor}`,
                }}
                className="inline-block px-4 py-1 rounded-[3px] text-white text-[11.5px] font-bold tracking-[0.06em] uppercase"
              >
                {spec.reportTitle}
              </div>
            ) : (
              <div
                style={{ fontFamily: displayFontFamily, color: spec.accentColor }}
                className="text-[13px] font-extrabold tracking-[0.04em] uppercase"
              >
                {spec.reportTitle}
              </div>
            )}
            <div className="text-[9px] font-medium text-slate-500 truncate">
              Annual Examination · {spec.subtitleText}
            </div>
          </div>

          {/* Student Particulars Grid */}
          <div
            style={{
              backgroundColor: spec.headerShading,
              borderColor: `${spec.accentColor}26`,
            }}
            className={`grid grid-cols-3 gap-x-3 gap-y-1 px-3 py-2 text-[9.5px] ${
              isDoubleBorder ? 'border-[2px]' : 'border rounded-[5px]'
            }`}
          >
            <div className="truncate">
              <span className="text-slate-500">Student: </span>
              <span className="font-semibold text-slate-900">Aarav Sharma</span>
            </div>
            <div className="truncate">
              <span className="text-slate-500">Class: </span>
              <span className="font-semibold text-slate-900">VIII – A</span>
            </div>
            <div className="truncate">
              <span className="text-slate-500">Roll No: </span>
              <span className="font-semibold text-slate-900">14</span>
            </div>
            <div className="truncate">
              <span className="text-slate-500">Father: </span>
              <span className="font-medium text-slate-800">Rajesh Sharma</span>
            </div>
            <div className="truncate">
              <span className="text-slate-500">Attendance: </span>
              <span className="font-medium text-slate-800">186 / 194 (96%)</span>
            </div>
            <div className="truncate">
              <span className="text-slate-500">House: </span>
              <span className="font-medium text-slate-800">Shivaji</span>
            </div>
          </div>

          {/* Real Subjects & Marks Table (LIVE reflects Subject Remarks toggle!) */}
          <div
            style={{ borderColor: `${spec.accentColor}38` }}
            className={`overflow-hidden ${
              isDoubleBorder ? 'border-[2px]' : 'border rounded-[5px]'
            }`}
          >
            <table className="w-full border-collapse text-[9.5px]">
              <thead>
                <tr
                  style={{
                    backgroundColor:
                      visual.layoutStyle === 'executive-dark' || visual.layoutStyle === 'stem-tech'
                        ? spec.accentColor
                        : spec.headerShading,
                    color:
                      visual.layoutStyle === 'executive-dark' || visual.layoutStyle === 'stem-tech'
                        ? '#FFFFFF'
                        : spec.accentColor,
                  }}
                >
                  <th className="text-left px-2.5 py-1.5 font-bold border-b border-slate-200/90">
                    Subject
                  </th>
                  <th className="text-center px-2 py-1.5 font-bold border-b border-slate-200/90 w-[44px]">
                    Max
                  </th>
                  <th className="text-center px-2 py-1.5 font-bold border-b border-slate-200/90 w-[52px]">
                    Marks
                  </th>
                  <th className="text-center px-2 py-1.5 font-bold border-b border-slate-200/90 w-[50px]">
                    Grade
                  </th>
                  {includeSubjectRemarks && (
                    <th className="text-left px-2.5 py-1.5 font-bold border-b border-slate-200/90 w-[132px]">
                      Remarks
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {subjectsToShow.map((sub, idx) => (
                  <tr
                    key={sub.name}
                    style={{ backgroundColor: idx % 2 === 1 ? spec.zebraColor : '#FFFFFF' }}
                    className="border-b border-slate-200/70 last:border-b-0"
                  >
                    <td className="px-2.5 py-1.5 font-medium text-slate-800">{sub.name}</td>
                    <td className="px-2 py-1.5 text-center text-slate-400 tabular-nums">
                      {sub.max}
                    </td>
                    <td className="px-2 py-1.5 text-center font-semibold text-slate-900 tabular-nums">
                      {sub.obt}
                    </td>
                    <td
                      style={{ color: spec.accentColor }}
                      className="px-2 py-1.5 text-center font-bold"
                    >
                      {sub.grade}
                    </td>
                    {includeSubjectRemarks && (
                      <td className="px-2.5 py-1.5 text-slate-500 text-[9px] truncate">
                        {sub.remark}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Summary KPI Strip */}
          <div
            style={{
              backgroundColor: spec.headerShading,
              borderColor: `${spec.accentColor}30`,
            }}
            className="grid grid-cols-3 divide-x divide-slate-200/80 border rounded-[5px] text-center py-1.5 text-[9.5px]"
          >
            <div>
              <span className="text-slate-500 mr-1">Total:</span>
              <span className="font-bold text-slate-900 tabular-nums">456 / 500</span>
            </div>
            <div>
              <span className="text-slate-500 mr-1">Percentage:</span>
              <span style={{ color: spec.accentColor }} className="font-bold tabular-nums">
                91.2%
              </span>
            </div>
            <div>
              <span className="text-slate-500 mr-1">Grade:</span>
              <span style={{ color: spec.accentColor }} className="font-bold">
                A1 (Distinction)
              </span>
            </div>
          </div>

          {/* Domain Add-on Preview Block */}
          {spec.addons &&
            spec.addons.some((a) => a !== 'inline-signatures' && a !== 'honors-banner') &&
            !isLandscape && (
              <div
                style={{ borderColor: `${spec.accentColor}26`, backgroundColor: '#FFFFFFD9' }}
                className="border rounded-[5px] px-3 py-1.5 text-[8.5px]"
              >
                {spec.addons.includes('nep-holistic') && (
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: spec.accentColor }} className="font-bold">
                      Holistic Development
                    </span>
                    <span className="text-slate-600">
                      Work Ed: <b>A+</b> · Art: <b>A</b> · Health & Sports: <b>A+</b> · Conduct: <b>A+</b>
                    </span>
                  </div>
                )}
                {!spec.addons.includes('nep-holistic') &&
                  spec.addons.includes('ib-learner-profile') && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: spec.accentColor }} className="font-bold">
                        Learner Profile
                      </span>
                      <span className="text-slate-600">
                        Inquirer · Thinker · Communicator · Principled · Reflective
                      </span>
                    </div>
                  )}
                {!spec.addons.includes('nep-holistic') &&
                  !spec.addons.includes('ib-learner-profile') &&
                  spec.addons.includes('montessori-milestones') && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: spec.accentColor }} className="font-bold">
                        Learning Milestones
                      </span>
                      <span className="text-amber-600 font-semibold">
                        Practical Life ★★★★★ · Sensorial ★★★★☆ · Language ★★★★★
                      </span>
                    </div>
                  )}
                {!spec.addons.includes('nep-holistic') &&
                  !spec.addons.includes('ib-learner-profile') &&
                  !spec.addons.includes('montessori-milestones') &&
                  spec.addons.includes('stem-lab-summary') && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: spec.accentColor }} className="font-bold">
                        Practical & Lab Skills
                      </span>
                      <span className="text-slate-600">
                        Science Lab: <b>A+</b> · Computing: <b>96%</b> · Project Work: <b>A+</b>
                      </span>
                    </div>
                  )}
                {!spec.addons.includes('nep-holistic') &&
                  !spec.addons.includes('ib-learner-profile') &&
                  !spec.addons.includes('montessori-milestones') &&
                  !spec.addons.includes('stem-lab-summary') && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: spec.accentColor }} className="font-bold">
                        Co-Scholastic & Result
                      </span>
                      <span className="text-slate-600">
                        Art: <b>A</b> · Sports: <b>A+</b> · Status: <b>Promoted</b>
                      </span>
                    </div>
                  )}
              </div>
            )}

          {/* LIVE Class Teacher Remarks Box */}
          {includeClassTeacherRemarks && (
            <div
              style={{
                borderColor: `${spec.accentColor}38`,
                backgroundColor: '#FFFFFFF2',
              }}
              className={`px-3 py-2 text-[9px] ${
                isDoubleBorder ? 'border-[2px]' : 'border rounded-[5px]'
              }`}
            >
              <div
                style={{ color: spec.accentColor }}
                className="font-bold text-[8px] uppercase tracking-wider mb-0.5"
              >
                {spec.remarksLabel}
              </div>
              <p className="text-slate-600 leading-snug">
                Aarav shows clear conceptual understanding, consistent regularity, and active participation across all subjects.
              </p>
            </div>
          )}
        </div>

        {/* BOTTOM FOOTER: Signatures + Verification QR */}
        <div className="relative z-10 flex items-end justify-between gap-4 pt-2 mt-1 border-t border-slate-200/70">
          <div className="flex-1 grid grid-cols-3 gap-4 text-center text-[8.5px] font-medium text-slate-500 pt-2.5">
            <div>
              <div className="border-t border-slate-400/70 pt-1">Class Teacher</div>
            </div>
            <div>
              <div className="border-t border-slate-400/70 pt-1">Principal</div>
            </div>
            <div>
              <div className="border-t border-slate-400/70 pt-1">Parent</div>
            </div>
          </div>
          {spec.showQr && (
            <div className="shrink-0 flex flex-col items-center gap-0.5">
              <svg
                viewBox="0 0 5 5"
                className="w-[32px] h-[32px] p-0.5 border border-slate-600 bg-white fill-slate-900"
                aria-hidden="true"
              >
                <path d="M0 0h3v1H0zM4 0h1v1H4zM0 1h1v1H0zM2 1h2v1H2zM0 2h3v1H0zM4 2h1v1H4zM1 3h1v1H1zM3 3h2v1H3zM0 4h1v1H0zM2 4h3v1H2z" />
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default function ReportCardTemplateGalleryModal({
  open,
  onClose,
  selectedExamLabel,
  initialRemarksOption,
  onApplyTemplate,
  onStartBlankDocument,
}: ReportCardTemplateGalleryModalProps) {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<
    'all' | 'sva-official' | ReportCardCatalogCategoryId
  >('all');
  const [remarksOption, setRemarksOption] = useState<ReportCardRemarksOption>(
    initialRemarksOption || {
      includeSubjectRemarks: true,
      includeClassTeacherRemarks: true,
    }
  );
  const [previewSpecId, setPreviewSpecId] = useState<string | null>(null);
  const [officialPreviewPage, setOfficialPreviewPage] = useState<1 | 2 | 3>(1);
  // Progressively hydrate below-the-fold previews after the modal frame + top 12 cards paint
  const [renderedPreviewLimit, setRenderedPreviewLimit] = useState<number>(
    INITIAL_VIEWPORT_PREVIEW_COUNT
  );

  useEffect(() => {
    if (!open) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      setRenderedPreviewLimit(28);
      raf2 = window.requestAnimationFrame(() => {
        setRenderedPreviewLimit(ALL_REPORT_CARD_CATALOG_TEMPLATES.length);
      });
    });
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [open]);

  useEffect(() => {
    setOfficialPreviewPage(1);
  }, [previewSpecId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: ALL_REPORT_CARD_CATALOG_TEMPLATES.length,
      'sva-official': SVA_OFFICIAL_CATALOG_TEMPLATES.length,
    };
    for (const item of ALL_REPORT_CARD_CATALOG_TEMPLATES) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  // Pin Official SVA SA & PT templates #1 and #2 at the very top, then Sleek & Minimalist
  const orderedCatalog = useMemo(() => {
    return [...ALL_REPORT_CARD_CATALOG_TEMPLATES].sort((a, b) => {
      const aOfficial = a.officialExactLayout === 'sva-sa-book' ? -2 : a.officialExactLayout === 'sva-pt-card' ? -1 : 0;
      const bOfficial = b.officialExactLayout === 'sva-sa-book' ? -2 : b.officialExactLayout === 'sva-pt-card' ? -1 : 0;
      if (aOfficial !== bOfficial) return aOfficial - bOfficial;
      const aSleek = a.rank >= 51 ? 0 : a.category === 'minimal-executive' ? 1 : 2;
      const bSleek = b.rank >= 51 ? 0 : b.category === 'minimal-executive' ? 1 : 2;
      if (aSleek !== bSleek) return aSleek - bSleek;
      return a.rank - b.rank;
    });
  }, []);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedCatalog.filter((tpl) => {
      if (activeCategory === 'sva-official') {
        if (!tpl.officialExactLayout) return false;
      } else if (activeCategory !== 'all' && tpl.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const visual = getCachedVisualStyle(tpl);
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.origin.toLowerCase().includes(q) ||
        tpl.summary.toLowerCase().includes(q) ||
        tpl.displayFont.toLowerCase().includes(q) ||
        visual.layoutLabel.toLowerCase().includes(q) ||
        (tpl.officialExactLayout ? 'my school official sva sa pt report book'.includes(q) : false)
      );
    });
  }, [activeCategory, orderedCatalog, search]);

  const previewIndex = useMemo(
    () => (previewSpecId ? filteredTemplates.findIndex((t) => t.id === previewSpecId) : -1),
    [filteredTemplates, previewSpecId]
  );
  const previewSpec = previewIndex >= 0 ? filteredTemplates[previewIndex] : null;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewSpecId) {
          setPreviewSpecId(null);
        } else {
          onClose();
        }
      } else if (previewSpecId && filteredTemplates.length > 1) {
        if (e.key === 'ArrowRight') {
          const nextIdx = (previewIndex + 1) % filteredTemplates.length;
          setPreviewSpecId(filteredTemplates[nextIdx].id);
        } else if (e.key === 'ArrowLeft') {
          const prevIdx =
            (previewIndex - 1 + filteredTemplates.length) % filteredTemplates.length;
          setPreviewSpecId(filteredTemplates[prevIdx].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, previewSpecId, previewIndex, filteredTemplates]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report Card Templates"
      data-testid="report-card-gallery-50-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="erp-backdrop-enter fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 lg:p-5"
    >
      <div className="erp-modal-enter relative w-full max-w-[1320px] h-[93vh] max-h-[920px] bg-white border border-slate-200/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base sm:text-lg font-bold tracking-[-0.02em] text-slate-900 truncate">
                Report Card Templates
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any thumbnail to preview full size{selectedExamLabel ? ` · Applying to ${selectedExamLabel}` : ''}. Toggle remarks on or off before applying.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onStartBlankDocument && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartBlankDocument();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                Blank Page
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close templates gallery"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Streamlined Search, Remarks Toggles & Category Bar */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50/90 border-b border-slate-200/80 flex flex-col gap-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {/* Search Box */}
            <div className="relative w-full sm:w-[320px] shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="gallery-50-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search templates (SVA Official, SA, PT, Minimal, CBSE...)"
                className="w-full h-9 pl-9 pr-8 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Clean Direct Toggles for Subject & Class Teacher Remarks */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 mr-0.5">Include:</span>
              <button
                type="button"
                role="switch"
                aria-checked={remarksOption.includeSubjectRemarks}
                data-testid="gallery-toggle-subject-remarks"
                onClick={() =>
                  setRemarksOption((prev) => ({
                    ...prev,
                    includeSubjectRemarks: !prev.includeSubjectRemarks,
                  }))
                }
                className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  remarksOption.includeSubjectRemarks
                    ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center border ${
                    remarksOption.includeSubjectRemarks
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {remarksOption.includeSubjectRemarks && <Check className="w-2.5 h-2.5" />}
                </span>
                Subject Remarks
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={remarksOption.includeClassTeacherRemarks}
                data-testid="gallery-toggle-class-remarks"
                onClick={() =>
                  setRemarksOption((prev) => ({
                    ...prev,
                    includeClassTeacherRemarks: !prev.includeClassTeacherRemarks,
                  }))
                }
                className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  remarksOption.includeClassTeacherRemarks
                    ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center border ${
                    remarksOption.includeClassTeacherRemarks
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {remarksOption.includeClassTeacherRemarks && <Check className="w-2.5 h-2.5" />}
                </span>
                Class Teacher Remarks
              </button>
            </div>
          </div>

          {/* Category Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              data-testid="gallery-cat-all"
              onClick={() => setActiveCategory('all')}
              className={`h-8 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeCategory === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              All Templates ({categoryCounts.all})
            </button>
            <button
              type="button"
              data-testid="gallery-cat-sva-official"
              onClick={() => setActiveCategory('sva-official')}
              className={`h-8 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeCategory === 'sva-official'
                  ? 'bg-[#27457B] text-white border-[#27457B]'
                  : 'bg-blue-50/80 text-[#27457B] border-blue-200 hover:bg-blue-100/70'
              }`}
            >
              My School (SVA){' '}
              <span className={activeCategory === 'sva-official' ? 'text-blue-100' : 'text-blue-600/80'}>
                ({categoryCounts['sva-official'] || 0})
              </span>
            </button>
            {REPORT_CARD_CATALOG_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`gallery-cat-${cat.id}`}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`h-8 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {cat.label}{' '}
                  <span className={active ? 'text-slate-300' : 'text-slate-400'}>
                    ({categoryCounts[cat.id] || 0})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Scrollable Visual Thumbnail Grid */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 bg-[#F4F6F9]">
          {filteredTemplates.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No templates match &ldquo;{search}&rdquo;
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try searching for Minimal, CBSE, NEP 2020, IB, Primary, or Landscape.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setActiveCategory('all');
                }}
                className="mt-4 h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer"
              >
                Show All Templates
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredTemplates.map((spec, cardIdx) => {
                const visual = getCachedVisualStyle(spec);
                const isLandscape = spec.orientation === 'landscape';
                const shouldRenderPreview = cardIdx < renderedPreviewLimit;
                const formatMeta = [
                  visual.layoutLabel,
                  spec.paperSize === 'A5'
                    ? 'A5'
                    : isLandscape
                    ? 'A4 Landscape'
                    : spec.singlePage
                    ? '1-Page A4'
                    : 'A4',
                  spec.showQr ? 'QR' : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <article
                    key={spec.id}
                    data-testid={`catalog-template-card-${spec.id}`}
                    className="erp-content-auto-card group bg-white border border-slate-200/90 hover:border-blue-400/90 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_24px_-8px_rgba(15,23,42,0.12)] transition-[border-color,box-shadow,transform] duration-150 flex flex-col"
                  >
                    {/* Visual Miniature Stage — Click to Preview Full-Size */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPreviewSpecId(spec.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPreviewSpecId(spec.id);
                        }
                      }}
                      className="relative w-full h-[276px] bg-[#E9EDF3] flex items-center justify-center p-3 overflow-hidden cursor-pointer"
                    >
                      <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
                        {shouldRenderPreview ? (
                          <LiveReportCardVisualPreview
                            spec={spec}
                            includeSubjectRemarks={remarksOption.includeSubjectRemarks}
                            includeClassTeacherRemarks={remarksOption.includeClassTeacherRemarks}
                            targetWidthPx={isLandscape ? 268 : 182}
                          />
                        ) : (
                          <div
                            style={{
                              width: isLandscape ? '268px' : '182px',
                              height: isLandscape ? '189px' : '258px',
                              background: spec.pageBgGradient || spec.pageBgTint || '#FFFFFF',
                            }}
                            className="rounded-[6px] shadow-[0_8px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/10 shrink-0"
                          />
                        )}
                      </div>

                      <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/12 transition-opacity duration-150 flex items-end justify-center pb-3 opacity-0 group-hover:opacity-100 pointer-events-none">
                        <span className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-white/95 text-slate-900 text-xs font-semibold shadow-md">
                          <Eye className="w-3.5 h-3.5 text-blue-600" />
                          Preview
                        </span>
                      </div>
                    </div>

                    {/* Card Details & Clean 2-Button Footer */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate font-medium">{spec.origin}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            <span
                              style={{ backgroundColor: spec.accentColor }}
                              className="w-2.5 h-2.5 rounded-full ring-1 ring-slate-900/10"
                            />
                            <span
                              style={{ backgroundColor: visual.secondaryColor }}
                              className="w-2.5 h-2.5 rounded-full ring-1 ring-slate-900/10"
                            />
                          </span>
                        </div>
                        <h3 className="text-[13px] font-bold text-slate-900 leading-snug mt-0.5 line-clamp-1">
                          {spec.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{formatMeta}</p>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          data-testid={`apply-catalog-template-${spec.id}`}
                          onClick={() => onApplyTemplate(spec, remarksOption, false)}
                          className="flex-1 h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Use Template
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplyTemplate(spec, remarksOption, true)}
                          className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Customize
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* LARGE INTERACTIVE PREVIEW LIGHTBOX */}
        {previewSpec && (() => {
          const previewVisual = getCatalogVisualStyle(previewSpec);
          const isPreviewLandscape = previewSpec.orientation === 'landscape';
          return (
            <div
              data-testid="template-lightbox-preview"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPreviewSpecId(null);
              }}
              className="erp-backdrop-enter absolute inset-0 z-30 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            >
              <div className="erp-modal-enter w-full max-w-[1040px] max-h-full bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col lg:flex-row overflow-hidden">
                {/* Left: Crisp Full-Detail Visual Preview Stage */}
                <div className="relative flex-1 bg-[#E7ECF2] flex flex-col items-center justify-center p-4 sm:p-6 overflow-auto min-h-[360px] gap-3">
                  {previewSpec.officialExactLayout && (
                    <div className="inline-flex items-center bg-white/95 p-1 rounded-xl border border-slate-200/90 shadow-xs z-20">
                      {(previewSpec.officialExactLayout === 'sva-sa-book'
                        ? ([
                            { p: 1 as const, label: 'Page 1 · Cover' },
                            { p: 2 as const, label: 'Page 2 · Marks & Remarks' },
                            { p: 3 as const, label: 'Page 3 · Co-Scholastic' },
                          ] as const)
                        : ([
                            { p: 1 as const, label: 'Page 1 · Marks Card' },
                            { p: 2 as const, label: 'Page 2 · Grading & Sign' },
                          ] as const)
                      ).map((tab) => (
                        <button
                          key={tab.p}
                          type="button"
                          onClick={() => setOfficialPreviewPage(tab.p)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            officialPreviewPage === tab.p
                              ? 'bg-[#27457B] text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredTemplates.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous template"
                        onClick={() => {
                          const prevIdx =
                            (previewIndex - 1 + filteredTemplates.length) %
                            filteredTemplates.length;
                          setPreviewSpecId(filteredTemplates[prevIdx].id);
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-700 shadow-md border border-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next template"
                        onClick={() => {
                          const nextIdx = (previewIndex + 1) % filteredTemplates.length;
                          setPreviewSpecId(filteredTemplates[nextIdx].id);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-700 shadow-md border border-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}

                  <LiveReportCardVisualPreview
                    spec={previewSpec}
                    includeSubjectRemarks={remarksOption.includeSubjectRemarks}
                    includeClassTeacherRemarks={remarksOption.includeClassTeacherRemarks}
                    targetWidthPx={isPreviewLandscape ? 560 : 410}
                    officialPreviewPage={officialPreviewPage}
                  />
                </div>

                {/* Right: Template Inspector, Live Remarks Switches & Apply CTAs */}
                <div className="w-full lg:w-[330px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 p-5 flex flex-col justify-between gap-5 overflow-y-auto">
                  <div className="flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-blue-600">
                          {previewSpec.origin} · {previewVisual.layoutLabel}
                        </div>
                        <h3 className="text-base font-bold text-slate-900 leading-snug mt-0.5">
                          {previewSpec.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {previewSpec.paperSize || 'A4'}{' '}
                          {isPreviewLandscape ? 'Landscape' : 'Portrait'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewSpecId(null)}
                        aria-label="Close full preview"
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {previewSpec.summary}
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px]">
                      <div>
                        <div className="text-slate-400 font-medium">Fonts</div>
                        <div className="font-semibold text-slate-800 mt-0.5 truncate">
                          {previewSpec.displayFont}
                        </div>
                        <div className="text-slate-500 truncate">{previewSpec.bodyFont}</div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-medium">Colors</div>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span
                            style={{ backgroundColor: previewSpec.accentColor }}
                            className="w-5 h-5 rounded-md ring-1 ring-slate-900/10"
                          />
                          <span
                            style={{ backgroundColor: previewVisual.secondaryColor }}
                            className="w-5 h-5 rounded-md ring-1 ring-slate-900/10"
                          />
                          <span
                            style={{ backgroundColor: previewSpec.headerShading }}
                            className="w-5 h-5 rounded-md ring-1 ring-slate-900/10"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Live Remarks Controls inside Preview */}
                    <div className="flex flex-col gap-2">
                      <div className="text-[11px] font-semibold text-slate-700">
                        Include on Report Card
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={remarksOption.includeSubjectRemarks}
                        onClick={() =>
                          setRemarksOption((prev) => ({
                            ...prev,
                            includeSubjectRemarks: !prev.includeSubjectRemarks,
                          }))
                        }
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                          remarksOption.includeSubjectRemarks
                            ? 'bg-blue-50/90 border-blue-200 text-blue-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span>Subject Remarks</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            remarksOption.includeSubjectRemarks
                              ? 'text-blue-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {remarksOption.includeSubjectRemarks ? 'Included' : 'Hidden'}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={remarksOption.includeClassTeacherRemarks}
                        onClick={() =>
                          setRemarksOption((prev) => ({
                            ...prev,
                            includeClassTeacherRemarks: !prev.includeClassTeacherRemarks,
                          }))
                        }
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                          remarksOption.includeClassTeacherRemarks
                            ? 'bg-blue-50/90 border-blue-200 text-blue-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span>Class Teacher Remarks</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            remarksOption.includeClassTeacherRemarks
                              ? 'text-blue-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {remarksOption.includeClassTeacherRemarks ? 'Included' : 'Hidden'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Primary & Secondary Actions */}
                  <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      data-testid="lightbox-use-template-btn"
                      onClick={() => onApplyTemplate(previewSpec, remarksOption, false)}
                      className="w-full h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Use Template</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onApplyTemplate(previewSpec, remarksOption, true)}
                      className="w-full h-9 px-4 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                    >
                      Customize Design
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
