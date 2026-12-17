'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Archive,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Layers,
  LayoutGrid,
  Paintbrush,
  Printer,
  Search,
  Share2,
  X,
} from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import ResponsiveA4Stage from '@/components/ResponsiveA4Stage';
import SaReportBookSheet from '@/components/SaReportBookSheet';
import {
  ClassDefinition,
  ComputedStudentResult,
  ExamConfig,
  ExamInfo,
  formatPtPercentage,
  getPtExamHeading,
  getPtSubjectDisplayName,
  getStudentPtProfile,
  hasCsInPtExam,
  isPtExam,
  REPORT_CARD_GRADING_SYSTEM,
  StudentReportRow,
  SubjectConfig,
} from '@/lib/report-card-types';
import { ExamMarksStore, getGradeForSection } from '@/lib/erp-persistence';
import { getDefaultClassTeacherRemark, getDefaultSubjectRemark } from '@/lib/remarks-utils';
import { isClassTeacherForSection, TeacherProfile } from '@/lib/teacher-permissions';
import type { ReportCardTemplateConfig } from '@/lib/report-card-template';
import { resilientImport } from '@/lib/resilient-dynamic';

let cachedSheetModule: typeof import('@/components/WordTemplateReportCardSheet') | null = null;

const DynamicWordTemplateReportCardSheet = dynamic(
  () =>
    resilientImport(() => import('@/components/WordTemplateReportCardSheet')).then((mod) => {
      cachedSheetModule = mod;
      return mod.WordTemplateReportCardSheet;
    }),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[360px] py-12 text-center text-xs text-slate-500">
        Rendering Report Card Sheet…
      </div>
    ),
  }
);

const WordTemplateReportCardSheet = React.memo(function WordTemplateReportCardSheet(
  props: React.ComponentProps<typeof DynamicWordTemplateReportCardSheet>
) {
  const DirectComp = cachedSheetModule?.WordTemplateReportCardSheet;
  return DirectComp ? (
    <DirectComp {...props} />
  ) : (
    <DynamicWordTemplateReportCardSheet {...props} />
  );
});

export interface ReportCardsTabPanelProps {
  schoolLogoSrc: string;
  schoolExamInfo: ExamInfo;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  selectedExam: string;
  liveExamId: string;
  selectedClass: string;
  selectedStudentId: string;
  searchQuery: string;
  reportZoom: '80%' | '90%' | '100%';
  isExporting: boolean;
  isBatchPrintingMainView: boolean;
  canViewFullReportCards: boolean;
  activeSubjectRemarksOn: boolean;
  activeClassTeacherRemarksOn: boolean;
  activeCustomTemplateForSelectedExam: ReportCardTemplateConfig | null;
  currentExamConfig: ExamConfig;
  examConfigs: Record<string, ExamConfig>;
  visibleExamConfigs: ExamConfig[];
  visibleClassSections: string[];
  classCounts: Record<string, number>;
  classes: ClassDefinition[];
  studentsTotalCount: number;
  activeSubjects: SubjectConfig[];
  processedStudents: StudentReportRow[];
  computedResults: ComputedStudentResult[];
  computedResultsMap: Map<string, ComputedStudentResult>;
  batchPrintMainResults: ComputedStudentResult[];
  activeStudentResult: ComputedStudentResult | null;
  currentStudentIndex: number;
  examMarksStore: ExamMarksStore;
  getClassGradeLabel: (cls: string) => string;
  getTeacherVisibleSubjectsForExamAndSection: (examId: string, section: string) => string[];
  canManageSectionRoster: (section: string) => boolean;
  onSelectExam: (val: string) => void;
  onSelectClass: (val: string) => void;
  onSelectStudent: (studentId: string) => void;
  onSearchChange: (val: string) => void;
  onSetReportZoom: (zoom: '80%' | '90%' | '100%') => void;
  onPrevStudent: () => void;
  onNextStudent: () => void;
  onEditStudent: (student: StudentReportRow) => void;
  onGoToSpreadsheet: () => void;
  onGoToRemarks: () => void;
  onToggleReportCardRemarks: (kind: 'subject' | 'classTeacher') => void;
  onResetCustomTemplateForExam: () => void;
  onRunBatchReportCardPdf: (
    targetResults: ComputedStudentResult[],
    fileName: string,
    startMsg: string,
    doneMsg: string
  ) => void;
  onDownloadCurrentPdf: () => void;
  onDownloadClassZip: (allSchool: boolean) => void;
  onBatchPrintMainViewWithWebFonts: () => void;
  onCopyParentShareSlip: () => void;
  onGoToPage3InRemarks?: () => void;
  showToast: (msg: string) => void;
}

