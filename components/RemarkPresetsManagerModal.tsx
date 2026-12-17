'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookmarkPlus, RefreshCw, Trash2, X } from 'lucide-react';
import {
  CustomRemarkPreset,
  MAX_REMARK_PRESET_LENGTH,
  RemarkPresetScope,
} from '@/lib/remark-presets';
import {
  CLASS_TEACHER_REMARK_PRESETS,
  SUBJECT_REMARK_PRESETS,
} from '@/lib/remarks-utils';

interface RemarkPresetsManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  presets: CustomRemarkPreset[];
  availableSubjects: string[];
  defaultSubject: string | null;
  canSaveClassTeacherPreset: boolean;
  isAdmin: boolean;
  currentUserId: string;
  onSavePreset: (params: {
    text: string;
    scope: RemarkPresetScope;
    subject: string | null;
  }) => Promise<boolean>;
  onDeletePreset: (presetId: string) => Promise<boolean>;
}

export default function RemarkPresetsManagerModal({
  isOpen,
  onClose,
  presets,
  availableSubjects,
  defaultSubject,
  canSaveClassTeacherPreset,
  isAdmin,
  currentUserId,
  onSavePreset,
  onDeletePreset,
}: RemarkPresetsManagerModalProps) {
  const [presetText, setPresetText] = useState<string>('');
  const [targetOption, setTargetOption] = useState<string>(() => {
    if (defaultSubject && availableSubjects.includes(defaultSubject)) {
      return `subject:${defaultSubject}`;
    }
    if (availableSubjects.length > 0) {
      return `subject:${availableSubjects[0]}`;
    }
    return canSaveClassTeacherPreset ? 'class_teacher' : 'subject:__ALL__';
  });
  const [activeTab, setActiveTab] = useState<'saved' | 'builtin'>('saved');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const uniqueSubjects = useMemo(
    () => Array.from(new Set(availableSubjects.filter(Boolean))),
    [availableSubjects]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = presetText.trim();
    if (!cleaned || isSaving) return;

    const scope: RemarkPresetScope =
      targetOption === 'class_teacher' ? 'class_teacher' : 'subject';
    const subject =
      scope === 'subject' && targetOption.startsWith('subject:')
        ? targetOption.slice('subject:'.length) === '__ALL__'
          ? null
          : targetOption.slice('subject:'.length)
        : null;

    setIsSaving(true);
    try {
      const ok = await onSavePreset({ text: cleaned, scope, subject });
      if (ok) {
        setPresetText('');
        setActiveTab('saved');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeletePreset(id);
    } finally {
      setDeletingId(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage Remark Presets"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-200/90 rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.16)] overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-slate-900">
              Remark Presets
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save reusable remarks to select quickly from any remark dropdown.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Create Preset Form */}
        <form
          onSubmit={handleSubmit}
          className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 space-y-3"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="new-remark-preset-input"
                className="font-medium text-slate-700"
              >
                New remark preset
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {presetText.length}/{MAX_REMARK_PRESET_LENGTH}
              </span>
            </div>
            <textarea
              id="new-remark-preset-input"
              rows={2}
              maxLength={MAX_REMARK_PRESET_LENGTH}
              value={presetText}
              onChange={(e) => setPresetText(e.target.value)}
              placeholder="e.g., Neat lab diagrams and active class participation."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200/90 rounded-xl text-slate-900 placeholder-slate-400 resize-none focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-all"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <select
              aria-label="Preset category"
              value={targetOption}
              onChange={(e) => setTargetOption(e.target.value)}
              className="flex-1 min-w-0 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 cursor-pointer"
            >
              {uniqueSubjects.map((sub) => (
                <option key={sub} value={`subject:${sub}`}>
                  Subject: {sub}
                </option>
              ))}
              <option value="subject:__ALL__">All Subjects</option>
              {canSaveClassTeacherPreset && (
                <option value="class_teacher">Class Teacher Remarks</option>
              )}
            </select>

            <button
              type="submit"
              disabled={isSaving || presetText.trim().length < 2}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {isSaving ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Preset'}</span>
            </button>
          </div>
        </form>

        {/* Segmented Filter Tabs */}
        <div className="px-5 pt-3 pb-2 flex items-center justify-between gap-2 bg-white">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'saved'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saved ({presets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('builtin')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'builtin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ready to Use
            </button>
          </div>
        </div>

        {/* Presets List */}
        <div className="overflow-y-auto flex-1 px-5 pb-4">
          {activeTab === 'saved' ? (
            presets.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-xs font-medium text-slate-700">
                  No saved presets yet
                </p>
                <p className="text-xs text-slate-400">
                  Add a preset above or save one directly from any remark cell dropdown.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {presets.map((preset) => {
                  const canDelete = isAdmin || preset.createdBy === currentUserId;
                  const scopeLabel =
                    preset.scope === 'class_teacher'
                      ? 'Class Teacher'
                      : preset.subject || 'All Subjects';

                  return (
                    <li
                      key={preset.id}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-800 leading-relaxed break-words">
                          {preset.text}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {scopeLabel}
                          <span aria-hidden="true"> · </span>
                          Saved by {preset.createdByName}
                        </p>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(preset.id)}
                          disabled={deletingId === preset.id}
                          aria-label="Delete preset"
                          title="Delete preset"
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                        >
                          {deletingId === preset.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <div className="space-y-4 pt-1">
              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Subject Remarks
                </p>
                <ul className="divide-y divide-slate-100">
                  {SUBJECT_REMARK_PRESETS.map((txt) => (
                    <li key={txt} className="py-2 text-xs text-slate-700 leading-relaxed">
                      {txt}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Class Teacher Remarks
                </p>
                <ul className="divide-y divide-slate-100">
                  {CLASS_TEACHER_REMARK_PRESETS.map((txt) => (
                    <li key={txt} className="py-2 text-xs text-slate-700 leading-relaxed">
                      {txt}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
