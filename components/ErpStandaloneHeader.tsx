'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { PWAInstallButton } from '@/components/PwaRuntimeUI';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  LogOut,
  MessageSquareText,
  Paintbrush,
  Settings,
} from 'lucide-react';

const SCHOOL_LOGO_SRC = '/school_logo.png';

export type StandaloneNavSection = 'designer' | 'settings';

interface ErpStandaloneHeaderProps {
  activeSection: StandaloneNavSection;
  username?: string;
  onLogout?: () => void;
}

export default function ErpStandaloneHeader({
  activeSection,
  username,
  onLogout,
}: ErpStandaloneHeaderProps) {
  const inactiveCls =
    'px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1';
  const activeCls =
    'px-2 lg:px-3 py-1.5 rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5 bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)] focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1';

  return (
    <>
      <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/80 no-print">
        <div className="max-w-[1680px] mx-auto h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Brand */}
          <Link href="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <Image
              src={SCHOOL_LOGO_SRC}
              alt="Saraswati Vidya Academy Crest"
              width={28}
              height={28}
              referrerPolicy="no-referrer"
              className="w-7 h-7 object-contain shrink-0"
              priority
            />
            <span className="inline md:hidden xl:inline text-[14px] xl:text-[15px] font-bold text-slate-900 tracking-[-0.02em] whitespace-nowrap">
              Saraswati Vidya Academy
            </span>
            <span className="hidden md:inline xl:hidden text-[14px] font-bold text-slate-900 tracking-[-0.02em] whitespace-nowrap">
              SVA
            </span>
          </Link>

          {/* Zone 2: Desktop Unified Workspace Tabs */}
          <nav
            aria-label="Primary workspace navigation"
            className="hidden md:flex items-center gap-0.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/70 text-xs font-medium overflow-x-auto no-scrollbar max-w-full"
          >
            <Link href="/" prefetch={false} aria-label="Marks Entry" className={inactiveCls}>
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Marks Entry</span>
            </Link>
            <Link href="/remarks" prefetch={false} aria-label="Remarks Entry" className={inactiveCls}>
              <MessageSquareText className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Remarks</span>
            </Link>
            <Link href="/analytics" prefetch={false} aria-label="Class Analytics" className={inactiveCls}>
              <BarChart3 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Analytics</span>
            </Link>
            <Link href="/report-cards" prefetch={false} aria-label="Report Cards" className={inactiveCls}>
              <FileText className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Report Cards</span>
            </Link>
            <Link href="/export" prefetch={false} aria-label="Export Marks" className={inactiveCls}>
              <Download className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Export</span>
            </Link>
            <Link
              href="/designer"
              prefetch={false}
              aria-label="Report Card Designer"
              aria-current={activeSection === 'designer' ? 'page' : undefined}
              className={activeSection === 'designer' ? activeCls : inactiveCls}
            >
              <Paintbrush
                className={`w-3.5 h-3.5 shrink-0 ${
                  activeSection === 'designer' ? 'text-blue-600' : 'text-slate-400'
                }`}
              />
              <span>Designer</span>
            </Link>
            <Link
              href="/settings"
              prefetch={false}
              aria-label="Settings"
              aria-current={activeSection === 'settings' ? 'page' : undefined}
              className={activeSection === 'settings' ? activeCls : inactiveCls}
            >
              <Settings
                className={`w-3.5 h-3.5 shrink-0 ${
                  activeSection === 'settings' ? 'text-blue-600' : 'text-slate-400'
                }`}
              />
              <span>Settings</span>
            </Link>
          </nav>

          {/* Zone 3: Admin Identity & Sign Out */}
          {onLogout && (
            <div className="flex items-center gap-2 md:gap-2.5 shrink-0">
              <PWAInstallButton />
              <span
                data-testid="header-user-badge"
                title={username ? `Signed in as ${username}` : 'Signed in as Admin'}
                className="inline md:hidden lg:inline text-xs font-medium text-slate-500 truncate max-w-[100px] sm:max-w-[160px] select-none"
              >
                Admin
              </span>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile workspace navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/85 px-1 pb-[env(safe-area-inset-bottom)] no-print"
      >
        <div className="flex items-center overflow-x-auto no-scrollbar h-[56px]">
          <Link
            href="/"
            prefetch={false}
            className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-500 font-medium whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Marks</span>
          </Link>
          <Link
            href="/remarks"
            prefetch={false}
            className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-500 font-medium whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Remarks</span>
          </Link>
          <Link
            href="/analytics"
            prefetch={false}
            className="relative flex-1 min-w-[56px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-500 font-medium whitespace-nowrap shrink-0"
          >
            <BarChart3 className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Analytics</span>
          </Link>
          <Link
            href="/report-cards"
            prefetch={false}
            className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-500 font-medium whitespace-nowrap shrink-0"
          >
            <FileText className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Reports</span>
          </Link>
          <Link
            href="/export"
            prefetch={false}
            className="relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-500 font-medium whitespace-nowrap shrink-0"
          >
            <Download className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Export</span>
          </Link>
          <Link
            href="/designer"
            prefetch={false}
            className={`relative flex-1 min-w-[56px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] whitespace-nowrap shrink-0 ${
              activeSection === 'designer'
                ? 'text-blue-600 font-semibold'
                : 'text-slate-500 font-medium'
            }`}
          >
            {activeSection === 'designer' && (
              <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
            )}
            <Paintbrush className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Designer</span>
          </Link>
          <Link
            href="/settings"
            prefetch={false}
            className={`relative flex-1 min-w-[54px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] whitespace-nowrap shrink-0 ${
              activeSection === 'settings'
                ? 'text-blue-600 font-semibold'
                : 'text-slate-500 font-medium'
            }`}
          >
            {activeSection === 'settings' && (
              <span className="absolute top-[3px] w-6 h-0.5 bg-blue-600 rounded-full" />
            )}
            <Settings className="w-[18px] h-[18px]" />
            <span className="truncate max-w-full">Settings</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
