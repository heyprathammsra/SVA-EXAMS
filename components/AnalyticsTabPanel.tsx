'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  BookOpen,
  Download,
  FileText,
  Layers,
  Minus,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import {
  ClassDefinition,
  ExamConfig,
  StudentReportRow,
} from '@/lib/report-card-types';
import {
  ExamBreakdownsStore,
  ExamMarksStore,
} from '@/lib/erp-persistence';
import {
  computeClassAnalyticsSnapshot,
  type StudentExamScorePoint,
  type StudentProgressRow,
} from '@/lib/class-analytics';
import { buildCsvDocument } from '@/lib/csv-safe';
import type { TeacherProfile } from '@/lib/teacher-permissions';

export interface AnalyticsTabPanelProps {
  userRole: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  selectedClass: string;
  selectedExam: string;
  classes: ClassDefinition[];
  visibleClassSections: string[];
  classCounts: Record<string, number>;
  students: StudentReportRow[];
  examConfigs: Record<string, ExamConfig>;
  visibleExamConfigs: ExamConfig[];
  examMarksStore: ExamMarksStore;
  examBreakdownsStore: ExamBreakdownsStore;
  isClassTeacherOfSelectedClass: boolean;
  allowedSubjectNamesForTeacher?: string[] | null;
  getClassGradeLabel: (section: string) => string;
  onSelectClass: (val: string) => void;
  onOpenStudentReportCard: (studentId: string, examId?: string) => void;
  onOpenMarksEntry: () => void;
}

type ProgressFilter = 'all' | 'improved' | 'dropped' | 'attention';
type SortColumn = 'roll' | 'name' | 'baseline' | 'target' | 'delta';

