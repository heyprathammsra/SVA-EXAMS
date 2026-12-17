'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  AUDIT_RETENTION_DAYS,
  AuditCategoryFilter,
  formatAuditActionLabel,
  formatRelativeTimeCompact,
  sanitizeCsvCellForAudit,
  type StaffAuditSummary,
} from '@/lib/audit-retention';
import { getAdminAuthHeaders } from '@/lib/auth-client';
import type { AuditLogRecord, AuditTrailSummaryStats } from '@/lib/db/adapter';

interface SecurityAuditTrailCardProps {
  refreshTrigger?: string | number | null;
}

type AuditViewMode = 'log' | 'staff';

const AUDIT_TABS: Array<{ id: AuditCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'access', label: 'Access' },
  { id: 'marks', label: 'Marks' },
  { id: 'exports', label: 'Exports' },
  { id: 'admin', label: 'Admin' },
  { id: 'alerts', label: 'Alerts' },
];

function getActionTextTone(action: string): string {
  switch (action) {
    case 'marks.edited':
      return 'text-violet-700 font-semibold';
    case 'auth.failed':
    case 'auth.rate_limited':
    case 'erp_state.reset':
      return 'text-rose-700 font-semibold';
    case 'auth.login':
      return 'text-emerald-700 font-medium';
    case 'auth.logout':
    case 'auth.close':
      return 'text-slate-600 font-medium';
    case 'export.excel':
    case 'export.csv':
    case 'export.pdf':
    case 'roster.export':
    case 'backup.json':
    case 'backup.zip':
    case 'db.backup_export':
      return 'text-sky-700 font-medium';
    case 'exam.lock':
    case 'exam.unlock':
    case 'backup.restore':
    case 'db.backup_restore':
      return 'text-indigo-700 font-medium';
    default:
      return 'text-slate-800 font-medium';
  }
}

