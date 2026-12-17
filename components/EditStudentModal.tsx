'use client';

import React, { useState } from 'react';
import { Camera, ChevronDown, ChevronRight, RotateCcw, Upload, X } from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import ServerAssetImg from './ServerAssetImg';
import { isSafeDisplayImageUrl } from '@/lib/asset-client';
import { formatAttendanceParts, parseAttendanceParts } from '@/lib/erp-persistence';
import {
  getStudentPtProfile,
  SA_ATTITUDES_VALUES_ITEMS,
  SA_HEALTH_PE_ITEMS,
  SA_LIFE_SKILLS_ITEMS,
  SA_PART3_ACTIVITIES_ITEMS,
  SaCoScholasticIndicatorItem,
  StudentReportRow,
  SVA_SCHOOL_HOUSES,
} from '@/lib/report-card-types';

export interface EditStudentModalProps {
  student: StudentReportRow;
  userRole: 'admin' | 'teacher';
  dynamicClassSections: string[];
  getClassGradeLabel: (cls: string) => string;
  onChange: (next: StudentReportRow) => void;
  onResizePhotoUpload: (file: File) => void;
  onClose: () => void;
  onSave: () => void;
}

export default function EditStudentModal({
  student,
  userRole,
  dynamicClassSections,
  getClassGradeLabel,
  onChange,
  onResizePhotoUpload,
  onClose,
  onSave,
}: EditStudentModalProps) {
  const [showSaIndicators, setShowSaIndicators] = useState(false);

  const saIndicatorGroups: Array<{
    title: string;
    items: readonly SaCoScholasticIndicatorItem[];
  }> = [
    { title: 'Part 2 — A: Life Skills', items: SA_LIFE_SKILLS_ITEMS },
    { title: 'Part 2 — B: Attitudes & Values', items: SA_ATTITUDES_VALUES_ITEMS },
    { title: 'Part 3 — A: Co-Scholastic Activities', items: SA_PART3_ACTIVITIES_ITEMS },
    { title: 'Part 3 — B: Health & Physical Education', items: SA_HEALTH_PE_ITEMS },
  ];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-xs p-4"
    >
      <div
        className={`erp-menu-enter bg-white border border-slate-200/90 rounded-xl shadow-xl w-full ${
          showSaIndicators ? 'max-w-2xl' : 'max-w-md'
        } max-h-[90vh] overflow-y-auto p-4 sm:p-5 flex flex-col gap-3.5 transition-[max-width] duration-150`}
      >
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/80">
          <h3 className="text-sm font-semibold text-slate-900">Edit Student Details</h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="font-medium text-slate-700 block mb-1">Student Name</label>
            <input
              type="text"
              value={student.name}
              onChange={(e) => onChange({ ...student, name: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-medium text-slate-700 block mb-1">Roll No</label>
              <input
                type="text"
                value={student.rollNo}
                onChange={(e) => onChange({ ...student, rollNo: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">Class / Section</label>
              <CustomSelect
                fullWidth
                value={student.section}
                onChange={(val) => onChange({ ...student, section: val })}
                options={(userRole === 'admin' ? dynamicClassSections : [student.section]).map(
                  (cls) => ({
                    value: cls,
                    label: getClassGradeLabel(cls),
                  })
                )}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-medium text-slate-700 block mb-1">DOB</label>
              <input
                type="date"
                value={student.dob || ''}
                onChange={(e) => onChange({ ...student, dob: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">House</label>
              <select
                value={student.house || SVA_SCHOOL_HOUSES[0]}
                onChange={(e) => onChange({ ...student, house: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs bg-white"
              >
                {SVA_SCHOOL_HOUSES.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-medium text-slate-700 block mb-1">Father&apos;s Name</label>
              <input
                type="text"
                value={student.fatherName || ''}
                onChange={(e) => onChange({ ...student, fatherName: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">Mother&apos;s Name</label>
              <input
                type="text"
                value={student.motherName || ''}
                onChange={(e) => onChange({ ...student, motherName: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="font-medium text-slate-700 block mb-1">Height (cm)</label>
              <input
                type="text"
                value={student.height ?? ''}
                onChange={(e) => onChange({ ...student, height: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">Weight (kg)</label>
              <input
                type="text"
                value={student.weight ?? ''}
                onChange={(e) => onChange({ ...student, weight: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">Attendance</label>
              <input
                type="text"
                value={
                  parseAttendanceParts(
                    student.attendance || getStudentPtProfile(student).attendance
                  ).present
                }
                onChange={(e) => {
                  const outOf = parseAttendanceParts(
                    student.attendance || getStudentPtProfile(student).attendance
                  ).outOf;
                  onChange({
                    ...student,
                    attendance: formatAttendanceParts(e.target.value, outOf),
                  });
                }}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-medium text-slate-700 block mb-1">Out Of</label>
              <input
                type="text"
                value={
                  parseAttendanceParts(
                    student.attendance || getStudentPtProfile(student).attendance
                  ).outOf
                }
                onChange={(e) => {
                  const present = parseAttendanceParts(
                    student.attendance || getStudentPtProfile(student).attendance
                  ).present;
                  onChange({
                    ...student,
                    attendance: formatAttendanceParts(present, e.target.value),
                  });
                }}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 text-xs font-mono"
              />
            </div>
          </div>

          {/* Student Passport Photo Upload */}
          <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
            <div className="w-[54px] h-[64px] rounded-md border border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
              {isSafeDisplayImageUrl(student.photoUrl) ? (
                <ServerAssetImg
                  src={student.photoUrl}
                  alt={student.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-5 h-5 text-slate-300" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-800">Passport Photo (Report Card)</div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Auto-fits inside custom Report Card Photo Box on Canvas &amp; PDF.
              </p>
              <div className="flex items-center gap-2 mt-1.5">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>{student.photoUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onResizePhotoUpload(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {student.photoUrl && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...student, photoUrl: '' })}
                    className="px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Co-Scholastic Areas (CBSE 3-Point Scale A-C) */}
          <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg space-y-2">
            <div className="font-semibold text-slate-800">
              Co-Scholastic Areas (CBSE 3-Point Scale)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['workEd', 'Work Education'],
                  ['artEd', 'Art Education'],
                  ['healthPe', 'Health & PE'],
                  ['discipline', 'Discipline'],
                ] as const
              ).map(([fieldKey, label]) => (
                <div key={fieldKey}>
                  <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                    {label}
                  </label>
                  <input
                    type="text"
                    list="sva-coscholastic-grade-options"
                    value={student.coScholastic?.[fieldKey] || ''}
                    placeholder="A / B / C"
                    onChange={(e) =>
                      onChange({
                        ...student,
                        coScholastic: {
                          ...(student.coScholastic || {}),
                          [fieldKey]: e.target.value,
                        },
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-200 bg-white rounded-md text-slate-900 focus:outline-none focus:border-slate-900 text-xs"
                  />
                </div>
              ))}
            </div>
            <datalist id="sva-coscholastic-grade-options">
              <option value="A · Outstanding" />
              <option value="A · Very Good" />
              <option value="A" />
              <option value="B · Good" />
              <option value="B" />
              <option value="C · Fair" />
              <option value="C" />
            </datalist>
          </div>

          {/* SA Report Book Page 3 — Co-Scholastic Descriptive Indicators */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSaIndicators((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {showSaIndicators ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span className="font-semibold text-slate-800">
                  SA Report Book — Page 3 Co-Scholastic Indicators
                </span>
              </div>
              <span className="text-[10.5px] text-slate-500 shrink-0">
                {showSaIndicators ? 'Hide' : 'Customize (15)'}
              </span>
            </button>

            {showSaIndicators && (
              <div className="px-2.5 pb-3 pt-1.5 border-t border-slate-200/80 space-y-3 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500">
                    Leave blank if not entered, or fill custom descriptive indicators for SA Page 3.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const nextCs = { ...(student.coScholastic || {}) };
                      for (const grp of saIndicatorGroups) {
                        for (const item of grp.items) {
                          delete nextCs[item.key];
                        }
                      }
                      onChange({ ...student, coScholastic: nextCs });
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 px-2 py-0.5 rounded-md hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear All
                  </button>
                </div>

                {saIndicatorGroups.map((group) => (
                  <div key={group.title} className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide border-b border-slate-100 pb-1">
                      {group.title}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.items.map((item) => (
                        <div key={item.key}>
                          <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                            {item.sno ? `${item.sno} ` : ''}
                            {item.label}
                          </label>
                          <input
                            type="text"
                            value={student.coScholastic?.[item.key] || ''}
                            placeholder={`Enter ${item.label.toLowerCase()}...`}
                            onChange={(e) =>
                              onChange({
                                ...student,
                                coScholastic: {
                                  ...(student.coScholastic || {}),
                                  [item.key]: e.target.value,
                                },
                              })
                            }
                            className="w-full px-2 py-1 border border-slate-200 bg-white rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 text-[11.5px]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="font-medium text-slate-700 block mb-1">Teacher Remarks</label>
            <textarea
              rows={2}
              value={student.customRemarks || ''}
              onChange={(e) => onChange({ ...student, customRemarks: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 resize-none text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200/80 mt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
