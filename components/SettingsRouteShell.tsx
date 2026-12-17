'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import AdminLoginScreen from '@/components/AdminLoginScreen';
import AppSelfHealingBoundary from '@/components/AppSelfHealingBoundary';
import ErpStandaloneHeader from '@/components/ErpStandaloneHeader';
import {
  clearStoredAdminToken,
  getAdminAuthHeaders,
  getStoredAdminToken,
  getStoredTeacherProfile,
  markManualLogoutForTab,
  reportSessionCloseBeacon,
  setStoredAdminSession,
} from '@/lib/auth-client';
import type { InitialServerSession } from '@/lib/auth-server';
import {
  DEFAULT_SVA_CLASSES,
  computeSubjectTotalFromBreakdown,
  generateDefaultBreakdown,
  getClassGradeFromSection,
  getEffectiveExamConfigForClass,
  hasCsInPtExam,
  isPtExam,
  syncBreakdownWithTotal,
  type ClassDefinition,
  type ExamConfig,
  type InternalComponentConfig,
  type StudentReportRow,
  type SubjectBreakdown,
} from '@/lib/report-card-types';
import {
  INITIAL_EXAM_CONFIGS,
  SVA_SUBJECTS,
  getDefaultClassNumberForSection,
} from '@/lib/sva-defaults';
import {
  SVA_STORAGE_KEYS,
  addClassDefinition,
  createDefaultErpState,
  deleteClassDefinition,
  formatAttendanceParts,
  formatClassGradeShortLabel,
  getGradeForSection,
  migrateRenamedSubjectInStudents,
  parseAttendanceParts,
  resolveLiveExamId,
  updateClassDefinition,
  type ExamBreakdownsStore,
  type ExamMarksStore,
  type ExamRemarksStore,
  type PersistedErpState,
} from '@/lib/erp-persistence';
import { buildDiffMarkDeltasForStudents, type MarkDeltaItem } from '@/lib/marks-delta-shared';
import {
  isCoScholasticSpecialist,
  resolveLiveCoScholasticExamIds,
  sectionsMatch,
  subjectsMatch,
  type TeacherProfile,
} from '@/lib/teacher-permissions';
import type { BulkStudentCandidate } from '@/lib/student-bulk-import';
import { applyClearErpData, type ClearDataOptions } from '@/lib/erp-clear-data';
import {
  clearCachedErpSnapshot,
  getCachedErpSnapshot,
  prefetchErpState,
  setCachedErpSnapshot,
} from '@/lib/erp-client-cache';

import AdminConfigPanel from '@/components/AdminConfigPanel';
import { resilientImport } from '@/lib/resilient-dynamic';

const ClearMarksRemarksModal = dynamic(
  () => resilientImport(() => import('@/components/ClearMarksRemarksModal')),
  { ssr: false }
);

interface SettingsRouteShellProps {
  initialSession?: InitialServerSession;
}

