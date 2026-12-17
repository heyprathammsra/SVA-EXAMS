'use client';

import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Check,
  CheckCircle2,
  RotateCcw,
  Layers,
  X,
  Eraser,
  Lock,
  CalendarRange,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { resilientImport } from '@/lib/resilient-dynamic';
import SchoolServerDatabaseCard from '@/components/SchoolServerDatabaseCard';
import SecurityAuditTrailCard from '@/components/SecurityAuditTrailCard';
import TotalCalculationFormulaCard from '@/components/TotalCalculationFormulaCard';

const AcademicSessionManagerModal = dynamic(
  () => resilientImport(() => import('@/components/AcademicSessionManagerModal')),
  { ssr: false }
);
const ClassesStudentsManager = dynamic(
  () => resilientImport(() => import('@/components/ClassesStudentsManager')),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white border border-slate-200/85 rounded-2xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] animate-pulse">
        <div className="flex items-center justify-between gap-3 min-h-[38px]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-slate-100" />
            <div className="h-4 w-36 rounded bg-slate-100" />
          </div>
          <div className="h-8 w-28 rounded-xl bg-slate-100" />
        </div>
      </div>
    ),
  }
);
const TeacherAccessManager = dynamic(
  () => resilientImport(() => import('@/components/TeacherAccessManager')),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white border border-slate-200/85 rounded-2xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] animate-pulse">
        <div className="flex items-center justify-between gap-3 min-h-[38px]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-slate-100" />
            <div className="h-4 w-32 rounded bg-slate-100" />
          </div>
          <div className="h-8 w-28 rounded-xl bg-slate-100" />
        </div>
      </div>
    ),
  }
);
const StudentInfoSheet = dynamic(
  () => resilientImport(() => import('@/components/StudentInfoSheet')),
  { ssr: false }
);
import {
  ClassDefinition,
  DEFAULT_SVA_CLASSES,
  ExamConfig,
  SubjectConfig,
  InternalComponentConfig,
  StudentReportRow,
  getDefaultSubjectComponents,
  getEffectiveExamConfigForClass,
  isPtExam,
} from '@/lib/report-card-types';
import {
  formatClassGradeShortLabel,
  getGradeForSection,
  scaleComponentsToMaxMarks,
} from '@/lib/erp-persistence';
import { resolveLiveCoScholasticExamIds } from '@/lib/teacher-permissions';
import type { BulkStudentCandidate } from '@/lib/student-bulk-import';

interface AdminConfigPanelProps {
  examConfigs: Record<string, ExamConfig>;
  activeExamId: string;
  liveExamId?: string;
  liveCoScholasticExamIds?: string[];
  academicSession?: string;
  onSetLiveExam?: (examId: string) => void;
  onSetLiveCoScholasticExams?: (examIds: string[]) => void;
  selectedClass?: string;
  classes?: ClassDefinition[];
  onAddClass?: (grade: string, section: string) => boolean;
  onEditClass?: (classId: string, nextGrade: string, nextSection: string) => boolean;
  onDeleteClass?: (classId: string) => boolean;
  onAddStudentFromSettings?: (input: {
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
  }) => void;
  onUpdateStudent?: (studentId: string, patch: Partial<StudentReportRow>) => void;
  onUpdateStudentsBatch?: (
    patchesByStudentId: Record<string, Partial<StudentReportRow>>
  ) => void;
  onAddStudentsBatch?: (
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
  ) => void;
  onBulkImportStudents?: (params: {
    targetSection: string;
    replaceExisting: boolean;
    candidates: BulkStudentCandidate[];
  }) => void;
  onBulkUpdateAttendanceOutOf?: (section: string, outOf: string) => void;
  onDeleteStudent?: (studentId: string) => void;
  onUpdateExamConfig: (examId: string, updated: ExamConfig, classScope?: string) => void;
  onRenameSubject?: (
    examId: string,
    oldName: string,
    newName: string,
    classScope?: string
  ) => void;
  onCreateNewExam: (newExam: ExamConfig) => void;
  onDeleteExam: (examId: string) => void;
  onSetActiveExam: (examId: string) => void;
  onResetDefaults: () => void;
  onOpenClearMarksRemarks?: () => void;
  onApplyLinkedInternalExam?: (
    targetExamId: string,
    targetSubjectScope: string,
    component: InternalComponentConfig,
    classScope?: string
  ) => void;
  showToast: (msg: string) => void;
  spreadsheetId?: string;
  setSpreadsheetId?: (id: string) => void;
  sheetsSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncTime?: string | null;
  onGasUrlSaved?: () => void;
  onBackupRestored?: () => void;
  onDataRefresh?: () => void;
  students?: StudentReportRow[];
  exportExam?: string;
  setExportExam?: (val: string) => void;
  exportClass?: string;
  setExportClass?: (val: string) => void;
  exportSubjectScope?: string;
  setExportSubjectScope?: (val: string) => void;
  onCustomMatrixExport?: () => void;
  svaAllClasses?: readonly string[] | string[];
  svaSubjects?: SubjectConfig[];
  getClassGradeLabel?: (clsName: string) => string;
  teacherMappingsVersion?: number;
}

const PRESET_SUBJECTS = [
  'English',
  'Hindi',
  'Marathi',
  'Maths',
  'Science',
  'Social Science',
  'Computer Science',
];

function buildSpecificClassOptions(
  classes: ClassDefinition[]
): { value: string; label: string; group: string }[] {
  const byGrade = new Map<string, string[]>();
  classes.forEach((c) => {
    const arr = byGrade.get(c.grade) || [];
    arr.push(c.section);
    byGrade.set(c.grade, arr);
  });
  return [
    ...classes.map((c) => ({
      value: c.section,
      label: formatClassGradeShortLabel(classes, c.section),
      group: 'Classes (Sections)',
    })),
    ...Array.from(byGrade.entries()).map(([grade, sections]) => ({
      value: grade,
      label: `${grade} (${sections.join(' & ')})`,
      group: 'Whole Grades',
    })),
  ];
}

