'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import AdminLoginScreen from '@/components/AdminLoginScreen';
import AppSelfHealingBoundary from '@/components/AppSelfHealingBoundary';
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
  computeStudentResult,
  getEffectiveExamConfigForClass,
  type ClassDefinition,
  type ComputedStudentResult,
  type ExamConfig,
  type StudentReportRow,
} from '@/lib/report-card-types';
import { INITIAL_EXAM_CONFIGS } from '@/lib/sva-defaults';
import { persistTemplatesAndAssignmentsToServer } from '@/lib/asset-client';

const SCHOOL_LOGO_SRC = '/school_logo.png';
import {
  getDefaultReportCardTemplates,
  type ExamTemplateAssignmentMap,
  type ReportCardTemplateConfig,
} from '@/lib/report-card-template';
import type { PersistedErpState } from '@/lib/erp-persistence';
import type {
  ReportCardCatalogSpec,
  ReportCardRemarksOption,
} from '@/lib/report-card-catalog-50';
import { isCoScholasticSpecialist, type TeacherProfile } from '@/lib/teacher-permissions';
import {
  clearCachedErpSnapshot,
  getCachedErpSnapshot,
  prefetchErpState,
  setCachedErpSnapshot,
} from '@/lib/erp-client-cache';

import { resilientImport } from '@/lib/resilient-dynamic';

const ReportCardTemplateDesigner = dynamic(
  () =>
    resilientImport(() => import('@/components/ReportCardTemplateDesigner')).then(
      (mod) => mod.ReportCardTemplateDesigner
    ),
  {
    ssr: false,
    loading: () => (
      <div className="w-full flex-1 min-h-[420px] py-20 text-center text-sm text-slate-600 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
        Loading Report Card Designer…
      </div>
    ),
  }
);

const ReportCardTemplateGalleryModal = dynamic(
  () => resilientImport(() => import('@/components/ReportCardTemplateGalleryModal')),
  { ssr: false }
);

interface ReportCardDesignerRouteShellProps {
  initialSession?: InitialServerSession;
}

