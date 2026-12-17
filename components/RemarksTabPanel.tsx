'use client';

import React, { useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Award,
  BookOpen,
  BookmarkPlus,
  Layers,
  Lock,
  Search,
  X,
} from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import RemarkCellInput from './RemarkCellInput';
import { useTableVirtualizer } from '@/lib/use-table-virtualizer';
import {
  ClassDefinition,
  ComputedStudentResult,
  ExamConfig,
  SA_ATTITUDES_VALUES_ITEMS,
  SA_HEALTH_PE_ITEMS,
  SA_LIFE_SKILLS_ITEMS,
  SA_PART3_ACTIVITIES_ITEMS,
  SaCoScholasticIndicatorItem,
  SaCoScholasticIndicatorKey,
  StudentReportRow,
  SubjectConfig,
  computeGrade,
  hasCsInPtExam,
  isPtExam,
} from '@/lib/report-card-types';
import {
  ALL_SA_PAGE3_ITEMS,
  getSaIndicatorOptions,
} from '@/lib/sa-coscholastic-presets';
import { getGradeForSection } from '@/lib/erp-persistence';
import {
  canUserEditCoScholasticKey,
  canUserEditSubjectInClass,
  getAllowedCoScholasticKeysForUser,
  isClassTeacherForSection,
  isCoScholasticSpecialist,
  resolveLiveCoScholasticExamIds,
  TeacherProfile,
} from '@/lib/teacher-permissions';
import type { CustomRemarkPreset, RemarkPresetScope } from '@/lib/remark-presets';
import { resilientImport } from '@/lib/resilient-dynamic';

const RemarkPresetsManagerModal = dynamic(
  () => resilientImport(() => import('./RemarkPresetsManagerModal')),
  { ssr: false }
);

const getSubjectHeaderLabel = (subName: string): string => {
  if (subName === 'Mathematics' || subName === 'Maths') return 'Maths';
  if (subName === 'Social Science') return 'SS';
  if (subName === 'Computer Science') return 'CS';
  return subName;
};

function getCoScholasticItemsForScope(
  scope: string,
  userRole: 'admin' | 'teacher',
  teacherProfile: TeacherProfile | null
): readonly SaCoScholasticIndicatorItem[] | null {
  switch (scope) {
    case 'co_scholastic_assigned': {
      const allowed = new Set(getAllowedCoScholasticKeysForUser(userRole, teacherProfile));
      return ALL_SA_PAGE3_ITEMS.filter((item) => allowed.has(item.key));
    }
    case 'co_scholastic_all':
      return ALL_SA_PAGE3_ITEMS;
    case 'co_scholastic_life_skills':
      return SA_LIFE_SKILLS_ITEMS;
    case 'co_scholastic_attitudes':
      return SA_ATTITUDES_VALUES_ITEMS;
    case 'co_scholastic_activities':
      return SA_PART3_ACTIVITIES_ITEMS;
    case 'co_scholastic_health_pe':
      return SA_HEALTH_PE_ITEMS;
    default:
      return null;
  }
}

interface RemarksRowActions {
  remarkInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  selectStudent: (studentId: string) => void;
  openReportCard: (studentId: string) => void;
  onFocusCell: (studentId: string, el: HTMLInputElement) => void;
  onCommitClassTeacherRemark: (studentId: string, val: string, examId?: string) => void;
  onCommitSubjectRemark: (
    studentId: string,
    val: string,
    subjectName: string,
    examId?: string
  ) => void;
  onCommitCoScholastic?: (
    studentId: string,
    key: SaCoScholasticIndicatorKey,
    val: string,
    examId?: string
  ) => void;
  onSavePreset: (input: {
    scope: RemarkPresetScope;
    subject: string | null;
    text: string;
  }) => Promise<boolean>;
  onDeletePreset: (id: string) => Promise<boolean>;
  focusRemarkCell: (cellKey: string, targetRowIdx?: number) => void;
}

// ============================================================================
// MEMOIZED REMARKS TABLE ROWS
// ============================================================================

interface RemarksClassTeacherRowProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  isSelectedForReport: boolean;
  userRole: 'admin' | 'teacher';
  currentUserId: string;
  customRemarkPresets: CustomRemarkPreset[];
  resultTotalObtained: number | null;
  resultTotalMax: number | null;
  resultPercentage: number | null;
  resultGrade: string | null;
  actionsRef: React.RefObject<RemarksRowActions>;
}

