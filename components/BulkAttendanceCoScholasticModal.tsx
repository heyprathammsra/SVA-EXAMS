'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, Save, X } from 'lucide-react';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import { formatAttendanceParts, parseAttendanceParts } from '@/lib/erp-persistence';
import type { StudentReportRow } from '@/lib/report-card-types';

interface BulkAttendanceCoScholasticModalProps {
  isOpen: boolean;
  onClose: () => void;
  section: string;
  gradeLabel: string;
  students: StudentReportRow[];
  onSaved?: () => void;
  showToast?: (msg: string) => void;
}

interface RowDraft {
  studentId: string;
  rollNo: string;
  name: string;
  presentDays: string;
  totalDays: string;
  workEd: string;
  artEd: string;
  healthPe: string;
  discipline: string;
}

const CO_SCHOLASTIC_GRADES = ['', 'A+', 'A', 'B+', 'B', 'C'] as const;

export default function BulkAttendanceCoScholasticModal({
  isOpen,
  onClose,
  section,
  gradeLabel,
  students,
  onSaved,
  showToast,
}: BulkAttendanceCoScholasticModalProps) {
  const [rows, setRows] = useState<RowDraft[]>([]);
  const [bulkTotalDays, setBulkTotalDays] = useState('190');
  const [isSaving, setIsSaving] = useState(false);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    const initKey = section.trim().toLowerCase();
    if (initializedKeyRef.current === initKey) return;
    initializedKeyRef.current = initKey;

    const sectionStudents = students
      .filter((s) => (s.section || '').trim().toLowerCase() === initKey)
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));

    setRows(
      sectionStudents.map((s) => {
        const parts = parseAttendanceParts(s.attendance, '');
        return {
          studentId: s.id,
          rollNo: s.rollNo || '',
          name: s.name || '',
          presentDays: parts.present,
          totalDays: parts.outOf,
          workEd: s.coScholastic?.workEd || '',
          artEd: s.coScholastic?.artEd || '',
          healthPe: s.coScholastic?.healthPe || '',
          discipline: s.coScholastic?.discipline || '',
        };
      })
    );
  }, [isOpen, section, students]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  const applyTotalDaysToAll = () => {
    const clean = bulkTotalDays.trim().replace(/[^0-9]/g, '');
    if (!clean) return;
    setRows((prev) => prev.map((r) => ({ ...r, totalDays: clean })));
  };

  const fillBlankGradesWithA = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        workEd: r.workEd || 'A',
        artEd: r.artEd || 'A',
        healthPe: r.healthPe || 'A',
        discipline: r.discipline || 'A',
      }))
    );
  };

  const handleSave = async () => {
    if (rows.length === 0) return;
    setIsSaving(true);
    try {
      const updates = rows.map((r) => ({
        studentId: r.studentId,
        attendance: formatAttendanceParts(r.presentDays, r.totalDays),
        coScholastic: {
          workEd: r.workEd,
          artEd: r.artEd,
          healthPe: r.healthPe,
          discipline: r.discipline,
        },
      }));

      const res = await fetch('/api/db/attendance-coscholastic', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({ section, updates }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Could not save attendance & co-scholastic grades.');
        return;
      }
      showToast?.(
        `Saved attendance & co-scholastic grades for ${data.updatedCount} students in ${gradeLabel}.`
      );
      onSaved?.();
      onClose();
    } catch {
      showToast?.('Network error while saving attendance & co-scholastic grades.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="bulk-attendance-coscholastic-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                Attendance &amp; Co-Scholastic Grades — {gradeLabel}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Fast class-wide entry for working days attended and CBSE co-scholastic grades ({rows.length} students)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close attendance and co-scholastic modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Toolbar */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-600 font-medium">Total Working Days:</span>
            <input
              type="text"
              inputMode="numeric"
              value={bulkTotalDays}
              onChange={(e) => setBulkTotalDays(e.target.value)}
              className="w-16 px-2 py-1 text-xs tabular-nums bg-white border border-slate-200 rounded-md text-slate-800"
            />
            <button
              type="button"
              onClick={applyTotalDaysToAll}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            >
              Apply to All
            </button>
            <button
              type="button"
              onClick={fillBlankGradesWithA}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            >
              Fill Blank Grades with A
            </button>
          </div>

          <button
            type="button"
            data-testid="save-attendance-coscholastic-btn"
            disabled={isSaving || rows.length === 0}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save Class Sheet'}
          </button>
        </div>

        {/* High-Density Editable Table */}
        <div className="flex-1 overflow-auto">
          {rows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No students found in {gradeLabel}.
            </div>
          ) : (
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[11px] text-slate-600 sticky top-0 z-10">
                <tr>
                  <th className="px-3.5 py-2 font-semibold w-14">Roll</th>
                  <th className="px-3 py-2 font-semibold">Student Name</th>
                  <th className="px-2.5 py-2 font-semibold w-40">Attendance (Present / Total)</th>
                  <th className="px-2.5 py-2 font-semibold w-24">Work Ed</th>
                  <th className="px-2.5 py-2 font-semibold w-24">Art Ed</th>
                  <th className="px-2.5 py-2 font-semibold w-24">Health &amp; PE</th>
                  <th className="px-3 py-2 font-semibold w-24">Discipline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, idx) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/60">
                    <td className="px-3.5 py-1.5 text-slate-500">{row.rollNo}</td>
                    <td className="px-3 py-1.5 font-medium text-slate-900">{row.name}</td>
                    <td className="px-2.5 py-1.5">
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={row.presentDays}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, presentDays: e.target.value } : item
                              )
                            )
                          }
                          className="w-14 px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                        />
                        <span className="text-slate-400">/</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="190"
                          value={row.totalDays}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, totalDays: e.target.value } : item
                              )
                            )
                          }
                          className="w-14 px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                        />
                      </div>
                    </td>
                    {(['workEd', 'artEd', 'healthPe', 'discipline'] as const).map((field) => (
                      <td key={field} className="px-2.5 py-1.5">
                        <select
                          aria-label={`${row.name} ${field}`}
                          value={row[field]}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, [field]: e.target.value } : item
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                        >
                          {CO_SCHOLASTIC_GRADES.map((g) => (
                            <option key={g || 'empty'} value={g}>
                              {g || '—'}
                            </option>
                          ))}
                        </select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>Changes are written atomically to the School Server SQLite database.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
