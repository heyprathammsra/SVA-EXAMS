'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  EyeOff,
  Grid2x2,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
  ClipboardCheck,
} from 'lucide-react';
import CustomSelect from './CustomSelect';
import {
  ClassDefinition,
  SA_CO_SCHOLASTIC_INDICATOR_KEYS,
  type SaCoScholasticIndicatorKey,
} from '@/lib/report-card-types';
import { formatClassGradeShortLabel } from '@/lib/erp-persistence';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import type { TeacherProgressReport } from '@/lib/db/teacher-progress';
import {
  ALL_SA_PAGE3_ITEMS,
  SA_PAGE3_SECTION_GROUPS,
} from '@/lib/sa-coscholastic-presets';
import {
  buildTeacherCoverageMatrix,
  CO_SCHOLASTIC_SPECIALIST_SUBJECT_LABEL,
  DEFAULT_TEACHER_PRATHAM_PROFILE,
  isCoScholasticSpecialist,
  NOT_A_CLASS_TEACHER_VALUE,
  sanitizeAllowedCoScholasticKeys,
  TeacherProfile,
  type TeacherType,
} from '@/lib/teacher-permissions';

interface TeacherAccessManagerProps {
  classes: ClassDefinition[];
  subjects: string[];
  showToast?: (msg: string) => void;
  refreshTrigger?: number;
}

const DEFAULT_SUBJECT_LIST = [
  'English',
  'Hindi',
  'Marathi',
  'Maths',
  'Science',
  'Social Science',
  'Computer Science',
];

const MODAL_SELECT_CONTAINER_CLASS =
  'flex items-center justify-between gap-2 w-full h-9 bg-slate-50/70 hover:bg-slate-50 focus-within:bg-white border border-slate-200/90 hover:border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-lg px-3 transition-all duration-150';

const MODAL_INPUT_CLASS =
  'w-full h-9 px-3 text-xs bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200/90 rounded-lg text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15';