const RemarksClassTeacherRow = React.memo(function RemarksClassTeacherRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  isSelectedForReport,
  userRole,
  currentUserId,
  customRemarkPresets,
  resultTotalObtained,
  resultTotalMax,
  resultPercentage,
  resultGrade,
  actionsRef,
}: RemarksClassTeacherRowProps) {
  const cellKey = `rem-ct-${rowIdx}`;
  return (
    <tr
      onClick={() => actionsRef.current?.selectStudent(student.id)}
      className={`group/row transition-colors h-10 min-h-10 max-h-10 ${
        isSelectedForReport
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 select-none cursor-default ${
          isSelectedForReport
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 ${
          isSelectedForReport
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            actionsRef.current?.openReportCard(student.id);
          }}
          className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate w-full cursor-pointer"
        >
          <span className="truncate">{student.name}</span>
          {selectedClass === 'all' && (
            <span className="text-[10px] font-medium text-slate-400 shrink-0">
              · {student.section}
            </span>
          )}
        </button>
      </td>
      <td className="w-[75px] min-w-[75px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 bg-slate-50/60 select-none cursor-default">
        {selectedClass === 'all' && isPtExam(selectedExam)
          ? `${resultTotalObtained ?? 0}/${resultTotalMax ?? 120}`
          : resultTotalObtained ?? 0}
      </td>
      <td className="w-[75px] min-w-[75px] h-10 p-0 text-center font-mono tabular-nums text-xs font-semibold border-b border-l border-slate-200 bg-slate-50/60 select-none cursor-default">
        {resultPercentage !== null ? `${resultPercentage.toFixed(2)}%` : '0.00%'}
      </td>
      <td className="w-[65px] min-w-[65px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-slate-50/60 select-none cursor-default">
        {resultGrade ?? 'E2'}
      </td>
      <td className="h-10 p-0 border-b border-l border-slate-200 bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:z-10">
        <div className="flex items-center h-10 w-full">
          <RemarkCellInput
            key={`${student.id}-${selectedExam}-ct`}
            inputRef={(el) => {
              if (actionsRef.current) {
                actionsRef.current.remarkInputRefs.current[cellKey] = el;
              }
            }}
            readOnly={userRole !== 'admin'}
            ariaLabel={`Class Teacher Remark for ${student.name}`}
            value={student.customRemarks || ''}
            placeholder={
              userRole === 'admin' ? 'Enter class teacher remark...' : 'View-only'
            }
            onFocus={(e) => actionsRef.current?.onFocusCell(student.id, e.currentTarget)}
            onCommit={(val) => {
              if (userRole !== 'admin') return;
              actionsRef.current?.onCommitClassTeacherRemark(student.id, val, selectedExam);
            }}
            presetScope="class_teacher"
            customPresets={customRemarkPresets}
            currentUserId={currentUserId}
            isAdmin={userRole === 'admin'}
            onSavePreset={(input) =>
              actionsRef.current ? actionsRef.current.onSavePreset(input) : Promise.resolve(false)
            }
            onDeletePreset={(id) =>
              actionsRef.current ? actionsRef.current.onDeletePreset(id) : Promise.resolve(false)
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                actionsRef.current?.focusRemarkCell(`rem-ct-${rowIdx + 1}`, rowIdx + 1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (rowIdx > 0) {
                  actionsRef.current?.focusRemarkCell(`rem-ct-${rowIdx - 1}`, rowIdx - 1);
                }
              }
            }}
            className="flex-1 min-w-0 h-10 px-3 text-left text-xs text-slate-900 placeholder-slate-300 bg-transparent focus:outline-none"
          />
        </div>
      </td>
    </tr>
  );
});

interface RemarksSubjectRowProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  selectedRemarkScope: string;
  subjectMaxMarks: number;
  isSelectedForReport: boolean;
  isCurrentExamEditable: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  currentUserId: string;
  customRemarkPresets: CustomRemarkPreset[];
  actionsRef: React.RefObject<RemarksRowActions>;
}

const RemarksSubjectRow = React.memo(function RemarksSubjectRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  selectedRemarkScope,
  subjectMaxMarks,
  isSelectedForReport,
  isCurrentExamEditable,
  userRole,
  teacherProfile,
  currentUserId,
  customRemarkPresets,
  actionsRef,
}: RemarksSubjectRowProps) {
  const markVal = student.marks[selectedRemarkScope];
  const numMark = typeof markVal === 'number' ? markVal : 0;
  const subGrade =
    markVal === 'AB'
      ? 'E2'
      : markVal !== null && markVal !== undefined
      ? computeGrade((numMark / subjectMaxMarks) * 100)
      : '-';
  const subCellKey = `rem-sub-${rowIdx}-${selectedRemarkScope}`;
  const canEdit =
    isCurrentExamEditable &&
    canUserEditSubjectInClass(student.section, selectedRemarkScope, userRole, teacherProfile);

  return (
    <tr
      onClick={() => actionsRef.current?.selectStudent(student.id)}
      className={`group/row transition-colors h-10 min-h-10 max-h-10 ${
        isSelectedForReport
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 select-none cursor-default ${
          isSelectedForReport
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 ${
          isSelectedForReport
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            actionsRef.current?.openReportCard(student.id);
          }}
          className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate w-full cursor-pointer"
        >
          <span className="truncate">{student.name}</span>
          {selectedClass === 'all' && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
              {student.section}
            </span>
          )}
        </button>
      </td>
      <td className="w-[80px] min-w-[80px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-slate-50/60 select-none cursor-default">
        {markVal === null || markVal === undefined ? '-' : markVal}
      </td>
      <td className="w-[65px] min-w-[65px] h-10 p-0 text-center font-mono tabular-nums text-xs font-bold border-b border-l border-slate-200 bg-slate-50/60 select-none cursor-default">
        {subGrade}
      </td>
      <td className="h-10 p-0 border-b border-l border-slate-200 bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:z-10">
        <div className="flex items-center h-10 w-full">
          <RemarkCellInput
            key={`${student.id}-${selectedExam}-sub-${selectedRemarkScope}`}
            inputRef={(el) => {
              if (actionsRef.current) {
                actionsRef.current.remarkInputRefs.current[subCellKey] = el;
              }
            }}
            readOnly={!canEdit}
            ariaLabel={`${selectedRemarkScope} Teacher Remark for ${student.name}`}
            value={student.subjectRemarks?.[selectedRemarkScope] ?? ''}
            placeholder={canEdit ? `Enter ${selectedRemarkScope} remark...` : 'View-only'}
            onFocus={(e) => actionsRef.current?.onFocusCell(student.id, e.currentTarget)}
            onCommit={(val) => {
              if (!canEdit) return;
              actionsRef.current?.onCommitSubjectRemark(
                student.id,
                val,
                selectedRemarkScope,
                selectedExam
              );
            }}
            presetScope="subject"
            presetSubject={selectedRemarkScope}
            customPresets={customRemarkPresets}
            currentUserId={currentUserId}
            isAdmin={userRole === 'admin'}
            onSavePreset={(input) =>
              actionsRef.current ? actionsRef.current.onSavePreset(input) : Promise.resolve(false)
            }
            onDeletePreset={(id) =>
              actionsRef.current ? actionsRef.current.onDeletePreset(id) : Promise.resolve(false)
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                actionsRef.current?.focusRemarkCell(
                  `rem-sub-${rowIdx + 1}-${selectedRemarkScope}`,
                  rowIdx + 1
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (rowIdx > 0) {
                  actionsRef.current?.focusRemarkCell(
                    `rem-sub-${rowIdx - 1}-${selectedRemarkScope}`,
                    rowIdx - 1
                  );
                }
              }
            }}
            className="flex-1 min-w-0 h-10 px-3 text-left text-xs text-slate-900 placeholder-slate-300 bg-transparent focus:outline-none"
          />
        </div>
      </td>
    </tr>
  );
});

interface RemarksAllLedgerRowProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  activeSubjects: SubjectConfig[];
  isSelectedForReport: boolean;
  isCurrentExamEditable: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  currentUserId: string;
  customRemarkPresets: CustomRemarkPreset[];
  actionsRef: React.RefObject<RemarksRowActions>;
}

const RemarksAllLedgerRow = React.memo(function RemarksAllLedgerRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  activeSubjects,
  isSelectedForReport,
  isCurrentExamEditable,
  userRole,
  teacherProfile,
  currentUserId,
  customRemarkPresets,
  actionsRef,
}: RemarksAllLedgerRowProps) {
  const ctCellKey = `rem-all-ct-${rowIdx}`;

  return (
    <tr
      onClick={() => actionsRef.current?.selectStudent(student.id)}
      className={`group/row transition-colors h-10 min-h-10 max-h-10 ${
        isSelectedForReport
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 select-none cursor-default ${
          isSelectedForReport
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 ${
          isSelectedForReport
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            actionsRef.current?.openReportCard(student.id);
          }}
          className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate w-full cursor-pointer"
        >
          <span className="truncate">{student.name}</span>
          {selectedClass === 'all' && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
              {student.section}
            </span>
          )}
        </button>
      </td>

      {/* Class Teacher Remark Cell */}
      <td className="min-w-[340px] h-10 p-0 border-b border-l border-slate-200 bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:z-10">
        <RemarkCellInput
          key={`${student.id}-${selectedExam}-all-ct`}
          inputRef={(el) => {
            if (actionsRef.current) {
              actionsRef.current.remarkInputRefs.current[ctCellKey] = el;
            }
          }}
          readOnly={userRole !== 'admin'}
          ariaLabel={`Class Teacher Remark for ${student.name}`}
          value={student.customRemarks || ''}
          placeholder={userRole === 'admin' ? 'Class teacher remark...' : 'View-only'}
          onFocus={(e) => actionsRef.current?.onFocusCell(student.id, e.currentTarget)}
          onCommit={(val) => {
            if (userRole !== 'admin') return;
            actionsRef.current?.onCommitClassTeacherRemark(student.id, val, selectedExam);
          }}
          presetScope="class_teacher"
          customPresets={customRemarkPresets}
          currentUserId={currentUserId}
          isAdmin={userRole === 'admin'}
          onSavePreset={(input) =>
            actionsRef.current ? actionsRef.current.onSavePreset(input) : Promise.resolve(false)
          }
          onDeletePreset={(id) =>
            actionsRef.current ? actionsRef.current.onDeletePreset(id) : Promise.resolve(false)
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault();
              actionsRef.current?.focusRemarkCell(`rem-all-ct-${rowIdx + 1}`, rowIdx + 1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (rowIdx > 0) {
                actionsRef.current?.focusRemarkCell(`rem-all-ct-${rowIdx - 1}`, rowIdx - 1);
              }
            } else if (
              e.key === 'ArrowRight' &&
              e.currentTarget.selectionStart === e.currentTarget.value.length &&
              activeSubjects[0]
            ) {
              e.preventDefault();
              actionsRef.current?.focusRemarkCell(`rem-all-${rowIdx}-${activeSubjects[0].name}`);
            }
          }}
          className="w-full h-10 px-2.5 text-left text-xs text-slate-900 placeholder-slate-300 bg-transparent focus:outline-none"
        />
      </td>

      {/* Subject Teacher Remark Cells */}
      {activeSubjects.map((sub, subIdx) => {
        const subKey = `rem-all-${rowIdx}-${sub.name}`;
        const markVal = student.marks[sub.name];
        const canEditSubRem =
          isCurrentExamEditable &&
          canUserEditSubjectInClass(student.section, sub.name, userRole, teacherProfile);

        return (
          <td
            key={sub.name}
            className="min-w-[310px] h-10 p-0 border-b border-l border-slate-200 bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:z-10"
          >
            <div className="flex items-center h-10 w-full">
              <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-semibold text-slate-600 shrink-0 select-none">
                {markVal ?? '-'}
              </span>
              <RemarkCellInput
                key={`${student.id}-${selectedExam}-all-${sub.name}`}
                inputRef={(el) => {
                  if (actionsRef.current) {
                    actionsRef.current.remarkInputRefs.current[subKey] = el;
                  }
                }}
                readOnly={!canEditSubRem}
                ariaLabel={`${sub.name} Teacher Remark for ${student.name}`}
                value={student.subjectRemarks?.[sub.name] ?? ''}
                placeholder={
                  canEditSubRem ? `${getSubjectHeaderLabel(sub.name)} remark...` : 'View-only'
                }
                onFocus={(e) => actionsRef.current?.onFocusCell(student.id, e.currentTarget)}
                onCommit={(val) => {
                  if (!canEditSubRem) return;
                  actionsRef.current?.onCommitSubjectRemark(
                    student.id,
                    val,
                    sub.name,
                    selectedExam
                  );
                }}
                presetScope="subject"
                presetSubject={sub.name}
                customPresets={customRemarkPresets}
                currentUserId={currentUserId}
                isAdmin={userRole === 'admin'}
                onSavePreset={(input) =>
                  actionsRef.current
                    ? actionsRef.current.onSavePreset(input)
                    : Promise.resolve(false)
                }
                onDeletePreset={(id) =>
                  actionsRef.current
                    ? actionsRef.current.onDeletePreset(id)
                    : Promise.resolve(false)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    actionsRef.current?.focusRemarkCell(
                      `rem-all-${rowIdx + 1}-${sub.name}`,
                      rowIdx + 1
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (rowIdx > 0) {
                      actionsRef.current?.focusRemarkCell(
                        `rem-all-${rowIdx - 1}-${sub.name}`,
                        rowIdx - 1
                      );
                    }
                  } else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) {
                    e.preventDefault();
                    const leftKey =
                      subIdx === 0
                        ? `rem-all-ct-${rowIdx}`
                        : `rem-all-${rowIdx}-${activeSubjects[subIdx - 1].name}`;
                    actionsRef.current?.focusRemarkCell(leftKey);
                  } else if (
                    e.key === 'ArrowRight' &&
                    e.currentTarget.selectionStart === e.currentTarget.value.length &&
                    subIdx < activeSubjects.length - 1
                  ) {
                    e.preventDefault();
                    actionsRef.current?.focusRemarkCell(
                      `rem-all-${rowIdx}-${activeSubjects[subIdx + 1].name}`
                    );
                  }
                }}
                className="flex-1 h-10 px-2 text-left text-xs text-slate-900 placeholder-slate-300 bg-transparent focus:outline-none"
              />
            </div>
          </td>
        );
      })}
    </tr>
  );
});

interface RemarksCoScholasticLedgerRowProps {
  student: StudentReportRow;
  rowIdx: number;
  selectedExam: string;
  selectedClass: string;
  items: readonly SaCoScholasticIndicatorItem[];
  isSelectedForReport: boolean;
  isCurrentExamEditable: boolean;
  isSpecialistTeacher: boolean;
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  currentUserId: string;
  customRemarkPresets: CustomRemarkPreset[];
  actionsRef: React.RefObject<RemarksRowActions>;
}

const RemarksCoScholasticLedgerRow = React.memo(function RemarksCoScholasticLedgerRow({
  student,
  rowIdx,
  selectedExam,
  selectedClass,
  items,
  isSelectedForReport,
  isCurrentExamEditable,
  isSpecialistTeacher,
  userRole,
  teacherProfile,
  currentUserId,
  customRemarkPresets,
  actionsRef,
}: RemarksCoScholasticLedgerRowProps) {
  return (
    <tr
      onClick={() => actionsRef.current?.selectStudent(student.id)}
      className={`group/row transition-colors h-10 min-h-10 max-h-10 ${
        isSelectedForReport
          ? 'bg-blue-50/70 text-slate-900'
          : 'hover:bg-slate-100/70 text-slate-800'
      }`}
    >
      <td
        className={`sticky left-0 z-10 h-10 p-0 text-center font-mono text-xs text-slate-700 w-[44px] min-w-[44px] max-w-[44px] sm:w-12 sm:min-w-[48px] sm:max-w-[48px] border-b border-r border-slate-200 select-none cursor-default ${
          isSelectedForReport
            ? 'bg-blue-100 font-bold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {student.rollNo}
      </td>
      <td
        className={`sticky left-[44px] sm:left-[48px] z-10 h-10 px-2 sm:px-3 w-[148px] min-w-[148px] max-w-[156px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[210px] border-b border-r border-slate-200 ${
          isSelectedForReport
            ? 'bg-blue-100 font-semibold text-blue-950'
            : 'bg-white group-hover/row:bg-slate-100'
        }`}
      >
        {isSpecialistTeacher ? (
          <div className="font-medium text-slate-900 text-left flex items-center gap-1 truncate w-full">
            <span className="truncate">{student.name}</span>
            {selectedClass === 'all' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                {student.section}
              </span>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              actionsRef.current?.openReportCard(student.id);
            }}
            className="font-medium text-slate-900 hover:text-blue-600 transition-colors text-left flex items-center gap-1 truncate w-full cursor-pointer"
          >
            <span className="truncate">{student.name}</span>
            {selectedClass === 'all' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                {student.section}
              </span>
            )}
          </button>
        )}
      </td>

      {items.map((item, colIdx) => {
        const cellKey = `rem-cs-${rowIdx}-${item.key}`;
        const defaultOptions = getSaIndicatorOptions(item.key).map((o) => o.text);
        const canEditCell =
          userRole === 'admin' ||
          (isCurrentExamEditable &&
            canUserEditCoScholasticKey(student.section, item.key, userRole, teacherProfile));
        return (
          <td
            key={item.key}
            className="min-w-[310px] h-10 p-0 border-b border-l border-slate-200 bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:z-10"
          >
            <div className="flex items-center h-10 w-full">
              <RemarkCellInput
                key={`${student.id}-${selectedExam}-cs-${item.key}`}
                inputRef={(el) => {
                  if (actionsRef.current) {
                    actionsRef.current.remarkInputRefs.current[cellKey] = el;
                  }
                }}
                readOnly={!canEditCell}
                ariaLabel={`${item.label} for ${student.name}`}
                value={student.coScholastic?.[item.key] ?? ''}
                placeholder={
                  canEditCell ? `Enter ${item.label.toLowerCase()}...` : 'View-only'
                }
                onFocus={(e) => actionsRef.current?.onFocusCell(student.id, e.currentTarget)}
                onCommit={(val) => {
                  if (!canEditCell) return;
                  actionsRef.current?.onCommitCoScholastic?.(
                    student.id,
                    item.key,
                    val,
                    selectedExam
                  );
                }}
                presetScope="subject"
                presetSubject={item.label}
                customPresets={customRemarkPresets}
                defaultPresetsOverride={defaultOptions}
                currentUserId={currentUserId}
                isAdmin={userRole === 'admin'}
                onSavePreset={(input) =>
                  actionsRef.current
                    ? actionsRef.current.onSavePreset(input)
                    : Promise.resolve(false)
                }
                onDeletePreset={(id) =>
                  actionsRef.current
                    ? actionsRef.current.onDeletePreset(id)
                    : Promise.resolve(false)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    actionsRef.current?.focusRemarkCell(
                      `rem-cs-${rowIdx + 1}-${item.key}`,
                      rowIdx + 1
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (rowIdx > 0) {
                      actionsRef.current?.focusRemarkCell(
                        `rem-cs-${rowIdx - 1}-${item.key}`,
                        rowIdx - 1
                      );
                    }
                  } else if (
                    e.key === 'ArrowLeft' &&
                    e.currentTarget.selectionStart === 0 &&
                    colIdx > 0
                  ) {
                    e.preventDefault();
                    actionsRef.current?.focusRemarkCell(
                      `rem-cs-${rowIdx}-${items[colIdx - 1].key}`
                    );
                  } else if (
                    e.key === 'ArrowRight' &&
                    e.currentTarget.selectionStart === e.currentTarget.value.length &&
                    colIdx < items.length - 1
                  ) {
                    e.preventDefault();
                    actionsRef.current?.focusRemarkCell(
                      `rem-cs-${rowIdx}-${items[colIdx + 1].key}`
                    );
                  }
                }}
                className="flex-1 min-w-0 h-10 px-2.5 text-left text-xs text-slate-900 placeholder-slate-400 bg-transparent focus:outline-none"
              />
            </div>
          </td>
        );
      })}
    </tr>
  );
});