export default function SettingsRouteShell({ initialSession }: SettingsRouteShellProps) {
  const router = useRouter();

  const seededInitialSessionRef = useRef(false);
  if (
    !seededInitialSessionRef.current &&
    typeof window !== 'undefined' &&
    initialSession?.authenticated
  ) {
    seededInitialSessionRef.current = true;
    if (!getStoredAdminToken()) {
      setStoredAdminSession(
        initialSession.token,
        initialSession.role,
        initialSession.username,
        initialSession.teacherProfile
      );
    }
  }

  const [authChecked, setAuthChecked] = useState(Boolean(initialSession));
  const [authenticated, setAuthenticated] = useState(Boolean(initialSession?.authenticated));
  const [role, setRole] = useState<'admin' | 'teacher'>(
    initialSession?.authenticated ? initialSession.role : 'admin'
  );
  const [username, setUsername] = useState(
    initialSession?.authenticated ? initialSession.username : ''
  );
  const [teacherProfile, setTeacherProfile] = useState<TeacherProfile | null>(
    () =>
      (initialSession?.authenticated ? initialSession.teacherProfile : null) ??
      getStoredTeacherProfile()
  );

  const isSpecialist =
    authenticated && role === 'teacher' && isCoScholasticSpecialist(teacherProfile);

  useEffect(() => {
    if (isSpecialist) {
      router.replace('/remarks');
    }
  }, [isSpecialist, router]);

  const initialCachedSnapshot =
    typeof window !== 'undefined' && initialSession?.authenticated
      ? getCachedErpSnapshot(initialSession.role, initialSession.username)?.state ?? null
      : null;

  const [classes, setClasses] = useState<ClassDefinition[]>(
    initialCachedSnapshot?.classes && initialCachedSnapshot.classes.length > 0
      ? initialCachedSnapshot.classes
      : DEFAULT_SVA_CLASSES
  );
  const [examConfigs, setExamConfigs] = useState<Record<string, ExamConfig>>(
    initialCachedSnapshot?.examConfigs && Object.keys(initialCachedSnapshot.examConfigs).length > 0
      ? initialCachedSnapshot.examConfigs
      : INITIAL_EXAM_CONFIGS
  );
  const [students, setStudents] = useState<StudentReportRow[]>(
    initialCachedSnapshot?.students || []
  );
  const [selectedExam, setSelectedExam] = useState<string>(
    initialCachedSnapshot?.selectedExam || 'PT-1'
  );
  const [liveExamId, setLiveExamId] = useState<string>(
    initialCachedSnapshot?.liveExamId || initialCachedSnapshot?.selectedExam || 'PT-1'
  );
  const [liveCoScholasticExamIds, setLiveCoScholasticExamIds] = useState<string[]>(() =>
    resolveLiveCoScholasticExamIds({
      liveCoScholasticExamIds: initialCachedSnapshot?.liveCoScholasticExamIds,
      liveExamId:
        initialCachedSnapshot?.liveExamId || initialCachedSnapshot?.selectedExam || 'PT-1',
      examConfigs:
        initialCachedSnapshot?.examConfigs &&
        Object.keys(initialCachedSnapshot.examConfigs).length > 0
          ? initialCachedSnapshot.examConfigs
          : INITIAL_EXAM_CONFIGS,
    })
  );
  const [selectedClass, setSelectedClass] = useState<string>(
    initialCachedSnapshot?.selectedClass || 'all'
  );
  const [academicSession, setAcademicSession] = useState<string>(
    initialCachedSnapshot?.academicSession || '2025-2026'
  );
  const [teacherMappingsVersion, setTeacherMappingsVersion] = useState(0);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    const handlePageHide = () => {
      reportSessionCloseBeacon();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authenticated]);

  const stateRef = useRef<{
    classes: ClassDefinition[];
    examConfigs: Record<string, ExamConfig>;
    students: StudentReportRow[];
    examMarksStore: ExamMarksStore;
    examBreakdownsStore: ExamBreakdownsStore;
    examRemarksStore: ExamRemarksStore;
    selectedExam: string;
    liveExamId: string;
    liveCoScholasticExamIds?: string[];
    selectedClass: string;
    academicSession: string;
    baseState: PersistedErpState | null;
  }>({
    classes:
      initialCachedSnapshot?.classes && initialCachedSnapshot.classes.length > 0
        ? initialCachedSnapshot.classes
        : DEFAULT_SVA_CLASSES,
    examConfigs:
      initialCachedSnapshot?.examConfigs && Object.keys(initialCachedSnapshot.examConfigs).length > 0
        ? initialCachedSnapshot.examConfigs
        : INITIAL_EXAM_CONFIGS,
    students: initialCachedSnapshot?.students || [],
    examMarksStore: initialCachedSnapshot?.examMarksStore || {},
    examBreakdownsStore: initialCachedSnapshot?.examBreakdownsStore || {},
    examRemarksStore: initialCachedSnapshot?.examRemarksStore || {},
    selectedExam: initialCachedSnapshot?.selectedExam || 'PT-1',
    liveExamId:
      initialCachedSnapshot?.liveExamId || initialCachedSnapshot?.selectedExam || 'PT-1',
    liveCoScholasticExamIds: initialCachedSnapshot?.liveCoScholasticExamIds,
    selectedClass: initialCachedSnapshot?.selectedClass || 'all',
    academicSession: initialCachedSnapshot?.academicSession || '2025-2026',
    baseState: initialCachedSnapshot,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const serverBaseUpdatedAtRef = useRef<number>(initialCachedSnapshot?.updatedAt || 0);
  const pendingDeltaPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const refreshFromServerRef = useRef<(() => Promise<void>) | null>(null);

  const hydrateFromState = useCallback((st: PersistedErpState | null) => {
    if (!st || !st.initialized) return;
    const nextClasses = st.classes && st.classes.length > 0 ? st.classes : DEFAULT_SVA_CLASSES;
    const nextConfigs =
      st.examConfigs && Object.keys(st.examConfigs).length > 0
        ? st.examConfigs
        : INITIAL_EXAM_CONFIGS;
    const nextLive = resolveLiveExamId({
      liveExamId: st.liveExamId,
      selectedExam: st.selectedExam,
      examConfigs: nextConfigs,
    });
    const nextLiveCoScholastic = resolveLiveCoScholasticExamIds({
      liveCoScholasticExamIds: st.liveCoScholasticExamIds,
      liveExamId: nextLive,
      examConfigs: nextConfigs,
    });
    const nextExam =
      st.selectedExam && nextConfigs[st.selectedExam]
        ? st.selectedExam
        : Object.keys(nextConfigs)[0] || 'PT-1';

    serverBaseUpdatedAtRef.current = typeof st.updatedAt === 'number' ? st.updatedAt : 0;
    stateRef.current = {
      classes: nextClasses,
      examConfigs: nextConfigs,
      students: st.students || [],
      examMarksStore: st.examMarksStore || {},
      examBreakdownsStore: st.examBreakdownsStore || {},
      examRemarksStore: st.examRemarksStore || {},
      selectedExam: nextExam,
      liveExamId: nextLive,
      liveCoScholasticExamIds: st.liveCoScholasticExamIds,
      selectedClass: st.selectedClass || 'all',
      academicSession: st.academicSession || '2025-2026',
      baseState: st,
    };

    setClasses(nextClasses);
    setExamConfigs(nextConfigs);
    setStudents(st.students || []);
    setSelectedExam(nextExam);
    setLiveExamId(nextLive);
    setLiveCoScholasticExamIds(nextLiveCoScholastic);
    setSelectedClass(st.selectedClass || 'all');
    setAcademicSession(st.academicSession || '2025-2026');
  }, []);

  const refreshFromServer = useCallback(async () => {
    try {
      const result = await prefetchErpState(role, username || 'admin', { slim: true });
      if (result.ok && result.state && result.state.initialized) {
        hydrateFromState(result.state);
      }
    } catch {
      // ignore transient error
    }
  }, [hydrateFromState, role, username]);

  refreshFromServerRef.current = refreshFromServer;

  const persistSnapshot = useCallback(
    (
      overrides: Partial<typeof stateRef.current>,
      options?: { dirtyExams?: string[]; forceOverwrite?: boolean }
    ) => {
      if (!stateRef.current.baseState) {
        showToast('Still loading school records — refreshing from server.');
        void refreshFromServerRef.current?.();
        return;
      }
      const merged = { ...stateRef.current, ...overrides };
      stateRef.current = merged;

      const payload: PersistedErpState = {
        ...(merged.baseState || {}),
        version: 1,
        initialized: true,
        updatedAt: Date.now(),
        academicSession: merged.academicSession,
        selectedClass: merged.selectedClass,
        selectedExam: merged.selectedExam,
        liveExamId: merged.liveExamId,
        ...(Array.isArray(merged.liveCoScholasticExamIds)
          ? { liveCoScholasticExamIds: merged.liveCoScholasticExamIds }
          : {}),
        classes: merged.classes,
        examConfigs: merged.examConfigs,
        students: merged.students,
        examMarksStore: merged.examMarksStore,
        examBreakdownsStore: merged.examBreakdownsStore,
        examRemarksStore: merged.examRemarksStore,
      };
      stateRef.current.baseState = payload;
      setCachedErpSnapshot({
        state: payload,
        etag: null,
        role,
        username: username || 'admin',
      });

      const dirtyExams = Array.isArray(options?.dirtyExams) ? options.dirtyExams : [];
      const forceOverwrite = Boolean(options?.forceOverwrite);

      void pendingDeltaPromiseRef.current.then(async () => {
        const baseUpdatedAt = serverBaseUpdatedAtRef.current;
        try {
          const res = await fetch('/api/erp-state', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getAdminAuthHeaders(),
            },
            credentials: 'same-origin',
            body: JSON.stringify({
              state: payload,
              dirtyExams,
              ...(baseUpdatedAt > 0 ? { baseUpdatedAt } : {}),
              ...(forceOverwrite ? { forceOverwrite: true } : {}),
            }),
          });
          if (res.ok) {
            const data = await res.json().catch(() => null);
            if (typeof data?.updatedAt === 'number') {
              serverBaseUpdatedAtRef.current = Math.max(
                serverBaseUpdatedAtRef.current,
                data.updatedAt
              );
              payload.updatedAt = data.updatedAt;
              if (stateRef.current.baseState) {
                stateRef.current.baseState = {
                  ...stateRef.current.baseState,
                  updatedAt: data.updatedAt,
                };
              }
              setCachedErpSnapshot({
                state: payload,
                etag: null,
                role,
                username: username || 'admin',
              });
            }
          } else if (res.status === 409) {
            showToast('Newer marks found on server — refreshing latest data.');
            void refreshFromServerRef.current?.();
          }
        } catch {
          // ignore transient network error
        }
      });
    },
    [role, username, showToast]
  );

  const sendMarkDeltas = useCallback((deltas: MarkDeltaItem[]) => {
    if (deltas.length === 0) return;
    const reqPromise = pendingDeltaPromiseRef.current
      .then(async () => {
        const res = await fetch('/api/marks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(),
          },
          credentials: 'same-origin',
          body: JSON.stringify({ deltas }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (typeof data?.updatedAt === 'number') {
            serverBaseUpdatedAtRef.current = Math.max(
              serverBaseUpdatedAtRef.current,
              data.updatedAt
            );
          }
        }
      })
      .catch(() => {});
    pendingDeltaPromiseRef.current = reqPromise;
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (initialSession?.authenticated) {
      void refreshFromServer();
      return () => {
        cancelled = true;
      };
    }

    const shouldProbeSession = !initialSession || Boolean(getStoredAdminToken());
    if (!shouldProbeSession) {
      setAuthChecked(true);
      return () => {
        cancelled = true;
      };
    }

    async function restoreSession() {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          headers: getAdminAuthHeaders(),
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.authenticated) {
          if (typeof data.token === 'string' && data.token) {
            setStoredAdminSession(
              data.token,
              data.role,
              data.username || data.role,
              data.teacherProfile || null
            );
          }
          setAuthenticated(true);
          setRole(data.role === 'teacher' ? 'teacher' : 'admin');
          setUsername(data.username || data.role || 'admin');
          setTeacherProfile(data.teacherProfile || null);
          if (data.role === 'teacher' && isCoScholasticSpecialist(data.teacherProfile || null)) {
            router.replace('/remarks');
          }
          if (data.erpState && data.erpState.initialized) {
            hydrateFromState(data.erpState);
          } else {
            void refreshFromServer();
          }
        }
      } catch {
        // stay on login
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [hydrateFromState, initialSession, refreshFromServer, router]);

  const handleAuthenticated = useCallback(
    (
      nextRole: 'admin' | 'teacher',
      nextUsername: string,
      nextTeacherProfile: TeacherProfile | null,
      initialErpState: PersistedErpState | null = null
    ) => {
      setAuthenticated(true);
      setRole(nextRole);
      setUsername(nextUsername);
      setTeacherProfile(nextTeacherProfile);
      if (nextRole === 'teacher' && isCoScholasticSpecialist(nextTeacherProfile)) {
        router.replace('/remarks');
        return;
      }
      if (initialErpState) {
        hydrateFromState(initialErpState);
      } else {
        void refreshFromServer();
      }
    },
    [hydrateFromState, refreshFromServer, router]
  );

  const handleLogout = useCallback(() => {
    const authHeaders = getAdminAuthHeaders();
    clearStoredAdminToken();
    clearCachedErpSnapshot();
    markManualLogoutForTab();
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...authHeaders,
      },
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => {});
    setAuthenticated(false);
    setTeacherProfile(null);
  }, []);

  const dynamicClassSections = useMemo(() => classes.map((c) => c.section), [classes]);
  const getClassGradeLabel = useCallback(
    (section: string) => formatClassGradeShortLabel(classes, section),
    [classes]
  );

  const handleAddStudent = useCallback(
    (input: {
      name: string;
      rollNo: string;
      section: string;
      dob?: string;
      fatherName?: string;
      motherName?: string;
      house?: string;
      height?: string;
      weight?: string;
      attendance?: string;
      attendanceOutOf?: string;
    }) => {
      const grade =
        getGradeForSection(stateRef.current.classes, input.section) ||
        getDefaultClassNumberForSection(input.section);
      const newStudent: StudentReportRow = {
        id: `STU-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim(),
        rollNo: input.rollNo.trim(),
        admissionNo: `SVA-${Date.now().toString().slice(-5)}`,
        class: grade,
        section: input.section,
        dob: input.dob || '',
        fatherName: input.fatherName || '',
        motherName: input.motherName || '',
        house: input.house || '',
        height: input.height || '',
        weight: input.weight || '',
        attendance: formatAttendanceParts(input.attendance || '', input.attendanceOutOf || ''),
        marks: {},
        breakdowns: {},
        subjectRemarks: {},
      };
      const nextStudents = [...stateRef.current.students, newStudent];
      setStudents(nextStudents);
      sendMarkDeltas([{ kind: 'student_upsert', student: newStudent }]);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
      showToast(`Added student ${newStudent.name}`);
    },
    [persistSnapshot, sendMarkDeltas, showToast]
  );

  const handleUpdateStudent = useCallback(
    (studentId: string, patch: Partial<StudentReportRow>) => {
      let updatedStudent: StudentReportRow | null = null;
      const nextStudents = stateRef.current.students.map((st) => {
        if (st.id !== studentId) return st;
        updatedStudent = { ...st, ...patch };
        return updatedStudent;
      });
      if (!updatedStudent) return;
      setStudents(nextStudents);
      sendMarkDeltas([{ kind: 'student_upsert', student: updatedStudent }]);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
    },
    [persistSnapshot, sendMarkDeltas]
  );

  const handleUpdateStudentsBatch = useCallback(
    (patchesByStudentId: Record<string, Partial<StudentReportRow>>) => {
      const deltas: MarkDeltaItem[] = [];
      const nextStudents = stateRef.current.students.map((st) => {
        const patch = patchesByStudentId[st.id];
        if (!patch) return st;
        const merged = { ...st, ...patch };
        deltas.push({ kind: 'student_upsert', student: merged });
        return merged;
      });
      setStudents(nextStudents);
      if (deltas.length > 0) sendMarkDeltas(deltas);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
    },
    [persistSnapshot, sendMarkDeltas]
  );

  const handleAddStudentsBatch = useCallback(
    (
      inputs: Array<{
        name: string;
        rollNo: string;
        section: string;
        dob?: string;
        fatherName?: string;
        motherName?: string;
        house?: string;
        height?: string;
        weight?: string;
        attendance?: string;
        attendanceOutOf?: string;
      }>
    ) => {
      const now = Date.now();
      const created: StudentReportRow[] = inputs.map((inp, idx) => ({
        id: `STU-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: inp.name.trim(),
        rollNo: inp.rollNo.trim(),
        admissionNo: `SVA-${(now + idx).toString().slice(-5)}`,
        class:
          getGradeForSection(stateRef.current.classes, inp.section) ||
          getDefaultClassNumberForSection(inp.section),
        section: inp.section,
        dob: inp.dob || '',
        fatherName: inp.fatherName || '',
        motherName: inp.motherName || '',
        house: inp.house || '',
        height: inp.height || '',
        weight: inp.weight || '',
        attendance: formatAttendanceParts(inp.attendance || '', inp.attendanceOutOf || ''),
        marks: {},
        breakdowns: {},
        subjectRemarks: {},
      }));
      const nextStudents = [...stateRef.current.students, ...created];
      setStudents(nextStudents);
      sendMarkDeltas(created.map((student) => ({ kind: 'student_upsert', student })));
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
      showToast(`Added ${created.length} students`);
    },
    [persistSnapshot, sendMarkDeltas, showToast]
  );

  const handleBulkImportStudents = useCallback(
    (params: {
      targetSection: string;
      replaceExisting: boolean;
      candidates: BulkStudentCandidate[];
    }) => {
      const now = Date.now();
      const grade =
        getGradeForSection(stateRef.current.classes, params.targetSection) ||
        getDefaultClassNumberForSection(params.targetSection);
      const base = params.replaceExisting
        ? stateRef.current.students.filter((s) => s.section !== params.targetSection)
        : [...stateRef.current.students];
      const imported: StudentReportRow[] = params.candidates.map((c, idx) => ({
        id: `STU-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: c.name,
        rollNo: c.rollNo,
        admissionNo: `SVA-${(now + idx).toString().slice(-5)}`,
        class: grade,
        section: params.targetSection,
        dob: c.dob || '',
        fatherName: c.fatherName || '',
        motherName: c.motherName || '',
        house: c.house || '',
        height: c.height || '',
        weight: c.weight || '',
        attendance: c.attendance || '',
        marks: {},
        breakdowns: {},
        subjectRemarks: {},
      }));
      const nextStudents = [...base, ...imported];
      setStudents(nextStudents);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
      showToast(`Imported ${imported.length} students into ${params.targetSection}`);
    },
    [persistSnapshot, showToast]
  );

  const handleBulkUpdateAttendanceOutOf = useCallback(
    (section: string, outOf: string) => {
      const deltas: MarkDeltaItem[] = [];
      const nextStudents = stateRef.current.students.map((st) => {
        if (st.section !== section) return st;
        const parsed = parseAttendanceParts(st.attendance);
        const merged = { ...st, attendance: formatAttendanceParts(parsed.present, outOf) };
        deltas.push({ kind: 'student_upsert', student: merged });
        return merged;
      });
      setStudents(nextStudents);
      sendMarkDeltas(deltas);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
      showToast(`Updated total working days (${outOf}) for ${section}`);
    },
    [persistSnapshot, sendMarkDeltas, showToast]
  );

  const handleDeleteStudent = useCallback(
    (studentId: string) => {
      const nextStudents = stateRef.current.students.filter((st) => st.id !== studentId);
      setStudents(nextStudents);
      sendMarkDeltas([{ kind: 'student_delete', studentId }]);
      persistSnapshot({ students: nextStudents }, { dirtyExams: [] });
      showToast('Removed student');
    },
    [persistSnapshot, sendMarkDeltas, showToast]
  );

  const syncStoresForExam = useCallback(
    (examId: string, updatedRoster: StudentReportRow[]) => {
      const nextMarksMap: Record<string, Record<string, number | 'AB' | null>> = {};
      const nextBdsMap: Record<string, Record<string, SubjectBreakdown>> = {};
      updatedRoster.forEach((st) => {
        nextMarksMap[st.id] = { ...st.marks };
        nextBdsMap[st.id] = { ...(st.breakdowns || {}) };
      });
      const nextMarksStore = { ...stateRef.current.examMarksStore, [examId]: nextMarksMap };
      const nextBdsStore = { ...stateRef.current.examBreakdownsStore, [examId]: nextBdsMap };
      return { nextMarksStore, nextBdsStore };
    },
    []
  );

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
          <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          Loading School Settings…
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return <AdminLoginScreen onAuthenticated={handleAuthenticated} />;
  }

  if (isSpecialist) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
          <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          Opening Page 3 Remarks…
        </div>
      </div>
    );
  }

  if (role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 max-w-sm text-center space-y-3">
          <h1 className="text-base font-bold text-slate-900">Administrator Access Only</h1>
          <p className="text-xs text-slate-600">
            School Settings are restricted to administrators.
          </p>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer"
          >
            Back to Workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col pb-16 md:pb-8">
      <ErpStandaloneHeader
        activeSection="settings"
        username={username}
        onLogout={handleLogout}
      />

      <main className="flex-1 w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-6 pt-4">
        <AppSelfHealingBoundary
          scope="route-settings"
          moduleLabel="School Settings"
          inline
          onSwitchSafeView={() => router.push('/')}
        >
          <AdminConfigPanel
            examConfigs={examConfigs}
            activeExamId={selectedExam}
            liveExamId={liveExamId}
            liveCoScholasticExamIds={liveCoScholasticExamIds}
            academicSession={academicSession}
            onSetLiveExam={(examId) => {
              setLiveExamId(examId);
              sendMarkDeltas([{ kind: 'live_exam_change', liveExamId: examId }]);
              persistSnapshot({ liveExamId: examId }, { dirtyExams: [] });
              showToast(`Set ${examId} as Live Exam for teachers`);
            }}
            onSetLiveCoScholasticExams={(examIds) => {
              const sanitized = resolveLiveCoScholasticExamIds({
                liveCoScholasticExamIds: examIds,
                liveExamId: stateRef.current.liveExamId,
                examConfigs: stateRef.current.examConfigs,
              });
              setLiveCoScholasticExamIds(sanitized);
              sendMarkDeltas([{ kind: 'live_coscholastic_exams_change', examIds: sanitized }]);
              persistSnapshot({ liveCoScholasticExamIds: sanitized }, { dirtyExams: [] });
              showToast(
                sanitized.length > 0
                  ? `Page 3 specialist live exams: ${sanitized.join(', ')}`
                  : 'Paused Page 3 specialist editing for all SA exams'
              );
            }}
            selectedClass={selectedClass}
            classes={classes}
            onAddClass={(grade, section) => {
              const res = addClassDefinition(stateRef.current.classes, grade, section);
              if (res.error || !res.created) {
                showToast(res.error || 'Could not add class');
                return false;
              }
              setClasses(res.classes);
              persistSnapshot({ classes: res.classes }, { dirtyExams: [] });
              showToast(`Added class ${formatClassGradeShortLabel(res.classes, res.created.section)}`);
              return true;
            }}
            onEditClass={(classId, nextGrade, nextSection) => {
              const previousClass = stateRef.current.classes.find((c) => c.id === classId);
              const res = updateClassDefinition({
                classes: stateRef.current.classes,
                students: stateRef.current.students,
                examConfigs: stateRef.current.examConfigs,
                selectedClass: stateRef.current.selectedClass,
                exportClass: stateRef.current.selectedClass,
                classId,
                nextGrade,
                nextSection,
              });
              if (res.error) {
                showToast(res.error);
                return false;
              }
              setClasses(res.classes);
              setStudents(res.students);
              setExamConfigs(res.examConfigs);
              setSelectedClass(res.selectedClass);
              persistSnapshot(
                {
                  classes: res.classes,
                  students: res.students,
                  examConfigs: res.examConfigs,
                  selectedClass: res.selectedClass,
                },
                { dirtyExams: [] }
              );
              const trimmedNextSection = nextSection.trim();
              if (previousClass && !sectionsMatch(previousClass.section, trimmedNextSection)) {
                fetch('/api/users', {
                  method: 'PATCH',
                  headers: {
                    'Content-Type': 'application/json',
                    ...getAdminAuthHeaders(),
                  },
                  body: JSON.stringify({
                    action: 'renameClass',
                    oldSection: previousClass.section,
                    newSection: trimmedNextSection,
                  }),
                })
                  .then((r) => {
                    if (r.ok) setTeacherMappingsVersion((v) => v + 1);
                  })
                  .catch(() => {});
              }
              showToast(`Updated class ${formatClassGradeShortLabel(res.classes, trimmedNextSection)}`);
              return true;
            }}
            onDeleteClass={(classId) => {
              const deletedClass = stateRef.current.classes.find((c) => c.id === classId);
              const res = deleteClassDefinition({
                classes: stateRef.current.classes,
                students: stateRef.current.students,
                examConfigs: stateRef.current.examConfigs,
                examMarksStore: stateRef.current.examMarksStore,
                examBreakdownsStore: stateRef.current.examBreakdownsStore,
                selectedClass: stateRef.current.selectedClass,
                exportClass: stateRef.current.selectedClass,
                classId,
              });
              if (res.error) {
                showToast(res.error);
                return false;
              }
              setClasses(res.classes);
              setStudents(res.students);
              setExamConfigs(res.examConfigs);
              setSelectedClass(res.selectedClass);
              persistSnapshot(
                {
                  classes: res.classes,
                  students: res.students,
                  examConfigs: res.examConfigs,
                  examMarksStore: res.examMarksStore,
                  examBreakdownsStore: res.examBreakdownsStore,
                  selectedClass: res.selectedClass,
                },
                { dirtyExams: ['*'] }
              );
              if (deletedClass) {
                fetch('/api/users', {
                  method: 'PATCH',
                  headers: {
                    'Content-Type': 'application/json',
                    ...getAdminAuthHeaders(),
                  },
                  body: JSON.stringify({
                    action: 'deleteClass',
                    section: deletedClass.section,
                  }),
                })
                  .then((r) => {
                    if (r.ok) setTeacherMappingsVersion((v) => v + 1);
                  })
                  .catch(() => {});
              }
              showToast(
                res.removedStudentsCount > 0
                  ? `Deleted class (${res.removedStudentsCount} students removed)`
                  : 'Deleted class'
              );
              return true;
            }}
            onAddStudentFromSettings={handleAddStudent}
            onUpdateStudent={handleUpdateStudent}
            onUpdateStudentsBatch={handleUpdateStudentsBatch}
            onAddStudentsBatch={handleAddStudentsBatch}
            onBulkImportStudents={handleBulkImportStudents}
            onBulkUpdateAttendanceOutOf={handleBulkUpdateAttendanceOutOf}
            onDeleteStudent={handleDeleteStudent}
            onUpdateExamConfig={(examId, updated, classScope) => {
              const prevExamCfg = stateRef.current.examConfigs[examId] || INITIAL_EXAM_CONFIGS[examId];
              const nextConfigs = { ...stateRef.current.examConfigs, [examId]: updated };
              setExamConfigs(nextConfigs);

              const currentStoreMarks = stateRef.current.examMarksStore[examId] || {};
              const currentStoreBds = stateRef.current.examBreakdownsStore[examId] || {};
              const updatedForStore = stateRef.current.students.map((st) => {
                const stSourceMarks =
                  examId === stateRef.current.selectedExam
                    ? { ...st.marks }
                    : currentStoreMarks[st.id]
                      ? { ...currentStoreMarks[st.id] }
                      : {};
                const stSourceBds =
                  examId === stateRef.current.selectedExam
                    ? { ...(st.breakdowns || {}) }
                    : currentStoreBds[st.id]
                      ? { ...currentStoreBds[st.id] }
                      : {};

                if (
                  classScope &&
                  classScope !== 'ALL' &&
                  st.section !== classScope &&
                  st.class !== classScope &&
                  getClassGradeFromSection(st.section, stateRef.current.classes) !== classScope
                ) {
                  return { ...st, marks: stSourceMarks, breakdowns: stSourceBds };
                }

                const prevEffCfg = prevExamCfg
                  ? getEffectiveExamConfigForClass(prevExamCfg, st.section, stateRef.current.classes)
                  : undefined;
                const effectiveCfg = getEffectiveExamConfigForClass(
                  updated,
                  st.section,
                  stateRef.current.classes
                );
                const nextMarks = { ...stSourceMarks };
                const nextBreakdowns = { ...stSourceBds };

                effectiveCfg.subjects.forEach((sub) => {
                  const prevSub = prevEffCfg?.subjects.find(
                    (ps) => ps.name.toLowerCase() === sub.name.toLowerCase()
                  );
                  const oldMax = prevSub?.maxMarks || (isPtExam(examId) ? 25 : 100);
                  const newMax = sub.maxMarks || (isPtExam(examId) ? 25 : 100);

                  if (sub.components && sub.components.length > 1) {
                    let bd: SubjectBreakdown | undefined = nextBreakdowns[sub.name];
                    if (!bd || oldMax !== newMax) {
                      bd = syncBreakdownWithTotal(
                        nextMarks[sub.name],
                        sub.name,
                        st.section,
                        sub.components,
                        bd
                      );
                    } else {
                      const clamped: SubjectBreakdown = { ...bd };
                      sub.components.forEach((c) => {
                        const val = clamped[c.key];
                        if (typeof val === 'number' && val > c.maxMarks) {
                          clamped[c.key] = c.maxMarks;
                        }
                      });
                      bd = clamped;
                    }
                    if (bd) {
                      nextBreakdowns[sub.name] = bd;
                      nextMarks[sub.name] = computeSubjectTotalFromBreakdown(
                        sub.name,
                        st.section,
                        bd,
                        sub.components
                      );
                    } else {
                      delete nextBreakdowns[sub.name];
                    }
                  } else {
                    delete nextBreakdowns[sub.name];
                    const curVal = nextMarks[sub.name];
                    if (typeof curVal === 'number' && newMax > 0 && (oldMax !== newMax || curVal > newMax)) {
                      const srcMax =
                        curVal > oldMax
                          ? curVal > 50
                            ? 100
                            : curVal > 25
                              ? 50
                              : 25
                          : oldMax;
                      nextMarks[sub.name] = Math.min(
                        newMax,
                        Math.max(0, Math.round((curVal / srcMax) * newMax))
                      );
                    } else if (
                      (curVal === undefined || curVal === null) &&
                      isPtExam(examId) &&
                      hasCsInPtExam(
                        st.section,
                        st.class || getGradeForSection(stateRef.current.classes, st.section)
                      )
                    ) {
                      const baseVal =
                        examId === stateRef.current.selectedExam ? st.marks[sub.name] : undefined;
                      if (typeof baseVal === 'number') {
                        const srcMax = baseVal > 50 ? 100 : baseVal > 25 ? 50 : 25;
                        nextMarks[sub.name] = Math.min(
                          newMax,
                          Math.max(0, Math.round((baseVal / srcMax) * newMax))
                        );
                      }
                    }
                  }
                });

                return { ...st, marks: nextMarks, breakdowns: nextBreakdowns };
              });

              const { nextMarksStore, nextBdsStore } = syncStoresForExam(examId, updatedForStore);
              const cfgDeltas: MarkDeltaItem[] = [
                { kind: 'exam_config_upsert', examId, examConfig: updated },
              ];
              if (examId === stateRef.current.selectedExam) {
                cfgDeltas.push(
                  ...buildDiffMarkDeltasForStudents({
                    prevStudents: stateRef.current.students,
                    nextStudents: updatedForStore,
                    examId,
                  })
                );
                setStudents(updatedForStore);
                sendMarkDeltas(cfgDeltas);
                persistSnapshot(
                  {
                    examConfigs: nextConfigs,
                    students: updatedForStore,
                    examMarksStore: nextMarksStore,
                    examBreakdownsStore: nextBdsStore,
                  },
                  { dirtyExams: [examId] }
                );
              } else {
                sendMarkDeltas(cfgDeltas);
                persistSnapshot(
                  {
                    examConfigs: nextConfigs,
                    examMarksStore: nextMarksStore,
                    examBreakdownsStore: nextBdsStore,
                  },
                  { dirtyExams: [examId] }
                );
              }
              showToast(
                `Updated ${updated.name}${
                  classScope && classScope !== 'ALL' ? ` (${classScope})` : ' (All Classes)'
                }`
              );
            }}
            onApplyLinkedInternalExam={(
              targetExamId: string,
              targetSubjectScope: string,
              component: InternalComponentConfig,
              classScope?: string
            ) => {
              const linkedExamId = component.linkedExamId;
              if (!linkedExamId) return;
              const maxMarks = component.maxMarks;
              const compKey = component.key;
              const sourceStore = stateRef.current.examMarksStore[linkedExamId] || {};
              const sourceExamCfg = stateRef.current.examConfigs[linkedExamId];
              const baseTargetCfg = stateRef.current.examConfigs[targetExamId];
              const targetStoreMarks = stateRef.current.examMarksStore[targetExamId] || {};
              const targetStoreBds = stateRef.current.examBreakdownsStore[targetExamId] || {};
              const targetSubNames =
                targetSubjectScope === 'ALL' || targetSubjectScope === '__ALL__'
                  ? (baseTargetCfg?.subjects || []).map((s) => s.name)
                  : [targetSubjectScope];

              const updatedTargetRoster = stateRef.current.students.map((st) => {
                const stTargetMarks =
                  targetExamId === stateRef.current.selectedExam
                    ? { ...st.marks }
                    : targetStoreMarks[st.id]
                      ? { ...targetStoreMarks[st.id] }
                      : {};
                const stTargetBds =
                  targetExamId === stateRef.current.selectedExam
                    ? { ...(st.breakdowns || {}) }
                    : targetStoreBds[st.id]
                      ? { ...targetStoreBds[st.id] }
                      : {};

                if (
                  classScope &&
                  classScope !== 'ALL' &&
                  st.section !== classScope &&
                  st.class !== classScope &&
                  getClassGradeFromSection(st.section, stateRef.current.classes) !== classScope
                ) {
                  return { ...st, marks: stTargetMarks, breakdowns: stTargetBds };
                }

                const stSourceMarks =
                  linkedExamId === stateRef.current.selectedExam
                    ? st.marks
                    : sourceStore[st.id] || {};
                const nextBreakdowns = { ...stTargetBds };
                const nextMarks = { ...stTargetMarks };
                const effectiveSourceCfg = sourceExamCfg
                  ? getEffectiveExamConfigForClass(
                      sourceExamCfg,
                      st.section,
                      stateRef.current.classes
                    )
                  : undefined;
                const effectiveTargetCfg = baseTargetCfg
                  ? getEffectiveExamConfigForClass(
                      baseTargetCfg,
                      st.section,
                      stateRef.current.classes
                    )
                  : undefined;

                targetSubNames.forEach((subName) => {
                  const srcMax =
                    effectiveSourceCfg?.subjects.find((s) => s.name === subName)?.maxMarks || 20;
                  const rawSrcMark = stSourceMarks[subName];
                  const currentBd =
                    nextBreakdowns[subName] ||
                    generateDefaultBreakdown(nextMarks[subName], subName, st.section);

                  const scaledVal: number | 'AB' | null =
                    rawSrcMark === 'AB'
                      ? 'AB'
                      : typeof rawSrcMark === 'number'
                        ? Math.min(maxMarks, Math.max(0, Math.round((rawSrcMark / srcMax) * maxMarks)))
                        : currentBd[compKey] ?? null;

                  const updatedBd: SubjectBreakdown = { ...currentBd, [compKey]: scaledVal };
                  nextBreakdowns[subName] = updatedBd;
                  const subCfg = effectiveTargetCfg?.subjects.find((s) => s.name === subName);
                  nextMarks[subName] = computeSubjectTotalFromBreakdown(
                    subName,
                    st.section,
                    updatedBd,
                    subCfg?.components
                  );
                });

                return { ...st, marks: nextMarks, breakdowns: nextBreakdowns };
              });

              const { nextMarksStore, nextBdsStore } = syncStoresForExam(
                targetExamId,
                updatedTargetRoster
              );
              if (targetExamId === stateRef.current.selectedExam) {
                const linkedDeltas = buildDiffMarkDeltasForStudents({
                  prevStudents: stateRef.current.students,
                  nextStudents: updatedTargetRoster,
                  examId: targetExamId,
                });
                setStudents(updatedTargetRoster);
                sendMarkDeltas(linkedDeltas);
                persistSnapshot(
                  {
                    students: updatedTargetRoster,
                    examMarksStore: nextMarksStore,
                    examBreakdownsStore: nextBdsStore,
                  },
                  { dirtyExams: [targetExamId] }
                );
              } else {
                persistSnapshot(
                  {
                    examMarksStore: nextMarksStore,
                    examBreakdownsStore: nextBdsStore,
                  },
                  { dirtyExams: [targetExamId] }
                );
              }
            }}
            onRenameSubject={(examId, oldName, newName) => {
              const migrated = migrateRenamedSubjectInStudents({
                students: stateRef.current.students,
                examMarksStore: stateRef.current.examMarksStore,
                examBreakdownsStore: stateRef.current.examBreakdownsStore,
                examRemarksStore: stateRef.current.examRemarksStore,
                examId,
                activeExamId: stateRef.current.selectedExam,
                oldName,
                newName,
              });
              setStudents(migrated.students);
              persistSnapshot(
                {
                  students: migrated.students,
                  examMarksStore: migrated.examMarksStore,
                  examBreakdownsStore: migrated.examBreakdownsStore,
                  examRemarksStore: migrated.examRemarksStore,
                },
                { dirtyExams: [examId] }
              );
              if (!subjectsMatch(oldName, newName)) {
                fetch('/api/users', {
                  method: 'PATCH',
                  headers: {
                    'Content-Type': 'application/json',
                    ...getAdminAuthHeaders(),
                  },
                  body: JSON.stringify({
                    action: 'renameSubject',
                    oldSubject: oldName,
                    newSubject: newName,
                  }),
                })
                  .then((r) => {
                    if (r.ok) setTeacherMappingsVersion((v) => v + 1);
                  })
                  .catch(() => {});
              }
            }}
            onCreateNewExam={(newExam) => {
              const nextConfigs = { ...stateRef.current.examConfigs, [newExam.id]: newExam };
              setExamConfigs(nextConfigs);
              setSelectedExam(newExam.id);
              sendMarkDeltas([{ kind: 'exam_config_upsert', examId: newExam.id, examConfig: newExam }]);
              persistSnapshot(
                { examConfigs: nextConfigs, selectedExam: newExam.id },
                { dirtyExams: [newExam.id] }
              );
              showToast(`Created new test ${newExam.name}`);
            }}
            onDeleteExam={(examId) => {
              const nextConfigs = { ...stateRef.current.examConfigs };
              delete nextConfigs[examId];
              const remainingIds = Object.keys(nextConfigs);
              const fallbackExamId = remainingIds[0] || '';
              const nextMarks = { ...stateRef.current.examMarksStore };
              delete nextMarks[examId];
              const nextBds = { ...stateRef.current.examBreakdownsStore };
              delete nextBds[examId];
              const nextRems = { ...stateRef.current.examRemarksStore };
              delete nextRems[examId];
              const nextLive =
                stateRef.current.liveExamId === examId && fallbackExamId
                  ? fallbackExamId
                  : stateRef.current.liveExamId;
              const nextSelected =
                stateRef.current.selectedExam === examId && fallbackExamId
                  ? fallbackExamId
                  : stateRef.current.selectedExam;

              setExamConfigs(nextConfigs);
              setLiveExamId(nextLive);
              setSelectedExam(nextSelected);
              persistSnapshot(
                {
                  examConfigs: nextConfigs,
                  examMarksStore: nextMarks,
                  examBreakdownsStore: nextBds,
                  examRemarksStore: nextRems,
                  liveExamId: nextLive,
                  selectedExam: nextSelected,
                },
                { dirtyExams: [examId] }
              );
              showToast(`Deleted test ${examId}`);
            }}
            onSetActiveExam={(examId) => {
              setSelectedExam(examId);
              persistSnapshot({ selectedExam: examId }, { dirtyExams: [] });
              showToast(`Activated test ${examId}`);
            }}
            onResetDefaults={async () => {
              const { ALL_SVA_STUDENTS } = await import('@/lib/sva-students-data');
              const fresh = createDefaultErpState(
                INITIAL_EXAM_CONFIGS,
                ALL_SVA_STUDENTS,
                getDefaultClassNumberForSection
              );
              if (typeof window !== 'undefined') {
                try {
                  Object.values(SVA_STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
                } catch {}
              }
              try {
                await fetch('/api/erp-state', {
                  method: 'DELETE',
                  headers: { ...getAdminAuthHeaders() },
                });
              } catch {}
              hydrateFromState(fresh);
              showToast('Reset exam configurations and storage to defaults');
            }}
            onOpenClearMarksRemarks={() => setIsClearModalOpen(true)}
            showToast={showToast}
            onBackupRestored={() => {
              setTeacherMappingsVersion((v) => v + 1);
              window.location.reload();
            }}
            onDataRefresh={() => {
              void refreshFromServer();
            }}
            students={students}
            svaAllClasses={dynamicClassSections}
            svaSubjects={SVA_SUBJECTS}
            getClassGradeLabel={getClassGradeLabel}
            teacherMappingsVersion={teacherMappingsVersion}
          />
        </AppSelfHealingBoundary>
      </main>

      {isClearModalOpen && (
        <ClearMarksRemarksModal
          isOpen={isClearModalOpen}
          onClose={() => setIsClearModalOpen(false)}
          classes={classes}
          examConfigs={examConfigs}
          students={students}
          initialSection="all"
          initialExam="ALL"
          preset="all"
          onConfirm={(options: ClearDataOptions) => {
            const res = applyClearErpData({
              students: stateRef.current.students,
              examConfigs: stateRef.current.examConfigs,
              examMarksStore: stateRef.current.examMarksStore,
              examBreakdownsStore: stateRef.current.examBreakdownsStore,
              examRemarksStore: stateRef.current.examRemarksStore,
              activeExamId: stateRef.current.selectedExam,
              selectedStudentId: stateRef.current.students[0]?.id || '',
              options,
            });
            setStudents(res.students);
            persistSnapshot(
              {
                students: res.students,
                examMarksStore: res.examMarksStore,
                examBreakdownsStore: res.examBreakdownsStore,
                examRemarksStore: res.examRemarksStore,
              },
              {
                dirtyExams: options.targetExam === 'ALL' ? ['*'] : [options.targetExam],
                forceOverwrite: true,
              }
            );
            setIsClearModalOpen(false);
            showToast(res.summaryMessage || 'Cleared selected marks/remarks data.');
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 no-print"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
