'use client';

import React from 'react';
import { ChevronRight, Edit2 } from 'lucide-react';
import FastMarkInput from './FastMarkInput';
import {
  ClassDefinition,
  InternalComponentConfig,
  StudentReportRow,
  SubjectConfig,
  computeGrade,
  computeSubjectTotalFromBreakdown,
  generateDefaultBreakdown,
  hasCsInPtExam,
  isPtExam,
} from '@/lib/report-card-types';
import { getGradeForSection } from '@/lib/erp-persistence';
import { computeCbseGrade } from '@/lib/excel-export-helpers';
import { canUserEditSubjectInClass, TeacherProfile } from '@/lib/teacher-permissions';
import type { EditedMarkCellRecord } from '@/lib/db/adapter';

export interface InternalFieldDescriptor {
  key: string;
  label: string;
  max: number;
  subLabel: string;
  colWidth: string;
  linkedExamId?: string;
  isMainExam?: boolean;
}

export interface ConsolidatedSectionDescriptor {
  subject: SubjectConfig;
  components: InternalComponentConfig[];
  isMulti: boolean;
  colSpan: number;
}

export interface ConsolidatedMarksStructure {
  totalCols: number;
  hasAnyMulti: boolean;
  sections: ConsolidatedSectionDescriptor[];
  editableCols: {
    subjectName: string;
    compKey: string;
    isMulti: boolean;
    maxMarks: number;
  }[];
  flatColIndexByKey: Record<string, number>;
}

export interface MarksRowActions {
  cellInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  consolidatedCellRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  replaceOnNextKeyRef: React.MutableRefObject<boolean>;
  isSelectingRef: React.MutableRefObject<boolean>;
  isShiftSelectingRef: React.MutableRefObject<boolean>;
  selectRow: (studentId: string, rowIdx?: number, defaultColKey?: string) => void;
  openReportCard: (studentId: string) => void;
  openEditStudent: (student: StudentReportRow) => void;
  openInternalModal: (student: StudentReportRow, subjectName: string) => void;
  onRowContextMenu: (e: React.MouseEvent, student: StudentReportRow) => void;
  onCellFocus: (
    rowIdx: number,
    colIdx: number,
    colKey: string,
    studentId: string,
    isInsideActiveRange: boolean
  ) => void;
  onCellMouseDown: (
    e: React.MouseEvent,
    rowIdx: number,
    colIdx: number,
    colKey: string,
    studentId: string,
    isInsideActiveRange: boolean,
    focusInputKey?: string
  ) => void;
  onCellMouseEnter: (rowIdx: number, colIdx: number) => void;
  onCellMouseUp: () => void;
  onCellDoubleClickStartEdit: () => void;
  onBlurFlush: () => void;
  onMarkChange: (
    studentId: string,
    subjectName: string,
    nextVal: string,
    targetExamId?: string
  ) => void;
  onInternalCellChange: (
    studentId: string,
    subjectName: string,
    fieldKey: string,
    nextVal: string,
    recordUndo?: boolean,
    targetExamId?: string
  ) => void;
  onSummaryKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colKey: string,
    studentId: string,
    isLocked: boolean
  ) => void;
  onInternalKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colField: string,
    studentId: string,
    isLocked: boolean
  ) => void;
  onPaste: (e: React.ClipboardEvent<HTMLInputElement>, rowIdx: number, colKey: string) => void;
  onConsolidatedFocus: (studentId: string, el: HTMLInputElement) => void;
  onConsolidatedKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    flatColIdx: number,
    isCellLocked: boolean
  ) => void;
  onConsolidatedPaste: (
    e: React.ClipboardEvent<HTMLInputElement>,
    rowIdx: number,
    flatColIdx: number,
    isCellLocked: boolean
  ) => void;
}

export interface RowRangeProps {
  rangeMinCol: number;
  rangeMaxCol: number;
  rangeIsMulti: boolean;
  isRangeTop: boolean;
  isRangeBottom: boolean;
}

// ============================================================================
// 1. SINGLE-SUBJECT INTERNAL + PAPER BREAKDOWN ROW
// ============================================================================

export interface MarksSingleSubjectRowProps extends RowRangeProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedSubject: string;
  activeSubConfig: SubjectConfig | undefined;
  internalFields: InternalFieldDescriptor[];
  isRowActive: boolean;
  focusedColKey: string | null;
  isCurrentExamEditable: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  editedMarkCellsMap: Map<string, EditedMarkCellRecord>;
  actionsRef: React.RefObject<MarksRowActions>;
}

