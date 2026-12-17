import type { SchoolDatabaseAdapter } from './adapter';
import {
  type AutoRepairAction,
  type FullAutoRepairReport,
  runFullServerAutoRepair,
} from './auto-repair';

export const WATCHDOG_INTERVAL_MS = 5 * 60 * 1000; // Check every 5 minutes 24/7
export const WATCHDOG_STARTUP_DELAY_MS = 12 * 1000; // Initial check 12s after server start
const WAL_OPTIMIZE_EVERY_N_TICKS = 6; // Compact WAL every 30 minutes (6 * 5 min)
const MAX_RECENT_HISTORY = 25;
const CLIENT_REPORT_RATE_WINDOW_MS = 60 * 1000;
const CLIENT_REPORT_MAX_PER_WINDOW = 15;

export interface WatchdogRepairHistoryItem {
  id: string;
  ranAt: number;
  durationMs: number;
  reason: string;
  actor: string;
  ok: boolean;
  issuesDetected: number;
  issuesFixed: number;
  snapshotCreatedId: string | null;
  walPagesCheckpointed: number;
  cleanedOrphanedAssets: number;
  summary: string;
  actions: AutoRepairAction[];
}

export interface ClientRecoveryEvent {
  id: string;
  recordedAt: number;
  actor: string;
  role: string;
  source: string;
  message: string;
  recoveryAction: string;
  route: string;
  stack?: string;
}

export interface SelfHealingWatchdogSnapshot {
  active: boolean;
  startedAt: number | null;
  intervalMs: number;
  lastCheckAt: number | null;
  lastRepairAt: number | null;
  lastStatus: 'healthy' | 'repaired' | 'warning' | 'idle';
  lastSummary: string;
  totalChecksRun: number;
  totalIssuesFixed: number;
  recentRepairs: WatchdogRepairHistoryItem[];
  recentClientRecoveries: ClientRecoveryEvent[];
}

interface InternalWatchdogState {
  active: boolean;
  startedAt: number | null;
  lastCheckAt: number | null;
  lastRepairAt: number | null;
  lastStatus: 'healthy' | 'repaired' | 'warning' | 'idle';
  lastSummary: string;
  totalChecksRun: number;
  totalIssuesFixed: number;
  tickCount: number;
  isRunning: boolean;
  recentRepairs: WatchdogRepairHistoryItem[];
  recentClientRecoveries: ClientRecoveryEvent[];
  clientReportRateMap: Map<string, number[]>;
  intervalTimer?: ReturnType<typeof setInterval>;
  startupTimer?: ReturnType<typeof setTimeout>;
}

const globalForWatchdog = globalThis as unknown as {
  __svaSelfHealingWatchdog?: InternalWatchdogState;
};

function getWatchdogState(): InternalWatchdogState {
  if (!globalForWatchdog.__svaSelfHealingWatchdog) {
    globalForWatchdog.__svaSelfHealingWatchdog = {
      active: false,
      startedAt: null,
      lastCheckAt: null,
      lastRepairAt: null,
      lastStatus: 'idle',
      lastSummary: 'Watchdog ready — waiting for initial health check.',
      totalChecksRun: 0,
      totalIssuesFixed: 0,
      tickCount: 0,
      isRunning: false,
      recentRepairs: [],
      recentClientRecoveries: [],
      clientReportRateMap: new Map<string, number[]>(),
    };
  }
  return globalForWatchdog.__svaSelfHealingWatchdog;
}

function pushRepairHistory(state: InternalWatchdogState, report: FullAutoRepairReport): void {
  const item: WatchdogRepairHistoryItem = {
    id: `rep_${report.ranAt}_${Math.random().toString(36).slice(2, 7)}`,
    ranAt: report.ranAt,
    durationMs: report.durationMs,
    reason: report.reason,
    actor: report.actor,
    ok: report.ok,
    issuesDetected: report.issuesDetected,
    issuesFixed: report.issuesFixed,
    snapshotCreatedId: report.snapshotCreatedId,
    walPagesCheckpointed: report.walPagesCheckpointed,
    cleanedOrphanedAssets: report.cleanedOrphanedAssets,
    summary: report.summary,
    actions: report.actions,
  };
  state.recentRepairs = [item, ...state.recentRepairs].slice(0, MAX_RECENT_HISTORY);
}

/**
 * Executes a managed auto-repair or diagnostic scan while preventing concurrent
 * overlapping repair runs and recording live telemetry into the watchdog state.
 */