export default function ReportCardsTabPanel({
  schoolLogoSrc,
  schoolExamInfo,
  userRole,
  teacherProfile,
  selectedExam,
  liveExamId,
  selectedClass,
  selectedStudentId,
  searchQuery,
  reportZoom,
  isExporting,
  isBatchPrintingMainView,
  canViewFullReportCards,
  activeSubjectRemarksOn,
  activeClassTeacherRemarksOn,
  activeCustomTemplateForSelectedExam,
  currentExamConfig,
  examConfigs,
  visibleExamConfigs,
  visibleClassSections,
  classCounts,
  classes,
  studentsTotalCount,
  activeSubjects,
  processedStudents,
  computedResults,
  computedResultsMap,
  batchPrintMainResults,
  activeStudentResult,
  currentStudentIndex,
  examMarksStore,
  getClassGradeLabel,
  getTeacherVisibleSubjectsForExamAndSection,
  canManageSectionRoster,
  onSelectExam,
  onSelectClass,
  onSelectStudent,
  onSearchChange,
  onSetReportZoom,
  onPrevStudent,
  onNextStudent,
  onEditStudent,
  onGoToSpreadsheet,
  onGoToRemarks,
  onToggleReportCardRemarks,
  onResetCustomTemplateForExam,
  onRunBatchReportCardPdf,
  onDownloadCurrentPdf,
  onDownloadClassZip,
  onBatchPrintMainViewWithWebFonts,
  onCopyParentShareSlip,
  onGoToPage3InRemarks,
  showToast,
}: ReportCardsTabPanelProps) {
  const router = useRouter();
  const [isReportExportMenuOpen, setIsReportExportMenuOpen] = useState(false);

  return (
    <div className="erp-view-enter flex-1 flex flex-col gap-3.5 sm:gap-4">
      {/* Page Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900">
              Report Cards
            </h1>
            {activeCustomTemplateForSelectedExam && (
              <span className="text-xs font-medium text-blue-600 truncate">
                · Template: {activeCustomTemplateForSelectedExam.name}
              </span>
            )}
          </div>
          <p className="hidden sm:block text-xs text-slate-500 mt-0.5 font-normal">
            Live A4 print preview. Print or export PDFs for one student, a whole class, or the full school.
          </p>
        </div>

        {/* Primary Actions */}
        {canViewFullReportCards && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            {userRole === 'admin' && (
              <>
                <button
                  type="button"
                  data-testid="open-50-templates-gallery-btn"
                  onClick={() =>
                    router.push(`/designer?exam=${encodeURIComponent(selectedExam)}&gallery=1`)
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
                  <span>Templates</span>
                </button>

                <button
                  type="button"
                  data-testid="toggle-report-card-designer-btn"
                  onClick={() =>
                    router.push(
                      `/designer?exam=${encodeURIComponent(selectedExam)}&student=${encodeURIComponent(
                        selectedStudentId
                      )}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-xl border bg-white text-slate-800 border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Paintbrush className="w-3.5 h-3.5 text-blue-600" />
                  <span>Edit Layout</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const filteredResults = computedResults
                  .filter((r) => {
                    if (
                      userRole === 'teacher' &&
                      !isClassTeacherForSection(r.student.section, 'teacher', teacherProfile)
                    ) {
                      return false;
                    }
                    return selectedClass === 'all' ? true : r.student.section === selectedClass;
                  })
                  .sort(
                    (a, b) =>
                      (parseInt(a.student.rollNo, 10) || 0) - (parseInt(b.student.rollNo, 10) || 0)
                  );
                if (filteredResults.length === 0) {
                  showToast('No accessible report cards in this class.');
                  return;
                }
                onRunBatchReportCardPdf(
                  filteredResults,
                  `Class_PDF_${selectedClass === 'all' ? 'AllClasses' : selectedClass}_${selectedExam}`,
                  `Generating Class PDF for ${filteredResults.length} student report cards...`,
                  `Downloaded Class PDF for ${filteredResults.length} students!`
                );
              }}
              disabled={isExporting}
              title="Download all student report cards in ONE multi-page PDF document for current class"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-[0_1px_2px_rgba(37,99,235,0.28)] transition-[color,background-color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Downloading...' : 'Download Class PDF'}</span>
            </button>

            {/* Secondary Exports & Share Dropdown */}
            <div className="relative z-40">
              {isReportExportMenuOpen && (
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsReportExportMenuOpen(false)}
                />
              )}
              <button
                type="button"
                data-testid="report-cards-more-exports-btn"
                aria-expanded={isReportExportMenuOpen}
                onClick={() => setIsReportExportMenuOpen((prev) => !prev)}
                className="relative z-40 inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>More</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    isReportExportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isReportExportMenuOpen && (
                <div className="erp-menu-enter absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-56 bg-white border border-slate-200/90 rounded-xl shadow-lg py-1.5 z-40 text-xs">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      setIsReportExportMenuOpen(false);
                      onDownloadCurrentPdf();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <div>
                      <div className="font-medium text-slate-800">Current Student PDF</div>
                      <div className="text-[10.5px] text-slate-400">Download active report card</div>
                    </div>
                  </button>
                  {userRole === 'admin' && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        setIsReportExportMenuOpen(false);
                        onRunBatchReportCardPdf(
                          computedResults,
                          `SVA_School_All_Report_Cards_${selectedExam}.pdf`,
                          `Generating School PDF for all ${computedResults.length} student report cards...`,
                          'Downloaded School PDF for all students!'
                        );
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <div>
                        <div className="font-medium text-slate-800">Full School PDF</div>
                        <div className="text-[10.5px] text-slate-400">
                          All {computedResults.length} students combined
                        </div>
                      </div>
                    </button>
                  )}
                  {activeCustomTemplateForSelectedExam && (
                    <button
                      type="button"
                      data-testid="main-batch-webfont-print-btn"
                      disabled={isBatchPrintingMainView || batchPrintMainResults.length === 0}
                      onClick={() => {
                        setIsReportExportMenuOpen(false);
                        onBatchPrintMainViewWithWebFonts();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <div>
                        <div className="font-medium text-slate-800">Print Entire Class</div>
                        <div className="text-[10.5px] text-slate-400">Direct browser print queue</div>
                      </div>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      setIsReportExportMenuOpen(false);
                      onDownloadClassZip(false);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Archive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <div>
                      <div className="font-medium text-slate-800">Individual PDFs (.zip)</div>
                      <div className="text-[10.5px] text-slate-400">One file per student</div>
                    </div>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    disabled={!activeStudentResult}
                    onClick={() => {
                      setIsReportExportMenuOpen(false);
                      onCopyParentShareSlip();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-emerald-700 hover:bg-emerald-50/70 cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-semibold">Copy Summary for Parent</div>
                      <div className="text-[10.5px] text-emerald-600/80">WhatsApp / SMS text</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Compact Mobile Exam & Class Quick Switcher */}
      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-2 gap-2 lg:hidden no-print">
          <CustomSelect
            id="mobile-reportcard-exam-select"
            fullWidth
            icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
            value={selectedExam}
            onChange={(val) => onSelectExam(val)}
            options={visibleExamConfigs.map((ex) => ({
              value: ex.id,
              label: ex.id === liveExamId ? `${ex.code || ex.id} · Live` : ex.code || ex.id,
            }))}
          />
          <CustomSelect
            id="mobile-reportcard-class-select"
            fullWidth
            icon={<Layers className="w-3.5 h-3.5 text-slate-400" />}
            value={selectedClass}
            onChange={(val) => onSelectClass(val)}
            options={[
              ...(userRole === 'admin'
                ? [{ value: 'all', label: `All (${studentsTotalCount})` }]
                : []),
              ...visibleClassSections.map((cls) => ({
                value: cls,
                label: `${getClassGradeLabel(cls)} (${classCounts[cls] || 0})`,
              })),
            ]}
          />
        </div>

        {/* Two-Column Studio Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left Column: Exam & Class Filter, Student Selector */}
          <div className="order-2 lg:order-1 lg:col-span-3 flex flex-col gap-4">
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 flex flex-col gap-3">
              <div>
                <label className="text-[11px] font-medium text-slate-500 block mb-1">Exam</label>
                <CustomSelect
                  id="reportcard-exam-select"
                  fullWidth
                  icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
                  value={selectedExam}
                  onChange={(val) => onSelectExam(val)}
                  options={visibleExamConfigs.map((ex) => ({
                    value: ex.id,
                    label: ex.id === liveExamId ? `${ex.code || ex.id} · Live` : ex.code || ex.id,
                  }))}
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 block mb-1">Class</label>
                <CustomSelect
                  id="reportcard-class-select"
                  fullWidth
                  icon={<Layers className="w-3.5 h-3.5 text-slate-400" />}
                  value={selectedClass}
                  onChange={(val) => {
                    onSelectClass(val);
                    if (
                      userRole === 'teacher' &&
                      val !== 'all' &&
                      getTeacherVisibleSubjectsForExamAndSection(selectedExam, val).length === 0
                    ) {
                      const fallbackExam = visibleExamConfigs.find(
                        (ex) => getTeacherVisibleSubjectsForExamAndSection(ex.id, val).length > 0
                      );
                      if (fallbackExam && fallbackExam.id !== selectedExam) {
                        onSelectExam(fallbackExam.id);
                      }
                    }
                  }}
                  options={[
                    ...(userRole === 'admin'
                      ? [{ value: 'all', label: `All Classes (${studentsTotalCount} Students)` }]
                      : []),
                    ...visibleClassSections.map((cls) => ({
                      value: cls,
                      label: `${getClassGradeLabel(cls)} (${classCounts[cls] || 0} Students)`,
                    })),
                  ]}
                />
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Filter student..."
                  className="w-full pl-8 pr-7 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-1 focus:ring-slate-900"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-900">
                  Students ({processedStudents.length})
                </span>
                <button
                  type="button"
                  onClick={onGoToSpreadsheet}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Edit marks →
                </button>
              </div>

              {/* Student List - Strictly Roll Number Wise */}
              <div className="space-y-1 max-h-[210px] lg:max-h-[430px] overflow-y-auto pr-1">
                {[...processedStudents]
                  .sort((a, b) => (parseInt(a.rollNo, 10) || 0) - (parseInt(b.rollNo, 10) || 0))
                  .map((stu) => {
                    const res = computedResultsMap.get(stu.id);
                    const isSelected = stu.id === selectedStudentId;
                    const hasAnyMark = activeSubjects.some((sub) => {
                      const v = stu.marks[sub.name];
                      return v !== null && v !== undefined && (v as unknown) !== '';
                    });

                    return (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() => onSelectStudent(stu.id)}
                        className={`w-full text-left px-2 py-2 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 text-slate-900 font-semibold border border-blue-200/80 shadow-2xs'
                            : 'hover:bg-slate-100 text-slate-800 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className={`w-5 h-5 rounded flex items-center justify-center font-mono text-[10px] shrink-0 ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {stu.rollNo}
                          </span>
                          <div className="truncate font-medium">{stu.name}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {selectedClass === 'all' && (
                            <span className="text-[10px] text-slate-400">
                              {getClassGradeLabel(stu.section)}
                            </span>
                          )}
                          {canViewFullReportCards &&
                            (hasAnyMark && res ? (
                              <>
                                <span
                                  className={`font-mono tabular-nums text-[11px] ${
                                    isSelected ? 'text-blue-700 font-semibold' : 'text-slate-500'
                                  }`}
                                >
                                  {res.percentage.toFixed(1)}%
                                </span>
                                <span
                                  className={`font-semibold font-mono text-[11px] ${
                                    res.grade === 'A1' || res.grade === 'A2'
                                      ? 'text-emerald-700'
                                      : res.grade === 'E1' || res.grade === 'E2'
                                      ? 'text-rose-600'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {res.grade}
                                </span>
                              </>
                            ) : (
                              <span className="font-mono text-[11px] text-slate-300">—</span>
                            ))}
                        </div>
                      </button>
                    );
                  })}
              </div>

              <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 text-center">
                Use <kbd className="px-1 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">[</kbd> and{' '}
                <kbd className="px-1 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">]</kbd> keys to cycle through students
              </div>
            </div>
          </div>

          {/* Right Column: Report Card Preview Artboard */}
          <div className="order-1 lg:order-2 lg:col-span-9 w-full min-w-0 flex flex-col items-center gap-3">
            {!canViewFullReportCards ? (
              <div
                data-testid="report-card-restricted-notice"
                className="w-full max-w-[640px] bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-8 text-center flex flex-col items-center gap-3 mt-2"
              >
                <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700">
                  <FileText className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-slate-900">Class Teacher Access Only</h2>
                <p className="text-xs text-slate-600 max-w-md leading-relaxed">
                  Full multi-subject report cards contain marks from all subjects and are visible only to Admins or the assigned Class Teacher of that division.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {userRole === 'teacher' && teacherProfile?.classTeacherOf && (
                    <button
                      type="button"
                      onClick={() => onSelectClass(teacherProfile.classTeacherOf!)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-2xs transition-colors cursor-pointer"
                    >
                      Switch to {getClassGradeLabel(teacherProfile.classTeacherOf)}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onGoToSpreadsheet}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                  >
                    Go to Marks Entry
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Unified Student Nav, Live Remarks Toggles & Preview Bar */}
                <div
                  data-testid="report-card-remarks-quick-bar"
                  className="w-full bg-white border border-slate-200/85 rounded-2xl px-3 sm:px-4 py-2 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2.5 text-xs no-print"
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={onPrevStudent}
                      title="Previous student ([)"
                      className="inline-flex items-center gap-1 h-8 px-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 transition-colors shrink-0 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="hidden sm:inline font-medium">Prev</span>
                    </button>
                    <div className="min-w-0 px-1">
                      <div className="text-xs sm:text-[13px] font-semibold text-slate-900 truncate">
                        {activeStudentResult?.student.name || 'No student selected'}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums truncate">
                        {processedStudents.length > 0 ? currentStudentIndex + 1 : 0} of{' '}
                        {processedStudents.length}
                        {activeStudentResult?.student.section
                          ? ` · ${activeStudentResult.student.section}`
                          : ''}{' '}
                        · {selectedExam}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onNextStudent}
                      title="Next student (])"
                      className="inline-flex items-center gap-1 h-8 px-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 transition-colors shrink-0 cursor-pointer"
                    >
                      <span className="hidden sm:inline font-medium">Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {userRole === 'admin' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeSubjectRemarksOn}
                        data-testid="live-toggle-subject-remarks"
                        onClick={() => onToggleReportCardRemarks('subject')}
                        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          activeSubjectRemarksOn
                            ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center border ${
                            activeSubjectRemarksOn
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                        <span>Subject Remarks</span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeClassTeacherRemarksOn}
                        data-testid="live-toggle-class-teacher-remarks"
                        onClick={() => onToggleReportCardRemarks('classTeacher')}
                        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          activeClassTeacherRemarksOn
                            ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center border ${
                            activeClassTeacherRemarksOn
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                        <span>Class Teacher Remarks</span>
                      </button>

                      {activeCustomTemplateForSelectedExam && (
                        <button
                          type="button"
                          onClick={onResetCustomTemplateForExam}
                          className="h-8 px-2 text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    {activeStudentResult &&
                      canManageSectionRoster(activeStudentResult.student.section) && (
                        <button
                          type="button"
                          onClick={() => onEditStudent(activeStudentResult.student)}
                          title="Edit student profile, photo, attendance & co-scholastic details"
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            {isPtExam(selectedExam) ? 'Student Photo' : 'Student Details'}
                          </span>
                        </button>
                      )}
                    <div className="hidden sm:flex items-center bg-slate-100/90 p-0.5 rounded-lg border border-slate-200/70">
                      {(['80%', '90%', '100%'] as const).map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => onSetReportZoom(z)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium tabular-nums transition-all cursor-pointer ${
                            reportZoom === z
                              ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                              : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {z}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {activeStudentResult && activeCustomTemplateForSelectedExam ? (
                  <>
                    {activeCustomTemplateForSelectedExam.pageSetup.orientation === 'landscape' && (
                      <style
                        dangerouslySetInnerHTML={{
                          __html: `@media print { @page { size: A4 landscape; margin: 0; } }`,
                        }}
                      />
                    )}
                    <ResponsiveA4Stage
                      zoom={reportZoom}
                      baseWidth={
                        activeCustomTemplateForSelectedExam.pageSetup.orientation === 'landscape'
                          ? 1123
                          : 794
                      }
                    >
                      <WordTemplateReportCardSheet
                        template={activeCustomTemplateForSelectedExam}
                        result={activeStudentResult}
                        examId={selectedExam}
                        examConfig={currentExamConfig}
                        schoolExamInfo={schoolExamInfo}
                        logoFallbackSrc={schoolLogoSrc}
                        previewMode="merged"
                        canEditRemarksLink={
                          userRole === 'admin' ||
                          isClassTeacherForSection(
                            activeStudentResult.student.section,
                            userRole,
                            teacherProfile
                          )
                        }
                        onEditRemarksClick={onGoToRemarks}
                        onEditCoScholasticClick={onGoToPage3InRemarks}
                        disablePrintRoot={isBatchPrintingMainView}
                        allExamMarks={examMarksStore}
                        allExamConfigs={examConfigs}
                      />
                    </ResponsiveA4Stage>
                    {isBatchPrintingMainView && (
                      <div
                        id="report-card-main-batch-webfont-print-stream"
                        className="hidden print:block printable-batch-stream"
                      >
                        {batchPrintMainResults.map((stuRes, idx) => (
                          <div
                            key={stuRes.student.id}
                            style={{
                              pageBreakBefore: idx > 0 ? 'always' : undefined,
                              breakBefore: idx > 0 ? 'page' : undefined,
                            }}
                          >
                            <WordTemplateReportCardSheet
                              template={activeCustomTemplateForSelectedExam}
                              result={stuRes}
                              examId={selectedExam}
                              examConfig={currentExamConfig}
                              schoolExamInfo={schoolExamInfo}
                              logoFallbackSrc={schoolLogoSrc}
                              previewMode="merged"
                              isBatchStreamItem
                              allExamMarks={examMarksStore}
                              allExamConfigs={examConfigs}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : activeStudentResult && isPtExam(selectedExam) ? (() => {
                  const ptProfile = getStudentPtProfile(activeStudentResult.student);
                  const includeCsInPt = hasCsInPtExam(
                    activeStudentResult.student.section || activeStudentResult.student.class,
                    activeStudentResult.student.class ||
                      getGradeForSection(classes, activeStudentResult.student.section)
                  );
                  const ptSubjects = activeStudentResult.subjectDetails.filter((d) => {
                    if (includeCsInPt) return true;
                    const lower = d.name.trim().toLowerCase();
                    return lower !== 'computer science' && lower !== 'cs';
                  });
                  const ptHeading = getPtExamHeading(selectedExam);
                  const ptPctStr = formatPtPercentage(
                    activeStudentResult.totalObtained,
                    activeStudentResult.totalMax
                  );
                  const hasAnyPtMarks = activeStudentResult.subjectDetails.some(
                    (s) => s.obtained !== null && s.obtained !== undefined
                  );
                  const ctRemark =
                    activeStudentResult.student.customRemarks &&
                    activeStudentResult.student.customRemarks.trim().length > 0
                      ? activeStudentResult.student.customRemarks.trim()
                      : hasAnyPtMarks
                      ? getDefaultClassTeacherRemark(
                          activeStudentResult.percentage,
                          activeStudentResult.status
                        )
                      : '';

                  return (
                    <ResponsiveA4Stage zoom={reportZoom}>
                      <div
                        style={{
                          fontFamily: "'Aptos', 'Calibri', 'Segoe UI', sans-serif",
                        }}
                        id="report-card-print-area"
                        className="printable-report-card w-[794px] mx-auto flex flex-col gap-6 font-aptos text-black"
                      >
                        <div
                          data-testid="pt-report-card-page-1"
                          className="a4-report-card-sheet w-full bg-white border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)] px-12 pt-8 pb-14 text-black font-aptos"
                          style={{ minHeight: '1040px' }}
                        >
                          <div className="relative pb-2.5 border-b-[1.5px] border-black text-center">
                            <div className="block absolute left-4 top-0.5">
                              <Image
                                src={schoolLogoSrc}
                                alt="Saraswati Vidya Academy Crest"
                                width={68}
                                height={68}
                                referrerPolicy="no-referrer"
                                className="w-[54px] h-[54px] object-contain"
                                priority
                              />
                            </div>
                            <div className="pl-10">
                              <h2
                                data-testid="pt-school-name-heading"
                                className="font-rockwell-eb text-[33.5px] leading-[1.12] tracking-normal text-[#27457B] whitespace-nowrap"
                                style={{
                                  fontFamily: "'Rockwell Extra Bold', 'Rockwell', Georgia, serif",
                                  fontWeight: 800,
                                  fontSynthesis: 'none',
                                }}
                              >
                                {schoolExamInfo.schoolName}
                              </h2>
                              <p
                                className="text-[11.25px] font-bold text-black mt-0.5 leading-snug"
                                style={{
                                  fontFamily: "'Montserrat', 'Aptos', 'Calibri', sans-serif",
                                  fontWeight: 700,
                                }}
                              >
                                CBSE Affiliation No. {schoolExamInfo.affiliationNo}, School Code.{' '}
                                {schoolExamInfo.schoolCode}, UDISE No. {schoolExamInfo.udiseNo}
                              </p>
                              <p
                                className="text-[14.5px] font-normal text-black leading-snug"
                                style={{ fontFamily: "'Calibri', 'Aptos', sans-serif" }}
                              >
                                Address: {schoolExamInfo.schoolAddress}
                              </p>
                              <p
                                className="text-[14.5px] font-normal text-black leading-snug"
                                style={{ fontFamily: "'Calibri', 'Aptos', sans-serif" }}
                              >
                                Email Id:{' '}
                                <a
                                  href={`mailto:${schoolExamInfo.schoolEmail}`}
                                  className="text-[#0000FF] underline"
                                >
                                  {schoolExamInfo.schoolEmail}
                                </a>
                              </p>
                            </div>
                          </div>

                          <div
                            data-testid="pt-report-card-body"
                            className="font-aptos text-[14.5px] text-black"
                            style={{
                              fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                              fontSize: '14.5px',
                              fontWeight: 400,
                              WebkitTextStroke: '0.35px currentColor',
                            }}
                          >
                            <div className="text-center mt-2.5 mb-2.5">
                              <div className="text-[15px] font-bold font-aptos uppercase tracking-normal text-black leading-snug">
                                REPORT CARD
                              </div>
                              <div
                                data-testid="pt-report-card-heading"
                                className="text-[20px] font-bold font-aptos uppercase tracking-normal text-black leading-snug mt-0.5"
                              >
                                {ptHeading}
                              </div>
                            </div>

                            <table
                              data-testid="pt-student-particulars-table"
                              className="rc-word-double-table text-[14.5px] font-bold font-aptos text-black mb-5"
                              style={{
                                fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                                fontSize: '14.5px',
                              }}
                            >
                              <colgroup>
                                <col style={{ width: '11.5%' }} />
                                <col style={{ width: '14.0%' }} />
                                <col style={{ width: '15.0%' }} />
                                <col style={{ width: '3.0%' }} />
                                <col style={{ width: '11.0%' }} />
                                <col style={{ width: '8.0%' }} />
                                <col style={{ width: '7.0%' }} />
                                <col style={{ width: '6.0%' }} />
                                <col style={{ width: '8.0%' }} />
                                <col style={{ width: '16.5%' }} />
                              </colgroup>
                              <tbody>
                                <tr>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">Roll No.</td>
                                  <td className="px-2.5 py-1.5 text-left">{ptProfile.rollNoDisplay}</td>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Class &amp; Section:
                                  </td>
                                  <td colSpan={3} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    {ptProfile.classSectionDisplay}
                                  </td>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    DOB:
                                  </td>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    {ptProfile.dobDisplay}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Name of the Student:
                                  </td>
                                  <td colSpan={8} className="px-2.5 py-1.5 text-left">
                                    {activeStudentResult.student.name}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Father’s Name:
                                  </td>
                                  <td colSpan={8} className="px-2.5 py-1.5 text-left">
                                    {ptProfile.fatherNameDisplay}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Mother’s Name:
                                  </td>
                                  <td colSpan={8} className="px-2.5 py-1.5 text-left">
                                    {ptProfile.motherNameDisplay}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    House:
                                  </td>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    {ptProfile.house}
                                  </td>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Height:
                                  </td>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    {ptProfile.height}
                                  </td>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Weight:
                                  </td>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    {ptProfile.weight}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={2} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Attendance:
                                  </td>
                                  <td colSpan={8} className="px-2.5 py-1.5 text-left">
                                    {ptProfile.attendance}
                                  </td>
                                </tr>
                              </tbody>
                            </table>

                            <table
                              data-testid="pt-subjects-table"
                              className="rc-word-double-table text-[14.5px] font-bold font-aptos text-black mb-6"
                              style={{
                                fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                                fontSize: '14.5px',
                              }}
                            >
                              <colgroup>
                                <col style={{ width: '11.5%' }} />
                                <col style={{ width: '29.0%' }} />
                                <col style={{ width: '22.0%' }} />
                                <col style={{ width: '37.5%' }} />
                              </colgroup>
                              <thead>
                                <tr>
                                  <th className="px-2 py-2 text-center align-middle leading-tight whitespace-nowrap">
                                    <div>SL.</div>
                                    <div>NO.</div>
                                  </th>
                                  <th className="px-2 py-2 text-center align-middle whitespace-nowrap">
                                    NAME OF THE SUBJECT
                                  </th>
                                  <th className="px-2 py-2 text-center align-middle leading-tight whitespace-nowrap">
                                    <div>MARKS</div>
                                    <div>OBTAINED</div>
                                  </th>
                                  <th className="px-2 py-2 text-center align-middle whitespace-nowrap">
                                    REMARKS
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {ptSubjects.map((detail, idx) => {
                                  const markStr =
                                    detail.obtained === 'AB'
                                      ? 'AB'
                                      : detail.obtained !== null && detail.obtained !== undefined
                                      ? String(detail.obtained)
                                      : '-';
                                  const remarkText =
                                    detail.remark ||
                                    getDefaultSubjectRemark(detail.obtained, detail.maxMarks);

                                  return (
                                    <tr key={detail.name}>
                                      <td className="px-2 py-2 text-center align-middle font-bold">
                                        {idx + 1}
                                      </td>
                                      <td className="px-2 py-2 text-center align-middle whitespace-nowrap font-bold">
                                        {getPtSubjectDisplayName(detail.name)}
                                      </td>
                                      <td className="px-2 py-2 text-center align-middle font-bold">
                                        {markStr}
                                      </td>
                                      <td className="px-2.5 py-2 text-left align-middle font-bold">
                                        {remarkText}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>

                            <table
                              data-testid="pt-summary-table"
                              className="rc-word-double-table text-[14.5px] font-bold font-aptos text-black mb-6"
                              style={{
                                fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                                fontSize: '14.5px',
                              }}
                            >
                              <colgroup>
                                <col style={{ width: '14%' }} />
                                <col style={{ width: '13%' }} />
                                <col style={{ width: '19%' }} />
                                <col style={{ width: '24%' }} />
                                <col style={{ width: '16%' }} />
                                <col style={{ width: '14%' }} />
                              </colgroup>
                              <tbody>
                                <tr>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">TOTAL:</td>
                                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                    {activeStudentResult.totalObtained}/{activeStudentResult.totalMax}
                                  </td>
                                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                    PERCENTAGE:
                                  </td>
                                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                    {ptPctStr}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-left whitespace-nowrap">GRADE:</td>
                                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                    {activeStudentResult.grade}
                                  </td>
                                </tr>
                              </tbody>
                            </table>

                            <table
                              data-testid="pt-remarks-table"
                              className="rc-word-double-table text-[14.5px] font-bold font-aptos text-black"
                              style={{
                                fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                                fontSize: '14.5px',
                              }}
                            >
                              <colgroup>
                                <col style={{ width: '33%' }} />
                                <col style={{ width: '67%' }} />
                              </colgroup>
                              <tbody>
                                <tr>
                                  <td className="px-2.5 py-2.5 text-left align-middle whitespace-nowrap">
                                    CLASS TEACHER’S REMARKS:
                                  </td>
                                  <td className="px-2.5 py-2 text-left align-middle leading-snug">
                                    {ctRemark}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div
                          data-testid="pt-report-card-page-2"
                          className="a4-report-card-sheet w-full bg-white border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.08)] px-12 pt-11 pb-20 text-black font-aptos text-[14.5px]"
                          style={{
                            minHeight: '960px',
                            pageBreakBefore: 'always',
                            fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                            fontSize: '14.5px',
                            fontWeight: 400,
                            WebkitTextStroke: '0.35px currentColor',
                          }}
                        >
                          <div className="flex justify-center">
                            <table
                              data-testid="pt-grading-system-table"
                              className="w-[330px] text-[14.5px] font-bold font-aptos text-black border border-black"
                              style={{
                                borderCollapse: 'collapse',
                                fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                                fontSize: '14.5px',
                              }}
                            >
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
                                  <th className="border border-black px-2 py-0.5 text-center">
                                    Range of Marks
                                  </th>
                                  <th className="border border-black px-2 py-0.5 text-center">Grade</th>
                                </tr>
                              </thead>
                              <tbody>
                                {REPORT_CARD_GRADING_SYSTEM.map((row) => (
                                  <tr key={row.grade}>
                                    <td className="border border-black px-2 py-0.5 text-center">
                                      {row.range}
                                    </td>
                                    <td className="border border-black px-2 py-0.5 text-center">
                                      {row.grade}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div
                            data-testid="pt-signatures-row"
                            className="grid grid-cols-3 items-start w-full px-5 mt-28 text-center text-[14.5px] font-bold font-aptos text-black leading-snug"
                            style={{
                              fontFamily: "'Aptos', 'Carlito', 'Calibri', 'Segoe UI', sans-serif",
                              fontSize: '14.5px',
                            }}
                          >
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
                      </div>
                    </ResponsiveA4Stage>
                  );
                })() : activeStudentResult ? (
                  <>
                    <ResponsiveA4Stage zoom={reportZoom}>
                      <SaReportBookSheet
                        result={activeStudentResult}
                        examCodeOrName={selectedExam || currentExamConfig.name}
                        schoolExamInfo={schoolExamInfo}
                        schoolLogoSrc={schoolLogoSrc}
                        showSubjectRemarks={activeSubjectRemarksOn}
                        showClassTeacherRemarks={activeClassTeacherRemarksOn}
                        canEditRemarksLink={
                          userRole === 'admin' ||
                          isClassTeacherForSection(
                            activeStudentResult.student.section,
                            userRole,
                            teacherProfile
                          )
                        }
                        onEditRemarksClick={onGoToRemarks}
                        onEditCoScholasticClick={onGoToPage3InRemarks}
                        disablePrintRoot={isBatchPrintingMainView}
                      />
                    </ResponsiveA4Stage>
                    {isBatchPrintingMainView && (
                      <div
                        id="report-card-main-batch-webfont-print-stream"
                        className="hidden print:block printable-batch-stream"
                      >
                        {batchPrintMainResults.map((stuRes, idx) => (
                          <div
                            key={stuRes.student.id}
                            style={{
                              pageBreakBefore: idx > 0 ? 'always' : undefined,
                              breakBefore: idx > 0 ? 'page' : undefined,
                            }}
                          >
                            <SaReportBookSheet
                              result={stuRes}
                              examCodeOrName={selectedExam || currentExamConfig.name}
                              schoolExamInfo={schoolExamInfo}
                              schoolLogoSrc={schoolLogoSrc}
                              showSubjectRemarks={activeSubjectRemarksOn}
                              showClassTeacherRemarks={activeClassTeacherRemarksOn}
                              disablePrintRoot
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="w-full max-w-[780px] bg-white border border-slate-200/90 rounded-xl p-12 text-center shadow-xs">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <h3 className="text-sm font-semibold text-slate-800">No Student Selected</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      No student record matches the current class or search filter. Select a student from the list on the left to preview their report card.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
