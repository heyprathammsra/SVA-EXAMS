'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Eye,
  FolderPlus,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import type { AcademicSessionSummary } from '@/lib/db/adapter';
import type {
  SessionRolloverMode,
  SessionRolloverPreview,
} from '@/lib/db/academic-sessions';
import type { ClassDefinition } from '@/lib/report-card-types';

interface AcademicSessionManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSessionChanged?: () => void;
  showToast?: (msg: string) => void;
}

export default function AcademicSessionManagerModal({
  isOpen,
  onClose,
  onSessionChanged,
  showToast,
}: AcademicSessionManagerModalProps) {
  const [activeTab, setActiveTab] = useState<'sessions' | 'create'>('sessions');
  const [isLoading, setIsLoading] = useState(false);
  const [sessions, setSessions] = useState<AcademicSessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<AcademicSessionSummary | null>(null);
  const [classes, setClasses] = useState<ClassDefinition[]>([]);

  // Create new session form state
  const [newLabel, setNewLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [mode, setMode] = useState<SessionRolloverMode>('promote');
  const [clearMarks, setClearMarks] = useState(true);
  const [promotionMap, setPromotionMap] = useState<Record<string, string | null>>({});
  const [preview, setPreview] = useState<SessionRolloverPreview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Read-only archived session inspector state
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [inspectQuery, setInspectQuery] = useState('');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectionData, setInspectionData] = useState<{
    meta: AcademicSessionSummary;
    classes: Array<{ id: string; grade: string; section: string; studentCount: number }>;
    exams: Array<{ id: string; name: string; subjectCount: number; markedStudents: number }>;
    totalStudents: number;
    students: Array<{
      id: string;
      rollNo: string;
      name: string;
      section: string;
      fatherName: string;
      dob: string;
    }>;
  } | null>(null);

  const inspectSeqRef = useRef(0);
  const inspectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (inspectTimerRef.current) {
        clearTimeout(inspectTimerRef.current);
        inspectTimerRef.current = null;
      }
    };
  }, []);

  const handleInspectSession = useCallback(
    async (sessionId: string, q = '') => {
      const seq = ++inspectSeqRef.current;
      setInspectingId(sessionId);
      setInspectLoading(true);
      try {
        const qs = new URLSearchParams({ inspect: sessionId });
        if (q.trim()) qs.set('q', q.trim());
        const res = await fetch(`/api/db/sessions?${qs.toString()}`, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { ...getAdminAuthHeaders() },
        });
        const data = await res.json().catch(() => null);
        if (seq !== inspectSeqRef.current) return;
        if (!res.ok || !data?.ok || !data.inspection) {
          showToast?.(data?.error || 'Could not inspect this session.');
          return;
        }
        setInspectionData(data.inspection);
      } catch {
        if (seq !== inspectSeqRef.current) return;
        showToast?.('Network error while inspecting archived session.');
      } finally {
        if (seq === inspectSeqRef.current) {
          setInspectLoading(false);
        }
      }
    },
    [showToast]
  );

  const scheduleInspectSearch = useCallback(
    (sessionId: string, q: string) => {
      if (inspectTimerRef.current) {
        clearTimeout(inspectTimerRef.current);
        inspectTimerRef.current = null;
      }
      inspectTimerRef.current = setTimeout(() => {
        inspectTimerRef.current = null;
        void handleInspectSession(sessionId, q);
      }, 180);
    },
    [handleInspectSession]
  );

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/db/sessions', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setActiveSession(data.activeSession || null);
        setClasses(Array.isArray(data.classes) ? data.classes : []);
        if (data.defaultPromotionMap && typeof data.defaultPromotionMap === 'object') {
          setPromotionMap(data.defaultPromotionMap);
        }
        if (typeof data.suggestedNextLabel === 'string' && data.suggestedNextLabel) {
          setNewLabel((prev) => prev || data.suggestedNextLabel);
          const m = data.suggestedNextLabel.match(/^(\d{4})-(\d{4})$/);
          if (m) {
            setStartDate((prev) => prev || `${m[1]}-04-01`);
            setEndDate((prev) => prev || `${m[2]}-03-31`);
          }
        }
      } else {
        showToast?.(data?.error || 'Could not load academic sessions.');
      }
    } catch {
      showToast?.('Network error while loading academic sessions.');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!isOpen) {
      if (inspectTimerRef.current) {
        clearTimeout(inspectTimerRef.current);
        inspectTimerRef.current = null;
      }
      inspectSeqRef.current += 1;
      return;
    }
    setPreview(null);
    setConfirmDeleteId(null);
    void loadSessions();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCreating && !switchingId && !deletingId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loadSessions, onClose, isCreating, switchingId, deletingId]);

  const handlePreviewCreate = async () => {
    const label = newLabel.trim();
    if (label.length < 3) {
      showToast?.('Please enter a session name such as 2026-2027.');
      return;
    }
    setIsPreviewing(true);
    try {
      const res = await fetch('/api/db/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'preview',
          label,
          mode,
          clearMarks,
          promotionMap: mode === 'promote' ? promotionMap : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Could not preview new academic session.');
        return;
      }
      setPreview(data.preview as SessionRolloverPreview);
    } catch {
      showToast?.('Network error while previewing session rollover.');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleCreateSession = async () => {
    const label = newLabel.trim();
    if (label.length < 3) {
      showToast?.('Please enter a session name such as 2026-2027.');
      return;
    }
    setIsCreating(true);
    try {
      const res = await fetch('/api/db/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'create',
          label,
          startDate,
          endDate,
          mode,
          clearMarks,
          promotionMap: mode === 'promote' ? promotionMap : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Could not create new academic session.');
        return;
      }
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setActiveSession(data.activeSession || null);
      setPreview(null);
      setNewLabel('');
      setStartDate('');
      setEndDate('');
      setConfirmDeleteId(null);
      setActiveTab('sessions');
      showToast?.(
        `Created & activated session "${label}". Previous session was safely archived.`
      );
      void loadSessions();
      onSessionChanged?.();
    } catch {
      showToast?.('Network error while creating new academic session.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleSwitchSession = async (sessionId: string, label: string) => {
    setSwitchingId(sessionId);
    try {
      const res = await fetch('/api/db/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'switch',
          sessionId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Could not switch academic session.');
        return;
      }
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setActiveSession(data.activeSession || null);
      showToast?.(`Switched active academic year to "${label}".`);
      onSessionChanged?.();
    } catch {
      showToast?.('Network error while switching academic session.');
    } finally {
      setSwitchingId(null);
    }
  };

  const handleDeleteSession = async (sessionId: string, label: string) => {
    setDeletingId(sessionId);
    try {
      const res = await fetch('/api/db/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'delete',
          sessionId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Could not delete archived session.');
        return;
      }
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setConfirmDeleteId(null);
      if (inspectingId === sessionId) {
        if (inspectTimerRef.current) {
          clearTimeout(inspectTimerRef.current);
          inspectTimerRef.current = null;
        }
        inspectSeqRef.current += 1;
        setInspectingId(null);
        setInspectionData(null);
        setInspectQuery('');
      }
      showToast?.(`Removed archived session "${label}".`);
    } catch {
      showToast?.('Network error while deleting archived session.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="academic-session-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                Academic Sessions &amp; School Year Rollover
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {activeSession
                  ? `Active Year: ${activeSession.label} · Previous years stay safely archived in SQLite`
                  : 'Create new academic years, promote students, and switch between archived sessions'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80">
              <button
                type="button"
                data-testid="sessions-tab-list"
                onClick={() => setActiveTab('sessions')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'sessions'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Sessions ({sessions.length})
              </button>
              <button
                type="button"
                data-testid="sessions-tab-create"
                onClick={() => setActiveTab('create')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                  activeTab === 'create'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FolderPlus className="w-3.5 h-3.5" />
                New Session / Year
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close academic sessions modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'sessions' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  Switch to any archived year to review past marks or reprint historical report cards.
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void loadSessions()}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    data-testid="sessions-open-create-btn"
                    onClick={() => setActiveTab('create')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Create New Year
                  </button>
                </div>
              </div>

              {isLoading && sessions.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Loading academic sessions...
                </div>
              ) : (
                <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {sessions.map((item) => (
                    <div
                      key={item.sessionId}
                      data-testid={`session-row-${item.sessionId}`}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {item.label}
                          </span>
                          {item.isActive ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Active Session
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Archived</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {item.studentsCount} students
                          <span className="mx-1.5 text-slate-300">·</span>
                          {item.classesCount} classes
                          <span className="mx-1.5 text-slate-300">·</span>
                          {item.examsCount} exams
                          {item.startDate && item.endDate ? (
                            <>
                              <span className="mx-1.5 text-slate-300">·</span>
                              {item.startDate} to {item.endDate}
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid={`inspect-session-${item.sessionId}`}
                          onClick={() => {
                            if (inspectingId === item.sessionId) {
                              setInspectingId(null);
                              setInspectionData(null);
                              setInspectQuery('');
                            } else {
                              setInspectQuery('');
                              void handleInspectSession(item.sessionId, '');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {inspectingId === item.sessionId ? 'Hide Preview' : 'Inspect'}
                        </button>

                        {!item.isActive && (
                          <>
                            <button
                              type="button"
                              data-testid={`switch-session-${item.sessionId}`}
                              disabled={switchingId !== null || deletingId !== null}
                              onClick={() => void handleSwitchSession(item.sessionId, item.label)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                            >
                              <Layers className="w-3.5 h-3.5" />
                              {switchingId === item.sessionId ? 'Switching...' : 'Switch to Year'}
                            </button>

                            {confirmDeleteId === item.sessionId ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deletingId === item.sessionId}
                                  onClick={() => void handleDeleteSession(item.sessionId, item.label)}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                                >
                                  {deletingId === item.sessionId ? 'Removing...' : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Delete session ${item.label}`}
                                onClick={() => setConfirmDeleteId(item.sessionId)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {inspectingId && (
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        Read-Only Session Inspector — {inspectionData?.meta.label || inspectingId}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Inspecting archived records without changing the live school server session.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={inspectQuery}
                          onChange={(e) => {
                            const val = e.target.value;
                            setInspectQuery(val);
                            scheduleInspectSearch(inspectingId, val);
                          }}
                          placeholder="Search past students..."
                          className="pl-7 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (inspectTimerRef.current) {
                            clearTimeout(inspectTimerRef.current);
                            inspectTimerRef.current = null;
                          }
                          inspectSeqRef.current += 1;
                          setInspectingId(null);
                          setInspectionData(null);
                          setInspectQuery('');
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded"
                        aria-label="Close session inspector"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {inspectLoading && !inspectionData ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Loading archived records...
                    </div>
                  ) : inspectionData ? (
                    <div className="space-y-3">
                      <div className="text-[11px] text-slate-600 tabular-nums">
                        <strong>{inspectionData.totalStudents}</strong> students ·{' '}
                        <strong>{inspectionData.classes.length}</strong> classes ·{' '}
                        <strong>{inspectionData.exams.length}</strong> exams (
                        {inspectionData.exams
                          .map((e) => `${e.name}: ${e.markedStudents} marked`)
                          .join(' · ') || 'No exams'}
                        )
                      </div>

                      <div className="max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-slate-600">
                            <tr>
                              <th className="px-2.5 py-1.5 font-medium">Roll</th>
                              <th className="px-2.5 py-1.5 font-medium">Student Name</th>
                              <th className="px-2.5 py-1.5 font-medium">Section</th>
                              <th className="px-2.5 py-1.5 font-medium">Father&apos;s Name</th>
                              <th className="px-2.5 py-1.5 font-medium">DOB</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {inspectionData.students.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                                  No students match this search in {inspectionData.meta.label}.
                                </td>
                              </tr>
                            ) : (
                              inspectionData.students.map((st) => (
                                <tr key={st.id}>
                                  <td className="px-2.5 py-1.5 font-mono tabular-nums">{st.rollNo}</td>
                                  <td className="px-2.5 py-1.5 font-medium text-slate-900">{st.name}</td>
                                  <td className="px-2.5 py-1.5 text-slate-600">{st.section}</td>
                                  <td className="px-2.5 py-1.5 text-slate-600">{st.fatherName || '—'}</td>
                                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-slate-500">
                                    {st.dob || '—'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            /* Create New Session / Year Form */
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    New Session / Year Label
                  </label>
                  <input
                    type="text"
                    data-testid="new-session-label-input"
                    placeholder="e.g. 2026-2027"
                    value={newLabel}
                    onChange={(e) => {
                      setNewLabel(e.target.value);
                      setPreview(null);
                    }}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Session Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Session End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              {/* Rollover Mode */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600">
                  Student Roster Transition Mode
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'promote' as const,
                        title: 'Promote to Next Grade',
                        desc: 'Move each class up one grade, graduate top class, keep photos & templates',
                      },
                      {
                        id: 'carry_roster' as const,
                        title: 'Copy Current Roster',
                        desc: 'Keep students in current sections with fresh blank marks for the new year',
                      },
                      {
                        id: 'fresh_empty' as const,
                        title: 'Start Fresh Empty Roster',
                        desc: 'Keep classes, exams & report card templates; start with 0 students',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`session-mode-${opt.id}`}
                      onClick={() => {
                        setMode(opt.id);
                        setPreview(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        mode === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.title}</div>
                      <div
                        className={`text-[11px] mt-1 leading-snug ${
                          mode === opt.id ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {mode !== 'fresh_empty' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearMarks}
                    onChange={(e) => {
                      setClearMarks(e.target.checked);
                      setPreview(null);
                    }}
                    className="rounded border-slate-300"
                  />
                  Start the new session with blank marks, remarks, attendance &amp; co-scholastic grades (recommended)
                </label>
              )}

              {/* Optional editable promotion map when mode === 'promote' */}
              {mode === 'promote' && classes.length > 0 && (
                <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-800">
                    Class Promotion Mapping
                  </div>
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {classes.map((cls) => (
                      <div
                        key={cls.section}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="font-medium text-slate-800">
                          {cls.grade} · {cls.section}
                        </div>
                        <div className="flex items-center gap-2">
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <select
                            aria-label={`Promote ${cls.section} to`}
                            value={promotionMap[cls.section] ?? '__GRADUATE__'}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPromotionMap((prev) => ({
                                ...prev,
                                [cls.section]: val === '__GRADUATE__' ? null : val,
                              }));
                              setPreview(null);
                            }}
                            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
                          >
                            <option value="__GRADUATE__">Graduate / Pass Out</option>
                            {classes.map((target) => (
                              <option key={target.section} value={target.section}>
                                {target.grade} · {target.section}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Preview Box */}
              {preview && (
                <div
                  data-testid="new-session-preview"
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs tabular-nums"
                >
                  <div className="font-semibold text-slate-900">
                    Rollover Preview: {preview.sourceSessionLabel} → {preview.label}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500">Students in New Year</div>
                      <div className="text-sm font-semibold text-slate-900">
                        {preview.resultingStudentsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Promoted</div>
                      <div className="text-sm font-semibold text-emerald-700">
                        {preview.promotedCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Graduated</div>
                      <div className="text-sm font-semibold text-slate-700">
                        {preview.graduatedCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Exams &amp; Templates</div>
                      <div className="text-sm font-semibold text-slate-900">
                        {preview.examsCount} kept
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Your current session ({preview.sourceSessionLabel}) will be archived inside SQLite
                    and backed up automatically before switching to {preview.label}.
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  data-testid="preview-new-session-btn"
                  disabled={isPreviewing || isCreating || newLabel.trim().length < 3}
                  onClick={() => void handlePreviewCreate()}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {isPreviewing ? 'Calculating...' : 'Preview Rollover'}
                </button>
                <button
                  type="button"
                  data-testid="confirm-create-session-btn"
                  disabled={isCreating || isPreviewing || newLabel.trim().length < 3}
                  onClick={() => void handleCreateSession()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {isCreating ? 'Creating Session...' : 'Create & Activate Session'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>All academic sessions are stored locally in your School Server SQLite database.</span>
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
