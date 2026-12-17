'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, RefreshCw, X } from 'lucide-react';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import type { StudentAcademicDossier } from '@/lib/db/student-dossier';

interface StudentDossierModalProps {
  studentId: string | null;
  onClose: () => void;
  showToast?: (msg: string) => void;
}

export default function StudentDossierModal({
  studentId,
  onClose,
  showToast,
}: StudentDossierModalProps) {
  const [dossier, setDossier] = useState<StudentAcademicDossier | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const loadDossier = useCallback(async (id: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/db/student-dossier?studentId=${encodeURIComponent(id)}`, {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.dossier) {
        setDossier(data.dossier as StudentAcademicDossier);
      } else {
        showToast?.(data?.error || 'Could not load student transcript.');
      }
    } catch {
      showToast?.('Network error while loading student transcript.');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!studentId) {
      setDossier(null);
      return;
    }
    void loadDossier(studentId);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [studentId, loadDossier, onClose]);

  const handleExportCsv = async () => {
    if (!studentId) return;
    setIsExporting(true);
    try {
      const res = await fetch(
        `/api/db/student-dossier?studentId=${encodeURIComponent(studentId)}&format=csv`,
        {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        }
      );
      if (!res.ok) {
        showToast?.('Could not export transcript CSV.');
        return;
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || 'student-transcript.csv';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast?.(`Exported ${fileName}`);
    } catch {
      showToast?.('Network error while exporting transcript.');
    } finally {
      setIsExporting(false);
    }
  };

  if (!studentId) return null;

  return (
    <div
      data-testid="student-dossier-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {dossier ? `${dossier.student.name} — Academic Transcript` : 'Student Academic Transcript'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                {dossier
                  ? `${dossier.student.gradeLabel} · Roll ${dossier.student.rollNo || '—'}${dossier.student.admissionNo ? ` · Adm ${dossier.student.admissionNo}` : ''}`
                  : 'Loading complete multi-exam dossier...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="export-dossier-csv-btn"
              disabled={isExporting || !dossier}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => studentId && void loadDossier(studentId)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Transcript"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading && !dossier ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Compiling multi-exam academic transcript...
            </div>
          ) : dossier ? (
            <>
              {/* Profile & Cumulative Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Cumulative Average</div>
                  <div className="text-lg font-semibold text-slate-900 mt-0.5">
                    {dossier.cumulativeAveragePercent !== null
                      ? `${dossier.cumulativeAveragePercent}%`
                      : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Grade {dossier.cumulativeGrade} · {dossier.evaluatedExamsCount}/{dossier.examsCount} exams
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Parents</div>
                  <div className="text-xs font-medium text-slate-900 mt-1 truncate">
                    {dossier.student.fatherName || '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {dossier.student.motherName || '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">DOB &amp; House</div>
                  <div className="text-xs font-medium text-slate-900 mt-1">
                    {dossier.student.dob || '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">{dossier.student.house || 'No House'}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Attendance</div>
                  <div className="text-xs font-medium text-slate-900 mt-1">
                    {dossier.student.attendance || 'Not recorded'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {dossier.student.photoUrl ? 'Photo uploaded' : 'Photo pending'}
                  </div>
                </div>
              </div>

              {/* Exam-by-Exam Timeline */}
              <div className="border border-slate-200/80 rounded-xl overflow-x-auto">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-800">
                  Exam Performance Timeline
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-semibold text-slate-600">
                      <th className="py-2 px-3">Exam</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3 text-right">Percentage</th>
                      <th className="py-2 px-3 text-right">Grade</th>
                      <th className="py-2 px-3 text-right">Class Rank</th>
                      <th className="py-2 px-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {dossier.exams.map((ex) => (
                      <tr key={ex.examId} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {ex.examTitle}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700">
                          {ex.percentage !== null ? `${ex.totalObtained}/${ex.totalMax}` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-slate-900">
                          {ex.percentage !== null ? `${ex.percentage}%` : 'Pending'}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700">{ex.grade}</td>
                        <td className="py-2 px-3 text-right text-slate-700">
                          {ex.classRank !== null ? `#${ex.classRank} / ${ex.classSize}` : '—'}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-500">
                          {ex.failedSubjects.length > 0
                            ? `Below pass: ${ex.failedSubjects.join(', ')}`
                            : ex.absentCount > 0
                              ? `${ex.absentCount} absent`
                              : ex.classTeacherRemark || 'On track'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Subject Mastery Summary */}
              {dossier.subjectMastery.length > 0 && (
                <div className="border border-slate-200/80 rounded-xl overflow-x-auto">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-800">
                    Subject Mastery Across Exams
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-semibold text-slate-600">
                        <th className="py-2 px-3">Subject</th>
                        <th className="py-2 px-3 text-right">Exams</th>
                        <th className="py-2 px-3 text-right">Average %</th>
                        <th className="py-2 px-3 text-right">Best %</th>
                        <th className="py-2 px-3 text-right">Lowest %</th>
                        <th className="py-2 px-3 text-right">Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {dossier.subjectMastery.map((sub) => (
                        <tr key={sub.subject} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3 font-medium text-slate-900">{sub.subject}</td>
                          <td className="py-2 px-3 text-right text-slate-600">{sub.examsEvaluated}</td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900">
                            {sub.averagePercent}%
                          </td>
                          <td className="py-2 px-3 text-right text-emerald-700">{sub.highestPercent}%</td>
                          <td className="py-2 px-3 text-right text-slate-600">{sub.lowestPercent}%</td>
                          <td
                            className={`py-2 px-3 text-right font-semibold ${
                              sub.trendDelta === null
                                ? 'text-slate-400'
                                : sub.trendDelta >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {sub.trendDelta === null
                              ? '—'
                              : `${sub.trendDelta >= 0 ? '+' : ''}${sub.trendDelta}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Student transcript unavailable.
            </div>
          )}
        </div>

        <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>Computed live across all exams stored on the School Server.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
