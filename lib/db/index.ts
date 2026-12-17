import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { PersistedServerErpState, SchoolDatabaseAdapter } from './adapter';
import { SqliteSchoolDatabaseAdapter } from './sqlite-adapter';
import { startSelfHealingWatchdog, stopSelfHealingWatchdogForTests } from './watchdog';

const DATA_DIR = path.join(process.cwd(), '.data');
export const DEFAULT_SQLITE_DB_PATH = path.join(DATA_DIR, 'school-erp.sqlite');
export const LEGACY_JSON_STATE_PATH = path.join(DATA_DIR, 'erp-state.json');

const globalForSchoolDb = globalThis as unknown as {
  __svaSchoolDbAdapter?: SchoolDatabaseAdapter;
  __svaSchoolDbPath?: string;
};

export function resolveConfiguredSqlitePath(): string {
  const envPath = process.env.SQLITE_DB_PATH?.trim();
  if (!envPath) return DEFAULT_SQLITE_DB_PATH;
  if (envPath === ':memory:') return ':memory:';
  return path.isAbsolute(envPath) ? envPath : path.resolve(process.cwd(), envPath);
}

/**
 * One-time zero-loss automatic migration from legacy `.data/erp-state.json`
 * into the SQLite WAL database when the SQLite database is freshly created.
 * Leaves the legacy JSON file untouched as a safety backup.
 */
export function migrateLegacyJsonFileIfNeeded(
  adapter: SchoolDatabaseAdapter,
  legacyJsonPath: string = LEGACY_JSON_STATE_PATH
): boolean {
  try {
    const existingHealth = adapter.getHealth();
    if (existingHealth.initialized) {
      return false;
    }
    if (!existsSync(legacyJsonPath)) {
      return false;
    }
    const raw = readFileSync(legacyJsonPath, 'utf8');
    const parsed = JSON.parse(raw) as PersistedServerErpState | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.initialized) {
      return false;
    }
    adapter.writeFullState(parsed);
    adapter.appendAuditLog({
      actor: 'system',
      role: 'system',
      action: 'migrate_json_to_sqlite',
      entityType: 'database',
      entityId: 'erp-state.json',
      summary: `Automatically migrated ${parsed.students?.length || 0} students and ${
        Object.keys(parsed.examConfigs || {}).length
      } exams from legacy JSON into SQLite WAL database`,
      createdAt: Date.now(),
    });
    return true;
  } catch {
    return false;
  }
}



export function getSchoolDb(): SchoolDatabaseAdapter {
  const dbPath = resolveConfiguredSqlitePath();
  if (globalForSchoolDb.__svaSchoolDbAdapter && globalForSchoolDb.__svaSchoolDbPath === dbPath) {
    return globalForSchoolDb.__svaSchoolDbAdapter;
  }

  if (globalForSchoolDb.__svaSchoolDbAdapter) {
    globalForSchoolDb.__svaSchoolDbAdapter.close();
  }

  const adapter = new SqliteSchoolDatabaseAdapter(dbPath);
  migrateLegacyJsonFileIfNeeded(adapter);
  startSelfHealingWatchdog(adapter);

  globalForSchoolDb.__svaSchoolDbAdapter = adapter;
  globalForSchoolDb.__svaSchoolDbPath = dbPath;
  return adapter;
}

export function resetSchoolDbSingletonForTests(): void {
  if (globalForSchoolDb.__svaSchoolDbAdapter) {
    globalForSchoolDb.__svaSchoolDbAdapter.close();
  }
  stopSelfHealingWatchdogForTests();
  globalForSchoolDb.__svaSchoolDbAdapter = undefined;
  globalForSchoolDb.__svaSchoolDbPath = undefined;
}