export async function executeManagedAutoRepair(params: {
  db: SchoolDatabaseAdapter;
  actor: string;
  role?: string;
  reason: string;
  dryRun?: boolean;
  optimizeWal?: boolean;
  cleanOrphanedMedia?: boolean;
  orphanMinAgeMs?: number;
}): Promise<FullAutoRepairReport> {
  const wd = getWatchdogState();
  const {
    db,
    actor,
    role = 'system',
    reason,
    dryRun = false,
    optimizeWal = !dryRun,
    cleanOrphanedMedia = true,
    orphanMinAgeMs = dryRun ? 10 * 60 * 1000 : 10 * 60 * 1000,
  } = params;

  const report = await runFullServerAutoRepair({
    db,
    actor,
    role,
    reason,
    dryRun,
    optimizeWal,
    cleanOrphanedMedia,
    orphanMinAgeMs,
  });

  wd.lastCheckAt = report.ranAt;
  wd.totalChecksRun += 1;

  if (!dryRun) {
    if (report.issuesFixed > 0) {
      wd.lastRepairAt = report.ranAt;
      wd.totalIssuesFixed += report.issuesFixed;
      wd.lastStatus = 'repaired';
    } else if (!report.ok) {
      wd.lastStatus = 'warning';
    } else {
      wd.lastStatus = 'healthy';
    }
    wd.lastSummary = report.summary;
    pushRepairHistory(wd, report);
  } else {
    wd.lastStatus = report.issuesDetected > 0 ? 'warning' : 'healthy';
    wd.lastSummary = report.summary;
  }

  return report;
}

async function runScheduledWatchdogTick(adapter: SchoolDatabaseAdapter, isStartup: boolean): Promise<void> {
  const wd = getWatchdogState();
  if (wd.isRunning) return;
  wd.isRunning = true;

  try {
    const health = adapter.getHealth();
    if (!health.initialized) {
      wd.lastCheckAt = Date.now();
      wd.totalChecksRun += 1;
      wd.lastStatus = 'idle';
      wd.lastSummary = 'Database not initialized yet — standing by.';
      return;
    }

    wd.tickCount += 1;
    const shouldCompactWal = !isStartup && wd.tickCount % WAL_OPTIMIZE_EVERY_N_TICKS === 0;

    // Step 1: Fast read-only diagnostic scan
    const scanReport = await runFullServerAutoRepair({
      db: adapter,
      actor: 'system',
      role: 'system',
      reason: isStartup ? 'startup_check' : 'scheduled_watchdog_check',
      dryRun: true,
      optimizeWal: false,
      cleanOrphanedMedia: true,
      orphanMinAgeMs: 24 * 60 * 60 * 1000, // 24h safety buffer on background daemon
    });

    // Step 2: If ANY anomaly is found, automatically heal it right away (with safety snapshot!)
    if (scanReport.issuesDetected > 0 || shouldCompactWal) {
      const repairReport = await runFullServerAutoRepair({
        db: adapter,
        actor: 'system',
        role: 'system',
        reason:
          scanReport.issuesDetected > 0
            ? isStartup
              ? 'startup_auto_heal'
              : 'watchdog_auto_heal'
            : 'scheduled_wal_maintenance',
        dryRun: false,
        optimizeWal: true,
        cleanOrphanedMedia: scanReport.issuesDetected > 0 || shouldCompactWal,
        orphanMinAgeMs: 24 * 60 * 60 * 1000,
      });

      wd.lastCheckAt = repairReport.ranAt;
      wd.totalChecksRun += 1;
      if (repairReport.issuesFixed > 0) {
        wd.lastRepairAt = repairReport.ranAt;
        wd.totalIssuesFixed += repairReport.issuesFixed;
        wd.lastStatus = 'repaired';
      } else {
        wd.lastStatus = repairReport.ok ? 'healthy' : 'warning';
      }
      wd.lastSummary = repairReport.summary;

      if (repairReport.issuesFixed > 0 || repairReport.walPagesCheckpointed > 0 || !repairReport.ok) {
        pushRepairHistory(wd, repairReport);
      }
      return;
    }

    wd.lastCheckAt = scanReport.ranAt;
    wd.totalChecksRun += 1;
    wd.lastStatus = scanReport.ok ? 'healthy' : 'warning';
    wd.lastSummary = scanReport.summary;
  } catch (err: unknown) {
    wd.lastCheckAt = Date.now();
    wd.lastStatus = 'warning';
    wd.lastSummary =
      err instanceof Error ? `Watchdog check error: ${err.message}` : 'Watchdog check encountered an error';
  } finally {
    wd.isRunning = false;
  }
}

/**
 * Starts the 24/7 background self-healing watchdog (every 5 minutes + initial boot check).
 * Skips in-memory test databases so test suites remain fast and deterministic.
 */