function formatAuditTimestamp(ms: number): { date: string; time: string; full: string } {
  const d = new Date(ms);
  return {
    date: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
    time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    full: d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}

export default function SecurityAuditTrailCard({
  refreshTrigger,
}: SecurityAuditTrailCardProps) {
  const [viewMode, setViewMode] = useState<AuditViewMode>('log');
  const [category, setCategory] = useState<AuditCategoryFilter>('all');
  const [selectedActor, setSelectedActor] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [staffSummaries, setStaffSummaries] = useState<StaffAuditSummary[]>([]);
  const [summary, setSummary] = useState<AuditTrailSummaryStats>({
    totalEvents: 0,
    activeStaffCount: 0,
    signIns: 0,
    post1hMarkEdits: 0,
    alerts: 0,
    actors: [],
  });
  const [retentionDays, setRetentionDays] = useState<number>(AUDIT_RETENTION_DAYS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeReqSeqRef = useRef<number>(0);

  // Live debounced search while typing
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) return;
    const timer = window.setTimeout(() => {
      setAppliedQuery(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedQuery]);

  // Keep relative timestamps fresh every 60s
  useEffect(() => {
    const interval = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const fetchAuditLogs = useCallback(
    async (
      targetCategory: AuditCategoryFilter,
      targetQuery: string,
      targetActor: string
    ) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqSeq = ++activeReqSeqRef.current;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const params = new URLSearchParams();
        params.set('category', targetCategory);
        params.set('limit', '150');
        if (targetActor && targetActor !== 'all') {
          params.set('actor', targetActor);
        }
        if (targetQuery.trim()) {
          params.set('query', targetQuery.trim());
        }

        const res = await fetch(`/api/db/audit-trail?${params.toString()}`, {
          cache: 'no-store',
          headers: { ...getAdminAuthHeaders() },
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);

        if (reqSeq !== activeReqSeqRef.current) return;

        if (!res.ok || !data?.ok) {
          setErrorMessage(data?.error || 'Could not load security audit activity.');
          return;
        }

        setLogs(Array.isArray(data.logs) ? (data.logs as AuditLogRecord[]) : []);
        setStaffSummaries(
          Array.isArray(data.staffSummaries) ? (data.staffSummaries as StaffAuditSummary[]) : []
        );
        if (data.summary && typeof data.summary === 'object') {
          setSummary({
            totalEvents: Number(data.summary.totalEvents || 0),
            activeStaffCount: Number(data.summary.activeStaffCount || 0),
            signIns: Number(data.summary.signIns || 0),
            post1hMarkEdits: Number(data.summary.post1hMarkEdits || 0),
            alerts: Number(data.summary.alerts || 0),
            actors: Array.isArray(data.summary.actors) ? data.summary.actors : [],
          });
        }
        if (typeof data.retentionDays === 'number' && data.retentionDays > 0) {
          setRetentionDays(data.retentionDays);
        }
        setNowTick(Date.now());
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (reqSeq !== activeReqSeqRef.current) return;
        setErrorMessage('Network error while loading audit trail.');
      } finally {
        if (reqSeq === activeReqSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchAuditLogs(category, appliedQuery, selectedActor);
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [category, appliedQuery, selectedActor, refreshTrigger, fetchAuditLogs]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  };

  const handleResetFilters = () => {
    setCategory('all');
    setSelectedActor('all');
    setSearchInput('');
    setAppliedQuery('');
  };

  const hasActiveFilters =
    category !== 'all' || selectedActor !== 'all' || Boolean(appliedQuery);

  const handleInspectStaff = (actorName: string) => {
    setSelectedActor(actorName);
    setCategory('all');
    setViewMode('log');
  };

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const headers = ['Time', 'User', 'Role', 'Event', 'Action Code', 'Details', 'Source'];
    const lines = [headers.map((h) => sanitizeCsvCellForAudit(h)).join(',')];
    for (const row of logs) {
      const ts = new Date(row.createdAt).toISOString();
      lines.push(
        [
          ts,
          row.actor,
          row.role,
          formatAuditActionLabel(row.action),
          row.action,
          row.summary,
          row.source || 'local-client',
        ]
          .map((cell) => sanitizeCsvCellForAudit(cell))
          .join(',')
      );
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `sva-audit-trail-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const actorOptions = useMemo(() => {
    const set = new Set<string>(summary.actors);
    if (selectedActor !== 'all') set.add(selectedActor);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [summary.actors, selectedActor]);

  return (
    <section
      data-testid="security-audit-trail-card"
      data-active-category={category}
      data-view-mode={viewMode}
      data-loading={isLoading ? 'true' : 'false'}
      className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Security &amp; Activity Audit Trail
            </h2>
            <p className="text-xs text-slate-500">
              Tracks sign-ins, app close times, staff work, and marks changed after 1 hour.
              Retained for {retentionDays} days, then automatically deleted.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="audit-export-csv-btn"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            data-testid="audit-refresh-btn"
            onClick={() => void fetchAuditLogs(category, appliedQuery, selectedActor)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 7-Day Real Activity Overview Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/40">
        <button
          type="button"
          onClick={() => setViewMode('staff')}
          className="px-6 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-slate-500">Active Staff (7d)</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
            {summary.activeStaffCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('log');
            setCategory('access');
          }}
          className="px-6 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-slate-500">Sign-Ins (7d)</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
            {summary.signIns}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('log');
            setCategory('marks');
          }}
          className="px-6 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-slate-500">Marks Edited (&gt;1h)</div>
          <div
            className={`mt-0.5 text-lg font-semibold tabular-nums ${
              summary.post1hMarkEdits > 0 ? 'text-violet-700' : 'text-slate-900'
            }`}
          >
            {summary.post1hMarkEdits}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('log');
            setCategory('alerts');
          }}
          className="px-6 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-slate-500">Alerts &amp; Events</div>
          <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
            <span
              className={`text-lg font-semibold ${
                summary.alerts > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {summary.alerts}
            </span>
            <span className="text-xs text-slate-400">
              / {summary.totalEvents} total
            </span>
          </div>
        </button>
      </div>

      {/* Controls Bar */}
      <div className="px-6 py-3.5 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Primary View Switch */}
          <div
            role="tablist"
            aria-label="Audit view mode"
            className="inline-flex items-center gap-0.5 bg-slate-100 p-1 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'log'}
              data-testid="audit-view-log"
              onClick={() => setViewMode('log')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'log'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activity Log
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'staff'}
              data-testid="audit-view-staff"
              onClick={() => setViewMode('staff')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'staff'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff Sessions
            </button>
          </div>

          {viewMode === 'log' && (
            <div
              role="tablist"
              aria-label="Audit log categories"
              className="inline-flex flex-wrap items-center gap-0.5 bg-slate-100/80 p-1 rounded-lg"
            >
              {AUDIT_TABS.map((tab) => {
                const isActive = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`audit-tab-${tab.id}`}
                    onClick={() => setCategory(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {viewMode === 'log' && (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full xl:w-auto">
            {/* Staff Filter */}
            <div className="relative shrink-0">
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Filter by staff member"
                data-testid="audit-actor-select"
                value={selectedActor}
                onChange={(e) => setSelectedActor(e.target.value)}
                className="pl-7 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-slate-900 cursor-pointer"
              >
                <option value="all">All staff</option>
                {actorOptions.map((actorName) => (
                  <option key={actorName} value={actorName}>
                    {actorName}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Search */}
            <form onSubmit={handleSearchSubmit} className="relative flex-1 xl:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="audit-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search staff, subject, event..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
              {(searchInput || appliedQuery) && (
                <button
                  type="button"
                  aria-label="Clear audit search"
                  onClick={() => {
                    setSearchInput('');
                    setAppliedQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="mx-6 mt-4 flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200/80 text-xs text-rose-700"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Table Viewport */}
      {viewMode === 'staff' ? (
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          {isLoading && staffSummaries.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="px-6 py-3.5 flex items-center gap-6 animate-pulse">
                  <div className="h-3.5 w-28 bg-slate-100 rounded" />
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                  <div className="h-3.5 flex-1 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : staffSummaries.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1.5">
              <div className="text-xs font-medium text-slate-700">
                No staff session activity recorded in the last {retentionDays} days
              </div>
              <p className="text-xs text-slate-500">
                Sign-in times, close times, and work summaries will appear here automatically.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50/95 border-b border-slate-200/70">
                <tr className="text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-6 pr-3 whitespace-nowrap">Staff</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Last Sign-In</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Last Closed / Out</th>
                  <th className="py-2.5 px-3">Recent Work</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Edited (&gt;1h)</th>
                  <th className="py-2.5 pl-3 pr-6 whitespace-nowrap text-right">Logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {staffSummaries.map((staff) => {
                  const loginTs = staff.lastLoginAt ? formatAuditTimestamp(staff.lastLoginAt) : null;
                  const closeTs = staff.lastCloseAt ? formatAuditTimestamp(staff.lastCloseAt) : null;
                  return (
                    <tr
                      key={staff.actor}
                      data-testid="audit-staff-row"
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3 whitespace-nowrap align-top">
                        <div className="font-medium text-slate-900">{staff.actor}</div>
                        <div className="text-[11px] text-slate-400 capitalize">
                          {staff.role}
                          {staff.lastSource ? ` · ${staff.lastSource}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums align-top">
                        {loginTs ? (
                          <>
                            <div className="text-slate-800">{loginTs.time}</div>
                            <div className="text-[11px] text-slate-400">
                              {loginTs.date} · {formatRelativeTimeCompact(staff.lastLoginAt!, nowTick)}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums align-top">
                        {closeTs ? (
                          <>
                            <div className="text-slate-800">{closeTs.time}</div>
                            <div className="text-[11px] text-slate-400">
                              {staff.lastCloseAction === 'auth.logout' ? 'Signed out' : 'App closed'} ·{' '}
                              {closeTs.date}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">Active / none yet</span>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top max-w-md">
                        <div className="text-slate-700 truncate" title={staff.latestWorkSummary || undefined}>
                          {staff.latestWorkSummary || 'Sign-in / viewing only'}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {staff.workEventsCount} work action{staff.workEventsCount === 1 ? '' : 's'}
                          {staff.exportsCount > 0 ? ` · ${staff.exportsCount} export${staff.exportsCount === 1 ? '' : 's'}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-right tabular-nums align-top">
                        {staff.post1hMarkEditsCount > 0 ? (
                          <span className="font-semibold text-violet-700">
                            {staff.post1hMarkEditsCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-6 whitespace-nowrap text-right align-top">
                        <button
                          type="button"
                          onClick={() => handleInspectStaff(staff.actor)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
                        >
                          Inspect
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          {isLoading && logs.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-6 py-3.5 flex items-center gap-6 animate-pulse">
                  <div className="h-3.5 w-20 bg-slate-100 rounded" />
                  <div className="h-3.5 w-20 bg-slate-100 rounded" />
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                  <div className="h-3.5 flex-1 bg-slate-100 rounded" />
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-2.5">
              <div className="text-xs font-medium text-slate-700">
                No matching activity recorded in the last {retentionDays} days
              </div>
              <p className="text-xs text-slate-500 max-w-sm">
                Sign-ins, app close times, marks saved, marks changed after 1 hour, and exports
                appear here automatically.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50/95 border-b border-slate-200/70">
                <tr className="text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-6 pr-3 whitespace-nowrap">Time</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Staff</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Event</th>
                  <th className="py-2.5 px-3">Details</th>
                  <th className="py-2.5 pl-3 pr-6 whitespace-nowrap text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((entry, idx) => {
                  const ts = formatAuditTimestamp(entry.createdAt);
                  const isMarkAlert = entry.action === 'marks.edited';
                  const isSecurityAlert =
                    entry.action === 'auth.failed' || entry.action === 'auth.rate_limited';
                  return (
                    <tr
                      key={entry.id ?? `${entry.createdAt}-${idx}`}
                      data-testid="audit-log-row"
                      data-action={entry.action}
                      className={
                        isMarkAlert
                          ? 'bg-violet-50/40 hover:bg-violet-50/70 transition-colors'
                          : isSecurityAlert
                            ? 'bg-rose-50/35 hover:bg-rose-50/60 transition-colors'
                            : 'hover:bg-slate-50/70 transition-colors'
                      }
                    >
                      <td
                        className="py-3 pl-6 pr-3 whitespace-nowrap tabular-nums align-top"
                        title={ts.full}
                      >
                        <div className="font-medium text-slate-800">
                          {ts.time}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ts.date} · {formatRelativeTimeCompact(entry.createdAt, nowTick)}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedActor(entry.actor)}
                          title={`Filter logs by ${entry.actor}`}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-medium text-slate-900 group-hover:underline">
                            {entry.actor}
                          </div>
                          <div className="text-[11px] text-slate-400 capitalize">{entry.role}</div>
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap align-top">
                        <span className={`text-xs ${getActionTextTone(entry.action)}`}>
                          {formatAuditActionLabel(entry.action)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-700 align-top max-w-lg break-words leading-relaxed">
                        {entry.summary}
                      </td>
                      <td className="py-3 pl-3 pr-6 whitespace-nowrap text-right font-mono text-[11px] text-slate-500 tabular-nums align-top">
                        {entry.source || 'local-client'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Quiet Footer Metadata */}
      <div className="px-6 py-2.5 border-t border-slate-100 bg-slate-50/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
        <span>
          {viewMode === 'staff'
            ? `${staffSummaries.length} staff member${staffSummaries.length === 1 ? '' : 's'} active in last ${retentionDays} days`
            : `Showing ${logs.length} of ${summary.totalEvents} stored events`}
        </span>
        <span>
          Auto-purged after {retentionDays} days
          {selectedActor !== 'all' ? ` · Filtered to ${selectedActor}` : ''}
        </span>
      </div>
    </section>
  );
}
