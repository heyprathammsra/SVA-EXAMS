'use client';

import React, { Component, useEffect } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import {
  clearNonAuthErpCaches,
  installClientApiGuardian,
  isBenignBrowserNoise,
  isChunkLoadFailureMessage,
  reportClientAutoRecovery,
  sanitizeCorruptedBrowserCaches,
  shouldAllowAutoReload,
} from '@/lib/client-self-heal';

interface BoundaryProps {
  children: React.ReactNode;
  scope?: string;
  moduleLabel?: string;
  inline?: boolean;
  enableGlobalListeners?: boolean;
  onSwitchSafeView?: () => void;
}

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
  isAutoReloading: boolean;
  remountKey: number;
  autoHealedCount: number;
  lastAutoHealAt: number;
}

const AUTO_HEAL_COOLDOWN_MS = 30_000;

/**
 * Background client guardian that silently fixes corrupted localStorage JSON on boot,
 * installs the resilient same-origin API retry shield, and intercepts global runtime
 * or stale-chunk errors so the app repairs itself automatically.
 */
function GlobalSelfHealingListeners() {
  useEffect(() => {
    // 1. Heal any corrupted localStorage JSON entries right on startup
    const repairedKeys = sanitizeCorruptedBrowserCaches();
    if (repairedKeys.length > 0) {
      reportClientAutoRecovery({
        source: 'local_cache_guard',
        message: `Removed ${repairedKeys.length} corrupted local cache key(s): ${repairedKeys.join(', ')}`,
        recoveryAction: 'purged_corrupt_local_storage',
      });
    }

    // 2. Install resilient API GET retry & 5xx error capture shield
    const uninstallApiGuardian = installClientApiGuardian();

    const handleWindowError = (event: ErrorEvent) => {
      const msg = event?.error?.message || event?.message || '';
      if (isBenignBrowserNoise(msg)) return;
      const stack = typeof event?.error?.stack === 'string' ? event.error.stack : undefined;

      if (isChunkLoadFailureMessage(msg, stack)) {
        if (shouldAllowAutoReload()) {
          reportClientAutoRecovery({
            source: 'chunk_load_error',
            message: msg,
            recoveryAction: 'auto_reloaded_stale_bundle',
            stack,
          });
          window.location.reload();
        }
        return;
      }

      reportClientAutoRecovery({
        source: 'window_error',
        message: msg,
        recoveryAction: 'captured_and_logged',
        stack,
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : '';
      if (isBenignBrowserNoise(msg)) return;
      const stack = reason instanceof Error && typeof reason.stack === 'string' ? reason.stack : undefined;

      if (isChunkLoadFailureMessage(msg, stack)) {
        event.preventDefault();
        if (shouldAllowAutoReload()) {
          reportClientAutoRecovery({
            source: 'chunk_rejection',
            message: msg,
            recoveryAction: 'auto_reloaded_stale_bundle',
            stack,
          });
          window.location.reload();
        }
        return;
      }

      reportClientAutoRecovery({
        source: 'unhandled_rejection',
        message: msg || 'Unhandled promise rejection',
        recoveryAction: 'captured_and_logged',
        stack,
      });
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      uninstallApiGuardian();
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  return null;
}

export default class AppSelfHealingBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      isAutoReloading: false,
      remountKey: 0,
      autoHealedCount: 0,
      lastAutoHealAt: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    const message = error?.message || 'An unexpected interface error occurred.';
    const isChunk = isChunkLoadFailureMessage(message, error?.stack);
    return {
      hasError: true,
      errorMessage: message,
      isChunkError: isChunk,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const scope = this.props.scope || 'app';
    const message = error?.message || 'Unexpected render error';
    const stack = [error?.stack || '', errorInfo?.componentStack || '']
      .filter(Boolean)
      .join('\n--- Component Stack ---\n')
      .slice(0, 1200);
    const now = Date.now();

    // If this is a stale chunk or webpack module-factory mismatch, reload cleanly
    if (isChunkLoadFailureMessage(message, stack)) {
      if (shouldAllowAutoReload()) {
        this.setState({ isAutoReloading: true });
        reportClientAutoRecovery({
          source: `boundary_${scope}`,
          message,
          recoveryAction: 'auto_reloaded_stale_chunk',
          stack,
        });
        window.location.reload();
        return;
      }
      reportClientAutoRecovery({
        source: `boundary_${scope}`,
        message,
        recoveryAction: 'chunk_reload_cooldown_fallback',
        stack,
      });
      return;
    }

    // Attempt automatic silent self-healing once per 30s window
    const canSilentAutoHeal =
      this.state.autoHealedCount === 0 || now - this.state.lastAutoHealAt > AUTO_HEAL_COOLDOWN_MS;

    if (canSilentAutoHeal) {
      const cleared = clearNonAuthErpCaches();
      reportClientAutoRecovery({
        source: `boundary_${scope}`,
        message,
        recoveryAction: `silent_cache_reset_and_remount (${cleared} cache keys cleared)`,
        stack,
      });

      this.setState((prev) => ({
        hasError: false,
        errorMessage: '',
        isChunkError: false,
        isAutoReloading: false,
        remountKey: prev.remountKey + 1,
        autoHealedCount: prev.autoHealedCount + 1,
        lastAutoHealAt: now,
      }));
      return;
    }

    // If error persists immediately after silent recovery, log and show calm manual recovery UI
    reportClientAutoRecovery({
      source: `boundary_${scope}`,
      message,
      recoveryAction: 'displayed_recovery_fallback',
      stack,
    });
  }

  handleManualAutoRepairReload = () => {
    clearNonAuthErpCaches();
    reportClientAutoRecovery({
      source: `boundary_${this.props.scope || 'app'}`,
      message: this.state.errorMessage || 'Manual recovery reload triggered',
      recoveryAction: 'manual_cache_reset_and_reload',
    });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleTryRecoverInPlace = () => {
    if (this.state.isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    clearNonAuthErpCaches();
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      isAutoReloading: false,
      remountKey: prev.remountKey + 1,
    }));
  };

  render() {
    const {
      enableGlobalListeners = false,
      inline = false,
      moduleLabel,
      onSwitchSafeView,
      children,
    } = this.props;

    if (this.state.hasError && this.state.isAutoReloading) {
      const wrapperClass = inline
        ? 'w-full py-16 px-4 flex flex-col items-center justify-center text-center text-slate-600'
        : 'min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-center text-slate-600';
      return (
        <div className={wrapperClass}>
          {enableGlobalListeners && <GlobalSelfHealingListeners />}
          <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
            <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
            Loading {moduleLabel || 'workspace'}…
          </div>
        </div>
      );
    }

    if (this.state.hasError) {
      const wrapperClass = inline
        ? 'w-full py-12 px-4 flex flex-col items-center justify-center text-center text-slate-900'
        : 'min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-center text-slate-900';

      return (
        <div data-testid="self-healing-fallback" className={wrapperClass}>
          {enableGlobalListeners && <GlobalSelfHealingListeners />}
          <div className="max-w-md w-full bg-white p-6 sm:p-7 rounded-3xl border border-slate-200/90 shadow-sm space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-slate-900">
                {this.state.isChunkError
                  ? 'Fresh App Update Ready'
                  : moduleLabel
                    ? `${moduleLabel} Isolated for Recovery`
                    : 'Automatic Recovery Ready'}
              </h2>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                {this.state.isChunkError
                  ? 'A newer version of this section is available. Refresh once to load the latest files cleanly.'
                  : inline
                    ? 'This section ran into an unexpected error and was isolated so the rest of your School ERP keeps working normally. The bug details have been logged for the AI Bug Doctor in Settings.'
                    : 'This screen ran into an unexpected error. Your school records on the server are safe — click below to clear temporary browser cache and restore a clean workspace.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleTryRecoverInPlace}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {this.state.isChunkError
                  ? 'Refresh Section'
                  : inline
                    ? 'Retry This Section'
                    : 'Retry View'}
              </button>
              {inline && onSwitchSafeView ? (
                <button
                  type="button"
                  onClick={() => {
                    this.setState((prev) => ({
                      hasError: false,
                      errorMessage: '',
                      isChunkError: false,
                      isAutoReloading: false,
                      remountKey: prev.remountKey + 1,
                    }));
                    onSwitchSafeView();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  Open Safe Workspace
                </button>
              ) : (
                <button
                  type="button"
                  onClick={this.handleManualAutoRepairReload}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  Auto-Repair &amp; Reload App
                </button>
              )}
            </div>
            {this.state.errorMessage && (
              <details className="text-left pt-2 border-t border-slate-100">
                <summary className="text-[11px] text-slate-400 cursor-pointer select-none">
                  Technical details
                </summary>
                <p className="mt-1.5 text-[11px] font-mono text-slate-500 break-words bg-slate-50 p-2 rounded-lg border border-slate-200/70">
                  {this.state.errorMessage}
                </p>
              </details>
            )}
          </div>
        </div>
      );
    }

    return (
      <React.Fragment key={this.state.remountKey}>
        {enableGlobalListeners && <GlobalSelfHealingListeners />}
        {children}
      </React.Fragment>
    );
  }
}
