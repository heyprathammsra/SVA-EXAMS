import { GoogleGenAI, Type } from '@google/genai';
import type { FullModuleProbesReport } from './db/module-probes';

export interface BugDiagnosisInput {
  issueSummary: string;
  source?: string;
  route?: string;
  stack?: string;
  recoveryAction?: string;
  moduleProbes?: FullModuleProbesReport | null;
}

export interface BugDiagnosisResult {
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  probableArea: string;
  rootCause: string;
  immediateSteps: string[];
  developerFixPrompt: string;
  diagnosedAt: number;
  model: string;
}

export class BugDoctorError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number = 500) {
    super(message);
    this.name = 'BugDoctorError';
    this.statusCode = statusCode;
  }
}

/**
 * Pure helper that builds a sanitized, PII-free diagnostic summary packet
 * for the School ERP codebase (Next.js App Router + SQLite WAL).
 */
export function buildSanitizedBugContext(input: BugDiagnosisInput): string {
  const cleanSummary = (input.issueSummary || '').trim().slice(0, 600);
  const cleanSource = (input.source || 'admin_report').trim().slice(0, 80);
  const cleanRoute = (input.route || '/').trim().slice(0, 120);
  const cleanRecovery = (input.recoveryAction || 'none').trim().slice(0, 120);
  const cleanStack = (input.stack || '').trim().slice(0, 1200);

  const probeLines =
    input.moduleProbes?.probes?.map(
      (p) => `- ${p.module}: [${p.status.toUpperCase()}] ${p.summary}${p.detail ? ` (${p.detail})` : ''}`
    ) || [];

  return [
    `Application: School ERP (Next.js 15 App Router, React 19, TypeScript, SQLite WAL primary DB)`,
    `Modules: Student Marks Spreadsheet, Teacher Remarks, Report Cards, Export Marks, Report Card Designer (/designer), Admin Settings (/settings: Classes, Teachers, Sessions, Auto-Repair)`,
    `Reported Issue: ${cleanSummary}`,
    `Error Source: ${cleanSource}`,
    `Route / Endpoint: ${cleanRoute}`,
    `Automatic Recovery Attempted: ${cleanRecovery}`,
    cleanStack ? `Stack Trace:\n${cleanStack}` : `Stack Trace: (none captured)`,
    probeLines.length > 0
      ? `Current Module Health Probes:\n${probeLines.join('\n')}`
      : `Current Module Health Probes: (not provided)`,
  ].join('\n');
}

export function normalizeBugDiagnosisPayload(
  raw: Record<string, unknown>,
  fallbackInput: BugDiagnosisInput,
  model: string
): BugDiagnosisResult {
  const validSeverities = new Set(['low', 'medium', 'high', 'critical']);
  const sevRaw = typeof raw.severity === 'string' ? raw.severity.toLowerCase().trim() : 'medium';
  const severity = (validSeverities.has(sevRaw) ? sevRaw : 'medium') as BugDiagnosisResult['severity'];

  const immediateSteps = Array.isArray(raw.immediateSteps)
    ? raw.immediateSteps
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 260))
        .slice(0, 5)
    : [];

  return {
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 140)
        : 'School ERP Issue Diagnosis',
    severity,
    probableArea:
      typeof raw.probableArea === 'string' && raw.probableArea.trim()
        ? raw.probableArea.trim().slice(0, 100)
        : 'General Workspace',
    rootCause:
      typeof raw.rootCause === 'string' && raw.rootCause.trim()
        ? raw.rootCause.trim().slice(0, 900)
        : 'Unable to isolate a single root cause from the provided details.',
    immediateSteps:
      immediateSteps.length > 0
        ? immediateSteps
        : ['Run "Scan & Auto-Repair Now" in Settings -> School Server Database.'],
    developerFixPrompt:
      typeof raw.developerFixPrompt === 'string' && raw.developerFixPrompt.trim()
        ? raw.developerFixPrompt.trim().slice(0, 1600)
        : `Please fix this issue in the School ERP app: ${fallbackInput.issueSummary.slice(0, 400)}`,
    diagnosedAt: Date.now(),
    model,
  };
}

