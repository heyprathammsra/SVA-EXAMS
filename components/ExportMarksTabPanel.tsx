'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Award, BookOpen, Download, Layers } from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import type {
  ClassDefinition,
  ExamConfig,
  StudentReportRow,
  SubjectConfig,
} from '@/lib/report-card-types';

import { resilientImport } from '@/lib/resilient-dynamic';

const ReferenceSheetPreviewCard = dynamic(
  () => resilientImport(() => import('@/components/ReferenceSheetPreviewCard')),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white border border-slate-200/85 rounded-2xl p-8 text-center text-xs text-slate-400">
        Loading marksheet preview…
      </div>
    ),
  }
);

export interface ExportMarksTabPanelProps {
  userRole: 'admin' | 'teacher';
  selectedExam: string;
  exportExam: string;
  liveExamId: string;
  examConfigs: Record<string, ExamConfig>;
  baseExamConfig: ExamConfig;
  visibleExamConfigs: ExamConfig[];
  selectedClass: string;
  exportClass: string;
  visibleClassSections: string[];
  classes: ClassDefinition[];
  exportSubjectScope: string;
  isClassTeacherOfSelectedClass: boolean;
  activeSubjects: SubjectConfig[];
  exportStudentsList: StudentReportRow[];
  getClassGradeLabel: (cls: string) => string;
  getClassNumberForSection: (section: string) => string;
  getTeacherVisibleSubjectsForExamAndSection: (examId: string, section: string) => string[];
  onExportExamChange: (val: string) => void;
  onExportClassChange: (val: string) => void;
  onExportSubjectScopeChange: (val: string) => void;
  onSelectExam: (val: string) => void;
  onDownloadExcel: () => void;
}

export default function ExportMarksTabPanel({
  userRole,
  selectedExam,
  exportExam,
  liveExamId,
  examConfigs,
  baseExamConfig,
  visibleExamConfigs,
  selectedClass,
  exportClass,
  visibleClassSections,
  classes,
  exportSubjectScope,
  isClassTeacherOfSelectedClass,
  activeSubjects,
  exportStudentsList,
  getClassGradeLabel,
  getClassNumberForSection,
  getTeacherVisibleSubjectsForExamAndSection,
  onExportExamChange,
  onExportClassChange,
  onExportSubjectScopeChange,
  onSelectExam,
  onDownloadExcel,
}: ExportMarksTabPanelProps) {
  return (
    <div className="erp-view-enter max-w-6xl mx-auto w-full space-y-5 pb-16">
      {/* Page Header */}
      <div>
        <h1 className="text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900">
          Export Marks
        </h1>
        <p className="hidden sm:block text-xs text-slate-500 mt-0.5 font-normal">
          Download formatted Excel (.xlsx) marksheets by exam, class, and subject.
        </p>
      </div>

      {/* Streamlined Single-Bar Export Control Panel */}
      <div className="bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1.5">
            <label className="text-[11px] font-medium text-slate-500 block">Exam</label>
            <CustomSelect
              fullWidth
              icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
              value={exportExam || selectedExam}
              onChange={(val) => {
                onExportExamChange(val);
                if (val !== selectedExam) {
                  onSelectExam(val);
                }
              }}
              options={visibleExamConfigs.map((ex) => ({
                value: ex.id,
                label: ex.id === liveExamId ? `${ex.code || ex.id} · Live` : ex.code || ex.id,
              }))}
            />
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="text-[11px] font-medium text-slate-500 block">Class</label>
            <CustomSelect
              fullWidth
              icon={<Layers className="w-3.5 h-3.5 text-slate-400" />}
              value={exportClass || (userRole === 'admin' ? 'all' : visibleClassSections[0] || '')}
              onChange={(val) => {
                onExportClassChange(val);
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
                ...(userRole === 'admin' ? [{ value: 'all', label: 'All Classes' }] : []),
                ...visibleClassSections.map((c) => ({
                  value: c,
                  label: getClassGradeLabel(c),
                })),
              ]}
            />
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="text-[11px] font-medium text-slate-500 block">Subject</label>
            <CustomSelect
              fullWidth
              icon={<Award className="w-3.5 h-3.5 text-slate-400" />}
              value={exportSubjectScope || 'all_consolidated'}
              onChange={onExportSubjectScopeChange}
              options={[
                ...(userRole === 'admin' || isClassTeacherOfSelectedClass
                  ? [
                      { value: 'all_consolidated', label: 'All Subjects' },
                      { value: 'consolidated', label: 'Full Marksheet' },
                    ]
                  : []),
                ...activeSubjects.map((s) => ({
                  value: s.name,
                  label: s.name,
                })),
              ]}
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={onDownloadExcel}
              disabled={
                userRole === 'teacher' &&
                (visibleClassSections.length === 0 ||
                  exportClass === '__NONE__' ||
                  selectedClass === '__NONE__')
              }
              className="w-full h-[38px] sm:h-[36px] inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-[0_1px_2px_rgba(37,99,235,0.28)] transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>
        {userRole === 'teacher' &&
          (visibleClassSections.length === 0 ||
            exportClass === '__NONE__' ||
            selectedClass === '__NONE__') && (
            <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
              No classes or subjects are currently assigned to your account.
            </p>
          )}
      </div>

      <ReferenceSheetPreviewCard
        students={exportStudentsList}
        examConfig={examConfigs[exportExam || selectedExam] || baseExamConfig}
        examId={exportExam || selectedExam}
        classScope={
          userRole === 'teacher' &&
          (!exportClass || exportClass === 'all' || exportClass === '__NONE__')
            ? visibleClassSections[0] || '__NONE__'
            : exportClass || classes[0]?.section || 'Diamond'
        }
        classGrade={
          exportClass && exportClass !== 'all' && exportClass !== '__NONE__'
            ? getClassNumberForSection(exportClass)
            : undefined
        }
        subjectScope={exportSubjectScope || 'all_consolidated'}
        onSubjectScopeChange={onExportSubjectScopeChange}
        allowedSubjectNames={
          userRole === 'admin' ? undefined : activeSubjects.map((s) => s.name)
        }
        allowConsolidated={userRole === 'admin' || isClassTeacherOfSelectedClass}
        classes={classes}
      />
    </div>
  );
}
