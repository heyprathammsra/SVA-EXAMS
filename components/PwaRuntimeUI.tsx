'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '@/lib/use-pwa-install';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install Saraswati Vidya Academy ERP for faster launch"
        aria-label="Install App"
        className="h-9 md:h-8 px-2.5 rounded-xl text-xs font-medium text-blue-700 hover:text-blue-800 bg-blue-50/90 hover:bg-blue-100/80 border border-blue-200/80 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden lg:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install on iOS"
          className="h-9 md:h-8 px-2.5 rounded-xl text-xs font-medium text-blue-700 hover:text-blue-800 bg-blue-50/90 hover:bg-blue-100/80 border border-blue-200/80 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-xl">
              <h3 className="text-sm font-semibold text-slate-900">Install on iPhone / iPad</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                1. Tap the <strong className="text-slate-900">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const PwaRuntimeBridge: React.FC = () => {
  const isOnline = useOnlineStatus();
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    let reloadedForSwUpdate = false;
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SVA_SW_UPDATED' && !reloadedForSwUpdate) {
        reloadedForSwUpdate = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);

    const registerSw = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
    return () => {
      window.removeEventListener('load', registerSw);
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, []);

  // Workspace routes display the full ExamSafetyBanners offline queue strip;
  // show this compact status bar only on standalone routes (/designer, /settings).
  const isStandaloneRoute =
    Boolean(pathname) &&
    (pathname.startsWith('/designer') || pathname.startsWith('/settings'));

  if (isOnline || !isStandaloneRoute) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached app shell active</span>
    </div>
  );
};
