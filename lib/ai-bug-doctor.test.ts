import { describe, expect, test } from 'bun:test';
import {
  buildSanitizedBugContext,
  classifyBugDoctorFailure,
  isTransientGeminiError,
  normalizeBugDiagnosisPayload,
} from './ai-bug-doctor';

describe('AI Bug Doctor Helpers', () => {
  test('buildSanitizedBugContext includes issue, source, route, stack, and module probes cleanly', () => {
    const ctx = buildSanitizedBugContext({
      issueSummary: 'TypeError: Cannot read properties of undefined (reading marks)',
      source: 'boundary_tab-reportcards',
      route: '/',
      recoveryAction: 'silent_cache_reset_and_remount',
      stack: 'at ReportCardPreview (components/SchoolErpApp.tsx:9810)',
      moduleProbes: {
        ok: true,
        checkedAt: 1700000000000,
        totalDurationMs: 5,
        healthyCount: 1,
        warningCount: 0,
        errorCount: 0,
        probes: [
          {
            id: 'sqlite_core',
            module: 'SQLite Database',
            status: 'healthy',
            latencyMs: 2,
            summary: 'OK (WAL, 120 KB)',
          },
        ],
      },
    });

    expect(ctx).toContain('TypeError: Cannot read properties of undefined');
    expect(ctx).toContain('boundary_tab-reportcards');
    expect(ctx).toContain('SQLite Database: [HEALTHY]');
    expect(ctx).toContain('ReportCardPreview');
  });

  test('normalizeBugDiagnosisPayload sanitizes invalid severities and missing fields safely', () => {
    const result = normalizeBugDiagnosisPayload(
      {
        title: 'Report Card Render Null Marks Crash',
        severity: 'SUPER_URGENT',
        probableArea: 'Report Cards',
        rootCause: 'A student row had an undefined marks map during preview.',
        immediateSteps: ['Run Auto-Repair & Clean in Settings', ''],
        developerFixPrompt: 'Guard student.marks ?? {} inside ReportCardPreview.',
      },
      { issueSummary: 'fallback issue' },
      'gemini-4-hydrogen'
    );

    expect(result.severity).toBe('medium');
    expect(result.title).toBe('Report Card Render Null Marks Crash');
    expect(result.immediateSteps).toEqual(['Run Auto-Repair & Clean in Settings']);
    expect(result.model).toBe('gemini-4-hydrogen');
  });

  test('isTransientGeminiError and classifyBugDoctorFailure map 503/429/403 cleanly', () => {
    const busyErr = new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}');
    expect(isTransientGeminiError(busyErr)).toBe(true);
    const busyClassified = classifyBugDoctorFailure(busyErr);
    expect(busyClassified.statusCode).toBe(503);
    expect(busyClassified.message).toContain('temporarily busy');
    expect(busyClassified.message).not.toContain('{"error"');

    const quotaClassified = classifyBugDoctorFailure(new Error('429 RESOURCE_EXHAUSTED'));
    expect(quotaClassified.statusCode).toBe(429);

    const authClassified = classifyBugDoctorFailure(new Error('API_KEY_INVALID'));
    expect(authClassified.statusCode).toBe(403);

    const genericClassified = classifyBugDoctorFailure(new Error('unexpected internal stack'));
    expect(genericClassified.statusCode).toBe(502);
    expect(genericClassified.message).not.toContain('unexpected internal stack');
  });
});
