'use client';

import React from 'react';
import Image from 'next/image';
import {
  ComputedStudentResult,
  ExamInfo,
  REPORT_CARD_GRADING_SYSTEM,
  SA_ATTITUDES_VALUES_ITEMS,
  SA_HEALTH_PE_ITEMS,
  SA_LIFE_SKILLS_ITEMS,
  SA_PART3_ACTIVITIES_ITEMS,
  getSaExamHeading,
  getSaRomanGrade,
  getSaShortCode,
  getStudentPtProfile,
  getStudentSaCoScholasticIndicators,
} from '@/lib/report-card-types';
import { getDefaultClassTeacherRemark } from '@/lib/remarks-utils';
import {
  extractSaCsRowValues,
  extractSaHindiRowValues,
  extractSaStandardRowValues,
  formatSaPercentage,
  getOrderedSaMarksDetails,
  getOrderedSaRemarksRows,
  isSaComputerScienceSubject,
  isSaHindiSubject,
} from '@/lib/sa-report-book-helpers';

export interface SaReportBookSheetProps {
  result: ComputedStudentResult;
  examCodeOrName: string;
  schoolExamInfo: ExamInfo;
  schoolLogoSrc: string;
  showSubjectRemarks?: boolean;
  showClassTeacherRemarks?: boolean;
  canEditRemarksLink?: boolean;
  onEditRemarksClick?: () => void;
  onEditCoScholasticClick?: () => void;
  disablePrintRoot?: boolean;
  onlyPage?: 1 | 2 | 3;
}

const DEFAULT_SA_MOBILE = '+91 8655706526 / 022 41770000';
const DEFAULT_SA_SUPPORT_EMAIL = 'support@saraswatividya.academy';

