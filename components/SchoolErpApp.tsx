'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback, useDeferredValue, startTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ServerAssetImg from './ServerAssetImg';
import AppSelfHealingBoundary from './AppSelfHealingBoundary';
import ExamSafetyBanners from './ExamSafetyBanners';
import { PWAInstallButton } from '@/components/PwaRuntimeUI';
import type { MarksRowActions } from './MarksTableRows';
import { useTableVirtualizer } from '@/lib/use-table-virtualizer';
import {
  fetchReportCardTemplates,
  getLastSelectedStudentId,
  prefetchErpState,
  setCachedErpSnapshot,
  setLastSelectedStudentId,
} from '@/lib/erp-client-cache';
import { applyIncomingSseDeltas } from '@/lib/erp-delta-apply-client';
import {
  CustomRemarkPreset,
  RemarkPresetScope,
} from '@/lib/remark-presets';
import {
  BACKUP_SNOOZE_DATE_STORAGE_KEY,
  LAST_BACKUP_DATE_STORAGE_KEY,
  markBackupCompletedToday,
  mergePendingMarkDeltas,
  shouldShowDailyBackupReminder,
  snoozeBackupReminderToday,
} from '@/lib/exam-safety-helpers';
import {
  buildOfflineAccountKey,
  clearOfflineQueuedDeltas,
  enqueueOfflineDeltas,
  loadOfflineQueuedDeltas,
  registerOfflineBackgroundSync,
  saveOfflineQueuedDeltas,
} from '@/lib/offline-marks-queue';
import {
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Trash2,
  CheckCircle2,
  Search,
  X,
  RefreshCw,
  Settings,
  Award,
  Check,
  BookOpen,
  Edit2,
  Filter,
  Layers,
  Copy,
  Keyboard,
  Users,
  MessageSquareText,
  LogOut,
  Lock,
  Paintbrush,
  BarChart3,
} from 'lucide-react';
import {
  StudentReportRow,
  SubjectConfig,
  ExamInfo,
  computeClassResults,
  ComputedStudentResult,
  ExamConfig,
  SubjectBreakdown,
  generateDefaultBreakdown,
  computeSubjectTotalFromBreakdown,
  isClass9Section,
  InternalComponentConfig,
  getDefaultSubjectComponents,
  getEffectiveExamConfigForClass,
  syncBreakdownWithTotal,
  PT_EXAM_SUBJECT_NAMES,
  isPtExam,
  hasCsInPtExam,
  getStudentPtProfile,
  ClassDefinition,
  SaCoScholasticIndicatorKey,
} from '@/lib/report-card-types';
import CustomSelect from '@/components/CustomSelect';
import {
  updateStudentClassRemark,
  updateStudentSubjectRemark,
  computeDragScrollLeft,
} from '@/lib/remarks-utils';
import {
  isSafeDisplayImageUrl,
  uploadDataUrlImageToServer,
} from '@/lib/asset-client';
import { buildDiffMarkDeltasForStudents, MarkDeltaItem } from '@/lib/marks-delta-shared';
import {
  SVA_STORAGE_KEYS,
  ExamMarksStore,
  ExamBreakdownsStore,
  ExamRemarksStore,
  PersistedErpState,
  createDefaultErpState,
  resolveLiveExamId,
  switchExamState,
  parseSpreadsheetMarkInput,
  removeStudentFromErpStores,
  getSectionNames,
  getGradeForSection,
  formatClassGradeShortLabel,
  parseAttendanceParts,
  formatAttendanceParts,
  createStudentRecord,
} from '@/lib/erp-persistence';
import {
  collectChangedExamIdsForSnapshot,
  haveErpSnapshotDataChanged,
} from '@/lib/erp-state-guard';
import {
  orderSubjectsForConsolidated,
  resolveSubjectComponentsForExport,
} from '@/lib/excel-export-helpers';
import type { BulkStudentCandidate } from '@/lib/student-bulk-import';
import type { ClearModalPreset } from '@/components/ClearMarksRemarksModal';
import { applyClearErpData, ClearDataOptions } from '@/lib/erp-clear-data';
import type { EditedMarkCellRecord } from '@/lib/db/adapter';
import {
  getAdminAuthHeaders,
  getStoredAdminToken,
  getStoredTeacherProfile,
  recordClientAuditEvent,
  reportSessionCloseBeacon,
  setStoredTeacherProfile,
} from '@/lib/auth-client';
import {
  canUserEditCoScholasticExam,
  canUserEditCoScholasticKey,
  canUserEditExam,
  canUserEditSubjectInClass,
  canUserViewSection,
  didTeacherPermissionsChange,
  filterImportedStudentsForRole,
  getDefaultTeacherScopesForSection,
  getEditableSubjectsForClass,
  getVisibleSectionsForUser,
  getVisibleSubjectsForClass,
  isClassTeacherForSection,
  isCoScholasticSpecialist,
  resolveInitialSpecialistExam,
  resolveInitialTeacherExam,
  resolveInitialTeacherSection,
  resolveLiveCoScholasticExamIds,
  sectionsMatch,
  subjectsMatch,
  TeacherProfile,
} from '@/lib/teacher-permissions';
import type {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
} from '@/lib/report-card-template';
import dynamic from 'next/dynamic';
import { resilientImport } from '@/lib/resilient-dynamic';

const OFFICIAL_TEMPLATE_ID_LITE = 'builtin-official';

function resolveActiveTemplateForExamLite(params: {
  examId: string;
  templates?: ReportCardTemplateConfig[];
  assignments?: ExamTemplateAssignmentMap;
}): ReportCardTemplateConfig | null {
  const { examId, templates, assignments } = params;
  if (!assignments || !templates || templates.length === 0) return null;
  const assignedId = assignments[examId] || assignments['*'];
  if (!assignedId || assignedId === OFFICIAL_TEMPLATE_ID_LITE) return null;
  return templates.find((t) => t.id === assignedId) || null;
}

const MarksEntryTabPanel = dynamic(
  () => resilientImport(() => import('@/components/MarksEntryTabPanel')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
        Loading Marks Grid…
      </div>
    ),
  }
);

const AnalyticsTabPanel = dynamic(
  () => resilientImport(() => import('@/components/AnalyticsTabPanel')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
        Loading Class Analytics…
      </div>
    ),
  }
);

const ReportCardsTabPanel = dynamic(
  () => resilientImport(() => import('@/components/ReportCardsTabPanel')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
        Loading Report Cards…
      </div>
    ),
  }
);

const RemarksTabPanel = dynamic(
  () => resilientImport(() => import('@/components/RemarksTabPanel')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
        Loading Remarks Ledger…
      </div>
    ),
  }
);
const ExportMarksTabPanel = dynamic(
  () => resilientImport(() => import('@/components/ExportMarksTabPanel')),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
        Loading Export Hub…
      </div>
    ),
  }
);
const StudentInfoSheet = dynamic(
  () => resilientImport(() => import('@/components/StudentInfoSheet')),
  {
    ssr: false,
    loading: () => <div className="w-full min-h-[420px]" aria-hidden="true" />,
  }
);
const ImportMarksModal = dynamic(
  () => resilientImport(() => import('@/components/ImportMarksModal')),
  { ssr: false }
);
const ClearMarksRemarksModal = dynamic(
  () => resilientImport(() => import('@/components/ClearMarksRemarksModal')),
  { ssr: false }
);
const EditStudentModal = dynamic(
  () => resilientImport(() => import('@/components/EditStudentModal')),
  { ssr: false }
);
const KeyboardShortcutsModal = dynamic(
  () => resilientImport(() => import('@/components/KeyboardShortcutsModal')),
  { ssr: false }
);
const InternalAssessmentModal = dynamic(
  () => resilientImport(() => import('@/components/InternalAssessmentModal')),
  { ssr: false }
);

// Official School Crest Logo
const SCHOOL_LOGO_SRC = '/school_logo.png';

const SVA_EXAM_INFO: ExamInfo = {
  schoolName: 'Saraswati Vidya Academy',
  schoolAddress: 'Village Shilatne, Maval Dist. Pune, Maharashtra 410405',
  schoolCode: '31572',
  affiliationNo: '1131575',
  udiseNo: '2724100374',
  schoolEmail: 'principal@saraswatividya.academy',
  schoolMobile: '+91 8655706526 / 022 41770000',
  supportEmail: 'support@saraswatividya.academy',
  examName: 'Annual Examination',
  academicSession: '2025-2026',
  principalName: 'Dr. Ramesh Chandra Sharma',
  classTeacherName: 'Mrs. S. Sen',
};

// Exact 7 subjects for SA exams: English, Hindi, Marathi, Maths, Science, Social Science, Computer Science
const SVA_SUBJECTS: SubjectConfig[] = [
  { name: 'English', maxMarks: 100, passMarks: 32 },
  { name: 'Hindi', maxMarks: 100, passMarks: 32 },
  { name: 'Marathi', maxMarks: 100, passMarks: 32 },
  { name: 'Maths', maxMarks: 100, passMarks: 32 },
  { name: 'Science', maxMarks: 100, passMarks: 32 },
  { name: 'Social Science', maxMarks: 100, passMarks: 32 },
  { name: 'Computer Science', maxMarks: 100, passMarks: 32 },
];

// Exact 6 subjects for PT exams in Classes 6-8 (no CS paper)
const SVA_PT_SUBJECTS: SubjectConfig[] = PT_EXAM_SUBJECT_NAMES.map((name) => ({
  name,
  maxMarks: 25,
  passMarks: 8,
}));

const INITIAL_EXAM_CONFIGS: Record<string, ExamConfig> = {
  'PT-1': {
    id: 'PT-1',
    name: 'PT-1 (Periodic Test 1)',
    code: 'PT-1',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-2': {
    id: 'PT-2',
    name: 'PT-2 (Periodic Test 2)',
    code: 'PT-2',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-3': {
    id: 'PT-3',
    name: 'PT-3 (Periodic Test 3)',
    code: 'PT-3',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-4': {
    id: 'PT-4',
    name: 'PT-4 (Periodic Test 4)',
    code: 'PT-4',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'SA-1': {
    id: 'SA-1',
    name: 'SA-1 (Summative Assessment 1)',
    code: 'SA-1',
    totalFormula: 'SUM',
    subjects: SVA_SUBJECTS.map((s) => ({
      ...s,
      maxMarks: 100,
      passMarks: 32,
      components: getDefaultSubjectComponents(s.name, 'SA-1'),
    })),
  },
  'SA-2': {
    id: 'SA-2',
    name: 'SA-2 (Summative Assessment 2)',
    code: 'SA-2',
    totalFormula: 'SUM',
    subjects: SVA_SUBJECTS.map((s) => ({
      ...s,
      maxMarks: 100,
      passMarks: 32,
      components: getDefaultSubjectComponents(s.name, 'SA-2'),
    })),
  },
};

type ActiveTab =
  | 'spreadsheet'
  | 'class'
  | 'remarks'
  | 'analytics'
  | 'reportcards'
  | 'export'
  | 'admin';
type FilterStatus = 'all' | 'passed' | 'review';
type SortField = 'rollNo' | 'name' | 'section' | 'total' | 'percentage' | 'rank' | string;

interface ContextMenuState {
  x: number;
  y: number;
  student: StudentReportRow;
}

interface CellCoordinate {
  rowIdx: number;
  colIdx: number;
}

interface SelectionRange {
  start: CellCoordinate;
  end: CellCoordinate;
}

const getDefaultClassNumberForSection = (sec: string): string => {
  if (sec === 'Sparkle' || sec === 'Twinkle') return 'Class 6';
  if (sec === 'Topaz' || sec === 'Jade') return 'Class 7';
  if (sec === 'Garnet' || sec === 'Emerald') return 'Class 8';
  if (sec === 'Ruby' || sec === 'Diamond') return 'Class 9';
  return 'Class 6';
};

const getSubjectHeaderLabel = (subName: string): string => {
  if (subName === 'Mathematics' || subName === 'Maths') return 'Maths';
  if (subName === 'Social Science') return 'SS';
  if (subName === 'Computer Science') return 'CS';
  return subName;
};

function getWorkspaceTabPath(tab: ActiveTab): string {
  switch (tab) {
    case 'class':
      return '/class';
    case 'remarks':
      return '/remarks';
    case 'analytics':
      return '/analytics';
    case 'reportcards':
      return '/report-cards';
    case 'export':
      return '/export';
    case 'admin':
      return '/settings';
    default:
      return '/';
  }
}

export default function SchoolErpPage({
  userRole = 'admin',
  username = '',
  initialTeacherProfile = null,
  initialErpState = null,
  initialTab = 'spreadsheet',
  onLogout,
}: {
  userRole?: 'admin' | 'teacher';
  username?: string;
  initialTeacherProfile?: TeacherProfile | null;
  initialErpState?: PersistedErpState | null;
  initialTab?: ActiveTab;
  onLogout?: () => void;
} = {}) {
  const router = useRouter();
  const [activeTab, setActiveTabState] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const qTab = new URLSearchParams(window.location.search).get('tab');
      if (
        qTab === 'spreadsheet' ||
        qTab === 'remarks' ||
        qTab === 'analytics' ||
        qTab === 'reportcards' ||
        qTab === 'export' ||
        qTab === 'class'
      ) {
        return qTab;
      }
    }
    return initialTab;
  });
  const activeTabRef = useRef<ActiveTab>(activeTab);
  const flushBeforeNavigateRef = useRef<(() => void) | null>(null);

  // Sync active tab in 0ms when navigating between persistent /(workspace) routes
  useEffect(() => {
    if (activeTabRef.current !== initialTab) {
      activeTabRef.current = initialTab;
      startTransition(() => {
        setActiveTabState(initialTab);
      });
    }
  }, [initialTab]);

  // Navigate between workspace tabs as dedicated Next.js pages
  const setActiveTab = useCallback(
    (nextTab: ActiveTab, options?: { studentId?: string }) => {
      if (
        userRole === 'teacher' &&
        isCoScholasticSpecialist(teacherProfileRef.current) &&
        nextTab !== 'remarks'
      ) {
        return;
      }
      if (options?.studentId) {
        setLastSelectedStudentId(options.studentId);
      }
      flushBeforeNavigateRef.current?.();
      const targetPath = getWorkspaceTabPath(nextTab);
      const url =
        nextTab === 'reportcards' && options?.studentId
          ? `${targetPath}?student=${encodeURIComponent(options.studentId)}`
          : targetPath;
      if (activeTabRef.current === nextTab && !options?.studentId) return;
      activeTabRef.current = nextTab;
      setActiveTabState(nextTab);
      startTransition(() => {
        router.push(url);
      });
    },
    [router, userRole]
  );

  // Keep navigation lazy and on-demand so sibling routes never race with chunk compilation.

  const [teacherProfile, setTeacherProfile] = useState<TeacherProfile | null>(
    () => initialTeacherProfile ?? getStoredTeacherProfile()
  );
  const teacherProfileRef = useRef<TeacherProfile | null>(teacherProfile);
  const onLogoutRef = useRef<(() => void) | undefined>(onLogout);
  useEffect(() => {
    teacherProfileRef.current = teacherProfile;
    onLogoutRef.current = onLogout;
  }, [teacherProfile, onLogout]);

  const isSpecialistTeacher =
    userRole === 'teacher' && isCoScholasticSpecialist(teacherProfile);

  useEffect(() => {
    if (isSpecialistTeacher && initialTab !== 'remarks') {
      activeTabRef.current = 'remarks';
      setActiveTabState('remarks');
      router.replace('/remarks');
    }
  }, [isSpecialistTeacher, initialTab, router]);

  // Lightweight SSR-safe structural fallback (seed roster is lazy-loaded only on an uninitialized blank DB)
  const defaultErpState = useMemo(
    () =>
      createDefaultErpState(
        INITIAL_EXAM_CONFIGS,
        [],
        getDefaultClassNumberForSection
      ),
    []
  );

  // If authoritative server state was provided at login/session-restore, prepare it immediately for frame 0
  const initialPreparedState = useMemo((): PersistedErpState => {
    if (!initialErpState || !initialErpState.initialized) {
      return defaultErpState;
    }
    const resolvedClasses =
      Array.isArray(initialErpState.classes) && initialErpState.classes.length > 0
        ? initialErpState.classes
        : defaultErpState.classes;
    const effectiveProfile = initialTeacherProfile ?? teacherProfile;
    const resolvedLiveExamId = resolveLiveExamId({
      liveExamId: initialErpState.liveExamId,
      selectedExam: initialErpState.selectedExam,
      examConfigs: initialErpState.examConfigs,
    });
    const resolvedLiveCoScholasticExamIds = Array.isArray(
      initialErpState.liveCoScholasticExamIds
    )
      ? initialErpState.liveCoScholasticExamIds
      : undefined;
    let effectiveExam = initialErpState.selectedExam;
    if (userRole === 'teacher') {
      if (isCoScholasticSpecialist(effectiveProfile)) {
        effectiveExam = resolveInitialSpecialistExam({
          preferredExam: initialErpState.selectedExam,
          liveExamId: resolvedLiveExamId,
          liveCoScholasticExamIds: resolvedLiveCoScholasticExamIds,
          examConfigs: initialErpState.examConfigs,
        });
      } else {
        const examIds = Object.keys(initialErpState.examConfigs || {});
        const bestExam = resolveInitialTeacherExam({
          preferredExam: resolvedLiveExamId,
          examIds,
          allSections: getSectionNames(resolvedClasses),
          profile: effectiveProfile,
          getSubjectsForExamAndSection: (exId, sec) => {
            const rawCfg = initialErpState.examConfigs?.[exId];
            if (!rawCfg) return SVA_SUBJECTS.map((s) => s.name);
            const eff = getEffectiveExamConfigForClass(rawCfg, sec, resolvedClasses);
            const subs =
              isPtExam(rawCfg.code || exId) &&
              !hasCsInPtExam(sec, getGradeForSection(resolvedClasses, sec))
                ? eff.subjects.filter((s) => {
                    const lower = s.name.trim().toLowerCase();
                    return lower !== 'computer science' && lower !== 'cs';
                  })
                : eff.subjects;
            return subs.map((s) => s.name);
          },
        });
        if (bestExam) effectiveExam = bestExam;
      }
    }
    const switched = switchExamState({
      students: initialErpState.students,
      currentExam: initialErpState.selectedExam,
      targetExam: effectiveExam,
      examConfigs: initialErpState.examConfigs,
      initialConfigs: INITIAL_EXAM_CONFIGS,
      examMarksStore: initialErpState.examMarksStore,
      examBreakdownsStore: initialErpState.examBreakdownsStore,
      examRemarksStore: initialErpState.examRemarksStore,
    });
    const resolvedExamCfg =
      initialErpState.examConfigs?.[effectiveExam] || defaultErpState.examConfigs['SA-1'];
    const effectiveSelectedClass =
      userRole === 'teacher'
        ? resolveInitialTeacherSection(
            getSectionNames(resolvedClasses),
            initialErpState.selectedClass,
            effectiveProfile,
            (resolvedExamCfg?.subjects || SVA_SUBJECTS).map((s) => s.name)
          )
        : initialErpState.selectedClass;

    const activeExamMarks = switched.nextMarksStore?.[effectiveExam] || {};
    const activeExamBds = switched.nextBreakdownsStore?.[effectiveExam] || {};
    const syncedStudents = switched.nextRoster.map((st) => {
      const storedMarks = activeExamMarks[st.id];
      const storedBds = activeExamBds[st.id];
      const nextMarks = storedMarks ? { ...st.marks, ...storedMarks } : { ...st.marks };
      const nextBds: Record<string, SubjectBreakdown> = storedBds
        ? { ...storedBds }
        : { ...(st.breakdowns || {}) };
      for (const [subKey, val] of Object.entries(nextMarks)) {
        if (val === null || val === undefined) {
          delete nextBds[subKey];
        }
      }
      return {
        ...st,
        marks: nextMarks,
        breakdowns: nextBds,
      };
    });

    return {
      ...initialErpState,
      selectedExam: effectiveExam,
      liveExamId: resolvedLiveExamId,
      ...(resolvedLiveCoScholasticExamIds !== undefined
        ? { liveCoScholasticExamIds: resolvedLiveCoScholasticExamIds }
        : {}),
      selectedClass: effectiveSelectedClass,
      classes: resolvedClasses,
      students: syncedStudents,
      examMarksStore: switched.nextMarksStore,
      examBreakdownsStore: switched.nextBreakdownsStore,
      examRemarksStore: switched.nextRemarksStore,
    };
  }, [initialErpState, defaultErpState, userRole, initialTeacherProfile, teacherProfile]);

  // Storage readiness & hydration guards so initial defaults NEVER overwrite saved user data
  const [isStorageReady, setIsStorageReady] = useState<boolean>(() =>
    Boolean(initialErpState?.initialized)
  );
  const stateUpdatedAtRef = useRef<number>(initialPreparedState.updatedAt || 0);
  const serverBaseUpdatedAtRef = useRef<number>(
    initialErpState?.initialized ? initialPreparedState.updatedAt || 0 : 0
  );
  const pendingDirtyExamsRef = useRef<Set<string>>(new Set());
  const pendingForceOverwriteRef = useRef<boolean>(false);
  const serverSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingBackendSavesRef = useRef<Set<Promise<void>>>(new Set());
  const pendingDeltasCountRef = useRef<number>(0);
  const failedSaveDeltasRef = useRef<MarkDeltaItem[]>([]);
  const hasFailedFullSaveRef = useRef<boolean>(false);
  const isRetryingSavesRef = useRef<boolean>(false);
  const skipNextFullBackendPostRef = useRef<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offlineAccountKey = useMemo(
    () => buildOfflineAccountKey(userRole, username),
    [userRole, username]
  );
  const hasRehydratedOfflineQueueRef = useRef<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [unsavedChangesCount, setUnsavedChangesCount] = useState<number>(0);
  const [queuedOfflineDeltas, setQueuedOfflineDeltas] = useState<MarkDeltaItem[]>([]);
  const [isRetryingSaves, setIsRetryingSaves] = useState<boolean>(false);
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(null);
  const [showBackupReminder, setShowBackupReminder] = useState<boolean>(false);
  const [isDownloadingFullBackup, setIsDownloadingFullBackup] = useState<boolean>(false);
  const [isDownloadingExcelBackup, setIsDownloadingExcelBackup] = useState<boolean>(false);
  const [customRemarkPresets, setCustomRemarkPresets] = useState<CustomRemarkPreset[]>([]);
  const [isRemarkPresetsModalOpen, setIsRemarkPresetsModalOpen] = useState<boolean>(false);

  const syncUnsavedCount = useCallback(() => {
    const queuedCopy = failedSaveDeltasRef.current.slice();
    setQueuedOfflineDeltas(queuedCopy);
    setUnsavedChangesCount(queuedCopy.length + (hasFailedFullSaveRef.current ? 1 : 0));
  }, []);
  const lastSyncedSnapshotRef = useRef<{
    selectedClass: string;
    selectedExam: string;
    liveExamId: string;
    liveCoScholasticExamIds?: string[];
    classes: ClassDefinition[];
    examConfigs: Record<string, ExamConfig>;
    students: StudentReportRow[];
    examMarksStore: ExamMarksStore;
    examBreakdownsStore: ExamBreakdownsStore;
    examRemarksStore?: ExamRemarksStore;
    reportCardTemplates?: ReportCardTemplateConfig[];
    examTemplateAssignments?: ExamTemplateAssignmentMap;
  }>({
    selectedClass: initialPreparedState.selectedClass,
    selectedExam: initialPreparedState.selectedExam,
    liveExamId: initialPreparedState.liveExamId || initialPreparedState.selectedExam,
    liveCoScholasticExamIds: initialPreparedState.liveCoScholasticExamIds,
    classes: initialPreparedState.classes,
    examConfigs: initialPreparedState.examConfigs,
    students: initialPreparedState.students,
    examMarksStore: initialPreparedState.examMarksStore,
    examBreakdownsStore: initialPreparedState.examBreakdownsStore,
    examRemarksStore: initialPreparedState.examRemarksStore,
    reportCardTemplates: initialPreparedState.reportCardTemplates,
    examTemplateAssignments: initialPreparedState.examTemplateAssignments,
  });
  const isStorageReadyRef = useRef<boolean>(Boolean(initialErpState?.initialized));
  const hasInitialServerStateRef = useRef<boolean>(Boolean(initialErpState?.initialized));
  const skipInitialMountSyncRef = useRef<boolean>(Boolean(initialErpState?.initialized));
  const dirtyBeforeReadyRef = useRef<boolean>(false);
  const userPickedExamBeforeReadyRef = useRef<string | null>(null);
  const userPickedClassBeforeReadyRef = useRef<string | null>(null);
  const syncFromServerRef = useRef<(() => Promise<void>) | null>(null);
  const handleSoftRefreshFromServerRef = useRef<(() => Promise<void>) | null>(null);

  // Persistent Classes Registry (supports adding, editing, deleting classes from Settings)
  const [classes, setClasses] = useState<ClassDefinition[]>(() => initialPreparedState.classes);

  const dynamicClassSections = useMemo(() => getSectionNames(classes), [classes]);

  const visibleClassSections = useMemo(
    () => getVisibleSectionsForUser(dynamicClassSections, userRole, teacherProfile),
    [dynamicClassSections, userRole, teacherProfile]
  );

  const [examConfigs, setExamConfigs] = useState<Record<string, ExamConfig>>(
    () => initialPreparedState.examConfigs
  );

  const allConfiguredSubjectNames = useMemo(() => {
    const names = new Set<string>(SVA_SUBJECTS.map((s) => s.name));
    Object.values(examConfigs).forEach((cfg) => {
      (cfg.subjects || []).forEach((s) => {
        if (s?.name) names.add(s.name);
      });
      if (cfg.classOverrides) {
        Object.values(cfg.classOverrides).forEach((ov) => {
          (ov?.subjects || []).forEach((s) => {
            if (s?.name) names.add(s.name);
          });
        });
      }
    });
    if (teacherProfile?.assignedSubject) {
      names.add(teacherProfile.assignedSubject);
    }
    return Array.from(names);
  }, [examConfigs, teacherProfile]);

  const editableClassSections = useMemo(() => {
    if (userRole === 'admin') return dynamicClassSections;
    return visibleClassSections.filter(
      (sec) =>
        getEditableSubjectsForClass(
          allConfiguredSubjectNames,
          sec,
          userRole,
          teacherProfile
        ).length > 0
    );
  }, [dynamicClassSections, visibleClassSections, allConfiguredSubjectNames, userRole, teacherProfile]);

  const getTeacherVisibleSubjectsForExamAndSection = useCallback(
    (examId: string, section: string): string[] => {
      const rawCfg = examConfigs[examId];
      if (!rawCfg) return [];
      const eff = getEffectiveExamConfigForClass(rawCfg, section, classes);
      const subs =
        isPtExam(rawCfg.code || examId) &&
        !hasCsInPtExam(section, getGradeForSection(classes, section))
          ? eff.subjects.filter((s) => {
              const lower = s.name.trim().toLowerCase();
              return lower !== 'computer science' && lower !== 'cs';
            })
          : eff.subjects;
      return getVisibleSubjectsForClass(
        subs.map((s) => s.name),
        section,
        userRole,
        teacherProfile
      );
    },
    [examConfigs, classes, userRole, teacherProfile]
  );

  const visibleExamConfigs = useMemo(() => {
    const allExams = Object.values(examConfigs);
    if (userRole === 'admin') return allExams;
    if (isSpecialistTeacher) {
      return allExams.filter((ex) => !isPtExam(ex.code || ex.id));
    }
    const filtered = allExams.filter((ex) =>
      visibleClassSections.some(
        (sec) => getTeacherVisibleSubjectsForExamAndSection(ex.id, sec).length > 0
      )
    );
    return filtered.length > 0 ? filtered : allExams;
  }, [
    examConfigs,
    userRole,
    isSpecialistTeacher,
    visibleClassSections,
    getTeacherVisibleSubjectsForExamAndSection,
  ]);

  const getClassNumberForSection = useCallback(
    (sec: string): string => getGradeForSection(classes, sec),
    [classes]
  );

  const getClassGradeLabel = useCallback(
    (clsName: string): string => formatClassGradeShortLabel(classes, clsName),
    [classes]
  );

  // Class / Section filter: defaults to initialPreparedState.selectedClass
  const [selectedClass, setSelectedClass] = useState<string>(
    () => initialPreparedState.selectedClass
  );

  const isClassTeacherOfSelectedClass = useMemo(
    () => isClassTeacherForSection(selectedClass, userRole, teacherProfile),
    [selectedClass, userRole, teacherProfile]
  );

  const showOverallColumns = userRole === 'admin' || isClassTeacherOfSelectedClass;

  const classTeacherClassDef = useMemo(() => {
    if (userRole !== 'teacher' || !teacherProfile?.classTeacherOf) return null;
    return (
      classes.find((c) => sectionsMatch(c.section, teacherProfile.classTeacherOf!)) || null
    );
  }, [userRole, teacherProfile, classes]);
  const canAccessClassTab = Boolean(classTeacherClassDef) && !isSpecialistTeacher;

  const effectiveActiveTab: ActiveTab = isSpecialistTeacher
    ? 'remarks'
    : activeTab === 'class' && !canAccessClassTab
    ? 'spreadsheet'
    : activeTab === 'admin' && userRole !== 'admin'
    ? 'spreadsheet'
    : activeTab;

  // Exam selection & Exam Configuration Store (persistent)
  const [selectedExam, setSelectedExam] = useState<string>(
    () => initialPreparedState.selectedExam
  );
  const [liveExamId, setLiveExamId] = useState<string>(
    () =>
      resolveLiveExamId({
        liveExamId: initialPreparedState.liveExamId,
        selectedExam: initialPreparedState.selectedExam,
        examConfigs: initialPreparedState.examConfigs,
      })
  );
  const [liveCoScholasticExamIds, setLiveCoScholasticExamIds] = useState<string[] | undefined>(
    () =>
      Array.isArray(initialPreparedState.liveCoScholasticExamIds)
        ? initialPreparedState.liveCoScholasticExamIds
        : undefined
  );
  const [academicSession, setAcademicSession] = useState<string>(
    () => initialPreparedState.academicSession || SVA_EXAM_INFO.academicSession
  );
  const activeExamInfo = useMemo(
    () => ({ ...SVA_EXAM_INFO, academicSession }),
    [academicSession]
  );

  // Whether the currently viewed exam is editable by the signed-in user (Admin: always true; Teacher: only when selectedExam === liveExamId)
  const isCurrentExamEditable = useMemo(
    () => (isSpecialistTeacher ? false : canUserEditExam(selectedExam, liveExamId, userRole)),
    [isSpecialistTeacher, selectedExam, liveExamId, userRole]
  );

  const isCurrentCoScholasticExamEditable = useMemo(
    () =>
      canUserEditCoScholasticExam({
        examId: selectedExam,
        liveExamId,
        liveCoScholasticExamIds,
        examConfigs,
        role: userRole,
        profile: teacherProfile,
      }),
    [selectedExam, liveExamId, liveCoScholasticExamIds, examConfigs, userRole, teacherProfile]
  );

  // Base exam config (global across classes, including classOverrides)
  const baseExamConfig: ExamConfig = useMemo(() => {
    const raw =
      examConfigs[selectedExam] || {
        id: selectedExam,
        name: selectedExam,
        code: selectedExam,
        totalFormula: 'SUM',
        subjects: isPtExam(selectedExam)
          ? SVA_PT_SUBJECTS.map((s) => ({ ...s }))
          : SVA_SUBJECTS.map((s) => ({ ...s, maxMarks: 80, passMarks: 26 })),
      };
    if (isPtExam(raw.code || selectedExam)) {
      return {
        ...raw,
        subjects: raw.subjects.filter((s) => {
          const lower = s.name.trim().toLowerCase();
          return lower !== 'computer science' && lower !== 'cs';
        }),
      };
    }
    return raw;
  }, [examConfigs, selectedExam]);

  // Effective exam config for currently selected class filter
  const currentExamConfig: ExamConfig = useMemo(() => {
    if (
      (!selectedClass || selectedClass === 'all') &&
      isPtExam(baseExamConfig.code || selectedExam) &&
      classes.some((c) => hasCsInPtExam(c.section, c.grade))
    ) {
      return getEffectiveExamConfigForClass(baseExamConfig, 'Diamond', classes);
    }
    return getEffectiveExamConfigForClass(baseExamConfig, selectedClass, classes);
  }, [baseExamConfig, selectedClass, classes, selectedExam]);

  // Dynamic subjects based on active exam config & teacher permissions for the selected class
  const activeSubjects: SubjectConfig[] = useMemo(() => {
    if (userRole === 'admin') return currentExamConfig.subjects;
    const visibleNames = getVisibleSubjectsForClass(
      currentExamConfig.subjects.map((s) => s.name),
      selectedClass,
      userRole,
      teacherProfile
    );
    return currentExamConfig.subjects.filter((s) =>
      visibleNames.some((vn) => subjectsMatch(vn, s.name))
    );
  }, [currentExamConfig, userRole, selectedClass, teacherProfile]);

  const editableSubjectsInSelectedClass: SubjectConfig[] = useMemo(() => {
    if (userRole === 'admin') return currentExamConfig.subjects;
    const editableNames = getEditableSubjectsForClass(
      currentExamConfig.subjects.map((s) => s.name),
      selectedClass,
      userRole,
      teacherProfile
    );
    return currentExamConfig.subjects.filter((s) =>
      editableNames.some((en) => subjectsMatch(en, s.name))
    );
  }, [currentExamConfig, userRole, selectedClass, teacherProfile]);

  // Student roster with marks, internal breakdowns, and remarks (initialized from authoritative state)
  const [students, setStudents] = useState<StudentReportRow[]>(
    () => initialPreparedState.students
  );

  // Scope filter for the dedicated Teacher Remarks Entry page ('all' | 'class_teacher' | subjectName)
  const [selectedRemarkScope, setSelectedRemarkScope] = useState<string>('all');
  const remarkInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Horizontal scroll container refs & header click-and-drag scrolling state
  const marksScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const remarksScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isHeaderDragging, setIsHeaderDragging] = useState<boolean>(false);
  const headerDragRef = useRef<{
    isDragging: boolean;
    startX: number;
    startScrollLeft: number;
    container: HTMLDivElement | null;
    hasDragged: boolean;
  }>({
    isDragging: false,
    startX: 0,
    startScrollLeft: 0,
    container: null,
    hasDragged: false,
  });

  const handleHeaderDragStart = useCallback(
    (e: React.MouseEvent<HTMLTableSectionElement>, fallbackContainer: HTMLDivElement | null) => {
      if (e.button !== 0) return;
      const container =
        (e.currentTarget.closest('.excel-grid-container') as HTMLDivElement | null) ||
        fallbackContainer;
      if (!container) return;
      // Stop any ongoing smooth scroll animation so direct drag assignment works immediately
      container.scrollTo({ left: container.scrollLeft, behavior: 'auto' });
      headerDragRef.current = {
        isDragging: true,
        startX: e.clientX,
        startScrollLeft: container.scrollLeft,
        container,
        hasDragged: false,
      };
      setIsHeaderDragging(true);
    },
    []
  );

  // Multi-exam marks, breakdowns & remarks stores so marks, internal components, and remarks are preserved and isolated per exam
  const [examMarksStore, setExamMarksStore] = useState<ExamMarksStore>(
    () => initialPreparedState.examMarksStore
  );

  const [examBreakdownsStore, setExamBreakdownsStore] = useState<ExamBreakdownsStore>(
    () => initialPreparedState.examBreakdownsStore
  );

  const [examRemarksStore, setExamRemarksStore] = useState<ExamRemarksStore>(
    () => initialPreparedState.examRemarksStore || {}
  );

  const [reportCardTemplates, setReportCardTemplates] = useState<ReportCardTemplateConfig[]>(
    () =>
      initialPreparedState.reportCardTemplates &&
      initialPreparedState.reportCardTemplates.length > 0
        ? initialPreparedState.reportCardTemplates
        : []
  );
  const templatesLoadedFromServerRef = useRef<boolean>(
    Boolean(
      initialPreparedState.reportCardTemplates &&
        initialPreparedState.reportCardTemplates.length > 0
    )
  );
  const [examTemplateAssignments, setExamTemplateAssignments] =
    useState<ExamTemplateAssignmentMap>(
      () => initialPreparedState.examTemplateAssignments || {}
    );
  const [isBatchPrintingMainView, setIsBatchPrintingMainView] = useState<boolean>(false);

  // Load heavy report card templates on demand ONLY when entering /report-cards
  useEffect(() => {
    if (effectiveActiveTab !== 'reportcards') return;
    if (templatesLoadedFromServerRef.current && reportCardTemplates.length > 0) return;
    let cancelled = false;
    void (async () => {
      const res = await fetchReportCardTemplates();
      if (cancelled) return;
      if (res.ok && res.reportCardTemplates.length > 0) {
        templatesLoadedFromServerRef.current = true;
        reportCardTemplatesRef.current = res.reportCardTemplates;
        const nextAssignments =
          Object.keys(res.examTemplateAssignments || {}).length > 0
            ? res.examTemplateAssignments
            : undefined;
        lastSyncedSnapshotRef.current = {
          ...lastSyncedSnapshotRef.current,
          reportCardTemplates: res.reportCardTemplates,
          ...(nextAssignments ? { examTemplateAssignments: nextAssignments } : {}),
        };
        setReportCardTemplates(res.reportCardTemplates);
        if (nextAssignments) {
          examTemplateAssignmentsRef.current = nextAssignments;
          setExamTemplateAssignments(nextAssignments);
        }
        return;
      }
      // Fall back to default built-in template definitions only when server has none
      const mod = await import('@/lib/report-card-template').catch(() => null);
      if (!cancelled && mod && reportCardTemplatesRef.current.length === 0) {
        const defaults = mod.getDefaultReportCardTemplates(SCHOOL_LOGO_SRC);
        reportCardTemplatesRef.current = defaults;
        lastSyncedSnapshotRef.current = {
          ...lastSyncedSnapshotRef.current,
          reportCardTemplates: defaults,
        };
        setReportCardTemplates(defaults);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveActiveTab, reportCardTemplates.length]);

  const activeCustomTemplateForSelectedExam = useMemo(
    () =>
      resolveActiveTemplateForExamLite({
        examId: selectedExam,
        templates: reportCardTemplates,
        assignments: examTemplateAssignments,
      }),
    [selectedExam, reportCardTemplates, examTemplateAssignments]
  );

  const activeSubjectRemarksOn = activeCustomTemplateForSelectedExam
    ? activeCustomTemplateForSelectedExam.subjectsTable.showRemarks
    : !isPtExam(selectedExam);
  const activeClassTeacherRemarksOn = activeCustomTemplateForSelectedExam
    ? activeCustomTemplateForSelectedExam.summaryAndRemarks.showRemarksTable
    : true;

  const handleToggleReportCardRemarks = async (target: 'subject' | 'classTeacher') => {
    const nextSubject = target === 'subject' ? !activeSubjectRemarksOn : activeSubjectRemarksOn;
    const nextClassTeacher =
      target === 'classTeacher' ? !activeClassTeacherRemarksOn : activeClassTeacherRemarksOn;
    const nowTs = Date.now();

    if (activeCustomTemplateForSelectedExam) {
      templatesLoadedFromServerRef.current = true;
      const targetId = activeCustomTemplateForSelectedExam.id;
      setReportCardTemplates((prev) =>
        prev.map((tpl) =>
          tpl.id !== targetId
            ? tpl
            : {
                ...tpl,
                updatedAt: nowTs,
                subjectsTable: {
                  ...tpl.subjectsTable,
                  showRemarks: nextSubject,
                },
                summaryAndRemarks: {
                  ...tpl.summaryAndRemarks,
                  showRemarksTable: nextClassTeacher,
                },
              }
        )
      );
    } else {
      const { createOfficialSvaReportCardTemplate } = await import('@/lib/report-card-template');
      const materializedId = `tpl-sva-official-${selectedExam.toLowerCase()}-${Date.now().toString(36)}`;
      const isPtSelected = isPtExam(selectedExam);
      const base = createOfficialSvaReportCardTemplate({
        id: materializedId,
        name: `SVA Official (${selectedExam})`,
        preset: isPtSelected ? 'official-pt' : 'official-sa',
        officialExactLayout: isPtSelected ? 'sva-pt-card' : 'sva-sa-book',
        logoUrl: SCHOOL_LOGO_SRC,
      });
      const configured: ReportCardTemplateConfig = {
        ...base,
        updatedAt: nowTs,
        subjectsTable: {
          ...base.subjectsTable,
          showRemarks: nextSubject,
        },
        summaryAndRemarks: {
          ...base.summaryAndRemarks,
          showRemarksTable: nextClassTeacher,
        },
      };
      templatesLoadedFromServerRef.current = true;
      setReportCardTemplates((prev) => [...prev, configured]);
      setExamTemplateAssignments((prev) => ({
        ...prev,
        [selectedExam]: configured.id,
      }));
    }

    showToast(
      target === 'subject'
        ? nextSubject
          ? 'Subject Remarks column enabled on report card.'
          : 'Subject Remarks column hidden on report card.'
        : nextClassTeacher
        ? 'Class Teacher Remarks box enabled on report card.'
        : 'Class Teacher Remarks box hidden on report card.'
    );
  };

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const qStudent = new URLSearchParams(window.location.search).get('student');
      if (qStudent && qStudent.trim()) return qStudent.trim();
    }
    return getLastSelectedStudentId() || 'STU-2026-0246';
  });
  
  // Sorting state
  const [sortField, setSortField] = useState<SortField>('rollNo');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  // Modals & Panels
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadTargetSubject, setUploadTargetSubject] = useState<string>('Science');
  const [internalActiveSubject, setInternalActiveSubject] = useState<string>('English');
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentReportRow | null>(null);
  const [clearModalState, setClearModalState] = useState<{
    isOpen: boolean;
    preset: ClearModalPreset;
    initialSection: string;
    initialExam: string;
  } | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');

  const displayedSubjects = useMemo(() => {
    if (selectedSubject === 'all' || selectedSubject === 'consolidated') return activeSubjects;
    return activeSubjects.filter((s) => s.name.toLowerCase() === selectedSubject.toLowerCase());
  }, [activeSubjects, selectedSubject]);

  const activeInternalSubject =
    selectedSubject !== 'all' && selectedSubject !== 'consolidated'
      ? selectedSubject
      : internalActiveSubject;
  const activeSubConfig = useMemo(
    () =>
      activeSubjects.find(
        (s) => s.name.toLowerCase() === activeInternalSubject.toLowerCase()
      ),
    [activeSubjects, activeInternalSubject]
  );

  const internalFields = useMemo(() => {
    const customComps = activeSubConfig?.components;
    if (customComps && customComps.length > 0) {
      return customComps.map((comp) => ({
        key: comp.key,
        label: comp.label.toUpperCase(),
        max: comp.maxMarks,
        subLabel: String(comp.maxMarks),
        colWidth:
          comp.label.length > 14
            ? 'w-[130px] min-w-[130px]'
            : 'w-[105px] min-w-[105px]',
        linkedExamId: comp.linkedExamId,
        isMainExam: comp.isMainExam,
      }));
    }
    if (selectedExam === 'SA-1' || selectedExam === 'SA-2') {
      return getDefaultSubjectComponents(activeInternalSubject, selectedExam).map(
        (comp) => ({
          key: comp.key,
          label: comp.label.toUpperCase(),
          max: comp.maxMarks,
          subLabel: String(comp.maxMarks),
          colWidth:
            comp.label.length > 14
              ? 'w-[130px] min-w-[130px]'
              : 'w-[105px] min-w-[105px]',
          linkedExamId: comp.linkedExamId,
          isMainExam: comp.isMainExam,
        })
      );
    }
    return [];
  }, [activeSubConfig, activeInternalSubject, selectedExam]);

  const internalFieldKeys = useMemo(
    () => internalFields.map((f) => f.key as string),
    [internalFields]
  );

  const isSubjectWiseTable =
    selectedSubject !== 'all' &&
    selectedSubject !== 'consolidated' &&
    internalFields.length > 1;
  const activeGridColumnKeys = useMemo(() => {
    if (isSubjectWiseTable) {
      return internalFieldKeys;
    }
    return displayedSubjects.map((s) => s.name);
  }, [isSubjectWiseTable, internalFieldKeys, displayedSubjects]);

  const consolidatedMarksStructure = useMemo(() => {
    if (effectiveActiveTab !== 'spreadsheet' || selectedSubject !== 'consolidated') {
      return {
        totalCols: 0,
        hasAnyMulti: false,
        sections: [],
        editableCols: [],
        flatColIndexByKey: {} as Record<string, number>,
      };
    }
    const isPt = selectedExam.toUpperCase().startsWith('PT');
    const orderedSubs = orderSubjectsForConsolidated(activeSubjects);
    const flatColIndexByKey: Record<string, number> = {};
    const editableCols: {
      subjectName: string;
      compKey: string;
      isMulti: boolean;
      maxMarks: number;
    }[] = [];

    const sections = orderedSubs.map((sub) => {
      const sampleBd = students.find((s) => s.breakdowns?.[sub.name])?.breakdowns?.[sub.name];
      const comps = resolveSubjectComponentsForExport(sub, selectedExam, sampleBd);
      const isMulti = !isPt && comps.length > 1;
      const colSpan = isMulti ? comps.length + 2 : comps.length;
      comps.forEach((comp) => {
        flatColIndexByKey[`${sub.name}::${comp.key}`] = editableCols.length;
        editableCols.push({
          subjectName: sub.name,
          compKey: comp.key,
          isMulti,
          maxMarks: comp.maxMarks,
        });
      });
      return {
        subject: sub,
        components: comps,
        isMulti,
        colSpan,
      };
    });
    const hasAnyMulti = sections.some((sec) => sec.isMulti);
    const totalCols = 2 + sections.reduce((sum, sec) => sum + sec.colSpan, 0) + 3;
    return {
      totalCols,
      hasAnyMulti,
      sections,
      editableCols,
      flatColIndexByKey,
    };
  }, [effectiveActiveTab, selectedSubject, activeSubjects, selectedExam, students]);

  // Excel & PDF Export Hub selection Matrix
  const [exportExam, setExportExam] = useState<string>(
    () => initialPreparedState.selectedExam
  );
  const [exportClass, setExportClass] = useState<string>(
    () => initialPreparedState.selectedClass
  );
  const [exportSubjectScope, setExportSubjectScope] = useState<string>('all_consolidated');

  // Resolved student list with target exam marks for export and preview (never leaks marks from other exams or unmapped subjects)
  const exportStudentsList = useMemo(() => {
    if (effectiveActiveTab !== 'export') return [];
    const targetExam = exportExam || selectedExam;
    const baseList =
      targetExam === selectedExam
        ? students
        : students.map((s) => {
            const targetMarks = (examMarksStore[targetExam] || {})[s.id];
            const targetBds = (examBreakdownsStore[targetExam] || {})[s.id];
            return {
              ...s,
              marks: targetMarks ? { ...targetMarks } : {},
              breakdowns: targetBds ? { ...targetBds } : {},
            };
          });

    if (userRole === 'admin') return baseList;

    const targetExamCfg = examConfigs[targetExam] || baseExamConfig;
    return baseList
      .filter((s) => canUserViewSection(s.section, 'teacher', teacherProfile))
      .map((s) => {
        if (isClassTeacherForSection(s.section, 'teacher', teacherProfile)) {
          return s;
        }
        const effSubjects = getEffectiveExamConfigForClass(
          targetExamCfg,
          s.section,
          classes
        ).subjects.map((sub) => sub.name);
        const visibleSubs = getVisibleSubjectsForClass(
          effSubjects,
          s.section,
          'teacher',
          teacherProfile
        );
        const scopedMarks: Record<string, number | 'AB' | null> = {};
        const scopedBreakdowns: Record<string, SubjectBreakdown> = {};
        visibleSubs.forEach((subName) => {
          if (s.marks[subName] !== undefined) {
            scopedMarks[subName] = s.marks[subName];
          }
          if (s.breakdowns?.[subName]) {
            scopedBreakdowns[subName] = s.breakdowns[subName];
          }
        });
        return {
          ...s,
          marks: scopedMarks,
          breakdowns: scopedBreakdowns,
        };
      });
  }, [
    effectiveActiveTab,
    students,
    exportExam,
    selectedExam,
    examMarksStore,
    examBreakdownsStore,
    userRole,
    teacherProfile,
    examConfigs,
    baseExamConfig,
    classes,
  ]);



  // Table Pagination (default 50 shows every single class section on page 1 while capping All Classes DOM cost)
  const [pageSize, setPageSize] = useState<number | 'all'>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Reset page when filters change (render-phase state adjustment)
  const [prevFilterKey, setPrevFilterKey] = useState('');
  const currentFilterKey = `${selectedClass}-${searchQuery}-${filterStatus}`;
  if (prevFilterKey !== currentFilterKey) {
    setPrevFilterKey(currentFilterKey);
    setCurrentPage(1);
  }

  // Enforce teacher class & subject scope (render-phase state adjustment)
  const [prevTeacherClassSync, setPrevTeacherClassSync] = useState<string>('');
  if (userRole === 'teacher') {
    if (isSpecialistTeacher) {
      if (
        selectedClass !== 'all' &&
        !visibleClassSections.some((c) => sectionsMatch(c, selectedClass))
      ) {
        setSelectedClass('all');
      }
      if (selectedRemarkScope !== 'co_scholastic_assigned') {
        setSelectedRemarkScope('co_scholastic_assigned');
      }
      const saExamList = visibleExamConfigs.map((ex) => ex.id);
      if (saExamList.length > 0 && !saExamList.includes(selectedExam)) {
        const bestSa = resolveInitialSpecialistExam({
          preferredExam: selectedExam,
          liveExamId,
          liveCoScholasticExamIds,
          examConfigs,
        });
        if (bestSa && bestSa !== selectedExam) {
          setSelectedExam(bestSa);
        }
      }
    } else {
      const fallbackClass = editableClassSections[0] || visibleClassSections[0] || '__NONE__';
      if (
        selectedClass === 'all' ||
        !visibleClassSections.some((c) => sectionsMatch(c, selectedClass))
      ) {
        if (selectedClass !== fallbackClass) {
          setSelectedClass(fallbackClass);
        }
        if (exportClass !== fallbackClass) {
          setExportClass(fallbackClass);
        }
      } else {
        const teacherSyncKey = `${selectedClass}::${teacherProfile?.assignedSubject || ''}::${
          teacherProfile?.classTeacherOf || ''
        }::${(teacherProfile?.assignedClasses || []).join(',')}`;
        const classChanged = prevTeacherClassSync !== teacherSyncKey;
        if (classChanged) {
          setPrevTeacherClassSync(teacherSyncKey);
          const defaults = getDefaultTeacherScopesForSection({
            section: selectedClass,
            profile: teacherProfile,
            visibleSubjectNames: activeSubjects.map((s) => s.name),
          });
          if (selectedSubject !== defaults.selectedSubject) {
            setSelectedSubject(defaults.selectedSubject);
          }
          if (
            defaults.internalActiveSubject &&
            internalActiveSubject !== defaults.internalActiveSubject
          ) {
            setInternalActiveSubject(defaults.internalActiveSubject);
          }
          if (selectedRemarkScope !== defaults.selectedRemarkScope) {
            setSelectedRemarkScope(defaults.selectedRemarkScope);
          }
          if (exportSubjectScope !== defaults.exportSubjectScope) {
            setExportSubjectScope(defaults.exportSubjectScope);
          }
        } else if (!isClassTeacherOfSelectedClass && activeSubjects.length > 0) {
          const firstSubName = activeSubjects[0].name;
          if (!activeSubjects.some((s) => subjectsMatch(s.name, selectedSubject))) {
            setSelectedSubject(firstSubName);
            setInternalActiveSubject(firstSubName);
          }
          if (!activeSubjects.some((s) => subjectsMatch(s.name, selectedRemarkScope))) {
            setSelectedRemarkScope(firstSubName);
          }
          if (!activeSubjects.some((s) => subjectsMatch(s.name, exportSubjectScope))) {
            setExportSubjectScope(firstSubName);
          }
        } else if (isClassTeacherOfSelectedClass) {
          if (
            selectedSubject !== 'all' &&
            selectedSubject !== 'consolidated' &&
            !activeSubjects.some((s) => subjectsMatch(s.name, selectedSubject))
          ) {
            setSelectedSubject('all');
          }
          if (
            selectedRemarkScope !== 'all' &&
            selectedRemarkScope !== 'class_teacher' &&
            !selectedRemarkScope.startsWith('co_scholastic_') &&
            !activeSubjects.some((s) => subjectsMatch(s.name, selectedRemarkScope))
          ) {
            setSelectedRemarkScope('all');
          }
          if (
            exportSubjectScope !== 'all_consolidated' &&
            exportSubjectScope !== 'consolidated' &&
            !activeSubjects.some((s) => subjectsMatch(s.name, exportSubjectScope))
          ) {
            setExportSubjectScope('all_consolidated');
          }
        }
      }
    }
  }

  // Right-click context menu state
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Excel-style Cell & Range Selection
  const [selectedRange, setSelectedRange] = useState<SelectionRange | null>({
    start: { rowIdx: 0, colIdx: 0 },
    end: { rowIdx: 0, colIdx: 0 },
  });
  const [isSelecting, setIsSelecting] = useState<boolean>(false);
  const isSelectingRef = useRef<boolean>(false);
  const isShiftSelectingRef = useRef<boolean>(false);

  // Global mousemove & mouseup to handle cell drag selection and header drag-to-scroll
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!headerDragRef.current.isDragging || !headerDragRef.current.container) return;
      e.preventDefault();
      const container = headerDragRef.current.container;
      const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
      const { nextScrollLeft, hasDragged } = computeDragScrollLeft(
        headerDragRef.current.startScrollLeft,
        headerDragRef.current.startX,
        e.clientX,
        maxScroll,
        1.35
      );
      if (hasDragged) {
        headerDragRef.current.hasDragged = true;
      }
      container.scrollLeft = nextScrollLeft;
    };

    const handleMouseUp = () => {
      isSelectingRef.current = false;
      setIsSelecting(false);
      if (headerDragRef.current.isDragging) {
        headerDragRef.current.isDragging = false;
        setIsHeaderDragging(false);
        if (headerDragRef.current.hasDragged) {
          setTimeout(() => {
            headerDragRef.current.hasDragged = false;
          }, 80);
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: false });
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);



  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [quickToast, setQuickToast] = useState<string | null>(null);
  const [reportZoom, setReportZoom] = useState<'100%' | '90%' | '80%'>('100%');

  // Close inline modals cleanly on Escape
  useEffect(() => {
    if (!editingStudent && !isShortcutsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isShortcutsModalOpen) setIsShortcutsModalOpen(false);
      else if (editingStudent) setEditingStudent(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingStudent, isShortcutsModalOpen]);

  // Close context menu on outside mousedown/click/focus, scroll, resize, or keydown
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const isContextMenuOpen = Boolean(contextMenu);

  useEffect(() => {
    if (!isContextMenuOpen) return;

    const handleOutsideEvent = (e: Event) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) {
        return;
      }
      setContextMenu(null);
    };

    const handleDismiss = () => setContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || !contextMenuRef.current?.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };

    window.addEventListener('pointerdown', handleOutsideEvent, true);
    window.addEventListener('mousedown', handleOutsideEvent, true);
    window.addEventListener('click', handleOutsideEvent, true);
    window.addEventListener('focusin', handleOutsideEvent, true);
    window.addEventListener('contextmenu', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('pointerdown', handleOutsideEvent, true);
      window.removeEventListener('mousedown', handleOutsideEvent, true);
      window.removeEventListener('click', handleOutsideEvent, true);
      window.removeEventListener('focusin', handleOutsideEvent, true);
      window.removeEventListener('contextmenu', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isContextMenuOpen]);

  // Active spreadsheet cell focus: { rowIdx, colKey }
  const [focusedCell, setFocusedCell] = useState<{ rowIdx: number; colKey: string } | null>({
    rowIdx: 0,
    colKey: 'English',
  });
  // Tracks whether user is in character-by-character edit mode vs full-cell selection mode
  const [isCellEditing, setIsCellEditing] = useState<boolean>(false);
  // Arms Excel-style overwrite on first keystroke after clicking or navigating into a cell
  const replaceOnNextKeyRef = useRef<boolean>(true);

  // Internal assessment breakdown editor modal for SA-1 and SA-2
  const [internalModalData, setInternalModalData] = useState<{
    student: StudentReportRow;
    subjectName: string;
  } | null>(null);

  // Undo / Redo history stacks for seamless Ctrl+Z / Ctrl+Y across students & exam stores
  type UndoSnapshot = {
    students: StudentReportRow[];
    examMarksStore: ExamMarksStore;
    examBreakdownsStore: ExamBreakdownsStore;
    examRemarksStore: ExamRemarksStore;
  };
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<UndoSnapshot[]>([]);
  const lastUndoTimeRef = useRef<number>(0);

  const cloneRosterSnapshot = (roster: StudentReportRow[]): StudentReportRow[] =>
    roster.map((s) => ({
      ...s,
      marks: { ...s.marks },
      breakdowns: s.breakdowns ? { ...s.breakdowns } : undefined,
      subjectRemarks: s.subjectRemarks ? { ...s.subjectRemarks } : undefined,
    }));

  // Shallow-preserve inactive exam buckets since store updates replace per-exam maps immutably
  const cloneMarksStoreSnapshot = (store: ExamMarksStore, activeExamId?: string): ExamMarksStore => {
    const out: ExamMarksStore = { ...store };
    if (activeExamId && store[activeExamId]) {
      const m: Record<string, Record<string, number | 'AB' | null>> = {};
      Object.entries(store[activeExamId] || {}).forEach(([sId, marks]) => {
        m[sId] = { ...marks };
      });
      out[activeExamId] = m;
    }
    return out;
  };

  const cloneBreakdownsStoreSnapshot = (
    store: ExamBreakdownsStore,
    activeExamId?: string
  ): ExamBreakdownsStore => {
    const out: ExamBreakdownsStore = { ...store };
    if (activeExamId && store[activeExamId]) {
      const m: Record<string, Record<string, SubjectBreakdown>> = {};
      Object.entries(store[activeExamId] || {}).forEach(([sId, bds]) => {
        const subMap: Record<string, SubjectBreakdown> = {};
        Object.entries(bds || {}).forEach(([subName, bd]) => {
          subMap[subName] = { ...bd };
        });
        m[sId] = subMap;
      });
      out[activeExamId] = m;
    }
    return out;
  };

  const cloneRemarksStoreSnapshot = (
    store: ExamRemarksStore,
    activeExamId?: string
  ): ExamRemarksStore => {
    const out: ExamRemarksStore = { ...(store || {}) };
    if (activeExamId && store?.[activeExamId]) {
      const m: Record<string, { customRemarks?: string; subjectRemarks?: Record<string, string> }> = {};
      Object.entries(store[activeExamId] || {}).forEach(([sId, remObj]) => {
        m[sId] = {
          customRemarks: remObj?.customRemarks,
          subjectRemarks: remObj?.subjectRemarks ? { ...remObj.subjectRemarks } : {},
        };
      });
      out[activeExamId] = m;
    }
    return out;
  };

  const pushUndoSnapshot = useCallback((currentStudents: StudentReportRow[]) => {
    if (!isStorageReadyRef.current) {
      dirtyBeforeReadyRef.current = true;
    }
    const now = Date.now();
    // Group rapid keystrokes within 900ms into a single undo snapshot for 60fps typing
    if (now - lastUndoTimeRef.current < 900) return;
    lastUndoTimeRef.current = now;
    const snap: UndoSnapshot = {
      students: cloneRosterSnapshot(currentStudents),
      examMarksStore: cloneMarksStoreSnapshot(examMarksStoreRef.current, selectedExamRef.current),
      examBreakdownsStore: cloneBreakdownsStoreSnapshot(
        examBreakdownsStoreRef.current,
        selectedExamRef.current
      ),
      examRemarksStore: cloneRemarksStoreSnapshot(
        examRemarksStoreRef.current,
        selectedExamRef.current
      ),
    };
    setUndoStack((prev) => [...prev.slice(-25), snap]);
    setRedoStack([]);
  }, [setUndoStack, setRedoStack]);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setQuickToast(message);
    toastTimerRef.current = setTimeout(() => {
      setQuickToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const handleOpenRemarksTab = useCallback(() => {
    setActiveTab('remarks');
  }, [setActiveTab]);

  const handleOpenPage3InRemarks = useCallback(() => {
    setSelectedRemarkScope('co_scholastic_all');
    setActiveTab('remarks');
  }, [setActiveTab]);

  // Google Apps Script Auto-Sync state (SSR-safe initialization)
  const [sheetsSyncStatus, setSheetsSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const pendingSheetExamsRef = useRef<Set<string>>(new Set());
  const needsFullSheetSyncRef = useRef<boolean>(false);
  const studentsRef = useRef<StudentReportRow[]>(students);
  const selectedExamRef = useRef<string>(selectedExam);
  const liveExamIdRef = useRef<string>(liveExamId);
  const liveCoScholasticExamIdsRef = useRef<string[] | undefined>(liveCoScholasticExamIds);
  const academicSessionRef = useRef<string>(academicSession);
  const selectedClassRef = useRef<string>(selectedClass);
  const classesRef = useRef<ClassDefinition[]>(classes);
  const examConfigsRef = useRef<Record<string, ExamConfig>>(examConfigs);
  const examMarksStoreRef = useRef<ExamMarksStore>(examMarksStore);
  const examBreakdownsStoreRef = useRef<ExamBreakdownsStore>(examBreakdownsStore);
  const examRemarksStoreRef = useRef<ExamRemarksStore>(examRemarksStore);
  const reportCardTemplatesRef = useRef<ReportCardTemplateConfig[]>(reportCardTemplates);
  const examTemplateAssignmentsRef = useRef<ExamTemplateAssignmentMap>(examTemplateAssignments);

  useEffect(() => {
    isStorageReadyRef.current = isStorageReady;
    studentsRef.current = students;
    selectedExamRef.current = selectedExam;
    liveExamIdRef.current = liveExamId;
    liveCoScholasticExamIdsRef.current = liveCoScholasticExamIds;
    academicSessionRef.current = academicSession;
    selectedClassRef.current = selectedClass;
    classesRef.current = classes;
    examConfigsRef.current = examConfigs;
    examMarksStoreRef.current = examMarksStore;
    examBreakdownsStoreRef.current = examBreakdownsStore;
    examRemarksStoreRef.current = examRemarksStore;
    reportCardTemplatesRef.current = reportCardTemplates;
    examTemplateAssignmentsRef.current = examTemplateAssignments;
  }, [
    isStorageReady,
    students,
    selectedExam,
    liveExamId,
    liveCoScholasticExamIds,
    academicSession,
    selectedClass,
    classes,
    examConfigs,
    examMarksStore,
    examBreakdownsStore,
    examRemarksStore,
    reportCardTemplates,
    examTemplateAssignments,
  ]);

  // On route navigation away from '/', hand off the live in-memory ERP state to the shared
  // client cache so /settings and /designer hydrate in 0ms without a blank spinner.
  useEffect(() => {
    return () => {
      if (!isStorageReadyRef.current) return;
      setCachedErpSnapshot({
        state: {
          version: 1,
          initialized: true,
          updatedAt: stateUpdatedAtRef.current || Date.now(),
          academicSession: academicSessionRef.current,
          selectedClass: selectedClassRef.current,
          selectedExam: selectedExamRef.current,
          liveExamId: liveExamIdRef.current,
          ...(liveCoScholasticExamIdsRef.current !== undefined
            ? { liveCoScholasticExamIds: liveCoScholasticExamIdsRef.current }
            : {}),
          classes: classesRef.current,
          examConfigs: examConfigsRef.current,
          students: studentsRef.current,
          examMarksStore: examMarksStoreRef.current,
          examBreakdownsStore: examBreakdownsStoreRef.current,
          examRemarksStore: examRemarksStoreRef.current,
          reportCardTemplates: reportCardTemplatesRef.current,
          examTemplateAssignments: examTemplateAssignmentsRef.current,
        },
        etag: lastErpStateEtagRef.current,
        teacherProfile: teacherProfileRef.current,
        role: userRole,
        username: username || userRole,
      });
    };
  }, [userRole, username]);

  const cleanedLegacyBrowserDataRef = useRef(false);
  const deltaQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastErpStateEtagRef = useRef<string | null>(null);
  const pendingMicroDeltasRef = useRef<MarkDeltaItem[]>([]);
  const pendingMicroSnapshotRef = useRef<StudentReportRow[] | undefined>(undefined);
  const microDeltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // School Server SQLite WAL is the sole primary database.
  // Keep only lightweight UI view preferences in localStorage and purge any legacy bulky ERP keys
  // so browser storage can never bloat, lag typing, or conflict with the server database.
  const writeStateToLocalStorage = useCallback((state: PersistedErpState) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_CLASS, state.selectedClass);
      localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_EXAM, state.selectedExam);
      if (!cleanedLegacyBrowserDataRef.current) {
        cleanedLegacyBrowserDataRef.current = true;
        const legacyDataKeys = [
          SVA_STORAGE_KEYS.CLASSES,
          SVA_STORAGE_KEYS.EXAM_CONFIGS,
          SVA_STORAGE_KEYS.STUDENTS,
          SVA_STORAGE_KEYS.EXAM_MARKS_STORE,
          SVA_STORAGE_KEYS.EXAM_BREAKDOWNS_STORE,
          SVA_STORAGE_KEYS.EXAM_REMARKS_STORE,
          SVA_STORAGE_KEYS.REPORT_CARD_TEMPLATES,
          SVA_STORAGE_KEYS.EXAM_TEMPLATE_ASSIGNMENTS,
          SVA_STORAGE_KEYS.LIVE_EXAM,
          SVA_STORAGE_KEYS.UPDATED_AT,
          SVA_STORAGE_KEYS.INIT_FLAG,
        ];
        legacyDataKeys.forEach((key) => localStorage.removeItem(key));
      }
    } catch {
      // Ignore browser storage quota/privacy mode errors; server DB is primary
    }
  }, []);

  const persistToBackend = useCallback(
    (
      state: PersistedErpState,
      immediate = true,
      options?: { dirtyExams?: string[]; forceOverwrite?: boolean }
    ) => {
      if (userRole === 'teacher' && isCoScholasticSpecialist(teacherProfileRef.current)) {
        return Promise.resolve();
      }
      if (serverSaveTimerRef.current) {
        clearTimeout(serverSaveTimerRef.current);
        serverSaveTimerRef.current = null;
      }
      if (Array.isArray(options?.dirtyExams)) {
        for (const ex of options.dirtyExams) {
          if (typeof ex === 'string' && ex.trim()) {
            pendingDirtyExamsRef.current.add(ex.trim());
          }
        }
      }
      if (options?.forceOverwrite) {
        pendingForceOverwriteRef.current = true;
      }
      const send = (): Promise<void> => {
        const fullSheetSync = needsFullSheetSyncRef.current;
        const queuedExams = Array.from(pendingSheetExamsRef.current);
        const scopedDirty = Array.from(pendingDirtyExamsRef.current);
        const forceOverwrite = pendingForceOverwriteRef.current;
        pendingDirtyExamsRef.current = new Set();
        pendingForceOverwriteRef.current = false;
        const dirtyExams = Array.from(
          new Set([...queuedExams, ...scopedDirty])
        );
        const stateForServer: PersistedErpState = templatesLoadedFromServerRef.current
          ? state
          : (() => {
              const { reportCardTemplates: _omitTemplates, ...rest } = state;
              void _omitTemplates;
              return rest as PersistedErpState;
            })();
        const baseUpdatedAt = serverBaseUpdatedAtRef.current;
        const payload = JSON.stringify({
          state: stateForServer,
          dirtyExams,
          ...(baseUpdatedAt > 0 ? { baseUpdatedAt } : {}),
          ...(forceOverwrite ? { forceOverwrite: true } : {}),
        });
        const reqPromise = fetch('/api/erp-state', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(),
          },
          body: payload,
          keepalive: payload.length < 60000,
        })
          .then(async (res) => {
            if (res.ok) {
              setIsOffline(false);
              if (hasFailedFullSaveRef.current) {
                hasFailedFullSaveRef.current = false;
                syncUnsavedCount();
              }
              const data = await res.json().catch(() => null);
              if (typeof data?.updatedAt === 'number') {
                if (data.updatedAt > serverBaseUpdatedAtRef.current) {
                  serverBaseUpdatedAtRef.current = data.updatedAt;
                }
                if (data.updatedAt > stateUpdatedAtRef.current) {
                  stateUpdatedAtRef.current = data.updatedAt;
                  lastErpStateEtagRef.current =
                    userRole === 'admin'
                      ? `W/"erp-${data.updatedAt}-${activeTabRef.current === 'reportcards' ? 'f' : 's'}-a"`
                      : null;
                }
              }
              if (data?.syncStatus?.status === 'synced') {
                setSheetsSyncStatus('synced');
                if (data.syncStatus.lastSyncedAt) {
                  setLastSyncTime(data.syncStatus.lastSyncedAt);
                }
              } else if (data?.syncStatus?.status === 'syncing') {
                setSheetsSyncStatus('syncing');
              }
              if (fullSheetSync) {
                needsFullSheetSyncRef.current = false;
              }
              void loadEditedMarkCellsRef.current?.();
            } else if (res.status === 409) {
              hasFailedFullSaveRef.current = false;
              syncUnsavedCount();
              setSheetsSyncStatus('synced');
              const conflictData = await res.json().catch(() => null);
              console.warn('Backend ERP state write skipped (newer server state):', conflictData);
              showToast('Newer school records found on server — refreshing latest data.');
              void handleSoftRefreshFromServerRef.current?.();
            } else {
              for (const ex of scopedDirty) pendingDirtyExamsRef.current.add(ex);
              if (forceOverwrite) pendingForceOverwriteRef.current = true;
              setSheetsSyncStatus('error');
              if (res.status >= 500 || res.status === 408 || res.status === 429) {
                hasFailedFullSaveRef.current = true;
                syncUnsavedCount();
              }
              console.warn('Backend ERP state save rejected:', res.status);
            }
            return undefined;
          })
          .catch((err) => {
            for (const ex of scopedDirty) pendingDirtyExamsRef.current.add(ex);
            if (forceOverwrite) pendingForceOverwriteRef.current = true;
            setSheetsSyncStatus('error');
            hasFailedFullSaveRef.current = true;
            syncUnsavedCount();
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setIsOffline(true);
            }
            console.warn('Backend ERP state sync warning:', err);
          })
          .finally(() => {
            pendingBackendSavesRef.current.delete(reqPromise);
          });
        pendingBackendSavesRef.current.add(reqPromise);
        return reqPromise;
      };
      if (immediate) {
        return send();
      } else {
        serverSaveTimerRef.current = setTimeout(() => {
          serverSaveTimerRef.current = null;
          void send();
        }, 40);
        return Promise.resolve();
      }
    },
    [userRole, syncUnsavedCount, showToast]
  );

  const dispatchMarkDeltasNow = useCallback(
    (deltas: MarkDeltaItem[], nextStudentsSnapshot?: StudentReportRow[]) => {
      if (!deltas || deltas.length === 0) return;
      skipNextFullBackendPostRef.current = true;
      setSheetsSyncStatus('syncing');

      // If browser is offline right now, immediately store deltas in IndexedDB + register Background Sync
      // so edits survive closing the tab and auto-sync when connectivity returns.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setSheetsSyncStatus('error');
        failedSaveDeltasRef.current = mergePendingMarkDeltas(failedSaveDeltasRef.current, deltas);
        syncUnsavedCount();
        void enqueueOfflineDeltas(offlineAccountKey, deltas);
        return;
      }

      const CHUNK_SIZE = 40;
      const chunks: MarkDeltaItem[][] = [];
      for (let i = 0; i < deltas.length; i += CHUNK_SIZE) {
        chunks.push(deltas.slice(i, i + CHUNK_SIZE));
      }

      // Queue chunks strictly in FIFO order so rapid typing (e.g., "1" then "18")
      // can never arrive out-of-order and overwrite newer marks in SQLite.
      for (const chunk of chunks) {
        const payload = JSON.stringify({ deltas: chunk });
        pendingDeltasCountRef.current += 1;

        const runChunk = async (): Promise<void> => {
          try {
            const res = await fetch('/api/marks', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...getAdminAuthHeaders(),
              },
              body: payload,
              keepalive: payload.length < 60000,
            });
            if (res.status === 409) {
              const conflictBody = await res.json().catch(() => null);
              if (conflictBody?.needsFullSync) {
                const snapshot: PersistedErpState = {
                  version: 1,
                  initialized: true,
                  updatedAt: stateUpdatedAtRef.current || Date.now(),
                  academicSession: academicSessionRef.current,
                  selectedClass: selectedClassRef.current,
                  selectedExam: selectedExamRef.current,
                  liveExamId: liveExamIdRef.current,
                  classes: classesRef.current,
                  examConfigs: examConfigsRef.current,
                  students: nextStudentsSnapshot || studentsRef.current,
                  examMarksStore: examMarksStoreRef.current,
                  examBreakdownsStore: examBreakdownsStoreRef.current,
                  examRemarksStore: examRemarksStoreRef.current,
                  reportCardTemplates: reportCardTemplatesRef.current,
                  examTemplateAssignments: examTemplateAssignmentsRef.current,
                };
                await persistToBackend(snapshot, true, { dirtyExams: ['*'] });
              } else {
                void handleSoftRefreshFromServerRef.current?.();
              }
              return;
            }
            if (res.ok) {
              setIsOffline(false);
              const data = await res.json().catch(() => null);
              if (typeof data?.updatedAt === 'number') {
                if (data.updatedAt > serverBaseUpdatedAtRef.current) {
                  serverBaseUpdatedAtRef.current = data.updatedAt;
                }
                if (data.updatedAt > stateUpdatedAtRef.current) {
                  stateUpdatedAtRef.current = data.updatedAt;
                  lastErpStateEtagRef.current =
                    userRole === 'admin'
                      ? `W/"erp-${data.updatedAt}-${activeTabRef.current === 'reportcards' ? 'f' : 's'}-a"`
                      : null;
                }
              }
              if (Array.isArray(data?.editedCells) && data.editedCells.length > 0) {
                const incomingEdited = data.editedCells as EditedMarkCellRecord[];
                setEditedMarkCells((prev) => {
                  const byKey = new Map<string, EditedMarkCellRecord>();
                  for (const item of prev) {
                    byKey.set(
                      `${item.examId}::${item.studentId}::${item.subjectName}::${item.componentKey}`,
                      item
                    );
                  }
                  for (const item of incomingEdited) {
                    if (item && item.editedAfter1h) {
                      byKey.set(
                        `${item.examId}::${item.studentId}::${item.subjectName}::${item.componentKey}`,
                        item
                      );
                    }
                  }
                  return Array.from(byKey.values());
                });
              }
              if (data?.syncStatus?.status === 'synced') {
                setSheetsSyncStatus('synced');
                if (data.syncStatus.lastSyncedAt) {
                  setLastSyncTime(data.syncStatus.lastSyncedAt);
                }
              }
            } else {
              setSheetsSyncStatus('error');
              if (res.status >= 500 || res.status === 408 || res.status === 429) {
                failedSaveDeltasRef.current = mergePendingMarkDeltas(
                  failedSaveDeltasRef.current,
                  chunk
                );
                syncUnsavedCount();
                void saveOfflineQueuedDeltas(offlineAccountKey, failedSaveDeltasRef.current);
                void registerOfflineBackgroundSync();
              }
              console.warn('Instant mark delta save rejected:', res.status);
            }
          } catch (err) {
            setSheetsSyncStatus('error');
            failedSaveDeltasRef.current = mergePendingMarkDeltas(
              failedSaveDeltasRef.current,
              chunk
            );
            syncUnsavedCount();
            void saveOfflineQueuedDeltas(offlineAccountKey, failedSaveDeltasRef.current);
            void registerOfflineBackgroundSync();
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setIsOffline(true);
            }
            console.warn('Instant mark delta save warning:', err);
          }
        };

        const queuedPromise: Promise<void> = deltaQueueRef.current
          .then(runChunk, runChunk)
          .finally(() => {
            pendingDeltasCountRef.current = Math.max(0, pendingDeltasCountRef.current - 1);
            pendingBackendSavesRef.current.delete(queuedPromise);
          });
        deltaQueueRef.current = queuedPromise;
        pendingBackendSavesRef.current.add(queuedPromise);
      }
    },
    [persistToBackend, userRole, syncUnsavedCount, offlineAccountKey]
  );

  const flushBufferedMarkDeltas = useCallback(() => {
    if (microDeltaTimerRef.current) {
      clearTimeout(microDeltaTimerRef.current);
      microDeltaTimerRef.current = null;
    }
    if (pendingMicroDeltasRef.current.length === 0) return;

    const queued = pendingMicroDeltasRef.current;
    const snap = pendingMicroSnapshotRef.current;
    pendingMicroDeltasRef.current = [];
    pendingMicroSnapshotRef.current = undefined;

    // Coalesce duplicate rapid edits to the exact same cell (e.g. "8" then "85", or Backspace -> "1" -> "15")
    const deduped: MarkDeltaItem[] = [];
    const keyToIdx = new Map<string, number>();
    for (const item of queued) {
      let key: string | null = null;
      if (item.kind === 'subject_mark') {
        key = `m|${item.examId}|${item.studentId}|${item.subject}`;
      } else if (item.kind === 'internal_breakdown') {
        key = `b|${item.examId}|${item.studentId}|${item.subject}`;
      } else if (item.kind === 'student_remark') {
        key = `r|${item.examId}|${item.studentId}|${item.subject ?? ''}`;
      }
      if (key && keyToIdx.has(key)) {
        deduped[keyToIdx.get(key)!] = item;
      } else {
        if (key) keyToIdx.set(key, deduped.length);
        deduped.push(item);
      }
    }

    dispatchMarkDeltasNow(deduped, snap);
  }, [dispatchMarkDeltasNow]);

  flushBeforeNavigateRef.current = flushBufferedMarkDeltas;

  const sendInstantMarkDeltas = useCallback(
    (deltas: MarkDeltaItem[], nextStudentsSnapshot?: StudentReportRow[]) => {
      if (!deltas || deltas.length === 0) return;
      skipNextFullBackendPostRef.current = true;
      setSheetsSyncStatus('syncing');

      const isCurrentlyOnline =
        typeof navigator === 'undefined' ? true : navigator.onLine;
      const canMicroBatch =
        isCurrentlyOnline &&
        deltas.length <= 2 &&
        deltas.every(
          (d) =>
            d.kind === 'subject_mark' ||
            d.kind === 'internal_breakdown' ||
            d.kind === 'student_remark'
        );

      if (canMicroBatch) {
        pendingMicroDeltasRef.current.push(...deltas);
        if (nextStudentsSnapshot) {
          pendingMicroSnapshotRef.current = nextStudentsSnapshot;
        }
        if (microDeltaTimerRef.current) {
          clearTimeout(microDeltaTimerRef.current);
        }
        microDeltaTimerRef.current = setTimeout(() => {
          microDeltaTimerRef.current = null;
          flushBufferedMarkDeltas();
        }, 1200);
        return;
      }

      flushBufferedMarkDeltas();
      dispatchMarkDeltasNow(deltas, nextStudentsSnapshot);
    },
    [dispatchMarkDeltasNow, flushBufferedMarkDeltas]
  );

  const flushPendingBackendSaves = useCallback(async () => {
    flushBufferedMarkDeltas();
    if (serverSaveTimerRef.current) {
      clearTimeout(serverSaveTimerRef.current);
      serverSaveTimerRef.current = null;
      const snapshot: PersistedErpState = {
        version: 1,
        initialized: true,
        updatedAt: stateUpdatedAtRef.current || Date.now(),
        academicSession: academicSessionRef.current,
        selectedClass: selectedClassRef.current,
        selectedExam: selectedExamRef.current,
        liveExamId: liveExamIdRef.current,
        classes: classesRef.current,
        examConfigs: examConfigsRef.current,
        students: studentsRef.current,
        examMarksStore: examMarksStoreRef.current,
        examBreakdownsStore: examBreakdownsStoreRef.current,
        examRemarksStore: examRemarksStoreRef.current,
        reportCardTemplates: reportCardTemplatesRef.current,
        examTemplateAssignments: examTemplateAssignmentsRef.current,
      };
      persistToBackend(snapshot, true);
    }
    while (pendingBackendSavesRef.current.size > 0) {
      await Promise.allSettled(Array.from(pendingBackendSavesRef.current));
    }
  }, [persistToBackend, flushBufferedMarkDeltas]);

  // 1. Hydrate once from localStorage AND /api/erp-state?fresh=1 without ever overwriting saved data with defaults
  useEffect(() => {
    let cancelled = false;
    if (typeof window === 'undefined') return;

    const applyHydratedState = (
      state: PersistedErpState,
      resolvedTeacherProfile?: TeacherProfile | null
    ) => {
      const resolvedClasses =
        Array.isArray(state.classes) && state.classes.length > 0
          ? state.classes
          : defaultErpState.classes;
      const effectiveProfile = resolvedTeacherProfile ?? teacherProfileRef.current;

      // For teachers on initial mount, automatically open the Live Exam (or best exam with visible subjects)
      const resolvedLiveExam = resolveLiveExamId({
        liveExamId: state.liveExamId,
        selectedExam: state.selectedExam,
        examConfigs: state.examConfigs,
      });
      const resolvedLiveCoScholastic = Array.isArray(state.liveCoScholasticExamIds)
        ? state.liveCoScholasticExamIds
        : undefined;
      let effectiveExam = state.selectedExam;
      let preparedStudents = state.students;
      let preparedMarksStore = state.examMarksStore;
      let preparedBreakdownsStore = state.examBreakdownsStore;
      let preparedRemarksStore = state.examRemarksStore || {};

      if (userRole === 'teacher' && !userPickedExamBeforeReadyRef.current) {
        let bestExam = state.selectedExam;
        if (isCoScholasticSpecialist(effectiveProfile)) {
          bestExam = resolveInitialSpecialistExam({
            preferredExam: state.selectedExam,
            liveExamId: resolvedLiveExam,
            liveCoScholasticExamIds: resolvedLiveCoScholastic,
            examConfigs: state.examConfigs,
          });
        } else {
          const examIds = Object.keys(state.examConfigs || {});
          bestExam = resolveInitialTeacherExam({
            preferredExam: resolvedLiveExam,
            examIds,
            allSections: getSectionNames(resolvedClasses),
            profile: effectiveProfile,
            getSubjectsForExamAndSection: (exId, sec) => {
              const rawCfg = state.examConfigs?.[exId];
              if (!rawCfg) return SVA_SUBJECTS.map((s) => s.name);
              const eff = getEffectiveExamConfigForClass(rawCfg, sec, resolvedClasses);
              const subs =
                isPtExam(rawCfg.code || exId) &&
                !hasCsInPtExam(sec, getGradeForSection(resolvedClasses, sec))
                  ? eff.subjects.filter((s) => {
                    const lower = s.name.trim().toLowerCase();
                    return lower !== 'computer science' && lower !== 'cs';
                  })
                : eff.subjects;
              return subs.map((s) => s.name);
            },
          });
        }
        if (bestExam && bestExam !== state.selectedExam) {
          const switched = switchExamState({
            students: state.students,
            currentExam: state.selectedExam,
            targetExam: bestExam,
            examConfigs: state.examConfigs,
            initialConfigs: INITIAL_EXAM_CONFIGS,
            examMarksStore: state.examMarksStore,
            examBreakdownsStore: state.examBreakdownsStore,
            examRemarksStore: state.examRemarksStore,
          });
          effectiveExam = bestExam;
          preparedStudents = switched.nextRoster;
          preparedMarksStore = switched.nextMarksStore;
          preparedBreakdownsStore = switched.nextBreakdownsStore;
          preparedRemarksStore = switched.nextRemarksStore;
        }
      }

      const resolvedExamCfg =
        state.examConfigs?.[effectiveExam] || defaultErpState.examConfigs['SA-1'];
      const effectiveSelectedClass =
        userRole === 'teacher' && !userPickedClassBeforeReadyRef.current
          ? resolveInitialTeacherSection(
              getSectionNames(resolvedClasses),
              state.selectedClass,
              effectiveProfile,
              (resolvedExamCfg?.subjects || SVA_SUBJECTS).map((s) => s.name)
            )
          : state.selectedClass;

      // Ensure active exam marks and breakdowns from examMarksStore/examBreakdownsStore are synchronized onto students
      const activeExamMarks = preparedMarksStore?.[effectiveExam] || {};
      const activeExamBds = preparedBreakdownsStore?.[effectiveExam] || {};
      const activeExamRems = preparedRemarksStore?.[effectiveExam];
      const syncedStudents = preparedStudents.map((st) => {
        const storedMarks = activeExamMarks[st.id];
        const storedBds = activeExamBds[st.id];
        const storedRem = activeExamRems ? activeExamRems[st.id] : undefined;
        const nextMarks = storedMarks ? { ...st.marks, ...storedMarks } : { ...st.marks };
        const nextBds: Record<string, SubjectBreakdown> = storedBds
          ? { ...storedBds }
          : { ...(st.breakdowns || {}) };
        for (const [subKey, val] of Object.entries(nextMarks)) {
          if (val === null || val === undefined) {
            delete nextBds[subKey];
          }
        }
        return {
          ...st,
          marks: nextMarks,
          breakdowns: nextBds,
          ...(activeExamRems !== undefined
            ? {
                customRemarks: storedRem?.customRemarks ?? '',
                subjectRemarks: storedRem?.subjectRemarks
                  ? { ...storedRem.subjectRemarks }
                  : {},
              }
            : {}),
        };
      });

      const resolvedReportCardTemplates =
        Array.isArray(state.reportCardTemplates) && state.reportCardTemplates.length > 0
          ? state.reportCardTemplates
          : reportCardTemplatesRef.current;
      const resolvedExamTemplateAssignments = state.examTemplateAssignments || {};

      stateUpdatedAtRef.current = state.updatedAt || Date.now();
      serverBaseUpdatedAtRef.current = state.updatedAt || 0;
      lastSyncedSnapshotRef.current = {
        selectedClass: effectiveSelectedClass,
        selectedExam: effectiveExam,
        liveExamId: resolvedLiveExam,
        liveCoScholasticExamIds: resolvedLiveCoScholastic,
        classes: resolvedClasses,
        examConfigs: state.examConfigs,
        students: syncedStudents,
        examMarksStore: preparedMarksStore,
        examBreakdownsStore: preparedBreakdownsStore,
        examRemarksStore: preparedRemarksStore,
        reportCardTemplates: resolvedReportCardTemplates,
        examTemplateAssignments: resolvedExamTemplateAssignments,
      };
      setClasses(resolvedClasses);
      setExamConfigs(state.examConfigs);
      setStudents(syncedStudents);
      setExamMarksStore(preparedMarksStore);
      setExamBreakdownsStore(preparedBreakdownsStore);
      setExamRemarksStore(preparedRemarksStore);
      setReportCardTemplates(resolvedReportCardTemplates);
      setExamTemplateAssignments(resolvedExamTemplateAssignments);
      setLiveExamId(resolvedLiveExam);
      setLiveCoScholasticExamIds(resolvedLiveCoScholastic);
      if (typeof state.academicSession === 'string' && state.academicSession.trim()) {
        setAcademicSession(state.academicSession.trim());
        academicSessionRef.current = state.academicSession.trim();
      }
      setSelectedExam(effectiveExam);
      setExportExam(effectiveExam);
      setSelectedClass(effectiveSelectedClass);
      setExportClass(effectiveSelectedClass);
      selectedExamRef.current = effectiveExam;
      liveExamIdRef.current = resolvedLiveExam;
      liveCoScholasticExamIdsRef.current = resolvedLiveCoScholastic;
      selectedClassRef.current = effectiveSelectedClass;
      classesRef.current = resolvedClasses;
      studentsRef.current = syncedStudents;
      examConfigsRef.current = state.examConfigs;
      examMarksStoreRef.current = preparedMarksStore;
      examBreakdownsStoreRef.current = preparedBreakdownsStore;
      examRemarksStoreRef.current = preparedRemarksStore;
      reportCardTemplatesRef.current = resolvedReportCardTemplates;
      examTemplateAssignmentsRef.current = resolvedExamTemplateAssignments;
    };

    // Remember only lightweight UI view filter preferences from browser storage;
    // school records ALWAYS come exclusively from the School Server SQLite database.
    let preferredBrowserClass: string | null = null;
    let preferredBrowserExam: string | null = null;
    try {
      preferredBrowserClass = localStorage.getItem(SVA_STORAGE_KEYS.SELECTED_CLASS);
      preferredBrowserExam = localStorage.getItem(SVA_STORAGE_KEYS.SELECTED_EXAM);
    } catch {}

    // If authoritative server state was already handed to us at login/boot, apply local UI view filters immediately without firing a duplicate /api/erp-state?fresh=1 request
    if (hasInitialServerStateRef.current) {
      let stateToApply = initialPreparedState;
      const isInitSpecialist =
        userRole === 'teacher' && isCoScholasticSpecialist(teacherProfileRef.current);
      const validSection =
        preferredBrowserClass &&
        ((isInitSpecialist && preferredBrowserClass === 'all') ||
          (getSectionNames(initialPreparedState.classes).includes(preferredBrowserClass) &&
            (userRole === 'admin' ||
              canUserViewSection(preferredBrowserClass, userRole, teacherProfileRef.current))))
          ? preferredBrowserClass
          : initialPreparedState.selectedClass;
      const validExam =
        preferredBrowserExam &&
        initialPreparedState.examConfigs?.[preferredBrowserExam] &&
        (!isInitSpecialist ||
          !isPtExam(
            initialPreparedState.examConfigs[preferredBrowserExam]?.code || preferredBrowserExam
          ))
          ? preferredBrowserExam
          : initialPreparedState.selectedExam;
      if (validExam !== stateToApply.selectedExam) {
        const switched = switchExamState({
          students: stateToApply.students,
          currentExam: stateToApply.selectedExam,
          targetExam: validExam,
          examConfigs: stateToApply.examConfigs,
          initialConfigs: INITIAL_EXAM_CONFIGS,
          examMarksStore: stateToApply.examMarksStore,
          examBreakdownsStore: stateToApply.examBreakdownsStore,
          examRemarksStore: stateToApply.examRemarksStore,
        });
        stateToApply = {
          ...stateToApply,
          selectedExam: validExam,
          selectedClass: validSection,
          students: switched.nextRoster,
          examMarksStore: switched.nextMarksStore,
          examBreakdownsStore: switched.nextBreakdownsStore,
          examRemarksStore: switched.nextRemarksStore,
        };
        applyHydratedState(stateToApply, teacherProfileRef.current);
      } else if (validSection !== stateToApply.selectedClass) {
        selectedClassRef.current = validSection;
        lastSyncedSnapshotRef.current = {
          ...lastSyncedSnapshotRef.current,
          selectedClass: validSection,
        };
        setSelectedClass(validSection);
        setExportClass(validSection);
      }
      writeStateToLocalStorage(stateToApply);
      setSheetsSyncStatus('synced');
      isStorageReadyRef.current = true;
      setIsStorageReady(true);
      return;
    }

    (async () => {
      await Promise.resolve();
      if (cancelled) return;

      let remoteState: PersistedErpState | null = null;
      let serverResponded = false;
      let freshTeacherProfile: TeacherProfile | null | undefined = undefined;
      try {
        // Reuse the in-flight slim /api/erp-state fetch already started by AuthGateShell (with ETag support)
        const prefetched = await prefetchErpState(userRole, username || userRole, {
          slim: activeTabRef.current !== 'reportcards',
        });
        if (prefetched.ok) {
          if (
            !prefetched.templatesOmitted &&
            Array.isArray(prefetched.state?.reportCardTemplates) &&
            prefetched.state.reportCardTemplates.length > 0
          ) {
            templatesLoadedFromServerRef.current = true;
          }
          if (prefetched.etag) lastErpStateEtagRef.current = prefetched.etag;
          serverResponded = true;
          if (userRole === 'teacher') {
            if (prefetched.teacherRemoved) {
              setStoredTeacherProfile(null);
              showToast('Your account access was removed by Admin.');
              onLogoutRef.current?.();
              return;
            }
            if (prefetched.teacherProfile) {
              freshTeacherProfile = prefetched.teacherProfile;
              setTeacherProfile(freshTeacherProfile);
              teacherProfileRef.current = freshTeacherProfile;
              setStoredTeacherProfile(freshTeacherProfile);
            }
          }
          if (prefetched.state && prefetched.state.initialized) {
            remoteState = prefetched.state;
          }
          setSheetsSyncStatus('synced');
          setLastSyncTime(
            prefetched.lastSyncedAt ||
              new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
          );
        } else {
          setSheetsSyncStatus('error');
        }
      } catch {
        setSheetsSyncStatus('error');
      }

      if (cancelled) return;

      if (!dirtyBeforeReadyRef.current) {
        // School Server SQLite DB is strictly the sole authoritative data source.
        // Browser storage never supplies or overrides school records.
        const baseAuthoritative =
          remoteState && remoteState.initialized
            ? remoteState
            : createDefaultErpState(
                INITIAL_EXAM_CONFIGS,
                (await import('@/lib/sva-students-data')).ALL_SVA_STUDENTS,
                getDefaultClassNumberForSection
              );
        const resolvedProfileForHydrate = freshTeacherProfile ?? teacherProfileRef.current;
        const isHydrateSpecialist =
          userRole === 'teacher' && isCoScholasticSpecialist(resolvedProfileForHydrate);
        const authoritative: PersistedErpState = {
          ...baseAuthoritative,
          selectedClass:
            preferredBrowserClass &&
            ((isHydrateSpecialist && preferredBrowserClass === 'all') ||
              getSectionNames(baseAuthoritative.classes).includes(preferredBrowserClass))
              ? preferredBrowserClass
              : baseAuthoritative.selectedClass,
          selectedExam:
            preferredBrowserExam &&
            baseAuthoritative.examConfigs?.[preferredBrowserExam] &&
            (!isHydrateSpecialist ||
              !isPtExam(
                baseAuthoritative.examConfigs[preferredBrowserExam]?.code || preferredBrowserExam
              ))
              ? preferredBrowserExam
              : baseAuthoritative.selectedExam,
        };
        if (authoritative) {
          let stateToApply = authoritative;
          const pickedExam = userPickedExamBeforeReadyRef.current;
          if (pickedExam && pickedExam !== authoritative.selectedExam) {
            const switched = switchExamState({
              students: authoritative.students,
              currentExam: authoritative.selectedExam,
              targetExam: pickedExam,
              examConfigs: authoritative.examConfigs,
              initialConfigs: INITIAL_EXAM_CONFIGS,
              examMarksStore: authoritative.examMarksStore,
              examBreakdownsStore: authoritative.examBreakdownsStore,
              examRemarksStore: authoritative.examRemarksStore,
            });
            stateToApply = {
              ...authoritative,
              selectedExam: pickedExam,
              students: switched.nextRoster,
              examMarksStore: switched.nextMarksStore,
              examBreakdownsStore: switched.nextBreakdownsStore,
              examRemarksStore: switched.nextRemarksStore,
            };
          }
          const pickedClass = userPickedClassBeforeReadyRef.current;
          if (pickedClass) {
            stateToApply = { ...stateToApply, selectedClass: pickedClass };
          }
          applyHydratedState(stateToApply, freshTeacherProfile);
          writeStateToLocalStorage(stateToApply);

          // On first-ever empty server DB boot, Admin seeds the initial school structure into SQLite once
          if (userRole === 'admin' && serverResponded && !remoteState) {
            persistToBackend(authoritative, true, { dirtyExams: ['*'] });
          }
        }
      }

      skipInitialMountSyncRef.current = true;
      isStorageReadyRef.current = true;
      setIsStorageReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [defaultErpState, initialPreparedState, writeStateToLocalStorage, persistToBackend, userRole, username, showToast]);

  // Local School Server SQLite WAL persists immediately on every /api/marks and /api/erp-state write.
  const flushPendingGoogleSheetSync = useCallback(async (): Promise<boolean> => {
    needsFullSheetSyncRef.current = false;
    pendingSheetExamsRef.current.clear();
    return true;
  }, []);

  // Soft-refresh latest school state from SQLite WAL in place (preserving current UI filters and without reload)
  const handleSoftRefreshFromServer = useCallback(async () => {
    if (
      serverSaveTimerRef.current ||
      microDeltaTimerRef.current ||
      pendingMicroDeltasRef.current.length > 0 ||
      pendingBackendSavesRef.current.size > 0 ||
      pendingDeltasCountRef.current > 0 ||
      failedSaveDeltasRef.current.length > 0 ||
      hasFailedFullSaveRef.current
    ) {
      return;
    }
    try {
      const res = await fetch('/api/erp-state?fresh=1', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) return;
      const refreshedEtag = res.headers.get('etag');
      if (refreshedEtag) lastErpStateEtagRef.current = refreshedEtag;
      const payload = await res.json().catch(() => null);
      if (!payload?.exists || !payload?.state?.initialized) return;
      const remote = payload.state as PersistedErpState;
      const resolvedClasses =
        Array.isArray(remote.classes) && remote.classes.length > 0
          ? remote.classes
          : classesRef.current;
      const currentExamId = selectedExamRef.current;
      const nextConfigs =
        remote.examConfigs && Object.keys(remote.examConfigs).length > 0
          ? remote.examConfigs
          : examConfigsRef.current;
      const nextMarksStore = remote.examMarksStore || {};
      const nextBreakdownsStore = remote.examBreakdownsStore || {};
      const nextRemarksStore = remote.examRemarksStore || {};
      const activeExamMarks = nextMarksStore[currentExamId] || {};
      const activeExamBds = nextBreakdownsStore[currentExamId] || {};
      const activeExamRems = nextRemarksStore[currentExamId];

      const syncedStudents = (remote.students || []).map((st) => {
        const storedMarks = activeExamMarks[st.id];
        const storedBds = activeExamBds[st.id];
        const storedRem = activeExamRems ? activeExamRems[st.id] : undefined;
        const nextMarks = storedMarks ? { ...st.marks, ...storedMarks } : { ...st.marks };
        const nextBds: Record<string, SubjectBreakdown> = storedBds
          ? { ...storedBds }
          : { ...(st.breakdowns || {}) };
        for (const [subKey, val] of Object.entries(nextMarks)) {
          if (val === null || val === undefined) {
            delete nextBds[subKey];
          }
        }
        return {
          ...st,
          marks: nextMarks,
          breakdowns: nextBds,
          ...(activeExamRems !== undefined
            ? {
                customRemarks: storedRem?.customRemarks ?? '',
                subjectRemarks: storedRem?.subjectRemarks
                  ? { ...storedRem.subjectRemarks }
                  : {},
              }
            : {}),
        };
      });

      const resolvedLiveExam = resolveLiveExamId({
        liveExamId: remote.liveExamId,
        selectedExam: currentExamId,
        examConfigs: nextConfigs,
      });
      const resolvedLiveCoScholastic = Array.isArray(remote.liveCoScholasticExamIds)
        ? remote.liveCoScholasticExamIds
        : undefined;

      stateUpdatedAtRef.current = remote.updatedAt || Date.now();
      serverBaseUpdatedAtRef.current = remote.updatedAt || 0;
      lastSyncedSnapshotRef.current = {
        selectedClass: selectedClassRef.current,
        selectedExam: currentExamId,
        liveExamId: resolvedLiveExam,
        liveCoScholasticExamIds: resolvedLiveCoScholastic,
        classes: resolvedClasses,
        examConfigs: nextConfigs,
        students: syncedStudents,
        examMarksStore: nextMarksStore,
        examBreakdownsStore: nextBreakdownsStore,
        examRemarksStore: nextRemarksStore,
        reportCardTemplates:
          Array.isArray(remote.reportCardTemplates) && remote.reportCardTemplates.length > 0
            ? remote.reportCardTemplates
            : reportCardTemplatesRef.current,
        examTemplateAssignments:
          remote.examTemplateAssignments || examTemplateAssignmentsRef.current,
      };
      classesRef.current = resolvedClasses;
      examConfigsRef.current = nextConfigs;
      studentsRef.current = syncedStudents;
      examMarksStoreRef.current = nextMarksStore;
      examBreakdownsStoreRef.current = nextBreakdownsStore;
      examRemarksStoreRef.current = nextRemarksStore;
      liveExamIdRef.current = resolvedLiveExam;
      liveCoScholasticExamIdsRef.current = resolvedLiveCoScholastic;
      setClasses(resolvedClasses);
      setExamConfigs(nextConfigs);
      setStudents(syncedStudents);
      setExamMarksStore(nextMarksStore);
      setExamBreakdownsStore(nextBreakdownsStore);
      setExamRemarksStore(nextRemarksStore);
      setLiveExamId(resolvedLiveExam);
      setLiveCoScholasticExamIds(resolvedLiveCoScholastic);
      if (typeof remote.academicSession === 'string' && remote.academicSession.trim()) {
        academicSessionRef.current = remote.academicSession.trim();
        setAcademicSession(remote.academicSession.trim());
      }
      if (typeof window !== 'undefined') {
        try {
          Object.values(SVA_STORAGE_KEYS)
            .filter((k) => k !== SVA_STORAGE_KEYS.SELECTED_CLASS && k !== SVA_STORAGE_KEYS.SELECTED_EXAM)
            .forEach((k) => localStorage.removeItem(k));
        } catch {}
      }
    } catch {
      // Non-fatal soft refresh error
    }
  }, []);

  handleSoftRefreshFromServerRef.current = handleSoftRefreshFromServer;

  // 1b. Automatic 10-second bidirectional sync between Admin, Teachers, and Google Sheets
  useEffect(() => {
    if (!isStorageReady) return;
    let isMounted = true;
    let isPolling = false;

    const applyUpdatedTeacherPermissions = (
      nextProfile: TeacherProfile,
      resolvedClasses: ClassDefinition[],
      resolvedExamConfigs: Record<string, ExamConfig>,
      currentRoster: StudentReportRow[],
      currentMarksStore: ExamMarksStore,
      currentBreakdownsStore: ExamBreakdownsStore,
      currentRemarksStore: ExamRemarksStore,
      currentLiveExamId: string,
      currentLiveCoScholasticExamIds?: string[]
    ) => {
      setTeacherProfile(nextProfile);
      teacherProfileRef.current = nextProfile;
      setStoredTeacherProfile(nextProfile);

      const allSections = getSectionNames(resolvedClasses);
      const examIds = Object.keys(resolvedExamConfigs || {});
      const bestExam = isCoScholasticSpecialist(nextProfile)
        ? resolveInitialSpecialistExam({
            preferredExam: selectedExamRef.current,
            liveExamId: currentLiveExamId,
            liveCoScholasticExamIds: currentLiveCoScholasticExamIds,
            examConfigs: resolvedExamConfigs,
          })
        : resolveInitialTeacherExam({
            preferredExam: currentLiveExamId || selectedExamRef.current,
            examIds,
            allSections,
            profile: nextProfile,
            getSubjectsForExamAndSection: (exId, sec) => {
              const rawCfg = resolvedExamConfigs?.[exId];
              if (!rawCfg) return SVA_SUBJECTS.map((s) => s.name);
              const eff = getEffectiveExamConfigForClass(rawCfg, sec, resolvedClasses);
              const subs =
                isPtExam(rawCfg.code || exId) &&
                !hasCsInPtExam(sec, getGradeForSection(resolvedClasses, sec))
                  ? eff.subjects.filter((s) => {
                      const lower = s.name.trim().toLowerCase();
                      return lower !== 'computer science' && lower !== 'cs';
                    })
                  : eff.subjects;
              return subs.map((s) => s.name);
            },
          });

      let activeRoster = currentRoster;
      let activeMarksStore = currentMarksStore;
      let activeBreakdownsStore = currentBreakdownsStore;
      let activeRemarksStore = currentRemarksStore;
      const targetExam =
        bestExam && resolvedExamConfigs?.[bestExam] ? bestExam : selectedExamRef.current;

      if (targetExam !== selectedExamRef.current) {
        const switched = switchExamState({
          students: currentRoster,
          currentExam: selectedExamRef.current,
          targetExam,
          examConfigs: resolvedExamConfigs,
          initialConfigs: INITIAL_EXAM_CONFIGS,
          examMarksStore: currentMarksStore,
          examBreakdownsStore: currentBreakdownsStore,
          examRemarksStore: currentRemarksStore,
        });
        activeRoster = switched.nextRoster;
        activeMarksStore = switched.nextMarksStore;
        activeBreakdownsStore = switched.nextBreakdownsStore;
        activeRemarksStore = switched.nextRemarksStore;
        setStudents(activeRoster);
        setExamMarksStore(activeMarksStore);
        setExamBreakdownsStore(activeBreakdownsStore);
        setExamRemarksStore(activeRemarksStore);
        studentsRef.current = activeRoster;
        examMarksStoreRef.current = activeMarksStore;
        examBreakdownsStoreRef.current = activeBreakdownsStore;
        examRemarksStoreRef.current = activeRemarksStore;
        setSelectedExam(targetExam);
        setExportExam(targetExam);
        selectedExamRef.current = targetExam;
      }

      const rawExamCfg =
        resolvedExamConfigs?.[targetExam] ||
        examConfigsRef.current[targetExam] ||
        defaultErpState.examConfigs['SA-1'];
      const targetSection = resolveInitialTeacherSection(
        allSections,
        selectedClassRef.current,
        nextProfile,
        (rawExamCfg?.subjects || SVA_SUBJECTS).map((s) => s.name)
      );

      if (isCoScholasticSpecialist(nextProfile)) {
        lastSyncedSnapshotRef.current = {
          ...lastSyncedSnapshotRef.current,
          selectedClass: targetSection,
          selectedExam: targetExam,
          liveExamId: currentLiveExamId,
          liveCoScholasticExamIds: currentLiveCoScholasticExamIds,
          classes: resolvedClasses,
          examConfigs: resolvedExamConfigs,
          students: activeRoster,
          examMarksStore: activeMarksStore,
          examBreakdownsStore: activeBreakdownsStore,
          examRemarksStore: activeRemarksStore,
        };
        selectedClassRef.current = targetSection;
        setSelectedClass(targetSection);
        setExportClass(targetSection);
        setSelectedRemarkScope('co_scholastic_assigned');
        showToast('Updated permissions from Admin');
        return;
      }

      const effCfg = getEffectiveExamConfigForClass(rawExamCfg, targetSection, resolvedClasses);
      const effSubjectNames = (
        isPtExam(rawExamCfg?.code || targetExam) &&
        !hasCsInPtExam(targetSection, getGradeForSection(resolvedClasses, targetSection))
          ? effCfg.subjects.filter((s) => {
              const lower = s.name.trim().toLowerCase();
              return lower !== 'computer science' && lower !== 'cs';
            })
          : effCfg.subjects
      ).map((s) => s.name);
      const visibleSubjectNames = getVisibleSubjectsForClass(
        effSubjectNames,
        targetSection,
        'teacher',
        nextProfile
      );
      const defaults = getDefaultTeacherScopesForSection({
        section: targetSection,
        profile: nextProfile,
        visibleSubjectNames,
      });

      lastSyncedSnapshotRef.current = {
        ...lastSyncedSnapshotRef.current,
        selectedClass: targetSection,
        selectedExam: targetExam,
        liveExamId: currentLiveExamId,
        liveCoScholasticExamIds: currentLiveCoScholasticExamIds,
        classes: resolvedClasses,
        examConfigs: resolvedExamConfigs,
        students: activeRoster,
        examMarksStore: activeMarksStore,
        examBreakdownsStore: activeBreakdownsStore,
        examRemarksStore: activeRemarksStore,
      };
      selectedClassRef.current = targetSection;
      setSelectedClass(targetSection);
      setExportClass(targetSection);
      setSelectedSubject(defaults.selectedSubject);
      if (defaults.internalActiveSubject) {
        setInternalActiveSubject(defaults.internalActiveSubject);
      }
      setSelectedRemarkScope(defaults.selectedRemarkScope);
      setExportSubjectScope(defaults.exportSubjectScope);
      showToast('Updated permissions from Admin');
    };

    const syncFromServer = async () => {
      if (isPolling || !isMounted) return;
      isPolling = true;
      try {
        // 1. Flush any queued Sheet pushes/retries first
        const sheetOk = await flushPendingGoogleSheetSync();
        if (!isMounted) return;

        // 2. Pull authoritative ERP state + user permissions unless local changes are in-flight or queued offline
        if (
          serverSaveTimerRef.current ||
          microDeltaTimerRef.current ||
          pendingMicroDeltasRef.current.length > 0 ||
          pendingBackendSavesRef.current.size > 0 ||
          pendingDeltasCountRef.current > 0 ||
          failedSaveDeltasRef.current.length > 0 ||
          hasFailedFullSaveRef.current
        ) {
          return;
        }

        const conditionalHeaders: Record<string, string> = {
          ...getAdminAuthHeaders(),
        };
        if (lastErpStateEtagRef.current) {
          conditionalHeaders['If-None-Match'] = lastErpStateEtagRef.current;
        }
        const useSlimPoll = activeTabRef.current !== 'reportcards';
        const pollParams = new URLSearchParams();
        if (useSlimPoll) pollParams.set('slim', '1');
        if (
          userRole === 'admin' &&
          !lastErpStateEtagRef.current &&
          stateUpdatedAtRef.current > 0
        ) {
          pollParams.set('since', String(stateUpdatedAtRef.current));
        }
        const pollQs = pollParams.toString();
        const pollUrl = pollQs ? `/api/erp-state?${pollQs}` : '/api/erp-state';

        const res = await fetch(pollUrl, {
          cache: 'no-store',
          headers: conditionalHeaders,
        });
        if (res.status === 304) {
          const notModifiedEtag = res.headers.get('etag');
          if (notModifiedEtag) lastErpStateEtagRef.current = notModifiedEtag;
          return;
        }
        if (
          !res.ok ||
          !isMounted ||
          serverSaveTimerRef.current ||
          microDeltaTimerRef.current ||
          pendingMicroDeltasRef.current.length > 0 ||
          pendingBackendSavesRef.current.size > 0 ||
          pendingDeltasCountRef.current > 0 ||
          failedSaveDeltasRef.current.length > 0 ||
          hasFailedFullSaveRef.current
        ) {
          return;
        }
        const freshEtag = res.headers.get('etag');
        if (freshEtag) lastErpStateEtagRef.current = freshEtag;
        const payload = await res.json();

        // If teacher was deleted by Admin, terminate session cleanly
        if (userRole === 'teacher' && payload?.teacherProfile === null) {
          setStoredTeacherProfile(null);
          showToast('Your account access was removed by Admin.');
          onLogoutRef.current?.();
          return;
        }

        let resolvedClasses = classesRef.current;
        let resolvedExamConfigs = examConfigsRef.current;
        let resolvedRoster = studentsRef.current;
        let resolvedMarksStore = examMarksStoreRef.current;
        let resolvedBreakdownsStore = examBreakdownsStoreRef.current;
        let resolvedRemarksStore = examRemarksStoreRef.current;
        let resolvedLiveExamId = liveExamIdRef.current;
        let resolvedLiveCoScholasticExamIds = liveCoScholasticExamIdsRef.current;

        const nextProfile =
          userRole === 'teacher' && payload?.teacherProfile
            ? (payload.teacherProfile as TeacherProfile)
            : null;
        const profileChanged = Boolean(
          nextProfile && didTeacherPermissionsChange(teacherProfileRef.current, nextProfile)
        );

        if (payload?.exists && payload?.state?.initialized) {
          const remote = payload.state as PersistedErpState;
          if ((remote.updatedAt || 0) > stateUpdatedAtRef.current) {
            const remoteLiveExamId = resolveLiveExamId({
              liveExamId: remote.liveExamId,
              selectedExam: remote.selectedExam,
              examConfigs: remote.examConfigs,
            });
            const remoteLiveCoScholastic = Array.isArray(remote.liveCoScholasticExamIds)
              ? remote.liveCoScholasticExamIds
              : undefined;
            const effectiveProfile = nextProfile ?? teacherProfileRef.current;
            const isSyncSpecialist =
              userRole === 'teacher' && isCoScholasticSpecialist(effectiveProfile);
            const prevLiveSaIds = resolveLiveCoScholasticExamIds({
              liveCoScholasticExamIds: liveCoScholasticExamIdsRef.current,
              liveExamId: liveExamIdRef.current,
              examConfigs: examConfigsRef.current,
            });
            const nextLiveSaIds = resolveLiveCoScholasticExamIds({
              liveCoScholasticExamIds: remoteLiveCoScholastic,
              liveExamId: remoteLiveExamId,
              examConfigs: remote.examConfigs,
            });
            const liveSaChangedByAdmin =
              isSyncSpecialist &&
              JSON.stringify(prevLiveSaIds) !== JSON.stringify(nextLiveSaIds);
            const liveExamChangedByAdmin =
              userRole === 'teacher' &&
              !isSyncSpecialist &&
              remoteLiveExamId !== liveExamIdRef.current &&
              Boolean(remote.examConfigs?.[remoteLiveExamId]);
            const nextRemoteClasses =
              Array.isArray(remote.classes) && remote.classes.length > 0
                ? remote.classes
                : defaultErpState.classes;
            const keepExam = isSyncSpecialist
              ? resolveInitialSpecialistExam({
                  preferredExam: selectedExamRef.current,
                  liveExamId: remoteLiveExamId,
                  liveCoScholasticExamIds: remoteLiveCoScholastic,
                  examConfigs: remote.examConfigs,
                })
              : liveExamChangedByAdmin
              ? resolveInitialTeacherExam({
                  preferredExam: remoteLiveExamId,
                  examIds: Object.keys(remote.examConfigs || {}),
                  allSections: getSectionNames(nextRemoteClasses),
                  profile: effectiveProfile,
                  getSubjectsForExamAndSection: (exId, sec) => {
                    const rawCfg = remote.examConfigs?.[exId];
                    if (!rawCfg) return SVA_SUBJECTS.map((s) => s.name);
                    const eff = getEffectiveExamConfigForClass(rawCfg, sec, nextRemoteClasses);
                    const subs =
                      isPtExam(rawCfg.code || exId) &&
                      !hasCsInPtExam(sec, getGradeForSection(nextRemoteClasses, sec))
                        ? eff.subjects.filter((s) => {
                            const lower = s.name.trim().toLowerCase();
                            return lower !== 'computer science' && lower !== 'cs';
                          })
                        : eff.subjects;
                    return subs.map((s) => s.name);
                  },
                })
              : remote.examConfigs?.[selectedExamRef.current]
              ? selectedExamRef.current
              : remoteLiveExamId;
            const switched = switchExamState({
              students: remote.students,
              currentExam: remote.selectedExam,
              targetExam: keepExam,
              examConfigs: remote.examConfigs,
              initialConfigs: INITIAL_EXAM_CONFIGS,
              examMarksStore: remote.examMarksStore,
              examBreakdownsStore: remote.examBreakdownsStore,
              examRemarksStore: remote.examRemarksStore,
            });
            resolvedClasses = nextRemoteClasses;
            resolvedExamConfigs = remote.examConfigs;
            resolvedRoster = switched.nextRoster;
            resolvedMarksStore = switched.nextMarksStore;
            resolvedBreakdownsStore = switched.nextBreakdownsStore;
            resolvedRemarksStore = switched.nextRemarksStore;
            resolvedLiveExamId = remoteLiveExamId;
            resolvedLiveCoScholasticExamIds = remoteLiveCoScholastic;

            const keepClass =
              userRole === 'teacher'
                ? resolveInitialTeacherSection(
                    getSectionNames(resolvedClasses),
                    selectedClassRef.current,
                    effectiveProfile,
                    (resolvedExamConfigs?.[keepExam]?.subjects || SVA_SUBJECTS).map(
                      (s) => s.name
                    )
                  )
                : getSectionNames(resolvedClasses).includes(selectedClassRef.current)
                ? selectedClassRef.current
                : remote.selectedClass;

            const mergedState: PersistedErpState = {
              ...remote,
              selectedExam: keepExam,
              liveExamId: resolvedLiveExamId,
              ...(resolvedLiveCoScholasticExamIds !== undefined
                ? { liveCoScholasticExamIds: resolvedLiveCoScholasticExamIds }
                : {}),
              selectedClass: keepClass,
              classes: resolvedClasses,
              students: resolvedRoster,
              examMarksStore: resolvedMarksStore,
              examBreakdownsStore: resolvedBreakdownsStore,
              examRemarksStore: resolvedRemarksStore,
            };

            const resolvedReportCardTemplates =
              Array.isArray(remote.reportCardTemplates) && remote.reportCardTemplates.length > 0
                ? remote.reportCardTemplates
                : reportCardTemplatesRef.current;
            const resolvedExamTemplateAssignments =
              remote.examTemplateAssignments || examTemplateAssignmentsRef.current;

            const examChangedBySync = keepExam !== selectedExamRef.current;
            stateUpdatedAtRef.current = remote.updatedAt || Date.now();
            serverBaseUpdatedAtRef.current = remote.updatedAt || 0;
            lastSyncedSnapshotRef.current = {
              selectedClass: keepClass,
              selectedExam: keepExam,
              liveExamId: resolvedLiveExamId,
              liveCoScholasticExamIds: resolvedLiveCoScholasticExamIds,
              classes: resolvedClasses,
              examConfigs: resolvedExamConfigs,
              students: resolvedRoster,
              examMarksStore: resolvedMarksStore,
              examBreakdownsStore: resolvedBreakdownsStore,
              examRemarksStore: resolvedRemarksStore,
              reportCardTemplates: resolvedReportCardTemplates,
              examTemplateAssignments: resolvedExamTemplateAssignments,
            };
            setClasses(resolvedClasses);
            setExamConfigs(resolvedExamConfigs);
            setStudents(resolvedRoster);
            setExamMarksStore(resolvedMarksStore);
            setExamBreakdownsStore(resolvedBreakdownsStore);
            setExamRemarksStore(resolvedRemarksStore);
            setReportCardTemplates(resolvedReportCardTemplates);
            setExamTemplateAssignments(resolvedExamTemplateAssignments);
            setLiveExamId(resolvedLiveExamId);
            setLiveCoScholasticExamIds(resolvedLiveCoScholasticExamIds);
            if (typeof mergedState.academicSession === 'string' && mergedState.academicSession.trim()) {
              setAcademicSession(mergedState.academicSession.trim());
              academicSessionRef.current = mergedState.academicSession.trim();
            }
            setSelectedExam(keepExam);
            setExportExam(keepExam);
            setSelectedClass(keepClass);
            setExportClass(keepClass);
            if (examChangedBySync || liveExamChangedByAdmin || liveSaChangedByAdmin) {
              setUndoStack([]);
              setRedoStack([]);
            }
            selectedExamRef.current = keepExam;
            liveExamIdRef.current = resolvedLiveExamId;
            liveCoScholasticExamIdsRef.current = resolvedLiveCoScholasticExamIds;
            selectedClassRef.current = keepClass;
            classesRef.current = resolvedClasses;
            studentsRef.current = resolvedRoster;
            examConfigsRef.current = resolvedExamConfigs;
            examMarksStoreRef.current = resolvedMarksStore;
            examBreakdownsStoreRef.current = resolvedBreakdownsStore;
            examRemarksStoreRef.current = resolvedRemarksStore;
            reportCardTemplatesRef.current = resolvedReportCardTemplates;
            examTemplateAssignmentsRef.current = resolvedExamTemplateAssignments;
            writeStateToLocalStorage(mergedState);
            void loadEditedMarkCellsRef.current?.(keepExam);
            if (liveSaChangedByAdmin) {
              showToast(
                nextLiveSaIds.length > 0
                  ? `Admin opened ${nextLiveSaIds.join(', ')} for Page 3 remarks`
                  : 'Admin closed Live SA exams for Page 3 remarks'
              );
            } else if (liveExamChangedByAdmin) {
              showToast(`Admin set ${resolvedLiveExamId} as the Live Exam`);
            }
          }
        }

        if (nextProfile && profileChanged) {
          applyUpdatedTeacherPermissions(
            nextProfile,
            resolvedClasses,
            resolvedExamConfigs,
            resolvedRoster,
            resolvedMarksStore,
            resolvedBreakdownsStore,
            resolvedRemarksStore,
            resolvedLiveExamId,
            resolvedLiveCoScholasticExamIds
          );
        }

        if (payload?.syncStatus) {
          if (payload.syncStatus.status === 'synced') {
            setSheetsSyncStatus('synced');
            if (payload.syncStatus.lastSyncedAt) {
              setLastSyncTime(payload.syncStatus.lastSyncedAt);
            }
          } else if (payload.syncStatus.status === 'syncing') {
            setSheetsSyncStatus('syncing');
          } else if (payload.syncStatus.status === 'error') {
            setSheetsSyncStatus('error');
          }
        } else if (
          sheetOk &&
          !needsFullSheetSyncRef.current &&
          pendingSheetExamsRef.current.size === 0
        ) {
          setSheetsSyncStatus('synced');
          setLastSyncTime(
            new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );
        }
      } catch {
      } finally {
        isPolling = false;
      }
    };

    let sseSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let sseSyncIsUrgent = false;
    let focusSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingSyncOnVisible = false;
    let lastFallbackPollAt = Date.now();

    const scheduleSseSync = (baseDelayMs: number, jitterMs: number, urgent = false) => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        pendingSyncOnVisible = true;
        return;
      }
      if (sseSyncTimer) {
        if (!urgent || sseSyncIsUrgent) return;
        clearTimeout(sseSyncTimer);
        sseSyncTimer = null;
      }
      sseSyncIsUrgent = urgent;
      const delayMs = baseDelayMs + Math.floor(Math.random() * jitterMs);
      sseSyncTimer = setTimeout(() => {
        sseSyncTimer = null;
        sseSyncIsUrgent = false;
        if (!isMounted) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          pendingSyncOnVisible = true;
          return;
        }
        lastFallbackPollAt = Date.now();
        void syncFromServer();
      }, delayMs);
    };

    const scheduleFocusSync = () => {
      if (!isMounted) return;
      pendingSyncOnVisible = false;
      if (sseSyncTimer) {
        clearTimeout(sseSyncTimer);
        sseSyncTimer = null;
        sseSyncIsUrgent = false;
      }
      if (focusSyncTimer) return;
      focusSyncTimer = setTimeout(() => {
        focusSyncTimer = null;
        if (!isMounted) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          return;
        }
        lastFallbackPollAt = Date.now();
        void syncFromServer();
      }, 150);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleFocusSync();
      }
    };

    const handleWindowFocus = () => {
      scheduleFocusSync();
    };

    // Real-time SSE stream with server-side coalescing + client jitter so 50 concurrent users never storm /api/erp-state
    let eventSource: EventSource | null = null;
    let sseConnected = false;
    if (typeof window !== 'undefined' && typeof EventSource !== 'undefined') {
      try {
        const sseToken = getStoredAdminToken();
        const eventsUrl = sseToken
          ? `/api/events?token=${encodeURIComponent(sseToken)}`
          : '/api/events';
        let sseErrors = 0;
        eventSource = new EventSource(eventsUrl);
        eventSource.onopen = () => {
          sseErrors = 0;
          sseConnected = true;
        };
        eventSource.onerror = () => {
          sseConnected = false;
          sseErrors += 1;
          if (sseErrors >= 2 && eventSource) {
            eventSource.close();
            eventSource = null;
          }
        };
        eventSource.onmessage = (msg) => {
          if (!isMounted || !msg.data) return;
          try {
            const ev = JSON.parse(msg.data);
            if (ev?.type === 'sheet_sync') {
              if (ev.status === 'synced') {
                setSheetsSyncStatus('synced');
                if (ev.lastSyncedAt) setLastSyncTime(ev.lastSyncedAt);
              } else if (ev.status === 'syncing') {
                setSheetsSyncStatus('syncing');
              } else if (ev.status === 'error') {
                setSheetsSyncStatus('error');
              }
            } else if (ev?.type === 'users_update') {
              scheduleSseSync(150, 300, true);
            } else if (
              ev?.type === 'erp_update' &&
              typeof ev.updatedAt === 'number' &&
              ev.updatedAt > stateUpdatedAtRef.current
            ) {
              const hasLocalUnsavedEdits =
                Boolean(serverSaveTimerRef.current) ||
                Boolean(microDeltaTimerRef.current) ||
                pendingMicroDeltasRef.current.length > 0 ||
                pendingDeltasCountRef.current > 0 ||
                failedSaveDeltasRef.current.length > 0 ||
                hasFailedFullSaveRef.current ||
                pendingBackendSavesRef.current.size > 0;
              if (
                !hasLocalUnsavedEdits &&
                Array.isArray(ev.deltas) &&
                ev.deltas.length > 0
              ) {
                const applied = applyIncomingSseDeltas({
                  deltas: ev.deltas,
                  selectedExam: selectedExamRef.current,
                  students: studentsRef.current,
                  examMarksStore: examMarksStoreRef.current,
                  examBreakdownsStore: examBreakdownsStoreRef.current,
                  examRemarksStore: examRemarksStoreRef.current,
                });
                if (applied.applied && !applied.requiresFullSync) {
                  stateUpdatedAtRef.current = ev.updatedAt;
                  if (ev.updatedAt > serverBaseUpdatedAtRef.current) {
                    serverBaseUpdatedAtRef.current = ev.updatedAt;
                  }
                  studentsRef.current = applied.students;
                  examMarksStoreRef.current = applied.examMarksStore;
                  examBreakdownsStoreRef.current = applied.examBreakdownsStore;
                  examRemarksStoreRef.current = applied.examRemarksStore;
                  lastSyncedSnapshotRef.current = {
                    ...lastSyncedSnapshotRef.current,
                    students: applied.students,
                    examMarksStore: applied.examMarksStore,
                    examBreakdownsStore: applied.examBreakdownsStore,
                    examRemarksStore: applied.examRemarksStore,
                  };
                  setStudents(applied.students);
                  setExamMarksStore(applied.examMarksStore);
                  setExamBreakdownsStore(applied.examBreakdownsStore);
                  setExamRemarksStore(applied.examRemarksStore);
                  setCachedErpSnapshot({
                    state: {
                      version: 1,
                      initialized: true,
                      ...lastSyncedSnapshotRef.current,
                      updatedAt: ev.updatedAt,
                    },
                    etag: null,
                    teacherProfile: teacherProfileRef.current,
                    role: userRole,
                    username,
                  });
                  void loadEditedMarkCellsRef.current?.(selectedExamRef.current);
                  return;
                }
              }
              scheduleSseSync(2200, 2800, false);
              void loadEditedMarkCellsRef.current?.(selectedExamRef.current);
            }
          } catch {}
        };
      } catch {}
    }

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      const minGapMs = sseConnected ? 60000 : 15000;
      if (pendingSyncOnVisible || now - lastFallbackPollAt >= minGapMs) {
        pendingSyncOnVisible = false;
        lastFallbackPollAt = now;
        void syncFromServer();
      }
    }, 15000);

    syncFromServerRef.current = syncFromServer;
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    if (skipInitialMountSyncRef.current) {
      skipInitialMountSyncRef.current = false;
    } else {
      void syncFromServer();
    }

    return () => {
      isMounted = false;
      syncFromServerRef.current = null;
      if (sseSyncTimer) {
        clearTimeout(sseSyncTimer);
        sseSyncTimer = null;
      }
      if (focusSyncTimer) {
        clearTimeout(focusSyncTimer);
        focusSyncTimer = null;
      }
      if (eventSource) {
        eventSource.close();
      }
      clearInterval(intervalId);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    isStorageReady,
    userRole,
    username,
    defaultErpState.classes,
    defaultErpState.examConfigs,
    writeStateToLocalStorage,
    flushPendingGoogleSheetSync,
    showToast,
  ]);

  // 2. Persist state changes to BOTH localStorage and /api/erp-state ONLY when actual user changes differ from last synced state
  useEffect(() => {
    const snap = lastSyncedSnapshotRef.current;
    const nextComparable = {
      liveExamId,
      liveCoScholasticExamIds,
      classes,
      examConfigs,
      students,
      examMarksStore,
      examBreakdownsStore,
      examRemarksStore,
      reportCardTemplates,
      examTemplateAssignments,
    };
    const dataChanged = haveErpSnapshotDataChanged(snap, nextComparable);
    const filterChanged =
      selectedClass !== snap.selectedClass || selectedExam !== snap.selectedExam;

    if (!isStorageReady) {
      return;
    }
    if (!dataChanged && !filterChanged) {
      return;
    }

    // Changing only the viewed class/exam filter is a local view preference and must NEVER overwrite server marks/state or bump updatedAt
    if (!dataChanged) {
      lastSyncedSnapshotRef.current = {
        ...snap,
        selectedClass,
        selectedExam,
      };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_CLASS, selectedClass);
          localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_EXAM, selectedExam);
        } catch {}
      }
      return;
    }

    if (userRole === 'admin' && (classes !== snap.classes || examConfigs !== snap.examConfigs)) {
      needsFullSheetSyncRef.current = true;
    }

    const dirtyExams = collectChangedExamIdsForSnapshot(snap, nextComparable, selectedExam);
    const updatedAt = Date.now();
    stateUpdatedAtRef.current = updatedAt;
    lastSyncedSnapshotRef.current = {
      selectedClass,
      selectedExam,
      liveExamId,
      liveCoScholasticExamIds,
      classes,
      examConfigs,
      students,
      examMarksStore,
      examBreakdownsStore,
      examRemarksStore,
      reportCardTemplates,
      examTemplateAssignments,
    };
    const nextState: PersistedErpState = {
      version: 1,
      initialized: true,
      updatedAt,
      selectedClass,
      selectedExam,
      liveExamId,
      ...(liveCoScholasticExamIds !== undefined ? { liveCoScholasticExamIds } : {}),
      classes,
      examConfigs,
      students,
      examMarksStore,
      examBreakdownsStore,
      examRemarksStore,
      reportCardTemplates,
      examTemplateAssignments,
    };

    writeStateToLocalStorage(nextState);
    if (skipNextFullBackendPostRef.current) {
      skipNextFullBackendPostRef.current = false;
    } else {
      // Persist immediately (0ms) so structural, bulk, or undo/redo edits never drop on tab close
      persistToBackend(nextState, true, { dirtyExams });
    }
  }, [
    isStorageReady,
    userRole,
    selectedClass,
    selectedExam,
    liveExamId,
    liveCoScholasticExamIds,
    classes,
    examConfigs,
    students,
    examMarksStore,
    examBreakdownsStore,
    examRemarksStore,
    reportCardTemplates,
    examTemplateAssignments,
    writeStateToLocalStorage,
    persistToBackend,
  ]);

  // Flush any pending backend write or micro-batched mark deltas before tab close or reload
  useEffect(() => {
    if (!isStorageReady) return;
    const flushPendingSave = (event?: Event) => {
      if (event?.type === 'pagehide') {
        reportSessionCloseBeacon();
      }
      if (pendingMicroDeltasRef.current.length > 0 && typeof navigator !== 'undefined' && !navigator.onLine) {
        void enqueueOfflineDeltas(offlineAccountKey, pendingMicroDeltasRef.current);
      }
      flushBufferedMarkDeltas();
      if (failedSaveDeltasRef.current.length > 0) {
        void saveOfflineQueuedDeltas(offlineAccountKey, failedSaveDeltasRef.current);
        void registerOfflineBackgroundSync();
      }
      const hasUnsavedWork =
        pendingDeltasCountRef.current > 0 ||
        pendingBackendSavesRef.current.size > 0 ||
        pendingMicroDeltasRef.current.length > 0 ||
        failedSaveDeltasRef.current.length > 0 ||
        hasFailedFullSaveRef.current ||
        serverSaveTimerRef.current !== null;

      if (hasUnsavedWork && event?.type === 'beforeunload') {
        event.preventDefault();
        (event as BeforeUnloadEvent).returnValue = '';
      }

      if (!serverSaveTimerRef.current) return;
      clearTimeout(serverSaveTimerRef.current);
      serverSaveTimerRef.current = null;
      if (userRole === 'teacher' && isCoScholasticSpecialist(teacherProfileRef.current)) {
        return;
      }
      const snapshot: PersistedErpState = {
        version: 1,
        initialized: true,
        updatedAt: stateUpdatedAtRef.current || Date.now(),
        academicSession: academicSessionRef.current,
        selectedClass: selectedClassRef.current,
        selectedExam: selectedExamRef.current,
        liveExamId: liveExamIdRef.current,
        ...(liveCoScholasticExamIdsRef.current !== undefined
          ? { liveCoScholasticExamIds: liveCoScholasticExamIdsRef.current }
          : {}),
        classes: classesRef.current,
        examConfigs: examConfigsRef.current,
        students: studentsRef.current,
        examMarksStore: examMarksStoreRef.current,
        examBreakdownsStore: examBreakdownsStoreRef.current,
        examRemarksStore: examRemarksStoreRef.current,
        ...(templatesLoadedFromServerRef.current
          ? { reportCardTemplates: reportCardTemplatesRef.current }
          : {}),
        examTemplateAssignments: examTemplateAssignmentsRef.current,
      };
      const dirtyExams = Array.from(pendingDirtyExamsRef.current);
      const forceOverwrite = pendingForceOverwriteRef.current;
      pendingDirtyExamsRef.current = new Set();
      pendingForceOverwriteRef.current = false;
      const baseUpdatedAt = serverBaseUpdatedAtRef.current;
      const payload = JSON.stringify({
        state: snapshot,
        dirtyExams,
        ...(baseUpdatedAt > 0 ? { baseUpdatedAt } : {}),
        ...(forceOverwrite ? { forceOverwrite: true } : {}),
      });
      fetch('/api/erp-state', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: payload,
        keepalive: payload.length < 60000,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', flushPendingSave);
    window.addEventListener('beforeunload', flushPendingSave);
    return () => {
      window.removeEventListener('pagehide', flushPendingSave);
      window.removeEventListener('beforeunload', flushPendingSave);
    };
  }, [isStorageReady, flushBufferedMarkDeltas, offlineAccountKey, userRole]);

  const retryPendingSaves = useCallback(
    async (silentIfNone = false) => {
      if (isRetryingSavesRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        return;
      }
      const deltasToRetry = failedSaveDeltasRef.current.slice();
      const shouldRetryFullState = hasFailedFullSaveRef.current;
      if (deltasToRetry.length === 0 && !shouldRetryFullState) {
        if (!silentIfNone) {
          setIsOffline(false);
        }
        return;
      }

      isRetryingSavesRef.current = true;
      setIsRetryingSaves(true);
      failedSaveDeltasRef.current = [];
      hasFailedFullSaveRef.current = false;
      syncUnsavedCount();

      try {
        if (deltasToRetry.length > 0) {
          dispatchMarkDeltasNow(deltasToRetry);
          await deltaQueueRef.current;
        }
        if (shouldRetryFullState) {
          const snapshot: PersistedErpState = {
            version: 1,
            initialized: true,
            updatedAt: stateUpdatedAtRef.current || Date.now(),
            academicSession: academicSessionRef.current,
            selectedClass: selectedClassRef.current,
            selectedExam: selectedExamRef.current,
            liveExamId: liveExamIdRef.current,
            classes: classesRef.current,
            examConfigs: examConfigsRef.current,
            students: studentsRef.current,
            examMarksStore: examMarksStoreRef.current,
            examBreakdownsStore: examBreakdownsStoreRef.current,
            examRemarksStore: examRemarksStoreRef.current,
            reportCardTemplates: reportCardTemplatesRef.current,
            examTemplateAssignments: examTemplateAssignmentsRef.current,
          };
          await persistToBackend(snapshot, true);
        }

        await saveOfflineQueuedDeltas(offlineAccountKey, failedSaveDeltasRef.current);

        if (failedSaveDeltasRef.current.length === 0 && !hasFailedFullSaveRef.current) {
          setIsOffline(false);
          showToast('All offline edits synced safely to server.');
        }
      } finally {
        isRetryingSavesRef.current = false;
        setIsRetryingSaves(false);
        syncUnsavedCount();
      }
    },
    [dispatchMarkDeltasNow, persistToBackend, showToast, syncUnsavedCount, offlineAccountKey]
  );

  const handleDiscardQueuedDeltas = useCallback(() => {
    failedSaveDeltasRef.current = [];
    hasFailedFullSaveRef.current = false;
    syncUnsavedCount();
    void clearOfflineQueuedDeltas(offlineAccountKey);
    void syncFromServerRef.current?.();
    showToast('Cleared offline queue and refreshed server records.');
  }, [offlineAccountKey, showToast, syncUnsavedCount]);

  // Restore any offline edits stored in IndexedDB from an earlier session / closed tab,
  // overlay them immediately onto the live grid, and auto-sync if online.
  useEffect(() => {
    if (!isStorageReady || hasRehydratedOfflineQueueRef.current || typeof window === 'undefined') {
      return;
    }
    hasRehydratedOfflineQueueRef.current = true;
    let cancelled = false;

    void (async () => {
      const savedDeltas = await loadOfflineQueuedDeltas(offlineAccountKey);
      if (cancelled || savedDeltas.length === 0) return;

      // Overlay saved offline cell edits onto current React state so the teacher never loses sight of them
      const overlaid = applyIncomingSseDeltas({
        deltas: savedDeltas,
        selectedExam: selectedExamRef.current,
        students: studentsRef.current,
        examMarksStore: examMarksStoreRef.current,
        examBreakdownsStore: examBreakdownsStoreRef.current,
        examRemarksStore: examRemarksStoreRef.current,
      });

      if (overlaid.applied) {
        skipNextFullBackendPostRef.current = true;
        studentsRef.current = overlaid.students;
        examMarksStoreRef.current = overlaid.examMarksStore;
        examBreakdownsStoreRef.current = overlaid.examBreakdownsStore;
        examRemarksStoreRef.current = overlaid.examRemarksStore;
        setStudents(overlaid.students);
        setExamMarksStore(overlaid.examMarksStore);
        setExamBreakdownsStore(overlaid.examBreakdownsStore);
        setExamRemarksStore(overlaid.examRemarksStore);
      }

      failedSaveDeltasRef.current = mergePendingMarkDeltas(
        failedSaveDeltasRef.current,
        savedDeltas
      );
      syncUnsavedCount();

      if (navigator.onLine) {
        void retryPendingSaves(true);
      } else {
        setIsOffline(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isStorageReady, offlineAccountKey, retryPendingSaves, syncUnsavedCount]);

  // Listen for Service Worker Background Sync completion messages
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'SVA_OFFLINE_QUEUE_SYNCED') {
        void (async () => {
          const remaining = await loadOfflineQueuedDeltas(offlineAccountKey);
          failedSaveDeltasRef.current = remaining;
          syncUnsavedCount();
          if (remaining.length === 0) {
            setIsOffline(false);
            showToast(
              `Synced ${event.data.syncedCount || 'queued'} offline edits in the background.`
            );
            void syncFromServerRef.current?.();
          }
        })();
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [offlineAccountKey, showToast, syncUnsavedCount]);

  // Wi-Fi / Internet drop detector + automatic retry when connection returns
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);

    const handleOffline = () => {
      setIsOffline(true);
    };
    const handleOnline = () => {
      setIsOffline(false);
      void retryPendingSaves(true);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [retryPendingSaves]);

  // Gentle auto-retry every 12s ONLY while there are queued failed saves and the browser is online
  useEffect(() => {
    if (unsavedChangesCount === 0 || isOffline) return;
    const retryTimer = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void retryPendingSaves(true);
      }
    }, 12000);
    return () => clearInterval(retryTimer);
  }, [unsavedChangesCount, isOffline, retryPendingSaves]);

  // Gentle once-a-day safety backup reminder for Admins (appears after 10s dwell, never on first paint)
  useEffect(() => {
    if (userRole !== 'admin' || !isStorageReady || typeof window === 'undefined') {
      setShowBackupReminder(false);
      return;
    }
    let storedLastBackup: string | null = null;
    let storedSnoozed: string | null = null;
    try {
      storedLastBackup = window.localStorage.getItem(LAST_BACKUP_DATE_STORAGE_KEY);
      storedSnoozed = window.localStorage.getItem(BACKUP_SNOOZE_DATE_STORAGE_KEY);
    } catch {}
    setLastBackupDate(storedLastBackup);

    if (
      !shouldShowDailyBackupReminder({
        lastBackupDate: storedLastBackup,
        snoozedDate: storedSnoozed,
      })
    ) {
      setShowBackupReminder(false);
      return;
    }

    const dwellTimer = setTimeout(() => {
      setShowBackupReminder(true);
    }, 10000);
    return () => clearTimeout(dwellTimer);
  }, [userRole, isStorageReady]);

  // Load shared teacher/admin remark presets once the workspace is ready
  useEffect(() => {
    if (!isStorageReady) return;
    let cancelled = false;
    fetch('/api/remark-presets', {
      cache: 'no-store',
      headers: { ...getAdminAuthHeaders() },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.presets)) {
          setCustomRemarkPresets(data.presets);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isStorageReady, userRole]);

  const handleSaveRemarkPreset = useCallback(
    async (params: {
      text: string;
      scope: RemarkPresetScope;
      subject: string | null;
    }): Promise<boolean> => {
      try {
        const res = await fetch('/api/remark-presets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(),
          },
          body: JSON.stringify(params),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          showToast(data?.error || 'Could not save remark preset.');
          return false;
        }
        if (Array.isArray(data?.presets)) {
          setCustomRemarkPresets(data.presets);
        }
        showToast(
          data?.duplicate
            ? 'This remark preset is already saved.'
            : 'Remark preset saved for quick selection.'
        );
        return true;
      } catch {
        showToast('Could not save preset — please check your internet connection.');
        return false;
      }
    },
    [showToast]
  );

  const handleDeleteRemarkPreset = useCallback(
    async (presetId: string): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/remark-presets?id=${encodeURIComponent(presetId)}`,
          {
            method: 'DELETE',
            headers: { ...getAdminAuthHeaders() },
          }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          showToast(data?.error || 'Could not delete remark preset.');
          return false;
        }
        if (Array.isArray(data?.presets)) {
          setCustomRemarkPresets(data.presets);
        }
        showToast('Remark preset removed.');
        return true;
      } catch {
        showToast('Could not delete preset right now.');
        return false;
      }
    },
    [showToast]
  );

  const syncStoresForExam = useCallback((examId: string, roster: StudentReportRow[], syncRemarks?: boolean) => {
    const shouldSyncRemarks =
      syncRemarks !== undefined ? syncRemarks : examId === selectedExamRef.current;
    const marksMap: Record<string, Record<string, number | 'AB' | null>> = {};
    const bdMap: Record<string, Record<string, SubjectBreakdown>> = {};
    const remMap: Record<string, { customRemarks?: string; subjectRemarks?: Record<string, string> }> = {};
    roster.forEach((s) => {
      marksMap[s.id] = { ...s.marks };
      if (s.breakdowns) {
        bdMap[s.id] = { ...s.breakdowns };
      }
      if (shouldSyncRemarks) {
        remMap[s.id] = {
          customRemarks: s.customRemarks || '',
          subjectRemarks: s.subjectRemarks ? { ...s.subjectRemarks } : {},
        };
      }
    });
    setExamMarksStore((prev) => {
      const next = { ...prev, [examId]: marksMap };
      examMarksStoreRef.current = next;
      return next;
    });
    setExamBreakdownsStore((prev) => {
      const next = { ...prev, [examId]: bdMap };
      examBreakdownsStoreRef.current = next;
      return next;
    });
    if (shouldSyncRemarks) {
      setExamRemarksStore((prev) => {
        const next = { ...prev, [examId]: remMap };
        examRemarksStoreRef.current = next;
        return next;
      });
    }
  }, [setExamMarksStore, setExamBreakdownsStore, setExamRemarksStore]);

  // O(1) single-student exam store sync for fast keystroke latency
  const syncSingleStudentToExamStore = useCallback(
    (examId: string, updatedStudent: StudentReportRow, syncRemarks = false) => {
      setExamMarksStore((prev) => {
        const nextExamMap = {
          ...(prev[examId] || {}),
          [updatedStudent.id]: { ...updatedStudent.marks },
        };
        const next = { ...prev, [examId]: nextExamMap };
        examMarksStoreRef.current = next;
        return next;
      });
      setExamBreakdownsStore((prev) => {
        const nextExamBdMap = { ...(prev[examId] || {}) };
        if (updatedStudent.breakdowns) {
          nextExamBdMap[updatedStudent.id] = { ...updatedStudent.breakdowns };
        } else {
          delete nextExamBdMap[updatedStudent.id];
        }
        const next = { ...prev, [examId]: nextExamBdMap };
        examBreakdownsStoreRef.current = next;
        return next;
      });
      if (syncRemarks) {
        setExamRemarksStore((prev) => {
          const nextExamRemMap = {
            ...(prev[examId] || {}),
            [updatedStudent.id]: {
              customRemarks: updatedStudent.customRemarks || '',
              subjectRemarks: updatedStudent.subjectRemarks
                ? { ...updatedStudent.subjectRemarks }
                : {},
            },
          };
          const next = { ...prev, [examId]: nextExamRemMap };
          examRemarksStoreRef.current = next;
          return next;
        });
      }
    },
    [setExamMarksStore, setExamBreakdownsStore, setExamRemarksStore]
  );

  // Server-owned Google Sheets push is already triggered automatically on every /api/marks and /api/erp-state save.
  // Keep triggerAutoSync as a lightweight UI indicator update without holding fragile browser-only timers.
  const triggerAutoSync = useCallback(
    (
      _studentsToSync: StudentReportRow[],
      overrideExamId?: string,
      _overrideExamCfg?: ExamConfig
    ) => {
      const queuedExam = overrideExamId || selectedExamRef.current;
      if (overrideExamId && overrideExamId !== selectedExamRef.current) {
        pendingSheetExamsRef.current.add(queuedExam);
      }
      setSheetsSyncStatus('syncing');
    },
    [setSheetsSyncStatus]
  );

  const commitRemarkEdit = useCallback(
    (studentId: string, val: string, subjectName?: string, targetExamId?: string) => {
      const targetExam = targetExamId || selectedExamRef.current;
      const currentRoster = studentsRef.current;

      if (targetExam !== selectedExamRef.current) {
        setExamRemarksStore((prev) => {
          const prevExamRem = prev[targetExam] || {};
          const prevStuRem = prevExamRem[studentId] || { customRemarks: '', subjectRemarks: {} };
          const nextStuRem = subjectName
            ? {
                ...prevStuRem,
                subjectRemarks: {
                  ...(prevStuRem.subjectRemarks || {}),
                  [subjectName]: val,
                },
              }
            : {
                ...prevStuRem,
                customRemarks: val,
              };
          const next = {
            ...prev,
            [targetExam]: {
              ...prevExamRem,
              [studentId]: nextStuRem,
            },
          };
          examRemarksStoreRef.current = next;
          return next;
        });
        sendInstantMarkDeltas([
          {
            kind: 'student_remark',
            studentId,
            examId: targetExam,
            ...(subjectName ? { subject: subjectName } : {}),
            remark: val,
          },
        ]);
        triggerAutoSync(currentRoster, targetExam);
        return;
      }

      let updatedStudentRow: StudentReportRow | null = null;
      const updated = currentRoster.map((s) => {
        if (s.id !== studentId) return s;
        updatedStudentRow = subjectName
          ? updateStudentSubjectRemark(s, subjectName, val)
          : updateStudentClassRemark(s, val);
        return updatedStudentRow;
      });
      if (!updatedStudentRow) return;
      pushUndoSnapshot(currentRoster);
      studentsRef.current = updated;
      setStudents(updated);
      syncSingleStudentToExamStore(targetExam, updatedStudentRow, true);
      sendInstantMarkDeltas(
        [
          {
            kind: 'student_remark',
            studentId,
            examId: targetExam,
            ...(subjectName ? { subject: subjectName } : {}),
            remark: val,
          },
        ],
        updated
      );
      triggerAutoSync(updated);
    },
    [pushUndoSnapshot, syncSingleStudentToExamStore, sendInstantMarkDeltas, triggerAutoSync, setExamRemarksStore]
  );

  const commitCoScholasticEdit = useCallback(
    (
      studentId: string,
      indicatorKey: SaCoScholasticIndicatorKey,
      val: string,
      targetExamId?: string
    ) => {
      const currentExamId = targetExamId || selectedExamRef.current;
      const currentProfile = teacherProfileRef.current;
      if (
        !canUserEditCoScholasticExam({
          examId: currentExamId,
          liveExamId: liveExamIdRef.current,
          liveCoScholasticExamIds: liveCoScholasticExamIdsRef.current,
          examConfigs: examConfigsRef.current,
          role: userRole,
          profile: currentProfile,
        })
      ) {
        showToast('View Only: Page 3 remarks can only be edited in Live SA exams.');
        return;
      }
      const currentRoster = studentsRef.current;
      const targetStudent = currentRoster.find((s) => s.id === studentId);
      if (!targetStudent) return;
      if (
        !canUserEditCoScholasticKey(
          targetStudent.section,
          indicatorKey,
          userRole,
          currentProfile
        )
      ) {
        showToast('You are not authorized to edit this Page 3 item.');
        return;
      }

      const updated = currentRoster.map((s) => {
        if (s.id !== studentId) return s;
        return {
          ...s,
          coScholastic: {
            ...(s.coScholastic || {}),
            [indicatorKey]: val,
          },
        };
      });
      if (!isSpecialistTeacher) {
        pushUndoSnapshot(currentRoster);
      }
      studentsRef.current = updated;
      setStudents(updated);
      sendInstantMarkDeltas(
        [
          {
            kind: 'student_patch',
            studentId,
            examId: currentExamId,
            patch: { coScholastic: { [indicatorKey]: val } },
          },
        ],
        updated
      );
      triggerAutoSync(updated, currentExamId);
    },
    [isSpecialistTeacher, userRole, showToast, pushUndoSnapshot, sendInstantMarkDeltas, triggerAutoSync]
  );

  const handleUndo = useCallback(() => {
    if (!isCurrentExamEditable) {
      showToast(`Locked exam (${selectedExam}): Teachers can only edit the Live Exam (${liveExamId}).`);
      return;
    }
    if (undoStack.length === 0) {
      showToast('Nothing to undo');
      return;
    }
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [
      ...prev,
      {
        students: cloneRosterSnapshot(students),
        examMarksStore: cloneMarksStoreSnapshot(examMarksStore, selectedExam),
        examBreakdownsStore: cloneBreakdownsStoreSnapshot(examBreakdownsStore, selectedExam),
        examRemarksStore: cloneRemarksStoreSnapshot(examRemarksStore, selectedExam),
      },
    ]);
    setExamMarksStore(previous.examMarksStore);
    setExamBreakdownsStore(previous.examBreakdownsStore);
    setExamRemarksStore(previous.examRemarksStore);
    examMarksStoreRef.current = previous.examMarksStore;
    examBreakdownsStoreRef.current = previous.examBreakdownsStore;
    examRemarksStoreRef.current = previous.examRemarksStore;
    setStudents(previous.students);
    syncStoresForExam(selectedExam, previous.students);
    triggerAutoSync(previous.students);
    showToast('Undo change (Ctrl+Z)');
  }, [isCurrentExamEditable, liveExamId, undoStack, students, examMarksStore, examBreakdownsStore, examRemarksStore, selectedExam, showToast, syncStoresForExam, triggerAutoSync, setUndoStack, setRedoStack]);

  const handleRedo = useCallback(() => {
    if (!isCurrentExamEditable) {
      showToast(`Locked exam (${selectedExam}): Teachers can only edit the Live Exam (${liveExamId}).`);
      return;
    }
    if (redoStack.length === 0) {
      showToast('Nothing to redo');
      return;
    }
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [
      ...prev,
      {
        students: cloneRosterSnapshot(students),
        examMarksStore: cloneMarksStoreSnapshot(examMarksStore, selectedExam),
        examBreakdownsStore: cloneBreakdownsStoreSnapshot(examBreakdownsStore, selectedExam),
        examRemarksStore: cloneRemarksStoreSnapshot(examRemarksStore, selectedExam),
      },
    ]);
    setExamMarksStore(next.examMarksStore);
    setExamBreakdownsStore(next.examBreakdownsStore);
    setExamRemarksStore(next.examRemarksStore);
    examMarksStoreRef.current = next.examMarksStore;
    examBreakdownsStoreRef.current = next.examBreakdownsStore;
    examRemarksStoreRef.current = next.examRemarksStore;
    setStudents(next.students);
    syncStoresForExam(selectedExam, next.students);
    triggerAutoSync(next.students);
    showToast('Redo change (Ctrl+Y)');
  }, [isCurrentExamEditable, liveExamId, redoStack, students, examMarksStore, examBreakdownsStore, examRemarksStore, selectedExam, showToast, syncStoresForExam, triggerAutoSync, setUndoStack, setRedoStack]);

  const handleExamChange = (newExam: string, overrideTargetConfig?: ExamConfig) => {
    if (!isStorageReadyRef.current && !overrideTargetConfig) {
      userPickedExamBeforeReadyRef.current = newExam;
    }

    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement.closest(
        'input[data-excel-cell], [data-testid*="table"], table, .excel-grid-container'
      )
    ) {
      document.activeElement.blur();
    }
    flushBufferedMarkDeltas();

    const { nextRoster, nextMarksStore, nextBreakdownsStore, nextRemarksStore } = switchExamState({
      students: studentsRef.current,
      currentExam: selectedExamRef.current,
      targetExam: newExam,
      examConfigs: examConfigsRef.current,
      initialConfigs: INITIAL_EXAM_CONFIGS,
      examMarksStore: examMarksStoreRef.current,
      examBreakdownsStore: examBreakdownsStoreRef.current,
      examRemarksStore: examRemarksStoreRef.current,
      overrideTargetConfig,
    });

    let effectiveClassAfterExamChange = selectedClass;
    if (
      userRole === 'teacher' &&
      selectedClass !== 'all' &&
      getTeacherVisibleSubjectsForExamAndSection(newExam, selectedClass).length === 0
    ) {
      const fallbackSec = visibleClassSections.find(
        (sec) => getTeacherVisibleSubjectsForExamAndSection(newExam, sec).length > 0
      );
      if (fallbackSec) {
        effectiveClassAfterExamChange = fallbackSec;
        selectedClassRef.current = fallbackSec;
        setSelectedClass(fallbackSec);
        setExportClass(fallbackSec);
      }
    }

    if (!overrideTargetConfig) {
      lastSyncedSnapshotRef.current = {
        ...lastSyncedSnapshotRef.current,
        selectedExam: newExam,
        selectedClass: effectiveClassAfterExamChange,
        students: nextRoster,
        examMarksStore: nextMarksStore,
        examBreakdownsStore: nextBreakdownsStore,
        examRemarksStore: nextRemarksStore,
      };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_EXAM, newExam);
          localStorage.setItem(SVA_STORAGE_KEYS.SELECTED_CLASS, effectiveClassAfterExamChange);
        } catch {}
      }
    }

    examMarksStoreRef.current = nextMarksStore;
    examBreakdownsStoreRef.current = nextBreakdownsStore;
    examRemarksStoreRef.current = nextRemarksStore;
    studentsRef.current = nextRoster;
    selectedExamRef.current = newExam;
    startTransition(() => {
      setExamMarksStore(nextMarksStore);
      setExamBreakdownsStore(nextBreakdownsStore);
      setExamRemarksStore(nextRemarksStore);
      setStudents(nextRoster);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedExam(newExam);
      setExportExam(newExam);
    });

    if (
      !isSpecialistTeacher &&
      isPtExam(newExam) &&
      !hasCsInPtExam(
        effectiveClassAfterExamChange,
        getGradeForSection(classes, effectiveClassAfterExamChange)
      )
    ) {
      if (selectedSubject.toLowerCase() === 'computer science' || selectedSubject.toLowerCase() === 'cs') {
        setSelectedSubject('all');
      }
      if (selectedRemarkScope.toLowerCase() === 'computer science' || selectedRemarkScope.toLowerCase() === 'cs') {
        setSelectedRemarkScope('all');
      }
      if (uploadTargetSubject.toLowerCase() === 'computer science' || uploadTargetSubject.toLowerCase() === 'cs') {
        setUploadTargetSubject('English');
      }
    }
    setSelectedRange(null);
    setIsSelecting(false);
    showToast(`Switched ledger to ${newExam}`);
  };

  const handleSaveInternalBreakdown = useCallback((studentId: string, subjectName: string, updatedBd: SubjectBreakdown) => {
    const currentExam = selectedExamRef.current;
    const canEditNow = isSpecialistTeacher
      ? false
      : canUserEditExam(currentExam, liveExamIdRef.current, userRole);
    if (!canEditNow) {
      showToast(`Locked exam (${currentExam}): Teachers can only edit the Live Exam (${liveExamIdRef.current}).`);
      return;
    }
    const currentRoster = studentsRef.current;
    const targetStudent = currentRoster.find((s) => s.id === studentId);
    if (!targetStudent) return;
    if (!canUserEditSubjectInClass(targetStudent.section, subjectName, userRole, teacherProfileRef.current)) {
      showToast('View-only access: You can only modify marks for your assigned subject.');
      return;
    }
    pushUndoSnapshot(currentRoster);
    const activeCfg = examConfigsRef.current[currentExam] || baseExamConfig;
    const studentExamCfg = getEffectiveExamConfigForClass(
      activeCfg,
      targetStudent.section,
      classesRef.current
    );
    const subConfig = studentExamCfg.subjects.find(
      (s) => s.name.toLowerCase() === subjectName.toLowerCase()
    );
    const newTotal = computeSubjectTotalFromBreakdown(
      subjectName,
      targetStudent.section,
      updatedBd,
      subConfig?.components
    );

    const updatedStudents = currentRoster.map((s) => {
      if (s.id !== studentId) return s;
      const nextBreakdowns = { ...(s.breakdowns || {}) };
      const hasAnyBd = Object.values(updatedBd).some(
        (v) => v !== null && v !== undefined && v !== ('' as unknown)
      );
      if (newTotal === null && !hasAnyBd) {
        delete nextBreakdowns[subjectName];
      } else {
        nextBreakdowns[subjectName] = updatedBd;
      }
      return {
        ...s,
        marks: {
          ...s.marks,
          [subjectName]: newTotal,
        },
        breakdowns: nextBreakdowns,
      };
    });

    studentsRef.current = updatedStudents;
    setStudents(updatedStudents);
    syncStoresForExam(currentExam, updatedStudents);
    sendInstantMarkDeltas(
      [
        {
          kind: 'internal_breakdown',
          studentId,
          examId: currentExam,
          subject: subjectName,
          breakdown: updatedBd,
          total: newTotal,
        },
      ],
      updatedStudents
    );
    triggerAutoSync(updatedStudents);
    showToast(`Updated ${subjectName} internal marks for ${targetStudent.name} (Total: ${newTotal ?? 0}/${subConfig?.maxMarks ?? 100})`);
    setInternalModalData(null);
  }, [isSpecialistTeacher, baseExamConfig, userRole, pushUndoSnapshot, syncStoresForExam, sendInstantMarkDeltas, triggerAutoSync, showToast, setInternalModalData]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const cellInputRefs = useRef<{ [key: string]: HTMLInputElement | null }>({});
  const consolidatedCellRefs = useRef<{ [key: string]: HTMLInputElement | null }>({});

  const handleRowContextMenu = (e: React.MouseEvent, student: StudentReportRow) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedStudentId(student.id);

    const menuWidth = 264;
    const menuHeight = 360;
    let posX = e.clientX;
    let posY = e.clientY;

    if (posX + menuWidth > window.innerWidth) {
      posX = Math.max(12, window.innerWidth - menuWidth - 16);
    }
    if (posY + menuHeight > window.innerHeight) {
      posY = Math.max(12, window.innerHeight - menuHeight - 16);
    }

    setContextMenu({
      x: posX,
      y: posY,
      student,
    });
  };

  // Compute student count per class
  const classCounts = useMemo(() => {
    const counts: Record<string, number> = { all: students.length };
    dynamicClassSections.forEach((cls) => {
      counts[cls] = 0;
    });
    students.forEach((s) => {
      counts[s.section] = (counts[s.section] || 0) + 1;
    });
    return counts;
  }, [students, dynamicClassSections]);

  // Per-section incremental results cache: ranks are computed per class, so editing one student's
  // mark only recomputes that student's single class (~35 rows) instead of all 280+ school rows.
  const sectionResultsCacheRef = useRef<{
    configDeps: {
      subjects: SubjectConfig[];
      totalFormula: ExamConfig['totalFormula'];
      customFormula: ExamConfig['customFormula'];
      resultCriteria: ExamConfig['resultCriteria'];
      classOverrides: ExamConfig['classOverrides'];
      examCode: string;
    } | null;
    bySection: Map<
      string,
      { rows: StudentReportRow[]; resultsById: Map<string, ComputedStudentResult> }
    >;
  }>({ configDeps: null, bySection: new Map() });

  const computedResults = useMemo(() => {
    const examCode = baseExamConfig.code || selectedExam;
    const prevDeps = sectionResultsCacheRef.current.configDeps;
    const configUnchanged =
      prevDeps !== null &&
      prevDeps.subjects === baseExamConfig.subjects &&
      prevDeps.totalFormula === baseExamConfig.totalFormula &&
      prevDeps.customFormula === baseExamConfig.customFormula &&
      prevDeps.resultCriteria === baseExamConfig.resultCriteria &&
      prevDeps.classOverrides === baseExamConfig.classOverrides &&
      prevDeps.examCode === examCode;

    const prevMap = configUnchanged ? sectionResultsCacheRef.current.bySection : new Map();
    const grouped = new Map<string, StudentReportRow[]>();
    for (let i = 0; i < students.length; i++) {
      const s = students[i];
      const key = s.section || s.class || 'Default';
      let bucket = grouped.get(key);
      if (!bucket) {
        bucket = [];
        grouped.set(key, bucket);
      }
      bucket.push(s);
    }

    const nextBySection = new Map<
      string,
      { rows: StudentReportRow[]; resultsById: Map<string, ComputedStudentResult> }
    >();
    const mergedById = new Map<string, ComputedStudentResult>();

    grouped.forEach((secRows, secKey) => {
      const cached = prevMap.get(secKey);
      let reusable = Boolean(cached && cached.rows.length === secRows.length);
      if (reusable && cached) {
        for (let i = 0; i < secRows.length; i++) {
          if (cached.rows[i] !== secRows[i]) {
            reusable = false;
            break;
          }
        }
      }

      if (reusable && cached) {
        nextBySection.set(secKey, cached);
        cached.resultsById.forEach((res: ComputedStudentResult, id: string) => {
          mergedById.set(id, res);
        });
      } else {
        const secResults = computeClassResults(
          secRows,
          baseExamConfig.subjects,
          baseExamConfig.totalFormula,
          baseExamConfig.customFormula,
          baseExamConfig.resultCriteria,
          baseExamConfig.classOverrides,
          examCode
        );
        const secResMap = new Map<string, ComputedStudentResult>();
        for (let i = 0; i < secResults.length; i++) {
          const item = secResults[i];
          secResMap.set(item.student.id, item);
          mergedById.set(item.student.id, item);
        }
        nextBySection.set(secKey, { rows: secRows, resultsById: secResMap });
      }
    });

    sectionResultsCacheRef.current = {
      configDeps: {
        subjects: baseExamConfig.subjects,
        totalFormula: baseExamConfig.totalFormula,
        customFormula: baseExamConfig.customFormula,
        resultCriteria: baseExamConfig.resultCriteria,
        classOverrides: baseExamConfig.classOverrides,
        examCode,
      },
      bySection: nextBySection,
    };

    const ordered: ComputedStudentResult[] = [];
    for (let i = 0; i < students.length; i++) {
      const item = mergedById.get(students[i].id);
      if (item) ordered.push(item);
    }
    return ordered;
  }, [
    students,
    baseExamConfig.subjects,
    baseExamConfig.totalFormula,
    baseExamConfig.customFormula,
    baseExamConfig.resultCriteria,
    baseExamConfig.classOverrides,
    baseExamConfig.code,
    selectedExam,
  ]);

  const computedResultsMap = useMemo(() => {
    const map = new Map<string, ComputedStudentResult>();
    for (let i = 0; i < computedResults.length; i++) {
      const res = computedResults[i];
      map.set(res.student.id, res);
    }
    return map;
  }, [computedResults]);

  const batchPrintMainResults = useMemo(() => {
    if (effectiveActiveTab !== 'reportcards') return [];
    return computedResults
      .filter((r) => {
        if (userRole === 'teacher' && !isClassTeacherForSection(r.student.section, 'teacher', teacherProfile)) {
          return false;
        }
        return selectedClass === 'all' ? true : r.student.section === selectedClass;
      })
      .sort((a, b) => (parseInt(a.student.rollNo, 10) || 0) - (parseInt(b.student.rollNo, 10) || 0));
  }, [effectiveActiveTab, computedResults, userRole, teacherProfile, selectedClass]);

  const handleBatchPrintMainViewWithWebFonts = async () => {
    if (!activeCustomTemplateForSelectedExam || batchPrintMainResults.length === 0) {
      showToast('No accessible report cards available to batch print.');
      return;
    }
    setIsBatchPrintingMainView(true);
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
      }
    } catch {
      // ignore font readiness timeout
    }
    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      setIsBatchPrintingMainView(false);
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 150);
  };

  const handleCopyStudentSummary = (student: StudentReportRow) => {
    const canSeeOverall =
      userRole === 'admin' || isClassTeacherForSection(student.section, userRole, teacherProfile);
    const res = computedResultsMap.get(student.id);
    const marksStr = activeSubjects
      .map((s) => `${s.name}: ${student.marks[s.name] ?? 'AB'}`)
      .join(', ');
    const summary = canSeeOverall
      ? `${student.name} (Roll ${student.rollNo}, ${student.section}): ${marksStr} | Total: ${res?.totalObtained ?? 0}/${res?.totalMax ?? 700} (${res?.percentage.toFixed(2) ?? '0.00'}%) | Grade: ${res?.grade ?? '-'} | Rank: ${res?.rank ? '#' + res.rank : '-'}`
      : `${student.name} (Roll ${student.rollNo}, ${student.section}): ${marksStr}`;
    navigator.clipboard.writeText(summary);
    showToast(`Copied details for ${student.name}`);
    setContextMenu(null);
  };

  // Post-1h edited mark cells (fetched for active exam & merged live on /api/marks save)
  const [editedMarkCells, setEditedMarkCells] = useState<EditedMarkCellRecord[]>([]);
  const loadEditedMarkCellsRef = useRef<((examIdOverride?: string) => Promise<void>) | null>(null);

  const loadEditedMarkCells = useCallback(
    async (examIdOverride?: string) => {
      const targetExam = (examIdOverride || selectedExamRef.current || selectedExam || '').trim();
      if (!targetExam) return;
      try {
        const res = await fetch(
          `/api/db/audit-trail?mode=edited-cells&examId=${encodeURIComponent(targetExam)}`,
          {
            cache: 'no-store',
            headers: { ...getAdminAuthHeaders() },
          }
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (data?.ok && Array.isArray(data.cells)) {
          setEditedMarkCells(data.cells as EditedMarkCellRecord[]);
        }
      } catch {
        // Non-blocking visual indicator refresh
      }
    },
    [selectedExam]
  );

  useEffect(() => {
    loadEditedMarkCellsRef.current = loadEditedMarkCells;
  }, [loadEditedMarkCells]);

  useEffect(() => {
    if (!isStorageReady || !selectedExam) return;
    void loadEditedMarkCells(selectedExam);
  }, [isStorageReady, selectedExam, loadEditedMarkCells]);

  // Filtered & Sorted students for spreadsheet
  const processedStudents = useMemo(() => {
    // 1. Filter by Class, Search, and Status
    const filtered = students.filter((stu) => {
      // Class filter
      if (selectedClass !== 'all' && stu.section !== selectedClass) {
        return false;
      }

      const qLower = String(deferredSearchQuery ?? '').toLowerCase();
      const matchSearch =
        qLower === '' ||
        String(stu?.name ?? '').toLowerCase().includes(qLower) ||
        String(stu?.rollNo ?? '').toLowerCase().includes(qLower) ||
        String(stu?.section ?? '').toLowerCase().includes(qLower);

      if (!matchSearch) return false;

      // Status filter
      if (filterStatus === 'all') return true;
      const res = computedResultsMap.get(stu.id);
      if (!res) return true;
      if (filterStatus === 'passed') return res.status === 'PASS';
      if (filterStatus === 'review') return res.status !== 'PASS';
      return true;
    });

    // 2. Sort
    return [...filtered].sort((a, b) => {
      const resA = computedResultsMap.get(a.id);
      const resB = computedResultsMap.get(b.id);

      let valA: any = a[sortField as keyof StudentReportRow];
      let valB: any = b[sortField as keyof StudentReportRow];

      if (sortField === 'rollNo') {
        valA = parseInt(a.rollNo, 10) || 0;
        valB = parseInt(b.rollNo, 10) || 0;
      } else if (sortField === 'section') {
        valA = a.section;
        valB = b.section;
      } else if (sortField === 'total') {
        if (!showOverallColumns) {
          const singleSub = activeSubjects[0];
          const markA = singleSub ? a.marks[singleSub.name] : null;
          const markB = singleSub ? b.marks[singleSub.name] : null;
          valA = markA === 'AB' ? -1 : typeof markA === 'number' ? markA : -2;
          valB = markB === 'AB' ? -1 : typeof markB === 'number' ? markB : -2;
        } else {
          valA = resA?.totalObtained ?? 0;
          valB = resB?.totalObtained ?? 0;
        }
      } else if (sortField === 'percentage') {
        if (!showOverallColumns) {
          const singleSub = activeSubjects[0];
          const maxM = singleSub?.maxMarks || 100;
          const markA = singleSub ? a.marks[singleSub.name] : null;
          const markB = singleSub ? b.marks[singleSub.name] : null;
          valA = markA === 'AB' ? -1 : typeof markA === 'number' ? (markA / maxM) * 100 : -2;
          valB = markB === 'AB' ? -1 : typeof markB === 'number' ? (markB / maxM) * 100 : -2;
        } else {
          valA = resA?.percentage ?? 0;
          valB = resB?.percentage ?? 0;
        }
      } else if (sortField === 'rank') {
        valA = showOverallColumns ? (resA?.rank ?? 999) : 999;
        valB = showOverallColumns ? (resB?.rank ?? 999) : 999;
      } else if (
        activeSubjects.some((s) => s.name === sortField) ||
        SVA_SUBJECTS.some((s) => s.name === sortField)
      ) {
        const markA = a.marks[sortField];
        const markB = b.marks[sortField];
        valA = markA === 'AB' ? -1 : typeof markA === 'number' ? markA : -2;
        valB = markB === 'AB' ? -1 : typeof markB === 'number' ? markB : -2;
      }

      if (valA < valB) return sortAsc ? -1 : 1;
      if (valA > valB) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [students, selectedClass, deferredSearchQuery, filterStatus, activeSubjects, sortField, sortAsc, computedResultsMap, showOverallColumns]);

  // Paginated students for smooth 60fps table rendering
  const paginatedStudents = useMemo(() => {
    if (pageSize === 'all') return processedStudents;
    const start = (currentPage - 1) * pageSize;
    return processedStudents.slice(start, start + pageSize);
  }, [processedStudents, currentPage, pageSize]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.ceil(processedStudents.length / pageSize) || 1;
  }, [processedStudents.length, pageSize]);

  // Table-safe DOM row virtualizer for Marks Entry grids (activates when > 55 rows)
  const marksVirtualizer = useTableVirtualizer({
    containerRef: marksScrollContainerRef,
    count: effectiveActiveTab === 'spreadsheet' ? paginatedStudents.length : 0,
    rowHeight: 40,
    overscan: 12,
    threshold: 55,
    headerHeight: selectedSubject === 'consolidated' ? 68 : 44,
    resetKey: `${effectiveActiveTab}:${selectedClass}:${selectedExam}:${selectedSubject}:${currentPage}:${pageSize}`,
  });

  const editedMarkCellsMap = useMemo(() => {
    const map = new Map<string, EditedMarkCellRecord>();
    for (const cell of editedMarkCells) {
      if (!cell || !cell.editedAfter1h || cell.examId !== selectedExam) continue;
      map.set(`${cell.studentId}::${cell.subjectName}::${cell.componentKey}`, cell);
    }
    return map;
  }, [editedMarkCells, selectedExam]);

  const editedMarkBySubjectStudentMap = useMemo(() => {
    const map = new Map<string, EditedMarkCellRecord>();
    for (const cell of editedMarkCells) {
      if (!cell || !cell.editedAfter1h || cell.examId !== selectedExam) continue;
      const key = `${cell.studentId}::${cell.subjectName}`;
      const existing = map.get(key);
      if (!existing || cell.componentKey === '_total') {
        map.set(key, cell);
      }
    }
    return map;
  }, [editedMarkCells, selectedExam]);

  // Normalized Excel Selection Range
  const normalizedRange = useMemo(() => {
    if (!selectedRange) return null;
    const minRow = Math.min(selectedRange.start.rowIdx, selectedRange.end.rowIdx);
    const maxRow = Math.max(selectedRange.start.rowIdx, selectedRange.end.rowIdx);
    const minCol = Math.min(selectedRange.start.colIdx, selectedRange.end.colIdx);
    const maxCol = Math.max(selectedRange.start.colIdx, selectedRange.end.colIdx);
    const cellCount = (maxRow - minRow + 1) * (maxCol - minCol + 1);
    return { minRow, maxRow, minCol, maxCol, cellCount };
  }, [selectedRange]);

  // Excel Range Statistics (Sum, Avg, Min, Max)
  const rangeStats = useMemo(() => {
    if (!normalizedRange || normalizedRange.cellCount <= 1) return null;
    const { minRow, maxRow, minCol, maxCol, cellCount } = normalizedRange;
    let sum = 0;
    let count = 0;
    let min = Infinity;
    let max = -Infinity;

    for (let r = minRow; r <= maxRow; r++) {
      const student = paginatedStudents[r];
      if (!student) continue;
      for (let c = minCol; c <= maxCol; c++) {
        const colKey = activeGridColumnKeys[c];
        if (!colKey) continue;
        let val: number | 'AB' | null | undefined;
        if (isSubjectWiseTable) {
          const bd =
            student.breakdowns?.[selectedSubject] ||
            generateDefaultBreakdown(
              student.marks[selectedSubject],
              selectedSubject,
              student.section
            );
          val = bd[colKey];
          if (colKey === 'internalMarks' && val === undefined) {
            const pp = typeof bd.penPaper === 'number' ? bd.penPaper : 0;
            const ma = typeof bd.multipleAssessment === 'number' ? bd.multipleAssessment : 0;
            const se = typeof bd.subjectEnrichment === 'number' ? bd.subjectEnrichment : 0;
            const pf = typeof bd.portfolio === 'number' ? bd.portfolio : 0;
            val = pp + ma + se + pf;
          }
        } else {
          val = student.marks[colKey];
        }
        if (typeof val === 'number') {
          sum += val;
          count++;
          if (val < min) min = val;
          if (val > max) max = val;
        }
      }
    }

    return {
      cellCount,
      numericCount: count,
      sum,
      avg: count > 0 ? (sum / count).toFixed(2) : '0.00',
      min: count > 0 && min !== Infinity ? min : 0,
      max: count > 0 && max !== -Infinity ? max : 0,
    };
  }, [normalizedRange, paginatedStudents, isSubjectWiseTable, activeGridColumnKeys, selectedSubject]);

  // Clear all cells in selected range and synchronize breakdowns + stores
  const clearSelectedRange = () => {
    if (!isCurrentExamEditable) {
      showToast(`Locked exam (${selectedExam}): Teachers can only edit the Live Exam (${liveExamId}).`);
      return;
    }
    if (!normalizedRange) return;
    const currentRoster = studentsRef.current;
    pushUndoSnapshot(currentRoster);
    const { minRow, maxRow, minCol, maxCol } = normalizedRange;
    const targetIds = paginatedStudents.slice(minRow, maxRow + 1).map((s) => s.id);

    let clearedCount = 0;
    const deltas: MarkDeltaItem[] = [];

    const updated = currentRoster.map((st) => {
      if (!targetIds.includes(st.id)) return st;

      if (isSubjectWiseTable) {
        if (!canUserEditSubjectInClass(st.section, selectedSubject, userRole, teacherProfile)) {
          return st;
        }
        const effectiveSub =
          getEffectiveExamConfigForClass(baseExamConfig, st.section, classes).subjects.find(
            (sub) => sub.name.toLowerCase() === selectedSubject.toLowerCase()
          ) || activeSubConfig;
        const currentBd =
          st.breakdowns?.[selectedSubject] ||
          generateDefaultBreakdown(
            st.marks[selectedSubject],
            selectedSubject,
            st.section
          );
        const nextBd = { ...currentBd };
        let rowCleared = false;
        for (let c = minCol; c <= maxCol; c++) {
          const colField = activeGridColumnKeys[c];
          if (!colField) continue;
          delete nextBd[colField];
          clearedCount++;
          rowCleared = true;
        }
        const newTotal = computeSubjectTotalFromBreakdown(
          selectedSubject,
          st.section,
          nextBd,
          effectiveSub?.components
        );
        const nextBreakdowns = { ...(st.breakdowns || {}) };
        const hasAnyBd = Object.values(nextBd).some(
          (v) => v !== null && v !== undefined && v !== ('' as unknown)
        );
        if (newTotal === null && !hasAnyBd) {
          delete nextBreakdowns[selectedSubject];
        } else {
          nextBreakdowns[selectedSubject] = nextBd;
        }
        if (rowCleared) {
          deltas.push({
            kind: 'internal_breakdown',
            studentId: st.id,
            examId: selectedExam,
            subject: selectedSubject,
            breakdown: hasAnyBd || newTotal !== null ? nextBd : {},
            total: newTotal,
          });
        }
        return {
          ...st,
          marks: {
            ...st.marks,
            [selectedSubject]: newTotal,
          },
          breakdowns: nextBreakdowns,
        };
      } else {
        const newMarks = { ...st.marks };
        const newBreakdowns = { ...(st.breakdowns || {}) };
        for (let c = minCol; c <= maxCol; c++) {
          const subName = activeGridColumnKeys[c];
          if (!subName) continue;
          if (!canUserEditSubjectInClass(st.section, subName, userRole, teacherProfile)) {
            continue;
          }
          newMarks[subName] = null;
          delete newBreakdowns[subName];
          deltas.push({
            kind: 'subject_mark',
            studentId: st.id,
            examId: selectedExam,
            subject: subName,
            value: null,
          });
          clearedCount++;
        }
        return {
          ...st,
          marks: newMarks,
          breakdowns: newBreakdowns,
        };
      }
    });

    studentsRef.current = updated;
    setStudents(updated);
    syncStoresForExam(selectedExam, updated);
    if (deltas.length > 0) {
      sendInstantMarkDeltas(deltas, updated);
    }
    triggerAutoSync(updated);

    if (clearedCount > 0) {
      showToast(`Cleared ${clearedCount} cell${clearedCount > 1 ? 's' : ''}`);
    }
  };



  // Helper to build Aptos-formatted Excel Worksheet with official School & Exam headers
  const buildAptosFormattedSheet = (
    XLSX: typeof import('xlsx'),
    examCodeShort: string,
    subjectTitle: string,
    classSectionTitle: string,
    columnHeaders: string[],
    dataRows: (string | number | null)[][]
  ) => {
    const aoa: any[][] = [];

    // Row 1: School Name Header
    aoa.push(['SARASWATI VIDYA ACADEMY']);
    // Row 2: Exam Name Header in Short (e.g. PT-2, SA-1)
    aoa.push([`EXAM: ${examCodeShort}`]);
    // Row 3: Subject Name Header
    aoa.push([`SUBJECT: ${subjectTitle}`]);
    // Row 4: Class & Session Metadata
    aoa.push([`CLASS: ${classSectionTitle} | ACADEMIC SESSION: ${SVA_EXAM_INFO.academicSession} | CBSE AFFILIATION: ${SVA_EXAM_INFO.affiliationNo}`]);
    // Row 5: Blank spacer row
    aoa.push([]);
    // Row 6: Column Table Headers
    aoa.push(columnHeaders);

    // Row 7+: Student Marks Data
    dataRows.forEach((r) => aoa.push(r));

    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Auto Column Widths Calculation
    const colWidths = columnHeaders.map((col, colIdx) => {
      let maxLen = col.length;
      dataRows.forEach((row) => {
        const val = row[colIdx];
        if (val !== null && val !== undefined) {
          const str = String(val);
          if (str.length > maxLen) maxLen = str.length;
        }
      });
      return { wch: Math.max(maxLen + 4, 12) };
    });

    if (colWidths.length >= 4) {
      colWidths[0] = { wch: 10 }; // Roll No
      colWidths[1] = { wch: 28 }; // Student Name
      colWidths[2] = { wch: 12 }; // Class
      colWidths[3] = { wch: 14 }; // Section
    }

    ws['!cols'] = colWidths;

    // Apply Aptos font formatting across all sheet cells
    const ref = ws['!ref'];
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
          const cellAddr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[cellAddr]) continue;
          if (!ws[cellAddr].s) ws[cellAddr].s = {};

          const isTopHeader = R < 4;
          const isTableHeader = R === 5;

          ws[cellAddr].s = {
            font: {
              name: 'Aptos',
              sz: R === 0 ? 14 : isTopHeader ? 11 : isTableHeader ? 10.5 : 10,
              bold: isTopHeader || isTableHeader,
              color: R === 0 ? { rgb: '0F172A' } : undefined,
            },
            alignment: {
              vertical: 'center',
              horizontal: isTableHeader ? 'center' : C <= 4 ? 'left' : 'center',
            },
            fill: isTableHeader ? { fgColor: { rgb: 'F1F5F9' } } : undefined,
          };
        }
      }
    }

    return ws;
  };

  // Helper to scope exported student rows and subjects strictly by user role
  const resolveScopedExportData = useCallback(
    (examIdToExport: string, rawClassScope: string, rawSubjectScope: string) => {
      const rawTargetConfig = examConfigs[examIdToExport] || {
        id: examIdToExport,
        name: examIdToExport,
        code: examIdToExport,
        totalFormula: 'SUM',
        subjects: isPtExam(examIdToExport)
          ? SVA_PT_SUBJECTS.map((s) => ({ ...s }))
          : SVA_SUBJECTS.map((s) => ({
              ...s,
              maxMarks: 100,
              passMarks: 32,
              components: getDefaultSubjectComponents(s.name, examIdToExport),
            })),
      };

      let effectiveClassScope = rawClassScope || visibleClassSections[0] || 'Diamond';
      if (
        userRole === 'teacher' &&
        (effectiveClassScope === 'all' ||
          !visibleClassSections.some((c) => sectionsMatch(c, effectiveClassScope)))
      ) {
        effectiveClassScope = visibleClassSections[0] || '__NONE__';
      }

      const targetExamConfig: ExamConfig =
        effectiveClassScope && effectiveClassScope !== 'all' && effectiveClassScope !== '__NONE__'
          ? getEffectiveExamConfigForClass(rawTargetConfig, effectiveClassScope, classes)
          : rawTargetConfig;

      const targetExamMarks =
        examIdToExport === selectedExam ? null : examMarksStore[examIdToExport] || {};
      const targetExamBreakdowns =
        examIdToExport === selectedExam ? null : examBreakdownsStore[examIdToExport] || {};
      const targetExamRemarks =
        examIdToExport === selectedExam ? null : examRemarksStore[examIdToExport];

      let studentsForExport: StudentReportRow[] = students.map((s) => ({
        ...s,
        marks: targetExamMarks ? targetExamMarks[s.id] || {} : s.marks,
        breakdowns: targetExamBreakdowns
          ? targetExamBreakdowns[s.id] || {}
          : s.breakdowns,
        ...(targetExamRemarks !== null
          ? {
              customRemarks: targetExamRemarks?.[s.id]?.customRemarks ?? '',
              subjectRemarks: targetExamRemarks?.[s.id]?.subjectRemarks
                ? { ...targetExamRemarks[s.id].subjectRemarks }
                : {},
            }
          : {}),
      }));

      let effectiveSubjectScope = rawSubjectScope || 'all_consolidated';

      if (userRole === 'teacher') {
        studentsForExport = studentsForExport
          .filter((s) => canUserViewSection(s.section, 'teacher', teacherProfile))
          .map((s) => {
            if (isClassTeacherForSection(s.section, 'teacher', teacherProfile)) {
              return s;
            }
            const effSubs = getEffectiveExamConfigForClass(
              rawTargetConfig,
              s.section,
              classes
            ).subjects.map((sub) => sub.name);
            const visibleSubs = getVisibleSubjectsForClass(
              effSubs,
              s.section,
              'teacher',
              teacherProfile
            );
            const scopedMarks: Record<string, number | 'AB' | null> = {};
            const scopedBreakdowns: Record<string, SubjectBreakdown> = {};
            visibleSubs.forEach((subName) => {
              if (s.marks[subName] !== undefined) scopedMarks[subName] = s.marks[subName];
              if (s.breakdowns?.[subName]) scopedBreakdowns[subName] = s.breakdowns[subName];
            });
            return { ...s, marks: scopedMarks, breakdowns: scopedBreakdowns };
          });

        const isCtInTarget = isClassTeacherForSection(
          effectiveClassScope,
          'teacher',
          teacherProfile
        );
        if (!isCtInTarget) {
          const allowedInTarget = getVisibleSubjectsForClass(
            targetExamConfig.subjects.map((s) => s.name),
            effectiveClassScope,
            'teacher',
            teacherProfile
          );
          if (
            effectiveSubjectScope === 'consolidated' ||
            effectiveSubjectScope === 'all_consolidated' ||
            !allowedInTarget.some((a) => subjectsMatch(a, effectiveSubjectScope))
          ) {
            effectiveSubjectScope = allowedInTarget[0] || effectiveSubjectScope;
          }
        }
      }

      return {
        targetExamConfig,
        studentsForExport,
        effectiveClassScope,
        effectiveSubjectScope,
      };
    },
    [
      examConfigs,
      examMarksStore,
      examBreakdownsStore,
      examRemarksStore,
      selectedExam,
      students,
      userRole,
      teacherProfile,
      visibleClassSections,
      classes,
    ]
  );

  // Shared scoped Excel export helper (lazy-loads xlsx + jszip only on click)
  const runScopedExcelExport = async (
    examId: string,
    classScope: string,
    subjectScope: string,
    formatToast: (fileName: string, scoped: ReturnType<typeof resolveScopedExportData>) => string,
    allowConsolidatedRedirect = false
  ) => {
    const scoped = resolveScopedExportData(examId, classScope || 'Diamond', subjectScope);
    if (scoped.effectiveClassScope === '__NONE__') {
      showToast('No mapped classes available to export');
      return;
    }
    if (allowConsolidatedRedirect && scoped.effectiveSubjectScope === 'consolidated') {
      const { downloadConsolidatedFormatExcel } = await import('@/lib/excel-export');
      const fileName = await downloadConsolidatedFormatExcel({
        students: scoped.studentsForExport,
        examConfig: scoped.targetExamConfig,
        examId,
        classScope: scoped.effectiveClassScope,
      });
      if (userRole === 'admin') {
        const today = markBackupCompletedToday();
        setLastBackupDate(today);
        setShowBackupReminder(false);
      }
      recordClientAuditEvent(
        'export.excel',
        `Downloaded Consolidated Marksheet (${fileName}) for ${examId}`,
        examId
      );
      showToast(`Downloaded Consolidated Marksheet (${fileName})`);
      return;
    }
    const { downloadReferenceFormatExcel } = await import('@/lib/excel-export');
    const fileName = await downloadReferenceFormatExcel({
      students: scoped.studentsForExport,
      examConfig: scoped.targetExamConfig,
      examId,
      classScope: scoped.effectiveClassScope,
      subjectScope: scoped.effectiveSubjectScope,
    });
    if (userRole === 'admin') {
      const today = markBackupCompletedToday();
      setLastBackupDate(today);
      setShowBackupReminder(false);
    }
    recordClientAuditEvent(
      'export.excel',
      `Exported Excel Marksheet (${fileName}) for ${examId} · ${scoped.effectiveClassScope}`,
      examId
    );
    showToast(formatToast(fileName, scoped));
  };

  // Export Master, Subject, Class, and Custom Matrix Excel Workbooks
  const handleExportMasterExcel = () =>
    runScopedExcelExport(
      selectedExam,
      selectedClass || 'Diamond',
      'all_consolidated',
      (f) => `Downloaded Excel Marksheet (${f})`
    );

  const handleCustomMatrixExport = async () => {
    const targetEx = exportExam || selectedExam;
    const scoped = resolveScopedExportData(
      targetEx,
      exportClass || 'Diamond',
      exportSubjectScope || 'all_consolidated'
    );
    if (scoped.effectiveClassScope === '__NONE__') {
      showToast('No mapped classes available to export');
      return;
    }
    if (scoped.effectiveSubjectScope === 'consolidated') {
      await handleDownloadConsolidatedSheet();
      return;
    }
    const { downloadReferenceFormatExcel } = await import('@/lib/excel-export');
    const fileName = await downloadReferenceFormatExcel({
      students: scoped.studentsForExport,
      examConfig: scoped.targetExamConfig,
      examId: targetEx,
      classScope: scoped.effectiveClassScope,
      subjectScope: scoped.effectiveSubjectScope,
    });
    if (userRole === 'admin') {
      const today = markBackupCompletedToday();
      setLastBackupDate(today);
      setShowBackupReminder(false);
    }
    recordClientAuditEvent(
      'export.excel',
      `Exported Custom Excel Marksheet (${fileName}) for ${targetEx}`,
      targetEx
    );
    showToast(`Downloaded Excel Marksheet (${fileName})`);
  };

  // Download Consolidated Excel file matching demo sheet 1QMuO9-8j9TM-b8zWW_5kIL8rjzwNJBIvSmH6uU9SPmk
  const handleDownloadConsolidatedSheet = async () => {
    try {
      const targetEx = exportExam || selectedExam;
      const scoped = resolveScopedExportData(targetEx, exportClass || 'Diamond', 'consolidated');
      if (scoped.effectiveClassScope === '__NONE__') {
        showToast('No mapped classes available to export');
        return;
      }
      if (
        userRole === 'teacher' &&
        !isClassTeacherForSection(scoped.effectiveClassScope, 'teacher', teacherProfile)
      ) {
        showToast('Consolidated Sheet is only available to Admin or Class Teachers.');
        return;
      }
      const { downloadConsolidatedFormatExcel } = await import('@/lib/excel-export');
      const fileName = await downloadConsolidatedFormatExcel({
        students: scoped.studentsForExport,
        examConfig: scoped.targetExamConfig,
        examId: targetEx,
        classScope: scoped.effectiveClassScope,
      });
      if (userRole === 'admin') {
        const today = markBackupCompletedToday();
        setLastBackupDate(today);
        setShowBackupReminder(false);
      }
      recordClientAuditEvent(
        'export.excel',
        `Downloaded Consolidated Marksheet (${fileName}) for ${targetEx}`,
        targetEx
      );
      showToast(`Downloaded Consolidated Marksheet (${fileName})`);
    } catch (err) {
      console.error('Error downloading consolidated marksheet:', err);
      showToast('Failed to download consolidated marksheet');
    }
  };

  const handleQuickFullBackupDownload = async () => {
    if (userRole !== 'admin' || isDownloadingFullBackup) return;
    setIsDownloadingFullBackup(true);
    try {
      const res = await fetch('/api/db/backup?format=zip', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        showToast(errData?.error || 'Could not download full backup.');
        return;
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `school-erp-archive-${dateStamp}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      const today = markBackupCompletedToday();
      setLastBackupDate(today);
      setShowBackupReminder(false);
      showToast('Full safety backup downloaded to your computer.');
    } catch {
      showToast('Could not download backup — please check your connection.');
    } finally {
      setIsDownloadingFullBackup(false);
    }
  };

  const handleQuickExcelBackupDownload = async () => {
    if (userRole !== 'admin' || isDownloadingExcelBackup) return;
    setIsDownloadingExcelBackup(true);
    try {
      await handleExportMasterExcel();
      const today = markBackupCompletedToday();
      setLastBackupDate(today);
      setShowBackupReminder(false);
    } catch {
      showToast('Could not export Excel sheet right now.');
    } finally {
      setIsDownloadingExcelBackup(false);
    }
  };

  const handleDismissBackupReminder = () => {
    snoozeBackupReminderToday();
    setShowBackupReminder(false);
  };

  // Robust clipboard copy with textarea fallback for iframes / sandboxes
  const writeToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      textArea.style.top = '-999999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      textArea.remove();
      return true;
    } catch {
      return false;
    }
  };

  // Copy selected range as TSV (Excel / Sheets standard)
  const copySelectedRange = () => {
    if (!normalizedRange) {
      if (focusedCell) {
        const student = paginatedStudents[focusedCell.rowIdx];
        if (student) {
          let val: any = '';
          if (isSubjectWiseTable) {
            const bd =
              student.breakdowns?.[selectedSubject] ||
              generateDefaultBreakdown(
                student.marks[selectedSubject],
                selectedSubject,
                student.section
              );
            val = bd[focusedCell.colKey] ?? '';
          } else {
            val = student.marks[focusedCell.colKey] ?? '';
          }
          writeToClipboard(String(val));
          showToast(`Copied ${val || 'empty cell'} to clipboard`);
        }
      }
      return;
    }

    const { minRow, maxRow, minCol, maxCol, cellCount } = normalizedRange;
    const lines: string[] = [];

    for (let r = minRow; r <= maxRow; r++) {
      const student = paginatedStudents[r];
      if (!student) continue;
      const rowVals: string[] = [];
      const bd = isSubjectWiseTable
        ? student.breakdowns?.[selectedSubject] ||
          generateDefaultBreakdown(
            student.marks[selectedSubject],
            selectedSubject,
            student.section
          )
        : null;

      for (let c = minCol; c <= maxCol; c++) {
        const colKey = activeGridColumnKeys[c];
        let val: any = '';
        if (isSubjectWiseTable) {
          val = bd ? bd[colKey] : '';
        } else {
          val = colKey ? student.marks[colKey] : '';
        }
        rowVals.push(val === null || val === undefined ? '' : String(val));
      }
      lines.push(rowVals.join('\t'));
    }

    const tsv = lines.join('\n');
    writeToClipboard(tsv);
    showToast(`Copied ${cellCount} cell${cellCount > 1 ? 's' : ''} to clipboard`);
  };

  // Selected student for Report Card view (always scoped to current class filter if selectedStudentId is outside filtered list)
  const isSelectedStudentInFilteredList = useMemo(
    () => processedStudents.some((s) => s.id === selectedStudentId),
    [processedStudents, selectedStudentId]
  );

  const activeStudentResult =
    (isSelectedStudentInFilteredList ? computedResultsMap.get(selectedStudentId) : null) ||
    (processedStudents.length > 0 ? computedResultsMap.get(processedStudents[0].id) : null) ||
    computedResultsMap.get(selectedStudentId) ||
    computedResultsMap.values().next().value ||
    null;

  const canViewFullReportCards =
    userRole === 'admin' ||
    (isClassTeacherOfSelectedClass &&
      (!activeStudentResult ||
        isClassTeacherForSection(
          activeStudentResult.student.section,
          'teacher',
          teacherProfile
        )));

  // Navigation index for current selected student within the filtered list
  const currentStudentIndex = useMemo(() => {
    const idx = processedStudents.findIndex((s) => s.id === selectedStudentId);
    return idx >= 0 ? idx : 0;
  }, [processedStudents, selectedStudentId]);

  const handleNextStudent = useCallback(() => {
    if (processedStudents.length === 0) return;
    if (currentStudentIndex < processedStudents.length - 1) {
      setSelectedStudentId(processedStudents[currentStudentIndex + 1].id);
    } else {
      setSelectedStudentId(processedStudents[0].id);
    }
  }, [processedStudents, currentStudentIndex, setSelectedStudentId]);

  const handlePrevStudent = useCallback(() => {
    if (processedStudents.length === 0) return;
    if (currentStudentIndex > 0) {
      setSelectedStudentId(processedStudents[currentStudentIndex - 1].id);
    } else {
      setSelectedStudentId(processedStudents[processedStudents.length - 1].id);
    }
  }, [processedStudents, currentStudentIndex, setSelectedStudentId]);

  // Keyboard navigation for Report Card Prev / Next
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (effectiveActiveTab !== 'reportcards') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === '[' || e.key === 'ArrowLeft') {
        handlePrevStudent();
      } else if (e.key === ']' || e.key === 'ArrowRight') {
        handleNextStudent();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [effectiveActiveTab, handlePrevStudent, handleNextStudent]);

  // Global spreadsheet shortcuts (Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (effectiveActiveTab !== 'spreadsheet') return;
      // If user is inside a search box or modal input, skip
      if (e.target instanceof HTMLInputElement && e.target.getAttribute('data-excel-cell') !== 'true') return;
      if (e.target instanceof HTMLTextAreaElement) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [effectiveActiveTab, handleUndo, handleRedo]);

  // Summary statistics for currently selected class scope (memoized)
  const targetStudentsForSummary = useMemo(
    () =>
      selectedClass === 'all'
        ? students
        : students.filter((s) => s.section === selectedClass),
    [students, selectedClass]
  );

  const summaryStats = useMemo(() => {
    const totalCount = targetStudentsForSummary.length;
    if (totalCount === 0)
      return {
        avg: '0.0',
        highest: '0.0',
        highestStudent: 'N/A',
        passRate: 0,
        passCount: 0,
        failCount: 0,
        totalCount: 0,
        gradeCounts: {} as Record<string, number>,
      };

    const subjectScopedOnly =
      userRole === 'teacher' &&
      !isClassTeacherOfSelectedClass;
    const singleSubject = subjectScopedOnly ? activeSubjects[0] || null : null;

    let totalPct = 0;
    let highest = 0;
    let highestStudent = '';
    let passCount = 0;
    let failCount = 0;
    let gradedCount = 0;
    const gradeCounts: Record<string, number> = {
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
      D: 0,
      E1: 0,
      E2: 0,
    };

    targetStudentsForSummary.forEach((stu) => {
      if (subjectScopedOnly) {
        if (!singleSubject) return;
        const markVal = stu.marks[singleSubject.name];
        if (markVal === null || markVal === undefined || (markVal as unknown) === '') return;
        gradedCount++;
        const maxM = singleSubject.maxMarks || 100;
        const passM = singleSubject.passMarks || 33;
        const numVal = typeof markVal === 'number' ? markVal : 0;
        const pct = maxM > 0 ? (numVal / maxM) * 100 : 0;
        totalPct += pct;
        if (pct > highest) {
          highest = pct;
          highestStudent = stu.name;
        }
        if (typeof markVal === 'number' && markVal >= passM) {
          passCount++;
        } else {
          failCount++;
        }
        return;
      }

      const hasAnyMark = activeSubjects.some((sub) => {
        const v = stu.marks[sub.name];
        return v !== null && v !== undefined && (v as unknown) !== '';
      });
      if (!hasAnyMark) return;
      gradedCount++;

      const res = computedResultsMap.get(stu.id);
      if (!res) return;
      totalPct += res.percentage;
      if (res.percentage > highest) {
        highest = res.percentage;
        highestStudent = res.student.name;
      }
      if (res.status === 'PASS') passCount++;
      else failCount++;
      if (gradeCounts[res.grade] !== undefined) {
        gradeCounts[res.grade]++;
      }
    });

    const denom = gradedCount > 0 ? gradedCount : 0;

    return {
      avg: denom > 0 ? (totalPct / denom).toFixed(2) : '0.00',
      highest: highest.toFixed(2),
      highestStudent: highestStudent || 'N/A',
      passRate: denom > 0 ? Math.round((passCount / denom) * 100) : 0,
      passCount,
      failCount,
      gradedCount,
      totalCount,
      gradeCounts,
    };
  }, [
    targetStudentsForSummary,
    computedResultsMap,
    userRole,
    isClassTeacherOfSelectedClass,
    activeSubjects,
  ]);

  // Column sort toggle (ignores click if user just dragged the header to scroll)
  const toggleSort = (field: SortField) => {
    if (headerDragRef.current.hasDragged) {
      headerDragRef.current.hasDragged = false;
      return;
    }
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  // Update cell mark handler with undo snapshot, AB typing preservation, per-student clamping, and synchronized breakdown
  const handleMarkChange = (
    studentId: string,
    subjectName: string,
    value: string,
    recordUndo = true,
    targetExamId?: string
  ) => {
    const effectiveExam = targetExamId || selectedExamRef.current;
    const canEditTargetExam = isSpecialistTeacher
      ? false
      : canUserEditExam(effectiveExam, liveExamIdRef.current, userRole);
    if (!canEditTargetExam) {
      showToast(`Locked exam (${effectiveExam}): Teachers can only edit the Live Exam (${liveExamIdRef.current}).`);
      return;
    }

    const currentRoster = studentsRef.current;
    const targetStu = currentRoster.find((s) => s.id === studentId);
    if (
      targetStu &&
      !canUserEditSubjectInClass(targetStu.section, subjectName, userRole, teacherProfileRef.current)
    ) {
      showToast('View-only access: Class Teachers cannot modify marks for unmapped subjects.');
      return;
    }

    const examCfgForTarget =
      examConfigsRef.current[effectiveExam] ||
      INITIAL_EXAM_CONFIGS[effectiveExam] ||
      baseExamConfig;
    const currentClasses = classesRef.current;
    const subConfig = examCfgForTarget.subjects.find((s) => s.name === subjectName);

    // Off-exam flush (e.g. pending input flushed right as user switched to another exam)
    if (effectiveExam !== selectedExamRef.current) {
      if (!targetStu) return;
      const effectiveSub =
        getEffectiveExamConfigForClass(examCfgForTarget, targetStu.section, currentClasses).subjects.find(
          (sub) => sub.name === subjectName
        ) || subConfig;
      const maxMark = effectiveSub?.maxMarks ?? 100;
      const prevMark =
        examMarksStoreRef.current[effectiveExam]?.[studentId]?.[subjectName] ?? null;
      const parsed = parseSpreadsheetMarkInput(value, maxMark, prevMark);
      if (!parsed.valid) return;
      const newMark = parsed.value;
      if (newMark === prevMark) return;

      const prevBd = examBreakdownsStoreRef.current[effectiveExam]?.[studentId]?.[subjectName];
      const nextBd = syncBreakdownWithTotal(
        newMark,
        subjectName,
        targetStu.section,
        effectiveSub?.components,
        prevBd
      );
      setExamMarksStore((prev) => {
        const prevExamMap = prev[effectiveExam] || {};
        const next = {
          ...prev,
          [effectiveExam]: {
            ...prevExamMap,
            [studentId]: {
              ...(prevExamMap[studentId] || {}),
              [subjectName]: newMark,
            },
          },
        };
        examMarksStoreRef.current = next;
        return next;
      });
      setExamBreakdownsStore((prev) => {
        const prevExamBd = prev[effectiveExam] || {};
        const nextStuBd = { ...(prevExamBd[studentId] || {}) };
        if (nextBd) {
          nextStuBd[subjectName] = nextBd;
        } else {
          delete nextStuBd[subjectName];
        }
        const next = {
          ...prev,
          [effectiveExam]: {
            ...prevExamBd,
            [studentId]: nextStuBd,
          },
        };
        examBreakdownsStoreRef.current = next;
        return next;
      });
      sendInstantMarkDeltas([
        {
          kind: 'subject_mark',
          studentId,
          examId: effectiveExam,
          subject: subjectName,
          value: newMark,
          breakdown: nextBd,
        },
      ]);
      triggerAutoSync(currentRoster, effectiveExam);
      return;
    }

    let emittedDelta: MarkDeltaItem | null = null;
    let updatedStudentRow: StudentReportRow | null = null;

    const updatedStudents = currentRoster.map((s) => {
      if (s.id !== studentId) return s;
      const effectiveSub =
        getEffectiveExamConfigForClass(examCfgForTarget, s.section, currentClasses).subjects.find(
          (sub) => sub.name === subjectName
        ) || subConfig;
      const maxMark = effectiveSub?.maxMarks ?? 100;
      const prevMark = s.marks[subjectName];
      const parsed = parseSpreadsheetMarkInput(value, maxMark, prevMark);
      if (!parsed.valid) return s;
      const newMark = parsed.value;
      if (newMark === prevMark) return s;

      const nextBd = syncBreakdownWithTotal(
        newMark,
        subjectName,
        s.section,
        effectiveSub?.components,
        s.breakdowns?.[subjectName]
      );
      const nextBreakdowns = { ...(s.breakdowns || {}) };
      if (nextBd) {
        nextBreakdowns[subjectName] = nextBd;
      } else {
        delete nextBreakdowns[subjectName];
      }
      emittedDelta = {
        kind: 'subject_mark',
        studentId,
        examId: effectiveExam,
        subject: subjectName,
        value: newMark,
        breakdown: nextBd,
      };
      updatedStudentRow = {
        ...s,
        marks: {
          ...s.marks,
          [subjectName]: newMark,
        },
        breakdowns: nextBreakdowns,
      };
      return updatedStudentRow;
    });

    if (!emittedDelta || !updatedStudentRow) return;

    if (recordUndo) {
      pushUndoSnapshot(currentRoster);
    }

    studentsRef.current = updatedStudents;
    setStudents(updatedStudents);
    syncSingleStudentToExamStore(effectiveExam, updatedStudentRow, false);
    sendInstantMarkDeltas([emittedDelta], updatedStudents);

    // Automatically synchronize marks to connected Google Sheet
    triggerAutoSync(updatedStudents);
  };

  const handleInternalCellChange = useCallback(
    (
      studentId: string,
      subjectName: string,
      field: string,
      value: string,
      recordUndo = true,
      targetExamId?: string
    ) => {
      const effectiveExam = targetExamId || selectedExamRef.current;
      const canEditTargetExam = isSpecialistTeacher
        ? false
        : canUserEditExam(effectiveExam, liveExamIdRef.current, userRole);
      if (!canEditTargetExam) {
        showToast(`Locked exam (${effectiveExam}): Teachers can only edit the Live Exam (${liveExamIdRef.current}).`);
        return;
      }
      const currentRoster = studentsRef.current;
      const targetStu = currentRoster.find((s) => s.id === studentId);
      if (
        targetStu &&
        !canUserEditSubjectInClass(targetStu.section, subjectName, userRole, teacherProfileRef.current)
      ) {
        showToast('View-only access: Class Teachers cannot modify marks for unmapped subjects.');
        return;
      }

      const examCfgForTarget =
        examConfigsRef.current[effectiveExam] ||
        INITIAL_EXAM_CONFIGS[effectiveExam] ||
        baseExamConfig;
      const currentClasses = classesRef.current;
      const subConfig = examCfgForTarget.subjects.find(
        (s) => s.name.toLowerCase() === subjectName.toLowerCase()
      );

      const computeUpdatedBreakdownAndTotal = (
        sectionName: string,
        existingMark: number | 'AB' | null | undefined,
        existingBd: SubjectBreakdown | undefined
      ) => {
        const effectiveSub =
          getEffectiveExamConfigForClass(examCfgForTarget, sectionName, currentClasses).subjects.find(
            (sub) => sub.name.toLowerCase() === subjectName.toLowerCase()
          ) || subConfig;
        const customComp = effectiveSub?.components?.find((c) => c.key === field);
        let maxVal = customComp?.maxMarks ?? 100;
        if (!customComp) {
          const isC9 = isClass9Section(sectionName || '');
          const isHindi = subjectName.toLowerCase() === 'hindi';
          if (isC9 && isHindi) {
            if (field === 'listening') maxVal = 20;
            else if (field === 'speaking') maxVal = 20;
            else if (field === 'project') maxVal = 15;
            else if (field === 'saExam') maxVal = 45;
          } else {
            if (field === 'internalMarks') {
              maxVal = 20;
            } else if (
              field === 'penPaper' ||
              field === 'multipleAssessment' ||
              field === 'subjectEnrichment' ||
              field === 'portfolio'
            ) {
              maxVal = 5;
            } else if (field === 'writtenExam') {
              maxVal = 80;
            }
          }
        }

        const currentBd =
          existingBd ||
          generateDefaultBreakdown(existingMark ?? null, subjectName, sectionName);
        const prevFieldVal = currentBd[field];
        const parsed = parseSpreadsheetMarkInput(value, maxVal, prevFieldVal);
        if (!parsed.valid) return null;
        const parsedVal = parsed.value;

        let nextBd: SubjectBreakdown = {
          ...currentBd,
          [field]: parsedVal,
        };
        if (field === 'internalMarks') {
          if (parsedVal === 'AB') {
            nextBd = {
              ...nextBd,
              penPaper: 'AB',
              multipleAssessment: 'AB',
              subjectEnrichment: 'AB',
              portfolio: 'AB',
            };
          } else if (typeof parsedVal === 'number') {
            const clampedInt = Math.min(20, Math.max(0, Math.round(parsedVal * 100) / 100));
            const wholeUnits = Math.floor(clampedInt);
            const frac = Math.round((clampedInt - wholeUnits) * 100) / 100;
            const q = Math.floor(wholeUnits / 4);
            const rem = wholeUnits - q * 4;
            let pp = q + (rem > 0 ? 1 : 0);
            let ma = q + (rem > 1 ? 1 : 0);
            let se = q + (rem > 2 ? 1 : 0);
            let pf = q;
            if (frac > 0) {
              if (pp + frac <= 5) pp = Math.round((pp + frac) * 100) / 100;
              else if (ma + frac <= 5) ma = Math.round((ma + frac) * 100) / 100;
              else if (se + frac <= 5) se = Math.round((se + frac) * 100) / 100;
              else pf = Math.min(5, Math.round((pf + frac) * 100) / 100);
            }
            nextBd = {
              ...nextBd,
              internalMarks: clampedInt,
              penPaper: pp,
              multipleAssessment: ma,
              subjectEnrichment: se,
              portfolio: pf,
            };
          } else {
            nextBd = {
              ...nextBd,
              penPaper: null,
              multipleAssessment: null,
              subjectEnrichment: null,
              portfolio: null,
            };
          }
        } else if (
          field === 'penPaper' ||
          field === 'multipleAssessment' ||
          field === 'subjectEnrichment' ||
          field === 'portfolio'
        ) {
          const pp = nextBd.penPaper;
          const ma = nextBd.multipleAssessment;
          const se = nextBd.subjectEnrichment;
          const pf = nextBd.portfolio;
          const subVals = [pp, ma, se, pf];
          if (subVals.every((v) => v === undefined || v === null)) {
            nextBd.internalMarks = null;
          } else if (pp === 'AB' && ma === 'AB' && se === 'AB' && pf === 'AB') {
            nextBd.internalMarks = 'AB';
          } else {
            nextBd.internalMarks =
              Math.round(
                ((typeof pp === 'number' ? pp : 0) +
                  (typeof ma === 'number' ? ma : 0) +
                  (typeof se === 'number' ? se : 0) +
                  (typeof pf === 'number' ? pf : 0)) *
                  100
              ) / 100;
          }
        }
        const newTotal = computeSubjectTotalFromBreakdown(
          subjectName,
          sectionName,
          nextBd,
          effectiveSub?.components
        );
        const hasAnyBd = Object.values(nextBd).some(
          (v) => v !== null && v !== undefined && v !== ('' as unknown)
        );
        return { nextBd, newTotal, hasAnyBd };
      };

      // Off-exam flush safety
      if (effectiveExam !== selectedExamRef.current) {
        if (!targetStu) return;
        const prevMark = examMarksStoreRef.current[effectiveExam]?.[studentId]?.[subjectName] ?? null;
        const prevBd = examBreakdownsStoreRef.current[effectiveExam]?.[studentId]?.[subjectName];
        const res = computeUpdatedBreakdownAndTotal(targetStu.section, prevMark, prevBd);
        if (!res) return;
        const { nextBd, newTotal, hasAnyBd } = res;
        setExamMarksStore((prev) => {
          const prevExamMap = prev[effectiveExam] || {};
          const next = {
            ...prev,
            [effectiveExam]: {
              ...prevExamMap,
              [studentId]: {
                ...(prevExamMap[studentId] || {}),
                [subjectName]: newTotal,
              },
            },
          };
          examMarksStoreRef.current = next;
          return next;
        });
        setExamBreakdownsStore((prev) => {
          const prevExamBd = prev[effectiveExam] || {};
          const nextStuBd = { ...(prevExamBd[studentId] || {}) };
          if (newTotal === null && !hasAnyBd) {
            delete nextStuBd[subjectName];
          } else {
            nextStuBd[subjectName] = nextBd;
          }
          const next = {
            ...prev,
            [effectiveExam]: {
              ...prevExamBd,
              [studentId]: nextStuBd,
            },
          };
          examBreakdownsStoreRef.current = next;
          return next;
        });
        sendInstantMarkDeltas([
          {
            kind: 'internal_breakdown',
            studentId,
            examId: effectiveExam,
            subject: subjectName,
            breakdown: hasAnyBd || newTotal !== null ? nextBd : {},
            total: newTotal,
          },
        ]);
        triggerAutoSync(currentRoster, effectiveExam);
        return;
      }

      if (recordUndo) {
        pushUndoSnapshot(currentRoster);
      }

      let emittedDelta: MarkDeltaItem | null = null;
      let updatedStudentRow: StudentReportRow | null = null;

      const updatedStudents = currentRoster.map((s) => {
        if (s.id !== studentId) return s;
        const res = computeUpdatedBreakdownAndTotal(
          s.section,
          s.marks[subjectName],
          s.breakdowns?.[subjectName]
        );
        if (!res) return s;
        const { nextBd, newTotal, hasAnyBd } = res;
        const nextBreakdowns = { ...(s.breakdowns || {}) };
        if (newTotal === null && !hasAnyBd) {
          delete nextBreakdowns[subjectName];
        } else {
          nextBreakdowns[subjectName] = nextBd;
        }
        emittedDelta = {
          kind: 'internal_breakdown',
          studentId,
          examId: effectiveExam,
          subject: subjectName,
          breakdown: hasAnyBd || newTotal !== null ? nextBd : {},
          total: newTotal,
        };
        updatedStudentRow = {
          ...s,
          marks: {
            ...s.marks,
            [subjectName]: newTotal,
          },
          breakdowns: nextBreakdowns,
        };
        return updatedStudentRow;
      });

      if (!emittedDelta || !updatedStudentRow) return;

      studentsRef.current = updatedStudents;
      setStudents(updatedStudents);
      syncSingleStudentToExamStore(effectiveExam, updatedStudentRow, false);
      sendInstantMarkDeltas([emittedDelta], updatedStudents);
      triggerAutoSync(updatedStudents);
    },
    [isSpecialistTeacher, baseExamConfig, userRole, showToast, sendInstantMarkDeltas, triggerAutoSync, pushUndoSnapshot, setStudents, syncSingleStudentToExamStore, setExamMarksStore, setExamBreakdownsStore]
  );

  // Ensure focused spreadsheet/remark cell stays clear of sticky top navbar and sticky left columns
  const ensureCellVisible = useCallback((inputEl: HTMLElement | null) => {
    if (!inputEl || typeof window === 'undefined') return;
    const cellEl = (inputEl.closest('td') as HTMLElement | null) || inputEl;
    const gridContainer = cellEl.closest('.excel-grid-container') as HTMLElement | null;

    if (gridContainer && gridContainer.scrollWidth > gridContainer.clientWidth) {
      const containerRect = gridContainer.getBoundingClientRect();
      const cellRect = cellEl.getBoundingClientRect();
      const frozenWidth = window.innerWidth < 640 ? 164 : 238; // 40+124px on mobile, 48+190px on sm+
      const minVisibleLeft = containerRect.left + frozenWidth + 4;
      const maxVisibleRight = containerRect.right - 8;
      if (cellRect.left < minVisibleLeft) {
        gridContainer.scrollLeft -= minVisibleLeft - cellRect.left;
      } else if (cellRect.right > maxVisibleRight) {
        gridContainer.scrollLeft += cellRect.right - maxVisibleRight;
      }
    }

    // Automatically keep active cell within window viewport when navigating via keyboard
    const updatedRect = cellEl.getBoundingClientRect();
    const headerEl = document.querySelector('header');
    const stickyTopOffset = (headerEl ? headerEl.getBoundingClientRect().height : 65) + 12;
    const bottomOffset = 20;

    if (updatedRect.top < stickyTopOffset) {
      window.scrollBy({ top: updatedRect.top - stickyTopOffset, behavior: 'auto' });
    } else if (updatedRect.bottom > window.innerHeight - bottomOffset) {
      window.scrollBy({ top: updatedRect.bottom - (window.innerHeight - bottomOffset), behavior: 'auto' });
    }
  }, []);

  const focusInternalCell = (targetRow: number, targetField: string) => {
    const colIdx = internalFieldKeys.indexOf(targetField);
    flushBufferedMarkDeltas();
    isSelectingRef.current = false;
    setIsSelecting(false);
    replaceOnNextKeyRef.current = true;
    setIsCellEditing(false);
    setFocusedCell({ rowIdx: targetRow, colKey: targetField });
    if (colIdx !== -1) {
      setSelectedRange({
        start: { rowIdx: targetRow, colIdx },
        end: { rowIdx: targetRow, colIdx },
      });
    }
    if (paginatedStudents[targetRow]) {
      setSelectedStudentId(paginatedStudents[targetRow].id);
    }
    const focusTarget = () => {
      const targetInput = cellInputRefs.current[`${targetRow}-${targetField}`];
      if (targetInput) {
        targetInput.focus({ preventScroll: true });
        ensureCellVisible(targetInput);
        return true;
      }
      return false;
    };
    if (!focusTarget() && marksVirtualizer.isVirtualized) {
      marksVirtualizer.scrollToIndex(targetRow);
      window.requestAnimationFrame(() => {
        focusTarget();
      });
    }
  };

  const handleInternalKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colField: string,
    fieldList: string[],
    studentId: string,
    isLocked = false
  ) => {
    const colIdx = fieldList.indexOf(colField);

    if (
      isLocked &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')
    ) {
      e.preventDefault();
      showToast(
        !isCurrentExamEditable
          ? `Locked exam (${selectedExam}): Teachers can only edit the Live Exam (${liveExamId}).`
          : 'View-only access: Class Teachers cannot modify marks for unmapped subjects.'
      );
      return;
    }

    // Undo / Redo: Ctrl+Z / Ctrl+Y
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault();
      handleRedo();
      return;
    }

    // Delete or Backspace Key: Clear entire selected range when multiple cells are selected, or clear single cell on initial press
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (normalizedRange && normalizedRange.cellCount > 1) {
        e.preventDefault();
        clearSelectedRange();
        setIsCellEditing(false);
        replaceOnNextKeyRef.current = true;
        return;
      }
      if (replaceOnNextKeyRef.current) {
        e.preventDefault();
        replaceOnNextKeyRef.current = false;
        setIsCellEditing(true);
        e.currentTarget.value = '';
        handleInternalCellChange(studentId, selectedSubject, colField, '');
        return;
      }
    }

    // Ctrl+C / Cmd+C: Copy selected range as TSV
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      copySelectedRange();
      return;
    }

    // Ctrl+A / Cmd+A: Select all subject cells
    if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      setIsCellEditing(false);
      replaceOnNextKeyRef.current = true;
      setSelectedRange({
        start: { rowIdx: 0, colIdx: 0 },
        end: { rowIdx: paginatedStudents.length - 1, colIdx: fieldList.length - 1 },
      });
      showToast(`Selected all ${paginatedStudents.length * fieldList.length} cells`);
      return;
    }

    // Escape: Collapse Range Selection to current cell & exit editing
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsCellEditing(false);
      replaceOnNextKeyRef.current = true;
      setSelectedRange({
        start: { rowIdx, colIdx },
        end: { rowIdx, colIdx },
      });
      return;
    }

    if (e.key === 'F2') {
      e.preventDefault();
      replaceOnNextKeyRef.current = false;
      setIsCellEditing(true);
      const inputEl = e.currentTarget;
      const len = inputEl.value.length;
      inputEl.setSelectionRange(len, len);
      return;
    }

    // Shift + Arrow Keys: Keyboard Range Selection
    if (e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const currentStart = selectedRange ? selectedRange.start : { rowIdx, colIdx };
      const currentEnd = selectedRange ? selectedRange.end : { rowIdx, colIdx };
      let newEndRow = currentEnd.rowIdx;
      let newEndCol = currentEnd.colIdx;

      if (e.key === 'ArrowUp') newEndRow = Math.max(0, newEndRow - 1);
      if (e.key === 'ArrowDown') newEndRow = Math.min(paginatedStudents.length - 1, newEndRow + 1);
      if (e.key === 'ArrowLeft') newEndCol = Math.max(0, newEndCol - 1);
      if (e.key === 'ArrowRight') newEndCol = Math.min(fieldList.length - 1, newEndCol + 1);

      setSelectedRange({
        start: currentStart,
        end: { rowIdx: newEndRow, colIdx: newEndCol },
      });
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        if (rowIdx > 0) {
          focusInternalCell(rowIdx - 1, colField);
        } else if (colIdx > 0 && paginatedStudents.length > 0) {
          focusInternalCell(paginatedStudents.length - 1, fieldList[colIdx - 1]);
        }
      } else {
        if (rowIdx < paginatedStudents.length - 1) {
          focusInternalCell(rowIdx + 1, colField);
        } else if (colIdx < fieldList.length - 1 && paginatedStudents.length > 0) {
          focusInternalCell(0, fieldList[colIdx + 1]);
        }
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (colIdx > 0) {
          focusInternalCell(rowIdx, fieldList[colIdx - 1]);
        } else if (rowIdx > 0) {
          focusInternalCell(rowIdx - 1, fieldList[fieldList.length - 1]);
        }
      } else {
        if (colIdx < fieldList.length - 1) {
          focusInternalCell(rowIdx, fieldList[colIdx + 1]);
        } else if (rowIdx < paginatedStudents.length - 1) {
          focusInternalCell(rowIdx + 1, fieldList[0]);
        }
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx < paginatedStudents.length - 1) {
        focusInternalCell(rowIdx + 1, colField);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIdx > 0) {
        focusInternalCell(rowIdx - 1, colField);
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (colIdx < fieldList.length - 1) {
        focusInternalCell(rowIdx, fieldList[colIdx + 1]);
      } else if (rowIdx < paginatedStudents.length - 1) {
        focusInternalCell(rowIdx + 1, fieldList[0]);
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (colIdx > 0) {
        focusInternalCell(rowIdx, fieldList[colIdx - 1]);
      } else if (rowIdx > 0) {
        focusInternalCell(rowIdx - 1, fieldList[fieldList.length - 1]);
      }
      return;
    }

    // Single-click & type: overwrite existing cell value on first keystroke
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if ((e.key === 'Backspace' || e.key === 'Delete') && replaceOnNextKeyRef.current) {
        e.preventDefault();
        replaceOnNextKeyRef.current = false;
        setIsCellEditing(true);
        e.currentTarget.value = '';
        handleInternalCellChange(studentId, selectedSubject, colField, '');
        return;
      }
      if (replaceOnNextKeyRef.current && /^[0-9aAbB.]$/.test(e.key)) {
        e.preventDefault();
        replaceOnNextKeyRef.current = false;
        setIsCellEditing(true);
        const nextChar = e.key.toUpperCase();
        e.currentTarget.value = nextChar;
        try {
          e.currentTarget.setSelectionRange(nextChar.length, nextChar.length);
        } catch {}
        handleInternalCellChange(studentId, selectedSubject, colField, nextChar);
        return;
      }
    }
  };

  // Helper to navigate to cell and arm instant replacement typing
  const navigateToCell = (targetRow: number, targetColIdx: number) => {
    const subjectKeys = displayedSubjects.map((s) => s.name);
    const targetCol = subjectKeys[targetColIdx];
    if (!targetCol) return;
    flushBufferedMarkDeltas();
    isSelectingRef.current = false;
    setIsSelecting(false);
    replaceOnNextKeyRef.current = true;
    setFocusedCell({ rowIdx: targetRow, colKey: targetCol });
    setSelectedRange({
      start: { rowIdx: targetRow, colIdx: targetColIdx },
      end: { rowIdx: targetRow, colIdx: targetColIdx },
    });
    setIsCellEditing(false);
    if (paginatedStudents[targetRow]) {
      setSelectedStudentId(paginatedStudents[targetRow].id);
    }
    const focusTarget = () => {
      const targetInput = cellInputRefs.current[`${targetRow}-${targetCol}`];
      if (targetInput) {
        targetInput.focus({ preventScroll: true });
        ensureCellVisible(targetInput);
        return true;
      }
      return false;
    };
    if (!focusTarget() && marksVirtualizer.isVirtualized) {
      marksVirtualizer.scrollToIndex(targetRow);
      window.requestAnimationFrame(() => {
        focusTarget();
      });
    }
  };

  // Keyboard navigation & Excel Operations inside spreadsheet
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colKey: string,
    studentId: string,
    isLocked = false
  ) => {
    const subjectKeys = displayedSubjects.map((s) => s.name);
    const currentColIdx = subjectKeys.indexOf(colKey);

    // If cell is locked, block character edits and backspace/delete
    if (isLocked) {
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')
      ) {
        e.preventDefault();
        showToast(
          !isCurrentExamEditable
            ? `Locked exam (${selectedExam}): Teachers can only edit the Live Exam (${liveExamId}).`
            : 'View-only access: Class Teachers cannot modify marks for unmapped subjects.'
        );
        return;
      }
    }

    // 1. Shift + Arrow Keys: Expand / Shrink Range Selection
    if (e.shiftKey && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      setIsCellEditing(false);
      replaceOnNextKeyRef.current = true;
      setSelectedRange((prev) => {
        const base = prev || {
          start: { rowIdx, colIdx: currentColIdx },
          end: { rowIdx, colIdx: currentColIdx },
        };
        let newEndRow = base.end.rowIdx;
        let newEndCol = base.end.colIdx;

        if (e.key === 'ArrowRight') newEndCol = Math.min(subjectKeys.length - 1, newEndCol + 1);
        if (e.key === 'ArrowLeft') newEndCol = Math.max(0, newEndCol - 1);
        if (e.key === 'ArrowDown') newEndRow = Math.min(paginatedStudents.length - 1, newEndRow + 1);
        if (e.key === 'ArrowUp') newEndRow = Math.max(0, newEndRow - 1);

        const endColKey = subjectKeys[newEndCol];
        const endInput = endColKey ? cellInputRefs.current[`${newEndRow}-${endColKey}`] : null;
        if (endInput) {
          ensureCellVisible(endInput);
        }

        return {
          start: base.start,
          end: { rowIdx: newEndRow, colIdx: newEndCol },
        };
      });
      return;
    }

    // 2. Undo / Redo: Ctrl+Z / Ctrl+Y
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault();
      handleRedo();
      return;
    }

    // 3. Delete or Backspace Key: Clear entire selected range when multiple cells are selected, or clear single cell on initial press
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (normalizedRange && normalizedRange.cellCount > 1) {
        e.preventDefault();
        clearSelectedRange();
        setIsCellEditing(false);
        replaceOnNextKeyRef.current = true;
        return;
      }
      if (isLocked) {
        e.preventDefault();
        showToast(`${colKey} is locked. Double-click to edit assessment breakdown.`);
        return;
      }
      if (replaceOnNextKeyRef.current) {
        e.preventDefault();
        replaceOnNextKeyRef.current = false;
        setIsCellEditing(true);
        e.currentTarget.value = '';
        handleMarkChange(studentId, colKey, '');
        return;
      }
    }

    // 4. Ctrl+C / Cmd+C: Copy selected range as TSV
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      copySelectedRange();
      return;
    }

    // 5. Ctrl+A / Cmd+A: Select all subject cells
    if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      setIsCellEditing(false);
      replaceOnNextKeyRef.current = true;
      setSelectedRange({
        start: { rowIdx: 0, colIdx: 0 },
        end: { rowIdx: paginatedStudents.length - 1, colIdx: subjectKeys.length - 1 },
      });
      showToast(`Selected all ${paginatedStudents.length * subjectKeys.length} cells`);
      return;
    }

    // 6. Escape: Collapse Range Selection to current cell & exit editing
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsCellEditing(false);
      replaceOnNextKeyRef.current = true;
      setSelectedRange({
        start: { rowIdx, colIdx: currentColIdx },
        end: { rowIdx, colIdx: currentColIdx },
      });
      return;
    }

    // 7. F2: In-cell text cursor edit mode
    if (e.key === 'F2') {
      e.preventDefault();
      if (isLocked) {
        showToast(`${colKey} is locked. Double-click to edit assessment breakdown.`);
        return;
      }
      replaceOnNextKeyRef.current = false;
      setIsCellEditing(true);
      const input = cellInputRefs.current[`${rowIdx}-${colKey}`];
      if (input) {
        const len = input.value.length;
        input.setSelectionRange(len, len);
      }
      return;
    }

    // 8. Navigation (Enter, Tab, Arrows) - Moves immediately and arms replacement typing
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        if (rowIdx > 0) {
          navigateToCell(rowIdx - 1, currentColIdx);
        } else if (currentColIdx > 0 && paginatedStudents.length > 0) {
          navigateToCell(paginatedStudents.length - 1, currentColIdx - 1);
        }
      } else {
        if (rowIdx < paginatedStudents.length - 1) {
          navigateToCell(rowIdx + 1, currentColIdx);
        } else if (currentColIdx < subjectKeys.length - 1 && paginatedStudents.length > 0) {
          navigateToCell(0, currentColIdx + 1);
        }
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (currentColIdx > 0) {
          navigateToCell(rowIdx, currentColIdx - 1);
        } else if (rowIdx > 0) {
          navigateToCell(rowIdx - 1, subjectKeys.length - 1);
        }
      } else {
        if (currentColIdx < subjectKeys.length - 1) {
          navigateToCell(rowIdx, currentColIdx + 1);
        } else if (rowIdx < paginatedStudents.length - 1) {
          navigateToCell(rowIdx + 1, 0);
        }
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (currentColIdx < subjectKeys.length - 1) {
        navigateToCell(rowIdx, currentColIdx + 1);
      } else if (rowIdx < paginatedStudents.length - 1) {
        navigateToCell(rowIdx + 1, 0);
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (currentColIdx > 0) {
        navigateToCell(rowIdx, currentColIdx - 1);
      } else if (rowIdx > 0) {
        navigateToCell(rowIdx - 1, subjectKeys.length - 1);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx < paginatedStudents.length - 1) {
        navigateToCell(rowIdx + 1, currentColIdx);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIdx > 0) {
        navigateToCell(rowIdx - 1, currentColIdx);
      }
      return;
    }

    // 9. Single-click & type: overwrite existing cell value on first keystroke
    if (!isLocked && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (replaceOnNextKeyRef.current && /^[0-9aAbB.]$/.test(e.key)) {
        e.preventDefault();
        replaceOnNextKeyRef.current = false;
        setIsCellEditing(true);
        const nextChar = e.key.toUpperCase();
        e.currentTarget.value = nextChar;
        try {
          e.currentTarget.setSelectionRange(nextChar.length, nextChar.length);
        } catch {}
        handleMarkChange(studentId, colKey, nextChar);
        return;
      }
    }
  };

  // Multi-cell paste from Excel / Google Sheets
  const handlePaste = (e: React.ClipboardEvent, startRowIdx: number, startColKey: string) => {
    e.preventDefault();
    if (!isCurrentExamEditable) {
      showToast(`Locked exam (${selectedExam}): Teachers can only paste marks into the Live Exam (${liveExamId}).`);
      return;
    }
    const clipboardData = e.clipboardData.getData('text');
    if (!clipboardData) return;

    const rows = clipboardData.split(/\r?\n/).filter((r) => r.length > 0);
    const targetStartRow = normalizedRange ? normalizedRange.minRow : startRowIdx;
    const targetStartColIdx = normalizedRange
      ? normalizedRange.minCol
      : activeGridColumnKeys.indexOf(startColKey);
    if (targetStartColIdx === -1) return;

    const currentRoster = studentsRef.current;
    const targetStudentIds = paginatedStudents.map((s) => s.id);
    const updated = [...currentRoster];
    let pastedCellCount = 0;
    let blockedCellCount = 0;
    const deltas: MarkDeltaItem[] = [];

    rows.forEach((rowStr, rOffset) => {
      const targetRowIdx = targetStartRow + rOffset;
      if (targetRowIdx >= targetStudentIds.length) return;

      const targetId = targetStudentIds[targetRowIdx];
      const studentIndex = updated.findIndex((s) => s.id === targetId);
      if (studentIndex === -1) return;

      const st = updated[studentIndex];
      const cells = rowStr.split('\t');

      if (isSubjectWiseTable) {
        if (!canUserEditSubjectInClass(st.section, selectedSubject, userRole, teacherProfile)) {
          blockedCellCount += cells.length;
          return;
        }
        const effectiveSub =
          getEffectiveExamConfigForClass(baseExamConfig, st.section, classes).subjects.find(
            (sub) => sub.name.toLowerCase() === selectedSubject.toLowerCase()
          ) || activeSubConfig;
        const currentBd =
          st.breakdowns?.[selectedSubject] ||
          generateDefaultBreakdown(
            st.marks[selectedSubject],
            selectedSubject,
            st.section
          );
        const nextBd = { ...currentBd };
        let rowPasted = false;

        cells.forEach((cellVal, cOffset) => {
          const targetColIdx = targetStartColIdx + cOffset;
          if (targetColIdx >= activeGridColumnKeys.length) return;
          const colField = activeGridColumnKeys[targetColIdx];
          const fieldDef = internalFields.find((f) => f.key === colField);
          const maxMark = fieldDef?.max ?? 20;

          const trimmed = cellVal.trim();
          let newVal: number | 'AB' | null = null;
          if (trimmed.toUpperCase() === 'AB' || trimmed.toUpperCase() === 'A') {
            newVal = 'AB';
          } else if (trimmed === '') {
            newVal = null;
          } else {
            const parsed = parseFloat(trimmed);
            if (!isNaN(parsed)) {
              newVal = Math.min(maxMark, Math.max(0, Math.round(parsed * 100) / 100));
            }
          }
          if (newVal !== null) {
            nextBd[colField] = newVal;
          } else {
            delete nextBd[colField];
          }
          pastedCellCount++;
          rowPasted = true;
        });

        const newTotal = computeSubjectTotalFromBreakdown(
          selectedSubject,
          st.section,
          nextBd,
          effectiveSub?.components
        );
        const hasAnyBd = Object.values(nextBd).some(
          (v) => v !== null && v !== undefined && v !== ('' as unknown)
        );
        const nextBreakdowns = { ...(st.breakdowns || {}) };
        if (newTotal === null && !hasAnyBd) {
          delete nextBreakdowns[selectedSubject];
        } else {
          nextBreakdowns[selectedSubject] = nextBd;
        }

        updated[studentIndex] = {
          ...st,
          marks: {
            ...st.marks,
            [selectedSubject]: newTotal,
          },
          breakdowns: nextBreakdowns,
        };
        if (rowPasted) {
          deltas.push({
            kind: 'internal_breakdown',
            studentId: st.id,
            examId: selectedExam,
            subject: selectedSubject,
            breakdown: hasAnyBd || newTotal !== null ? nextBd : {},
            total: newTotal,
          });
        }
      } else {
        const nextMarks = { ...st.marks };
        const nextBreakdowns = { ...(st.breakdowns || {}) };
        let rowEdited = false;

        cells.forEach((cellVal, cOffset) => {
          const targetColIdx = targetStartColIdx + cOffset;
          if (targetColIdx >= activeGridColumnKeys.length) return;

          const subName = activeGridColumnKeys[targetColIdx];
          if (!canUserEditSubjectInClass(st.section, subName, userRole, teacherProfile)) {
            blockedCellCount++;
            return;
          }
          const subConfig = activeSubjects.find((s) => s.name === subName);
          const effectiveSub =
            getEffectiveExamConfigForClass(baseExamConfig, st.section, classes).subjects.find(
              (sub) => sub.name === subName
            ) || subConfig;
          const maxMark = effectiveSub?.maxMarks ?? 100;
          const trimmed = cellVal.trim();
          let newMark: number | 'AB' | null = null;
          if (trimmed.toUpperCase() === 'AB' || trimmed.toUpperCase() === 'A') {
            newMark = 'AB';
          } else if (trimmed === '') {
            newMark = null;
          } else {
            const parsed = parseFloat(trimmed);
            if (!isNaN(parsed)) {
              newMark = Math.min(maxMark, Math.max(0, Math.round(parsed * 100) / 100));
            }
          }

          nextMarks[subName] = newMark;
          const nextBd = syncBreakdownWithTotal(
            newMark,
            subName,
            st.section,
            effectiveSub?.components,
            nextBreakdowns[subName]
          );
          if (nextBd) {
            nextBreakdowns[subName] = nextBd;
          } else {
            delete nextBreakdowns[subName];
          }
          deltas.push({
            kind: 'subject_mark',
            studentId: st.id,
            examId: selectedExam,
            subject: subName,
            value: newMark,
            breakdown: nextBd,
          });
          pastedCellCount++;
          rowEdited = true;
        });

        if (rowEdited) {
          updated[studentIndex] = {
            ...st,
            marks: nextMarks,
            breakdowns: nextBreakdowns,
          };
        }
      }
    });

    if (pastedCellCount === 0) {
      if (blockedCellCount > 0) {
        showToast('View-only access: You cannot paste marks into unmapped subjects.');
      }
      return;
    }

    pushUndoSnapshot(currentRoster);
    studentsRef.current = updated;
    setStudents(updated);
    syncStoresForExam(selectedExam, updated);
    if (deltas.length > 0) {
      sendInstantMarkDeltas(deltas, updated);
    }
    triggerAutoSync(updated);

    showToast(
      blockedCellCount > 0
        ? `Pasted ${pastedCellCount} editable cells (skipped ${blockedCellCount} view-only cells)`
        : `Pasted ${rows.length} row${rows.length > 1 ? 's' : ''} of marks successfully`
    );
  };

  // Delete student (supports instant Ctrl+Z undo without iframe-blocked confirm dialog & cleans all exam stores)
  const handleDeleteStudent = (studentId: string, studentName: string) => {
    const targetStudent = students.find((s) => s.id === studentId);
    const canDelete =
      userRole === 'admin' ||
      (userRole === 'teacher' &&
        Boolean(targetStudent) &&
        isClassTeacherForSection(targetStudent!.section, 'teacher', teacherProfile));
    if (!canDelete) return;
    pushUndoSnapshot(students);
    const updated = students.filter((s) => s.id !== studentId);
    const cleanedStores = removeStudentFromErpStores(
      examMarksStore,
      examBreakdownsStore,
      studentId,
      examRemarksStore
    );
    setExamMarksStore(cleanedStores.examMarksStore);
    setExamBreakdownsStore(cleanedStores.examBreakdownsStore);
    setExamRemarksStore(cleanedStores.examRemarksStore);
    examMarksStoreRef.current = cleanedStores.examMarksStore;
    examBreakdownsStoreRef.current = cleanedStores.examBreakdownsStore;
    examRemarksStoreRef.current = cleanedStores.examRemarksStore;
    setStudents(updated);
    if (editingStudent?.id === studentId) {
      setEditingStudent(null);
    }
    if (internalModalData?.student.id === studentId) {
      setInternalModalData(null);
    }
    if (selectedStudentId === studentId) {
      const nextSameClass = updated.find(
        (s) => selectedClass === 'all' || s.section === selectedClass
      );
      setSelectedStudentId(nextSameClass?.id || updated[0]?.id || '');
    }
    sendInstantMarkDeltas(
      [
        {
          kind: 'student_delete',
          studentId,
        },
      ],
      updated
    );
    triggerAutoSync(updated);
    showToast(`Removed ${studentName} (Press Ctrl+Z to undo)`);
  };

  const canManageSectionRoster = (section: string): boolean =>
    userRole === 'admin' ||
    (userRole === 'teacher' && isClassTeacherForSection(section, 'teacher', teacherProfile));

  const handleSheetAddStudent = (input: {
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
    if (!canManageSectionRoster(input.section)) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);
    const res = createStudentRecord({
      students,
      examConfigs,
      activeExamId: selectedExam,
      classes,
      ...input,
    });
    setStudents(res.nextStudents);
    setExamMarksStore((prev) => {
      const next = { ...prev };
      Object.entries(res.examMarksStoreUpdates).forEach(([exId, marksMap]) => {
        next[exId] = {
          ...(next[exId] || {}),
          [res.createdStudent.id]: marksMap,
        };
      });
      return next;
    });
    setExamBreakdownsStore((prev) => {
      const next = { ...prev };
      Object.entries(res.examBreakdownsStoreUpdates).forEach(([exId, bdsMap]) => {
        next[exId] = {
          ...(next[exId] || {}),
          [res.createdStudent.id]: bdsMap,
        };
      });
      return next;
    });
    sendInstantMarkDeltas(
      [
        {
          kind: 'student_upsert',
          student: res.createdStudent,
        },
      ],
      res.nextStudents
    );
    triggerAutoSync(res.nextStudents);
    showToast(`Added ${res.createdStudent.name} to ${res.createdStudent.section}`);
  };

  const handleSheetUpdateStudent = (
    studentId: string,
    patch: Partial<StudentReportRow>
  ) => {
    const target = students.find((s) => s.id === studentId);
    if (!target || !canManageSectionRoster(target.section)) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);
    const safePatch =
      userRole === 'teacher'
        ? {
            ...(patch.rollNo !== undefined ? { rollNo: patch.rollNo } : {}),
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.dob !== undefined ? { dob: patch.dob } : {}),
            ...(patch.fatherName !== undefined ? { fatherName: patch.fatherName } : {}),
            ...(patch.motherName !== undefined ? { motherName: patch.motherName } : {}),
            ...(patch.house !== undefined ? { house: patch.house } : {}),
            ...(patch.height !== undefined ? { height: patch.height } : {}),
            ...(patch.weight !== undefined ? { weight: patch.weight } : {}),
            ...(patch.attendance !== undefined ? { attendance: patch.attendance } : {}),
            ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
            ...(patch.coScholastic !== undefined ? { coScholastic: patch.coScholastic } : {}),
          }
        : patch;
    const updated = students.map((s) =>
      s.id === studentId ? { ...s, ...safePatch } : s
    );
    setStudents(updated);
    const deltaPatchKeys = new Set([
      'rollNo',
      'name',
      'dob',
      'fatherName',
      'motherName',
      'house',
      'height',
      'weight',
      'attendance',
      'photoUrl',
      'coScholastic',
    ]);
    const patchEntries = Object.entries(safePatch).filter(([, v]) => v !== undefined);
    if (
      patchEntries.length > 0 &&
      patchEntries.every(([k]) => deltaPatchKeys.has(k))
    ) {
      sendInstantMarkDeltas(
        [
          {
            kind: 'student_patch',
            studentId,
            patch: safePatch,
          },
        ],
        updated
      );
    }
    triggerAutoSync(updated);
  };

  const handleSheetUpdateStudentsBatch = (
    patchesByStudentId: Record<string, Partial<StudentReportRow>>
  ) => {
    const allowedPatches: Record<string, Partial<StudentReportRow>> = {};
    for (const [stuId, rawPatch] of Object.entries(patchesByStudentId)) {
      const target = students.find((s) => s.id === stuId);
      if (!target || !canManageSectionRoster(target.section)) continue;
      allowedPatches[stuId] =
        userRole === 'teacher'
          ? {
              ...(rawPatch.rollNo !== undefined ? { rollNo: rawPatch.rollNo } : {}),
              ...(rawPatch.name !== undefined ? { name: rawPatch.name } : {}),
              ...(rawPatch.dob !== undefined ? { dob: rawPatch.dob } : {}),
              ...(rawPatch.fatherName !== undefined ? { fatherName: rawPatch.fatherName } : {}),
              ...(rawPatch.motherName !== undefined ? { motherName: rawPatch.motherName } : {}),
              ...(rawPatch.house !== undefined ? { house: rawPatch.house } : {}),
              ...(rawPatch.height !== undefined ? { height: rawPatch.height } : {}),
              ...(rawPatch.weight !== undefined ? { weight: rawPatch.weight } : {}),
              ...(rawPatch.attendance !== undefined ? { attendance: rawPatch.attendance } : {}),
              ...(rawPatch.photoUrl !== undefined ? { photoUrl: rawPatch.photoUrl } : {}),
              ...(rawPatch.coScholastic !== undefined ? { coScholastic: rawPatch.coScholastic } : {}),
            }
          : rawPatch;
    }
    if (Object.keys(allowedPatches).length === 0) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);
    const updated = students.map((s) =>
      allowedPatches[s.id] ? { ...s, ...allowedPatches[s.id] } : s
    );
    setStudents(updated);
    const deltaPatchKeys = new Set([
      'rollNo',
      'name',
      'dob',
      'fatherName',
      'motherName',
      'house',
      'height',
      'weight',
      'attendance',
      'photoUrl',
      'coScholastic',
    ]);
    const patchEntriesList = Object.entries(allowedPatches);
    const canSendAllAsDeltas = patchEntriesList.every(([, p]) => {
      const keys = Object.entries(p).filter(([, v]) => v !== undefined);
      return keys.length > 0 && keys.every(([k]) => deltaPatchKeys.has(k));
    });
    if (canSendAllAsDeltas) {
      sendInstantMarkDeltas(
        patchEntriesList.map(([stuId, p]) => ({
          kind: 'student_patch' as const,
          studentId: stuId,
          patch: p,
        })),
        updated
      );
    }
    triggerAutoSync(updated);
  };

  const handleSheetAddStudentsBatch = (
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
    const allowedInputs = (inputs || []).filter((item) =>
      canManageSectionRoster(item.section)
    );
    if (allowedInputs.length === 0) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);
    let runningStudents = students;
    const createdStudentsList: StudentReportRow[] = [];
    const marksAdds: Record<string, Record<string, Record<string, number | 'AB' | null>>> = {};
    const bdsAdds: Record<string, Record<string, Record<string, SubjectBreakdown>>> = {};

    allowedInputs.forEach((input) => {
      const res = createStudentRecord({
        students: runningStudents,
        examConfigs,
        activeExamId: selectedExam,
        classes,
        ...input,
      });
      runningStudents = res.nextStudents;
      createdStudentsList.push(res.createdStudent);
      Object.entries(res.examMarksStoreUpdates).forEach(([exId, marksMap]) => {
        if (!marksAdds[exId]) marksAdds[exId] = {};
        marksAdds[exId][res.createdStudent.id] = marksMap;
      });
      Object.entries(res.examBreakdownsStoreUpdates).forEach(([exId, bdsMap]) => {
        if (!bdsAdds[exId]) bdsAdds[exId] = {};
        bdsAdds[exId][res.createdStudent.id] = bdsMap;
      });
    });

    setStudents(runningStudents);
    setExamMarksStore((prev) => {
      const next = { ...prev };
      Object.entries(marksAdds).forEach(([exId, studentMap]) => {
        next[exId] = { ...(next[exId] || {}), ...studentMap };
      });
      return next;
    });
    setExamBreakdownsStore((prev) => {
      const next = { ...prev };
      Object.entries(bdsAdds).forEach(([exId, studentMap]) => {
        next[exId] = { ...(next[exId] || {}), ...studentMap };
      });
      return next;
    });
    if (createdStudentsList.length > 0) {
      sendInstantMarkDeltas(
        createdStudentsList.map((student) => ({
          kind: 'student_upsert' as const,
          student,
        })),
        runningStudents
      );
    }
    triggerAutoSync(runningStudents);
  };

  const handleSheetBulkImportStudents = ({
    targetSection,
    replaceExisting,
    candidates,
  }: {
    targetSection: string;
    replaceExisting: boolean;
    candidates: BulkStudentCandidate[];
  }) => {
    if (!candidates || candidates.length === 0) return;
    if (!canManageSectionRoster(targetSection)) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);

    const removedIds = replaceExisting
      ? new Set(students.filter((s) => s.section === targetSection).map((s) => s.id))
      : new Set<string>();

    let runningStudents = replaceExisting
      ? students.filter((s) => s.section !== targetSection)
      : students;

    const nextMarksStore = { ...examMarksStore };
    const nextBreakdownsStore = { ...examBreakdownsStore };

    if (removedIds.size > 0) {
      Object.keys(nextMarksStore).forEach((exId) => {
        const copy = { ...(nextMarksStore[exId] || {}) };
        removedIds.forEach((id) => delete copy[id]);
        nextMarksStore[exId] = copy;
      });
      Object.keys(nextBreakdownsStore).forEach((exId) => {
        const copy = { ...(nextBreakdownsStore[exId] || {}) };
        removedIds.forEach((id) => delete copy[id]);
        nextBreakdownsStore[exId] = copy;
      });
    }

    let firstCreatedId = '';
    const createdStudentsList: StudentReportRow[] = [];
    candidates.forEach((item) => {
      const res = createStudentRecord({
        students: runningStudents,
        examConfigs,
        activeExamId: selectedExam,
        classes,
        section: targetSection,
        ...item,
      });
      if (!firstCreatedId) firstCreatedId = res.createdStudent.id;
      createdStudentsList.push(res.createdStudent);
      runningStudents = res.nextStudents;
      Object.entries(res.examMarksStoreUpdates).forEach(([exId, marksMap]) => {
        nextMarksStore[exId] = {
          ...(nextMarksStore[exId] || {}),
          [res.createdStudent.id]: marksMap,
        };
      });
      Object.entries(res.examBreakdownsStoreUpdates).forEach(([exId, bdsMap]) => {
        nextBreakdownsStore[exId] = {
          ...(nextBreakdownsStore[exId] || {}),
          [res.createdStudent.id]: bdsMap,
        };
      });
    });

    setStudents(runningStudents);
    setExamMarksStore(nextMarksStore);
    setExamBreakdownsStore(nextBreakdownsStore);
    if (removedIds.has(selectedStudentId)) {
      setSelectedStudentId(firstCreatedId || runningStudents[0]?.id || '');
    }
    const importDeltas: MarkDeltaItem[] = [
      ...Array.from(removedIds).map((sid) => ({
        kind: 'student_delete' as const,
        examId: selectedExam,
        studentId: sid,
      })),
      ...createdStudentsList.map((stu) => ({
        kind: 'student_upsert' as const,
        examId: selectedExam,
        studentId: stu.id,
        student: stu,
      })),
    ];
    if (importDeltas.length > 0) {
      sendInstantMarkDeltas(importDeltas, runningStudents);
    }
    triggerAutoSync(runningStudents);
    showToast(
      `${replaceExisting ? 'Replaced roster with' : 'Imported'} ${candidates.length} student${candidates.length === 1 ? '' : 's'} in ${formatClassGradeShortLabel(classes, targetSection)}`
    );
  };

  const handleSheetBulkUpdateAttendanceOutOf = (section: string, outOf: string) => {
    if (!canManageSectionRoster(section)) return;
    if (!isStorageReadyRef.current) dirtyBeforeReadyRef.current = true;
    pushUndoSnapshot(students);
    const attendanceDeltas: MarkDeltaItem[] = [];
    const updated = students.map((s) => {
      if (s.section !== section) return s;
      const profile = getStudentPtProfile(s);
      const parsed = parseAttendanceParts(s.attendance || profile.attendance, outOf);
      const nextAttendance = formatAttendanceParts(parsed.present || outOf, outOf);
      attendanceDeltas.push({
        kind: 'student_patch',
        studentId: s.id,
        patch: { attendance: nextAttendance },
      });
      return {
        ...s,
        attendance: nextAttendance,
      };
    });
    setStudents(updated);
    if (attendanceDeltas.length > 0) {
      sendInstantMarkDeltas(attendanceDeltas, updated);
    }
    triggerAutoSync(updated);
    showToast(`Updated Attendance Out Of to ${outOf} for ${section}`);
  };

  const handleSheetDeleteStudent = (studentId: string) => {
    const target = students.find((s) => s.id === studentId);
    if (target) {
      handleDeleteStudent(target.id, target.name);
    }
  };

  // Download Sample Template
  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const templateData = [
      {
        'Roll No': '01',
        'Student Name': 'Sample Student',
        Class: 'Class 6',
        Section: 'Sparkle',
        DOB: '2010-01-15',
        'Father Name': 'Mr. Sample',
        'Mother Name': 'Mrs. Sample',
        English: 85,
        Hindi: 88,
        Marathi: 90,
        Maths: 92,
        Science: 89,
        'Social Science': 86,
        'Computer Science': 95,
      },
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Marks_Template');
    XLSX.writeFile(wb, 'SVA_Marks_Entry_Template.xlsx');
    showToast('Downloaded sample Excel template');
  };

  // Helper to download subject-wise upload template
  const handleDownloadSubjectTemplate = async (
    subjectName: string,
    targetClassOverride?: string
  ) => {
    let targetCls = targetClassOverride || selectedClass;
    if (
      userRole === 'teacher' &&
      (targetCls === 'all' || !visibleClassSections.some((c) => sectionsMatch(c, targetCls)))
    ) {
      targetCls = visibleClassSections[0] || '__NONE__';
    }
    if (targetCls === '__NONE__') {
      showToast('No mapped class available for template download.');
      return;
    }

    const canSeeSubjectInClass =
      userRole === 'admin' ||
      canUserEditSubjectInClass(targetCls, subjectName, 'teacher', teacherProfile) ||
      isClassTeacherForSection(targetCls, 'teacher', teacherProfile);

    if (!canSeeSubjectInClass) {
      showToast('You do not have access to this subject template.');
      return;
    }

    const targetStudents =
      targetCls === 'all'
        ? students.slice(0, 35)
        : students.filter((s) => sectionsMatch(s.section, targetCls));

    const cols = ['Roll No', 'Student Name', 'Class', 'Section', 'Marks Obtained'];
    const rows = targetStudents.map((s) => [
      s.rollNo,
      s.name,
      getClassNumberForSection(s.section),
      s.section,
      s.marks[subjectName] ?? '',
    ]);

    const displayTitle =
      targetCls === 'all'
        ? 'All Classes (Grade 6 to 9)'
        : `${getClassNumberForSection(targetCls)} - ${targetCls}`;

    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = buildAptosFormattedSheet(
      XLSX,
      selectedExam,
      `${subjectName} Marks Upload Template`,
      displayTitle,
      cols,
      rows
    );
    XLSX.utils.book_append_sheet(wb, ws, `${subjectName}_Marks`);
    XLSX.writeFile(wb, `SVA_Upload_Template_${selectedExam}_${subjectName.replace(/\s+/g, '_')}.xlsx`);
    showToast(`Downloaded ${subjectName} Upload Template (.xlsx)`);
  };

  // Excel / CSV file upload handler (Supports Reference multi-tab, Consolidated 2-row merged, PT single-row, & Subject-Wise formats)
  const handleImportFileUpload = (
    file: File,
    mode: 'subject' | 'consolidated',
    targetSubjectName: string,
    targetClassName: string
  ) => {
    setUploadError(null);
    if (!isCurrentExamEditable) {
      setUploadError(
        `Locked exam (${selectedExam}): Teachers can only import marks into the Live Exam (${liveExamId}).`
      );
      return;
    }
    if (userRole === 'teacher') {
      if (targetClassName === 'all' || !editableClassSections.some((c) => sectionsMatch(c, targetClassName))) {
        setUploadError('You can only import marks for classes assigned to your subject.');
        return;
      }
      if (
        mode === 'subject' &&
        !canUserEditSubjectInClass(targetClassName, targetSubjectName, 'teacher', teacherProfile)
      ) {
        setUploadError(`You are not mapped to edit ${targetSubjectName} in ${targetClassName}.`);
        return;
      }
    }

    const reader = new FileReader();

    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetNames = workbook.SheetNames;
        const sheetsAoa: Record<string, any[][]> = {};
        sheetNames.forEach((name) => {
          sheetsAoa[name] = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
            header: 1,
            defval: '',
          }) as any[][];
        });

        if (
          sheetNames.length === 0 ||
          sheetNames.every((name) => !sheetsAoa[name] || sheetsAoa[name].length === 0)
        ) {
          setUploadError('The uploaded file contains no readable student rows.');
          return;
        }

        const { parseImportedSpreadsheetRows } = await import('@/lib/excel-import');
        const importResult = parseImportedSpreadsheetRows({
          sheetNames,
          sheetsAoa,
          uploadMode: mode,
          uploadTargetSubject: targetSubjectName,
          currentStudents: students,
          baseExamConfig,
          selectedClass: targetClassName,
          getClassNumberForSection,
        });

        if (!importResult.success || importResult.importedCount === 0) {
          setUploadError(
            importResult.error || 'No matching student rows were found in the uploaded file.'
          );
          return;
        }

        const filteredResult = filterImportedStudentsForRole({
          previousStudents: students,
          candidateStudents: importResult.updatedStudents,
          role: userRole,
          teacherProfile,
        });

        if (filteredResult.appliedMarkUpdates === 0) {
          setUploadError(
            filteredResult.blockedUpdates > 0
              ? 'View-only restriction: none of the rows in this file are mapped to your editable subject and class.'
              : 'No mark changes were detected for your assigned class and subject.'
          );
          return;
        }

        pushUndoSnapshot(students);
        setStudents(filteredResult.students);
        syncStoresForExam(selectedExam, filteredResult.students);
        const importDeltas = buildDiffMarkDeltasForStudents({
          prevStudents: students,
          nextStudents: filteredResult.students,
          examId: selectedExam,
        });
        if (importDeltas.length > 0) {
          sendInstantMarkDeltas(importDeltas, filteredResult.students);
        }
        triggerAutoSync(filteredResult.students);
        setIsUploadModalOpen(false);
        showToast(
          mode === 'subject'
            ? `Successfully updated ${targetSubjectName} marks for ${importResult.importedCount} students`
            : `Successfully imported marks (${filteredResult.appliedMarkUpdates} updates applied)`
        );
      } catch (err: any) {
        setUploadError(`Failed to parse file: ${err.message || 'Invalid format'}`);
      }
    };

    reader.readAsBinaryString(file);
  };

  // PDF Single Download
  const handleDownloadPDF = async (templateOverride?: ReportCardTemplateConfig) => {
    if (!activeStudentResult) return;
    if (
      userRole === 'teacher' &&
      !isClassTeacherForSection(activeStudentResult.student.section, 'teacher', teacherProfile)
    ) {
      showToast('Full report card downloads are restricted to Admin or the Class Teacher.');
      return;
    }
    const effectiveTemplate =
      templateOverride &&
      typeof (templateOverride as ReportCardTemplateConfig).id === 'string'
        ? templateOverride
        : activeCustomTemplateForSelectedExam;
    setIsExporting(true);
    try {
      const { downloadSinglePDF } = await import('@/lib/fast-pdf');
      await downloadSinglePDF(
        { ...activeExamInfo, examName: currentExamConfig.name, examCode: selectedExam },
        activeStudentResult,
        effectiveTemplate,
        { allExamMarks: examMarksStore, examConfigs }
      );
      recordClientAuditEvent(
        'export.pdf',
        `Downloaded Report Card PDF for ${activeStudentResult.student.name} (${selectedExam})`,
        activeStudentResult.student.id
      );
      showToast(`Downloaded PDF for ${activeStudentResult.student.name}`);
    } catch {
      showToast('Failed to generate PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyParentShareSlip = async () => {
    if (!activeStudentResult) return;
    if (
      userRole === 'teacher' &&
      !isClassTeacherForSection(activeStudentResult.student.section, 'teacher', teacherProfile)
    ) {
      showToast('Parent result slips are restricted to Admin or the Class Teacher.');
      return;
    }
    const { buildParentShareSummaryText } = await import('@/lib/report-card-template');
    const summaryText = buildParentShareSummaryText({
      examId: selectedExam,
      examConfig: currentExamConfig,
      examInfo: activeExamInfo,
      result: activeStudentResult,
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(summaryText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = summaryText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`Copied Parent WhatsApp/SMS slip for ${activeStudentResult.student.name}!`);
    } catch {
      showToast('Unable to copy slip automatically. Please allow clipboard access.');
    }
  };

  const handleResizeStudentPhotoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const targetW = 180;
        const targetH = 220;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        const srcRatio = img.width / Math.max(1, img.height);
        const dstRatio = targetW / targetH;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / dstRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        setEditingStudent((prev) => (prev ? { ...prev, photoUrl: dataUrl } : prev));
        void uploadDataUrlImageToServer(
          dataUrl,
          'student-photo',
          `${editingStudent?.rollNo || 'student'}-photo.jpg`
        ).then((assetUrl) => {
          if (assetUrl && assetUrl !== dataUrl) {
            setEditingStudent((prev) =>
              prev && prev.photoUrl === dataUrl ? { ...prev, photoUrl: assetUrl } : prev
            );
          }
        });
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  // PDF Batch ZIP Download for current scope
  const handleDownloadClassZip = async (
    isAll8Classes: boolean = false,
    templateOverride?: ReportCardTemplateConfig
  ) => {
    if (userRole === 'teacher' && isAll8Classes) {
      showToast('School-wide ZIP export is restricted to Admin.');
      return;
    }
    const effectiveTemplate =
      templateOverride &&
      typeof (templateOverride as ReportCardTemplateConfig).id === 'string'
        ? templateOverride
        : activeCustomTemplateForSelectedExam;
    setIsExporting(true);
    try {
      const targetResults =
        userRole === 'teacher'
          ? computedResults.filter(
              (r) =>
                r.student.section === selectedClass &&
                isClassTeacherForSection(r.student.section, 'teacher', teacherProfile)
            )
          : isAll8Classes || selectedClass === 'all'
          ? computedResults
          : computedResults.filter((r) => r.student.section === selectedClass);

      if (targetResults.length === 0) {
        showToast('Full report card downloads are restricted to Admin or your Class Teacher division.');
        return;
      }

      const zipName =
        isAll8Classes && userRole === 'admin'
          ? `SVA_ReportCards_All_8_Classes_${selectedExam}_${targetResults.length}_Students`
          : `SVA_ReportCards_${selectedClass}_${selectedExam}_${targetResults.length}_Students`;

      const { downloadAllPDFsAsZip } = await import('@/lib/fast-pdf');
      await downloadAllPDFsAsZip(
        { ...activeExamInfo, examName: currentExamConfig.name, examCode: selectedExam },
        targetResults,
        zipName,
        effectiveTemplate,
        { allExamMarks: examMarksStore, examConfigs }
      );
      recordClientAuditEvent(
        'export.pdf',
        `Exported Report Cards ZIP (${targetResults.length} students, ${selectedExam})`,
        selectedExam
      );
      showToast(`Generated ZIP with ${targetResults.length} report cards`);
    } catch {
      showToast('Failed to create ZIP package. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  // Shared multi-page PDF batch compiler (lazy-loads fast-pdf engine on demand)
  const runBatchReportCardPdf = async (
    targetResults: ComputedStudentResult[],
    fileName: string,
    startMsg: string,
    doneMsg: string,
    templateOverride?: ReportCardTemplateConfig | null
  ) => {
    setIsExporting(true);
    showToast(startMsg);
    try {
      const [{ downloadAllReportCardsSinglePDF }] = await Promise.all([
        import('@/lib/fast-pdf'),
        new Promise((r) => setTimeout(r, 100)),
      ]);
      await downloadAllReportCardsSinglePDF(
        { ...activeExamInfo, examName: currentExamConfig.name, examCode: selectedExam },
        targetResults,
        fileName,
        templateOverride === undefined ? activeCustomTemplateForSelectedExam : templateOverride,
        { allExamMarks: examMarksStore, examConfigs }
      );
      recordClientAuditEvent(
        'export.pdf',
        `Exported Batch Report Cards PDF (${targetResults.length} students, ${selectedExam})`,
        selectedExam
      );
      showToast(doneMsg);
    } catch {
      showToast('Failed to generate batch PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const marksRowActionsRef = useRef<MarksRowActions>(null!);
  marksRowActionsRef.current = {
    cellInputRefs,
    consolidatedCellRefs,
    replaceOnNextKeyRef,
    isSelectingRef,
    isShiftSelectingRef,
    selectRow: (studentId, rowIdx, defaultColKey) => {
      setSelectedStudentId(studentId);
      if (rowIdx !== undefined && defaultColKey) {
        setFocusedCell((prev) => ({
          rowIdx,
          colKey: prev?.colKey || defaultColKey,
        }));
      }
    },
    openReportCard: (studentId) => {
      if (isSpecialistTeacher) return;
      setSelectedStudentId(studentId);
      setActiveTab('reportcards', { studentId });
    },
    openEditStudent: (student) => {
      setSelectedStudentId(student.id);
      setEditingStudent(student);
    },
    openInternalModal: (student, subjectName) => {
      setInternalModalData({ student, subjectName });
    },
    onRowContextMenu: (e, student) => handleRowContextMenu(e, student),
    onCellFocus: (rowIdx, colIdx, colKey, studentId, isInsideActiveRange) => {
      replaceOnNextKeyRef.current = true;
      setIsCellEditing(false);
      setFocusedCell({ rowIdx, colKey });
      setSelectedStudentId(studentId);
      if (
        !isSelectingRef.current &&
        !isSelecting &&
        !isShiftSelectingRef.current &&
        !isInsideActiveRange
      ) {
        setSelectedRange({
          start: { rowIdx, colIdx },
          end: { rowIdx, colIdx },
        });
      }
      isShiftSelectingRef.current = false;
    },
    onCellMouseDown: (e, rowIdx, colIdx, colKey, studentId, isInsideActiveRange, focusInputKey) => {
      if (e.button !== 0) return;
      replaceOnNextKeyRef.current = true;
      setIsCellEditing(false);
      if (e.shiftKey) {
        isShiftSelectingRef.current = true;
        setSelectedRange((prev) => {
          const start = prev ? prev.start : { rowIdx, colIdx };
          return { start, end: { rowIdx, colIdx } };
        });
      } else {
        if (!isInsideActiveRange) {
          isSelectingRef.current = true;
          setIsSelecting(true);
          setSelectedRange({
            start: { rowIdx, colIdx },
            end: { rowIdx, colIdx },
          });
          setFocusedCell({ rowIdx, colKey });
          setSelectedStudentId(studentId);
        } else if (focusInputKey) {
          setFocusedCell({ rowIdx, colKey });
          setSelectedStudentId(studentId);
        }
      }
      if (focusInputKey) {
        const targetInput = cellInputRefs.current[focusInputKey];
        if (targetInput) {
          targetInput.focus();
        }
      }
    },
    onCellMouseEnter: (rowIdx, colIdx) => {
      if (isSelectingRef.current || isSelecting) {
        setSelectedRange((prev) =>
          prev
            ? { start: prev.start, end: { rowIdx, colIdx } }
            : { start: { rowIdx, colIdx }, end: { rowIdx, colIdx } }
        );
      }
    },
    onCellMouseUp: () => {
      isSelectingRef.current = false;
      setIsSelecting(false);
    },
    onCellDoubleClickStartEdit: () => {
      replaceOnNextKeyRef.current = false;
      setIsCellEditing(true);
    },
    onBlurFlush: () => {
      flushBufferedMarkDeltas();
    },
    onMarkChange: (studentId, subjectName, nextVal, targetExamId) => {
      handleMarkChange(studentId, subjectName, nextVal, true, targetExamId);
    },
    onInternalCellChange: (studentId, subjectName, fieldKey, nextVal, recordUndo, targetExamId) => {
      handleInternalCellChange(studentId, subjectName, fieldKey, nextVal, recordUndo ?? true, targetExamId);
    },
    onSummaryKeyDown: (e, rowIdx, colKey, studentId, isLocked) => {
      handleCellKeyDown(e, rowIdx, colKey, studentId, isLocked);
    },
    onInternalKeyDown: (e, rowIdx, colField, studentId, isLocked) => {
      handleInternalKeyDown(e, rowIdx, colField, internalFieldKeys, studentId, isLocked);
    },
    onPaste: (e, rowIdx, colKey) => {
      handlePaste(e, rowIdx, colKey);
    },
    onConsolidatedFocus: (studentId, el) => {
      setSelectedStudentId(studentId);
      ensureCellVisible(el);
    },
    onConsolidatedKeyDown: (e, rowIdx, flatColIdx, isCellLocked) => {
      const totalColsCount = consolidatedMarksStructure.editableCols.length;
      const focusConsolidated = (r: number, c: number) => {
        flushBufferedMarkDeltas();
        const tryFocus = () => {
          const targetInput = consolidatedCellRefs.current[`${r}-${c}`];
          if (targetInput) {
            targetInput.focus({ preventScroll: true });
            targetInput.select();
            ensureCellVisible(targetInput);
            if (paginatedStudents[r]) {
              setSelectedStudentId(paginatedStudents[r].id);
            }
            return true;
          }
          return false;
        };
        if (!tryFocus() && marksVirtualizer.isVirtualized) {
          marksVirtualizer.scrollToIndex(r);
          window.requestAnimationFrame(() => {
            tryFocus();
          });
        }
      };

      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        const nextRow =
          e.key === 'Enter' && e.shiftKey
            ? Math.max(0, rowIdx - 1)
            : Math.min(paginatedStudents.length - 1, rowIdx + 1);
        focusConsolidated(nextRow, flatColIdx);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusConsolidated(Math.max(0, rowIdx - 1), flatColIdx);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) {
          if (flatColIdx > 0) {
            focusConsolidated(rowIdx, flatColIdx - 1);
          } else if (rowIdx > 0 && totalColsCount > 0) {
            focusConsolidated(rowIdx - 1, totalColsCount - 1);
          }
        } else {
          if (flatColIdx < totalColsCount - 1) {
            focusConsolidated(rowIdx, flatColIdx + 1);
          } else if (rowIdx < paginatedStudents.length - 1) {
            focusConsolidated(rowIdx + 1, 0);
          }
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        const cursorAtEnd =
          e.currentTarget.selectionStart === e.currentTarget.value.length &&
          e.currentTarget.selectionEnd === e.currentTarget.value.length;
        if (cursorAtEnd && flatColIdx < totalColsCount - 1) {
          e.preventDefault();
          focusConsolidated(rowIdx, flatColIdx + 1);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        const cursorAtStart =
          e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0;
        if (cursorAtStart && flatColIdx > 0) {
          e.preventDefault();
          focusConsolidated(rowIdx, flatColIdx - 1);
        }
        return;
      }
      if (
        isCellLocked &&
        ((e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) ||
          e.key === 'Backspace' ||
          e.key === 'Delete')
      ) {
        e.preventDefault();
        return;
      }
    },
    onConsolidatedPaste: (e, rowIdx, flatColIdx, isCellLocked) => {
      if (!isCurrentExamEditable) {
        e.preventDefault();
        showToast(
          `Locked exam (${selectedExam}): Teachers can only paste marks into the Live Exam (${liveExamId}).`
        );
        return;
      }
      const clip = e.clipboardData.getData('text');
      if (!clip || (!clip.includes('\t') && !clip.includes('\n'))) {
        if (isCellLocked) {
          e.preventDefault();
          showToast('View-only cell: you can only edit your mapped subject.');
        }
        return;
      }
      e.preventDefault();
      const rowsData = clip.split(/\r?\n/).filter((r) => r.length > 0);
      const editableCols = consolidatedMarksStructure.editableCols;
      const currentRoster = studentsRef.current;
      const updatedRoster = [...currentRoster];
      let pastedCellCount = 0;
      let blockedCellCount = 0;
      const deltas: MarkDeltaItem[] = [];
      rowsData.forEach((rowStr, rOff) => {
        const targetStu = paginatedStudents[rowIdx + rOff];
        if (!targetStu) return;
        const stIdx = updatedRoster.findIndex((s) => s.id === targetStu.id);
        if (stIdx === -1) return;
        const nextStu = {
          ...updatedRoster[stIdx],
          marks: { ...updatedRoster[stIdx].marks },
          breakdowns: { ...(updatedRoster[stIdx].breakdowns || {}) },
        };
        const cells = rowStr.split('\t');
        let rowModified = false;
        const touchedMultiSubjects = new Set<string>();
        cells.forEach((cellVal, cOff) => {
          const colDef = editableCols[flatColIdx + cOff];
          if (!colDef) return;
          if (!canUserEditSubjectInClass(nextStu.section, colDef.subjectName, userRole, teacherProfile)) {
            blockedCellCount++;
            return;
          }
          const trimmed = cellVal.trim();
          let parsedVal: number | 'AB' | null = null;
          if (trimmed.toUpperCase() === 'AB' || trimmed.toUpperCase() === 'A') {
            parsedVal = 'AB';
          } else if (trimmed !== '') {
            const num = parseFloat(trimmed);
            if (!isNaN(num)) {
              parsedVal = Math.min(colDef.maxMarks, Math.max(0, Math.round(num * 100) / 100));
            }
          }
          if (colDef.isMulti) {
            const prevBd =
              nextStu.breakdowns[colDef.subjectName] ||
              generateDefaultBreakdown(
                nextStu.marks[colDef.subjectName],
                colDef.subjectName,
                nextStu.section
              );
            const nextBd: SubjectBreakdown = {
              ...prevBd,
              [colDef.compKey]: parsedVal,
            };
            const subCfg = getEffectiveExamConfigForClass(
              baseExamConfig,
              nextStu.section,
              classes
            ).subjects.find((sub) => sub.name === colDef.subjectName);
            const computedTotal = computeSubjectTotalFromBreakdown(
              colDef.subjectName,
              nextStu.section,
              nextBd,
              subCfg?.components
            );
            nextStu.marks[colDef.subjectName] = computedTotal;
            const hasAnyBd = Object.values(nextBd).some(
              (v) => v !== null && v !== undefined && v !== ('' as unknown)
            );
            if (computedTotal === null && !hasAnyBd) {
              delete nextStu.breakdowns[colDef.subjectName];
            } else {
              nextStu.breakdowns[colDef.subjectName] = nextBd;
            }
            touchedMultiSubjects.add(colDef.subjectName);
          } else {
            nextStu.marks[colDef.subjectName] = parsedVal;
            const subCfg = getEffectiveExamConfigForClass(
              baseExamConfig,
              nextStu.section,
              classes
            ).subjects.find((sub) => sub.name === colDef.subjectName);
            const syncedBd = syncBreakdownWithTotal(
              parsedVal,
              colDef.subjectName,
              nextStu.section,
              subCfg?.components,
              nextStu.breakdowns[colDef.subjectName]
            );
            if (syncedBd) {
              nextStu.breakdowns[colDef.subjectName] = syncedBd;
            } else {
              delete nextStu.breakdowns[colDef.subjectName];
            }
            deltas.push({
              kind: 'subject_mark',
              studentId: nextStu.id,
              examId: selectedExam,
              subject: colDef.subjectName,
              value: parsedVal,
              breakdown: syncedBd,
            });
          }
          rowModified = true;
          pastedCellCount++;
        });
        touchedMultiSubjects.forEach((subName) => {
          deltas.push({
            kind: 'internal_breakdown',
            studentId: nextStu.id,
            examId: selectedExam,
            subject: subName,
            breakdown: nextStu.breakdowns[subName] || {},
            total: nextStu.marks[subName] ?? null,
          });
        });
        if (rowModified) {
          updatedRoster[stIdx] = nextStu;
        }
      });
      if (pastedCellCount === 0) {
        if (blockedCellCount > 0) {
          showToast('View-only cells cannot be edited.');
        }
        return;
      }
      pushUndoSnapshot(currentRoster);
      studentsRef.current = updatedRoster;
      setStudents(updatedRoster);
      syncStoresForExam(selectedExam, updatedRoster);
      if (deltas.length > 0) {
        sendInstantMarkDeltas(deltas, updatedRoster);
      }
      triggerAutoSync(updatedRoster);
      showToast(
        blockedCellCount > 0
          ? `Pasted ${pastedCellCount} editable cell${pastedCellCount > 1 ? 's' : ''} (${blockedCellCount} view-only cell${blockedCellCount > 1 ? 's' : ''} skipped)`
          : `Pasted ${rowsData.length} row${rowsData.length > 1 ? 's' : ''} of marks`
      );
    },
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 font-sans flex flex-col">
      {/* Toast Notification — lifted cleanly above mobile bottom navigation */}
      {quickToast && (
        <div className="fixed bottom-[74px] md:bottom-6 inset-x-3 sm:inset-x-auto sm:right-6 z-[80] bg-slate-900/95 backdrop-blur-md text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-[0_10px_30px_rgba(15,23,42,0.22)] flex items-center gap-2 border border-white/10 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{quickToast}</span>
        </div>
      )}

      {/* TOP BAR: Single-row crisp header (responsive wordmark: full on mobile/xl, compact SVA on md-lg tablet so it never crushes) */}
      <header className="bg-white/95 backdrop-blur-xs border-b border-slate-200/75 sticky top-0 z-40 h-12 md:h-14 px-3.5 md:px-5 lg:px-6 flex items-center no-print">
        <div className="max-w-[1440px] mx-auto w-full flex items-center justify-between gap-2 lg:gap-3">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <Image
              src={SCHOOL_LOGO_SRC}
              alt="Saraswati Vidya Academy Crest"
              width={28}
              height={28}
              referrerPolicy="no-referrer"
              className="w-7 h-7 object-contain shrink-0"
              priority
            />
            <span className="inline md:hidden xl:inline text-[14px] xl:text-[15px] font-bold text-slate-900 tracking-[-0.02em] whitespace-nowrap">
              Saraswati Vidya Academy
            </span>
            <span className="hidden md:inline xl:hidden text-[14px] font-bold text-slate-900 tracking-[-0.02em] whitespace-nowrap">
              SVA
            </span>
          </div>

          {/* Zone 2: Desktop Centered Workspace Switcher (Dedicated Page Routes) */}
          <nav
            aria-label="Primary workspace navigation"
            className="hidden md:flex items-center gap-0.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/70 text-xs font-medium overflow-x-auto no-scrollbar max-w-full"
          >
            {isSpecialistTeacher ? (
              <Link
                href="/remarks"
                onClick={flushBufferedMarkDeltas}
                aria-label="Page 3 Remarks"
                aria-current="page"
                className="px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)] focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1"
              >
                <MessageSquareText className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                <span>Page 3 Remarks</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/"
                  onClick={flushBufferedMarkDeltas}
                  aria-label="Marks Entry"
                  aria-current={effectiveActiveTab === 'spreadsheet' ? 'page' : undefined}
                  className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                    effectiveActiveTab === 'spreadsheet'
                      ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <FileSpreadsheet
                    className={`w-3.5 h-3.5 shrink-0 ${
                      effectiveActiveTab === 'spreadsheet' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>Marks Entry</span>
                </Link>
                {canAccessClassTab && (
                  <Link
                    href="/class"
                    onClick={flushBufferedMarkDeltas}
                    aria-label="Class"
                    aria-current={effectiveActiveTab === 'class' ? 'page' : undefined}
                    className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                      effectiveActiveTab === 'class'
                        ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Users
                      className={`w-3.5 h-3.5 shrink-0 ${
                        effectiveActiveTab === 'class' ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span>Class</span>
                  </Link>
                )}
                <Link
                  href="/remarks"
                  onClick={flushBufferedMarkDeltas}
                  aria-label="Remarks Entry"
                  aria-current={effectiveActiveTab === 'remarks' ? 'page' : undefined}
                  className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                    effectiveActiveTab === 'remarks'
                      ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <MessageSquareText
                    className={`w-3.5 h-3.5 shrink-0 ${
                      effectiveActiveTab === 'remarks' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>Remarks</span>
                </Link>
                <Link
                  href="/analytics"
                  onClick={flushBufferedMarkDeltas}
                  aria-label="Class Analytics"
                  aria-current={effectiveActiveTab === 'analytics' ? 'page' : undefined}
                  className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                    effectiveActiveTab === 'analytics'
                      ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <BarChart3
                    className={`w-3.5 h-3.5 shrink-0 ${
                      effectiveActiveTab === 'analytics' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>Analytics</span>
                </Link>
                <Link
                  href="/report-cards"
                  onClick={flushBufferedMarkDeltas}
                  aria-label="Report Cards"
                  aria-current={effectiveActiveTab === 'reportcards' ? 'page' : undefined}
                  className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                    effectiveActiveTab === 'reportcards'
                      ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <FileText
                    className={`w-3.5 h-3.5 shrink-0 ${
                      effectiveActiveTab === 'reportcards' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>Report Cards</span>
                </Link>
                <Link
                  href="/export"
                  onClick={flushBufferedMarkDeltas}
                  aria-label="Export Marks"
                  aria-current={effectiveActiveTab === 'export' ? 'page' : undefined}
                  className={`px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1 ${
                    effectiveActiveTab === 'export'
                      ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Download
                    className={`w-3.5 h-3.5 shrink-0 ${
                      effectiveActiveTab === 'export' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>Export</span>
                </Link>
                {userRole === 'admin' && (
                  <>
                    <Link
                      href={`/designer?exam=${encodeURIComponent(selectedExam)}`}
                      prefetch={false}
                      onClick={flushBufferedMarkDeltas}
                      aria-label="Report Card Designer"
                      className="px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1"
                    >
                      <Paintbrush className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      <span>Designer</span>
                    </Link>
                    <Link
                      href="/settings"
                      prefetch={false}
                      onClick={flushBufferedMarkDeltas}
                      aria-label="Settings"
                      className="px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1"
                    >
                      <Settings className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      <span>Settings</span>
                    </Link>
                  </>
                )}
              </>
            )}
          </nav>

          {/* Zone 3: User Identity, PWA Install & Sign Out */}
          {onLogout && (
            <div className="flex items-center gap-2 md:gap-2.5 shrink-0">
              <PWAInstallButton />
              <span
                data-testid="header-user-badge"
                title={
                  userRole === 'admin'
                    ? 'Signed in as Admin'
                    : isSpecialistTeacher
                    ? `${teacherProfile?.name || username || 'Specialist'} · ${
                        teacherProfile?.assignedSubject || 'Page 3 Co-Scholastic'
                      }`
                    : `${teacherProfile?.name || username || 'Teacher'}${
                        teacherProfile?.assignedSubject
                          ? ` · ${teacherProfile.assignedSubject}`
                          : ''
                      }`
                }
                className="inline md:hidden lg:inline text-xs font-medium text-slate-500 truncate max-w-[100px] sm:max-w-[180px] select-none"
              >
                {userRole === 'admin'
                  ? 'Admin'
                  : isSpecialistTeacher
                  ? `${teacherProfile?.name || username || 'Specialist'} · ${
                      teacherProfile?.assignedSubject || 'Page 3 Specialist'
                    }`
                  : `${teacherProfile?.name || username || 'Teacher'}${
                      teacherProfile?.assignedSubject
                        ? ` · ${teacherProfile.assignedSubject}`
                        : ''
                    }`}
              </span>
              <button
                type="button"
                data-testid="header-logout-btn"
                onClick={async () => {
                  try {
                    await Promise.race([
                      flushPendingBackendSaves(),
                      new Promise<void>((resolve) => setTimeout(resolve, 6000)),
                    ]);
                  } catch {}
                  onLogout();
                }}
                aria-label="Sign Out"
                title="Sign out and switch account"
                className="h-9 md:h-8 px-2.5 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/85 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="hidden lg:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* MAIN VIEWPORT */}
      <main className="max-w-[1440px] mx-auto w-full min-w-0 px-3 sm:px-6 md:px-8 pt-3.5 sm:pt-5 pb-24 md:pb-8 flex-1 flex flex-col">
        {!isStorageReady ? (
          <div
            data-testid="erp-hydrating-loader"
            className="flex-1 flex flex-col items-center justify-center py-20 px-4 text-center"
          >
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_2px_12px_rgba(15,23,42,0.04)] px-6 py-8 max-w-sm w-full flex flex-col items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center">
                <RefreshCw className="w-5 h-5 text-slate-700 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Syncing Latest School Records
                </p>
                <p className="text-xs text-slate-500">
                  Loading assigned classes, marks, and remarks...
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
        <ExamSafetyBanners
          isOffline={isOffline}
          unsavedChangesCount={unsavedChangesCount}
          queuedDeltas={queuedOfflineDeltas}
          studentLookup={
            queuedOfflineDeltas.length > 0
              ? new Map(
                  students.map((s) => [
                    s.id,
                    { name: s.name, rollNo: s.rollNo, section: s.section },
                  ])
                )
              : undefined
          }
          isRetryingSaves={isRetryingSaves}
          onRetrySaves={() => {
            void retryPendingSaves(false);
          }}
          onDiscardQueuedDeltas={handleDiscardQueuedDeltas}
          showDailyBackupReminder={userRole === 'admin' && showBackupReminder}
          lastBackupDate={lastBackupDate}
          isDownloadingFullBackup={isDownloadingFullBackup}
          isDownloadingExcelBackup={isDownloadingExcelBackup}
          onDownloadFullBackup={() => {
            void handleQuickFullBackupDownload();
          }}
          onDownloadExcelBackup={() => {
            void handleQuickExcelBackupDownload();
          }}
          onDismissBackupReminder={handleDismissBackupReminder}
        />
        {/* ========================================================
            VIEW 1: MARKS SPREADSHEET (Canva / Figma Studio Grid)
           ======================================================== */}
        {effectiveActiveTab === 'spreadsheet' && (
          <AppSelfHealingBoundary scope="tab-spreadsheet" moduleLabel="Student Marks" inline>
            <MarksEntryTabPanel
              userRole={userRole}
              teacherProfile={teacherProfile}
              isCurrentExamEditable={isCurrentExamEditable}
              isClassTeacherOfSelectedClass={isClassTeacherOfSelectedClass}
              selectedClass={selectedClass}
              selectedExam={selectedExam}
              liveExamId={liveExamId}
              selectedSubject={selectedSubject}
              searchQuery={searchQuery}
              studentsTotalCount={students.length}
              classes={classes}
              visibleClassSections={visibleClassSections}
              classCounts={classCounts}
              examConfigs={examConfigs}
              visibleExamConfigs={visibleExamConfigs}
              activeSubjects={activeSubjects}
              displayedSubjects={displayedSubjects}
              editableSubjectsInSelectedClass={editableSubjectsInSelectedClass}
              activeSubConfig={activeSubConfig}
              internalFields={internalFields}
              consolidatedMarksStructure={consolidatedMarksStructure}
              showOverallColumns={showOverallColumns}
              processedStudents={processedStudents}
              paginatedStudents={paginatedStudents}
              computedResults={computedResults}
              computedResultsMap={computedResultsMap}
              selectedStudentId={selectedStudentId}
              focusedCell={focusedCell}
              normalizedRange={normalizedRange}
              rangeStats={rangeStats}
              summaryStats={summaryStats}
              marksVirtualizer={marksVirtualizer}
              isHeaderDragging={isHeaderDragging}
              pageSize={pageSize}
              currentPage={currentPage}
              totalPages={totalPages}
              editedMarkCellsMap={editedMarkCellsMap}
              editedMarkBySubjectStudentMap={editedMarkBySubjectStudentMap}
              marksScrollContainerRef={marksScrollContainerRef}
              marksRowActionsRef={marksRowActionsRef}
              getClassGradeLabel={getClassGradeLabel}
              getSubjectHeaderLabel={getSubjectHeaderLabel}
              getTeacherVisibleSubjectsForExamAndSection={getTeacherVisibleSubjectsForExamAndSection}
              onOpenImportModal={() => {
                setUploadError(null);
                setIsUploadModalOpen(true);
              }}
              onSelectClass={(val) => {
                if (!isStorageReadyRef.current) {
                  userPickedClassBeforeReadyRef.current = val;
                }
                startTransition(() => {
                  setSelectedClass(val);
                  setExportClass(val);
                  setCurrentPage(1);
                });
              }}
              onSelectExam={handleExamChange}
              onSelectSubject={(val) => {
                setSelectedSubject(val);
                setSelectedRange(null);
                setIsSelecting(false);
                if (val !== 'all' && val !== 'consolidated') {
                  setInternalActiveSubject(val);
                }
              }}
              onSearchChange={setSearchQuery}
              onToggleSort={toggleSort}
              onHeaderDragStart={handleHeaderDragStart}
              onSetPageSize={setPageSize}
              onSetCurrentPage={setCurrentPage}
              onClearSelection={() => {
                setSelectedRange(null);
                setFocusedCell(null);
              }}
            />
          </AppSelfHealingBoundary>
        )}

      {/* SPREADSHEET RIGHT-CLICK CONTEXT MENU */}
      {contextMenu && (() => {
        const res = computedResultsMap.get(contextMenu.student.id);
        const canSeeFullReportInContext =
          userRole === 'admin' ||
          isClassTeacherForSection(
            contextMenu.student.section,
            'teacher',
            teacherProfile
          );
        const editableMultiSubjectsInContext = activeSubjects.filter(
          (s) =>
            s.components &&
            s.components.length > 1 &&
            canUserEditSubjectInClass(
              contextMenu.student.section,
              s.name,
              userRole,
              teacherProfile
            )
        );
        return (
          <div
            ref={contextMenuRef}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed z-50 w-64 bg-white border border-slate-200/90 rounded-xl shadow-2xl p-1.5 text-xs text-slate-800 select-none animate-in fade-in zoom-in-95 duration-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Context Menu Header */}
            <div className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-100 mb-1">
              <div className="font-bold text-slate-900 truncate text-[13px]">
                {contextMenu.student.name}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono mt-0.5">
                <span>Roll {contextMenu.student.rollNo}</span>
                <span>·</span>
                <span className="font-medium text-slate-700">{contextMenu.student.section}</span>
                {canSeeFullReportInContext && res?.rank && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-700 font-semibold">Rank #{res.rank}</span>
                  </>
                )}
              </div>
              {canSeeFullReportInContext && res && (
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                  Total {res.totalObtained}/{res.totalMax} ({res.percentage.toFixed(2)}%) · {res.status}
                </div>
              )}
            </div>

            {/* Menu Actions */}
            <div className="flex flex-col gap-0.5">
              {/* Range Actions if multi-cell selection active */}
              {normalizedRange && normalizedRange.cellCount > 1 && (
                <>
                  <button
                    onClick={() => {
                      copySelectedRange();
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer text-left group"
                  >
                    <div className="flex items-center gap-2">
                      <Copy className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="font-semibold">Copy Range ({normalizedRange.cellCount} cells)</span>
                    </div>
                    <span className="text-[10px] text-blue-500 font-mono">⌘C</span>
                  </button>

                  {isCurrentExamEditable &&
                    (userRole === 'admin' || editableSubjectsInSelectedClass.length > 0) && (
                      <button
                        onClick={() => {
                          clearSelectedRange();
                          setContextMenu(null);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer text-left group"
                      >
                        <div className="flex items-center gap-2">
                          <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span className="font-semibold">Delete Range ({normalizedRange.cellCount} cells)</span>
                        </div>
                        <span className="text-[10px] text-rose-500 font-mono">Del</span>
                      </button>
                    )}
                  <div className="h-px bg-slate-100 my-1" />
                </>
              )}

              {canSeeFullReportInContext && (
                <button
                  onClick={() => {
                    setSelectedStudentId(contextMenu.student.id);
                    setActiveTab('reportcards');
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="font-medium">View Report Card</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">Enter</span>
                </button>
              )}

              {userRole === 'admin' && (
                <button
                  onClick={() => {
                    setSelectedStudentId(contextMenu.student.id);
                    setEditingStudent(contextMenu.student);
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Edit2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Edit Student Details</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">E</span>
                </button>
              )}

              {isCurrentExamEditable && editableMultiSubjectsInContext.length > 0 && (
                <button
                  onClick={() => {
                    const targetSubName =
                      focusedCell &&
                      editableMultiSubjectsInContext.some((s) => s.name === focusedCell.colKey)
                        ? focusedCell.colKey
                        : editableMultiSubjectsInContext[0]?.name || 'English';
                    setInternalModalData({
                      student: contextMenu.student,
                      subjectName: targetSubName,
                    });
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Award className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Edit Assessment Breakdown</span>
                  </div>
                </button>
              )}

              <button
                onClick={() => handleCopyStudentSummary(contextMenu.student)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
              >
                <div className="flex items-center gap-2">
                  <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Copy Student Summary</span>
                </div>
              </button>

              {canSeeFullReportInContext && (
                <button
                  onClick={() => {
                    setSelectedStudentId(contextMenu.student.id);
                    setActiveTab('reportcards');
                    setContextMenu(null);
                    setTimeout(() => {
                      window.print();
                    }, 400);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Print Report Card</span>
                  </div>
                </button>
              )}

              {selectedClass !== contextMenu.student.section && (
                <button
                  onClick={() => {
                    setSelectedClass(contextMenu.student.section);
                    setContextMenu(null);
                    showToast(`Filtered to ${contextMenu.student.section} Division`);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Filter: {contextMenu.student.section}</span>
                  </div>
                </button>
              )}

              {userRole === 'admin' && (
                <>
                  <div className="h-px bg-slate-100 my-1" />

                  <button
                    onClick={() => {
                      const stu = contextMenu.student;
                      setContextMenu(null);
                      handleDeleteStudent(stu.id, stu.name);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer text-left group"
                  >
                    <div className="flex items-center gap-2">
                      <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-medium">Remove Student</span>
                    </div>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

        {/* ========================================================
            VIEW 1B: TEACHER REMARKS ENTRY LEDGER (Subject & Class Teacher)
           ======================================================== */}
        {effectiveActiveTab === 'remarks' && (
          <AppSelfHealingBoundary
            scope="tab-remarks"
            moduleLabel={isSpecialistTeacher ? 'Page 3 Co-Scholastic Remarks' : 'Teacher Remarks'}
            inline
            onSwitchSafeView={() => setActiveTab(isSpecialistTeacher ? 'remarks' : 'spreadsheet')}
          >
            <RemarksTabPanel
              userRole={userRole}
              teacherProfile={teacherProfile}
              isSpecialistTeacher={isSpecialistTeacher}
              isCurrentExamEditable={isCurrentCoScholasticExamEditable}
              selectedExam={selectedExam}
              liveExamId={liveExamId}
              liveCoScholasticExamIds={liveCoScholasticExamIds}
              examConfigs={examConfigs}
              visibleExamConfigs={visibleExamConfigs}
              selectedClass={selectedClass}
              visibleClassSections={visibleClassSections}
              classCounts={classCounts}
              classes={classes}
              studentsTotalCount={students.length}
              selectedRemarkScope={selectedRemarkScope}
              isClassTeacherOfSelectedClass={isClassTeacherOfSelectedClass}
              activeSubjects={activeSubjects}
              editableSubjectsInSelectedClass={editableSubjectsInSelectedClass}
              searchQuery={searchQuery}
              processedStudents={processedStudents}
              paginatedStudents={paginatedStudents}
              computedResults={computedResults}
              computedResultsMap={computedResultsMap}
              selectedStudentId={selectedStudentId}
              pageSize={pageSize}
              currentPage={currentPage}
              totalPages={totalPages}
              isHeaderDragging={isHeaderDragging}
              isRemarkPresetsModalOpen={isRemarkPresetsModalOpen}
              customRemarkPresets={customRemarkPresets}
              remarksScrollContainerRef={remarksScrollContainerRef}
              remarkInputRefs={remarkInputRefs}
              getClassGradeLabel={getClassGradeLabel}
              getTeacherVisibleSubjectsForExamAndSection={getTeacherVisibleSubjectsForExamAndSection}
              onSelectClass={(val) => {
                if (!isStorageReadyRef.current) {
                  userPickedClassBeforeReadyRef.current = val;
                }
                setSelectedClass(val);
                setExportClass(val);
                setCurrentPage(1);
              }}
              onSelectExam={handleExamChange}
              onSelectRemarkScope={setSelectedRemarkScope}
              onSearchChange={setSearchQuery}
              onToggleSort={toggleSort}
              onHeaderDragStart={handleHeaderDragStart}
              onSelectStudent={setSelectedStudentId}
              onOpenReportCard={(studentId) => {
                if (isSpecialistTeacher) return;
                setSelectedStudentId(studentId);
                setActiveTab('reportcards', { studentId });
              }}
              onEnsureCellVisible={ensureCellVisible}
              onCommitRemarkEdit={commitRemarkEdit}
              onCommitCoScholasticEdit={commitCoScholasticEdit}
              onSetRemarkPresetsModalOpen={setIsRemarkPresetsModalOpen}
              onSaveRemarkPreset={handleSaveRemarkPreset}
              onDeleteRemarkPreset={handleDeleteRemarkPreset}
              onSetPageSize={setPageSize}
              onSetCurrentPage={setCurrentPage}
            />
          </AppSelfHealingBoundary>
        )}

        {/* ========================================================
            VIEW 2: REPORT CARD GENERATION (Official Luxury Certificate)
           ======================================================== */}
        {effectiveActiveTab === 'reportcards' && (
          <AppSelfHealingBoundary
            scope="tab-reportcards"
            moduleLabel="Report Cards"
            inline
            onSwitchSafeView={() => setActiveTab('spreadsheet')}
          >
            <ReportCardsTabPanel
              schoolLogoSrc={SCHOOL_LOGO_SRC}
              schoolExamInfo={activeExamInfo}
              userRole={userRole}
              teacherProfile={teacherProfile}
              selectedExam={selectedExam}
              liveExamId={liveExamId}
              selectedClass={selectedClass}
              selectedStudentId={selectedStudentId}
              searchQuery={searchQuery}
              reportZoom={reportZoom}
              isExporting={isExporting}
              isBatchPrintingMainView={isBatchPrintingMainView}
              canViewFullReportCards={canViewFullReportCards}
              activeSubjectRemarksOn={activeSubjectRemarksOn}
              activeClassTeacherRemarksOn={activeClassTeacherRemarksOn}
              activeCustomTemplateForSelectedExam={activeCustomTemplateForSelectedExam}
              currentExamConfig={currentExamConfig}
              examConfigs={examConfigs}
              visibleExamConfigs={visibleExamConfigs}
              visibleClassSections={visibleClassSections}
              classCounts={classCounts}
              classes={classes}
              studentsTotalCount={students.length}
              activeSubjects={activeSubjects}
              processedStudents={processedStudents}
              computedResults={computedResults}
              computedResultsMap={computedResultsMap}
              batchPrintMainResults={batchPrintMainResults}
              activeStudentResult={activeStudentResult}
              currentStudentIndex={currentStudentIndex}
              examMarksStore={examMarksStore}
              getClassGradeLabel={getClassGradeLabel}
              getTeacherVisibleSubjectsForExamAndSection={getTeacherVisibleSubjectsForExamAndSection}
              canManageSectionRoster={canManageSectionRoster}
              onSelectExam={handleExamChange}
              onSelectClass={(val) => {
                if (!isStorageReadyRef.current) {
                  userPickedClassBeforeReadyRef.current = val;
                }
                startTransition(() => {
                  setSelectedClass(val);
                  setExportClass(val);
                  setCurrentPage(1);
                });
              }}
              onSelectStudent={setSelectedStudentId}
              onSearchChange={setSearchQuery}
              onSetReportZoom={setReportZoom}
              onPrevStudent={handlePrevStudent}
              onNextStudent={handleNextStudent}
              onEditStudent={setEditingStudent}
              onGoToSpreadsheet={() => setActiveTab('spreadsheet')}
              onGoToRemarks={handleOpenRemarksTab}
              onToggleReportCardRemarks={handleToggleReportCardRemarks}
              onResetCustomTemplateForExam={() => {
                setExamTemplateAssignments((prev) => {
                  const next = { ...prev };
                  delete next[selectedExam];
                  return next;
                });
                showToast(`Reverted ${selectedExam} to default SVA format.`);
              }}
              onRunBatchReportCardPdf={(targetResults, fileName, startMsg, doneMsg) => {
                void runBatchReportCardPdf(targetResults, fileName, startMsg, doneMsg);
              }}
              onDownloadCurrentPdf={handleDownloadPDF}
              onDownloadClassZip={handleDownloadClassZip}
              onBatchPrintMainViewWithWebFonts={() => {
                void handleBatchPrintMainViewWithWebFonts();
              }}
              onCopyParentShareSlip={handleCopyParentShareSlip}
              onGoToPage3InRemarks={handleOpenPage3InRemarks}
              showToast={showToast}
            />
          </AppSelfHealingBoundary>
        )}



        {/* ========================================================
            VIEW 4: EXPORT MARKS TAB
           ======================================================== */}
        {effectiveActiveTab === 'export' && (
          <AppSelfHealingBoundary
            scope="tab-export"
            moduleLabel="Export Marks"
            inline
            onSwitchSafeView={() => setActiveTab('spreadsheet')}
          >
            <ExportMarksTabPanel
              userRole={userRole}
              selectedExam={selectedExam}
              exportExam={exportExam}
              liveExamId={liveExamId}
              examConfigs={examConfigs}
              baseExamConfig={baseExamConfig}
              visibleExamConfigs={visibleExamConfigs}
              selectedClass={selectedClass}
              exportClass={exportClass}
              visibleClassSections={visibleClassSections}
              classes={classes}
              exportSubjectScope={exportSubjectScope}
              isClassTeacherOfSelectedClass={isClassTeacherOfSelectedClass}
              activeSubjects={activeSubjects}
              exportStudentsList={exportStudentsList}
              getClassGradeLabel={getClassGradeLabel}
              getClassNumberForSection={getClassNumberForSection}
              getTeacherVisibleSubjectsForExamAndSection={getTeacherVisibleSubjectsForExamAndSection}
              onExportExamChange={setExportExam}
              onExportClassChange={(val) => {
                if (!isStorageReadyRef.current) {
                  userPickedClassBeforeReadyRef.current = val;
                }
                setExportClass(val);
                setSelectedClass(val);
              }}
              onExportSubjectScopeChange={setExportSubjectScope}
              onSelectExam={handleExamChange}
              onDownloadExcel={handleCustomMatrixExport}
            />
          </AppSelfHealingBoundary>
        )}

        {/* ========================================================
            VIEW: CLASS ANALYTICS & PROGRESS COMPARISON
           ======================================================== */}
        {effectiveActiveTab === 'analytics' && (
          <AppSelfHealingBoundary
            scope="tab-analytics"
            moduleLabel="Class Analytics"
            inline
            onSwitchSafeView={() => setActiveTab('spreadsheet')}
          >
            <AnalyticsTabPanel
              userRole={userRole}
              teacherProfile={teacherProfile}
              selectedClass={selectedClass}
              selectedExam={selectedExam}
              classes={classes}
              visibleClassSections={visibleClassSections}
              classCounts={classCounts}
              students={students}
              examConfigs={examConfigs}
              visibleExamConfigs={visibleExamConfigs}
              examMarksStore={examMarksStore}
              examBreakdownsStore={examBreakdownsStore}
              isClassTeacherOfSelectedClass={isClassTeacherOfSelectedClass}
              allowedSubjectNamesForTeacher={
                userRole === 'teacher' && !isClassTeacherOfSelectedClass
                  ? editableSubjectsInSelectedClass.map((s) => s.name)
                  : null
              }
              getClassGradeLabel={getClassGradeLabel}
              onSelectClass={(val) => {
                if (!isStorageReadyRef.current) {
                  userPickedClassBeforeReadyRef.current = val;
                }
                setSelectedClass(val);
                setExportClass(val);
                setCurrentPage(1);
              }}
              onOpenStudentReportCard={(studentId, targetExId) => {
                if (targetExId && targetExId !== selectedExam) {
                  handleExamChange(targetExId);
                }
                setSelectedStudentId(studentId);
                setActiveTab('reportcards', { studentId });
              }}
              onOpenMarksEntry={() => setActiveTab('spreadsheet')}
            />
          </AppSelfHealingBoundary>
        )}

        {/* ========================================================
            VIEW: CLASS TEACHER STUDENT INFO SHEET (CLASS TAB)
           ======================================================== */}
        {canAccessClassTab && classTeacherClassDef && effectiveActiveTab === 'class' && (
          <AppSelfHealingBoundary
            scope="tab-class"
            moduleLabel="Class Roster"
            inline
            onSwitchSafeView={() => setActiveTab('spreadsheet')}
          >
          <div className="erp-view-enter w-full min-w-0 max-w-7xl mx-auto pb-20">
            <StudentInfoSheet
              classDef={classTeacherClassDef}
              classes={[classTeacherClassDef]}
              students={students.filter((s) =>
                sectionsMatch(s.section, classTeacherClassDef.section)
              )}
              onSwitchClass={() => {}}
              onClose={() => setActiveTab('spreadsheet')}
              hideBackButton
              lockClassSwitch
              onUpdateStudent={handleSheetUpdateStudent}
              onUpdateStudentsBatch={handleSheetUpdateStudentsBatch}
              onAddStudentsBatch={handleSheetAddStudentsBatch}
              onBulkImportStudents={handleSheetBulkImportStudents}
              onBulkUpdateAttendanceOutOf={handleSheetBulkUpdateAttendanceOutOf}
              onAddStudent={handleSheetAddStudent}
              onDeleteStudent={handleSheetDeleteStudent}
              onDataRefresh={handleSoftRefreshFromServer}
              showToast={showToast}
            />
          </div>
          </AppSelfHealingBoundary>
        )}

        {/* Settings now lives on its own dedicated route (/settings) */}
          </>
        )}
      </main>

      {/* EDIT STUDENT PARTICULAR DRAWER / MODAL */}
      {editingStudent && canManageSectionRoster(editingStudent.section) && (
        <EditStudentModal
          student={editingStudent}
          userRole={userRole}
          dynamicClassSections={dynamicClassSections}
          getClassGradeLabel={getClassGradeLabel}
          onChange={setEditingStudent}
          onResizePhotoUpload={handleResizeStudentPhotoUpload}
          onClose={() => setEditingStudent(null)}
          onSave={() => {
            pushUndoSnapshot(students);
            const updatedStudent: StudentReportRow = {
              ...editingStudent,
              class: getClassNumberForSection(editingStudent.section),
            };
            const updated = students.map((s) =>
              s.id === updatedStudent.id ? updatedStudent : s
            );
            setStudents(updated);
            syncStoresForExam(selectedExam, updated);
            sendInstantMarkDeltas(
              [{ kind: 'student_upsert', student: updatedStudent }],
              updated
            );
            triggerAutoSync(updated);
            setEditingStudent(null);
            showToast(`Updated details for ${updatedStudent.name}`);
          }}
        />
      )}

      {/* PASTE / EXCEL IMPORT MARKS MODAL */}
      {isUploadModalOpen && (
        <ImportMarksModal
          key={`${userRole}-${selectedClass}-${selectedSubject}`}
          isOpen={isUploadModalOpen}
          onClose={() => setIsUploadModalOpen(false)}
          selectedExam={selectedExam}
          initialClass={selectedClass}
          initialSubject={selectedSubject}
          classSections={editableClassSections}
          classCounts={classCounts}
          getClassGradeLabel={getClassGradeLabel}
          getClassNumberForSection={getClassNumberForSection}
          activeSubjects={editableSubjectsInSelectedClass}
          students={students}
          baseExamConfig={baseExamConfig}
          allowAllClasses={userRole === 'admin'}
          allowAllSubjects={userRole === 'admin' || editableSubjectsInSelectedClass.length > 1}
          uploadError={uploadError}
          onClearError={() => setUploadError(null)}
          onApplyPastedMarks={({
            updatedStudents,
            matchedStudentCount,
            matchedMarksCount,
            targetClass,
            targetSubject,
          }) => {
            if (!isCurrentExamEditable) {
              setUploadError(
                `Locked exam (${selectedExam}): Teachers can only import marks into the Live Exam (${liveExamId}).`
              );
              return;
            }
            const scopedImport = filterImportedStudentsForRole({
              previousStudents: students,
              candidateStudents: updatedStudents,
              role: userRole,
              teacherProfile,
            });
            if (userRole === 'teacher' && scopedImport.appliedMarkUpdates === 0) {
              setUploadError(
                'No editable marks matched your assigned classes and subject. Check the selected class and subject.'
              );
              return;
            }
            const nextRoster = scopedImport.students;
            const effectiveMarkCount =
              userRole === 'teacher' ? scopedImport.appliedMarkUpdates : matchedMarksCount;
            pushUndoSnapshot(students);
            setStudents(nextRoster);
            syncStoresForExam(selectedExam, nextRoster);
            const pastedDeltas = buildDiffMarkDeltasForStudents({
              prevStudents: students,
              nextStudents: nextRoster,
              examId: selectedExam,
            });
            if (pastedDeltas.length > 0) {
              sendInstantMarkDeltas(pastedDeltas, nextRoster);
            }
            triggerAutoSync(nextRoster);
            if (targetClass && targetClass !== 'all') {
              setSelectedClass(targetClass);
              setExportClass(targetClass);
              setCurrentPage(1);
            }
            setIsUploadModalOpen(false);
            showToast(
              targetSubject === '__ALL__'
                ? `Imported ${effectiveMarkCount} marks for ${matchedStudentCount} student${matchedStudentCount === 1 ? '' : 's'}`
                : `Updated ${targetSubject} marks for ${matchedStudentCount} student${matchedStudentCount === 1 ? '' : 's'}`
            );
          }}
          onUploadFile={handleImportFileUpload}
          onDownloadTemplate={(subjectName, modalClass) => {
            if (subjectName) {
              handleDownloadSubjectTemplate(subjectName, modalClass);
            } else if (userRole === 'teacher') {
              const fallbackSub = editableSubjectsInSelectedClass[0]?.name || '';
              if (fallbackSub) {
                handleDownloadSubjectTemplate(fallbackSub, modalClass);
              }
            } else {
              handleDownloadTemplate();
            }
          }}
        />
      )}

      {/* KEYBOARD SHORTCUTS HELP MODAL */}
      {isShortcutsModalOpen && (
        <KeyboardShortcutsModal onClose={() => setIsShortcutsModalOpen(false)} />
      )}

      {/* INTERNAL ASSESSMENT BREAKDOWN MODAL (Supports CBSE 80+20 and Class 9 Hindi Listening/Speaking/Project/SA) */}
      {internalModalData && (
        <InternalAssessmentModal
          key={`${internalModalData.student.id}-${internalModalData.subjectName}`}
          data={internalModalData}
          selectedExam={selectedExam}
          components={
            getEffectiveExamConfigForClass(
              baseExamConfig,
              internalModalData.student.section,
              classes
            ).subjects.find(
              (s) => s.name.toLowerCase() === internalModalData.subjectName.toLowerCase()
            )?.components
          }
          onClose={() => setInternalModalData(null)}
          onSave={handleSaveInternalBreakdown}
        />
      )}

      {/* CLEAR MARKS & REMARKS / NEW ACADEMIC YEAR RESET MODAL */}
      {userRole === 'admin' && clearModalState?.isOpen && (
        <ClearMarksRemarksModal
          key={`${clearModalState.preset}-${clearModalState.initialSection}-${clearModalState.initialExam}`}
          isOpen={clearModalState.isOpen}
          preset={clearModalState.preset}
          classes={classes}
          students={students}
          examConfigs={examConfigs}
          initialSection={clearModalState.initialSection}
          initialExam={clearModalState.initialExam}
          onClose={() => setClearModalState(null)}
          onConfirm={(options: ClearDataOptions) => {
            if (!isStorageReadyRef.current) {
              dirtyBeforeReadyRef.current = true;
            }
            pushUndoSnapshot(students);
            const result = applyClearErpData({
              students,
              activeExamId: selectedExam,
              examConfigs,
              examMarksStore,
              examBreakdownsStore,
              examRemarksStore,
              selectedStudentId,
              options,
            });
            const clearedUpdatedAt = Math.max(Date.now(), (stateUpdatedAtRef.current || 0) + 1);
            const clearedState: PersistedErpState = {
              version: 1,
              initialized: true,
              updatedAt: clearedUpdatedAt,
              selectedClass,
              selectedExam,
              liveExamId,
              classes,
              examConfigs,
              students: result.students,
              examMarksStore: result.examMarksStore,
              examBreakdownsStore: result.examBreakdownsStore,
              examRemarksStore: result.examRemarksStore,
            };
            stateUpdatedAtRef.current = clearedUpdatedAt;
            lastSyncedSnapshotRef.current = {
              selectedClass,
              selectedExam,
              liveExamId,
              classes,
              examConfigs,
              students: result.students,
              examMarksStore: result.examMarksStore,
              examBreakdownsStore: result.examBreakdownsStore,
              examRemarksStore: result.examRemarksStore,
            };
            examMarksStoreRef.current = result.examMarksStore;
            examBreakdownsStoreRef.current = result.examBreakdownsStore;
            examRemarksStoreRef.current = result.examRemarksStore;
            studentsRef.current = result.students;
            setExamMarksStore(result.examMarksStore);
            setExamBreakdownsStore(result.examBreakdownsStore);
            setExamRemarksStore(result.examRemarksStore);
            setStudents(result.students);
            if (result.selectedStudentId !== selectedStudentId) {
              setSelectedStudentId(result.selectedStudentId);
            }
            setClearModalState(null);
            writeStateToLocalStorage(clearedState);
            void persistToBackend(clearedState, true, {
              dirtyExams: options.targetExam === 'ALL' ? ['*'] : [options.targetExam],
              forceOverwrite: true,
            });
            showToast(result.summaryMessage);
          }}
        />
      )}

      {/* MOBILE THUMB-ZONE BOTTOM NAVIGATION BAR (48px+ touch targets, single-line labels, <=15% sticky chrome) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe no-print"
      >
        <div className="flex items-center overflow-x-auto no-scrollbar h-[56px] px-1">
          {isSpecialistTeacher ? (
            <Link
              href="/remarks"
              onClick={flushBufferedMarkDeltas}
              aria-current="page"
              className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 text-blue-600 font-semibold"
            >
              <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
              <MessageSquareText className="w-[18px] h-[18px]" />
              <span className="truncate max-w-full">Page 3 Remarks</span>
            </Link>
          ) : (
            <>
              <Link
                href="/"
                onClick={flushBufferedMarkDeltas}
                aria-current={effectiveActiveTab === 'spreadsheet' ? 'page' : undefined}
                className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  effectiveActiveTab === 'spreadsheet'
                    ? 'text-blue-600 font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                {effectiveActiveTab === 'spreadsheet' && (
                  <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                )}
                <FileSpreadsheet className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full">Marks</span>
              </Link>

              {canAccessClassTab && (
                <Link
                  href="/class"
                  onClick={flushBufferedMarkDeltas}
                  aria-current={effectiveActiveTab === 'class' ? 'page' : undefined}
                  className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                    effectiveActiveTab === 'class'
                      ? 'text-blue-600 font-semibold'
                      : 'text-slate-500 font-medium'
                  }`}
                >
                  {effectiveActiveTab === 'class' && (
                    <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                  )}
                  <Users className="w-[18px] h-[18px]" />
                  <span className="truncate max-w-full">Class</span>
                </Link>
              )}

              <Link
                href="/remarks"
                onClick={flushBufferedMarkDeltas}
                aria-current={effectiveActiveTab === 'remarks' ? 'page' : undefined}
                className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  effectiveActiveTab === 'remarks'
                    ? 'text-blue-600 font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                {effectiveActiveTab === 'remarks' && (
                  <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                )}
                <MessageSquareText className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full">Remarks</span>
              </Link>

              <Link
                href="/analytics"
                onClick={flushBufferedMarkDeltas}
                aria-current={effectiveActiveTab === 'analytics' ? 'page' : undefined}
                className={`relative flex-1 min-w-[56px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  effectiveActiveTab === 'analytics'
                    ? 'text-blue-600 font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                {effectiveActiveTab === 'analytics' && (
                  <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                )}
                <BarChart3 className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full">Analytics</span>
              </Link>

              <Link
                href="/report-cards"
                onClick={flushBufferedMarkDeltas}
                aria-current={effectiveActiveTab === 'reportcards' ? 'page' : undefined}
                className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  effectiveActiveTab === 'reportcards'
                    ? 'text-blue-600 font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                {effectiveActiveTab === 'reportcards' && (
                  <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                )}
                <FileText className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full">Reports</span>
              </Link>

              <Link
                href="/export"
                onClick={flushBufferedMarkDeltas}
                aria-current={effectiveActiveTab === 'export' ? 'page' : undefined}
                className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  effectiveActiveTab === 'export'
                    ? 'text-blue-600 font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                {effectiveActiveTab === 'export' && (
                  <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
                )}
                <Download className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full">Export</span>
              </Link>

              {userRole === 'admin' && (
                <>
                  <Link
                    href={`/designer?exam=${encodeURIComponent(selectedExam)}`}
                    prefetch={false}
                    onClick={flushBufferedMarkDeltas}
                    className="relative flex-1 min-w-[56px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0"
                  >
                    <Paintbrush className="w-[18px] h-[18px]" />
                    <span className="truncate max-w-full">Designer</span>
                  </Link>
                  <Link
                    href="/settings"
                    prefetch={false}
                    onClick={flushBufferedMarkDeltas}
                    className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0"
                  >
                    <Settings className="w-[18px] h-[18px]" />
                    <span className="truncate max-w-full">Settings</span>
                  </Link>
                </>
              )}
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
