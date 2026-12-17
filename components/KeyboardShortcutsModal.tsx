'use client';

import React from 'react';
import { Keyboard, X } from 'lucide-react';

export interface KeyboardShortcutsModalProps {
  onClose: () => void;
}

export default function KeyboardShortcutsModal({ onClose }: KeyboardShortcutsModalProps) {
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4"
    >
      <div className="erp-menu-enter bg-white border border-slate-200/90 rounded-2xl shadow-2xl shadow-slate-950/10 w-full max-w-lg p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-slate-800" />
            <h3 className="text-base font-bold text-slate-900">
              Excel Keyboard &amp; Mouse Shortcuts
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-500" /> Direct Cell Entry
            </div>
            <p className="text-slate-600 text-[11px]">
              Click cell &amp; type to overwrite marks instantly.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500" /> Cursor Editing
            </div>
            <p className="text-slate-600 text-[11px]">
              Click inside an active cell to place cursor &amp; edit.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Move Down / Up</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Enter / Shift+Enter
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Save mark and move to adjacent student row.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Move Right / Left</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Tab / Shift+Tab
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Save mark and move to adjacent subject column.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Range Selection</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Shift + Arrows / Drag
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Select a block of cells for live stats &amp; batch ops.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Clear Cells</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Del / Backspace
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Clear mark in current cell or entire range.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Copy Range</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Ctrl + C
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Copy selected range as TSV for Excel/Sheets.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <div className="font-semibold text-slate-900 flex items-center justify-between">
              <span>Context Menu</span>
              <kbd className="px-1.5 py-0.5 bg-white border rounded font-mono text-[10px]">
                Right Click
              </kbd>
            </div>
            <p className="text-slate-600 text-[11px]">
              Open quick action menu for student report &amp; details.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end pt-2 border-t border-slate-200">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