export function startSelfHealingWatchdog(adapter: SchoolDatabaseAdapter): void {
  if (adapter.dbPath === ':memory:') return;
  const wd = getWatchdogState();
  if (wd.active && wd.intervalTimer) return;

  wd.active = true;
  wd.startedAt = wd.startedAt || Date.now();
  wd.lastSummary = '24/7 Self-Healing Watchdog active (checking every 5 minutes).';

  wd.startupTimer = setTimeout(() => {
    void runScheduledWatchdogTick(adapter, true);
  }, WATCHDOG_STARTUP_DELAY_MS);
  if (wd.startupTimer && typeof wd.startupTimer === 'object' && 'unref' in wd.startupTimer) {
    wd.startupTimer.unref();
  }

  wd.intervalTimer = setInterval(() => {
    void runScheduledWatchdogTick(adapter, false);
  }, WATCHDOG_INTERVAL_MS);
  if (wd.intervalTimer && typeof wd.intervalTimer === 'object' && 'unref' in wd.intervalTimer) {
    wd.intervalTimer.unref();
  }
}

function sanitizeShortText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return clean || fallback;
}

/**
 * Records a client-side crash/cache/chunk auto-recovery event safely (rate-limited per user).
 */
export function recordClientRecoveryEvent(params: {
  db: SchoolDatabaseAdapter;
  actor: string;
  role: string;
  source: unknown;
  message: unknown;
  recoveryAction: unknown;
  route?: unknown;
  stack?: unknown;
}): { recorded: boolean; rateLimited?: boolean; event?: ClientRecoveryEvent } {
  const wd = getWatchdogState();
  const now = Date.now();
  const rateKey = `${params.role}:${params.actor}`;
  const recentTimestamps = (wd.clientReportRateMap.get(rateKey) || []).filter(
    (ts) => now - ts < CLIENT_REPORT_RATE_WINDOW_MS
  );
  if (recentTimestamps.length >= CLIENT_REPORT_MAX_PER_WINDOW) {
    wd.clientReportRateMap.set(rateKey, recentTimestamps);
    return { recorded: false, rateLimited: true };
  }
  recentTimestamps.push(now);
  wd.clientReportRateMap.set(rateKey, recentTimestamps);

  const rawStack = typeof params.stack === 'string' ? params.stack.trim().slice(0, 1200) : '';

  const event: ClientRecoveryEvent = {
    id: `cli_${now}_${Math.random().toString(36).slice(2, 7)}`,
    recordedAt: now,
    actor: sanitizeShortText(params.actor, 60, 'user'),
    role: sanitizeShortText(params.role, 24, 'user'),
    source: sanitizeShortText(params.source, 64, 'runtime_error'),
    message: sanitizeShortText(params.message, 240, 'Client error recovered automatically'),
    recoveryAction: sanitizeShortText(params.recoveryAction, 120, 'auto_recovered'),
    route: sanitizeShortText(params.route, 120, '/'),
    ...(rawStack ? { stack: rawStack } : {}),
  };

  wd.recentClientRecoveries = [event, ...wd.recentClientRecoveries].slice(0, MAX_RECENT_HISTORY);

  try {
    params.db.appendAuditLog({
      actor: event.actor,
      role: event.role,
      action: 'client.auto_recovery',
      entityType: 'client_ui',
      entityId: event.source,
      summary: `Client Auto-Healed (${event.source}): ${event.recoveryAction} — ${event.message.slice(0, 120)}`,
      createdAt: now,
    });
  } catch {}

  return { recorded: true, event };
}

export function getSelfHealingWatchdogSnapshot(): SelfHealingWatchdogSnapshot {
  const wd = getWatchdogState();
  return {
    active: wd.active,
    startedAt: wd.startedAt,
    intervalMs: WATCHDOG_INTERVAL_MS,
    lastCheckAt: wd.lastCheckAt,
    lastRepairAt: wd.lastRepairAt,
    lastStatus: wd.lastStatus,
    lastSummary: wd.lastSummary,
    totalChecksRun: wd.totalChecksRun,
    totalIssuesFixed: wd.totalIssuesFixed,
    recentRepairs: wd.recentRepairs,
    recentClientRecoveries: wd.recentClientRecoveries,
  };
}

export function stopSelfHealingWatchdogForTests(): void {
  const wd = globalForWatchdog.__svaSelfHealingWatchdog;
  if (!wd) return;
  if (wd.intervalTimer) clearInterval(wd.intervalTimer);
  if (wd.startupTimer) clearTimeout(wd.startupTimer);
  globalForWatchdog.__svaSelfHealingWatchdog = undefined;
}
