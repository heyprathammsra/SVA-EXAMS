'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  X,
  Users,
  UserPlus,
  FileSpreadsheet,
  ShieldAlert,
  RefreshCw,
  Download,
  GraduationCap,
  Search,
} from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import StudentDossierModal from '@/components/StudentDossierModal';
import {
  ClassDefinition,
  GRADE_OPTIONS,
  SVA_SCHOOL_HOUSES,
  StudentReportRow,
} from '@/lib/report-card-types';
import { formatClassGradeShortLabel } from '@/lib/erp-persistence';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import {
  buildSequentialRollPatches,
  PROMOTION_GRADUATE_ACTION,
  PROMOTION_KEEP_ACTION,
  type PromotionSectionPreview,
} from '@/lib/roster-promotion';
import type { RosterDataAuditReport } from '@/lib/db/roster-audit';

interface ClassesStudentsManagerProps {
  classes: ClassDefinition[];
  students: StudentReportRow[];
  onOpenClassSheet: (section: string) => void;
  onAddClass: (grade: string, section: string) => boolean;
  onEditClass: (classId: string, nextGrade: string, nextSection: string) => boolean;
  onDeleteClass: (classId: string) => boolean;
  onAddStudent: (input: {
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
  onUpdateStudentsBatch?: (patchesByStudentId: Record<string, Partial<StudentReportRow>>) => void;
  onPromotionApplied?: () => void;
  showToast?: (msg: string) => void;
}

export default function ClassesStudentsManager({
  classes,
  students,
  onOpenClassSheet,
  onAddClass,
  onEditClass,
  onDeleteClass,
  onAddStudent,
  onUpdateStudentsBatch,
  onPromotionApplied,
  showToast,
}: ClassesStudentsManagerProps) {
  // Selected class in the roster dropdown
  const [selectedSection, setSelectedSection] = useState<string>(
    classes[0]?.section || ''
  );

  // Add Class modal
  const [isAddClassOpen, setIsAddClassOpen] = useState(false);
  const [addGrade, setAddGrade] = useState('Class 6');
  const [addSection, setAddSection] = useState('');

  // Edit Class modal
  const [editingClass, setEditingClass] = useState<ClassDefinition | null>(null);
  const [editGrade, setEditGrade] = useState('Class 6');
  const [editSection, setEditSection] = useState('');

  // Delete Class confirmation modal
  const [deletingClass, setDeletingClass] = useState<ClassDefinition | null>(null);

  // Add Student modal
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
  const [stuSection, setStuSection] = useState<string>(classes[0]?.section || 'Sparkle');
  const [stuName, setStuName] = useState('');
  const [stuRoll, setStuRoll] = useState('');
  const [stuDob, setStuDob] = useState('2014-01-01');
  const [stuFather, setStuFather] = useState('');
  const [stuMother, setStuMother] = useState('');
  const [stuHouse, setStuHouse] = useState<string>(SVA_SCHOOL_HOUSES[0]);
  const [stuHeight, setStuHeight] = useState('');
  const [stuWeight, setStuWeight] = useState('');
  const [stuAttPresent, setStuAttPresent] = useState('31');
  const [stuAttOutOf, setStuAttOutOf] = useState('31');

  // Roster Data-Quality Audit modal state
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditReport, setAuditReport] = useState<RosterDataAuditReport | null>(null);

  const loadRosterAudit = async () => {
    setIsLoadingAudit(true);
    try {
      const res = await fetch('/api/db/roster-audit', {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.report) {
        setAuditReport(data.report as RosterDataAuditReport);
      } else {
        showToast?.(data?.error || 'Could not run roster audit.');
      }
    } catch {
      showToast?.('Network error while running roster audit.');
    } finally {
      setIsLoadingAudit(false);
    }
  };

  const handleNormalizeClassRolls = (section: string) => {
    if (!onUpdateStudentsBatch) return;
    const plan = buildSequentialRollPatches(students, section, 'roll-then-name');
    if (plan.changes.length === 0) {
      showToast?.(`Roll numbers in ${section} are already sequential.`);
      return;
    }
    onUpdateStudentsBatch(plan.patchesByStudentId);
    showToast?.(
      `Normalized ${plan.changes.length} roll number${plan.changes.length === 1 ? '' : 's'} in ${formatClassGradeShortLabel(classes, section)}`
    );
    setTimeout(() => {
      void loadRosterAudit();
    }, 350);
  };

  // Global Cross-Class Student Quick-Lookup state (Phase 78 & 79)
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [isSearchingStudents, setIsSearchingStudents] = useState(false);
  const [quickSearchResults, setQuickSearchResults] = useState<
    Array<{
      studentId: string;
      rollNo: string;
      name: string;
      admissionNo: string;
      section: string;
      gradeLabel: string;
      fatherName: string;
      house: string;
      hasPhoto: boolean;
    }>
  >([]);
  const [dossierStudentId, setDossierStudentId] = useState<string | null>(null);

  const quickSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickSearchSeqRef = useRef<number>(0);

  const runQuickStudentSearch = async (queryText: string) => {
    const reqSeq = ++quickSearchSeqRef.current;
    setIsSearchingStudents(true);
    try {
      const params = new URLSearchParams({ q: queryText.trim(), limit: '25' });
      const res = await fetch(`/api/db/student-search?${params.toString()}`, {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (reqSeq !== quickSearchSeqRef.current) return;
      if (res.ok && data?.ok && Array.isArray(data.results)) {
        setQuickSearchResults(data.results);
      }
    } catch {
      if (reqSeq === quickSearchSeqRef.current) {
        showToast?.('Could not search student directory.');
      }
    } finally {
      if (reqSeq === quickSearchSeqRef.current) {
        setIsSearchingStudents(false);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (quickSearchTimerRef.current) clearTimeout(quickSearchTimerRef.current);
    };
  }, []);

  // Roster CSV Export state
  const [isExportingRosterCsv, setIsExportingRosterCsv] = useState(false);

  const handleExportRosterCsv = async (sectionOnly?: string) => {
    setIsExportingRosterCsv(true);
    try {
      const params = new URLSearchParams({ mode: 'roster' });
      if (sectionOnly) params.set('section', sectionOnly);
      const res = await fetch(`/api/db/roster-export?${params.toString()}`, {
        cache: 'no-store',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        showToast?.(err?.error || 'Could not export roster CSV.');
        return;
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || 'student-roster.csv';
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
      showToast?.('Network error while exporting roster CSV.');
    } finally {
      setIsExportingRosterCsv(false);
    }
  };

  // Academic Year Promotion Wizard state
  const [isPromoteOpen, setIsPromoteOpen] = useState(false);
  const [promotionMappings, setPromotionMappings] = useState<Record<string, string>>({});
  const [promoteNormalizeRolls, setPromoteNormalizeRolls] = useState(true);
  const [promoteResetAttendance, setPromoteResetAttendance] = useState(false);
  const [isRunningPromoteDryRun, setIsRunningPromoteDryRun] = useState(false);
  const [isExecutingPromotion, setIsExecutingPromotion] = useState(false);
  const [promotionPreview, setPromotionPreview] = useState<{
    promotedCount: number;
    graduatedCount: number;
    keptCount: number;
    totalBefore: number;
    totalAfter: number;
    renumberedCount: number;
    sectionSummaries: PromotionSectionPreview[];
  } | null>(null);

  const handleOpenPromoteWizard = () => {
    const initial: Record<string, string> = {};
    for (const cls of classes) {
      initial[cls.section] = PROMOTION_KEEP_ACTION;
    }
    setPromotionMappings(initial);
    setPromotionPreview(null);
    setPromoteNormalizeRolls(true);
    setPromoteResetAttendance(false);
    setIsPromoteOpen(true);
  };

  const handleRunPromoteRequest = async (dryRun: boolean) => {
    if (dryRun) setIsRunningPromoteDryRun(true);
    else setIsExecutingPromotion(true);
    try {
      const res = await fetch('/api/db/promote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          mappings: promotionMappings,
          normalizeRolls: promoteNormalizeRolls,
          resetAttendance: promoteResetAttendance,
          dryRun,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast?.(data?.error || 'Promotion request could not be completed.');
        return;
      }
      if (dryRun) {
        setPromotionPreview(data.preview);
      } else {
        setIsPromoteOpen(false);
        setPromotionPreview(null);
        showToast?.(
          `Promoted ${data.preview?.promotedCount || 0} students & graduated ${data.preview?.graduatedCount || 0}. Safety backup saved.`
        );
        onPromotionApplied?.();
      }
    } catch {
      showToast?.('Network error while contacting School Server.');
    } finally {
      if (dryRun) setIsRunningPromoteDryRun(false);
      else setIsExecutingPromotion(false);
    }
  };

  const countBySection = useMemo(() => {
    const map: Record<string, number> = {};
    classes.forEach((c) => {
      map[c.section] = 0;
    });
    students.forEach((s) => {
      map[s.section] = (map[s.section] || 0) + 1;
    });
    return map;
  }, [classes, students]);

  const activeClass = useMemo(() => {
    return classes.find((c) => c.section === selectedSection) || classes[0] || null;
  }, [classes, selectedSection]);

  const classDropdownOptions = useMemo(() => {
    return classes.map((cls) => {
      const count = countBySection[cls.section] || 0;
      const label = formatClassGradeShortLabel(classes, cls.section);
      return {
        value: cls.section,
        label,
        meta: `${count} ${count === 1 ? 'student' : 'students'}`,
      };
    });
  }, [classes, countBySection]);

  const handleOpenAddStudent = (preferredSection?: string) => {
    const targetSec = preferredSection || activeClass?.section || classes[0]?.section || 'Sparkle';
    const maxRoll = students
      .filter((s) => s.section === targetSec)
      .reduce((max, s) => Math.max(max, parseInt(s.rollNo, 10) || 0), 0);
    setStuSection(targetSec);
    setStuRoll(String(maxRoll + 1).padStart(2, '0'));
    setStuName('');
    setStuDob('2014-01-01');
    setStuFather('');
    setStuMother('');
    setStuHouse(SVA_SCHOOL_HOUSES[0]);
    setStuHeight('');
    setStuWeight('');
    setStuAttPresent('31');
    setStuAttOutOf('31');
    setIsAddStudentOpen(true);
  };

  const handleCreateClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addSection.trim();
    const ok = onAddClass(addGrade, addSection);
    if (ok) {
      if (trimmed) setSelectedSection(trimmed);
      setIsAddClassOpen(false);
      setAddSection('');
    }
  };

  const handleEditClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    const trimmed = editSection.trim();
    const ok = onEditClass(editingClass.id, editGrade, editSection);
    if (ok) {
      if (trimmed && activeClass?.id === editingClass.id) {
        setSelectedSection(trimmed);
      }
      setEditingClass(null);
    }
  };

  const handleAddStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stuName.trim() || !stuRoll.trim()) return;
    onAddStudent({
      name: stuName.trim(),
      rollNo: stuRoll.trim(),
      section: stuSection,
      dob: stuDob,
      fatherName: stuFather.trim(),
      motherName: stuMother.trim(),
      house: stuHouse,
      height: stuHeight.trim(),
      weight: stuWeight.trim(),
      attendance: stuAttPresent.trim(),
      attendanceOutOf: stuAttOutOf.trim(),
    });
    setIsAddStudentOpen(false);
  };

  return (
    <div className="bg-white border border-slate-200/85 rounded-2xl px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2.5">
      {/* Row 1: Identity + Primary Add Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-50/90 border border-blue-100/80 text-blue-600 flex items-center justify-center shrink-0">
            <Users className="w-3.5 h-3.5" />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-slate-900 whitespace-nowrap">
              Classes &amp; Students
            </h2>
            <span className="hidden sm:inline text-xs text-slate-300 shrink-0" aria-hidden="true">·</span>
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
              {classes.length} {classes.length === 1 ? 'class' : 'classes'}
              <span className="mx-1.5 text-slate-300">·</span>
              {students.length} students
            </span>
          </div>
        </div>

        {/* Mobile/Tablet Quick Add Buttons */}
        <div className="flex lg:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="Add Class"
            onClick={() => {
              setAddGrade('Class 6');
              setAddSection('');
              setIsAddClassOpen(true);
            }}
            className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 rounded-xl shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-slate-500" />
            <span>Class</span>
          </button>
          <button
            type="button"
            aria-label="Add Student"
            onClick={() => handleOpenAddStudent(activeClass?.section)}
            className="inline-flex items-center gap-1 h-9 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/85 rounded-xl transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5 text-blue-600" />
            <span>Student</span>
          </button>
        </div>

        {/* Desktop Add Actions */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAddGrade('Class 6');
              setAddSection('');
              setIsAddClassOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-slate-500" />
            <span>Add Class</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenAddStudent(activeClass?.section)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/85 rounded-xl transition-all duration-150 cursor-pointer active:scale-[0.99] whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-blue-600" />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {/* Row 2: Active Class Controls & Roster Utilities */}
      <div className="pt-2 border-t border-slate-100">
        {activeClass ? (
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <CustomSelect
                id="roster-class-select"
                value={activeClass.section}
                onChange={(val) => setSelectedSection(val)}
                options={classDropdownOptions}
                matchTriggerWidth
                containerClassName="flex items-center justify-between gap-2 bg-slate-50/75 hover:bg-white border border-slate-200/90 hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl px-3 py-1.5 shadow-[0_1px_1px_rgba(15,23,42,0.02)] transition-all duration-150 w-full sm:w-[242px] min-w-0"
                triggerClassName="text-xs font-semibold text-slate-900 flex-1 min-w-0"
                menuClassName=""
                renderFooter={(closeMenu) => (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeMenu();
                      setAddGrade('Class 6');
                      setAddSection('');
                      setIsAddClassOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50/80 rounded-lg transition-colors cursor-pointer text-left"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Add new class</span>
                  </button>
                )}
              />

              <button
                type="button"
                onClick={() => onOpenClassSheet(activeClass.section)}
                aria-label={`Open Student Info Sheet for ${formatClassGradeShortLabel(classes, activeClass.section)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
                <span>View Students</span>
              </button>

              <div className="inline-flex items-center bg-slate-50/85 border border-slate-200/80 rounded-xl p-0.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Edit class ${activeClass.section}`}
                  title={`Edit ${formatClassGradeShortLabel(classes, activeClass.section)}`}
                  onClick={() => {
                    setEditingClass(activeClass);
                    setEditGrade(activeClass.grade);
                    setEditSection(activeClass.section);
                  }}
                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-white hover:shadow-2xs rounded-lg transition-all duration-150 cursor-pointer shrink-0"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>

                {classes.length > 1 && (
                  <>
                    <span className="w-px h-3.5 bg-slate-200/80 mx-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      aria-label={`Delete class ${activeClass.section}`}
                      title={`Delete ${formatClassGradeShortLabel(classes, activeClass.section)}`}
                      onClick={() => setDeletingClass(activeClass)}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-white hover:shadow-2xs rounded-lg transition-all duration-150 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="open-quick-student-search-btn"
                onClick={() => {
                  setIsQuickSearchOpen(true);
                  setQuickSearchQuery('');
                  void runQuickStudentSearch('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <span>Find Student</span>
              </button>

              <button
                type="button"
                data-testid="open-roster-audit-btn"
                onClick={() => {
                  setIsAuditModalOpen(true);
                  void loadRosterAudit();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-slate-500" />
                <span>Audit</span>
              </button>

              <button
                type="button"
                data-testid="export-roster-csv-btn"
                disabled={isExportingRosterCsv}
                onClick={() => void handleExportRosterCsv()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>{isExportingRosterCsv ? 'Exporting...' : 'Roster CSV'}</span>
              </button>

              <button
                type="button"
                data-testid="open-promote-wizard-btn"
                onClick={handleOpenPromoteWizard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
                <span>Promote Year</span>
              </button>
            </div>
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            No classes yet.
          </span>
        )}
      </div>

      {/* Add Class Modal */}
      {isAddClassOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddClassOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Add New Class</h3>
              <button
                type="button"
                aria-label="Close Add Class modal"
                onClick={() => setIsAddClassOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateClassSubmit} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="add-class-grade"
                  className="text-slate-600 block mb-1 font-medium"
                >
                  Grade / Class Level
                </label>
                <select
                  id="add-class-grade"
                  value={addGrade}
                  onChange={(e) => setAddGrade(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-class-section"
                  className="text-slate-600 block mb-1 font-medium"
                >
                  Section / Division Name *
                </label>
                <input
                  id="add-class-section"
                  type="text"
                  required
                  value={addSection}
                  onChange={(e) => setAddSection(e.target.value)}
                  placeholder="e.g. Lotus"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddClassOpen(false)}
                  className="px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Class Modal */}
      {editingClass && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingClass(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                Edit Class ({editingClass.section})
              </h3>
              <button
                type="button"
                aria-label="Close Edit Class modal"
                onClick={() => setEditingClass(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditClassSubmit} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="edit-class-grade"
                  className="text-slate-600 block mb-1 font-medium"
                >
                  Grade / Class Level
                </label>
                <select
                  id="edit-class-grade"
                  value={editGrade}
                  onChange={(e) => setEditGrade(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-class-section"
                  className="text-slate-600 block mb-1 font-medium"
                >
                  Section / Division Name *
                </label>
                <input
                  id="edit-class-section"
                  type="text"
                  required
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Updates this class across all {countBySection[editingClass.section] || 0} students, tabs, and report cards.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                >
                  Save Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Class Confirmation Modal */}
      {deletingClass && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingClass(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                Delete Class {formatClassGradeShortLabel(classes, deletingClass.section)}?
              </h3>
              <button
                type="button"
                aria-label="Close Delete Class modal"
                onClick={() => setDeletingClass(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              This removes <strong>{deletingClass.section}</strong> ({deletingClass.grade})
              {(countBySection[deletingClass.section] || 0) > 0
                ? ` along with its ${countBySection[deletingClass.section]} students.`
                : '.'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setDeletingClass(null)}
                className="px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteClass(deletingClass.id);
                  setDeletingClass(null);
                }}
                className="px-3.5 py-1.5 font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs cursor-pointer"
              >
                Delete Class
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Student Modal */}
      {isAddStudentOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddStudentOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Add Student</h3>
              <button
                type="button"
                aria-label="Close Add Student modal"
                onClick={() => setIsAddStudentOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">
                    Class / Section *
                  </label>
                  <select
                    aria-label="Student Class"
                    value={stuSection}
                    onChange={(e) => {
                      const nextSec = e.target.value;
                      setStuSection(nextSec);
                      const maxRoll = students
                        .filter((s) => s.section === nextSec)
                        .reduce((m, s) => Math.max(m, parseInt(s.rollNo, 10) || 0), 0);
                      setStuRoll(String(maxRoll + 1).padStart(2, '0'));
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.section}>
                        {formatClassGradeShortLabel(classes, c.section)} ({c.grade})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">
                    Roll Number *
                  </label>
                  <input
                    type="text"
                    required
                    aria-label="Student Roll Number"
                    value={stuRoll}
                    onChange={(e) => setStuRoll(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-600 block mb-1 font-medium">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  required
                  aria-label="Student Full Name"
                  value={stuName}
                  onChange={(e) => setStuName(e.target.value)}
                  placeholder="e.g. Aarav Rajesh Kulkarni"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">DOB</label>
                  <input
                    type="date"
                    aria-label="Date of Birth"
                    value={stuDob}
                    onChange={(e) => setStuDob(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">House</label>
                  <select
                    aria-label="Student House"
                    value={stuHouse}
                    onChange={(e) => setStuHouse(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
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
                  <label className="text-slate-600 block mb-1 font-medium">
                    Father&apos;s Name
                  </label>
                  <input
                    type="text"
                    aria-label="Father Name"
                    value={stuFather}
                    onChange={(e) => setStuFather(e.target.value)}
                    placeholder="Father's name"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">
                    Mother&apos;s Name
                  </label>
                  <input
                    type="text"
                    aria-label="Mother Name"
                    value={stuMother}
                    onChange={(e) => setStuMother(e.target.value)}
                    placeholder="Mother's name"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">Height (cm)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Height cm"
                    placeholder="132"
                    value={stuHeight}
                    onChange={(e) => setStuHeight(e.target.value)}
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">Weight (kg)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Weight kg"
                    placeholder="25"
                    value={stuWeight}
                    onChange={(e) => setStuWeight(e.target.value)}
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">Attendance</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Attendance days"
                    value={stuAttPresent}
                    onChange={(e) => setStuAttPresent(e.target.value)}
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1 font-medium">Out Of</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Attendance out of"
                    value={stuAttOutOf}
                    onChange={(e) => setStuAttOutOf(e.target.value)}
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddStudentOpen(false)}
                  className="px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Roster Data-Quality Audit Modal */}
      {isAuditModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAuditModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Roster Data-Quality Audit"
            data-testid="roster-audit-modal"
            className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                  Roster &amp; Marks Data-Quality Audit
                </h3>
                {auditReport && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
                    <span>
                      <strong className="text-slate-800">{auditReport.totalStudents}</strong> students across{' '}
                      <strong className="text-slate-800">{auditReport.totalClasses}</strong> classes
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        auditReport.criticalCount > 0
                          ? 'text-rose-700 font-medium'
                          : 'text-emerald-700 font-medium'
                      }
                    >
                      {auditReport.criticalCount} critical issue{auditReport.criticalCount === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{auditReport.missingPhotoTotal} missing photos</span>
                    <span aria-hidden="true">·</span>
                    <span>{auditReport.missingDobTotal} missing DOB</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadRosterAudit()}
                  disabled={isLoadingAudit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                  Re-scan
                </button>
                <button
                  type="button"
                  aria-label="Close roster audit modal"
                  onClick={() => setIsAuditModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 space-y-4">
              {isLoadingAudit && !auditReport ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Scanning SQLite roster and marks tables...
                </div>
              ) : auditReport ? (
                <>
                  {auditReport.duplicateRolls.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 space-y-1.5 text-xs">
                      <div className="font-semibold text-rose-900">
                        Duplicate Roll Numbers ({auditReport.duplicateRolls.length})
                      </div>
                      <div className="space-y-1">
                        {auditReport.duplicateRolls.slice(0, 12).map((dup, idx) => (
                          <div
                            key={`${dup.section}-${dup.rollNo}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-800"
                          >
                            <span>
                              <strong>{formatClassGradeShortLabel(classes, dup.section)}</strong> · Roll{' '}
                              <span className="font-mono">{dup.rollNo}</span> shared by{' '}
                              {dup.studentNames.join(', ')}
                            </span>
                            {onUpdateStudentsBatch && (
                              <button
                                type="button"
                                onClick={() => handleNormalizeClassRolls(dup.section)}
                                className="px-2 py-0.5 text-[11px] font-medium text-rose-900 bg-white hover:bg-rose-100 border border-rose-300 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                Normalize Rolls (01..N)
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {auditReport.outOfRangeMarks.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 space-y-1.5 text-xs">
                      <div className="font-semibold text-amber-900">
                        Out-of-Range Marks ({auditReport.outOfRangeMarks.length})
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {auditReport.outOfRangeMarks.slice(0, 20).map((item, idx) => (
                          <div key={`${item.examId}-${item.studentId}-${item.subject}-${idx}`} className="text-[11px] text-amber-900 tabular-nums">
                            <strong>{item.examId}</strong> · {item.section} · {item.studentName} ·{' '}
                            {item.subject}: <strong>{item.mark}</strong> (max {item.maxMarks})
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="border border-slate-200/85 rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200/80 text-[11px] font-semibold text-slate-600">
                          <th className="py-2.5 px-3 whitespace-nowrap">Class</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Students</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Dup Rolls</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Invalid Marks</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">No Photo</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">No DOB</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">No Parents</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {auditReport.classes.map((cls) => (
                          <tr key={cls.section} className="hover:bg-slate-50/60">
                            <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              {cls.gradeLabel}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-700">{cls.studentCount}</td>
                            <td
                              className={`py-2 px-3 text-right ${
                                cls.duplicateRollsCount > 0 ? 'text-rose-700 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {cls.duplicateRollsCount}
                            </td>
                            <td
                              className={`py-2 px-3 text-right ${
                                cls.outOfRangeMarksCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {cls.outOfRangeMarksCount}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-600">{cls.missingPhotoCount}</td>
                            <td className="py-2 px-3 text-right text-slate-600">{cls.missingDobCount}</td>
                            <td className="py-2 px-3 text-right text-slate-600">{cls.missingParentsCount}</td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {onUpdateStudentsBatch && cls.duplicateRollsCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleNormalizeClassRolls(cls.section)}
                                    className="text-amber-700 hover:text-amber-900 underline cursor-pointer"
                                  >
                                    Fix Rolls
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsAuditModalOpen(false);
                                    onOpenClassSheet(cls.section);
                                  }}
                                  className="text-blue-600 hover:text-blue-800 hover:underline font-medium cursor-pointer"
                                >
                                  Open Class
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500">
                  Unable to load roster audit report.
                </div>
              )}
            </div>

            <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
              <span>Normalizing roll numbers re-sequences 01..N while keeping all marks, photos, and remarks intact.</span>
              <button
                type="button"
                onClick={() => setIsAuditModalOpen(false)}
                className="px-3 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Academic Year Promotion Wizard Modal */}
      {isPromoteOpen && (
        <div
          data-testid="academic-promotion-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
          onClick={() => !isExecutingPromotion && setIsPromoteOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    Academic Year Class Promotion Wizard
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Preview student transitions first. An automatic safety backup snapshot is saved before execution.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isExecutingPromotion}
                onClick={() => setIsPromoteOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200/80 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-3">Current Class</th>
                      <th className="py-2.5 px-3 text-right">Students</th>
                      <th className="py-2.5 px-3">Next Academic Year Destination</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {classes.map((cls) => (
                      <tr key={cls.id}>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {formatClassGradeShortLabel(classes, cls.section)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-600">
                          {countBySection[cls.section] || 0}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            aria-label={`Promotion target for ${cls.section}`}
                            value={promotionMappings[cls.section] || PROMOTION_KEEP_ACTION}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setPromotionMappings((prev) => ({ ...prev, [cls.section]: nextVal }));
                              setPromotionPreview(null);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
                          >
                            <option value={PROMOTION_KEEP_ACTION}>Keep in {cls.section} (No change)</option>
                            {classes
                              .filter((target) => target.section !== cls.section)
                              .map((target) => (
                                <option key={target.id} value={target.section}>
                                  Promote to {formatClassGradeShortLabel(classes, target.section)}
                                </option>
                              ))}
                            <option value={PROMOTION_GRADUATE_ACTION}>
                              Graduate / Archive (Remove from active roster)
                            </option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promoteNormalizeRolls}
                    onChange={(e) => {
                      setPromoteNormalizeRolls(e.target.checked);
                      setPromotionPreview(null);
                    }}
                    className="rounded border-slate-300"
                  />
                  <span>Auto-normalize roll numbers (01..N) in promoted classes</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promoteResetAttendance}
                    onChange={(e) => {
                      setPromoteResetAttendance(e.target.checked);
                      setPromotionPreview(null);
                    }}
                    className="rounded border-slate-300"
                  />
                  <span>Reset annual attendance fields for the new year</span>
                </label>
              </div>

              {promotionPreview && (
                <div
                  data-testid="promotion-dryrun-preview"
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-slate-900">
                    Dry-Run Preview (No Changes Applied Yet)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500">Promoted:</span>{' '}
                      <strong className="text-emerald-700">{promotionPreview.promotedCount}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Graduated:</span>{' '}
                      <strong className="text-amber-700">{promotionPreview.graduatedCount}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Unchanged:</span>{' '}
                      <strong className="text-slate-800">{promotionPreview.keptCount}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Rolls Renumbered:</span>{' '}
                      <strong className="text-slate-800">{promotionPreview.renumberedCount}</strong>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    Active roster size: {promotionPreview.totalBefore} →{' '}
                    <strong>{promotionPreview.totalAfter}</strong> students.
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isExecutingPromotion}
                onClick={() => setIsPromoteOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="promotion-dryrun-btn"
                  disabled={isRunningPromoteDryRun || isExecutingPromotion}
                  onClick={() => void handleRunPromoteRequest(true)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {isRunningPromoteDryRun ? 'Calculating...' : 'Preview Dry Run'}
                </button>
                <button
                  type="button"
                  data-testid="promotion-execute-btn"
                  disabled={
                    !promotionPreview ||
                    (promotionPreview.promotedCount === 0 && promotionPreview.graduatedCount === 0) ||
                    isExecutingPromotion
                  }
                  onClick={() => void handleRunPromoteRequest(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  {isExecutingPromotion
                    ? 'Executing & Saving Backup...'
                    : 'Execute Promotion (Auto-Backup)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Cross-Class Student Quick Lookup Modal */}
      {isQuickSearchOpen && (
        <div
          data-testid="quick-student-search-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
          onClick={() => setIsQuickSearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[82vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200/80 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                data-testid="quick-student-search-input"
                value={quickSearchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuickSearchQuery(val);
                  if (quickSearchTimerRef.current) clearTimeout(quickSearchTimerRef.current);
                  quickSearchTimerRef.current = setTimeout(() => {
                    void runQuickStudentSearch(val);
                  }, 180);
                }}
                placeholder="Search any student by name, roll no, admission no, parent, or house..."
                className="flex-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setIsQuickSearchOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {isSearchingStudents && quickSearchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">Searching school directory...</div>
              ) : quickSearchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No students matched &ldquo;{quickSearchQuery}&rdquo;.
                </div>
              ) : (
                quickSearchResults.map((stu) => (
                  <div
                    key={stu.studentId}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {stu.name}
                        <span className="ml-2 font-normal text-slate-500 tabular-nums">
                          Roll {stu.rollNo || '—'} · {stu.gradeLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {stu.fatherName ? `Parent: ${stu.fatherName}` : 'Parent not listed'}
                        {stu.admissionNo ? ` · Adm ${stu.admissionNo}` : ''}
                        {stu.house ? ` · ${stu.house}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIsQuickSearchOpen(false);
                          setDossierStudentId(stu.studentId);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Transcript
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsQuickSearchOpen(false);
                          onOpenClassSheet(stu.section);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Open Class
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <StudentDossierModal
        studentId={dossierStudentId}
        onClose={() => setDossierStudentId(null)}
        showToast={showToast}
      />
    </div>
  );
}
