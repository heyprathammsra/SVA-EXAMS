'use client';

import React from 'react';
import { Award, BookOpen, Layers, Lock, Search, Upload, X } from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import {
  MarksSingleSubjectRow,
  MarksMultiComponentRow,
  MarksSummaryRow,
  type ConsolidatedMarksStructure,
  type InternalFieldDescriptor,
  type MarksRowActions,
} from './MarksTableRows';
import {
  ClassDefinition,
  ComputedStudentResult,
  ExamConfig,
  StudentReportRow,
  SubjectConfig,
  hasCsInPtExam,
  isPtExam,
} from '@/lib/report-card-types';
import { getGradeForSection } from '@/lib/erp-persistence';
import type { TeacherProfile } from '@/lib/teacher-permissions';
import type { EditedMarkCellRecord } from '@/lib/db/adapter';

export interface MarksEntrySummaryStats {
  avg: string;
  highest: string;
  highestStudent: string;
  passRate: number | string;
  passCount: number;
  failCount: number;
  totalCount: number;
  gradedCount?: number;
  gradeCounts: Record<string, number>;
}

export interface MarksEntryNormalizedRange {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
  cellCount: number;
}

export interface MarksEntryRangeStats {
  cellCount: number;
  numericCount: number;
  sum: number;
  avg: string;
  min: number;
  max: number;
}