const GRADE_BAR_COLORS: Record<string, string> = {
  A1: '#1d4ed8',
  A2: '#2563eb',
  B1: '#0284c7',
  B2: '#0d9488',
  C1: '#16a34a',
  C2: '#ca8a04',
  D: '#ea580c',
  E: '#dc2626',
};

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)}%`;
}

function formatDelta(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

/**
 * Lightweight inline SVG sparkline rendering a student's real percentage trend
 * across chronological exams. Zero chart library overhead.
 */
const StudentSparkline = React.memo(function StudentSparkline({
  points,
}: {
  points: StudentExamScorePoint[];
}) {
  const validPoints = points
    .map((pt, index) => ({ ...pt, index }))
    .filter((pt): pt is StudentExamScorePoint & { index: number; pct: number } => pt.pct !== null);

  if (validPoints.length === 0) {
    return <span className="text-[11px] text-slate-300 select-none">—</span>;
  }

  const width = 72;
  const height = 22;
  const padX = 5;
  const padY = 4;
  const maxIndex = Math.max(points.length - 1, 1);

  const coords = validPoints.map((pt) => {
    const x =
      validPoints.length === 1
        ? width / 2
        : padX + (pt.index / maxIndex) * (width - padX * 2);
    const clamped = Math.max(0, Math.min(100, pt.pct));
    const y = height - padY - (clamped / 100) * (height - padY * 2);
    return { x, y, pct: pt.pct, code: pt.code };
  });

  const first = coords[0].pct;
  const last = coords[coords.length - 1].pct;
  const strokeColor =
    coords.length < 2
      ? '#64748b'
      : last - first >= 1.5
      ? '#16a34a'
      : last - first <= -1.5
      ? '#dc2626'
      : '#2563eb';

  const polylineStr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-label={`Exam trend: ${validPoints.map((p) => `${p.code} ${p.pct.toFixed(0)}%`).join(', ')}`}
    >
      {coords.length >= 2 && (
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylineStr}
        />
      )}
      {coords.map((c, i) => (
        <circle
          key={i}
          cx={c.x}
          cy={c.y}
          r={i === coords.length - 1 ? 2.6 : 1.8}
          fill={i === coords.length - 1 ? strokeColor : '#ffffff'}
          stroke={strokeColor}
          strokeWidth="1.25"
        >
          <title>{`${c.code}: ${c.pct.toFixed(1)}%`}</title>
        </circle>
      ))}
    </svg>
  );
});

const AnalyticsTabPanel = React.memo(function AnalyticsTabPanel({
  userRole,
  selectedClass,
  selectedExam,
  classes,
  visibleClassSections,
  classCounts,
  students,
  examConfigs,
  visibleExamConfigs,
  examMarksStore,
  examBreakdownsStore,
  isClassTeacherOfSelectedClass,
  allowedSubjectNamesForTeacher,
  getClassGradeLabel,
  onSelectClass,
  onOpenStudentReportCard,
  onOpenMarksEntry,
}: AnalyticsTabPanelProps) {
  const [customBaselineExamId, setCustomBaselineExamId] = useState<string | null>(null);
  const [customTargetExamId, setCustomTargetExamId] = useState<string | null>(null);
  const [focusedSubject, setFocusedSubject] = useState<string>('overall');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<SortColumn>('delta');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [hoveredExamId, setHoveredExamId] = useState<string | null>(null);

  const visibleExamIds = useMemo(
    () => visibleExamConfigs.map((e) => e.id),
    [visibleExamConfigs]
  );

  // Filter students to selectedClass (or all visible sections if admin selected 'all')
  const scopedStudents = useMemo(() => {
    const visibleSet = new Set(visibleClassSections.map((s) => s.toLowerCase()));
    return students.filter((stu) => {
      if (selectedClass && selectedClass !== 'all') {
        return stu.section.toLowerCase() === selectedClass.toLowerCase();
      }
      if (userRole === 'admin') return true;
      return visibleSet.has(stu.section.toLowerCase());
    });
  }, [students, selectedClass, visibleClassSections, userRole]);

  const effectiveAllowedSubjects = useMemo(() => {
    if (userRole === 'admin' || isClassTeacherOfSelectedClass) return null;
    return allowedSubjectNamesForTeacher && allowedSubjectNamesForTeacher.length > 0
      ? allowedSubjectNamesForTeacher
      : null;
  }, [userRole, isClassTeacherOfSelectedClass, allowedSubjectNamesForTeacher]);

  const snapshot = useMemo(
    () =>
      computeClassAnalyticsSnapshot({
        students: scopedStudents,
        classes,
        examConfigs,
        visibleExamIds,
        examMarksStore,
        examBreakdownsStore,
        activeExamId: selectedExam,
        baselineExamId: customBaselineExamId,
        targetExamId: customTargetExamId,
        allowedSubjectNames: effectiveAllowedSubjects,
      }),
    [
      scopedStudents,
      classes,
      examConfigs,
      visibleExamIds,
      examMarksStore,
      examBreakdownsStore,
      selectedExam,
      customBaselineExamId,
      customTargetExamId,
      effectiveAllowedSubjects,
    ]
  );

  // Reset subject focus cleanly if user switches class to one that doesn't have that subject
  const activeSubjectFocus =
    focusedSubject === 'overall' || snapshot.availableSubjects.includes(focusedSubject)
      ? focusedSubject
      : 'overall';

  const baselineCode = snapshot.baselineExamId
    ? examConfigs[snapshot.baselineExamId]?.code || snapshot.baselineExamId
    : 'Baseline';
  const targetCode = snapshot.targetExamId
    ? examConfigs[snapshot.targetExamId]?.code || snapshot.targetExamId
    : 'Target';

  const hasAnyGradedData = snapshot.examTrajectories.some((t) => t.gradedCount > 0);

  // Compute filtered & sorted student rows for the progress ledger
  const ledgerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const getRowMetrics = (row: StudentProgressRow) => {
      if (activeSubjectFocus !== 'overall') {
        const sub = row.subjectScores[activeSubjectFocus];
        return {
          baseline: sub?.baselinePct ?? null,
          target: sub?.targetPct ?? null,
          delta: sub?.delta ?? null,
        };
      }
      return {
        baseline: row.baselinePct,
        target: row.targetPct,
        delta: row.delta,
      };
    };

    const filtered = snapshot.studentRows.filter((row) => {
      if (q) {
        const matchesQuery =
          row.name.toLowerCase().includes(q) ||
          row.rollNo.toLowerCase().includes(q) ||
          row.section.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      const m = getRowMetrics(row);
      if (progressFilter === 'improved') {
        return m.delta !== null && m.delta >= 1.5;
      }
      if (progressFilter === 'dropped') {
        return m.delta !== null && m.delta <= -1.5;
      }
      if (progressFilter === 'attention') {
        if (activeSubjectFocus !== 'overall') {
          return (m.target !== null && m.target < 45) || (m.delta !== null && m.delta <= -8);
        }
        return row.needsAttention;
      }
      return true;
    });

    const compareNullableNum = (a: number | null, b: number | null, asc: boolean): number => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return asc ? a - b : b - a;
    };

    return [...filtered].sort((a, b) => {
      const ma = getRowMetrics(a);
      const mb = getRowMetrics(b);
      if (sortCol === 'roll') {
        const cmp = a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
        return sortAsc ? cmp : -cmp;
      }
      if (sortCol === 'name') {
        const cmp = a.name.localeCompare(b.name);
        return sortAsc ? cmp : -cmp;
      }
      if (sortCol === 'baseline') return compareNullableNum(ma.baseline, mb.baseline, sortAsc);
      if (sortCol === 'target') return compareNullableNum(ma.target, mb.target, sortAsc);
      const deltaCmp = compareNullableNum(ma.delta, mb.delta, sortAsc);
      if (deltaCmp !== 0) return deltaCmp;
      return compareNullableNum(ma.target, mb.target, false);
    });
  }, [snapshot.studentRows, searchQuery, progressFilter, activeSubjectFocus, sortCol, sortAsc]);

  const handleSortToggle = (col: SortColumn) => {
    if (sortCol === col) {
      setSortAsc((prev) => !prev);
    } else {
      setSortCol(col);
      setSortAsc(col === 'roll' || col === 'name');
    }
  };

  const handleExportAnalyticsCsv = () => {
    const scopeLabel =
      activeSubjectFocus === 'overall' ? 'Overall' : activeSubjectFocus;
    const headers = [
      'Roll No',
      'Student Name',
      'Class / Section',
      `${baselineCode} (${scopeLabel} %)`,
      `${targetCode} (${scopeLabel} %)`,
      'Change (%)',
      `${targetCode} Grade`,
      'Status / Flag',
    ];
    const rows = ledgerRows.map((row) => {
      const m =
        activeSubjectFocus === 'overall'
          ? { baseline: row.baselinePct, target: row.targetPct, delta: row.delta }
          : {
              baseline: row.subjectScores[activeSubjectFocus]?.baselinePct ?? null,
              target: row.subjectScores[activeSubjectFocus]?.targetPct ?? null,
              delta: row.subjectScores[activeSubjectFocus]?.delta ?? null,
            };
      return [
        row.rollNo,
        row.name,
        getClassGradeLabel(row.section),
        m.baseline !== null ? `${m.baseline.toFixed(1)}%` : '',
        m.target !== null ? `${m.target.toFixed(1)}%` : '',
        m.delta !== null ? formatDelta(m.delta) : '',
        row.targetGrade,
        row.attentionReason || (row.targetStatus === 'PASS' ? 'On track' : row.targetStatus),
      ];
    });

    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeClass = (selectedClass === 'all' ? 'All_Classes' : selectedClass).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    a.href = url;
    a.download = `SVA_Progress_${safeClass}_${baselineCode}_to_${targetCode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Multi-exam SVG trajectory chart geometry
  const chartData = snapshot.examTrajectories;
  const activeHoveredPoint =
    chartData.find((p) => p.examId === hoveredExamId) ||
    chartData.find((p) => p.examId === snapshot.targetExamId) ||
    chartData.find((p) => p.avgPct !== null) ||
    null;

  const svgWidth = 560;
  const svgHeight = 224;
  const padLeft = 40;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const xForIndex = (idx: number, total: number) => {
    if (total <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (total - 1)) * plotW;
  };
  const yForPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  const avgLineCoords = chartData
    .map((pt, idx) =>
      pt.avgPct !== null
        ? { x: xForIndex(idx, chartData.length), y: yForPct(pt.avgPct), pt }
        : null
    )
    .filter((v): v is { x: number; y: number; pt: (typeof chartData)[number] } => Boolean(v));

  const passLineCoords = chartData
    .map((pt, idx) =>
      pt.passRate !== null
        ? { x: xForIndex(idx, chartData.length), y: yForPct(pt.passRate), pt }
        : null
    )
    .filter((v): v is { x: number; y: number; pt: (typeof chartData)[number] } => Boolean(v));

  const avgAreaPath =
    avgLineCoords.length >= 2
      ? `M ${avgLineCoords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ` +
        avgLineCoords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
        ` L ${avgLineCoords[avgLineCoords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const classLabel =
    selectedClass === 'all' ? 'All Classes' : getClassGradeLabel(selectedClass);

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Header & Control Strip */}
      <section className="bg-white border border-slate-200/85 rounded-2xl px-4 sm:px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 tracking-[-0.015em] text-balance">
              Class Analytics &amp; Progress Comparison
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span>{classLabel}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="tabular-nums">
                {snapshot.studentCount} {snapshot.studentCount === 1 ? 'student' : 'students'}
              </span>
              {snapshot.baselineExamId && snapshot.targetExamId && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="tabular-nums">
                    Comparing {baselineCode} → {targetCode}
                  </span>
                </>
              )}
              {effectiveAllowedSubjects && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>Scoped to {effectiveAllowedSubjects.join(', ')}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Class Selector */}
            <div className="w-full sm:w-[190px]">
              <CustomSelect
                id="analytics-class-select"
                fullWidth
                icon={<Layers className="w-3.5 h-3.5 text-slate-400" />}
                value={selectedClass}
                onChange={(val) => onSelectClass(val)}
                options={[
                  ...(userRole === 'admin'
                    ? [{ value: 'all', label: `All Classes (${students.length})` }]
                    : []),
                  ...visibleClassSections.map((cls) => ({
                    value: cls,
                    label: `${getClassGradeLabel(cls)} (${classCounts[cls] || 0})`,
                  })),
                ]}
              />
            </div>

            {/* Baseline -> Target Exam Comparison Pair */}
            {snapshot.orderedExamIds.length >= 2 && (
              <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                <div className="w-[146px]">
                  <CustomSelect
                    id="analytics-baseline-exam"
                    fullWidth
                    icon={<BookOpen className="w-3.5 h-3.5 text-slate-400" />}
                    value={snapshot.baselineExamId || snapshot.orderedExamIds[0]}
                    onChange={(val) => setCustomBaselineExamId(val)}
                    options={snapshot.orderedExamIds.map((exId) => ({
                      value: exId,
                      label: `From: ${examConfigs[exId]?.code || exId}`,
                    }))}
                  />
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
                <div className="w-[146px]">
                  <CustomSelect
                    id="analytics-target-exam"
                    fullWidth
                    icon={<BookOpen className="w-3.5 h-3.5 text-blue-600" />}
                    value={snapshot.targetExamId || snapshot.orderedExamIds[0]}
                    onChange={(val) => setCustomTargetExamId(val)}
                    options={snapshot.orderedExamIds.map((exId) => ({
                      value: exId,
                      label: `To: ${examConfigs[exId]?.code || exId}`,
                    }))}
                  />
                </div>
              </div>
            )}

            {hasAnyGradedData && (
              <button
                type="button"
                onClick={handleExportAnalyticsCsv}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {!hasAnyGradedData ? (
        /* Clean Empty State */
        <section className="bg-white border border-slate-200/85 rounded-2xl px-6 py-16 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="max-w-md mx-auto space-y-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center mx-auto">
              <TrendingUp className="w-5 h-5 text-slate-500" />
            </div>
            <h2 className="text-sm font-semibold text-slate-900">
              No exam marks recorded yet for {classLabel}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Once marks are entered for at least one exam, this page automatically tracks class
              averages, subject trends, and student-by-student progress across terms.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenMarksEntry}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Open Marks Entry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* 1. Unified 4-Metric Institutional Summary Strip (hairline divided, zero nested cards) */}
          <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
              {/* Metric 1: Class Average */}
              <div className="px-4 sm:px-5 py-4">
                <p className="text-xs font-medium text-slate-500">{targetCode} Class Average</p>
                <div className="mt-1.5 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-2xl font-semibold text-slate-900 tabular-nums tracking-tight">
                    {formatPct(snapshot.targetAvgPct)}
                  </span>
                  {snapshot.avgDelta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums ${
                        snapshot.avgDelta > 0
                          ? 'text-emerald-700'
                          : snapshot.avgDelta < 0
                          ? 'text-rose-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {snapshot.avgDelta > 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : snapshot.avgDelta < 0 ? (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      ) : (
                        <Minus className="w-3 h-3" />
                      )}
                      {formatDelta(snapshot.avgDelta)} vs {baselineCode}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {snapshot.baselineAvgPct !== null
                    ? `${baselineCode} average: ${formatPct(snapshot.baselineAvgPct)}`
                    : `${snapshot.gradedInTarget} of ${snapshot.studentCount} graded`}
                </p>
              </div>

              {/* Metric 2: Pass Rate */}
              <div className="px-4 sm:px-5 py-4">
                <p className="text-xs font-medium text-slate-500">{targetCode} Pass Rate</p>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold text-slate-900 tabular-nums tracking-tight">
                    {formatPct(snapshot.targetPassRate)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {snapshot.targetPassCount} passed ·{' '}
                  {Math.max(0, snapshot.gradedInTarget - snapshot.targetPassCount)} below pass
                </p>
              </div>

              {/* Metric 3: Momentum */}
              <div className="px-4 sm:px-5 py-4">
                <p className="text-xs font-medium text-slate-500">Term Momentum</p>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold text-emerald-700 tabular-nums tracking-tight">
                    {snapshot.improvedCount}
                  </span>
                  <span className="text-xs font-medium text-slate-600">improved</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {snapshot.declinedCount} declined · {snapshot.steadyCount} steady (±1.5%)
                </p>
              </div>

              {/* Metric 4: Needs Support (Interactive Filter Trigger) */}
              <button
                type="button"
                onClick={() =>
                  setProgressFilter((prev) => (prev === 'attention' ? 'all' : 'attention'))
                }
                className={`px-4 sm:px-5 py-4 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-[-2px] ${
                  progressFilter === 'attention'
                    ? 'bg-amber-50/70'
                    : 'hover:bg-slate-50/80'
                }`}
              >
                <p className="text-xs font-medium text-slate-500">Needs Attention</p>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-semibold tabular-nums tracking-tight ${
                      snapshot.attentionCount > 0 ? 'text-amber-700' : 'text-slate-900'
                    }`}
                  >
                    {snapshot.attentionCount}
                  </span>
                  <span className="text-xs font-medium text-slate-600">
                    {snapshot.attentionCount === 1 ? 'student' : 'students'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {progressFilter === 'attention'
                    ? 'Showing flagged list · Click to clear'
                    : 'Failed, < 45%, or dropped ≥ 8%'}
                </p>
              </button>
            </div>
          </section>

          {/* 2. Two-Column Charts Row (Trajectory + Subject Comparison) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left 7 Cols: Multi-Exam Class Trajectory */}
            <div className="lg:col-span-7 bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Exam-to-Exam Class Trajectory
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Class average and pass rate across all configured exams
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-blue-600 inline-block" aria-hidden="true" />
                    <span>Class Avg</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                    <span>Pass Rate</span>
                  </span>
                </div>
              </div>

              <div className="py-3 w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-auto min-w-[360px]"
                  role="img"
                  aria-label="Class average and pass rate trajectory across exams"
                >
                  <defs>
                    <linearGradient id="svaAvgFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity="0.14" />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Gridlines & Y-Axis Ticks */}
                  {[0, 25, 50, 75, 100].map((tick) => {
                    const y = yForPct(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={svgWidth - padRight}
                          y2={y}
                          stroke={tick === 0 ? '#cbd5e1' : '#f1f5f9'}
                          strokeDasharray={tick === 0 ? undefined : '3 3'}
                          strokeWidth="1"
                        />
                        <text
                          x={padLeft - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          {tick}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Soft Area Fill under Class Average */}
                  {avgAreaPath && <path d={avgAreaPath} fill="url(#svaAvgFill)" />}

                  {/* Pass Rate Dashed Line */}
                  {passLineCoords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth="1.75"
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={passLineCoords
                        .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
                        .join(' ')}
                    />
                  )}

                  {/* Class Average Primary Line */}
                  {avgLineCoords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={avgLineCoords
                        .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
                        .join(' ')}
                    />
                  )}

                  {/* Exam Nodes & X-Axis Labels */}
                  {chartData.map((pt, idx) => {
                    const x = xForIndex(idx, chartData.length);
                    const isFocused = activeHoveredPoint?.examId === pt.examId;
                    const isSelectedComparison =
                      pt.examId === snapshot.baselineExamId || pt.examId === snapshot.targetExamId;
                    return (
                      <g
                        key={pt.examId}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredExamId(pt.examId)}
                        onFocus={() => setHoveredExamId(pt.examId)}
                        tabIndex={0}
                      >
                        {isFocused && (
                          <line
                            x1={x}
                            y1={padTop}
                            x2={x}
                            y2={padTop + plotH}
                            stroke="#cbd5e1"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                          />
                        )}
                        {pt.passRate !== null && (
                          <circle
                            cx={x}
                            cy={yForPct(pt.passRate)}
                            r={isFocused ? 4 : 3}
                            fill="#ffffff"
                            stroke="#16a34a"
                            strokeWidth="1.75"
                          />
                        )}
                        {pt.avgPct !== null && (
                          <>
                            <circle
                              cx={x}
                              cy={yForPct(pt.avgPct)}
                              r={isFocused ? 5.5 : 4.25}
                              fill={isSelectedComparison ? '#1d4ed8' : '#2563eb'}
                              stroke="#ffffff"
                              strokeWidth="2"
                            />
                            <text
                              x={x}
                              y={Math.max(12, yForPct(pt.avgPct) - 10)}
                              textAnchor="middle"
                              className="fill-slate-800 text-[10px] font-semibold font-mono"
                            >
                              {pt.avgPct.toFixed(1)}%
                            </text>
                          </>
                        )}
                        <text
                          x={x}
                          y={svgHeight - 10}
                          textAnchor="middle"
                          className={`text-[11px] ${
                            isSelectedComparison
                              ? 'fill-slate-900 font-semibold'
                              : 'fill-slate-500 font-medium'
                          }`}
                        >
                          {pt.code}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Inspected Exam Summary Footer */}
              {activeHoveredPoint && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-700 font-medium">
                    <span>{activeHoveredPoint.label}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 font-normal tabular-nums">
                      {activeHoveredPoint.gradedCount}/{activeHoveredPoint.totalStudents} graded
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 tabular-nums">
                    <span>
                      Avg:{' '}
                      <strong className="text-slate-900">
                        {formatPct(activeHoveredPoint.avgPct)}
                      </strong>
                    </span>
                    <span>
                      Median:{' '}
                      <strong className="text-slate-900">
                        {formatPct(activeHoveredPoint.medianPct)}
                      </strong>
                    </span>
                    <span>
                      Highest:{' '}
                      <strong className="text-slate-900">
                        {formatPct(activeHoveredPoint.highestPct)}
                      </strong>
                    </span>
                    <span>
                      Pass:{' '}
                      <strong className="text-emerald-700">
                        {formatPct(activeHoveredPoint.passRate)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Right 5 Cols: Subject-Wise Comparison Bars */}
            <div className="lg:col-span-5 bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Subject Comparison ({baselineCode} → {targetCode})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click a subject to inspect student scores below
                  </p>
                </div>
                {activeSubjectFocus !== 'overall' && (
                  <button
                    type="button"
                    onClick={() => setFocusedSubject('overall')}
                    className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                  >
                    Show Overall
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-2.5 flex-1">
                {snapshot.subjectComparisons.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    No subject scores recorded for the selected exams.
                  </p>
                ) : (
                  snapshot.subjectComparisons.map((sub) => {
                    const isSelected = activeSubjectFocus === sub.subject;
                    const baseW = sub.baselineAvg !== null ? Math.min(100, Math.max(0, sub.baselineAvg)) : 0;
                    const tgtW = sub.targetAvg !== null ? Math.min(100, Math.max(0, sub.targetAvg)) : 0;

                    return (
                      <button
                        key={sub.subject}
                        type="button"
                        onClick={() =>
                          setFocusedSubject((prev) => (prev === sub.subject ? 'overall' : sub.subject))
                        }
                        className={`w-full text-left rounded-xl px-2.5 py-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                          isSelected
                            ? 'bg-blue-50/75 ring-1 ring-blue-200'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 truncate">
                            {sub.subject}
                          </span>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-slate-400">
                              {formatPct(sub.baselineAvg)}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">
                              →
                            </span>
                            <span className="font-semibold text-slate-900">
                              {formatPct(sub.targetAvg)}
                            </span>
                            <span
                              className={`w-14 text-right font-semibold ${
                                sub.delta === null
                                  ? 'text-slate-400'
                                  : sub.delta >= 1
                                  ? 'text-emerald-700'
                                  : sub.delta <= -1
                                  ? 'text-rose-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {formatDelta(sub.delta)}
                            </span>
                          </div>
                        </div>

                        {/* Paired horizontal bars: Baseline (slate) + Target (blue) */}
                        <div className="mt-1.5 space-y-1">
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-slate-300 rounded-full transition-[width] duration-200"
                              style={{ width: `${baseW}%` }}
                            />
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full transition-[width] duration-200"
                              style={{ width: `${tgtW}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="pt-3 mt-2 border-t border-slate-100 flex items-center gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-1.5 rounded-full bg-slate-300 inline-block" />
                  <span>{baselineCode}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-1.5 rounded-full bg-blue-600 inline-block" />
                  <span>{targetCode}</span>
                </span>
              </div>
            </div>
          </section>

          {/* 3. Grade Distribution Strip */}
          {snapshot.gradedInTarget > 0 && (
            <section className="bg-white border border-slate-200/85 rounded-2xl px-4 sm:px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  {targetCode} Grade Distribution
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {snapshot.gradedInTarget} graded students
                </span>
              </div>

              <div className="h-3 w-full rounded-full overflow-hidden bg-slate-100 flex">
                {snapshot.gradeDistribution
                  .filter((b) => b.count > 0)
                  .map((b) => (
                    <div
                      key={b.grade}
                      style={{
                        width: `${b.pct}%`,
                        backgroundColor: GRADE_BAR_COLORS[b.grade] || '#64748b',
                      }}
                      title={`Grade ${b.grade}: ${b.count} students (${b.pct}%)`}
                      className="h-full first:rounded-l-full last:rounded-r-full transition-[width] duration-200"
                    />
                  ))}
              </div>

              <div className="mt-3 grid grid-cols-4 sm:grid-cols-8 gap-2 pt-2 border-t border-slate-100">
                {snapshot.gradeDistribution.map((b) => (
                  <div key={b.grade} className="flex items-center gap-2 text-xs tabular-nums">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: GRADE_BAR_COLORS[b.grade] || '#64748b' }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-slate-800">{b.grade}</span>
                    <span className="text-slate-500">{b.count}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. Student Progress Comparison Ledger */}
          <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            {/* Table Toolbar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Interactive Segmented Filter Bar */}
                <div
                  role="tablist"
                  aria-label="Filter student progress"
                  className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60 text-xs"
                >
                  {(
                    [
                      { id: 'all', label: `All (${snapshot.studentCount})` },
                      { id: 'improved', label: `Improved (${snapshot.improvedCount})` },
                      { id: 'dropped', label: `Dropped (${snapshot.declinedCount})` },
                      { id: 'attention', label: `Needs Attention (${snapshot.attentionCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={progressFilter === tab.id}
                      onClick={() => setProgressFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        progressFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                {/* Subject Focus Selector */}
                <div className="w-full sm:w-[175px]">
                  <CustomSelect
                    id="analytics-subject-focus"
                    fullWidth
                    value={activeSubjectFocus}
                    onChange={(val) => setFocusedSubject(val)}
                    options={[
                      { value: 'overall', label: 'Overall Percentage' },
                      ...snapshot.availableSubjects.map((sub) => ({
                        value: sub,
                        label: sub,
                      })),
                    ]}
                  />
                </div>

                {/* Search Input */}
                <div className="relative flex-1 sm:w-[210px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student or roll..."
                    aria-label="Search student or roll number"
                    className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200/90 bg-slate-50/70 focus:bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* High-Density Scannable Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-4 sm:pl-5 pr-3 whitespace-nowrap w-20">
                      <button
                        type="button"
                        onClick={() => handleSortToggle('roll')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Roll</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortToggle('name')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Student</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortToggle('baseline')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                      >
                        <span>{baselineCode}</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortToggle('target')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                      >
                        <span>{targetCode}</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortToggle('delta')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                      >
                        <span>Change</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap hidden md:table-cell">
                      All-Exam Trend
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap hidden sm:table-cell">
                      Grade / Signal
                    </th>
                    <th className="py-2.5 pl-3 pr-4 sm:pr-5 text-right whitespace-nowrap">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {ledgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No students match the current filter.
                      </td>
                    </tr>
                  ) : (
                    ledgerRows.map((row) => {
                      const subMetric =
                        activeSubjectFocus !== 'overall'
                          ? row.subjectScores[activeSubjectFocus]
                          : null;
                      const baseVal = subMetric ? subMetric.baselinePct : row.baselinePct;
                      const tgtVal = subMetric ? subMetric.targetPct : row.targetPct;
                      const deltaVal = subMetric ? subMetric.delta : row.delta;

                      const deltaTone =
                        deltaVal === null
                          ? 'text-slate-400'
                          : deltaVal >= 1.5
                          ? 'text-emerald-700'
                          : deltaVal <= -1.5
                          ? 'text-rose-700'
                          : 'text-slate-600';

                      return (
                        <tr
                          key={row.studentId}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-2.5 pl-4 sm:pl-5 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {row.rollNo}
                          </td>
                          <td className="py-2.5 px-3 min-w-[160px]">
                            <div className="font-medium text-slate-900 truncate max-w-[220px]">
                              {row.name}
                            </div>
                            {selectedClass === 'all' && (
                              <div className="text-[11px] text-slate-500">
                                {getClassGradeLabel(row.section)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatPct(baseVal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatPct(tgtVal)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${deltaTone}`}
                          >
                            <span className="inline-flex items-center justify-end gap-0.5">
                              {deltaVal !== null && deltaVal >= 1.5 && (
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              {deltaVal !== null && deltaVal <= -1.5 && (
                                <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              {formatDelta(deltaVal)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 hidden md:table-cell">
                            <StudentSparkline points={row.trajectory} />
                          </td>
                          <td className="py-2.5 px-3 hidden sm:table-cell whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-semibold text-slate-800 tabular-nums">
                                {row.targetGrade}
                              </span>
                              {row.attentionReason ? (
                                <>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-amber-800 font-medium">
                                    {row.attentionReason}
                                  </span>
                                </>
                              ) : row.targetRank && row.targetRank <= 3 ? (
                                <>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-blue-700 font-medium tabular-nums">
                                    Rank #{row.targetRank}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-2.5 pl-3 pr-4 sm:pr-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenStudentReportCard(
                                  row.studentId,
                                  snapshot.targetExamId || undefined
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span>Report</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
});

export default AnalyticsTabPanel;