export default function AdminConfigPanel({
  examConfigs,
  activeExamId,
  liveExamId,
  liveCoScholasticExamIds,
  academicSession = '2025-2026',
  onSetLiveExam,
  onSetLiveCoScholasticExams,
  selectedClass,
  classes = DEFAULT_SVA_CLASSES,
  onAddClass,
  onEditClass,
  onDeleteClass,
  onAddStudentFromSettings,
  onUpdateStudent,
  onUpdateStudentsBatch,
  onAddStudentsBatch,
  onBulkImportStudents,
  onBulkUpdateAttendanceOutOf,
  onDeleteStudent,
  onUpdateExamConfig,
  onRenameSubject,
  onCreateNewExam,
  onDeleteExam,
  onSetActiveExam,
  onResetDefaults,
  onOpenClearMarksRemarks,
  onApplyLinkedInternalExam,
  showToast,
  sheetsSyncStatus = 'idle',
  lastSyncTime = null,
  onBackupRestored,
  onDataRefresh,
  students = [],
  exportExam,
  setExportExam,
  exportClass,
  setExportClass,
  exportSubjectScope,
  setExportSubjectScope,
  onCustomMatrixExport,
  svaAllClasses = [],
  svaSubjects = [],
  getClassGradeLabel = (c) => c,
  teacherMappingsVersion = 0,
}: AdminConfigPanelProps) {
  const [activeSheetSection, setActiveSheetSection] = useState<string | null>(null);
  const [isSessionsModalOpen, setIsSessionsModalOpen] = useState(false);
  const specificClassOptions = React.useMemo(
    () => buildSpecificClassOptions(classes),
    [classes]
  );
  const getClassDisplayLabel = React.useCallback(
    (scope: string): string => {
      if (!scope || scope === 'ALL' || scope === 'all') return 'All Classes';
      const found = specificClassOptions.find((o) => o.value === scope);
      return found ? found.label : scope;
    },
    [specificClassOptions]
  );
  const [editingExamId, setEditingExamId] = useState<string>(activeExamId);
  const [selectedSplitSubject, setSelectedSplitSubject] = useState<string>('ALL');

  const [draftSubjectNames, setDraftSubjectNames] = useState<Record<number, string>>({});
  const [draftNumbers, setDraftNumbers] = useState<Record<string, string>>({});

  // Keep editingExamId synchronized if activeExamId changes in other tabs
  const [prevActiveExamId, setPrevActiveExamId] = useState<string>(activeExamId);
  if (prevActiveExamId !== activeExamId) {
    setPrevActiveExamId(activeExamId);
    setEditingExamId(activeExamId);
    setDraftSubjectNames({});
    setDraftNumbers({});
  }

  // Class Scope state: 'ALL' (All Classes) vs 'SPECIFIC' (Specific Class)
  const [classScopeMode, setClassScopeMode] = useState<'ALL' | 'SPECIFIC'>('ALL');
  const [selectedSpecificClass, setSelectedSpecificClass] = useState<string>(
    selectedClass && selectedClass !== 'all' ? selectedClass : classes[0]?.section || ''
  );

  const [prevSelectedClass, setPrevSelectedClass] = useState<string | undefined>(selectedClass);
  if (prevSelectedClass !== selectedClass) {
    setPrevSelectedClass(selectedClass);
    if (selectedClass && selectedClass !== 'all') {
      setSelectedSpecificClass(selectedClass);
    }
  }
  if (
    specificClassOptions.length > 0 &&
    !specificClassOptions.some((o) => o.value === selectedSpecificClass)
  ) {
    setSelectedSpecificClass(specificClassOptions[0].value);
  }

  const activeClassScope = classScopeMode === 'ALL' ? 'ALL' : selectedSpecificClass;

  const [prevScopeResetKey, setPrevScopeResetKey] = useState<string>(`${editingExamId}::${activeClassScope}`);
  const currentScopeResetKey = `${editingExamId}::${activeClassScope}`;
  if (prevScopeResetKey !== currentScopeResetKey) {
    setPrevScopeResetKey(currentScopeResetKey);
    setDraftSubjectNames({});
    setDraftNumbers({});
  }

  // Create New Exam Modal state
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [newExamTitle, setNewExamTitle] = useState<string>('');
  const [newExamCode, setNewExamCode] = useState<string>('');
  const [newExamDefaultMax, setNewExamDefaultMax] = useState<number>(100);
  const [newExamMaxInput, setNewExamMaxInput] = useState<string>('100');
  const [newExamWithInternals, setNewExamWithInternals] = useState<boolean>(true);

  const baseConfig: ExamConfig =
    examConfigs[editingExamId] || examConfigs[activeExamId] || Object.values(examConfigs)[0];

  const currentConfig: ExamConfig = React.useMemo(
    () => getEffectiveExamConfigForClass(baseConfig, activeClassScope, classes),
    [baseConfig, activeClassScope, classes]
  );

  if (
    selectedSplitSubject !== 'ALL' &&
    !currentConfig.subjects.some((s) => s.name === selectedSplitSubject)
  ) {
    setSelectedSplitSubject('ALL');
  }

  const handleSelectExamToEdit = (examId: string) => {
    setEditingExamId(examId);
    onSetActiveExam(examId);
  };

  const handleConfigChange = (updater: (prev: ExamConfig) => ExamConfig) => {
    if (activeClassScope === 'ALL') {
      const updatedBase = updater(baseConfig);
      const subjectsChanged = updatedBase.subjects !== baseConfig.subjects;
      const formulaChanged =
        updatedBase.totalFormula !== baseConfig.totalFormula ||
        updatedBase.customFormula !== baseConfig.customFormula;
      const criteriaChanged = updatedBase.resultCriteria !== baseConfig.resultCriteria;
      let nextOverrides = baseConfig.classOverrides;
      if ((subjectsChanged || formulaChanged || criteriaChanged) && nextOverrides) {
        const cleaned: Record<string, any> = {};
        Object.entries(nextOverrides).forEach(([k, ov]) => {
          const nextOv = { ...(ov || {}) };
          if (subjectsChanged) delete nextOv.subjects;
          if (formulaChanged) {
            delete nextOv.totalFormula;
            delete nextOv.customFormula;
          }
          if (criteriaChanged) delete nextOv.resultCriteria;
          if (Object.keys(nextOv).length > 0) {
            cleaned[k] = nextOv;
          }
        });
        nextOverrides = Object.keys(cleaned).length > 0 ? cleaned : undefined;
      }
      onUpdateExamConfig(
        baseConfig.id,
        {
          ...updatedBase,
          classOverrides: nextOverrides,
        },
        'ALL'
      );
    } else {
      const updatedForClass = updater(currentConfig);
      const prevOverride = baseConfig.classOverrides?.[activeClassScope] || {};
      const formulaChanged =
        updatedForClass.totalFormula !== currentConfig.totalFormula ||
        updatedForClass.customFormula !== currentConfig.customFormula;
      const subjectsChanged = updatedForClass.subjects !== currentConfig.subjects;
      const criteriaChanged = updatedForClass.resultCriteria !== currentConfig.resultCriteria;

      const nextClassOverride = {
        ...prevOverride,
        ...(formulaChanged
          ? {
              totalFormula: updatedForClass.totalFormula,
              customFormula: updatedForClass.customFormula,
            }
          : {}),
        ...(subjectsChanged
          ? {
              subjects: updatedForClass.subjects.map((s) => ({
                ...s,
                components: s.components ? s.components.map((c) => ({ ...c })) : undefined,
              })),
            }
          : {}),
        ...(criteriaChanged
          ? {
              resultCriteria: updatedForClass.resultCriteria,
            }
          : {}),
      };

      const nextOverrides = {
        ...(baseConfig.classOverrides || {}),
        [activeClassScope]: nextClassOverride,
      };

      // If user edited a whole grade (e.g. 'Class 9'), also sync its constituent sections if they had overrides
      if (activeClassScope.startsWith('Class ')) {
        Object.keys(nextOverrides).forEach((k) => {
          if (k !== activeClassScope && getGradeForSection(classes, k) === activeClassScope) {
            delete nextOverrides[k];
          }
        });
      }
      onUpdateExamConfig(
        baseConfig.id,
        {
          ...baseConfig,
          name: updatedForClass.name,
          classOverrides: nextOverrides,
        },
        activeClassScope
      );
    }
  };

  const handleResetClassOverride = (clsKey: string) => {
    if (!baseConfig.classOverrides?.[clsKey]) return;
    const nextOverrides = { ...baseConfig.classOverrides };
    delete nextOverrides[clsKey];
    onUpdateExamConfig(
      baseConfig.id,
      {
        ...baseConfig,
        classOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
      },
      clsKey
    );
    showToast(`Reset ${getClassDisplayLabel(clsKey)} to All Classes settings`);
  };

  // Get components for a subject
  const getSubjectComponents = (sub: SubjectConfig): InternalComponentConfig[] => {
    if (sub.components && sub.components.length > 0) {
      return sub.components;
    }
    if (
      currentConfig.id === 'SA-1' ||
      currentConfig.id === 'SA-2' ||
      sub.maxMarks === 100
    ) {
      return getDefaultSubjectComponents(sub.name, currentConfig.code || currentConfig.id);
    }
    return [
      {
        key: 'writtenExam',
        label: `${currentConfig.code || currentConfig.id} Main Exam`,
        maxMarks: sub.maxMarks,
        isMainExam: true,
      },
    ];
  };

  const activeSplitSubjectObj: SubjectConfig =
    (selectedSplitSubject !== 'ALL'
      ? currentConfig.subjects.find((s) => s.name === selectedSplitSubject)
      : currentConfig.subjects[0]) ||
    currentConfig.subjects[0] || {
      name: 'English',
      maxMarks: 100,
      passMarks: 33,
    };

  const activeComponents = getSubjectComponents(activeSplitSubjectObj);
  const activeSplitTotal = activeComponents.reduce(
    (sum, c) => sum + (Number(c.maxMarks) || 0),
    0
  );

  const updateComponentsForScope = (
    updater: (
      currentComps: InternalComponentConfig[],
      sub: SubjectConfig
    ) => InternalComponentConfig[]
  ) => {
    handleConfigChange((prev) => {
      const nextSubjects = prev.subjects.map((sub) => {
        if (selectedSplitSubject !== 'ALL' && sub.name !== selectedSplitSubject) {
          return sub;
        }
        const currentComps = [...getSubjectComponents(sub)];
        const updatedComps = updater(currentComps, sub);
        const newTotal = updatedComps.reduce(
          (sum, c) => sum + (Number(c.maxMarks) || 0),
          0
        );
        return {
          ...sub,
          components: updatedComps,
          maxMarks: newTotal > 0 ? newTotal : sub.maxMarks,
          passMarks:
            newTotal > 0 ? Math.round(newTotal * 0.33) : sub.passMarks,
        };
      });
      return { ...prev, subjects: nextSubjects };
    });
  };

  const handleEditSplitRow = (
    compIndex: number,
    updates: Partial<InternalComponentConfig>
  ) => {
    const targetComp = activeComponents[compIndex];
    if (!targetComp) return;

    updateComponentsForScope((comps) => {
      const idx =
        compIndex < comps.length
          ? compIndex
          : comps.findIndex((c) => c.key === targetComp.key);
      if (idx === -1) return comps;
      const next = [...comps];
      next[idx] = { ...next[idx], ...updates };
      return next;
    });

    if (updates.linkedExamId && updates.linkedExamId !== 'manual' && onApplyLinkedInternalExam) {
      const updatedComp: InternalComponentConfig = {
        ...targetComp,
        ...updates,
      };
      onApplyLinkedInternalExam(
        currentConfig.id,
        selectedSplitSubject === 'ALL' ? 'ALL' : selectedSplitSubject,
        updatedComp,
        activeClassScope
      );
      showToast(`Linked "${updatedComp.label}" to ${updates.linkedExamId}`);
    }
  };

  const handleAddInternalColumn = () => {
    const newKey = `internal_col_${activeComponents.length + 1}`;
    const newComp: InternalComponentConfig = {
      key: newKey,
      label: 'Internal Assessment',
      maxMarks: 10,
      isMainExam: false,
    };

    updateComponentsForScope((comps) => {
      const mainIdx = comps.findIndex((c) => c.isMainExam);
      if (mainIdx === -1) {
        return [...comps, newComp];
      }
      const next = [...comps];
      next.splice(mainIdx, 0, newComp);
      return next;
    });

    showToast('Added internal column');
  };

  const handleQuickAddExistingExam = (sourceExamId: string) => {
    if (!sourceExamId || sourceExamId === 'none') return;
    const newKey = `linked_${sourceExamId.toLowerCase().replace(/[^a-z0-9]/g, '')}_${
      activeComponents.length + 1
    }`;
    const newComp: InternalComponentConfig = {
      key: newKey,
      label: sourceExamId,
      maxMarks: 10,
      isMainExam: false,
      linkedExamId: sourceExamId,
    };

    updateComponentsForScope((comps) => {
      const mainIdx = comps.findIndex((c) => c.isMainExam);
      const next = [...comps];
      if (mainIdx !== -1 && next[mainIdx].maxMarks > 20) {
        next[mainIdx] = {
          ...next[mainIdx],
          maxMarks: next[mainIdx].maxMarks - 10,
        };
      }
      if (mainIdx === -1) {
        next.push(newComp);
      } else {
        next.splice(mainIdx, 0, newComp);
      }
      return next;
    });

    if (onApplyLinkedInternalExam) {
      onApplyLinkedInternalExam(
        currentConfig.id,
        selectedSplitSubject === 'ALL' ? 'ALL' : selectedSplitSubject,
        newComp,
        activeClassScope
      );
    }

    showToast(`Linked and combined ${sourceExamId}`);
  };

  const handleDeleteSplitRow = (compIndex: number) => {
    if (activeComponents.length <= 1) {
      showToast('At least 1 exam column is required');
      return;
    }
    const targetComp = activeComponents[compIndex];
    updateComponentsForScope((comps) => {
      if (comps.length <= 1) return comps;
      const idx =
        compIndex < comps.length
          ? compIndex
          : comps.findIndex((c) => c.key === targetComp?.key);
      if (idx === -1) return comps;
      return comps.filter((_, i) => i !== idx);
    });
    showToast(`Removed "${targetComp?.label || 'Column'}"`);
  };

  const handleSetSplitMode = (mode: 'single' | 'split') => {
    if (mode === 'single') {
      handleConfigChange((prev) => ({
        ...prev,
        subjects: prev.subjects.map((sub) => ({
          ...sub,
          components: [
            {
              key: 'writtenExam',
              label: `${prev.code || prev.id} Exam`,
              maxMarks: sub.maxMarks,
              isMainExam: true,
            },
          ],
        })),
      }));
      showToast('Switched to single mark mode');
    } else {
      handleConfigChange((prev) => ({
        ...prev,
        subjects: prev.subjects.map((sub) => ({
          ...sub,
          maxMarks: 100,
          passMarks: 33,
          components: getDefaultSubjectComponents(
            sub.name,
            prev.code || prev.id
          ),
        })),
      }));
      showToast('Switched to internal + main exam split');
    }
  };

  const handleSubjectChange = (
    index: number,
    field: keyof SubjectConfig,
    value: any
  ) => {
    const previousName = currentConfig.subjects[index]?.name;
    handleConfigChange((prev) => {
      const nextSubjects = [...prev.subjects];
      const currentSub = { ...nextSubjects[index], [field]: value };

      if (field === 'maxMarks' && typeof value === 'number') {
        currentSub.passMarks = Math.round(value * 0.33);
        if (currentSub.components && currentSub.components.length > 0) {
          currentSub.components = scaleComponentsToMaxMarks(
            currentSub.components,
            value
          );
        }
      }
      nextSubjects[index] = currentSub;
      return { ...prev, subjects: nextSubjects };
    });
    if (
      field === 'name' &&
      typeof value === 'string' &&
      previousName &&
      previousName !== value
    ) {
      onRenameSubject?.(baseConfig.id, previousName, value, activeClassScope);
    }
  };

  const handleAddSubject = () => {
    handleConfigChange((prev) => {
      const existingNames = new Set(prev.subjects.map((s) => s.name.toLowerCase()));
      const nextPreset =
        PRESET_SUBJECTS.find((p) => !existingNames.has(p.toLowerCase())) ||
        `Subject ${prev.subjects.length + 1}`;
      const defaultMax = prev.subjects[0]?.maxMarks || 100;
      const defaultPass = Math.round(defaultMax * 0.33);
      return {
        ...prev,
        subjects: [
          ...prev.subjects,
          {
            name: nextPreset,
            maxMarks: defaultMax,
            passMarks: defaultPass,
            includedInTotal: true,
            components:
              defaultMax === 100
                ? getDefaultSubjectComponents(nextPreset, prev.code || prev.id)
                : [
                    {
                      key: 'writtenExam',
                      label: `${prev.code || prev.id} Main Exam`,
                      maxMarks: defaultMax,
                      isMainExam: true,
                    },
                  ],
          },
        ],
      };
    });
    showToast('Added subject');
  };

  const handleRemoveSubject = (index: number) => {
    if (currentConfig.subjects.length <= 1) {
      showToast('Exam must have at least one subject');
      return;
    }
    setDraftSubjectNames({});
    setDraftNumbers({});
    handleConfigChange((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((_, idx) => idx !== index),
    }));
  };

  const applyAllSubjectMaxMarks = (maxMarks: number) => {
    const passMarks = Math.round(maxMarks * 0.33);
    handleConfigChange((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => ({
        ...s,
        maxMarks,
        passMarks,
        components:
          maxMarks === 100
            ? getDefaultSubjectComponents(s.name, prev.code || prev.id)
            : [
                {
                  key: 'writtenExam',
                  label: `${prev.code || prev.id} Main Exam`,
                  maxMarks,
                  isMainExam: true,
                },
              ],
      })),
    }));
    showToast(`Set all subjects to ${maxMarks} marks`);
  };

  const handleCreateExamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = newExamCode.trim().toUpperCase();
    const title = newExamTitle.trim() || code;
    if (!code) {
      showToast('Please enter an exam code');
      return;
    }
    if (examConfigs[code]) {
      showToast(`Exam "${code}" already exists`);
      return;
    }

    const parsedMax = parseInt(newExamMaxInput, 10);
    const safeDefaultMax =
      !isNaN(parsedMax) && parsedMax > 0
        ? Math.min(500, Math.max(5, parsedMax))
        : Math.min(500, Math.max(5, newExamDefaultMax || 100));
    const pass = Math.round(safeDefaultMax * 0.33);
    const newExam: ExamConfig = {
      id: code,
      code,
      name: title.includes(code) ? title : `${code} (${title})`,
      totalFormula: 'SUM',
      subjects: PRESET_SUBJECTS.map((name) => {
        const baseComps = getDefaultSubjectComponents(name, code);
        const components = newExamWithInternals
          ? safeDefaultMax === 100
            ? baseComps
            : scaleComponentsToMaxMarks(baseComps, safeDefaultMax)
          : [
              {
                key: 'writtenExam',
                label: `${code} Main Exam`,
                maxMarks: safeDefaultMax,
                isMainExam: true,
              },
            ];
        return {
          name,
          maxMarks: safeDefaultMax,
          passMarks: pass,
          includedInTotal: true,
          components,
        };
      }),
    };

    onCreateNewExam(newExam);
    setEditingExamId(code);
    setIsCreatingNew(false);
    setNewExamTitle('');
    setNewExamCode('');
    setNewExamDefaultMax(100);
    setNewExamMaxInput('100');
  };

  const otherExams = Object.values(examConfigs).filter(
    (ex) => ex.id !== currentConfig.id
  );
  const hasInternalSplit = activeComponents.length > 1;
  const customizedClassKeys = Object.keys(baseConfig.classOverrides || {});
  const hasActiveClassOverride =
    activeClassScope !== 'ALL' && Boolean(baseConfig.classOverrides?.[activeClassScope]);

  const renderClassScopeControl = () => (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
        <button
          type="button"
          onClick={() => setClassScopeMode('ALL')}
          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
            classScopeMode === 'ALL'
              ? 'bg-white text-slate-900 font-semibold shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Classes
        </button>
        <button
          type="button"
          onClick={() => setClassScopeMode('SPECIFIC')}
          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
            classScopeMode === 'SPECIFIC'
              ? 'bg-white text-slate-900 font-semibold shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Specific Class
        </button>
      </div>

      {classScopeMode === 'SPECIFIC' && (
        <div className="flex items-center gap-1.5 animate-in fade-in duration-150">
          <select
            value={selectedSpecificClass}
            onChange={(e) => setSelectedSpecificClass(e.target.value)}
            aria-label="Select Specific Class"
            className="text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1 focus:outline-none focus:border-blue-600 cursor-pointer shadow-xs"
          >
            <optgroup label="Classes (Sections)">
              {specificClassOptions.filter((o) => o.group === 'Classes (Sections)').map(
                (opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                )
              )}
            </optgroup>
            <optgroup label="Whole Grades">
              {specificClassOptions.filter((o) => o.group === 'Whole Grades').map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          </select>

          {hasActiveClassOverride && (
            <button
              type="button"
              onClick={() => handleResetClassOverride(activeClassScope)}
              title="Reset this class back to All Classes settings"
              className="text-[11px] text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Reset Class
            </button>
          )}
        </div>
      )}
    </div>
  );

  const activeSheetClassDef = activeSheetSection
    ? classes.find((c) => c.section === activeSheetSection) || null
    : null;

  if (activeSheetClassDef) {
    return (
      <div className="w-full min-w-0 max-w-7xl mx-auto pb-20">
        <StudentInfoSheet
          classDef={activeSheetClassDef}
          classes={classes}
          students={students}
          onSwitchClass={(sec) => setActiveSheetSection(sec)}
          onClose={() => setActiveSheetSection(null)}
          onUpdateStudent={(studentId, patch) =>
            onUpdateStudent?.(studentId, patch)
          }
          onUpdateStudentsBatch={(patches) =>
            onUpdateStudentsBatch?.(patches)
          }
          onAddStudentsBatch={(inputs) =>
            onAddStudentsBatch?.(inputs)
          }
          onBulkImportStudents={(params) =>
            onBulkImportStudents?.(params)
          }
          onBulkUpdateAttendanceOutOf={(section, outOf) =>
            onBulkUpdateAttendanceOutOf?.(section, outOf)
          }
          onAddStudent={(input) => onAddStudentFromSettings?.(input)}
          onDeleteStudent={(studentId) => onDeleteStudent?.(studentId)}
          onDataRefresh={onDataRefresh || onBackupRestored}
          showToast={showToast}
        />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto space-y-5 pb-16">
      {/* Page Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900">
            Settings
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 mt-0.5 font-normal">
            Manage classes, student sheets, teacher access, exams, and passing rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="open-academic-sessions-btn"
            onClick={() => setIsSessionsModalOpen(true)}
            className="h-9 px-3.5 text-xs font-medium text-slate-800 hover:text-slate-950 bg-white hover:bg-slate-50 rounded-xl transition-all duration-150 flex items-center gap-1.5 cursor-pointer border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] whitespace-nowrap shrink-0 tabular-nums"
          >
            <CalendarRange className="w-3.5 h-3.5 text-slate-600" />
            <span>Session: {academicSession}</span>
          </button>

          {onOpenClearMarksRemarks && (
            <button
              type="button"
              onClick={onOpenClearMarksRemarks}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-xl transition-all duration-150 flex items-center gap-1.5 cursor-pointer border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5 text-slate-500" />
              <span>Clear Data</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetDefaults}
            title="Restore default CBSE demo data and settings"
            aria-label="Reset all settings to defaults"
            className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-xl transition-all duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset Demo</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreatingNew(true)}
            className="h-9 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all duration-150 flex items-center gap-1.5 cursor-pointer shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] active:scale-[0.99] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Exam</span>
          </button>
        </div>
      </div>

      {/* Classes & Student Roster Section */}
      <ClassesStudentsManager
        classes={classes}
        students={students}
        onOpenClassSheet={(section) => setActiveSheetSection(section)}
        onAddClass={(grade, section) =>
          onAddClass ? onAddClass(grade, section) : false
        }
        onEditClass={(classId, nextGrade, nextSection) =>
          onEditClass ? onEditClass(classId, nextGrade, nextSection) : false
        }
        onDeleteClass={(classId) =>
          onDeleteClass ? onDeleteClass(classId) : false
        }
        onAddStudent={(input) => onAddStudentFromSettings?.(input)}
        onUpdateStudentsBatch={onUpdateStudentsBatch}
        onPromotionApplied={onBackupRestored}
        showToast={showToast}
      />

      {/* Teacher Accounts & Class-Subject Mapping Section */}
      <TeacherAccessManager
        classes={classes}
        subjects={Array.from(
          new Set([
            ...currentConfig.subjects.map((s) => s.name),
            ...Object.values(examConfigs).flatMap((cfg) =>
              (cfg.subjects || []).map((s) => s.name)
            ),
            ...(svaSubjects || []).map((s) => s.name),
          ])
        )}
        showToast={showToast}
        refreshTrigger={teacherMappingsVersion}
      />

      {/* Live Exam Control for Teachers */}
      {onSetLiveExam && Object.keys(examConfigs).length > 0 && (() => {
        const saExams = Object.values(examConfigs).filter((ex) => !isPtExam(ex.code || ex.id));
        const activeLiveSaIds = resolveLiveCoScholasticExamIds({
          liveCoScholasticExamIds,
          liveExamId: liveExamId || activeExamId,
          examConfigs,
        });

        return (
          <div className="bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-blue-600 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Active Exam for Teachers
                  </h2>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Teachers can enter marks and remarks for this exam. Other exams remain view-only.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="admin-live-exam-select"
                  className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
                >
                  Active Exam
                </label>
                <select
                  id="admin-live-exam-select"
                  aria-label="Live Exam for Teachers"
                  value={liveExamId || activeExamId}
                  onChange={(e) => onSetLiveExam(e.target.value)}
                  className="h-9 min-w-[170px] rounded-xl border border-slate-200/90 bg-white px-3 text-xs font-semibold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
                >
                  {Object.values(examConfigs).map((ex) => {
                    const code = ex.code || ex.id;
                    const label = ex.name.startsWith(code) ? ex.name : `${code} — ${ex.name}`;
                    return (
                      <option key={ex.id} value={ex.id}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {onSetLiveCoScholasticExams && saExams.length > 0 && (
              <div className="pt-3.5 mt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Live SA Exams for Page 3 Remarks (Specialists)
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Page 3 specialists (Sports, Art, Music) can edit remarks only in selected SA exams — never PT exams.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {saExams.map((ex) => {
                    const isLiveSa = activeLiveSaIds.includes(ex.id);
                    const code = ex.code || ex.id;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        data-testid={`toggle-live-sa-${ex.id}`}
                        aria-pressed={isLiveSa}
                        onClick={() => {
                          const nextIds = isLiveSa
                            ? activeLiveSaIds.filter((id) => id !== ex.id)
                            : [...activeLiveSaIds, ex.id];
                          onSetLiveCoScholasticExams(nextIds);
                        }}
                        className={`h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                          isLiveSa
                            ? 'bg-emerald-50/90 border-emerald-500/80 text-emerald-800 shadow-[0_1px_2px_rgba(16,185,129,0.08)]'
                            : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/90 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                            isLiveSa
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                        <span>{code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Main Grid: Left Navigation + Right Content */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
        {/* Left Minimal Sidebar: Exams (sticky on desktop so switching exams is instant while scrolling) */}
        <div className="md:col-span-3 md:sticky md:top-20 self-start space-y-1.5 min-w-0">
          <div className="text-[11px] font-semibold text-slate-400 tracking-wide px-1 md:px-3 py-0.5 md:py-1">
            Exams
          </div>
          <div className="flex md:flex-col gap-1.5 md:gap-0.5 overflow-x-auto no-scrollbar pb-1 md:pb-0">
            {Object.values(examConfigs).map((ex) => {
              const isSelected = ex.id === currentConfig.id;
              const isLive = ex.id === (liveExamId || activeExamId);
              const canDelete = Object.keys(examConfigs).length > 1;
              const subMax = ex.subjects[0]?.maxMarks || 100;

              return (
                <div
                  key={ex.id}
                  onClick={() => handleSelectExamToEdit(ex.id)}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition-all duration-150 shrink-0 ${
                    isSelected
                      ? 'bg-white text-blue-700 font-semibold border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                      : 'text-slate-600 bg-white/50 md:bg-transparent hover:bg-white/70 hover:text-slate-900 border border-slate-200/60 md:border-transparent'
                  }`}
                >
                  <div className="min-w-0 flex items-baseline gap-1.5 sm:gap-2">
                    <span className="truncate whitespace-nowrap">{ex.code || ex.id}</span>
                    <span className={`text-[11px] font-normal tabular-nums whitespace-nowrap ${
                      isSelected ? 'text-blue-500/80' : 'text-slate-400'
                    }`}>
                      {subMax}m
                    </span>
                    {isLive && (
                      <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                        · Live
                      </span>
                    )}
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete ${ex.code || ex.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteExamId(ex.id);
                      }}
                      className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 rounded-md transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Content */}
        <div className="md:col-span-9 space-y-5 sm:space-y-6 min-w-0">
          {/* Section: Exam Header, Class Scope & Mode */}
          <div className="bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label className="text-[11px] font-medium text-slate-400 block mb-0.5">Exam Name</label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={currentConfig.name}
                    onChange={(e) =>
                      handleConfigChange((prev) => ({
                        ...prev,
                        name: e.target.value,
                      }))
                    }
                    className="w-full max-w-sm text-sm font-semibold text-slate-900 bg-transparent focus:outline-none focus:ring-0 border-b border-transparent hover:border-slate-300 focus:border-slate-900 py-0.5 transition-colors"
                  />
                  {onSetLiveExam && (
                    currentConfig.id === (liveExamId || activeExamId) ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Live for teachers
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetLiveExam(currentConfig.id)}
                        className="h-7 px-2.5 text-[11px] font-medium text-blue-700 hover:text-blue-800 bg-blue-50/70 hover:bg-blue-50 border border-blue-200/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Set as Live Exam
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Segmented Control */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => handleSetSplitMode('single')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    !hasInternalSplit
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Single Score
                </button>
                <button
                  type="button"
                  onClick={() => handleSetSplitMode('split')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    hasInternalSplit
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Internal + Written
                </button>
              </div>
            </div>

            {/* Class Scope Selector Bar (All Classes vs Specific Class) */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-medium text-slate-500">Apply settings to</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-semibold text-slate-900">
                  {getClassDisplayLabel(activeClassScope)}
                </span>
              </div>

              {renderClassScopeControl()}
            </div>

            {customizedClassKeys.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                <span>Class-specific overrides:</span>
                {customizedClassKeys.map((clsKey) => (
                  <span
                    key={clsKey}
                    onClick={() => {
                      setClassScopeMode('SPECIFIC');
                      setSelectedSpecificClass(clsKey);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                      activeClassScope === clsKey
                        ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{getClassDisplayLabel(clsKey)}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleResetClassOverride(clsKey);
                      }}
                      className="hover:text-rose-500 ml-0.5"
                      title={`Remove custom override for ${getClassDisplayLabel(clsKey)}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Section 1: Assessment Breakdown */}
          {hasInternalSplit && (
            <div className="bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Marks Breakdown
                    </h2>
                    <span className="text-xs text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs font-medium text-slate-500">
                      {getClassDisplayLabel(activeClassScope)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Split each subject into internal assessment and written exam columns ({activeSplitTotal} marks total)
                  </p>
                </div>

                <div className="text-xs text-slate-500 font-mono shrink-0">
                  Total: <strong className="text-slate-900">{activeSplitTotal}</strong>
                </div>
              </div>

              {/* Minimal Subject Pill Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedSplitSubject('ALL')}
                  className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    selectedSplitSubject === 'ALL'
                      ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                      : 'border-transparent text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  All Subjects
                </button>
                {currentConfig.subjects.map((sub) => (
                  <button
                    key={sub.name}
                    type="button"
                    onClick={() => setSelectedSplitSubject(sub.name)}
                    className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      selectedSplitSubject === sub.name
                        ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
                        : 'border-transparent text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {sub.name}
                  </button>
                ))}
              </div>

              {/* Minimal Component Table */}
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden">
                {activeComponents.map((comp, idx) => (
                  <div
                    key={comp.key || idx}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-2 text-xs hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-[140px]">
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                          comp.isMainExam
                            ? 'bg-blue-50 text-blue-700 font-semibold'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {comp.isMainExam ? 'Main' : `Int`}
                      </span>
                      <input
                        type="text"
                        value={comp.label}
                        onChange={(e) =>
                          handleEditSplitRow(idx, { label: e.target.value })
                        }
                        className="font-medium text-slate-900 bg-transparent focus:outline-none focus:bg-white px-1.5 py-1 rounded border border-transparent focus:border-slate-300 w-full max-w-[200px] min-w-0"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 ml-auto sm:ml-0">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={draftNumbers[`comp-${idx}`] ?? String(comp.maxMarks)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDraftNumbers((prev) => ({ ...prev, [`comp-${idx}`]: raw }));
                            const parsed = parseInt(raw, 10);
                            if (raw !== '' && !isNaN(parsed) && parsed >= 1) {
                              handleEditSplitRow(idx, {
                                maxMarks: Math.min(200, parsed),
                              });
                            }
                          }}
                          onBlur={(e) => {
                            const parsed = parseInt(e.target.value, 10);
                            setDraftNumbers((prev) => {
                              const next = { ...prev };
                              delete next[`comp-${idx}`];
                              return next;
                            });
                            const clamped = !isNaN(parsed) ? Math.min(200, Math.max(1, parsed)) : Math.max(1, comp.maxMarks || 1);
                            if (clamped !== comp.maxMarks) {
                              handleEditSplitRow(idx, { maxMarks: clamped });
                            }
                          }}
                          className="w-12 sm:w-14 px-1.5 py-1 text-center font-mono font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-slate-400"
                        />
                        <span className="text-[11px] text-slate-400">m</span>
                      </div>

                      {/* Source Selector */}
                      <div className="w-28 sm:w-36">
                        {!comp.isMainExam ? (
                          <select
                            value={comp.linkedExamId || 'manual'}
                            onChange={(e) =>
                              handleEditSplitRow(idx, {
                                linkedExamId: e.target.value === 'manual' ? undefined : e.target.value,
                              })
                            }
                            className="w-full text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-1.5 sm:px-2 py-1 focus:outline-none focus:bg-white"
                          >
                            <option value="manual">Manual Entry</option>
                            {otherExams.map((ex) => (
                              <option key={ex.id} value={ex.id}>
                                Pull from {ex.code || ex.id}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-slate-400 px-2 block truncate">
                            Main Paper
                          </span>
                        )}
                      </div>

                      {/* Remove */}
                      <div className="w-5 sm:w-6 flex justify-end shrink-0">
                        {!comp.isMainExam && activeComponents.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSplitRow(idx)}
                            className="text-slate-300 hover:text-rose-600 transition-colors p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleAddInternalColumn}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-slate-900 font-medium px-2 py-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Column
                </button>

                {otherExams.length > 0 && (
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <span>Import from:</span>
                    <select
                      defaultValue="none"
                      onChange={(e) => {
                        handleQuickAddExistingExam(e.target.value);
                        e.target.value = 'none';
                      }}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-700 focus:outline-none cursor-pointer"
                    >
                      <option value="none">Select exam...</option>
                      {otherExams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          + {ex.code || ex.id}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 2: Subjects & Passing Marks */}
          <div className="bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Subjects & Passing Marks
                  </h2>
                  <span className="text-xs text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-slate-500">
                    {getClassDisplayLabel(activeClassScope)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set subject maximum and pass requirements
                </p>
              </div>

              {/* Mini Quick-set */}
              <div className="flex items-center flex-wrap gap-1">
                <span className="text-[11px] text-slate-400 mr-1">Set all:</span>
                {[20, 50, 80, 100].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => applyAllSubjectMaxMarks(m)}
                    className="text-[11px] font-medium tabular-nums px-2 py-1 text-slate-600 bg-slate-100/80 hover:bg-slate-200/80 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            {/* Clean Subjects Table */}
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-1.5 bg-slate-50/50 text-[11px] font-medium text-slate-400">
                <span className="flex-1 min-w-0">Subject</span>
                <span className="w-14 sm:w-20 text-center">Max</span>
                <span className="w-14 sm:w-20 text-center">Pass</span>
                <span className="w-5 sm:w-6" />
              </div>

              {currentConfig.subjects.map((sub, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-2 text-xs hover:bg-slate-50/40 transition-colors"
                >
                  <input
                    type="text"
                    value={draftSubjectNames[idx] ?? sub.name}
                    onChange={(e) =>
                      setDraftSubjectNames((prev) => ({
                        ...prev,
                        [idx]: e.target.value,
                      }))
                    }
                    onBlur={() => {
                      const rawDraft = draftSubjectNames[idx];
                      setDraftSubjectNames((prev) => {
                        const next = { ...prev };
                        delete next[idx];
                        return next;
                      });
                      if (rawDraft === undefined) return;
                      const trimmed = rawDraft.trim();
                      if (!trimmed || trimmed === sub.name) return;
                      handleSubjectChange(idx, 'name', trimmed);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="flex-1 min-w-0 font-medium text-slate-900 bg-transparent hover:bg-white/80 focus:outline-none focus:bg-white px-2 py-1 rounded-md border border-transparent hover:border-slate-200/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-colors"
                  />

                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={draftNumbers[`sub-max-${idx}`] ?? String(sub.maxMarks)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDraftNumbers((prev) => ({ ...prev, [`sub-max-${idx}`]: raw }));
                      const parsed = parseInt(raw, 10);
                      if (raw !== '' && !isNaN(parsed) && parsed >= 1) {
                        handleSubjectChange(idx, 'maxMarks', Math.min(500, parsed));
                      }
                    }}
                    onBlur={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      setDraftNumbers((prev) => {
                        const next = { ...prev };
                        delete next[`sub-max-${idx}`];
                        return next;
                      });
                      const clamped = !isNaN(parsed) ? Math.min(500, Math.max(1, parsed)) : Math.max(1, sub.maxMarks || 100);
                      if (clamped !== sub.maxMarks) {
                        handleSubjectChange(idx, 'maxMarks', clamped);
                      }
                    }}
                    className="w-14 sm:w-16 px-1.5 py-1 text-center font-mono tabular-nums font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 shrink-0 transition-colors"
                  />

                  <input
                    type="number"
                    min={0}
                    max={sub.maxMarks}
                    value={draftNumbers[`sub-pass-${idx}`] ?? String(sub.passMarks)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDraftNumbers((prev) => ({ ...prev, [`sub-pass-${idx}`]: raw }));
                      const parsed = parseInt(raw, 10);
                      if (raw !== '' && !isNaN(parsed) && parsed >= 0) {
                        handleSubjectChange(idx, 'passMarks', Math.min(sub.maxMarks, parsed));
                      }
                    }}
                    onBlur={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      setDraftNumbers((prev) => {
                        const next = { ...prev };
                        delete next[`sub-pass-${idx}`];
                        return next;
                      });
                      const clamped = !isNaN(parsed)
                        ? Math.min(sub.maxMarks, Math.max(0, parsed))
                        : Math.min(sub.maxMarks, Math.max(0, sub.passMarks || 0));
                      if (clamped !== sub.passMarks) {
                        handleSubjectChange(idx, 'passMarks', clamped);
                      }
                    }}
                    className="w-14 sm:w-16 px-1.5 py-1 text-center font-mono tabular-nums font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 shrink-0 transition-colors"
                  />

                  <div className="w-5 sm:w-6 flex justify-end shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(idx)}
                      className="text-slate-300 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleAddSubject}
                className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-slate-900 font-medium px-2 py-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Subject
              </button>

              <span className="text-[11px] text-slate-400 font-mono">
                Total max possible:{' '}
                <strong className="text-slate-700">
                  {currentConfig.subjects.reduce((s, c) => s + (c.maxMarks || 0), 0)}
                </strong>
              </span>
            </div>
          </div>

          {/* Section 3: Total Calculation */}
          <TotalCalculationFormulaCard
            baseExamConfig={baseConfig}
            activeExamId={baseConfig.id}
            selectedClass={activeClassScope}
            onSelectClassScope={(newScope) => {
              if (newScope === 'ALL') {
                setClassScopeMode('ALL');
              } else {
                setClassScopeMode('SPECIFIC');
                setSelectedSpecificClass(newScope);
              }
            }}
            students={students}
            classes={classes}
            onUpdateExamConfig={onUpdateExamConfig}
            showToast={showToast}
          />

          {/* Section 4: Local School Server SQLite Database & Backup */}
          <SchoolServerDatabaseCard
            showToast={showToast}
            lastSyncTime={lastSyncTime}
            syncStatus={sheetsSyncStatus}
            onBackupRestored={onBackupRestored}
          />

          {/* Section 5: 7-Day Security & Activity Audit Trail */}
          <SecurityAuditTrailCard refreshTrigger={lastSyncTime} />
        </div>
      </div>

      {/* Minimal Create Exam Modal */}
      {isCreatingNew && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCreatingNew(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                New Exam
              </h3>
              <button
                type="button"
                onClick={() => setIsCreatingNew(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateExamSubmit} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-600 block mb-1 font-medium">Exam Code (e.g. UT-1)</label>
                <input
                  type="text"
                  required
                  value={newExamCode}
                  onChange={(e) => setNewExamCode(e.target.value.toUpperCase())}
                  placeholder="e.g. UT-1"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-medium text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1 font-medium">Full Name</label>
                <input
                  type="text"
                  value={newExamTitle}
                  onChange={(e) => setNewExamTitle(e.target.value)}
                  placeholder="e.g. Unit Test 1"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1 font-medium">Marks per Subject</label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={newExamMaxInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setNewExamMaxInput(raw);
                    const val = parseInt(raw, 10);
                    if (raw !== '' && !isNaN(val) && val >= 5 && val <= 500) {
                      setNewExamDefaultMax(val);
                      setNewExamWithInternals(val === 100);
                    }
                  }}
                  onBlur={(e) => {
                    const val = parseInt(e.target.value, 10);
                    const clamped = !isNaN(val) ? Math.min(500, Math.max(5, val)) : 100;
                    setNewExamDefaultMax(clamped);
                    setNewExamMaxInput(String(clamped));
                  }}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-medium text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newExamWithInternals}
                  onChange={(e) => setNewExamWithInternals(e.target.checked)}
                  className="rounded border-slate-300 text-slate-900"
                />
                <span>Include internal assessment breakdown</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isSessionsModalOpen && (
        <AcademicSessionManagerModal
          isOpen={isSessionsModalOpen}
          onClose={() => setIsSessionsModalOpen(false)}
          onSessionChanged={onBackupRestored}
          showToast={showToast}
        />
      )}

      {confirmDeleteExamId && examConfigs[confirmDeleteExamId] && (
        <div
          data-testid="confirm-delete-exam-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteExamId(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-xs p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-sm p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Delete Exam &ldquo;{examConfigs[confirmDeleteExamId].name || confirmDeleteExamId}&rdquo;?
              </h3>
              <p className="text-xs text-slate-500">
                This will remove the exam configuration and its entered marks and remarks.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteExamId(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-exam-btn"
                onClick={() => {
                  const targetId = confirmDeleteExamId;
                  setConfirmDeleteExamId(null);
                  onDeleteExam(targetId);
                  if (editingExamId === targetId) {
                    const remaining = Object.keys(examConfigs).filter((k) => k !== targetId);
                    setEditingExamId(remaining[0] || '');
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs cursor-pointer"
              >
                Delete Exam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