export interface MarksVirtualizerSnapshot {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

export interface MarksEntryTabPanelProps {
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  isCurrentExamEditable: boolean;
  isClassTeacherOfSelectedClass: boolean;
  selectedClass: string;
  selectedExam: string;
  liveExamId: string;
  selectedSubject: string;
  searchQuery: string;
  studentsTotalCount: number;
  classes: ClassDefinition[];
  visibleClassSections: string[];
  classCounts: Record<string, number>;
  examConfigs: Record<string, ExamConfig>;
  visibleExamConfigs: ExamConfig[];
  activeSubjects: SubjectConfig[];
  displayedSubjects: SubjectConfig[];
  editableSubjectsInSelectedClass: SubjectConfig[];
  activeSubConfig?: SubjectConfig;
  internalFields: InternalFieldDescriptor[];
  consolidatedMarksStructure: ConsolidatedMarksStructure;
  showOverallColumns: boolean;
  processedStudents: StudentReportRow[];
  paginatedStudents: StudentReportRow[];
  computedResults: ComputedStudentResult[];
  computedResultsMap: Map<string, ComputedStudentResult>;
  selectedStudentId: string;
  focusedCell: { rowIdx: number; colKey: string } | null;
  normalizedRange: MarksEntryNormalizedRange | null;
  rangeStats: MarksEntryRangeStats | null;
  summaryStats: MarksEntrySummaryStats;
  marksVirtualizer: MarksVirtualizerSnapshot;
  isHeaderDragging: boolean;
  pageSize: number | 'all';
  currentPage: number;
  totalPages: number;
  editedMarkCellsMap: Map<string, EditedMarkCellRecord>;
  editedMarkBySubjectStudentMap: Map<string, EditedMarkCellRecord>;
  marksScrollContainerRef: React.RefObject<HTMLDivElement | null>;
  marksRowActionsRef: React.MutableRefObject<MarksRowActions>;
  getClassGradeLabel: (section: string) => string;
  getSubjectHeaderLabel: (subName: string) => string;
  getTeacherVisibleSubjectsForExamAndSection: (examId: string, section: string) => string[];
  onOpenImportModal: () => void;
  onSelectClass: (val: string) => void;
  onSelectExam: (examId: string) => void;
  onSelectSubject: (val: string) => void;
  onSearchChange: (val: string) => void;
  onToggleSort: (col: string) => void;
  onHeaderDragStart: (
    e: React.MouseEvent<HTMLTableSectionElement>,
    container: HTMLDivElement | null
  ) => void;
  onSetPageSize: (size: number | 'all') => void;
  onSetCurrentPage: (updater: number | ((prev: number) => number)) => void;
  onClearSelection: () => void;
}

const MarksEntryTabPanel = React.memo(function MarksEntryTabPanel({
  userRole,
  teacherProfile,
  isCurrentExamEditable,
  isClassTeacherOfSelectedClass,
  selectedClass,
  selectedExam,
  liveExamId,
  selectedSubject,
  searchQuery,
  studentsTotalCount,
  classes,
  visibleClassSections,
  classCounts,
  examConfigs,
  visibleExamConfigs,
  activeSubjects,
  displayedSubjects,
  editableSubjectsInSelectedClass,
  activeSubConfig,
  internalFields,
  consolidatedMarksStructure,
  showOverallColumns,
  processedStudents,
  paginatedStudents,
  computedResults,
  computedResultsMap,
  selectedStudentId,
  focusedCell,
  normalizedRange,
  rangeStats,
  summaryStats,
  marksVirtualizer,
  isHeaderDragging,
  pageSize,
  currentPage,
  totalPages,
  editedMarkCellsMap,
  editedMarkBySubjectStudentMap,
  marksScrollContainerRef,
  marksRowActionsRef,
  getClassGradeLabel,
  getSubjectHeaderLabel,
  getTeacherVisibleSubjectsForExamAndSection,
  onOpenImportModal,
  onSelectClass,
  onSelectExam,
  onSelectSubject,
  onSearchChange,
  onToggleSort,
  onHeaderDragStart,
  onSetPageSize,
  onSetCurrentPage,
  onClearSelection,
}: MarksEntryTabPanelProps) {
  return (
    <div className="erp-view-enter flex-1 flex flex-col gap-3 sm:gap-4">
      {/* Page Header Strip */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900 truncate">
            Student Marks
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 mt-0.5 font-normal">
            Enter and review student marks by class, exam, and subject.
          </p>
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center flex-wrap gap-2 shrink-0">
          {userRole === 'teacher' && isClassTeacherOfSelectedClass && (
            <span
              data-testid="class-teacher-view-only-badge"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl"
            >
              <span>
                {editableSubjectsInSelectedClass.length === 0
                  ? `Class Teacher (${getClassGradeLabel(selectedClass)}) · View Only`
                  : `Class Teacher (${getClassGradeLabel(selectedClass)}) · Only ${editableSubjectsInSelectedClass
                      .map((s) => s.name)
                      .join(', ')} Editable`}
              </span>
            </span>
          )}
          {isCurrentExamEditable &&
            (userRole === 'admin' || editableSubjectsInSelectedClass.length > 0) && (
              <button
                onClick={onOpenImportModal}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200/85 rounded-xl hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span>Import Marks</span>
              </button>
            )}
        </div>
      </div>

      {userRole === 'teacher' && !isCurrentExamEditable && (
        <div
          data-testid="teacher-readonly-exam-banner"
          className="bg-amber-50/95 border border-amber-200/90 rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong className="font-semibold">Archived Exam ({selectedExam}) · View Only</strong>{' '}
              — Teachers can only enter or edit marks for the Live Exam ({liveExamId}).
            </span>
          </div>
          {liveExamId && liveExamId !== selectedExam && examConfigs[liveExamId] && (
            <button
              type="button"
              onClick={() => onSelectExam(liveExamId)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-950 bg-amber-200/80 hover:bg-amber-300/80 transition-colors cursor-pointer shrink-0"
            >
              <span>Switch to Live Exam ({liveExamId})</span>
            </button>
          )}
        </div>
      )}

      {/* Class, Exam & Subject Unified Control Bar */}
      <div className="bg-white border border-slate-200/85 rounded-2xl p-2.5 sm:p-3 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-2.5 relative z-30">
        <div className="grid grid-cols-[1.25fr_1fr] sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
          {/* 1. Class Dropdown */}
          <div className="min-w-0">
            <CustomSelect
              id="class-select"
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
                    return;
                  }
                }
                if (
                  isPtExam(selectedExam) &&
                  !hasCsInPtExam(val, getGradeForSection(classes, val))
                ) {
                  if (
                    selectedSubject.toLowerCase() === 'computer science' ||
                    selectedSubject.toLowerCase() === 'cs'
                  ) {
                    onSelectSubject('all');
                  }
                }
              }}
              options={[
                ...(userRole === 'admin'
                  ? [{ value: 'all', label: `All Classes (${studentsTotalCount})` }]
                  : []),
                ...visibleClassSections.map((cls) => ({
                  value: cls,
                  label: `${getClassGradeLabel(cls)} (${classCounts[cls] || 0})`,
                })),
              ]}
            />
          </div>

          {/* 2. Exam Dropdown */}
          <div className="min-w-0">
            <CustomSelect
              id="exam-select"
              fullWidth
              icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
              value={selectedExam}
              onChange={(val) => onSelectExam(val)}
              options={visibleExamConfigs.map((ex) => ({
                value: ex.id,
                label:
                  ex.id === liveExamId
                    ? `${ex.code || ex.id} · Live`
                    : ex.code || ex.id,
              }))}
            />
          </div>

          {/* 3. Subject Dropdown */}
          <div className="col-span-2 sm:col-span-1 min-w-0">
            <CustomSelect
              id="subject-filter-select"
              fullWidth
              icon={<Award className="w-3.5 h-3.5 text-slate-400" />}
              value={selectedSubject}
              onChange={(val) => onSelectSubject(val)}
              options={[
                ...(userRole === 'admin' ||
                isClassTeacherOfSelectedClass ||
                activeSubjects.length > 1
                  ? [
                      { value: 'all', label: `All Subjects (${activeSubjects.length})` },
                      { value: 'consolidated', label: 'Full Marksheet' },
                    ]
                  : []),
                ...activeSubjects.map((sub) => ({
                  value: sub.name,
                  label: sub.name,
                })),
              ]}
            />
          </div>
        </div>

        {/* 4. Search Input */}
        <div className="relative w-full sm:w-64 lg:ml-auto">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name or roll no..."
            className="w-full pl-8 pr-7 py-2 sm:py-1.5 text-xs bg-slate-50/60 border border-slate-200/80 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Main Spreadsheet Card */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs flex flex-col overflow-hidden relative isolate z-10">
        {/* The Spreadsheet Grid */}
        <div
          ref={marksScrollContainerRef}
          className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-286px)] min-h-[360px] excel-grid-container relative w-full"
        >
          {selectedSubject !== 'all' && selectedSubject !== 'consolidated' && internalFields.length > 1 ? (
            /* SUBJECT INTERNAL + PAPER MARKS ENTRY TABLE */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, marksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'}
              >
                <tr className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold uppercase tracking-wider text-[11px] select-none h-11">
                  <th
                    onClick={() => onToggleSort('rollNo')}
                    className="sticky left-0 z-30 bg-slate-50 py-2.5 px-1 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200"
                  >
                    <div className="text-center font-bold">Roll</div>
                  </th>

                  <th
                    onClick={() => onToggleSort('name')}
                    className="sticky left-[44px] sm:left-[48px] z-30 bg-slate-50 py-2.5 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200"
                  >
                    <div className="text-center font-bold">Student Name</div>
                  </th>

                  {internalFields.map((field) => (
                    <th
                      key={field.key}
                      className={`py-2 px-2 text-center ${field.colWidth} bg-slate-50 border-b border-l border-slate-200 text-slate-700`}
                    >
                      <div className="font-bold text-slate-800">{field.label}</div>
                      <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                        {field.subLabel}
                      </div>
                    </th>
                  ))}

                  <th
                    onClick={() => onToggleSort(selectedSubject)}
                    className="py-2 px-2 text-center w-[90px] min-w-[90px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors"
                    title={`Total (${activeSubConfig?.maxMarks ?? 100} Marks) • Locked and auto-calculated from breakdown components`}
                  >
                    <div className="text-center font-bold text-slate-800">Total</div>
                    <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">
                      {activeSubConfig?.maxMarks ?? 100}
                    </div>
                  </th>

                  <th className="py-2 px-2 text-center w-[75px] min-w-[75px] bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">Grade</div>
                  </th>
                </tr>
              </thead>

              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={internalFields.length + 4}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {marksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={internalFields.length + 4}
                          style={{ height: marksVirtualizer.topSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                    {paginatedStudents
                      .slice(marksVirtualizer.startIndex, marksVirtualizer.endIndex + 1)
                      .map((student, sliceIdx) => {
                        const rowIdx = marksVirtualizer.startIndex + sliceIdx;
                        const isRowActive =
                          focusedCell?.rowIdx === rowIdx || student.id === selectedStudentId;
                        const rowInRange =
                          normalizedRange !== null &&
                          rowIdx >= normalizedRange.minRow &&
                          rowIdx <= normalizedRange.maxRow;
                        return (
                          <MarksSingleSubjectRow
                            key={student.id}
                            student={student}
                            rowIdx={rowIdx}
                            selectedExam={selectedExam}
                            selectedSubject={selectedSubject}
                            activeSubConfig={activeSubConfig}
                            internalFields={internalFields}
                            isRowActive={isRowActive}
                            focusedColKey={
                              focusedCell?.rowIdx === rowIdx ? focusedCell.colKey : null
                            }
                            rangeMinCol={rowInRange && normalizedRange ? normalizedRange.minCol : -1}
                            rangeMaxCol={rowInRange && normalizedRange ? normalizedRange.maxCol : -1}
                            rangeIsMulti={Boolean(
                              rowInRange && normalizedRange && normalizedRange.cellCount > 1
                            )}
                            isRangeTop={Boolean(
                              rowInRange && normalizedRange && rowIdx === normalizedRange.minRow
                            )}
                            isRangeBottom={Boolean(
                              rowInRange && normalizedRange && rowIdx === normalizedRange.maxRow
                            )}
                            isCurrentExamEditable={isCurrentExamEditable}
                            userRole={userRole}
                            teacherProfile={teacherProfile}
                            editedMarkCellsMap={editedMarkCellsMap}
                            actionsRef={marksRowActionsRef}
                          />
                        );
                      })}
                    {marksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={internalFields.length + 4}
                          style={{ height: marksVirtualizer.bottomSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          ) : selectedSubject === 'consolidated' ? (
            /* CONSOLIDATED SHEET MARKS ENTRY TABLE */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, marksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'}
              >
                {!consolidatedMarksStructure.hasAnyMulti ? (
                  <tr className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold uppercase tracking-wider text-[11px] select-none h-11">
                    <th
                      onClick={() => onToggleSort('rollNo')}
                      className="sticky left-0 z-30 bg-slate-50 py-2.5 px-1 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200 cursor-pointer align-middle"
                    >
                      <div className="text-center font-bold">Roll</div>
                    </th>
                    <th
                      onClick={() => onToggleSort('name')}
                      className="sticky left-[44px] sm:left-[48px] z-30 bg-slate-50 py-2.5 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200 cursor-pointer align-middle"
                    >
                      <div className="text-center font-bold">Student Name</div>
                    </th>
                    {consolidatedMarksStructure.sections.map((sec) => {
                      const maxM =
                        sec.components[0]?.maxMarks ?? sec.subject.maxMarks ?? 20;
                      return (
                        <th
                          key={`single-${sec.subject.name}`}
                          onClick={() => onToggleSort(sec.subject.name)}
                          className="py-2 px-2 text-center min-w-[96px] bg-slate-50 hover:bg-slate-100 transition-colors border-b border-l border-slate-200 text-slate-700 cursor-pointer align-middle"
                        >
                          <div className="font-bold text-slate-800 leading-tight">
                            {sec.subject.name.toUpperCase()}
                          </div>
                          <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                            {maxM}
                          </div>
                        </th>
                      );
                    })}
                    {showOverallColumns && (
                      <>
                        <th
                          onClick={() => onToggleSort('total')}
                          className="py-2 px-2 text-center min-w-[92px] bg-emerald-50/70 hover:bg-emerald-100/70 transition-colors border-b border-l border-slate-300 text-emerald-950 cursor-pointer align-middle"
                        >
                          <div className="font-bold">GRAND TOTAL</div>
                          <div className="text-[10px] font-normal text-emerald-700 mt-0.5">
                            {(processedStudents[0]
                              ? computedResultsMap.get(processedStudents[0].id)?.totalMax
                              : computedResults[0]?.totalMax) ??
                              consolidatedMarksStructure.sections.reduce(
                                (acc, s) => acc + (s.subject.maxMarks || 100),
                                0
                              )}
                          </div>
                        </th>
                        <th
                          onClick={() => onToggleSort('percentage')}
                          className="py-2 px-2 text-center min-w-[82px] bg-emerald-50/70 hover:bg-emerald-100/70 transition-colors border-b border-l border-slate-200 text-emerald-950 cursor-pointer align-middle"
                        >
                          <div className="font-bold">PERCENTAGE</div>
                          <div className="text-[10px] font-normal text-emerald-700 mt-0.5">%</div>
                        </th>
                        <th className="py-2 px-2 text-center min-w-[64px] bg-emerald-50/70 border-b border-l border-slate-200 text-emerald-950 align-middle">
                          <div className="font-bold">GRADE</div>
                        </th>
                      </>
                    )}
                  </tr>
                ) : (
                  <>
                    <tr className="bg-slate-100 text-slate-800 font-bold uppercase tracking-wider text-[11px] select-none h-9">
                      <th
                        rowSpan={2}
                        onClick={() => onToggleSort('rollNo')}
                        className="sticky left-0 z-30 bg-slate-50 py-2 px-1 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200 cursor-pointer align-middle"
                      >
                        <div className="text-center font-bold">Roll</div>
                      </th>
                      <th
                        rowSpan={2}
                        onClick={() => onToggleSort('name')}
                        className="sticky left-[44px] sm:left-[48px] z-30 bg-slate-50 py-2 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200 cursor-pointer align-middle"
                      >
                        <div className="text-center font-bold">Student Name</div>
                      </th>
                      {consolidatedMarksStructure.sections.map((sec) => (
                        <th
                          key={`group-${sec.subject.name}`}
                          colSpan={sec.colSpan}
                          className="py-1.5 px-2 text-center bg-slate-100 border-b border-l border-slate-300 text-slate-900 font-bold"
                        >
                          {sec.subject.name.toUpperCase()}
                        </th>
                      ))}
                      {showOverallColumns && (
                        <th
                          colSpan={3}
                          className="py-1.5 px-2 text-center bg-emerald-50 border-b border-l border-slate-300 text-emerald-900 font-bold"
                        >
                          OVERALL PERFORMANCE
                        </th>
                      )}
                    </tr>

                    <tr className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] select-none h-11">
                      {consolidatedMarksStructure.sections.map((sec) => (
                        <React.Fragment key={`sub-${sec.subject.name}`}>
                          {sec.components.map((comp) => {
                            let headerLabel = comp.label.toUpperCase();
                            if (comp.isMainExam) {
                              headerLabel = `${selectedExam} ${sec.subject.name.toUpperCase()}`;
                            }
                            return (
                              <th
                                key={`${sec.subject.name}-${comp.key}`}
                                className="py-1.5 px-1.5 text-center min-w-[92px] bg-slate-50 border-b border-l border-slate-200 text-slate-700"
                              >
                                <div className="font-bold text-slate-800 leading-tight">{headerLabel}</div>
                                <div className="text-[10px] font-normal text-slate-400 mt-0.5">{comp.maxMarks}</div>
                              </th>
                            );
                          })}
                          {sec.isMulti && (
                            <>
                              <th
                                onClick={() => onToggleSort(sec.subject.name)}
                                className="py-1.5 px-1.5 text-center min-w-[78px] bg-slate-100/80 border-b border-l border-slate-200 text-slate-900 cursor-pointer hover:bg-slate-200/60"
                              >
                                <div className="font-bold">TOTAL</div>
                                <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                                  {sec.subject.maxMarks || 100}
                                </div>
                              </th>
                              <th className="py-1.5 px-1.5 text-center min-w-[64px] bg-slate-100/80 border-b border-l border-slate-200 text-slate-900">
                                <div className="font-bold">GRADE</div>
                              </th>
                            </>
                          )}
                        </React.Fragment>
                      ))}
                      {showOverallColumns && (
                        <>
                          <th
                            onClick={() => onToggleSort('total')}
                            className="py-1.5 px-2 text-center min-w-[92px] bg-emerald-50/70 border-b border-l border-slate-300 text-emerald-950 cursor-pointer"
                          >
                            <div className="font-bold">GRAND TOTAL</div>
                            <div className="text-[10px] font-normal text-emerald-700 mt-0.5">
                              {(processedStudents[0]
                                ? computedResultsMap.get(processedStudents[0].id)?.totalMax
                                : computedResults[0]?.totalMax) ??
                                consolidatedMarksStructure.sections.reduce(
                                  (acc, s) => acc + (s.subject.maxMarks || 100),
                                  0
                                )}
                            </div>
                          </th>
                          <th
                            onClick={() => onToggleSort('percentage')}
                            className="py-1.5 px-2 text-center min-w-[82px] bg-emerald-50/70 border-b border-l border-slate-200 text-emerald-950 cursor-pointer"
                          >
                            <div className="font-bold">PERCENTAGE</div>
                            <div className="text-[10px] font-normal text-emerald-700 mt-0.5">%</div>
                          </th>
                          <th className="py-1.5 px-2 text-center min-w-[64px] bg-emerald-50/70 border-b border-l border-slate-200 text-emerald-950">
                            <div className="font-bold">GRADE</div>
                          </th>
                        </>
                      )}
                    </tr>
                  </>
                )}
              </thead>

              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        showOverallColumns
                          ? consolidatedMarksStructure.totalCols
                          : Math.max(2, consolidatedMarksStructure.totalCols - 3)
                      }
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {marksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={
                            showOverallColumns
                              ? consolidatedMarksStructure.totalCols
                              : Math.max(2, consolidatedMarksStructure.totalCols - 3)
                          }
                          style={{ height: marksVirtualizer.topSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                    {paginatedStudents
                      .slice(marksVirtualizer.startIndex, marksVirtualizer.endIndex + 1)
                      .map((student, sliceIdx) => {
                        const rowIdx = marksVirtualizer.startIndex + sliceIdx;
                        const isRowActive =
                          focusedCell?.rowIdx === rowIdx || student.id === selectedStudentId;
                        const computedRes = computedResultsMap.get(student.id);
                        return (
                          <MarksMultiComponentRow
                            key={student.id}
                            student={student}
                            rowIdx={rowIdx}
                            selectedExam={selectedExam}
                            selectedClass={selectedClass}
                            isRowActive={isRowActive}
                            showOverallColumns={showOverallColumns}
                            isCurrentExamEditable={isCurrentExamEditable}
                            userRole={userRole}
                            teacherProfile={teacherProfile}
                            consolidatedMarksStructure={consolidatedMarksStructure}
                            editedMarkCellsMap={editedMarkCellsMap}
                            resultTotalObtained={computedRes ? computedRes.totalObtained : null}
                            resultTotalMax={computedRes ? computedRes.totalMax : null}
                            resultPercentage={computedRes ? computedRes.percentage : null}
                            resultGrade={computedRes ? computedRes.grade : null}
                            actionsRef={marksRowActionsRef}
                          />
                        );
                      })}
                    {marksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={
                            showOverallColumns
                              ? consolidatedMarksStructure.totalCols
                              : Math.max(2, consolidatedMarksStructure.totalCols - 3)
                          }
                          style={{ height: marksVirtualizer.bottomSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          ) : (
            /* All 7 Subjects Consolidated Summary Grid */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, marksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'}
              >
                <tr className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold uppercase tracking-wider text-[11px] select-none h-11">
                  <th
                    onClick={() => onToggleSort('rollNo')}
                    className="sticky left-0 z-30 bg-slate-50 py-2.5 px-1 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200"
                  >
                    <div className="text-center font-bold">Roll</div>
                  </th>

                  <th
                    onClick={() => onToggleSort('name')}
                    className="sticky left-[44px] sm:left-[48px] z-30 bg-slate-50 py-2.5 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] text-center hover:bg-slate-100 transition-colors border-b border-r border-slate-200"
                  >
                    <div className="text-center font-bold">Student Name</div>
                  </th>

                  {displayedSubjects.map((sub) => {
                    const isColActive = focusedCell?.colKey === sub.name;

                    return (
                      <th
                        key={sub.name}
                        onClick={() => onToggleSort(sub.name)}
                        className={`py-2 px-1 text-center w-[74px] min-w-[74px] max-w-[74px] bg-slate-50 border-b border-l border-slate-200 transition-colors relative group cursor-pointer ${
                          isColActive
                            ? 'bg-blue-50 text-blue-900 font-bold border-blue-200'
                            : 'hover:bg-slate-100 text-slate-700'
                        }`}
                        title={`${sub.name} (Max: ${sub.maxMarks}) | Click to sort`}
                      >
                        <div className="flex items-center justify-center">
                          <span className="font-bold text-slate-800">{getSubjectHeaderLabel(sub.name).toUpperCase()}</span>
                        </div>
                        <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">
                          {sub.maxMarks}
                        </div>
                      </th>
                    );
                  })}

                  {showOverallColumns ? (
                    <>
                      <th
                        onClick={() => onToggleSort('total')}
                        className="py-2 px-1 text-center w-[70px] min-w-[70px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <div className="text-center font-bold text-slate-800">TOTAL</div>
                        <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">
                          {selectedClass === 'all' && isPtExam(selectedExam)
                            ? '120 / 140'
                            : (processedStudents[0]
                                ? computedResultsMap.get(processedStudents[0].id)?.totalMax
                                : computedResults[0]?.totalMax) ??
                              displayedSubjects.reduce((sum, s) => sum + (s.maxMarks || 0), 0)}
                        </div>
                      </th>

                      <th
                        onClick={() => onToggleSort('percentage')}
                        className="py-2 px-1 text-center w-[72px] min-w-[72px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <div className="text-center font-bold text-slate-800">PCT</div>
                        <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">%</div>
                      </th>

                      <th className="py-2 px-1 text-center w-[58px] min-w-[58px] bg-slate-50 border-b border-l border-slate-200">
                        <div className="text-center font-bold text-slate-800">GRADE</div>
                      </th>

                      <th
                        onClick={() => onToggleSort('rank')}
                        className="py-2 px-1 text-center w-[54px] min-w-[54px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <div className="text-center font-bold text-slate-800">RANK</div>
                        <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">CLASS</div>
                      </th>
                    </>
                  ) : (
                    <>
                      <th
                        onClick={() => onToggleSort('percentage')}
                        className="py-2 px-1 text-center w-[78px] min-w-[78px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <div className="text-center font-bold text-slate-800">PCT</div>
                        <div className="text-[10px] font-normal text-slate-400 text-center mt-0.5">%</div>
                      </th>
                      <th className="py-2 px-1 text-center w-[66px] min-w-[66px] bg-slate-50 border-b border-l border-slate-200">
                        <div className="text-center font-bold text-slate-800">GRADE</div>
                      </th>
                    </>
                  )}
                </tr>
              </thead>

              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + displayedSubjects.length + (showOverallColumns ? 4 : 2)}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {marksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={2 + displayedSubjects.length + (showOverallColumns ? 4 : 2)}
                          style={{ height: marksVirtualizer.topSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                    {paginatedStudents
                      .slice(marksVirtualizer.startIndex, marksVirtualizer.endIndex + 1)
                      .map((student, sliceIdx) => {
                        const rowIdx = marksVirtualizer.startIndex + sliceIdx;
                        const result = computedResultsMap.get(student.id);
                        const isRowActive =
                          focusedCell?.rowIdx === rowIdx || student.id === selectedStudentId;
                        const rowInRange =
                          normalizedRange !== null &&
                          rowIdx >= normalizedRange.minRow &&
                          rowIdx <= normalizedRange.maxRow;
                        return (
                          <MarksSummaryRow
                            key={student.id}
                            student={student}
                            rowIdx={rowIdx}
                            selectedExam={selectedExam}
                            selectedClass={selectedClass}
                            defaultColKey={activeSubjects[0]?.name || 'English'}
                            displayedSubjects={displayedSubjects}
                            classes={classes}
                            isRowActive={isRowActive}
                            focusedColKey={
                              focusedCell?.rowIdx === rowIdx ? focusedCell.colKey : null
                            }
                            rangeMinCol={rowInRange && normalizedRange ? normalizedRange.minCol : -1}
                            rangeMaxCol={rowInRange && normalizedRange ? normalizedRange.maxCol : -1}
                            rangeIsMulti={Boolean(
                              rowInRange && normalizedRange && normalizedRange.cellCount > 1
                            )}
                            isRangeTop={Boolean(
                              rowInRange && normalizedRange && rowIdx === normalizedRange.minRow
                            )}
                            isRangeBottom={Boolean(
                              rowInRange && normalizedRange && rowIdx === normalizedRange.maxRow
                            )}
                            showOverallColumns={showOverallColumns}
                            isCurrentExamEditable={isCurrentExamEditable}
                            userRole={userRole}
                            teacherProfile={teacherProfile}
                            editedMarkBySubjectStudentMap={editedMarkBySubjectStudentMap}
                            resultTotalObtained={result ? result.totalObtained : null}
                            resultTotalMax={result ? result.totalMax : null}
                            resultPercentage={result ? result.percentage : null}
                            resultGrade={result ? result.grade : null}
                            resultRank={result?.rank ?? null}
                            actionsRef={marksRowActionsRef}
                          />
                        );
                      })}
                    {marksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={2 + displayedSubjects.length + (showOverallColumns ? 4 : 2)}
                          style={{ height: marksVirtualizer.bottomSpacerHeight, padding: 0, border: 0 }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Card Footer: Always-Visible Summary Metrics & Progress */}
        <div className="border-t border-slate-200 bg-slate-50/95 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          {/* Roster Metrics */}
          <div className="flex items-center flex-wrap gap-2.5 tabular-nums">
            <span>
              Entered:{' '}
              <strong className="font-semibold font-mono text-slate-900">
                {summaryStats.gradedCount ?? 0}/{summaryStats.totalCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Class Avg:{' '}
              <strong className="font-semibold font-mono text-slate-800">
                {summaryStats.gradedCount ? `${summaryStats.avg}%` : '—'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Highest:{' '}
              <strong className="font-semibold font-mono text-slate-800">
                {summaryStats.gradedCount ? `${summaryStats.highest}%` : '—'}
              </strong>
              {(summaryStats.gradedCount ?? 0) > 0 && ` (${summaryStats.highestStudent})`}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Pass Rate:{' '}
              <strong className="font-semibold font-mono text-emerald-700">
                {summaryStats.gradedCount ? `${summaryStats.passRate}%` : '—'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Passed: <strong className="font-semibold font-mono text-emerald-700">{summaryStats.passCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Failed: <strong className="font-semibold font-mono text-rose-600">{summaryStats.failCount}</strong>
            </span>
          </div>

          {/* Pagination & Range Selection Stats */}
          <div className="flex items-center flex-wrap gap-2.5 ml-auto">
            {(processedStudents.length > 50 || pageSize !== 50) && (
              <div className="flex items-center gap-1.5 pr-2.5 border-r border-slate-200">
                <span className="text-[11px] text-slate-400">Rows:</span>
                {([50, 100, 'all'] as const).map((sz) => (
                  <button
                    key={String(sz)}
                    type="button"
                    onClick={() => {
                      onSetPageSize(sz);
                      onSetCurrentPage(1);
                      onClearSelection();
                    }}
                    className={`px-1.5 py-0.5 text-[11px] rounded border cursor-pointer transition-colors ${
                      pageSize === sz
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sz === 'all' ? 'All' : sz}
                  </button>
                ))}
                {pageSize !== 'all' && totalPages > 1 && (
                  <div className="flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => {
                        onSetCurrentPage((p) => Math.max(1, p - 1));
                        onClearSelection();
                      }}
                      className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <span className="text-[11px] font-mono text-slate-700 px-1">
                      {currentPage}/{totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => {
                        onSetCurrentPage((p) => Math.min(totalPages, p + 1));
                        onClearSelection();
                      }}
                      className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}

            {rangeStats && rangeStats.cellCount > 1 ? (
              <div className="flex items-center gap-2 bg-blue-50/90 border border-blue-200/80 text-blue-800 px-2.5 py-1 rounded-md text-[11px] font-medium shrink-0 animate-in fade-in duration-100">
                <span className="font-semibold text-blue-900">Selected: {rangeStats.cellCount} cells</span>
                <span className="text-blue-300">|</span>
                <span>Count: <strong className="font-mono text-blue-900">{rangeStats.numericCount}</strong></span>
                <span className="text-blue-300">|</span>
                <span>Sum: <strong className="font-mono text-blue-900">{rangeStats.sum}</strong></span>
                <span className="text-blue-300">|</span>
                <span>Avg: <strong className="font-mono text-blue-900">{rangeStats.avg}</strong></span>
                <span className="text-blue-300">|</span>
                <span>Min: <strong className="font-mono text-blue-900">{rangeStats.min}</strong></span>
                <span className="text-blue-300">|</span>
                <span>Max: <strong className="font-mono text-blue-900">{rangeStats.max}</strong></span>
              </div>
            ) : (
              <span className="hidden xl:inline text-[11px] text-slate-400">
                Enter ↓ · Tab → · Type AB for absent
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

export default MarksEntryTabPanel;
