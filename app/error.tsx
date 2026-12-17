'use client';

import { useEffect, useRef } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import {
  clearNonAuthErpCaches,
  isChunkLoadFailureMessage,
  reportClientAutoRecovery,
  shouldAllowAutoReload,
} from '@/lib/client-self-heal';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const attemptedAutoResetRef = useRef(false);

  useEffect(() => {
    const message = error?.message || 'Route runtime error';

    if (isChunkLoadFailureMessage(message, error?.stack) && shouldAllowAutoReload()) {
      reportClientAutoRecovery({
        source: 'next_error_route',
        message,
        recoveryAction: 'auto_reloaded_stale_chunk',
        stack: error?.stack,
      });
      window.location.reload();
      return;
    }

    if (!attemptedAutoResetRef.current) {
      attemptedAutoResetRef.current = true;
      const cleared = clearNonAuthErpCaches();
      reportClientAutoRecovery({
        source: 'next_error_route',
        message,
        recoveryAction: `cleared_cache_on_route_error (${cleared} keys)`,
      });
    }
  }, [error]);

  const handleAutoRepairReload = () => {
    clearNonAuthErpCaches();
    window.location.reload();
  };

  return (
    <div className="min-h-screen studio-login-canvas flex flex-col items-center justify-center text-slate-900 p-4 text-center">
      <div className="max-w-md w-full bg-white/95 backdrop-blur-sm p-7 rounded-3xl border border-slate-200/85 shadow-[0_12px_36px_rgba(15,23,42,0.06)] space-y-4">
        <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Automatic Recovery Ready
          </h2>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            An unexpected error interrupted this page. Your school database is untouched — repair and reload to resume cleanly.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleAutoRepairReload}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-10 px-4 bg-blue-600 text-white rounded-xl text-xs font-semibold hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Auto-Repair &amp; Reload
          </button>
          <button
            type="button"
            onClick={() => {
              clearNonAuthErpCaches();
              reset();
            }}
            className="w-full sm:w-auto h-10 px-4 bg-white text-slate-700 border border-slate-200 rounded-xl text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      </div>
    </div>
  );
}
