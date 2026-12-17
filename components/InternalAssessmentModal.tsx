'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import {
  generateDefaultBreakdown,
  getDefaultSubjectComponents,
  InternalComponentConfig,
  StudentReportRow,
  SubjectBreakdown,
} from '@/lib/report-card-types';

const getDefaultClassGradeLabel = (clsName: string): string => {
  if (clsName === 'Sparkle' || clsName === 'Twinkle') return `6 ${clsName}`;
  if (clsName === 'Topaz' || clsName === 'Jade') return `7 ${clsName}`;
  if (clsName === 'Garnet' || clsName === 'Emerald') return `8 ${clsName}`;
  if (clsName === 'Ruby' || clsName === 'Diamond') return `9 ${clsName}`;
  if (clsName.startsWith('Class ')) {
    return clsName.replace('Class ', '');
  }
  return clsName;
};

export interface InternalAssessmentModalProps {
  data: {
    student: StudentReportRow;
    subjectName: string;
  };
  selectedExam: string;
  components?: InternalComponentConfig[];
  onClose: () => void;
  onSave: (studentId: string, subjectName: string, updatedBd: SubjectBreakdown) => void;
}

export default function InternalAssessmentModal({
  data,
  selectedExam,
  components,
  onClose,
  onSave,
}: InternalAssessmentModalProps) {
  const { student, subjectName } = data;
  const activeComponents =
    components && components.length > 0
      ? components
      : getDefaultSubjectComponents(subjectName, selectedExam);
  const totalMaxMarks = activeComponents.reduce((sum, c) => sum + (c.maxMarks || 0), 0);
  const currentBd =
    student.breakdowns?.[subjectName] ||
    generateDefaultBreakdown(student.marks[subjectName], subjectName, student.section);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-xs p-4"
    >
      <div className="erp-menu-enter bg-white border border-slate-200/90 rounded-xl shadow-xl w-full max-w-md overflow-hidden p-5 flex flex-col gap-4 relative">
        <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Internal + Main Exam Breakdown · {selectedExam}
            </div>
            <h3 className="text-base font-semibold text-slate-900 mt-0.5">
              {student.name} · {subjectName}
            </h3>
            <p className="text-xs text-slate-500">
              Roll {student.rollNo} · {getDefaultClassGradeLabel(student.section)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            const parseField = (val: string, max: number): number | 'AB' | null => {
              const t = (val || '').trim();
              if (t === '') return null;
              if (t.toUpperCase() === 'AB' || t.toUpperCase() === 'A') return 'AB';
              const num = parseFloat(t);
              return isNaN(num)
                ? null
                : Math.min(max, Math.max(0, Math.round(num * 100) / 100));
            };
            const updated: SubjectBreakdown = { ...currentBd };
            activeComponents.forEach((comp) => {
              const parsed = parseField(
                (formData.get(comp.key) as string) ?? '',
                comp.maxMarks
              );
              if (parsed === null) {
                delete updated[comp.key];
              } else {
                updated[comp.key] = parsed;
              }
            });
            const hasInternalSubKeys = activeComponents.some((c) =>
              ['penPaper', 'multipleAssessment', 'subjectEnrichment', 'portfolio'].includes(c.key)
            );
            if (hasInternalSubKeys && !activeComponents.some((c) => c.key === 'internalMarks')) {
              const subVals = [
                updated.penPaper,
                updated.multipleAssessment,
                updated.subjectEnrichment,
                updated.portfolio,
              ];
              if (subVals.every((v) => v === undefined || v === null)) {
                delete updated.internalMarks;
              } else if (subVals.every((v) => v === 'AB')) {
                updated.internalMarks = 'AB';
              } else {
                updated.internalMarks =
                  Math.round(
                    subVals.reduce<number>(
                      (sum, v) => sum + (typeof v === 'number' ? v : 0),
                      0
                    ) * 100
                  ) / 100;
              }
            }
            onSave(student.id, subjectName, updated);
          }}
          className="space-y-3.5"
        >
          <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-700">
            <span className="font-medium text-slate-900">
              {subjectName} ({selectedExam}) Blueprint:
            </span>{' '}
            {activeComponents.map((c) => `${c.label} (${c.maxMarks})`).join(' + ')} ={' '}
            <strong className="font-semibold text-slate-900">Total {totalMaxMarks} Marks</strong>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {activeComponents.map((comp) => {
              const rawDefault = currentBd[comp.key];
              const fallbackVal =
                rawDefault !== undefined && rawDefault !== null ? rawDefault : '';
              return (
                <div
                  key={comp.key}
                  className={`space-y-1 ${
                    comp.isMainExam && activeComponents.length % 2 === 1
                      ? 'col-span-2 pt-1 border-t border-slate-100'
                      : ''
                  }`}
                >
                  <label className="font-medium text-slate-700 flex justify-between">
                    <span>
                      {comp.label}
                      {comp.linkedExamId ? ` (Linked: ${comp.linkedExamId})` : ''}
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">
                      Max {comp.maxMarks}
                    </span>
                  </label>
                  <input
                    type="text"
                    name={comp.key}
                    defaultValue={fallbackVal}
                    className={`w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:border-slate-900 bg-white text-xs ${
                      comp.isMainExam ? 'font-semibold text-sm' : ''
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              Save Marks (Total {totalMaxMarks})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