export default function TeacherAccessManager({
  classes,
  subjects,
  showToast,
  refreshTrigger = 0,
}: TeacherAccessManagerProps) {
  const subjectOptions = useMemo(() => {
    const merged = Array.from(new Set([...DEFAULT_SUBJECT_LIST, ...subjects])).filter(Boolean);
    return merged.length > 0 ? merged : DEFAULT_SUBJECT_LIST;
  }, [subjects]);

  const [teachers, setTeachers] = useState<TeacherProfile[]>([
    DEFAULT_TEACHER_PRATHAM_PROFILE,
  ]);
  const [selectedUsername, setSelectedUsername] = useState<string>(
    DEFAULT_TEACHER_PRATHAM_PROFILE.username
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Create / Edit User Modal state
  const [userModalMode, setUserModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingTeacherId, setEditingTeacherId] = useState<string | undefined>(undefined);
  const [nameInput, setNameInput] = useState<string>('');
  const [usernameInput, setUsernameInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [subjectInput, setSubjectInput] = useState<string>('Science');
  const [teacherTypeInput, setTeacherTypeInput] = useState<TeacherType>('academic');
  const [specialistLabelInput, setSpecialistLabelInput] = useState<string>('');
  const [allowedCoKeysInput, setAllowedCoKeysInput] = useState<SaCoScholasticIndicatorKey[]>([]);
  const [assignedClassesInput, setAssignedClassesInput] = useState<string[]>([]);
  const [classTeacherInput, setClassTeacherInput] = useState<string>(
    NOT_A_CLASS_TEACHER_VALUE
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Dedicated "Map Teacher with Assigned Classes (Just Their Subject)" Modal state
  const [isMapModalOpen, setIsMapModalOpen] = useState<boolean>(false);
  const [mapTargetUsername, setMapTargetUsername] = useState<string>('');
  const [mapSubject, setMapSubject] = useState<string>('Science');
  const [mapClasses, setMapClasses] = useState<string[]>([]);
  const [mapClassTeacher, setMapClassTeacher] = useState<string>(NOT_A_CLASS_TEACHER_VALUE);
  const [mapError, setMapError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [confirmDeleteTeacher, setConfirmDeleteTeacher] = useState<TeacherProfile | null>(
    null
  );
  // Coverage & Conflict Audit Modal state
  const [isCoverageModalOpen, setIsCoverageModalOpen] = useState<boolean>(false);

  // Teacher Marks-Submission Tracker state
  const [isProgressModalOpen, setIsProgressModalOpen] = useState<boolean>(false);
  const [progressExamId, setProgressExamId] = useState<string>('');
  const [progressReport, setProgressReport] = useState<TeacherProgressReport | null>(null);
  const [isLoadingProgress, setIsLoadingProgress] = useState<boolean>(false);
  const [isExportingProgress, setIsExportingProgress] = useState<boolean>(false);
  const [progressFilter, setProgressFilter] = useState<'all' | 'pending' | 'complete'>('all');
  const [progressSearch, setProgressSearch] = useState<string>('');
  const [expandedProgressIds, setExpandedProgressIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isCoverageModalOpen && !isProgressModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isProgressModalOpen) setIsProgressModalOpen(false);
        else if (isCoverageModalOpen) setIsCoverageModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCoverageModalOpen, isProgressModalOpen]);

  const loadTeacherProgress = useCallback(
    async (targetExamId?: string) => {
      setIsLoadingProgress(true);
      try {
        const params = new URLSearchParams();
        if (targetExamId) params.set('examId', targetExamId);
        const query = params.toString();
        const res = await fetch(`/api/db/teacher-progress${query ? `?${query}` : ''}`, {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok && data.report) {
          const rep = data.report as TeacherProgressReport;
          setProgressReport(rep);
          if (!targetExamId && rep.examId) setProgressExamId(rep.examId);
        } else {
          showToast?.(data?.error || 'Could not load teacher submission progress.');
        }
      } catch {
        showToast?.('Network error while loading teacher submission progress.');
      } finally {
        setIsLoadingProgress(false);
      }
    },
    [showToast]
  );

  const handleExportProgressCsv = async () => {
    setIsExportingProgress(true);
    try {
      const targetExam = progressExamId || progressReport?.examId || '';
      const params = new URLSearchParams({ format: 'csv' });
      if (targetExam) params.set('examId', targetExam);
      const res = await fetch(`/api/db/teacher-progress?${params.toString()}`, {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        showToast?.('Could not export teacher submission CSV.');
        return;
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || 'teacher-submissions.csv';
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
      showToast?.('Network error while exporting CSV.');
    } finally {
      setIsExportingProgress(false);
    }
  };
  const [coverageFilter, setCoverageFilter] = useState<'all' | 'issues'>('all');
  const [coverageSearch, setCoverageSearch] = useState<string>('');
  const teacherImportInputRef = useRef<HTMLInputElement | null>(null);

  const fetchTeachers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/users', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.teachers) && data.teachers.length > 0) {
          setTeachers(data.teachers);
          setSelectedUsername((prev) =>
            data.teachers.some((t: TeacherProfile) => t.username === prev)
              ? prev
              : data.teachers[0].username
          );
        }
      }
    } catch {
      // Keep fallback seed state
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    (async () => {
      try {
        const res = await fetch('/api/users', {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
        });
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.teachers) && data.teachers.length > 0) {
          setTeachers(data.teachers);
          setSelectedUsername((prev) =>
            data.teachers.some((t: TeacherProfile) => t.username === prev)
              ? prev
              : data.teachers[0].username
          );
        }
      } catch {
        // Keep fallback seed state
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  const activeTeacher = useMemo(
    () =>
      teachers.find((t) => t.username === selectedUsername) ||
      teachers[0] ||
      DEFAULT_TEACHER_PRATHAM_PROFILE,
    [teachers, selectedUsername]
  );

  const classTeacherSelectOptions = useMemo(
    () => [
      { value: NOT_A_CLASS_TEACHER_VALUE, label: 'Not a Class Teacher' },
      ...classes.map((cls) => ({
        value: cls.section,
        label: `Class Teacher · ${formatClassGradeShortLabel(classes, cls.section)}`,
      })),
    ],
    [classes]
  );

  const teacherDropdownOptions = useMemo(
    () =>
      teachers.map((t) => {
        if (isCoScholasticSpecialist(t)) {
          const itemCount = sanitizeAllowedCoScholasticKeys(t.allowedCoScholasticKeys).length;
          return {
            value: t.username,
            label: `${t.name} (@${t.username})`,
            meta: `${itemCount} Page 3 ${itemCount === 1 ? 'item' : 'items'}`,
          };
        }
        return {
          value: t.username,
          label: `${t.name} (@${t.username})`,
          meta: `${t.assignedClasses.length} ${
            t.assignedClasses.length === 1 ? 'class' : 'classes'
          }`,
        };
      }),
    [teachers]
  );

  const page3ItemLabelMap = useMemo(
    () => new Map(ALL_SA_PAGE3_ITEMS.map((item) => [item.key, item.label])),
    []
  );

  const activeTeacherSummary = useMemo(() => {
    if (!activeTeacher) return '';
    if (isCoScholasticSpecialist(activeTeacher)) {
      const count = sanitizeAllowedCoScholasticKeys(activeTeacher.allowedCoScholasticKeys).length;
      return `${activeTeacher.assignedSubject || CO_SCHOLASTIC_SPECIALIST_SUBJECT_LABEL} · All Classes (${count}/15 items)`;
    }
    return activeTeacher.classTeacherOf
      ? `${activeTeacher.assignedSubject} · CT: ${formatClassGradeShortLabel(
          classes,
          activeTeacher.classTeacherOf
        )}`
      : activeTeacher.assignedSubject;
  }, [activeTeacher, classes]);

  const activeTeacherSummaryTitle = useMemo(() => {
    if (!activeTeacher) return '';
    if (isCoScholasticSpecialist(activeTeacher)) {
      const keys = sanitizeAllowedCoScholasticKeys(activeTeacher.allowedCoScholasticKeys);
      const labels = keys.map((k) => page3ItemLabelMap.get(k) || k).join(', ');
      return `Page 3 Specialist (${activeTeacher.assignedSubject}) · All Classes · ${keys.length} item(s): ${labels}`;
    }
    const count = activeTeacher.assignedClasses.length;
    const classSummary =
      count === 0
        ? 'No subject classes'
        : count <= 2
        ? activeTeacher.assignedClasses
            .map((sec) => formatClassGradeShortLabel(classes, sec))
            .join(', ')
        : `${count} classes`;
    const ctSummary = activeTeacher.classTeacherOf
      ? `Class Teacher of ${formatClassGradeShortLabel(classes, activeTeacher.classTeacherOf)}`
      : 'Not a Class Teacher';
    return `${activeTeacher.assignedSubject} (${classSummary}) · ${ctSummary}`;
  }, [activeTeacher, classes, page3ItemLabelMap]);

  const coverageMatrix = useMemo(
    () =>
      buildTeacherCoverageMatrix({
        teachers,
        sections: classes.map((c) => c.section),
        subjects: subjectOptions,
      }),
    [teachers, classes, subjectOptions]
  );

  const visibleCoverageRows = useMemo(() => {
    const q = coverageSearch.trim().toLowerCase();
    return coverageMatrix.rows.filter((row) => {
      if (
        coverageFilter === 'issues' &&
        row.classTeacherStatus === 'assigned' &&
        row.unassignedSubjectsCount === 0 &&
        row.overlapSubjectsCount === 0
      ) {
        return false;
      }
      if (!q) return true;
      const label = formatClassGradeShortLabel(classes, row.section).toLowerCase();
      if (label.includes(q) || row.section.toLowerCase().includes(q)) return true;
      if (row.classTeachers.some((t) => t.name.toLowerCase().includes(q))) return true;
      return row.slots.some((s) => s.teachers.some((t) => t.name.toLowerCase().includes(q)));
    });
  }, [coverageMatrix.rows, coverageFilter, coverageSearch, classes]);

  const coverageIssueRowsCount = useMemo(
    () =>
      coverageMatrix.rows.filter(
        (row) =>
          row.classTeacherStatus !== 'assigned' ||
          row.unassignedSubjectsCount > 0 ||
          row.overlapSubjectsCount > 0
      ).length,
    [coverageMatrix.rows]
  );

  const subjectCoverageCounts = useMemo(() => {
    const map = new Map<string, { assigned: number; conflicts: number; total: number }>();
    const total = coverageMatrix.rows.length;
    for (const sub of coverageMatrix.subjects) {
      map.set(sub, { assigned: 0, conflicts: 0, total });
    }
    for (const row of coverageMatrix.rows) {
      for (const slot of row.slots) {
        const entry = map.get(slot.subject);
        if (!entry) continue;
        if (slot.status === 'assigned') entry.assigned += 1;
        else if (slot.status === 'overlap') {
          entry.assigned += 1;
          entry.conflicts += 1;
        }
      }
    }
    return map;
  }, [coverageMatrix]);

  const progressTotals = useMemo(() => {
    if (!progressReport) {
      return { filledMarks: 0, totalMarks: 0, pendingRemarks: 0 };
    }
    return progressReport.teachers.reduce(
      (acc, t) => {
        acc.filledMarks += t.filledMarkCells;
        acc.totalMarks += t.totalMarkCells;
        acc.pendingRemarks += t.pendingRemarksCount;
        return acc;
      },
      { filledMarks: 0, totalMarks: 0, pendingRemarks: 0 }
    );
  }, [progressReport]);

  const progressFilterCounts = useMemo(() => {
    if (!progressReport) return { all: 0, pending: 0, complete: 0 };
    let complete = 0;
    for (const t of progressReport.teachers) {
      if (t.completionPercent === 100 && t.pendingRemarksCount === 0) complete += 1;
    }
    const all = progressReport.teachers.length;
    return { all, pending: all - complete, complete };
  }, [progressReport]);

  const progressExamSelectOptions = useMemo(
    () =>
      (progressReport?.availableExams || []).map((ex) => ({
        value: ex.id,
        label: ex.title,
        meta: ex.isLive ? 'Live' : undefined,
      })),
    [progressReport?.availableExams]
  );

  const visibleProgressTeachers = useMemo(() => {
    if (!progressReport) return [];
    const q = progressSearch.trim().toLowerCase();
    return progressReport.teachers.filter((t) => {
      const isComplete = t.completionPercent === 100 && t.pendingRemarksCount === 0;
      if (progressFilter === 'pending' && isComplete) return false;
      if (progressFilter === 'complete' && !isComplete) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.username.toLowerCase().includes(q) ||
        t.primarySubject.toLowerCase().includes(q) ||
        t.assignments.some(
          (a) =>
            a.section.toLowerCase().includes(q) ||
            a.subject.toLowerCase().includes(q) ||
            a.gradeLabel.toLowerCase().includes(q)
        )
      );
    });
  }, [progressReport, progressFilter, progressSearch]);

  const openCreateModal = (prefill?: {
    subject?: string;
    sections?: string[];
    classTeacherOf?: string | null;
    teacherType?: TeacherType;
  }) => {
    setUserModalMode('create');
    setEditingTeacherId(undefined);
    setNameInput('');
    setUsernameInput('');
    setPasswordInput('');
    setShowPassword(false);
    setTeacherTypeInput(prefill?.teacherType || 'academic');
    setSpecialistLabelInput('');
    setAllowedCoKeysInput([]);
    setSubjectInput(prefill?.subject || subjectOptions[0] || 'English');
    setAssignedClassesInput(
      prefill?.sections && prefill.sections.length > 0
        ? prefill.sections
        : classes[0]
          ? [classes[0].section]
          : []
    );
    setClassTeacherInput(prefill?.classTeacherOf || NOT_A_CLASS_TEACHER_VALUE);
    setFormError(null);
  };

  const openEditModal = (teacher: TeacherProfile) => {
    const isSpec = isCoScholasticSpecialist(teacher);
    setUserModalMode('edit');
    setEditingTeacherId(teacher.id);
    setNameInput(teacher.name);
    setUsernameInput(teacher.username);
    setPasswordInput('');
    setShowPassword(false);
    setTeacherTypeInput(isSpec ? 'co_scholastic' : 'academic');
    setSpecialistLabelInput(isSpec ? teacher.assignedSubject || '' : '');
    setAllowedCoKeysInput(sanitizeAllowedCoScholasticKeys(teacher.allowedCoScholasticKeys));
    setSubjectInput(
      !isSpec && teacher.assignedSubject
        ? teacher.assignedSubject
        : subjectOptions[0] || 'Science'
    );
    setAssignedClassesInput(teacher.assignedClasses || []);
    setClassTeacherInput(teacher.classTeacherOf || NOT_A_CLASS_TEACHER_VALUE);
    setFormError(null);
  };

  const openMapModalForTeacher = (
    teacher: TeacherProfile,
    overrides?: {
      addClassSection?: string;
      setClassTeacherSection?: string;
    }
  ) => {
    const baseClasses = teacher.assignedClasses || [];
    const nextClasses =
      overrides?.addClassSection &&
      !baseClasses.some((c) => c.toLowerCase() === overrides.addClassSection!.toLowerCase())
        ? [...baseClasses, overrides.addClassSection]
        : baseClasses;

    setMapTargetUsername(teacher.username);
    setMapSubject(teacher.assignedSubject || subjectOptions[0] || 'Science');
    setMapClasses(nextClasses);
    setMapClassTeacher(
      overrides?.setClassTeacherSection ||
        teacher.classTeacherOf ||
        NOT_A_CLASS_TEACHER_VALUE
    );
    setMapError(null);
    setIsMapModalOpen(true);
  };

  const handleSwitchMapTargetTeacher = (username: string) => {
    setMapTargetUsername(username);
    const target = teachers.find((t) => t.username === username);
    if (target) {
      setMapSubject(target.assignedSubject || subjectOptions[0] || 'Science');
      setMapClasses(target.assignedClasses || []);
      setMapClassTeacher(target.classTeacherOf || NOT_A_CLASS_TEACHER_VALUE);
      setMapError(null);
    }
  };

  const toggleClassInList = (
    section: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (list.some((c) => c.toLowerCase() === section.toLowerCase())) {
      setter(list.filter((c) => c.toLowerCase() !== section.toLowerCase()));
    } else {
      setter([...list, section]);
    }
  };

  const toggleCoScholasticKey = (key: SaCoScholasticIndicatorKey) => {
    setAllowedCoKeysInput((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
    if (formError) setFormError(null);
  };

  const handleSaveUserForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanName = nameInput.trim();
    const cleanUsername = usernameInput.trim().toLowerCase();
    const cleanPass = passwordInput.trim();
    const isSpecialist = teacherTypeInput === 'co_scholastic';
    const resolvedClassTeacher =
      classTeacherInput === NOT_A_CLASS_TEACHER_VALUE ? null : classTeacherInput;

    if (!cleanName) {
      setFormError('Please enter the teacher name.');
      return;
    }
    if (!cleanUsername || !/^[a-z0-9._-]{2,40}$/.test(cleanUsername)) {
      setFormError('Username must be 2–40 characters (letters, numbers, . _ -).');
      return;
    }
    if (cleanUsername === 'admin') {
      setFormError('Username "admin" is reserved.');
      return;
    }
    if (userModalMode === 'create' && cleanPass.length < 4) {
      setFormError('Password must be at least 4 characters.');
      return;
    }
    if (userModalMode === 'edit' && cleanPass.length > 0 && cleanPass.length < 4) {
      setFormError('New password must be at least 4 characters.');
      return;
    }
    if (isSpecialist) {
      if (allowedCoKeysInput.length === 0) {
        setFormError('Select at least one Page 3 Co-Scholastic item this specialist can edit.');
        return;
      }
    } else if (assignedClassesInput.length === 0 && !resolvedClassTeacher) {
      setFormError(
        'Assign at least one class for their subject or select a Class Teacher class.'
      );
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const requestBody = isSpecialist
        ? {
            id: editingTeacherId,
            name: cleanName,
            username: cleanUsername,
            ...(cleanPass ? { password: cleanPass } : {}),
            teacherType: 'co_scholastic' as const,
            allowedCoScholasticKeys: allowedCoKeysInput,
            assignedSubject:
              specialistLabelInput.trim() || CO_SCHOLASTIC_SPECIALIST_SUBJECT_LABEL,
            assignedClasses: [],
            classTeacherOf: null,
          }
        : {
            id: editingTeacherId,
            name: cleanName,
            username: cleanUsername,
            ...(cleanPass ? { password: cleanPass } : {}),
            teacherType: 'academic' as const,
            allowedCoScholasticKeys: [],
            assignedSubject: subjectInput,
            assignedClasses: assignedClassesInput,
            classTeacherOf: resolvedClassTeacher,
          };

      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify(requestBody),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        setFormError(payload?.error || 'Could not save teacher user.');
        setIsSaving(false);
        return;
      }

      if (Array.isArray(payload.teachers)) {
        setTeachers(payload.teachers);
      } else {
        await fetchTeachers();
      }
      setSelectedUsername(cleanUsername);
      setUserModalMode(null);
      setIsSaving(false);
      showToast?.(
        userModalMode === 'create'
          ? `Created user ${cleanName} (@${cleanUsername})`
          : `Updated user ${cleanName} (@${cleanUsername})`
      );
    } catch {
      setFormError('Network error while saving teacher user.');
      setIsSaving(false);
    }
  };

  const handleSaveClassMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const targetTeacher = teachers.find((t) => t.username === mapTargetUsername);
    if (!targetTeacher) {
      setMapError('Please select a teacher.');
      return;
    }

    const resolvedClassTeacher =
      mapClassTeacher === NOT_A_CLASS_TEACHER_VALUE ? null : mapClassTeacher;

    if (mapClasses.length === 0 && !resolvedClassTeacher) {
      setMapError('Select at least one class for their subject or assign as Class Teacher.');
      return;
    }

    setIsSaving(true);
    setMapError(null);

    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          id: targetTeacher.id,
          name: targetTeacher.name,
          username: targetTeacher.username,
          assignedSubject: mapSubject,
          assignedClasses: mapClasses,
          classTeacherOf: resolvedClassTeacher,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        setMapError(payload?.error || 'Could not update class mapping.');
        setIsSaving(false);
        return;
      }

      if (Array.isArray(payload.teachers)) {
        setTeachers(payload.teachers);
      }
      setSelectedUsername(targetTeacher.username);
      setIsMapModalOpen(false);
      setIsSaving(false);
      showToast?.(
        `Mapped ${targetTeacher.name} (${mapSubject}) to ${mapClasses.length} class${
          mapClasses.length === 1 ? '' : 'es'
        }`
      );
    } catch {
      setMapError('Network error while updating class mapping.');
      setIsSaving(false);
    }
  };

  const handleDeleteTeacherConfirm = async () => {
    if (!confirmDeleteTeacher || isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/users?username=${encodeURIComponent(confirmDeleteTeacher.username)}`,
        {
          method: 'DELETE',
          headers: { ...getAdminAuthHeaders() },
        }
      );
      const payload = await res.json().catch(() => null);
      if (res.ok && Array.isArray(payload?.teachers)) {
        setTeachers(payload.teachers);
        if (selectedUsername === confirmDeleteTeacher.username && payload.teachers[0]) {
          setSelectedUsername(payload.teachers[0].username);
        }
        showToast?.(`Removed teacher user ${confirmDeleteTeacher.name}`);
      } else {
        showToast?.(payload?.error || 'Could not delete teacher user');
      }
    } catch {
      showToast?.('Could not delete teacher user');
    } finally {
      setIsSaving(false);
      setConfirmDeleteTeacher(null);
    }
  };

  const handleExportTeachersJson = async () => {
    try {
      const res = await fetch('/api/users?export=1', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        showToast?.('Could not export teacher accounts.');
        return;
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school-teacher-accounts-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast?.(`Exported ${teachers.length} teacher account(s) (.json)`);
    } catch {
      showToast?.('Network error while exporting teacher accounts.');
    }
  };

  const handleExportTeachersCsv = async () => {
    try {
      const res = await fetch('/api/users?format=csv', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        showToast?.('Could not export teacher directory CSV.');
        return;
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school-teacher-directory-${dateStamp}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast?.(`Exported teacher directory (${teachers.length} teachers, .csv)`);
    } catch {
      showToast?.('Network error while exporting teacher CSV.');
    }
  };

  const handleImportTeachersJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      const incomingList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.teachers)
          ? parsed.teachers
          : [];
      if (incomingList.length === 0) {
        showToast?.('Selected JSON file does not contain any teacher accounts.');
        return;
      }

      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'restoreTeachers',
          teachers: incomingList,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        showToast?.(payload?.error || 'Could not restore teacher accounts from file.');
        return;
      }
      if (Array.isArray(payload.teachers) && payload.teachers.length > 0) {
        setTeachers(payload.teachers);
        setSelectedUsername(payload.teachers[0].username);
      } else {
        await fetchTeachers();
      }
      showToast?.(
        `Restored ${payload.restoredCount ?? incomingList.length} teacher account(s) from backup`
      );
    } catch {
      showToast?.('Invalid teacher backup JSON file.');
    }
  };

  return (
    <div className="bg-white border border-slate-200/85 rounded-2xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4">
        {/* Left + Center: Section Identity & Active Teacher Controls (Single-Line Rhythm matching Classes & Roster) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-start gap-2.5 lg:gap-3.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 lg:shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-50/90 border border-blue-100/80 text-blue-600 flex items-center justify-center shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0">
                <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-slate-900 truncate">
                  Teachers
                </h2>
                <span className="hidden sm:inline text-xs text-slate-300 shrink-0" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] sm:text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {isLoading
                    ? '...'
                    : `${teachers.length} ${teachers.length === 1 ? 'teacher' : 'teachers'}`}
                </span>
              </div>
            </div>

            {/* Mobile Quick Create Button */}
            <div className="flex lg:hidden items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1 h-9 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/85 rounded-xl transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 text-blue-600" />
                <span>Add Teacher</span>
              </button>
            </div>
          </div>

          <span
            className="hidden lg:block h-5 w-px bg-slate-200/80 shrink-0"
            aria-hidden="true"
          />

          {/* Active Teacher Dropdown + Map Classes + Edit/Delete Group + Quiet Summary */}
          {activeTeacher && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 flex-1">
              <CustomSelect
                id="settings-teacher-select"
                value={activeTeacher.username}
                onChange={(val) => setSelectedUsername(val)}
                options={teacherDropdownOptions}
                matchTriggerWidth
                containerClassName="flex items-center justify-between gap-2 bg-slate-50/75 hover:bg-white border border-slate-200/90 hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl px-3 py-1.5 shadow-[0_1px_1px_rgba(15,23,42,0.02)] transition-all duration-150 w-full sm:w-[225px] xl:w-[240px] min-w-0"
                triggerClassName="text-xs font-semibold text-slate-900 flex-1 min-w-0"
                renderFooter={(closeMenu) => (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeMenu();
                        openCreateModal();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50/80 rounded-lg transition-colors cursor-pointer text-left"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Add teacher</span>
                    </button>
                    <div className="flex items-center gap-1 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        data-testid="export-teachers-json-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeMenu();
                          void handleExportTeachersJson();
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Download className="w-3 h-3 shrink-0" />
                        <span>Export JSON</span>
                      </button>
                      <button
                        type="button"
                        data-testid="export-teachers-csv-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeMenu();
                          void handleExportTeachersCsv();
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Download className="w-3 h-3 shrink-0" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        data-testid="import-teachers-json-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeMenu();
                          teacherImportInputRef.current?.click();
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3 shrink-0" />
                        <span>Import</span>
                      </button>
                    </div>
                  </div>
                )}
              />
              <input
                ref={teacherImportInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportTeachersJson}
              />

              {isCoScholasticSpecialist(activeTeacher) ? (
                <button
                  type="button"
                  data-testid="open-specialist-items-btn"
                  onClick={() => openEditModal(activeTeacher)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Page 3 Items</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="open-map-teacher-classes-btn"
                  onClick={() => openMapModalForTeacher(activeTeacher)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Assign Classes</span>
                </button>
              )}

              <button
                type="button"
                data-testid="open-teacher-coverage-btn"
                onClick={() => {
                  setCoverageFilter('all');
                  setCoverageSearch('');
                  setIsCoverageModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Grid2x2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Coverage</span>
              </button>

              <button
                type="button"
                data-testid="open-teacher-progress-btn"
                onClick={() => {
                  setProgressFilter('all');
                  setProgressSearch('');
                  setExpandedProgressIds([]);
                  setIsProgressModalOpen(true);
                  void loadTeacherProgress(progressExamId || undefined);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-slate-500" />
                <span>Submissions</span>
              </button>

              <div className="inline-flex items-center bg-slate-50/85 border border-slate-200/80 rounded-xl p-0.5 ml-auto sm:ml-0 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(activeTeacher)}
                  title={`Edit ${activeTeacher.name}`}
                  aria-label={`Edit ${activeTeacher.name}`}
                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-white hover:shadow-2xs rounded-lg transition-all duration-150 cursor-pointer shrink-0"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>

                {teachers.length > 1 && (
                  <>
                    <span
                      className="w-px h-3.5 bg-slate-200/80 mx-0.5"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTeacher(activeTeacher)}
                      title={`Delete ${activeTeacher.name}`}
                      aria-label={`Delete ${activeTeacher.name}`}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-white hover:shadow-2xs rounded-lg transition-all duration-150 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>

              <span
                title={activeTeacherSummaryTitle}
                className="w-full sm:hidden xl:inline-block xl:flex-1 text-[11px] xl:text-xs text-slate-500 xl:text-slate-400 truncate min-w-0 pt-0.5 xl:pt-0 xl:pl-1"
              >
                {activeTeacherSummary}
              </span>
            </div>
          )}
        </div>

        {/* Right: Desktop Primary Action */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="open-create-teacher-btn"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/85 rounded-xl transition-all duration-150 cursor-pointer active:scale-[0.99] whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-blue-600" />
            <span>Add Teacher</span>
          </button>
        </div>
      </div>

      {/* ========================================================================
          MODAL 1: ADD / EDIT TEACHER (Minimalist & Clean)
         ======================================================================== */}
      {userModalMode && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setUserModalMode(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={userModalMode === 'create' ? 'Add Teacher' : 'Edit Teacher'}
            className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-[500px] max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 animate-in zoom-in-95 duration-150"
          >
            {/* Minimal Header */}
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                {userModalMode === 'create' ? 'Add Teacher' : 'Edit Teacher'}
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setUserModalMode(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              key={`${userModalMode}-${editingTeacherId || 'new'}`}
              onSubmit={handleSaveUserForm}
              autoComplete="off"
              className="space-y-3.5 text-xs"
            >
              {/* Row 1: Name + Username */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="teacher-name-input"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Name
                  </label>
                  <input
                    id="teacher-name-input"
                    name="sva_teacher_display_name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g. Anita Sharma"
                    autoComplete="off"
                    autoFocus
                    className={MODAL_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label
                    htmlFor="teacher-username-input"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="teacher-username-input"
                    name="sva_teacher_handle"
                    type="text"
                    value={usernameInput}
                    onChange={(e) => {
                      setUsernameInput(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g. anita"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`${MODAL_INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>

              {/* Account Type Switcher */}
              <div>
                <span className="block text-[11px] font-medium text-slate-600 mb-1">
                  Account Type
                </span>
                <div className="grid grid-cols-2 gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/70">
                  <button
                    type="button"
                    data-testid="teacher-type-academic-btn"
                    onClick={() => {
                      setTeacherTypeInput('academic');
                      if (formError) setFormError(null);
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                      teacherTypeInput === 'academic'
                        ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Subject / Class Teacher
                  </button>
                  <button
                    type="button"
                    data-testid="teacher-type-coscholastic-btn"
                    onClick={() => {
                      setTeacherTypeInput('co_scholastic');
                      if (formError) setFormError(null);
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                      teacherTypeInput === 'co_scholastic'
                        ? 'bg-white text-blue-700 font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Page 3 Specialist
                  </button>
                </div>
              </div>

              {/* Row 2: Password + Subject / Specialty Label */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="teacher-password-input"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    {userModalMode === 'create' ? 'Password' : 'New Password'}
                  </label>
                  <div className="relative">
                    <input
                      id="teacher-password-input"
                      name="sva_teacher_new_passcode"
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder={
                        userModalMode === 'create' ? 'Enter password' : 'Unchanged'
                      }
                      autoComplete="new-password"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      className={`${MODAL_INPUT_CLASS} pr-8`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {teacherTypeInput === 'co_scholastic' ? (
                  <div>
                    <label
                      htmlFor="specialist-role-label-input"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Role Label
                    </label>
                    <input
                      id="specialist-role-label-input"
                      type="text"
                      value={specialistLabelInput}
                      onChange={(e) => setSpecialistLabelInput(e.target.value)}
                      placeholder="e.g. Sports Teacher, Art, Music"
                      className={MODAL_INPUT_CLASS}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Subject
                    </label>
                    <CustomSelect
                      id="teacher-subject-select"
                      fullWidth
                      matchTriggerWidth
                      containerClassName={MODAL_SELECT_CONTAINER_CLASS}
                      triggerClassName="text-xs font-medium text-slate-900 flex-1 min-w-0"
                      value={subjectInput}
                      onChange={(val) => setSubjectInput(val)}
                      options={subjectOptions.map((sub) => ({
                        value: sub,
                        label: sub,
                      }))}
                    />
                  </div>
                )}
              </div>

              {teacherTypeInput === 'co_scholastic' ? (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-slate-600 bg-blue-50/75 border border-blue-200/75 rounded-lg px-2.5 py-2 leading-relaxed">
                    Can fill selected <strong className="font-semibold text-slate-900">Page 3 Co-Scholastic</strong> remarks for <strong className="font-semibold text-slate-900">all classes</strong> on Live SA exams. Student marks and other tabs stay completely hidden.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-600">
                        Page 3 Items Allowed
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        · {allowedCoKeysInput.length}/15
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setAllowedCoKeysInput(['sports', 'yoga']);
                          if (!specialistLabelInput.trim()) setSpecialistLabelInput('Sports & Yoga');
                        }}
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 font-medium transition-colors cursor-pointer"
                      >
                        Sports & Yoga
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAllowedCoKeysInput(['artEdIndicator', 'aestheticPerformingArts']);
                          if (!specialistLabelInput.trim()) setSpecialistLabelInput('Art & Music');
                        }}
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 font-medium transition-colors cursor-pointer"
                      >
                        Art & Music
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllowedCoKeysInput([...SA_CO_SCHOLASTIC_INDICATOR_KEYS])}
                        className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer px-1"
                      >
                        All 15
                      </button>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() => setAllowedCoKeysInput([])}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer px-1"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[210px] overflow-y-auto pr-1 space-y-2.5 border border-slate-200/80 rounded-xl p-2.5 bg-slate-50/40">
                    {SA_PAGE3_SECTION_GROUPS.map((group) => (
                      <div key={group.id} className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-500">
                          {group.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {group.items.map((item) => {
                            const checked = allowedCoKeysInput.includes(item.key);
                            return (
                              <button
                                key={item.key}
                                type="button"
                                data-testid={`specialist-key-${item.key}`}
                                onClick={() => toggleCoScholasticKey(item.key)}
                                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs flex items-center justify-between gap-2 text-left transition-all duration-120 cursor-pointer ${
                                  checked
                                    ? 'bg-blue-50/90 border-blue-500/90 text-blue-700 font-semibold shadow-[0_1px_2px_rgba(37,99,235,0.08)]'
                                    : 'bg-white hover:bg-slate-50 border-slate-200/80 text-slate-600 hover:text-slate-900 font-medium'
                                }`}
                              >
                                <span className="truncate">
                                  {item.sno ? `${item.sno} ` : ''}
                                  {item.label}
                                </span>
                                {checked && (
                                  <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 stroke-[2.5]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {/* Row 3: Class Teacher Option */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-600">
                        Class Teacher
                      </label>
                      <span className="text-[11px] text-slate-400">
                        View-only all subjects
                      </span>
                    </div>
                    <CustomSelect
                      id="teacher-classteacher-select"
                      fullWidth
                      matchTriggerWidth
                      containerClassName={MODAL_SELECT_CONTAINER_CLASS}
                      triggerClassName="text-xs font-medium text-slate-900 flex-1 min-w-0"
                      value={classTeacherInput}
                      onChange={(val) => setClassTeacherInput(val)}
                      options={classTeacherSelectOptions}
                    />
                  </div>

                  {/* Row 4: Sleek Assigned Classes Tile Grid */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <label className="text-[11px] font-medium text-slate-600">
                          Assigned Classes ({subjectInput})
                        </label>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          · {assignedClassesInput.length}/{classes.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setAssignedClassesInput(classes.map((c) => c.section))}
                          className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                        >
                          Select All
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setAssignedClassesInput([])}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[168px] overflow-y-auto pr-0.5">
                      {classes.map((cls) => {
                        const checked = assignedClassesInput.some(
                          (c) => c.toLowerCase() === cls.section.toLowerCase()
                        );
                        const label = formatClassGradeShortLabel(classes, cls.section);
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            data-testid={`create-user-class-${cls.section}`}
                            onClick={() =>
                              toggleClassInList(
                                cls.section,
                                assignedClassesInput,
                                setAssignedClassesInput
                              )
                            }
                            className={`h-8 px-2.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all duration-120 cursor-pointer ${
                              checked
                                ? 'bg-blue-50/90 border-blue-500/90 text-blue-700 font-semibold shadow-[0_1px_2px_rgba(37,99,235,0.08)]'
                                : 'bg-slate-50/60 hover:bg-slate-100/75 border-slate-200/80 text-slate-600 hover:text-slate-900 font-medium'
                            }`}
                          >
                            <span className="truncate">{label}</span>
                            {checked && (
                              <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 stroke-[2.5]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {formError && (
                <p className="text-xs text-rose-600 bg-rose-50/90 border border-rose-200/80 rounded-lg px-2.5 py-1.5">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUserModalMode(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-teacher-user-btn"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-xs transition-colors cursor-pointer"
                >
                  {isSaving
                    ? 'Saving...'
                    : userModalMode === 'create'
                    ? 'Add Teacher'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================
          MODAL 2: ASSIGN TEACHER CLASSES (Minimalist & Clean)
         ======================================================================== */}
      {isMapModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsMapModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Assign Classes to Teacher"
            className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-[500px] max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                Assign Classes to Teacher
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setIsMapModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClassMapping} className="space-y-3.5 text-xs">
              {/* Row 1: Select Teacher + Subject */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Teacher
                  </label>
                  <CustomSelect
                    id="map-teacher-select"
                    fullWidth
                    matchTriggerWidth
                    containerClassName={MODAL_SELECT_CONTAINER_CLASS}
                    triggerClassName="text-xs font-medium text-slate-900 flex-1 min-w-0"
                    value={mapTargetUsername}
                    onChange={(val) => handleSwitchMapTargetTeacher(val)}
                    options={teachers.map((t) => ({
                      value: t.username,
                      label: `${t.name} (@${t.username})`,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Assigned Subject
                  </label>
                  <CustomSelect
                    id="map-subject-select"
                    fullWidth
                    matchTriggerWidth
                    containerClassName={MODAL_SELECT_CONTAINER_CLASS}
                    triggerClassName="text-xs font-medium text-slate-900 flex-1 min-w-0"
                    value={mapSubject}
                    onChange={(val) => setMapSubject(val)}
                    options={subjectOptions.map((sub) => ({
                      value: sub,
                      label: sub,
                    }))}
                  />
                </div>
              </div>

              {/* Row 2: Mapped Classes Tile Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] font-medium text-slate-600">
                      Mapped Classes ({mapSubject})
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      · {mapClasses.length}/{classes.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMapClasses(classes.map((c) => c.section))}
                      className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setMapClasses([])}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[168px] overflow-y-auto pr-0.5">
                  {classes.map((cls) => {
                    const checked = mapClasses.some(
                      (c) => c.toLowerCase() === cls.section.toLowerCase()
                    );
                    const label = formatClassGradeShortLabel(classes, cls.section);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        data-testid={`map-class-toggle-${cls.section}`}
                        onClick={() =>
                          toggleClassInList(cls.section, mapClasses, setMapClasses)
                        }
                        className={`h-8 px-2.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all duration-120 cursor-pointer ${
                          checked
                            ? 'bg-blue-50/90 border-blue-500/90 text-blue-700 font-semibold shadow-[0_1px_2px_rgba(37,99,235,0.08)]'
                            : 'bg-slate-50/60 hover:bg-slate-100/75 border-slate-200/80 text-slate-600 hover:text-slate-900 font-medium'
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        {checked && (
                          <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 stroke-[2.5]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 3: Class Teacher Assignment */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Class Teacher
                  </label>
                  <span className="text-[11px] text-slate-400">
                    View-only all subjects
                  </span>
                </div>
                <CustomSelect
                  id="map-classteacher-select"
                  fullWidth
                  matchTriggerWidth
                  containerClassName={MODAL_SELECT_CONTAINER_CLASS}
                  triggerClassName="text-xs font-medium text-slate-900 flex-1 min-w-0"
                  value={mapClassTeacher}
                  onChange={(val) => setMapClassTeacher(val)}
                  options={classTeacherSelectOptions}
                />
              </div>

              {mapError && (
                <p className="text-xs text-rose-600 bg-rose-50/90 border border-rose-200/80 rounded-lg px-2.5 py-1.5">
                  {mapError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsMapModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-class-mapping-btn"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-xs transition-colors cursor-pointer"
                >
                  {isSaving ? 'Saving...' : 'Save Assignments'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================
          MODAL 3: DELETE TEACHER CONFIRMATION
         ======================================================================== */}
      {confirmDeleteTeacher && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteTeacher(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Remove Teacher"
            className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Remove Teacher</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setConfirmDeleteTeacher(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Remove{' '}
              <strong className="text-slate-900">{confirmDeleteTeacher.name}</strong> (@
              {confirmDeleteTeacher.username})? They will no longer be able to sign in.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteTeacher(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTeacherConfirm}
                disabled={isSaving}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs cursor-pointer"
              >
                Remove Teacher
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          MODAL 4: TEACHER ASSIGNMENT COVERAGE & CONFLICT MATRIX
         ======================================================================== */}
      {isCoverageModalOpen && (() => {
        const totalClassesCount = coverageMatrix.rows.length;
        const assignedClassTeachersCount = Math.max(
          0,
          totalClassesCount - coverageMatrix.classesMissingClassTeacher
        );
        const totalConflicts =
          coverageMatrix.overlapSlots + coverageMatrix.classesWithClassTeacherConflict;
        const coveragePercent =
          coverageMatrix.totalSlots > 0
            ? Math.round((coverageMatrix.coveredSlots / coverageMatrix.totalSlots) * 100)
            : 0;

        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsCoverageModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Teacher Assignment Coverage"
              data-testid="teacher-coverage-modal"
              className="bg-white border border-slate-200/90 ring-1 ring-slate-900/[0.04] rounded-xl shadow-[0_24px_60px_-16px_rgba(15,23,42,0.28)] w-full max-w-[960px] max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
            >
              {/* Compact Header */}
              <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-white shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[13px] font-semibold text-slate-900 tracking-[-0.01em] truncate">
                    Teacher Assignment Coverage
                  </h3>
                  <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="hidden sm:inline text-[11px] text-slate-500 truncate">
                    Click any cell to assign or edit
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleExportTeachersCsv()}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border border-slate-200/90 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Download className="w-3 h-3 text-slate-500" />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    aria-label="Close coverage modal"
                    onClick={() => setIsCoverageModalOpen(false)}
                    className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Unified Compact Summary + Filter Toolbar */}
              <div className="px-4 sm:px-5 py-2 border-b border-slate-200/75 bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 shrink-0">
                {/* Inline Metrics */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Slots</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {coverageMatrix.coveredSlots}/{coverageMatrix.totalSlots}
                    </span>
                    <div className="hidden sm:block w-12 h-1.5 bg-slate-200/85 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          coveragePercent === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${coveragePercent}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {coveragePercent}%
                    </span>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Class Teachers</span>
                    <span
                      className={`font-mono font-semibold ${
                        coverageMatrix.classesMissingClassTeacher === 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {assignedClassTeachersCount}/{totalClassesCount}
                    </span>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Open</span>
                    <span
                      className={`font-mono font-semibold ${
                        coverageMatrix.unassignedSlots > 0 ? 'text-slate-900' : 'text-emerald-700'
                      }`}
                    >
                      {coverageMatrix.unassignedSlots}
                    </span>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Conflicts</span>
                    <span
                      className={`font-mono font-semibold ${
                        totalConflicts > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {totalConflicts}
                    </span>
                  </div>
                </div>

                {/* Compact Filter + Search */}
                <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/60 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setCoverageFilter('all')}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        coverageFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>All</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {coverageMatrix.rows.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverageFilter('issues')}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        coverageFilter === 'issues'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Gaps</span>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          coverageIssueRowsCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {coverageIssueRowsCount}
                      </span>
                    </button>
                  </div>

                  <div className="relative flex-1 sm:w-44">
                    <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={coverageSearch}
                      onChange={(e) => setCoverageSearch(e.target.value)}
                      placeholder="Filter..."
                      className="w-full h-7 pl-7 pr-6 text-[11px] bg-white border border-slate-200/90 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                    {coverageSearch && (
                      <button
                        type="button"
                        aria-label="Clear coverage search"
                        onClick={() => setCoverageSearch('')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Matrix Viewport */}
              <div className="flex-1 overflow-auto excel-grid-container bg-white">
                {visibleCoverageRows.length === 0 ? (
                  <div className="py-10 px-5 text-center space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      {coverageSearch
                        ? 'No matching classes or teachers'
                        : 'All classes are fully staffed'}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {coverageSearch
                        ? 'Try another search query or reset your filter.'
                        : 'Zero unassigned slots or overlapping conflicts found.'}
                    </p>
                    {coverageSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setCoverageSearch('');
                          setCoverageFilter('all');
                        }}
                        className="mt-1 inline-flex items-center px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100/80 rounded-md cursor-pointer transition-colors"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-20 bg-[#F8FAFC] border-b border-slate-200/80">
                      <tr>
                        <th className="py-2 pl-4 sm:pl-5 pr-2.5 whitespace-nowrap sticky left-0 bg-[#F8FAFC] z-30 border-r border-slate-200/75 text-[11px] font-semibold text-slate-600">
                          Class
                        </th>
                        <th className="py-2 px-2.5 whitespace-nowrap border-r border-slate-200/75 bg-[#F8FAFC] text-[11px] font-semibold text-slate-600">
                          Class Teacher
                        </th>
                        {coverageMatrix.subjects.map((sub) => {
                          const stat = subjectCoverageCounts.get(sub) || {
                            assigned: 0,
                            conflicts: 0,
                            total: totalClassesCount,
                          };
                          const isFull =
                            stat.total > 0 && stat.assigned === stat.total && stat.conflicts === 0;
                          return (
                            <th
                              key={sub}
                              className="py-2 px-2.5 whitespace-nowrap border-r border-slate-100 last:border-r-0"
                            >
                              <div className="flex items-baseline justify-between gap-1.5">
                                <span className="text-[11px] font-semibold text-slate-600">
                                  {sub}
                                </span>
                                <span
                                  className={`text-[10px] font-mono tabular-nums ${
                                    stat.conflicts > 0
                                      ? 'text-rose-600 font-semibold'
                                      : isFull
                                        ? 'text-emerald-600 font-semibold'
                                        : 'text-slate-400 font-normal'
                                  }`}
                                >
                                  {stat.assigned}/{stat.total}
                                </span>
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleCoverageRows.map((row) => {
                        const coveredInRow = row.slots.length - row.unassignedSubjectsCount;
                        const rowFullyStaffed =
                          row.classTeacherStatus === 'assigned' &&
                          row.unassignedSubjectsCount === 0 &&
                          row.overlapSubjectsCount === 0;
                        return (
                          <tr
                            key={row.section}
                            className="group/row even:bg-slate-50/35 hover:bg-blue-50/25 transition-colors"
                          >
                            <td className="py-1.5 pl-4 sm:pl-5 pr-2.5 whitespace-nowrap sticky left-0 bg-white group-even/row:bg-[#FAFBFD] group-hover/row:bg-[#F3F7FE] border-r border-slate-200/75 z-10 transition-colors">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  {formatClassGradeShortLabel(classes, row.section)}
                                </span>
                                <span
                                  className={`text-[10px] font-mono tabular-nums ${
                                    rowFullyStaffed
                                      ? 'text-emerald-600 font-medium'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {coveredInRow}/{row.slots.length}
                                </span>
                              </div>
                            </td>

                            <td
                              className={`p-0 whitespace-nowrap border-r border-slate-200/75 ${
                                row.classTeacherStatus === 'conflict' ? 'bg-rose-50/60' : ''
                              }`}
                            >
                              {row.classTeacherStatus === 'missing' ? (
                                <button
                                  type="button"
                                  title={`Assign a Class Teacher for ${row.section}`}
                                  onClick={() => {
                                    setIsCoverageModalOpen(false);
                                    const preferred =
                                      teachers.find((t) =>
                                        t.assignedClasses.some(
                                          (c) => c.toLowerCase() === row.section.toLowerCase()
                                        )
                                      ) || activeTeacher;
                                    if (preferred) {
                                      openMapModalForTeacher(preferred, {
                                        setClassTeacherSection: row.section,
                                      });
                                    }
                                  }}
                                  className="w-full h-full min-h-[34px] px-2.5 flex items-center gap-1 text-left text-[11px] text-amber-700 hover:text-amber-900 hover:bg-amber-50/80 font-medium cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3 h-3 shrink-0" />
                                  <span>Assign CT</span>
                                </button>
                              ) : row.classTeacherStatus === 'conflict' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const target = teachers.find(
                                      (t) => t.username === row.classTeachers[0].username
                                    );
                                    if (target) {
                                      setIsCoverageModalOpen(false);
                                      openMapModalForTeacher(target);
                                    }
                                  }}
                                  className="w-full h-full min-h-[34px] px-2.5 flex items-center gap-1 text-left text-[11px] text-rose-700 hover:bg-rose-100/70 font-medium cursor-pointer transition-colors"
                                  title={`Conflict: ${row.classTeachers.map((t) => t.name).join(', ')}`}
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span className="truncate max-w-[100px]">
                                    {row.classTeachers.map((t) => t.name).join(' / ')}
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const target = teachers.find(
                                      (t) => t.username === row.classTeachers[0].username
                                    );
                                    if (target) {
                                      setIsCoverageModalOpen(false);
                                      openMapModalForTeacher(target);
                                    }
                                  }}
                                  className="w-full h-full min-h-[34px] px-2.5 flex items-center text-left text-slate-900 hover:text-blue-700 hover:bg-blue-50/70 font-medium cursor-pointer transition-colors"
                                >
                                  <span className="truncate">{row.classTeachers[0].name}</span>
                                </button>
                              )}
                            </td>

                            {row.slots.map((slot) => (
                              <td
                                key={slot.subject}
                                className={`p-0 whitespace-nowrap border-r border-slate-100/80 last:border-r-0 ${
                                  slot.status === 'overlap' ? 'bg-rose-50/60' : ''
                                }`}
                              >
                                {slot.status === 'unassigned' ? (
                                  <button
                                    type="button"
                                    title={`Assign a ${slot.subject} teacher to ${row.section}`}
                                    onClick={() => {
                                      setIsCoverageModalOpen(false);
                                      const matchingSubTeacher = teachers.find(
                                        (t) =>
                                          t.assignedSubject.toLowerCase() ===
                                          slot.subject.toLowerCase()
                                      );
                                      if (matchingSubTeacher) {
                                        openMapModalForTeacher(matchingSubTeacher, {
                                          addClassSection: row.section,
                                        });
                                      } else {
                                        openCreateModal({
                                          subject: slot.subject,
                                          sections: [row.section],
                                        });
                                      }
                                    }}
                                    className="group/slot relative w-full h-full min-h-[34px] px-2.5 flex items-center text-left text-slate-300 hover:text-blue-700 hover:bg-blue-50/70 transition-colors cursor-pointer"
                                  >
                                    <span className="group-hover/slot:opacity-0 transition-opacity">
                                      —
                                    </span>
                                    <span className="absolute inset-0 px-2.5 flex items-center gap-0.5 text-[11px] font-medium text-blue-700 opacity-0 group-hover/slot:opacity-100 transition-opacity">
                                      <Plus className="w-3 h-3 shrink-0" />
                                      <span>Add</span>
                                    </span>
                                  </button>
                                ) : slot.status === 'overlap' ? (
                                  <button
                                    type="button"
                                    title={`Overlap: ${slot.teachers.map((t) => t.name).join(', ')}`}
                                    onClick={() => {
                                      const target = teachers.find(
                                        (t) => t.username === slot.teachers[0].username
                                      );
                                      if (target) {
                                        setIsCoverageModalOpen(false);
                                        openMapModalForTeacher(target);
                                      }
                                    }}
                                    className="w-full h-full min-h-[34px] px-2.5 flex items-center gap-1 text-left text-[11px] text-rose-700 hover:bg-rose-100/70 font-medium cursor-pointer transition-colors"
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    <span className="truncate max-w-[96px]">
                                      {slot.teachers.map((t) => t.name).join(' / ')}
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const target = teachers.find(
                                        (t) => t.username === slot.teachers[0].username
                                      );
                                      if (target) {
                                        setIsCoverageModalOpen(false);
                                        openMapModalForTeacher(target);
                                      }
                                    }}
                                    className="w-full h-full min-h-[34px] px-2.5 flex items-center text-left text-slate-800 hover:text-blue-700 hover:bg-blue-50/70 font-medium cursor-pointer transition-colors"
                                  >
                                    <span className="truncate">{slot.teachers[0].name}</span>
                                  </button>
                                )}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Slim Footer */}
              <div className="px-4 sm:px-5 py-2 border-t border-slate-200/75 bg-[#FAFBFD] flex items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0 tabular-nums">
                <span>
                  {visibleCoverageRows.length} of {coverageMatrix.rows.length} classes ·{' '}
                  {coverageMatrix.subjects.length} subjects
                </span>
                <span className="text-slate-400">Esc to close</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================
          MODAL 5: TEACHER MARKS-SUBMISSION TRACKER
         ======================================================================== */}
      {isProgressModalOpen && (() => {
        const allVisibleExpanded =
          visibleProgressTeachers.length > 0 &&
          visibleProgressTeachers.every((t) => expandedProgressIds.includes(t.teacherId));
        const toggleExpandAll = () => {
          if (allVisibleExpanded) {
            setExpandedProgressIds([]);
          } else {
            setExpandedProgressIds(visibleProgressTeachers.map((t) => t.teacherId));
          }
        };
        const toggleTeacherExpanded = (teacherId: string) => {
          setExpandedProgressIds((prev) =>
            prev.includes(teacherId)
              ? prev.filter((id) => id !== teacherId)
              : [...prev, teacherId]
          );
        };
        const getInitials = (name: string) => {
          const parts = name.trim().split(/\s+/).filter(Boolean);
          if (parts.length === 0) return '?';
          if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
          return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
        };

        return (
          <div
            data-testid="teacher-progress-modal"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
            onClick={() => setIsProgressModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Teacher Marks-Submission Tracker"
              className="w-full max-w-[860px] max-h-[86vh] flex flex-col bg-white border border-slate-200/90 ring-1 ring-slate-900/[0.04] rounded-xl shadow-[0_24px_60px_-16px_rgba(15,23,42,0.28)] overflow-hidden animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Compact Header */}
              <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-white shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[13px] font-semibold text-slate-900 tracking-[-0.01em] truncate">
                    Teacher Marks-Submission Tracker
                  </h3>
                  {progressReport && (
                    <>
                      <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden sm:inline text-[11px] font-medium text-slate-500 truncate">
                        {progressReport.examTitle}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="export-teacher-progress-csv-btn"
                    disabled={isExportingProgress || !progressReport}
                    onClick={() => void handleExportProgressCsv()}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border border-slate-200/90 rounded-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Download className="w-3 h-3 text-slate-500" />
                    {isExportingProgress ? 'Exporting...' : 'Export CSV'}
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingProgress}
                    onClick={() => void loadTeacherProgress(progressExamId || undefined)}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border border-slate-200/90 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3 h-3 text-slate-500 ${isLoadingProgress ? 'animate-spin' : ''}`}
                    />
                    Refresh
                  </button>
                  <button
                    type="button"
                    aria-label="Close submission tracker"
                    onClick={() => setIsProgressModalOpen(false)}
                    className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Single-Line Inline Metrics Ribbon */}
              {progressReport && (
                <div className="px-4 sm:px-5 py-2 border-b border-slate-200/70 bg-[#FAFBFD] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs tabular-nums shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Completion</span>
                    <span
                      className={`font-mono font-semibold ${
                        progressReport.overallCompletionPercent === 100
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {progressReport.overallCompletionPercent}%
                    </span>
                    <div className="w-16 h-1.5 bg-slate-200/85 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          progressReport.overallCompletionPercent === 100
                            ? 'bg-emerald-600'
                            : progressReport.overallCompletionPercent > 0
                              ? 'bg-blue-600'
                              : 'bg-slate-300'
                        }`}
                        style={{ width: `${progressReport.overallCompletionPercent}%` }}
                      />
                    </div>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Finished</span>
                    <span
                      className={`font-mono font-semibold ${
                        progressReport.completedTeachersCount === progressReport.totalTeachers &&
                        progressReport.totalTeachers > 0
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {progressReport.completedTeachersCount}/{progressReport.totalTeachers}
                    </span>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Marks</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {progressTotals.filledMarks}
                      <span className="text-slate-400 font-normal">/{progressTotals.totalMarks}</span>
                    </span>
                  </div>

                  <span className="h-3.5 w-px bg-slate-200/90" aria-hidden="true" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Pending Remarks</span>
                    <span
                      className={`font-mono font-semibold ${
                        progressTotals.pendingRemarks > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {progressTotals.pendingRemarks}
                    </span>
                  </div>
                </div>
              )}

              {/* Compact Controls Row */}
              <div className="px-4 sm:px-5 py-2 border-b border-slate-200/75 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  {progressExamSelectOptions.length > 0 && (
                    <CustomSelect
                      id="progress-exam-select"
                      value={progressExamId || progressReport?.examId || ''}
                      onChange={(next) => {
                        setProgressExamId(next);
                        void loadTeacherProgress(next);
                      }}
                      options={progressExamSelectOptions}
                      containerClassName="flex items-center justify-between gap-2 h-7 bg-slate-50/80 hover:bg-white border border-slate-200/90 hover:border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-lg px-2.5 transition-all duration-150 min-w-[185px]"
                      triggerClassName="text-[11px] font-semibold text-slate-800 flex-1 min-w-0"
                    />
                  )}

                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setProgressFilter('all')}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        progressFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>All</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {progressFilterCounts.all}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProgressFilter('pending')}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        progressFilter === 'pending'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Pending</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {progressFilterCounts.pending}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProgressFilter('complete')}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        progressFilter === 'complete'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Done</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {progressFilterCounts.complete}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {visibleProgressTeachers.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleExpandAll}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {allVisibleExpanded ? 'Collapse all' : 'Expand all'}
                    </button>
                  )}

                  <div className="relative flex-1 sm:w-48">
                    <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={progressSearch}
                      onChange={(e) => setProgressSearch(e.target.value)}
                      placeholder="Search teacher or class..."
                      className="w-full h-7 pl-7 pr-6 text-[11px] bg-white border border-slate-200/90 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                    {progressSearch && (
                      <button
                        type="button"
                        aria-label="Clear teacher search"
                        onClick={() => setProgressSearch('')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact 4-Column Table Viewport */}
              <div className="flex-1 overflow-y-auto overflow-x-auto excel-grid-container bg-white">
                {isLoadingProgress && !progressReport ? (
                  <div className="divide-y divide-slate-100">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="px-5 py-3 flex items-center gap-4 animate-pulse">
                        <div className="w-6 h-6 rounded-md bg-slate-100 shrink-0" />
                        <div className="h-3 w-28 bg-slate-100 rounded" />
                        <div className="h-2.5 w-36 bg-slate-100 rounded" />
                        <div className="h-3 flex-1 bg-slate-100 rounded" />
                      </div>
                    ))}
                  </div>
                ) : progressReport ? (
                  visibleProgressTeachers.length === 0 ? (
                    <div className="py-10 px-5 text-center space-y-1.5">
                      <div className="text-xs font-semibold text-slate-800">
                        No matching teachers in this view
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {progressFilter !== 'all' || progressSearch
                          ? 'Try clearing your status filter or search query.'
                          : 'Add teachers and assign classes to track submission progress.'}
                      </p>
                      {(progressFilter !== 'all' || progressSearch) && (
                        <button
                          type="button"
                          onClick={() => {
                            setProgressFilter('all');
                            setProgressSearch('');
                          }}
                          className="mt-1 inline-flex items-center px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100/80 rounded-md cursor-pointer transition-colors"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  ) : (
                    <table className="w-full min-w-[640px] table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[33%]" />
                        <col className="w-[29%]" />
                        <col className="w-[18%]" />
                        <col className="w-[20%]" />
                      </colgroup>
                      <thead className="sticky top-0 z-10 bg-[#F8FAFC] border-b border-slate-200/80">
                        <tr className="text-[11px] font-semibold text-slate-500">
                          <th className="py-2 pl-4 sm:pl-5 pr-3 whitespace-nowrap">
                            Teacher &amp; Subject
                          </th>
                          <th className="py-2 px-3 whitespace-nowrap">Marks Progress</th>
                          <th className="py-2 px-3 whitespace-nowrap">Remarks</th>
                          <th className="py-2 pl-3 pr-4 sm:pr-5 whitespace-nowrap text-right">
                            Classes
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {visibleProgressTeachers.map((t) => {
                          const isExpanded = expandedProgressIds.includes(t.teacherId);
                          const isComplete = t.completionPercent === 100;

                          return (
                            <React.Fragment key={t.teacherId}>
                              <tr
                                onClick={() => toggleTeacherExpanded(t.teacherId)}
                                className={`transition-colors cursor-pointer ${
                                  isExpanded
                                    ? 'bg-blue-50/35 hover:bg-blue-50/50'
                                    : 'hover:bg-slate-50/80'
                                }`}
                              >
                                {/* Teacher & Subject */}
                                <td className="py-2.5 pl-4 sm:pl-5 pr-3 align-middle">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`shrink-0 ${
                                        isExpanded ? 'text-blue-600' : 'text-slate-400'
                                      }`}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                    </span>
                                    <div
                                      className={`w-6 h-6 rounded-md text-[10px] font-semibold flex items-center justify-center shrink-0 ${
                                        isComplete
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                          : 'bg-slate-100 text-slate-700 border border-slate-200/70'
                                      }`}
                                    >
                                      {getInitials(t.name)}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-baseline gap-1.5 min-w-0">
                                        <span className="font-semibold text-slate-900 truncate">
                                          {t.name}
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-mono truncate">
                                          @{t.username}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {t.primarySubject} · {t.assignedPairsCount}{' '}
                                        {t.assignedPairsCount === 1 ? 'class' : 'classes'}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                {/* Single-Line Marks Progress */}
                                <td className="py-2.5 px-3 align-middle">
                                  <div className="flex items-center gap-2.5">
                                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          isComplete
                                            ? 'bg-emerald-600'
                                            : t.completionPercent > 0
                                              ? 'bg-blue-600'
                                              : 'bg-slate-300'
                                        }`}
                                        style={{ width: `${t.completionPercent}%` }}
                                      />
                                    </div>
                                    <span
                                      className={`w-8 text-right text-[11px] font-mono font-semibold shrink-0 ${
                                        isComplete
                                          ? 'text-emerald-700'
                                          : t.completionPercent > 0
                                            ? 'text-blue-700'
                                            : 'text-slate-700'
                                      }`}
                                    >
                                      {t.completionPercent}%
                                    </span>
                                    <span className="w-12 text-right text-[11px] text-slate-400 font-mono shrink-0">
                                      {t.filledMarkCells}/{t.totalMarkCells}
                                    </span>
                                  </div>
                                </td>

                                {/* Remarks */}
                                <td className="py-2.5 px-3 align-middle">
                                  {t.classTeacherOf ? (
                                    <div className="truncate">
                                      <span
                                        className={`font-medium ${
                                          t.pendingRemarksCount === 0
                                            ? 'text-emerald-700'
                                            : 'text-amber-700'
                                        }`}
                                      >
                                        {t.pendingRemarksCount === 0
                                          ? 'Done'
                                          : `${t.pendingRemarksCount} left`}
                                      </span>
                                      <span className="text-[11px] text-slate-400">
                                        {' '}
                                        · {t.classTeacherOf}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>

                                {/* Compact Classes Status + Toggle */}
                                <td className="py-2.5 pl-3 pr-4 sm:pr-5 align-middle text-right">
                                  {t.pendingPairs.length === 0 ? (
                                    <span className="inline-flex items-center justify-end gap-1 text-[11px] text-emerald-700 font-medium">
                                      <Check className="w-3 h-3 shrink-0" />
                                      <span>All done</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center justify-end gap-2 text-[11px]">
                                      <span className="text-slate-600">
                                        {t.pendingPairs.length} pending
                                      </span>
                                      <span
                                        className={`font-medium ${
                                          isExpanded ? 'text-blue-700' : 'text-slate-400'
                                        }`}
                                      >
                                        {isExpanded ? 'Hide' : 'View'}
                                      </span>
                                    </span>
                                  )}
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-[#F8FAFC]">
                                  <td
                                    colSpan={4}
                                    className="py-2.5 pl-11 pr-4 sm:pr-5 border-t border-slate-200/70"
                                  >
                                    {t.assignments.length === 0 ? (
                                      <div className="text-[11px] text-slate-500">
                                        No class-subject assignments configured.
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {t.assignments.map((a) => {
                                          const done = a.completionPercent === 100;
                                          return (
                                            <div
                                              key={`${a.section}-${a.subject}`}
                                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200/75 rounded-lg"
                                            >
                                              <div className="min-w-0">
                                                <div className="text-[11px] font-semibold text-slate-800 truncate">
                                                  {a.gradeLabel || a.section}
                                                </div>
                                                <div className="text-[10px] text-slate-400 font-mono truncate">
                                                  {a.filledCells}/{a.totalCells} · {a.subject}
                                                </div>
                                              </div>
                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <div className="w-9 h-1 bg-slate-100 rounded-full overflow-hidden">
                                                  <div
                                                    className={`h-full rounded-full ${
                                                      done
                                                        ? 'bg-emerald-600'
                                                        : a.completionPercent > 0
                                                          ? 'bg-blue-600'
                                                          : 'bg-slate-300'
                                                    }`}
                                                    style={{ width: `${a.completionPercent}%` }}
                                                  />
                                                </div>
                                                <span
                                                  className={`w-7 text-right text-[10px] font-mono font-semibold ${
                                                    done
                                                      ? 'text-emerald-700'
                                                      : a.completionPercent > 0
                                                        ? 'text-blue-700'
                                                        : 'text-slate-600'
                                                  }`}
                                                >
                                                  {a.completionPercent}%
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  )
                ) : (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Submission tracker unavailable.
                  </div>
                )}
              </div>

              {/* Slim Footer */}
              <div className="px-4 sm:px-5 py-2 border-t border-slate-200/75 bg-[#FAFBFD] flex items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0 tabular-nums">
                <span>
                  {progressReport
                    ? `${visibleProgressTeachers.length} of ${progressReport.teachers.length} teachers · Click any row for classes`
                    : 'Teacher submission summary'}
                </span>
                <span className="text-slate-400">Esc to close</span>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