export default function SaReportBookSheet({
  result,
  examCodeOrName,
  schoolExamInfo,
  schoolLogoSrc,
  showSubjectRemarks = true,
  showClassTeacherRemarks = true,
  canEditRemarksLink = false,
  onEditRemarksClick,
  onEditCoScholasticClick,
  disablePrintRoot = false,
  onlyPage,
}: SaReportBookSheetProps) {
  const { student } = result;
  const profile = getStudentPtProfile(student);
  const romanGrade = getSaRomanGrade(student);
  const sectionUpper = (student.section || '').trim().toUpperCase();
  const saHeading = getSaExamHeading(examCodeOrName);
  const saShortCode = getSaShortCode(examCodeOrName);
  const orderedMarks = getOrderedSaMarksDetails(result);
  const remarksRows = getOrderedSaRemarksRows(result);
  const indicators = getStudentSaCoScholasticIndicators(student);
  const pctFormatted = formatSaPercentage(result.totalObtained, result.totalMax);

  const hasAnySaMarks = result.subjectDetails.some(
    (s) => s.obtained !== null && s.obtained !== undefined
  );
  const saRemark =
    student.customRemarks && student.customRemarks.trim().length > 0
      ? student.customRemarks.trim()
      : hasAnySaMarks
      ? getDefaultClassTeacherRemark(result.percentage, result.status)
      : '';

  const mobileDisplay = schoolExamInfo.schoolMobile || DEFAULT_SA_MOBILE;
  const supportEmail = schoolExamInfo.supportEmail || DEFAULT_SA_SUPPORT_EMAIL;
  const cleanHeight = (profile.height || '').trim().replace(/\s*cm$/i, '');
  const cleanWeight = (profile.weight || '').trim().replace(/\s*kg$/i, '');
  const heightDisplay = cleanHeight ? `${cleanHeight} cm` : '';
  const weightDisplay = cleanWeight ? `${cleanWeight} kg` : '';

  return (
    <div
      id={disablePrintRoot ? undefined : 'report-card-print-area'}
      className={`${
        disablePrintRoot ? 'printable-report-card-item' : 'printable-report-card'
      } w-[794px] mx-auto flex flex-col gap-6 text-black`}
    >
      {/* =====================================================================
          PAGE 1 — COVER, STUDENT PROFILE, HEALTH STATUS, ATTENDANCE & SIGNATURES
         ===================================================================== */}
      {(!onlyPage || onlyPage === 1) && (
      <div
        data-testid="sa-report-card-page-1"
        className={`a4-report-card-sheet w-full bg-white ${
          onlyPage ? '' : 'border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)]'
        } px-[74px] pt-[52px] pb-[56px] text-black font-sa-aptos`}
        style={{ minHeight: '1123px' }}
      >
        {/* Top Centered School Crest */}
        <div className="flex justify-center">
          <Image
            src={schoolLogoSrc}
            alt="Saraswati Vidya Academy Crest"
            width={182}
            height={182}
            referrerPolicy="no-referrer"
            className="w-[180px] h-[180px] object-contain"
            priority
          />
        </div>

        {/* School Name, CBSE Affiliation & Contact Info */}
        <div className="text-center mt-[24px]">
          <h2
            className="font-rockwell-eb text-[35.5px] leading-[1.15] tracking-normal text-[#27457B] whitespace-nowrap"
            style={{
              fontFamily: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
              fontWeight: 800,
              fontSynthesis: 'none',
            }}
          >
            {schoolExamInfo.schoolName}
          </h2>
          <p className="font-sa-aptos sa-bold text-[11px] leading-[1.4] text-black mt-[3px] uppercase">
            CBSE AFFILIATION NUMBER - {schoolExamInfo.affiliationNo}
          </p>
          <p className="font-sa-aptos text-[13.5px] leading-[1.38] text-black mt-[1px]">
            Address: {schoolExamInfo.schoolAddress}
          </p>
          <p className="font-sa-aptos text-[13.5px] leading-[1.38] text-black">
            Mobile No.: {mobileDisplay} Email Id:{' '}
            <a
              href={`mailto:${supportEmail}`}
              className="text-[#0000FF] underline"
            >
              {supportEmail}
            </a>
          </p>
        </div>

        {/* REPORT BOOK / SUMMATIVE ASSESSMENT - 1 (or 2) in Baumans */}
        <div className="text-center mt-[14px] mb-[26px]">
          <div className="font-baumans text-[23.5px] leading-[1.42] tracking-normal text-black uppercase">
            REPORT BOOK
          </div>
          <div
            data-testid="sa-report-card-heading"
            className="font-baumans text-[23.5px] leading-[1.42] tracking-normal text-black uppercase"
          >
            {saHeading}
          </div>
        </div>

        {/* Table 1: Class, Session, Student's Profile, Health Status, Attendance */}
        <table
          data-testid="sa-student-particulars-table"
          className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.35] text-black"
        >
          <colgroup>
            <col style={{ width: '50%' }} />
            <col style={{ width: '50%' }} />
          </colgroup>
          <tbody>
            <tr>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                Class: <span className="sa-bold">{romanGrade}</span>
              </td>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                Session: <span className="sa-bold">{schoolExamInfo.academicSession}</span>
              </td>
            </tr>
            <tr>
              <td
                colSpan={2}
                className="rc-sa-section-bar px-[8px] py-[4.5px] text-left align-middle"
              >
                <span className="sa-bold">Student’s Profile:</span>
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="px-[8px] py-[4.5px] text-left align-middle">
                Name of the student: {student.name}
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="px-[8px] py-[4.5px] text-left align-middle">
                Section: {sectionUpper}
              </td>
            </tr>
            <tr>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                Roll No: {profile.rollNoDisplay}
              </td>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                House: {profile.house}
              </td>
            </tr>
            <tr>
              <td
                colSpan={2}
                className="rc-sa-section-bar px-[8px] py-[4.5px] text-left align-middle"
              >
                <span className="sa-bold">Health Status:</span>
              </td>
            </tr>
            <tr>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                Height: {heightDisplay}
              </td>
              <td className="px-[8px] py-[4.5px] text-left align-middle">
                Weight: {weightDisplay}
              </td>
            </tr>
            <tr>
              <td
                colSpan={2}
                className="rc-sa-section-bar px-[8px] py-[4.5px] text-left align-middle"
              >
                <span className="sa-bold">Attendance:</span>
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="px-[8px] py-[4.5px] text-left align-middle">
                Total attendance of the student: {profile.attendance}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Table 2: 2x2 Signatures Box */}
        <table
          data-testid="sa-signatures-table"
          className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.35] text-black mt-[28px]"
        >
          <colgroup>
            <col style={{ width: '50%' }} />
            <col style={{ width: '50%' }} />
          </colgroup>
          <tbody>
            <tr className="h-[54px]">
              <td className="px-[8px] py-[6px] text-left align-middle">
                Signature of Teacher:
              </td>
              <td className="px-[8px] py-[6px] text-left align-middle">
                Signature of Vice Principal:
              </td>
            </tr>
            <tr className="h-[54px]">
              <td className="px-[8px] py-[6px] text-left align-middle">
                Signature of the Principal:
              </td>
              <td className="px-[8px] py-[6px] text-left align-middle">
                Signature of Parent:
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      )}

      {/* =====================================================================
          PAGE 2 — PART – 1: ACADEMIC PERFORMANCE: SCHOLASTIC AREAS*
         ===================================================================== */}
      {(!onlyPage || onlyPage === 2) && (
      <div
        data-testid="sa-report-card-page-2"
        className={`a4-report-card-sheet w-full bg-white ${
          onlyPage ? '' : 'border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)]'
        } px-[74px] pt-[46px] pb-[46px] text-black font-sa-calibri`}
        style={{
          minHeight: '1123px',
          pageBreakBefore: onlyPage ? undefined : 'always',
          breakBefore: onlyPage ? undefined : 'page',
        }}
      >
        {/* Part 1 Heading */}
        <div className="text-[13.5px] leading-[1.38] text-black mb-[4px]">
          <div className="font-bold">
            PART – 1: ACADEMIC PERFORMANCE: SCHOLASTIC AREAS*
          </div>
          <div className="font-normal">A.</div>
        </div>

        {/* Table 1: 10-Track Precision Scholastic Marks Table */}
        <table
          data-testid="sa-subjects-table"
          className="rc-sa-table font-sa-calibri text-[13.5px] leading-[1.26] text-black"
        >
          <colgroup>
            <col style={{ width: '16.3%' }} />
            <col style={{ width: '9.5%' }} />
            <col style={{ width: '9.5%' }} />
            <col style={{ width: '6.8%' }} />
            <col style={{ width: '12.2%' }} />
            <col style={{ width: '2.8%' }} />
            <col style={{ width: '13.5%' }} />
            <col style={{ width: '8.2%' }} />
            <col style={{ width: '12.2%' }} />
            <col style={{ width: '9.0%' }} />
          </colgroup>
          <thead>
            <tr>
              <th
                rowSpan={2}
                colSpan={1}
                className="px-[6px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Subject
              </th>
              <th
                colSpan={1}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Pen
                <br />
                and
                <br />
                Paper
                <br />
                Test
              </th>
              <th
                colSpan={2}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Multiple
                <br />
                Assessments
                <br />
                /Listening
              </th>
              <th
                colSpan={2}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Subject
                <br />
                Enrichment
                <br />
                Activity
                <br />
                /Speaking
              </th>
              <th
                colSpan={1}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Portfolio
                <br />
                /Project
              </th>
              <th
                colSpan={1}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white whitespace-nowrap"
              >
                {saShortCode}
              </th>
              <th
                colSpan={1}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Marks
                <br />
                obtained
              </th>
              <th
                rowSpan={2}
                colSpan={1}
                className="px-[4px] py-[5px] text-center align-middle font-bold bg-white"
              >
                Grade
              </th>
            </tr>
            <tr>
              <th colSpan={1} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                5M
              </th>
              <th colSpan={2} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                5M
              </th>
              <th colSpan={2} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                5M
              </th>
              <th colSpan={1} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                5M
              </th>
              <th colSpan={1} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                80M
              </th>
              <th colSpan={1} className="px-[4px] py-[4px] text-center align-middle font-bold bg-white">
                100M
              </th>
            </tr>
          </thead>
          <tbody>
            {orderedMarks.map((detail) => {
              if (isSaHindiSubject(detail.name)) {
                const hv = extractSaHindiRowValues(detail);
                return (
                  <tr key={detail.name}>
                    <td colSpan={1} className="px-[7px] py-[5px] text-left align-middle font-bold">
                      Hindi
                    </td>
                    <td
                      colSpan={2}
                      className="px-[4px] py-[5px] text-center align-middle whitespace-nowrap"
                    >
                      <span className="font-bold">Listening:</span>
                      {hv.listening} /20
                    </td>
                    <td
                      colSpan={2}
                      className="px-[4px] py-[5px] text-center align-middle whitespace-nowrap"
                    >
                      <span className="font-bold">Speaking:</span>
                      {hv.speaking}/20
                    </td>
                    <td
                      colSpan={2}
                      className="px-[4px] py-[5px] text-center align-middle whitespace-nowrap"
                    >
                      <span className="font-bold">Project:</span>
                      {hv.project} /15
                    </td>
                    <td
                      colSpan={1}
                      className="px-[4px] py-[5px] text-center align-middle whitespace-nowrap"
                    >
                      {hv.saExam}/45
                    </td>
                    <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                      {hv.obtained}
                    </td>
                    <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                      {hv.grade}
                    </td>
                  </tr>
                );
              }

              if (isSaComputerScienceSubject(detail.name)) {
                const cv = extractSaCsRowValues(detail);
                return (
                  <tr key={detail.name}>
                    <td colSpan={1} className="px-[7px] py-[4px] text-left align-middle font-bold leading-[1.2]">
                      Computer
                      <br />
                      Science
                    </td>
                    <td colSpan={4} className="px-[6px] py-[4px] text-center align-middle">
                      <span className="font-bold">Practical:</span> {cv.practical}/20
                    </td>
                    <td colSpan={3} className="px-[6px] py-[4px] text-center align-middle">
                      <span className="font-bold">Theory:</span> {cv.theory}
                    </td>
                    <td colSpan={1} className="px-[4px] py-[4px] text-center align-middle">
                      {cv.obtained}
                    </td>
                    <td colSpan={1} className="px-[4px] py-[4px] text-center align-middle">
                      {cv.grade}
                    </td>
                  </tr>
                );
              }

              const sv = extractSaStandardRowValues(detail);
              return (
                <tr key={detail.name}>
                  <td colSpan={1} className="px-[7px] py-[5px] text-left align-middle font-bold">
                    {sv.label}
                  </td>
                  <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.penPaper}
                  </td>
                  <td colSpan={2} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.multipleAssessment}
                  </td>
                  <td colSpan={2} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.subjectEnrichment}
                  </td>
                  <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.portfolio}
                  </td>
                  <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.writtenExam}
                  </td>
                  <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.obtained}
                  </td>
                  <td colSpan={1} className="px-[4px] py-[5px] text-center align-middle">
                    {sv.grade}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Table 2: Summary Strip */}
        <table
          data-testid="sa-summary-table"
          className="rc-sa-table font-sa-calibri text-[13.5px] font-bold text-black mt-[16px]"
        >
          <colgroup>
            <col style={{ width: '51.8%' }} />
            <col style={{ width: '48.2%' }} />
          </colgroup>
          <tbody>
            <tr>
              <td className="px-[8px] py-[5px] text-left align-middle">
                Total marks Obtained: {result.totalObtained}/{result.totalMax}
              </td>
              <td className="px-[8px] py-[5px] align-middle">
                <div className="flex items-center justify-between gap-2">
                  <span>PERCENTAGE: {pctFormatted}</span>
                  <span>GRADE: {result.grade}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Table 3: Subject-wise Remarks Table */}
        {showSubjectRemarks && (
          <table
            data-testid="sa-subject-remarks-table"
            className="rc-sa-table font-sa-calibri text-[13.5px] leading-[1.3] text-black mt-[16px]"
          >
            <colgroup>
              <col style={{ width: '9.3%' }} />
              <col style={{ width: '25.7%' }} />
              <col style={{ width: '65.0%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-[6px] py-[7px] text-center align-middle font-bold bg-white">
                  SL. NO.
                </th>
                <th className="px-[8px] py-[7px] text-center align-middle font-bold bg-white">
                  NAME OF THE SUBJECT
                </th>
                <th className="px-[8px] py-[7px] text-center align-middle font-bold bg-white">
                  REMARKS
                </th>
              </tr>
            </thead>
            <tbody>
              {remarksRows.map((row) => (
                <tr key={row.subjectUpper}>
                  <td className="px-[6px] py-[5px] text-center align-middle font-bold">
                    {row.slNo}
                  </td>
                  <td className="px-[8px] py-[5px] text-left align-middle font-bold uppercase">
                    {row.subjectUpper}
                  </td>
                  <td className="px-[8px] py-[5px] text-left align-middle font-normal">
                    {row.remark}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Table 4: Class Teacher's Remarks Box */}
        {showClassTeacherRemarks && (
          <table
            data-testid="sa-remarks-table"
            className="rc-sa-table font-sa-calibri text-[13.5px] leading-[1.3] text-black mt-[16px]"
          >
            <colgroup>
              <col style={{ width: '35.1%' }} />
              <col style={{ width: '64.9%' }} />
            </colgroup>
            <tbody>
              <tr>
                <td className="px-[8px] py-[9px] text-center align-middle font-bold whitespace-nowrap">
                  CLASS TEACHER’S REMARKS:
                </td>
                <td className="px-[8px] py-[6px] text-left align-middle font-normal">
                  <div className="flex items-center justify-between gap-2">
                    <span>{saRemark}</span>
                    {canEditRemarksLink && onEditRemarksClick && (
                      <button
                        type="button"
                        onClick={onEditRemarksClick}
                        className="shrink-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700 hover:underline print:hidden no-print cursor-pointer"
                      >
                        Edit Remarks →
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {/* Table 5: Grading System Table (exact slightly left-of-center placement matching original PDF) */}
        <div className="mt-[16px]" style={{ paddingLeft: '130px' }}>
          <table
            data-testid="sa-grading-system-table"
            className="rc-sa-table font-sa-calibri text-[12.5px] leading-[1.2] font-bold text-black"
            style={{ width: '328px' }}
          >
            <colgroup>
              <col style={{ width: '59.1%' }} />
              <col style={{ width: '40.9%' }} />
            </colgroup>
            <thead>
              <tr>
                <th colSpan={2} className="px-[6px] py-[2.5px] text-center align-middle font-bold bg-white">
                  Grading System
                </th>
              </tr>
              <tr>
                <th className="px-[6px] py-[2.5px] text-center align-middle font-bold bg-white">
                  Range of Marks
                </th>
                <th className="px-[6px] py-[2.5px] text-center align-middle font-bold bg-white">
                  Grade
                </th>
              </tr>
            </thead>
            <tbody>
              {REPORT_CARD_GRADING_SYSTEM.map((row) => (
                <tr key={row.grade}>
                  <td className="px-[6px] py-[2px] text-center align-middle font-bold">
                    {row.range}
                  </td>
                  <td className="px-[6px] py-[2px] text-center align-middle font-bold">
                    {row.grade}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* =====================================================================
          PAGE 3 — CO-SCHOLASTIC AREAS (PARTS 2 & 3 DESCRIPTIVE INDICATORS)
         ===================================================================== */}
      {(!onlyPage || onlyPage === 3) && (
      <div
        data-testid="sa-report-card-page-3"
        className={`a4-report-card-sheet w-full bg-white ${
          onlyPage ? '' : 'border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)]'
        } px-[70px] pt-[46px] pb-[46px] text-black font-sa-aptos text-[13.5px] leading-[1.32]`}
        style={{
          minHeight: '1123px',
          pageBreakBefore: onlyPage ? undefined : 'always',
          breakBefore: onlyPage ? undefined : 'page',
        }}
      >
        {/* Top Student Header Box */}
        <table className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.32] text-black">
          <colgroup>
            <col style={{ width: '23.0%' }} />
            <col style={{ width: '77.0%' }} />
          </colgroup>
          <tbody>
            <tr>
              <td className="px-[7px] py-[4px] text-left align-middle">
                <span className="sa-bold">Name of the student:</span>
              </td>
              <td className="px-[7px] py-[4px] text-left align-middle">
                {student.name}
              </td>
            </tr>
            <tr>
              <td className="px-[7px] py-[4px] text-left align-middle">
                <span className="sa-bold">Roll No.: {profile.rollNoDisplay}</span>
              </td>
              <td className="px-[7px] py-[4px] text-left align-middle">
                <span className="sa-bold">
                  Class &amp; Section:{romanGrade} {sectionUpper}
                </span>
              </td>
            </tr>
          </tbody>
        </table>

        {/* PART – 2: CO – SCHOLASTIC AREAS */}
        <div className="mt-[18px]">
          <div className="flex items-center justify-between gap-2">
            <div className="sa-bold leading-[1.35]">PART – 2: CO – SCHOLASTIC AREAS</div>
            {canEditRemarksLink && onEditCoScholasticClick && (
              <button
                type="button"
                data-testid="sa-page3-edit-indicators-link"
                onClick={onEditCoScholasticClick}
                className="shrink-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700 hover:underline print:hidden no-print cursor-pointer"
              >
                Edit Co-Scholastic →
              </button>
            )}
          </div>
          <div className="sa-bold leading-[1.35] mb-[2px]">A: LIFE SKILLS</div>
          <table className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.32] text-black">
            <colgroup>
              <col style={{ width: '17.6%' }} />
              <col style={{ width: '82.4%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">SKILL</th>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  DESCRIPTIVE INDICATORS
                </th>
              </tr>
            </thead>
            <tbody>
              {SA_LIFE_SKILLS_ITEMS.map((item) => (
                <tr key={item.key} className="h-[36px]">
                  <td className="px-[7px] py-[5px] text-left align-middle">{item.label}</td>
                  <td className="px-[7px] py-[5px] text-left align-middle">
                    {indicators[item.key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* B. ATTITUDES & VALUES */}
          <div className="sa-bold leading-[1.35] mt-[16px] mb-[2px]">
            B. ATTITUDES &amp; VALUES
          </div>
          <table className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.32] text-black">
            <colgroup>
              <col style={{ width: '6.6%' }} />
              <col style={{ width: '20.5%' }} />
              <col style={{ width: '72.9%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-[7px] py-[4px] text-left align-middle bg-white">S.No</th>
                <th className="px-[7px] py-[4px] text-left align-middle bg-white">
                  Attitude Towards
                </th>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  DESCRIPTIVE INDICATORS
                </th>
              </tr>
            </thead>
            <tbody>
              {SA_ATTITUDES_VALUES_ITEMS.map((item) => (
                <tr key={item.key} className="h-[35px]">
                  <td className="px-[7px] py-[5px] text-left align-middle">{item.sno}</td>
                  <td className="px-[7px] py-[5px] text-left align-middle">{item.label}</td>
                  <td className="px-[7px] py-[5px] text-left align-middle">
                    {indicators[item.key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* PART – 3: CO – SCHOLASTIC AREAS */}
        <div className="mt-[18px]">
          <div className="sa-bold leading-[1.35]">PART – 3: CO – SCHOLASTIC AREAS</div>
          <div className="sa-bold leading-[1.35] mb-[2px]">A:</div>
          <table className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.32] text-black">
            <colgroup>
              <col style={{ width: '27.4%' }} />
              <col style={{ width: '72.6%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  ACTIVITY
                </th>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  DESCRIPTIVE INDICATORS
                </th>
              </tr>
            </thead>
            <tbody>
              {SA_PART3_ACTIVITIES_ITEMS.map((item) => (
                <tr key={item.key} className="h-[36px]">
                  <td className="px-[7px] py-[5px] text-left align-middle">{item.label}</td>
                  <td className="px-[7px] py-[5px] text-left align-middle">
                    {indicators[item.key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* B: Health & Physical Education */}
          <div className="sa-bold leading-[1.35] mt-[16px] mb-[2px]">
            B: Health &amp; Physical Education
          </div>
          <table className="rc-sa-table font-sa-aptos text-[13.5px] leading-[1.32] text-black">
            <colgroup>
              <col style={{ width: '10.5%' }} />
              <col style={{ width: '89.5%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  ACTIVITY
                </th>
                <th className="px-[7px] py-[4px] text-center align-middle bg-white">
                  DESCRIPTIVE INDICATORS
                </th>
              </tr>
            </thead>
            <tbody>
              {SA_HEALTH_PE_ITEMS.map((item) => (
                <tr key={item.key} className="h-[36px]">
                  <td className="px-[7px] py-[5px] text-left align-middle">{item.label}</td>
                  <td className="px-[7px] py-[5px] text-left align-middle">
                    {indicators[item.key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
}