export function isTransientGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;
  return (
    status === 503 ||
    status === 504 ||
    status === 502 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

export function classifyBugDoctorFailure(err: unknown): BugDoctorError {
  if (err instanceof BugDoctorError) {
    return err;
  }
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('401')) {
    return new BugDoctorError(
      'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.',
      403
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return new BugDoctorError(
      'AI diagnostic quota reached right now. Please wait a moment and retry.',
      429
    );
  }
  if (isTransientGeminiError(err)) {
    return new BugDoctorError(
      'AI Bug Doctor is temporarily busy due to high demand. Please try again in a few seconds.',
      503
    );
  }
  return new BugDoctorError(
    'AI Bug Doctor could not complete the diagnosis right now. Please try again shortly.',
    502
  );
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Server-side AI Bug Doctor powered by `@google/genai` (`gemini-4-hydrogen`).
 * Diagnoses captured runtime bugs or admin-described issues and prepares a
 * copy-ready developer fix prompt without ever modifying source files directly.
 */
export async function diagnoseBugWithGemini(
  input: BugDiagnosisInput
): Promise<BugDiagnosisResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new BugDoctorError(
      'AI Bug Doctor requires a configured GEMINI_API_KEY in Settings > Secrets.',
      503
    );
  }

  const issueText = (input.issueSummary || '').trim();
  if (!issueText) {
    throw new BugDoctorError('Please describe the bug or select a captured error to diagnose.', 400);
  }

  const model = 'gemini-4-hydrogen';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contextBlock = buildSanitizedBugContext(input);
  const retryDelaysMs = [600, 1400];
  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: `Diagnose the following School ERP bug report and produce a concise, accurate technical diagnosis plus a ready-to-paste fix prompt for a developer.\n\n${contextBlock}`,
        config: {
          systemInstruction:
            'You are a senior Next.js/TypeScript/SQLite software mechanic diagnosing issues inside a School ERP web application. Be accurate, practical, and concise. Never invent fake file contents; reference likely areas based on the route, stack, and module probes. Keep immediateSteps safe for a non-technical school admin (never suggest deleting the SQLite database). Make developerFixPrompt crystal-clear so pasting it into a coding assistant reproduces and permanently fixes the root cause.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Short plain-English title summarizing the bug (under 100 chars).',
              },
              severity: {
                type: Type.STRING,
                description: 'One of: low, medium, high, critical.',
              },
              probableArea: {
                type: Type.STRING,
                description: 'Affected ERP module or layer (e.g., Marks Spreadsheet, Report Cards, Fees API).',
              },
              rootCause: {
                type: Type.STRING,
                description: 'Clear 2-3 sentence explanation of the most likely root cause.',
              },
              immediateSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 4 safe actions the school admin can take right now.',
              },
              developerFixPrompt: {
                type: Type.STRING,
                description:
                  'A concise, copy-ready prompt describing the bug, context, and exact fix requirements to paste into the developer chat.',
              },
            },
            required: [
              'title',
              'severity',
              'probableArea',
              'rootCause',
              'immediateSteps',
              'developerFixPrompt',
            ],
          },
        },
      });
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      if (attempt < retryDelaysMs.length && isTransientGeminiError(err)) {
        await sleepMs(retryDelaysMs[attempt]);
        continue;
      }
      throw classifyBugDoctorFailure(err);
    }
  }

  if (lastError || !response) {
    throw classifyBugDoctorFailure(lastError);
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new BugDoctorError('AI Bug Doctor returned an empty response. Please try again.', 502);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new BugDoctorError('AI Bug Doctor returned an unexpected format. Please try again.', 502);
  }

  return normalizeBugDiagnosisPayload(parsed, input, model);
}