// ============================================================================
// MAIN LAZY-LOADED REMARKS TAB PANEL
// ============================================================================

export interface RemarksTabPanelProps {
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  isSpecialistTeacher?: boolean;
  isCurrentExamEditable: boolean;
  selectedExam: string;
  liveExamId: string;
  liveCoScholasticExamIds?: string[];
  examConfigs: Record<string, ExamConfig>;
  visibleExamConfigs: ExamConfig[];
  selectedClass: string;
  visibleClassSections: string[];
  classCounts: Record<string, number>;
  classes: ClassDefinition[];
  studentsTotalCount: number;
  selectedRemarkScope: string;
  isClassTeacherOfSelectedClass: boolean;
  activeSubjects: SubjectConfig[];
  editableSubjectsInSelectedClass: SubjectConfig[];
  searchQuery: string;
  processedStudents: StudentReportRow[];
  paginatedStudents: StudentReportRow[];
  computedResults: ComputedStudentResult[];
  computedResultsMap: Map<string, ComputedStudentResult>;
  selectedStudentId: string;
  pageSize: number | 'all';
  currentPage: number;
  totalPages: number;
  isHeaderDragging: boolean;
  isRemarkPresetsModalOpen: boolean;
  customRemarkPresets: CustomRemarkPreset[];
  remarksScrollContainerRef: React.RefObject<HTMLDivElement | null>;
  remarkInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  getClassGradeLabel: (cls: string) => string;
  getTeacherVisibleSubjectsForExamAndSection: (examId: string, section: string) => string[];
  onSelectClass: (val: string) => void;
  onSelectExam: (val: string) => void;
  onSelectRemarkScope: (val: string) => void;
  onSearchChange: (val: string) => void;
  onToggleSort: (field: string) => void;
  onHeaderDragStart: (e: React.MouseEvent<HTMLTableSectionElement>, container: HTMLDivElement | null) => void;
  onSelectStudent: (studentId: string) => void;
  onOpenReportCard: (studentId: string) => void;
  onEnsureCellVisible: (el: HTMLElement | null) => void;
  onCommitRemarkEdit: (
    studentId: string,
    val: string,
    subjectName?: string,
    targetExamId?: string
  ) => void;
  onCommitCoScholasticEdit?: (
    studentId: string,
    key: SaCoScholasticIndicatorKey,
    val: string,
    targetExamId?: string
  ) => void;
  onSetRemarkPresetsModalOpen: (open: boolean) => void;
  onSaveRemarkPreset: (input: {
    scope: RemarkPresetScope;
    subject: string | null;
    text: string;
  }) => Promise<boolean>;
  onDeleteRemarkPreset: (id: string) => Promise<boolean>;
  onSetPageSize: (sz: number | 'all') => void;
  onSetCurrentPage: (updater: number | ((p: number) => number)) => void;
}