export const MarksSingleSubjectRow = React.memo(function MarksSingleSubjectRow({
  student,
  rowIdx,
  selectedExam,
  selectedSubject,
  activeSubConfig,
  internalFields,
  isRowActive,
  focusedColKey,
  rangeMinCol,
  rangeMaxCol,
  rangeIsMulti,
  isRangeTop,
  isRangeBottom,
  isCurrentExamEditable,
  userRole,
  teacherProfile,
  editedMarkCellsMap,
  actionsRef,
}: MarksSingleSubjectRowProps) {
  const bd =
    student.breakdowns?.[selectedSubject] ||
    generateDefaultBreakdown(student.marks[selectedSubject], selectedSubject, student.section);
  const liveTotalFromBd = computeSubjectTotalFromBreakdown(
    selectedSubject,
    student.section,
    bd,
    activeSubConfig?.components
  );
  const totalMark = liveTotalFromBd !== null ? liveTotalFromBd : student.marks[selectedSubject];
  const numTotal = typeof totalMark === 'number' ? totalMark : 0;
  const subMaxMarks = activeSubConfig?.maxMarks ?? 100;
  const subPassMarks = activeSubConfig?.passMarks ?? 33;
  const subPct = subMaxMarks > 0 ? (numTotal / subMaxMarks) * 100 : 0;
  const subGrade =
    totalMark === 'AB'
      ? 'E'
      : totalMark !== null && totalMark !== undefined
      ? computeGrade(subPct)
      : '-';
  const isFailed =
    totalMark !== null &&
    totalMark !== undefined &&
    (totalMark === 'AB' || numTotal < subPassMarks);

  const isSubjectLocked =
    !isCurrentExamEditable ||
    !canUserEditSubjectInClass(student.section, selectedSubject, userRole, teacherProfile);

  return (
    <tr
      onClick={() => actionsRef.current?.selectRow(student.id)}
      onContextMenu={(e) => actionsRef.current?.onRowContextMenu(e, student)}
      className={`group/row transition-colors cursor-pointer h-10 min-h-10 max-h-10 ${
        isRowActive
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      {/* Frozen Roll Number */}
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 transition-colors select-none cursor-default ${
          isRowActive
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>

      {/* Frozen Student Name */}
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 transition-colors ${
          isRowActive
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 w-full group/name">
          <button
            onClick={(e) => {
              e.stopPropagation();
              actionsRef.current?.openReportCard(student.id);
            }}
            title="View official report card"
            className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate flex-1"
          >
            <span className="truncate">{student.name}</span>
            <ChevronRight className="w-3 h-3 text-slate-400 opacity-0 group-hover/name:opacity-100 transition-opacity shrink-0" />
          </button>
          {userRole === 'admin' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                actionsRef.current?.openEditStudent(student);
              }}
              title={`Edit details for ${student.name}`}
              className="opacity-0 group-hover/name:opacity-100 p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-all shrink-0"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>

      {/* Editable Internal & Paper Marks Cells */}
      {internalFields.map((field, fieldIdx) => {
        let rawVal = bd[field.key];
        if (field.key === 'internalMarks' && rawVal === undefined) {
          const pp = typeof bd.penPaper === 'number' ? bd.penPaper : 0;
          const ma = typeof bd.multipleAssessment === 'number' ? bd.multipleAssessment : 0;
          const se = typeof bd.subjectEnrichment === 'number' ? bd.subjectEnrichment : 0;
          const pf = typeof bd.portfolio === 'number' ? bd.portfolio : 0;
          if (
            bd.penPaper !== undefined ||
            bd.multipleAssessment !== undefined ||
            bd.subjectEnrichment !== undefined ||
            bd.portfolio !== undefined
          ) {
            rawVal = pp + ma + se + pf;
          }
        }
        const displayVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
        const cellKey = `${rowIdx}-${field.key}`;
        const isCellFocused = focusedColKey === field.key;
        const isInRange =
          rangeMinCol !== -1 && fieldIdx >= rangeMinCol && fieldIdx <= rangeMaxCol;
        const isInsideActiveRange = isInRange && rangeIsMulti;

        const rangeShadows: string[] = [];
        if (isInsideActiveRange) {
          if (isRangeTop) rangeShadows.push('inset 0 2px 0 0 #1d4ed8');
          if (isRangeBottom) rangeShadows.push('inset 0 -2px 0 0 #1d4ed8');
          if (fieldIdx === rangeMinCol) rangeShadows.push('inset 2px 0 0 0 #1d4ed8');
          if (fieldIdx === rangeMaxCol) rangeShadows.push('inset -2px 0 0 0 #1d4ed8');
        }
        const compoundBoxShadow = rangeShadows.length > 0 ? rangeShadows.join(', ') : undefined;

        const editedInfo = editedMarkCellsMap.get(
          `${student.id}::${selectedSubject}::${field.key}`
        );

        return (
          <td
            key={field.key}
            data-edited-after-1h={editedInfo ? 'true' : undefined}
            onClick={() => {
              const targetInput = actionsRef.current?.cellInputRefs.current[cellKey];
              if (targetInput) targetInput.focus();
            }}
            onDoubleClick={() => actionsRef.current?.onCellDoubleClickStartEdit()}
            onMouseDown={(e) =>
              actionsRef.current?.onCellMouseDown(
                e,
                rowIdx,
                fieldIdx,
                field.key,
                student.id,
                isInsideActiveRange,
                cellKey
              )
            }
            onMouseEnter={() => actionsRef.current?.onCellMouseEnter(rowIdx, fieldIdx)}
            style={{ boxShadow: compoundBoxShadow }}
            className={`${field.colWidth} h-10 p-0 border-b border-l border-slate-200 relative transition-colors box-border ${
              isInsideActiveRange
                ? 'bg-blue-500/15'
                : isCellFocused
                ? 'bg-white shadow-xs'
                : editedInfo
                ? 'bg-violet-50/55 hover:bg-violet-50/85'
                : isRowActive
                ? 'bg-blue-50/80'
                : 'bg-transparent group-hover/row:bg-slate-100/70'
            } ${
              isCellFocused && !rangeIsMulti
                ? 'ring-2 ring-inset ring-blue-600 z-10'
                : ''
            } cursor-cell`}
          >
            {editedInfo && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-violet-500/65 z-[5]"
              />
            )}
            <FastMarkInput
              scopeKey={`${selectedExam}::${student.id}::${selectedSubject}::${field.key}`}
              inputRef={(el) => {
                if (actionsRef.current) {
                  actionsRef.current.cellInputRefs.current[cellKey] = el;
                }
              }}
              replaceOnNextKeyRef={actionsRef.current?.replaceOnNextKeyRef}
              data-excel-cell="true"
              type="text"
              readOnly={isSubjectLocked}
              value={displayVal}
              placeholder={`/${field.max}`}
              onFocus={() =>
                actionsRef.current?.onCellFocus(
                  rowIdx,
                  fieldIdx,
                  field.key,
                  student.id,
                  isInsideActiveRange
                )
              }
              onBlur={() => actionsRef.current?.onBlurFlush()}
              onMouseDown={(e) =>
                actionsRef.current?.onCellMouseDown(
                  e,
                  rowIdx,
                  fieldIdx,
                  field.key,
                  student.id,
                  isInsideActiveRange
                )
              }
              onMouseEnter={() => actionsRef.current?.onCellMouseEnter(rowIdx, fieldIdx)}
              onDoubleClick={() => actionsRef.current?.onCellDoubleClickStartEdit()}
              onMouseUp={() => actionsRef.current?.onCellMouseUp()}
              onDragStart={(e) => e.preventDefault()}
              onCommitValue={(nextVal) =>
                actionsRef.current?.onInternalCellChange(
                  student.id,
                  selectedSubject,
                  field.key,
                  nextVal,
                  true,
                  selectedExam
                )
              }
              onKeyDown={(e) =>
                actionsRef.current?.onInternalKeyDown(
                  e,
                  rowIdx,
                  field.key,
                  student.id,
                  isSubjectLocked
                )
              }
              onPaste={(e) => actionsRef.current?.onPaste(e, rowIdx, field.key)}
              className={`w-full h-10 px-1 text-center font-mono tabular-nums text-xs font-semibold bg-transparent focus:outline-none transition-none select-text cursor-cell selection:bg-transparent selection:text-slate-900 ${
                isCellFocused ? 'text-slate-950 font-semibold' : 'text-slate-800'
              }`}
            />
          </td>
        );
      })}

      {/* Auto-Calculated Total (Out of 100) - Locked */}
      <td
        title="100 Marks Total (Locked • Calculated from components)"
        className={`w-[95px] min-w-[95px] h-10 p-0 text-center font-mono tabular-nums text-xs font-extrabold border-b border-l border-slate-200 select-none cursor-default ${
          isFailed
            ? 'bg-rose-50 text-rose-700'
            : isRowActive
            ? 'bg-blue-100/70 text-blue-950'
            : 'bg-slate-50/80 text-slate-900'
        }`}
      >
        {totalMark === null || totalMark === undefined ? '-' : totalMark}
      </td>

      {/* Auto-Calculated CBSE Grade */}
      <td
        className={`w-[80px] min-w-[80px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 select-none cursor-default ${
          isFailed
            ? 'bg-rose-50 text-rose-700'
            : isRowActive
            ? 'bg-blue-100/70 text-blue-950'
            : 'bg-slate-50/80 text-slate-800'
        }`}
      >
        {subGrade}
      </td>
    </tr>
  );
});

// ============================================================================
// 2. CONSOLIDATED MULTI-COMPONENT FULL MARKSHEET ROW
// ============================================================================

export interface MarksMultiComponentRowProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  isRowActive: boolean;
  showOverallColumns: boolean;
  isCurrentExamEditable: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  consolidatedMarksStructure: ConsolidatedMarksStructure;
  editedMarkCellsMap: Map<string, EditedMarkCellRecord>;
  resultTotalObtained: number | null;
  resultTotalMax: number | null;
  resultPercentage: number | null;
  resultGrade: string | null;
  actionsRef: React.RefObject<MarksRowActions>;
}

export const MarksMultiComponentRow = React.memo(function MarksMultiComponentRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  isRowActive,
  showOverallColumns,
  isCurrentExamEditable,
  userRole,
  teacherProfile,
  consolidatedMarksStructure,
  editedMarkCellsMap,
  resultTotalObtained,
  resultTotalMax,
  resultPercentage,
  resultGrade,
  actionsRef,
}: MarksMultiComponentRowProps) {
  const totalMaxAll =
    resultTotalMax ??
    consolidatedMarksStructure.sections.reduce(
      (acc, s) => acc + (s.subject.maxMarks || 100),
      0
    );
  const grandTotal =
    resultTotalObtained ??
    consolidatedMarksStructure.sections.reduce((sum, sec) => {
      const subName = sec.subject.name;
      const bd =
        student.breakdowns?.[subName] ||
        generateDefaultBreakdown(student.marks[subName], subName, student.section);
      const liveTotal = computeSubjectTotalFromBreakdown(
        subName,
        student.section,
        bd,
        sec.subject.components
      );
      const mark = sec.isMulti
        ? liveTotal !== null
          ? liveTotal
          : student.marks[subName]
        : student.marks[subName];
      return sum + (typeof mark === 'number' ? mark : 0);
    }, 0);

  return (
    <tr
      onClick={() => actionsRef.current?.selectRow(student.id)}
      onContextMenu={(e) => actionsRef.current?.onRowContextMenu(e, student)}
      className={`group/row transition-colors cursor-pointer h-10 min-h-10 max-h-10 ${
        isRowActive
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      {/* Frozen Roll Number */}
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 transition-colors select-none cursor-default ${
          isRowActive
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>

      {/* Frozen Student Name */}
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 transition-colors ${
          isRowActive
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 w-full group/name">
          <button
            onClick={(e) => {
              e.stopPropagation();
              actionsRef.current?.openReportCard(student.id);
            }}
            title="View official report card"
            className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate flex-1"
          >
            <span className="truncate">{student.name}</span>
            {selectedClass === 'all' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                {student.section}
              </span>
            )}
            <ChevronRight className="w-3 h-3 text-slate-400 opacity-0 group-hover/name:opacity-100 transition-opacity shrink-0" />
          </button>
          {userRole === 'admin' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                actionsRef.current?.openEditStudent(student);
              }}
              title={`Edit details for ${student.name}`}
              className="opacity-0 group-hover/name:opacity-100 p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-all shrink-0"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>

      {/* Subject Component & Total Cells */}
      {consolidatedMarksStructure.sections.map((sec) => {
        const subName = sec.subject.name;
        const bd =
          student.breakdowns?.[subName] ||
          generateDefaultBreakdown(student.marks[subName], subName, student.section);
        const liveTotalFromBd = computeSubjectTotalFromBreakdown(
          subName,
          student.section,
          bd,
          sec.subject.components
        );
        const totalMark = sec.isMulti
          ? liveTotalFromBd !== null
            ? liveTotalFromBd
            : student.marks[subName]
          : student.marks[subName];

        const subMax = sec.subject.maxMarks || 100;
        const subPct =
          typeof totalMark === 'number' && subMax > 0 ? (totalMark / subMax) * 100 : 0;
        const subGrade =
          totalMark === 'AB'
            ? 'AB'
            : typeof totalMark === 'number'
            ? computeCbseGrade(subPct)
            : '-';

        const isCellLocked =
          !isCurrentExamEditable ||
          !canUserEditSubjectInClass(student.section, subName, userRole, teacherProfile);

        return (
          <React.Fragment key={`cells-${student.id}-${subName}`}>
            {sec.components.map((comp) => {
              const flatColIdx =
                consolidatedMarksStructure.flatColIndexByKey[`${subName}::${comp.key}`] ?? 0;
              const rawVal = sec.isMulti ? bd[comp.key] : student.marks[subName];
              const displayVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
              const editedInfo = sec.isMulti
                ? editedMarkCellsMap.get(`${student.id}::${subName}::${comp.key}`)
                : editedMarkCellsMap.get(`${student.id}::${subName}::_total`) ||
                  editedMarkCellsMap.get(`${student.id}::${subName}::${comp.key}`);

              return (
                <td
                  key={`${student.id}-${subName}-${comp.key}`}
                  data-edited-after-1h={editedInfo ? 'true' : undefined}
                  className={`min-w-[92px] h-10 p-0 border-b border-l border-slate-200 relative transition-colors ${
                    editedInfo ? 'bg-violet-50/55 hover:bg-violet-50/85' : ''
                  }`}
                >
                  {editedInfo && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-violet-500/65 z-[5]"
                    />
                  )}
                  <FastMarkInput
                    scopeKey={`${selectedExam}::${student.id}::${subName}::${comp.key}`}
                    inputRef={(el) => {
                      if (actionsRef.current) {
                        actionsRef.current.consolidatedCellRefs.current[
                          `${rowIdx}-${flatColIdx}`
                        ] = el;
                      }
                    }}
                    data-excel-cell="true"
                    type="text"
                    readOnly={isCellLocked}
                    value={displayVal}
                    placeholder={`/${comp.maxMarks}`}
                    onFocus={(e) =>
                      actionsRef.current?.onConsolidatedFocus(student.id, e.currentTarget)
                    }
                    onBlur={() => actionsRef.current?.onBlurFlush()}
                    onKeyDown={(e) =>
                      actionsRef.current?.onConsolidatedKeyDown(e, rowIdx, flatColIdx, isCellLocked)
                    }
                    onPaste={(e) =>
                      actionsRef.current?.onConsolidatedPaste(e, rowIdx, flatColIdx, isCellLocked)
                    }
                    onCommitValue={(nextVal) => {
                      if (isCellLocked) return;
                      if (sec.isMulti) {
                        actionsRef.current?.onInternalCellChange(
                          student.id,
                          subName,
                          comp.key,
                          nextVal,
                          true,
                          selectedExam
                        );
                      } else {
                        actionsRef.current?.onMarkChange(
                          student.id,
                          subName,
                          nextVal,
                          selectedExam
                        );
                      }
                    }}
                    className={`w-full h-10 px-1 text-center font-mono tabular-nums text-xs font-semibold bg-transparent focus:bg-white focus:ring-2 focus:ring-inset focus:ring-blue-600 focus:outline-none ${
                      isCellLocked
                        ? 'text-slate-500 caret-transparent select-none cursor-default'
                        : 'text-slate-800'
                    }`}
                  />
                </td>
              );
            })}
            {sec.isMulti && (
              <>
                <td className="min-w-[78px] h-10 p-0 text-center font-mono tabular-nums text-xs font-extrabold border-b border-l border-slate-200 bg-slate-50/90 text-slate-900 select-none">
                  {totalMark === null || totalMark === undefined ? '-' : totalMark}
                </td>
                <td className="min-w-[64px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-slate-50/90 text-slate-800 select-none">
                  {subGrade}
                </td>
              </>
            )}
          </React.Fragment>
        );
      })}

      {/* Overall Performance Cells (Admin & Class Teacher only) */}
      {showOverallColumns && (
        <>
          <td className="min-w-[92px] h-10 p-0 text-center font-mono tabular-nums text-xs font-extrabold border-b border-l border-slate-300 bg-emerald-50/40 text-emerald-950 select-none">
            {grandTotal}
          </td>
          <td className="min-w-[82px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-emerald-50/40 text-emerald-950 select-none">
            {resultPercentage !== null
              ? resultPercentage.toFixed(2)
              : totalMaxAll > 0
              ? ((grandTotal / totalMaxAll) * 100).toFixed(2)
              : '0.00'}
            %
          </td>
          <td className="min-w-[64px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-emerald-50/40 text-emerald-950 select-none">
            {resultGrade !== null
              ? resultGrade
              : computeCbseGrade(totalMaxAll > 0 ? (grandTotal / totalMaxAll) * 100 : 0)}
          </td>
        </>
      )}
    </tr>
  );
});

// ============================================================================
// 3. CONSOLIDATED SUMMARY SPREADSHEET ROW (ALL SUBJECTS / DEFAULT VIEW)
// ============================================================================

export interface MarksSummaryRowProps extends RowRangeProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  defaultColKey: string;
  displayedSubjects: SubjectConfig[];
  classes: ClassDefinition[];
  isRowActive: boolean;
  focusedColKey: string | null;
  showOverallColumns: boolean;
  isCurrentExamEditable: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  editedMarkBySubjectStudentMap: Map<string, EditedMarkCellRecord>;
  resultTotalObtained: number | null;
  resultTotalMax: number | null;
  resultPercentage: number | null;
  resultGrade: string | null;
  resultRank: number | null;
  actionsRef: React.RefObject<MarksRowActions>;
}

export const MarksSummaryRow = React.memo(function MarksSummaryRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  defaultColKey,
  displayedSubjects,
  classes,
  isRowActive,
  focusedColKey,
  rangeMinCol,
  rangeMaxCol,
  rangeIsMulti,
  isRangeTop,
  isRangeBottom,
  showOverallColumns,
  isCurrentExamEditable,
  userRole,
  teacherProfile,
  editedMarkBySubjectStudentMap,
  resultTotalObtained,
  resultTotalMax,
  resultPercentage,
  resultGrade,
  resultRank,
  actionsRef,
}: MarksSummaryRowProps) {
  const hasAnyEnteredMark = showOverallColumns
    ? displayedSubjects.some((sub) => {
        const v = student.marks[sub.name];
        return v !== null && v !== undefined && (v as unknown) !== '';
      })
    : false;

  return (
    <tr
      onClick={() => actionsRef.current?.selectRow(student.id, rowIdx, defaultColKey)}
      onContextMenu={(e) => actionsRef.current?.onRowContextMenu(e, student)}
      className={`group/row transition-colors cursor-pointer h-10 min-h-10 max-h-10 ${
        isRowActive
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      {/* Frozen Roll Number */}
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 transition-colors select-none cursor-default ${
          isRowActive
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>

      {/* Frozen Student Name */}
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 transition-colors ${
          isRowActive
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 w-full group/name">
          <button
            onClick={(e) => {
              e.stopPropagation();
              actionsRef.current?.openReportCard(student.id);
            }}
            title="View official report card"
            className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate flex-1"
          >
            <span className="truncate">{student.name}</span>
            {selectedClass === 'all' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                {student.section}
              </span>
            )}
            <ChevronRight className="w-3 h-3 text-slate-400 opacity-0 group-hover/name:opacity-100 transition-opacity shrink-0" />
          </button>
          {userRole === 'admin' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                actionsRef.current?.openEditStudent(student);
              }}
              title={`Edit details for ${student.name}`}
              className="opacity-0 group-hover/name:opacity-100 p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-all shrink-0"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>

      {/* Subject Marks Editable Cells */}
      {displayedSubjects.map((sub, subIdx) => {
        const isCsNotInClassPt =
          isPtExam(selectedExam) &&
          (sub.name.toLowerCase() === 'computer science' || sub.name.toLowerCase() === 'cs') &&
          !hasCsInPtExam(
            student.section,
            getGradeForSection(classes, student.section) || student.class
          );
        const isLocked =
          !isCurrentExamEditable ||
          isCsNotInClassPt ||
          !canUserEditSubjectInClass(student.section, sub.name, userRole, teacherProfile);
        const markVal = isCsNotInClassPt ? null : student.marks[sub.name];
        const isFocused = focusedColKey === sub.name;
        const displayVal = isCsNotInClassPt
          ? '-'
          : markVal === null || markVal === undefined
          ? ''
          : markVal === 'AB'
          ? 'AB'
          : markVal;

        const isFailed =
          !isCsNotInClassPt &&
          markVal !== null &&
          markVal !== undefined &&
          (markVal === 'AB' || Number(markVal) < sub.passMarks);

        const isInRange =
          rangeMinCol !== -1 && subIdx >= rangeMinCol && subIdx <= rangeMaxCol;
        const isInsideActiveRange = isInRange && rangeIsMulti;

        const rangeShadows: string[] = [];
        if (isInsideActiveRange) {
          if (isRangeTop) rangeShadows.push('inset 0 2px 0 0 #1d4ed8');
          if (isRangeBottom) rangeShadows.push('inset 0 -2px 0 0 #1d4ed8');
          if (subIdx === rangeMinCol) rangeShadows.push('inset 2px 0 0 0 #1d4ed8');
          if (subIdx === rangeMaxCol) rangeShadows.push('inset -2px 0 0 0 #1d4ed8');
        }
        const compoundBoxShadow = rangeShadows.length > 0 ? rangeShadows.join(', ') : undefined;

        const editedInfo = !isCsNotInClassPt
          ? editedMarkBySubjectStudentMap.get(`${student.id}::${sub.name}`)
          : undefined;
        const cellKey = `${rowIdx}-${sub.name}`;

        return (
          <td
            key={sub.name}
            data-edited-after-1h={editedInfo ? 'true' : undefined}
            onClick={() => {
              const targetInput = actionsRef.current?.cellInputRefs.current[cellKey];
              if (targetInput) targetInput.focus();
            }}
            onDoubleClick={(e) => {
              if (!isLocked && e.altKey && sub.components && sub.components.length > 1) {
                actionsRef.current?.openInternalModal(student, sub.name);
              } else {
                actionsRef.current?.onCellDoubleClickStartEdit();
              }
            }}
            onMouseDown={(e) =>
              actionsRef.current?.onCellMouseDown(
                e,
                rowIdx,
                subIdx,
                sub.name,
                student.id,
                isInsideActiveRange,
                cellKey
              )
            }
            onMouseEnter={() => actionsRef.current?.onCellMouseEnter(rowIdx, subIdx)}
            style={{ boxShadow: compoundBoxShadow }}
            className={`w-[74px] min-w-[74px] max-w-[74px] h-10 p-0 border-b border-l border-slate-200 relative transition-colors box-border ${
              isInsideActiveRange
                ? 'bg-blue-500/15'
                : isFocused
                ? 'bg-white shadow-xs'
                : editedInfo
                ? 'bg-violet-50/55 hover:bg-violet-50/85'
                : isFailed
                ? isRowActive
                  ? 'bg-rose-100/60'
                  : 'bg-rose-50/60 group-hover/row:bg-rose-100/40'
                : isRowActive
                ? 'bg-blue-50/80'
                : 'bg-transparent group-hover/row:bg-slate-100/70'
            } ${
              isFocused && !rangeIsMulti
                ? 'ring-2 ring-inset ring-blue-600 z-10'
                : ''
            } cursor-cell`}
          >
            {editedInfo && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-violet-500/65 z-[5]"
              />
            )}
            <FastMarkInput
              scopeKey={`${selectedExam}::${student.id}::${sub.name}`}
              inputRef={(el) => {
                if (actionsRef.current) {
                  actionsRef.current.cellInputRefs.current[cellKey] = el;
                }
              }}
              replaceOnNextKeyRef={actionsRef.current?.replaceOnNextKeyRef}
              data-excel-cell="true"
              type="text"
              readOnly={isLocked}
              value={displayVal}
              onFocus={() =>
                actionsRef.current?.onCellFocus(
                  rowIdx,
                  subIdx,
                  sub.name,
                  student.id,
                  isInsideActiveRange
                )
              }
              onBlur={() => actionsRef.current?.onBlurFlush()}
              onMouseDown={(e) =>
                actionsRef.current?.onCellMouseDown(
                  e,
                  rowIdx,
                  subIdx,
                  sub.name,
                  student.id,
                  isInsideActiveRange
                )
              }
              onMouseEnter={() => actionsRef.current?.onCellMouseEnter(rowIdx, subIdx)}
              onDoubleClick={(e) => {
                if (!isLocked && e.altKey && sub.components && sub.components.length > 1) {
                  actionsRef.current?.openInternalModal(student, sub.name);
                } else {
                  actionsRef.current?.onCellDoubleClickStartEdit();
                }
              }}
              onMouseUp={() => actionsRef.current?.onCellMouseUp()}
              onDragStart={(e) => e.preventDefault()}
              onCommitValue={(nextVal) =>
                actionsRef.current?.onMarkChange(student.id, sub.name, nextVal, selectedExam)
              }
              onKeyDown={(e) =>
                actionsRef.current?.onSummaryKeyDown(e, rowIdx, sub.name, student.id, isLocked)
              }
              onPaste={(e) => actionsRef.current?.onPaste(e, rowIdx, sub.name)}
              className={`w-full h-10 px-1 text-center font-mono tabular-nums text-xs font-semibold bg-transparent focus:outline-none transition-none ${
                isLocked
                  ? 'caret-transparent select-none cursor-default selection:bg-transparent'
                  : 'select-text cursor-cell selection:bg-transparent selection:text-slate-900'
              } ${isFocused ? 'text-slate-950 font-semibold' : 'text-slate-800'} ${
                isFailed ? 'text-rose-700 font-bold' : ''
              }`}
            />
          </td>
        );
      })}

      {showOverallColumns ? (
        <>
          {/* Total Marks */}
          <td
            className={`w-[70px] min-w-[70px] h-10 p-0 text-center font-mono tabular-nums font-semibold border-b border-l border-slate-200 transition-colors select-none cursor-default ${
              isRowActive
                ? 'bg-blue-50/90 text-blue-950 font-bold'
                : hasAnyEnteredMark
                ? 'text-slate-900 group-hover/row:bg-slate-100/70'
                : 'text-slate-300 group-hover/row:bg-slate-100/70'
            }`}
          >
            {!hasAnyEnteredMark
              ? '—'
              : selectedClass === 'all' && isPtExam(selectedExam)
              ? `${resultTotalObtained ?? 0}/${resultTotalMax ?? 120}`
              : resultTotalObtained ?? 0}
          </td>

          {/* Percentage */}
          <td
            className={`w-[72px] min-w-[72px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 transition-colors select-none cursor-default ${
              isRowActive
                ? 'bg-blue-50/90 text-blue-950 font-bold'
                : hasAnyEnteredMark
                ? 'text-slate-800 group-hover/row:bg-slate-100/70'
                : 'text-slate-300 group-hover/row:bg-slate-100/70'
            }`}
          >
            {!hasAnyEnteredMark
              ? '—'
              : resultPercentage !== null
              ? `${resultPercentage.toFixed(1)}%`
              : '0.0%'}
          </td>

          {/* Grade */}
          <td
            className={`w-[58px] min-w-[58px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 transition-colors select-none cursor-default ${
              isRowActive
                ? 'bg-blue-50/90 text-blue-950 font-bold'
                : !hasAnyEnteredMark
                ? 'text-slate-300 group-hover/row:bg-slate-100/70'
                : resultGrade === 'A1' || resultGrade === 'A2'
                ? 'text-emerald-700 group-hover/row:bg-slate-100/70'
                : resultGrade === 'E1' || resultGrade === 'E2'
                ? 'text-rose-600 group-hover/row:bg-slate-100/70'
                : 'text-slate-800 group-hover/row:bg-slate-100/70'
            }`}
          >
            {!hasAnyEnteredMark ? '—' : resultGrade ?? 'E2'}
          </td>

          {/* Rank */}
          <td
            className={`w-[54px] min-w-[54px] h-10 p-0 text-center font-mono text-xs border-b border-l border-slate-200 transition-colors select-none cursor-default ${
              isRowActive ? 'bg-blue-50/90' : 'group-hover/row:bg-slate-100/70'
            }`}
          >
            {hasAnyEnteredMark && resultRank ? (
              <span className="text-slate-900 font-bold">#{resultRank}</span>
            ) : (
              <span className="text-slate-300">—</span>
            )}
          </td>
        </>
      ) : (
        (() => {
          const singleSub = displayedSubjects[0];
          const markVal = singleSub ? student.marks[singleSub.name] : null;
          const subMax = singleSub?.maxMarks || 100;
          const pctStr =
            markVal === 'AB'
              ? 'AB'
              : typeof markVal === 'number' && subMax > 0
              ? `${((markVal / subMax) * 100).toFixed(1)}%`
              : '-';
          const subGrade =
            markVal === 'AB'
              ? 'AB'
              : typeof markVal === 'number' && subMax > 0
              ? computeCbseGrade((markVal / subMax) * 100)
              : '-';
          return (
            <>
              <td
                className={`w-[78px] min-w-[78px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 transition-colors select-none cursor-default ${
                  isRowActive
                    ? 'bg-blue-50/90 text-blue-950 font-bold'
                    : 'text-slate-800 group-hover/row:bg-slate-100/70'
                }`}
              >
                {pctStr}
              </td>
              <td
                className={`w-[66px] min-w-[66px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 transition-colors select-none cursor-default ${
                  isRowActive
                    ? 'bg-blue-50/90 text-blue-950 font-bold'
                    : 'text-slate-800 group-hover/row:bg-slate-100/70'
                }`}
              >
                {subGrade}
              </td>
            </>
          );
        })()
      )}
    </tr>
  );
});