export default function ReportCardDesignerRouteShell({
  initialSession,
}: ReportCardDesignerRouteShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedExam = searchParams.get('exam') || '';
  const requestedStudent = searchParams.get('student') || '';
  const openGalleryOnMount = searchParams.get('gallery') === '1';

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

  const initialCachedSnapshot =
    typeof window !== 'undefined' && initialSession?.authenticated
      ? getCachedErpSnapshot(initialSession.role, initialSession.username)?.state ?? null
      : null;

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
  const [erpState, setErpState] = useState<PersistedErpState | null>(initialCachedSnapshot);

  const isSpecialist =
    authenticated && role === 'teacher' && isCoScholasticSpecialist(teacherProfile);

  useEffect(() => {
    if (isSpecialist) {
      router.replace('/remarks');
    }
  }, [isSpecialist, router]);

  const [selectedExam, setSelectedExam] = useState<string>(
    requestedExam || initialCachedSnapshot?.selectedExam || 'PT-1'
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    requestedStudent || initialCachedSnapshot?.students?.[0]?.id || ''
  );
  const [templates, setTemplates] = useState<ReportCardTemplateConfig[]>(() =>
    initialCachedSnapshot?.reportCardTemplates &&
    initialCachedSnapshot.reportCardTemplates.length > 0
      ? initialCachedSnapshot.reportCardTemplates
      : getDefaultReportCardTemplates()
  );
  const [assignments, setAssignments] = useState<ExamTemplateAssignmentMap>(
    () => initialCachedSnapshot?.examTemplateAssignments || {}
  );
  const templatesRef = useRef<ReportCardTemplateConfig[]>(templates);
  const [isGalleryOpen, setIsGalleryOpen] = useState(openGalleryOnMount);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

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

  useEffect(() => {
    templatesRef.current = templates;
  }, [templates]);

  const hydrateFromState = useCallback(
    (st: PersistedErpState | null) => {
      if (!st || !st.initialized) return;
      setErpState(st);
      const validExamIds = Object.keys(st.examConfigs || {});
      const pickedExam =
        requestedExam && validExamIds.includes(requestedExam)
          ? requestedExam
          : st.selectedExam && validExamIds.includes(st.selectedExam)
            ? st.selectedExam
            : validExamIds[0] || 'PT-1';
      setSelectedExam(pickedExam);

      if (Array.isArray(st.reportCardTemplates) && st.reportCardTemplates.length > 0) {
        setTemplates(st.reportCardTemplates);
        templatesRef.current = st.reportCardTemplates;
      }
      if (st.examTemplateAssignments && typeof st.examTemplateAssignments === 'object') {
        setAssignments(st.examTemplateAssignments);
      }
      if (requestedStudent && st.students?.some((s) => s.id === requestedStudent)) {
        setSelectedStudentId(requestedStudent);
      } else if (st.students?.[0]?.id) {
        setSelectedStudentId((prev) => prev || st.students[0].id);
      }
    },
    [requestedExam, requestedStudent]
  );

  const loadLatestTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/templates', {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.templates) && data.templates.length > 0) {
        setTemplates(data.templates);
        templatesRef.current = data.templates;
      }
      if (data?.examTemplateAssignments && typeof data.examTemplateAssignments === 'object') {
        setAssignments(data.examTemplateAssignments);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshFromServer = useCallback(async () => {
    try {
      const result = await prefetchErpState(role, username || 'admin');
      if (result.ok && result.state && result.state.initialized) {
        hydrateFromState(result.state);
        if (
          !result.state.reportCardTemplates ||
          result.state.reportCardTemplates.length === 0
        ) {
          void loadLatestTemplates();
        }
      }
    } catch {
      // ignore transient errors
    }
  }, [hydrateFromState, loadLatestTemplates, role, username]);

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
          void loadLatestTemplates();
        }
      } catch {
        // stay on login screen
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [hydrateFromState, initialSession, loadLatestTemplates, refreshFromServer, router]);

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
      void loadLatestTemplates();
    },
    [hydrateFromState, loadLatestTemplates, refreshFromServer, router]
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
    setErpState(null);
  }, []);

  const classes: ClassDefinition[] = useMemo(
    () => (erpState?.classes && erpState.classes.length > 0 ? erpState.classes : DEFAULT_SVA_CLASSES),
    [erpState]
  );

  const examConfigs: Record<string, ExamConfig> = useMemo(
    () =>
      erpState?.examConfigs && Object.keys(erpState.examConfigs).length > 0
        ? erpState.examConfigs
        : INITIAL_EXAM_CONFIGS,
    [erpState]
  );

  const computedResults: ComputedStudentResult[] = useMemo(() => {
    const students: StudentReportRow[] = erpState?.students || [];
    const cfg = examConfigs[selectedExam] || Object.values(examConfigs)[0];
    if (!cfg || students.length === 0) return [];
    const marksMap = erpState?.examMarksStore?.[selectedExam] || {};
    const bdMap = erpState?.examBreakdownsStore?.[selectedExam] || {};
    const remarksMap = erpState?.examRemarksStore?.[selectedExam] || {};

    return students.map((stu) => {
      const eff = getEffectiveExamConfigForClass(cfg, stu.section, classes);
      const stuMarks = marksMap[stu.id] || stu.marks || {};
      const stuBds = bdMap[stu.id] || stu.breakdowns || {};
      const stuRemarks = remarksMap[stu.id];
      return computeStudentResult(
        {
          ...stu,
          marks: stuMarks,
          breakdowns: stuBds,
          customRemarks: stuRemarks?.customRemarks ?? stu.customRemarks,
          subjectRemarks: stuRemarks?.subjectRemarks ?? stu.subjectRemarks,
        },
        eff.subjects,
        eff.totalFormula,
        eff.customFormula,
        eff.resultCriteria
      );
    });
  }, [erpState, examConfigs, selectedExam, classes]);

  const activeStudentResult = useMemo(() => {
    if (computedResults.length === 0) return null;
    return computedResults.find((r) => r.student.id === selectedStudentId) || computedResults[0];
  }, [computedResults, selectedStudentId]);

  const activeTemplateForExam = useMemo(() => {
    const assignedId = assignments[selectedExam];
    return templates.find((t) => t.id === assignedId) || templates[0];
  }, [assignments, selectedExam, templates]);

  const handleApplyCatalogTemplate = useCallback(
    async (
      spec: ReportCardCatalogSpec,
      remarksOption: ReportCardRemarksOption,
      _openInDesigner: boolean
    ) => {
      try {
        const catalogMod = await import('@/lib/report-card-catalog-50');
        const created = catalogMod.createCatalogReportCardTemplate(spec.id, {
          ...remarksOption,
          logoUrl: SCHOOL_LOGO_SRC,
        });
        const prev = templatesRef.current;
        const nextTemplates = [...prev, created];
        const nextAssignments = { ...assignments, [selectedExam]: created.id };
        setTemplates(nextTemplates);
        setAssignments(nextAssignments);
        setIsGalleryOpen(false);
        void persistTemplatesAndAssignmentsToServer({
          templates: nextTemplates,
          examTemplateAssignments: nextAssignments,
          previousTemplates: prev,
        });
        showToast(`Applied "${spec.name}" to ${selectedExam}.`);
      } catch {
        showToast('Could not load template catalog. Please try again.');
      }
    },
    [assignments, selectedExam, showToast]
  );

  const handleDownloadPdfList = useCallback(
    async (
      resultsToPrint: ComputedStudentResult[],
      filename: string,
      templateOverride?: ReportCardTemplateConfig
    ) => {
      if (resultsToPrint.length === 0) {
        showToast('No student report cards available to export.');
        return;
      }
      try {
        showToast(
          `Generating PDF (${resultsToPrint.length} report card${resultsToPrint.length === 1 ? '' : 's'})…`
        );
        const fastPdf = await import('@/lib/fast-pdf');
        const { SVA_EXAM_INFO } = await import('@/lib/report-card-template');
        const cfg = examConfigs[selectedExam];
        const examInfo = {
          ...SVA_EXAM_INFO,
          examName: cfg?.name || selectedExam,
          academicSession: erpState?.academicSession || SVA_EXAM_INFO.academicSession,
        };
        const tpl = templateOverride ?? activeTemplateForExam;
        const multiCtx = {
          examConfigs,
          allExamMarks: erpState?.examMarksStore,
        };
        if (resultsToPrint.length === 1) {
          await fastPdf.downloadSinglePDF(examInfo, resultsToPrint[0], tpl, multiCtx);
        } else {
          await fastPdf.downloadAllReportCardsSinglePDF(
            examInfo,
            resultsToPrint,
            filename,
            tpl,
            multiCtx
          );
        }
        showToast(`Downloaded ${filename}`);
      } catch {
        showToast('Could not generate PDF. You can also use Print -> Save as PDF.');
      }
    },
    [activeTemplateForExam, erpState?.academicSession, erpState?.examMarksStore, examConfigs, selectedExam, showToast]
  );

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
          <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          Opening Report Card Designer…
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
            The Report Card Designer is only available to school administrators.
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
    <div className="h-dvh w-full overflow-hidden bg-[#F0F2F5] flex flex-col">
      <main className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        <AppSelfHealingBoundary
          scope="route-designer"
          moduleLabel="Report Card Designer"
          inline
          onSwitchSafeView={() => router.push('/report-cards')}
        >
          <ReportCardTemplateDesigner
            fullBleed
            templates={templates}
            assignments={assignments}
            selectedExam={selectedExam}
            onSelectExam={(examId) => setSelectedExam(examId)}
            onOpenTemplateGallery={() => setIsGalleryOpen(true)}
            onSignOut={handleLogout}
            liveExamId={erpState?.liveExamId || selectedExam}
            examConfigs={examConfigs}
            allExamMarks={erpState?.examMarksStore}
            computedResults={computedResults}
            activeStudentResult={activeStudentResult}
            onSelectStudentId={(id) => setSelectedStudentId(id)}
            logoFallbackSrc={SCHOOL_LOGO_SRC}
            onSaveTemplatesAndAssignments={(nextTemplates, nextAssignments, toastMessage) => {
              const previousTemplates = templatesRef.current;
              setTemplates(nextTemplates);
              setAssignments(nextAssignments);
              if (erpState) {
                const updatedState: PersistedErpState = {
                  ...erpState,
                  reportCardTemplates: nextTemplates,
                  examTemplateAssignments: nextAssignments,
                  updatedAt: Date.now(),
                };
                setErpState(updatedState);
                setCachedErpSnapshot({
                  state: updatedState,
                  etag: null,
                  role,
                  username: username || 'admin',
                });
              }
              void persistTemplatesAndAssignmentsToServer({
                templates: nextTemplates,
                examTemplateAssignments: nextAssignments,
                previousTemplates,
              });
              if (toastMessage) showToast(toastMessage);
            }}
            onPrintCurrent={() => window.print()}
            onDownloadSinglePdf={(tplOverride) => {
              if (!activeStudentResult) return;
              const safeName = activeStudentResult.student.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
              void handleDownloadPdfList(
                [activeStudentResult],
                `ReportCard_${safeName}_${selectedExam}.pdf`,
                tplOverride
              );
            }}
            onDownloadClassPdf={(tplOverride) => {
              const section = activeStudentResult?.student.section;
              const classRows = section
                ? computedResults.filter((r) => r.student.section === section)
                : computedResults;
              void handleDownloadPdfList(
                classRows,
                `Class_PDF_${section || 'All'}_${selectedExam}.pdf`,
                tplOverride
              );
            }}
            onDownloadSchoolPdf={(tplOverride) => {
              void handleDownloadPdfList(
                computedResults,
                `SVA_School_All_Report_Cards_${selectedExam}.pdf`,
                tplOverride
              );
            }}
            onExitDesigner={() => router.push('/report-cards')}
          />
        </AppSelfHealingBoundary>
      </main>

      {isGalleryOpen && (
        <ReportCardTemplateGalleryModal
          open={isGalleryOpen}
          onClose={() => setIsGalleryOpen(false)}
          selectedExamLabel={selectedExam}
          initialRemarksOption={{
            includeSubjectRemarks: activeTemplateForExam?.subjectsTable?.showRemarks ?? false,
            includeClassTeacherRemarks:
              activeTemplateForExam?.summaryAndRemarks?.showRemarksTable ?? true,
          }}
          onApplyTemplate={(spec, remarksOption, openInDesigner) => {
            void handleApplyCatalogTemplate(spec, remarksOption, openInDesigner);
          }}
          onStartBlankDocument={() => setIsGalleryOpen(false)}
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