export default function RemarksTabPanel({
  userRole,
  teacherProfile,
  isSpecialistTeacher,
  isCurrentExamEditable,
  selectedExam,
  liveExamId,
  liveCoScholasticExamIds,
  examConfigs,
  visibleExamConfigs,
  selectedClass,
  visibleClassSections,
  classCounts,
  classes,
  studentsTotalCount,
  selectedRemarkScope,
  isClassTeacherOfSelectedClass,
  activeSubjects,
  editableSubjectsInSelectedClass,
  searchQuery,
  processedStudents,
  paginatedStudents,
  computedResults,
  computedResultsMap,
  selectedStudentId,
  pageSize,
  currentPage,
  totalPages,
  isHeaderDragging,
  isRemarkPresetsModalOpen,
  customRemarkPresets,
  remarksScrollContainerRef,
  remarkInputRefs,
  getClassGradeLabel,
  getTeacherVisibleSubjectsForExamAndSection,
  onSelectClass,
  onSelectExam,
  onSelectRemarkScope,
  onSearchChange,
  onToggleSort,
  onHeaderDragStart,
  onSelectStudent,
  onOpenReportCard,
  onEnsureCellVisible,
  onCommitRemarkEdit,
  onCommitCoScholasticEdit,
  onSetRemarkPresetsModalOpen,
  onSaveRemarkPreset,
  onDeleteRemarkPreset,
  onSetPageSize,
  onSetCurrentPage,
}: RemarksTabPanelProps) {
  const currentUserId = userRole === 'admin' ? 'admin' : teacherProfile?.username || '';
  const isSpecialist = Boolean(
    isSpecialistTeacher || (userRole === 'teacher' && isCoScholasticSpecialist(teacherProfile))
  );
  const effectiveRemarkScope = isSpecialist ? 'co_scholastic_assigned' : selectedRemarkScope;
  const coScholasticScopeItems = getCoScholasticItemsForScope(
    effectiveRemarkScope,
    userRole,
    teacherProfile
  );
  const liveSaExamIds = resolveLiveCoScholasticExamIds({
    liveCoScholasticExamIds,
    liveExamId,
    examConfigs,
  });
  const firstLiveSaExamId = liveSaExamIds[0] || '';

  const remarksVirtualizer = useTableVirtualizer({
    containerRef: remarksScrollContainerRef,
    count: paginatedStudents.length,
    rowHeight: 40,
    overscan: 12,
    threshold: 55,
    headerHeight: 44,
    resetKey: `${selectedClass}:${selectedExam}:${selectedRemarkScope}:${currentPage}:${pageSize}`,
  });

  const actionsRef = useRef<RemarksRowActions>(null!);
  actionsRef.current = {
    remarkInputRefs,
    selectStudent: onSelectStudent,
    openReportCard: onOpenReportCard,
    onFocusCell: (studentId, el) => {
      onSelectStudent(studentId);
      onEnsureCellVisible(el);
    },
    onCommitClassTeacherRemark: (studentId, val, examId) =>
      onCommitRemarkEdit(studentId, val, undefined, examId),
    onCommitSubjectRemark: (studentId, val, subjectName, examId) =>
      onCommitRemarkEdit(studentId, val, subjectName, examId),
    onCommitCoScholastic: (studentId, key, val, examId) =>
      onCommitCoScholasticEdit?.(studentId, key, val, examId),
    onSavePreset: onSaveRemarkPreset,
    onDeletePreset: onDeleteRemarkPreset,
    focusRemarkCell: (cellKey, targetRowIdx) => {
      const tryFocus = () => {
        const el = remarkInputRefs.current[cellKey];
        if (el) {
          el.focus({ preventScroll: true });
          onEnsureCellVisible(el);
          return true;
        }
        return false;
      };
      if (
        !tryFocus() &&
        remarksVirtualizer.isVirtualized &&
        targetRowIdx !== undefined &&
        targetRowIdx >= 0 &&
        targetRowIdx < paginatedStudents.length
      ) {
        remarksVirtualizer.scrollToIndex(targetRowIdx);
        window.requestAnimationFrame(() => {
          tryFocus();
        });
      }
    },
  };

  const visibleSlice = paginatedStudents.slice(
    remarksVirtualizer.startIndex,
    remarksVirtualizer.endIndex + 1
  );

  const selectedSubjectMaxMarks =
    activeSubjects.find((s) => s.name === selectedRemarkScope)?.maxMarks || 100;

  return (
    <div className="erp-view-enter flex-1 flex flex-col gap-3 sm:gap-4">
      {/* Page Header Strip */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900 truncate">
            {isSpecialist ? 'Page 3 Co-Scholastic Remarks' : 'Teacher Remarks'}
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 mt-0.5 font-normal">
            {isSpecialist
              ? 'Fill Page 3 report card remarks across all classes for Live SA exams.'
              : 'Type or pick a saved preset from any remark or Co-Scholastic cell. Updates appear immediately on report cards.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSetRemarkPresetsModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200/85 rounded-xl hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>
              Remark Presets
              {customRemarkPresets.length > 0 && (
                <span className="text-slate-400 font-medium tabular-nums">
                  {' '}
                  · {customRemarkPresets.length}
                </span>
              )}
            </span>
          </button>
        </div>
      </div>

      {userRole === 'teacher' && !isCurrentExamEditable && (
        <div
          data-testid="teacher-readonly-remarks-banner"
          className="bg-amber-50/95 border border-amber-200/90 rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            {isSpecialist ? (
              <span>
                <strong className="font-semibold">View Only ({selectedExam})</strong> —{' '}
                {liveSaExamIds.length > 0
                  ? `Specialists can edit Page 3 remarks only in Live SA exams (${liveSaExamIds.join(', ')}).`
                  : 'No SA exam is currently marked Live by Admin for Page 3 specialist remarks.'}
              </span>
            ) : (
              <span>
                <strong className="font-semibold">Archived Exam ({selectedExam}) · View Only</strong>{' '}
                — Teachers can only enter or edit remarks for the Live Exam ({liveExamId}).
              </span>
            )}
          </div>
          {isSpecialist
            ? firstLiveSaExamId &&
              firstLiveSaExamId !== selectedExam &&
              examConfigs[firstLiveSaExamId] && (
                <button
                  type="button"
                  onClick={() => onSelectExam(firstLiveSaExamId)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-950 bg-amber-200/80 hover:bg-amber-300/80 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span>Switch to Live SA Exam ({firstLiveSaExamId})</span>
                </button>
              )
            : liveExamId &&
              liveExamId !== selectedExam &&
              examConfigs[liveExamId] && (
                <button
                  type="button"
                  onClick={() => onSelectExam(liveExamId)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-950 bg-amber-200/80 hover:bg-amber-300/80 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span>Switch to Live Exam ({liveExamId})</span>
                </button>
              )}
        </div>
      )}

      {/* Unified Control Bar (Identical styling to Marks Entry) */}
      <div className="bg-white border border-slate-200/85 rounded-2xl p-2.5 sm:p-3 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-2.5 relative z-30">
        <div className="grid grid-cols-[1.25fr_1fr] sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
          {/* 1. Class Dropdown */}
          <div className="min-w-0">
            <CustomSelect
              id="remarks-class-select"
              fullWidth
              icon={<Layers className="w-3.5 h-3.5 text-slate-400" />}
              value={selectedClass}
              onChange={(val) => {
                onSelectClass(val);
                if (isSpecialist) {
                  return;
                }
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
                    selectedRemarkScope.toLowerCase() === 'computer science' ||
                    selectedRemarkScope.toLowerCase() === 'cs'
                  ) {
                    onSelectRemarkScope('all');
                  }
                }
              }}
              options={[
                ...(userRole === 'admin' || isSpecialist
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
              id="remarks-exam-select"
              fullWidth
              icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
              value={selectedExam}
              onChange={onSelectExam}
              options={visibleExamConfigs.map((ex) => ({
                value: ex.id,
                label: (isSpecialist ? liveSaExamIds.includes(ex.id) : ex.id === liveExamId)
                  ? `${ex.code || ex.id} · Live`
                  : ex.code || ex.id,
              }))}
            />
          </div>

          {/* 3. Subject / Remark Scope Dropdown */}
          <div className="col-span-2 sm:col-span-1 min-w-0">
            <CustomSelect
              id="remarks-scope-select"
              fullWidth
              icon={<Award className="w-3.5 h-3.5 text-slate-400" />}
              value={effectiveRemarkScope}
              onChange={onSelectRemarkScope}
              options={
                isSpecialist
                  ? [
                      {
                        value: 'co_scholastic_assigned',
                        label: `Assigned Page 3 Items (${coScholasticScopeItems?.length ?? 0})`,
                      },
                    ]
                  : [
                      ...(userRole === 'admin' || isClassTeacherOfSelectedClass
                        ? [
                            { value: 'all', label: 'All Remarks' },
                            { value: 'class_teacher', label: 'Class Teacher Remarks' },
                          ]
                        : []),
                      ...activeSubjects.map((sub) => ({
                        value: sub.name,
                        label: sub.name,
                      })),
                      ...(userRole === 'admin' || isClassTeacherOfSelectedClass
                        ? [
                            {
                              value: 'co_scholastic_all',
                              label: 'All Co-Scholastic (15)',
                            },
                            {
                              value: 'co_scholastic_life_skills',
                              label: 'Life Skills (3)',
                            },
                            {
                              value: 'co_scholastic_attitudes',
                              label: 'Attitudes & Values (7)',
                            },
                            {
                              value: 'co_scholastic_activities',
                              label: 'Part 3 Activities (3)',
                            },
                            {
                              value: 'co_scholastic_health_pe',
                              label: 'Sports & Yoga (2)',
                            },
                          ]
                        : []),
                    ]
              }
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
            className="w-full pl-8 pr-7 py-2 sm:py-1.5 text-xs bg-slate-50/70 border border-slate-200/90 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-all"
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

      {/* Remarks Spreadsheet Card with Sticky Headers & Smooth Horizontal Scroll */}
      <div className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col overflow-hidden relative isolate z-10">
        <div
          ref={remarksScrollContainerRef}
          className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-276px)] min-h-[360px] excel-grid-container relative w-full"
        >
          {!isSpecialist && effectiveRemarkScope === 'class_teacher' ? (
            /* CLASS TEACHER REMARKS ONLY VIEW */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, remarksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={
                  isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'
                }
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
                  <th
                    onClick={() => onToggleSort('total')}
                    className="py-2 px-2 text-center w-[75px] min-w-[75px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors"
                  >
                    <div className="text-center font-bold text-slate-800">Total</div>
                    <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                      {(processedStudents[0]
                        ? computedResultsMap.get(processedStudents[0].id)?.totalMax
                        : computedResults[0]?.totalMax) ??
                        activeSubjects.reduce((sum, s) => sum + (s.maxMarks || 0), 0)}
                    </div>
                  </th>
                  <th
                    onClick={() => onToggleSort('percentage')}
                    className="py-2 px-2 text-center w-[75px] min-w-[75px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors"
                  >
                    <div className="text-center font-bold text-slate-800">Pct (%)</div>
                  </th>
                  <th className="py-2 px-2 text-center w-[65px] min-w-[65px] bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">Grade</div>
                  </th>
                  <th className="py-2.5 px-3 text-center w-full min-w-[420px] bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">
                      Class Teacher Remark
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {remarksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={6}
                          style={{
                            height: remarksVirtualizer.topSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                    {visibleSlice.map((student, sliceIdx) => {
                      const rowIdx = remarksVirtualizer.startIndex + sliceIdx;
                      const result = computedResultsMap.get(student.id);
                      return (
                        <RemarksClassTeacherRow
                          key={student.id}
                          student={student}
                          rowIdx={rowIdx}
                          selectedExam={selectedExam}
                          selectedClass={selectedClass}
                          isSelectedForReport={student.id === selectedStudentId}
                          userRole={userRole}
                          currentUserId={currentUserId}
                          customRemarkPresets={customRemarkPresets}
                          resultTotalObtained={result ? result.totalObtained : null}
                          resultTotalMax={result ? result.totalMax : null}
                          resultPercentage={result ? result.percentage : null}
                          resultGrade={result ? result.grade : null}
                          actionsRef={actionsRef}
                        />
                      );
                    })}
                    {remarksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={6}
                          style={{
                            height: remarksVirtualizer.bottomSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          ) : coScholasticScopeItems ? (
            /* SA PAGE 3 CO-SCHOLASTIC INDICATORS LEDGER (Same Remarks-style cells & presets) */
            <table
              data-testid="remarks-page3-coscholastic-table"
              className="w-full text-center text-xs border-separate border-spacing-0"
            >
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, remarksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={
                  isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'
                }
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
                  {coScholasticScopeItems.map((item) => (
                    <th
                      key={item.key}
                      className="py-2.5 px-3 text-center min-w-[310px] bg-slate-50 border-b border-l border-slate-200"
                    >
                      <div className="text-center font-bold text-slate-800">
                        {item.sno ? `${item.sno} ` : ''}
                        {item.label}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coScholasticScopeItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2}
                      className="py-12 px-4 text-center text-slate-500 text-sm border-b border-slate-100"
                    >
                      No Page 3 Co-Scholastic items are assigned to your account yet. Please ask Admin to assign your Page 3 items in Settings.
                    </td>
                  </tr>
                ) : paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={coScholasticScopeItems.length + 2}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {remarksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={coScholasticScopeItems.length + 2}
                          style={{
                            height: remarksVirtualizer.topSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                    {visibleSlice.map((student, sliceIdx) => {
                      const rowIdx = remarksVirtualizer.startIndex + sliceIdx;
                      return (
                        <RemarksCoScholasticLedgerRow
                          key={student.id}
                          student={student}
                          rowIdx={rowIdx}
                          selectedExam={selectedExam}
                          selectedClass={selectedClass}
                          items={coScholasticScopeItems}
                          isSelectedForReport={student.id === selectedStudentId}
                          isCurrentExamEditable={isCurrentExamEditable}
                          isSpecialistTeacher={isSpecialist}
                          userRole={userRole}
                          teacherProfile={teacherProfile}
                          currentUserId={currentUserId}
                          customRemarkPresets={customRemarkPresets}
                          actionsRef={actionsRef}
                        />
                      );
                    })}
                    {remarksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={coScholasticScopeItems.length + 2}
                          style={{
                            height: remarksVirtualizer.bottomSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          ) : !isSpecialist && effectiveRemarkScope !== 'all' ? (
            /* SINGLE SUBJECT TEACHER REMARKS VIEW */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, remarksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={
                  isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'
                }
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
                  <th
                    onClick={() => onToggleSort(selectedRemarkScope)}
                    className="py-2 px-2 text-center w-[80px] min-w-[80px] bg-slate-50 border-b border-l border-slate-200 hover:bg-slate-100 transition-colors"
                  >
                    <div className="text-center font-bold text-slate-800">
                      {getSubjectHeaderLabel(selectedRemarkScope)}
                    </div>
                    <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                      {selectedSubjectMaxMarks}
                    </div>
                  </th>
                  <th className="py-2 px-2 text-center w-[65px] min-w-[65px] bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">Grade</div>
                  </th>
                  <th className="py-2.5 px-3 text-center w-full bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">
                      {getSubjectHeaderLabel(selectedRemarkScope)} Remark
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {remarksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={5}
                          style={{
                            height: remarksVirtualizer.topSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                    {visibleSlice.map((student, sliceIdx) => {
                      const rowIdx = remarksVirtualizer.startIndex + sliceIdx;
                      return (
                        <RemarksSubjectRow
                          key={student.id}
                          student={student}
                          rowIdx={rowIdx}
                          selectedExam={selectedExam}
                          selectedClass={selectedClass}
                          selectedRemarkScope={selectedRemarkScope}
                          subjectMaxMarks={selectedSubjectMaxMarks}
                          isSelectedForReport={student.id === selectedStudentId}
                          isCurrentExamEditable={isCurrentExamEditable}
                          userRole={userRole}
                          teacherProfile={teacherProfile}
                          currentUserId={currentUserId}
                          customRemarkPresets={customRemarkPresets}
                          actionsRef={actionsRef}
                        />
                      );
                    })}
                    {remarksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={5}
                          style={{
                            height: remarksVirtualizer.bottomSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          ) : (
            /* ALL REMARKS CONSOLIDATED LEDGER (Class Teacher + All Subjects) */
            <table className="w-full text-center text-xs border-separate border-spacing-0">
              <thead
                onMouseDown={(e) => onHeaderDragStart(e, remarksScrollContainerRef.current)}
                title="Click and drag header to scroll horizontally"
                className={
                  isHeaderDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none'
                }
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
                  <th className="py-2.5 px-3 text-center min-w-[340px] bg-slate-50 border-b border-l border-slate-200">
                    <div className="text-center font-bold text-slate-800">
                      Class Teacher Remark
                    </div>
                  </th>
                  {activeSubjects.map((sub) => (
                    <th
                      key={sub.name}
                      className="py-2.5 px-3 text-center min-w-[310px] bg-slate-50 border-b border-l border-slate-200"
                    >
                      <div className="text-center font-bold text-slate-800">
                        {getSubjectHeaderLabel(sub.name)} Remark
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginatedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeSubjects.length + 3}
                      className="py-12 text-center text-slate-400 text-sm border-b border-slate-100"
                    >
                      No students matching your search criteria.
                    </td>
                  </tr>
                ) : (
                  <>
                    {remarksVirtualizer.topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={activeSubjects.length + 3}
                          style={{
                            height: remarksVirtualizer.topSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                    {visibleSlice.map((student, sliceIdx) => {
                      const rowIdx = remarksVirtualizer.startIndex + sliceIdx;
                      return (
                        <RemarksAllLedgerRow
                          key={student.id}
                          student={student}
                          rowIdx={rowIdx}
                          selectedExam={selectedExam}
                          selectedClass={selectedClass}
                          activeSubjects={activeSubjects}
                          isSelectedForReport={student.id === selectedStudentId}
                          isCurrentExamEditable={isCurrentExamEditable}
                          userRole={userRole}
                          teacherProfile={teacherProfile}
                          currentUserId={currentUserId}
                          customRemarkPresets={customRemarkPresets}
                          actionsRef={actionsRef}
                        />
                      );
                    })}
                    {remarksVirtualizer.bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={activeSubjects.length + 3}
                          style={{
                            height: remarksVirtualizer.bottomSpacerHeight,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          )}
        </div>

        {isRemarkPresetsModalOpen && (
          <RemarkPresetsManagerModal
            isOpen={isRemarkPresetsModalOpen}
            onClose={() => onSetRemarkPresetsModalOpen(false)}
            presets={customRemarkPresets}
            availableSubjects={
              isSpecialist
                ? (coScholasticScopeItems || []).map((item) => item.label)
                : [
                    ...(userRole === 'admin'
                      ? activeSubjects.map((s) => s.name)
                      : (editableSubjectsInSelectedClass.length > 0
                          ? editableSubjectsInSelectedClass
                          : activeSubjects
                        ).map((s) => s.name)),
                    ...(userRole === 'admin' || isClassTeacherOfSelectedClass
                      ? ALL_SA_PAGE3_ITEMS.map((item) => item.label)
                      : []),
                  ]
            }
            defaultSubject={
              coScholasticScopeItems
                ? coScholasticScopeItems[0]?.label || null
                : effectiveRemarkScope !== 'all' && effectiveRemarkScope !== 'class_teacher'
                ? effectiveRemarkScope
                : editableSubjectsInSelectedClass[0]?.name || activeSubjects[0]?.name || null
            }
            canSaveClassTeacherPreset={
              !isSpecialist && (userRole === 'admin' || isClassTeacherOfSelectedClass)
            }
            isAdmin={userRole === 'admin'}
            currentUserId={currentUserId}
            onSavePreset={onSaveRemarkPreset}
            onDeletePreset={onDeleteRemarkPreset}
          />
        )}

        {(processedStudents.length > 50 || pageSize !== 50) && (
          <div className="border-t border-slate-200 bg-slate-50/95 px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700 tabular-nums">
              Showing {paginatedStudents.length} of {processedStudents.length} students
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Rows:</span>
              {([50, 100, 'all'] as const).map((sz) => (
                <button
                  key={String(sz)}
                  type="button"
                  onClick={() => {
                    onSetPageSize(sz);
                    onSetCurrentPage(1);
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
                    onClick={() => onSetCurrentPage((p) => Math.max(1, p - 1))}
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
                    onClick={() => onSetCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
