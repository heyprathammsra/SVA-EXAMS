'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  CustomRemarkPreset,
  getRemarkPresetsForCell,
  MAX_REMARK_PRESET_LENGTH,
  RemarkPresetScope,
} from '@/lib/remark-presets';

interface RemarkCellInputProps {
  inputRef?: (el: HTMLInputElement | null) => void;
  readOnly: boolean;
  ariaLabel: string;
  value: string;
  placeholder: string;
  className: string;
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onCommit: (nextValue: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  presetScope?: RemarkPresetScope;
  presetSubject?: string | null;
  customPresets?: CustomRemarkPreset[];
  defaultPresetsOverride?: string[];
  currentUserId?: string;
  isAdmin?: boolean;
  onSavePreset?: (params: {
    text: string;
    scope: RemarkPresetScope;
    subject: string | null;
  }) => Promise<boolean>;
  onDeletePreset?: (presetId: string) => Promise<boolean>;
}

const DEBOUNCE_MS = 180;

const RemarkCellInput = React.memo(function RemarkCellInput({
  inputRef,
  readOnly,
  ariaLabel,
  value,
  placeholder,
  className,
  onFocus,
  onCommit,
  onKeyDown,
  presetScope,
  presetSubject = null,
  customPresets,
  defaultPresetsOverride,
  currentUserId,
  isAdmin = false,
  onSavePreset,
  onDeletePreset,
}: RemarkCellInputProps) {
  const [draft, setDraft] = useState<string>(value);
  const draftRef = useRef<string>(value);
  const lastCommittedRef = useRef<string>(value);
  const isFocusedRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const onKeyDownRef = useRef(onKeyDown);
  onKeyDownRef.current = onKeyDown;
  const inputRefCbRef = useRef(inputRef);
  inputRefCbRef.current = inputRef;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);
  const [newPresetText, setNewPresetText] = useState<string>('');
  const [isAddingInline, setIsAddingInline] = useState<boolean>(false);
  const [isSavingPreset, setIsSavingPreset] = useState<boolean>(false);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);

  const presetsEnabled = Boolean(!readOnly && presetScope);

  const { customPresets: matchingCustomPresets, defaultPresets } = useMemo(() => {
    // Only compute & sort presets when this cell's dropdown is actually open
    if (!isOpen || !presetScope) {
      return { customPresets: [] as CustomRemarkPreset[], defaultPresets: [] as string[] };
    }
    const base = getRemarkPresetsForCell({
      customPresets: customPresets || [],
      scope: presetScope,
      subjectName: presetSubject,
    });
    if (defaultPresetsOverride && defaultPresetsOverride.length > 0) {
      const savedLower = new Set(base.customPresets.map((p) => p.text.trim().toLowerCase()));
      return {
        customPresets: base.customPresets,
        defaultPresets: defaultPresetsOverride.filter(
          (txt) => !savedLower.has(txt.trim().toLowerCase())
        ),
      };
    }
    return base;
  }, [isOpen, customPresets, presetScope, presetSubject, defaultPresetsOverride]);

  const cancelPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flushPending = useCallback(() => {
    cancelPending();
    if (draftRef.current !== lastCommittedRef.current) {
      lastCommittedRef.current = draftRef.current;
      onCommitRef.current(draftRef.current);
    }
  }, [cancelPending]);

  const commitImmediately = useCallback(
    (nextValue: string) => {
      cancelPending();
      draftRef.current = nextValue;
      setDraft(nextValue);
      if (nextValue !== lastCommittedRef.current) {
        lastCommittedRef.current = nextValue;
        onCommitRef.current(nextValue);
      }
    },
    [cancelPending]
  );

  useEffect(() => {
    lastCommittedRef.current = value;
    if (!isFocusedRef.current && value !== draftRef.current) {
      draftRef.current = value;
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
        if (draftRef.current !== lastCommittedRef.current) {
          lastCommittedRef.current = draftRef.current;
          onCommitRef.current(draftRef.current);
        }
      }
    };
  }, []);

  const updateMenuPosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor || typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = Math.min(368, Math.max(280, window.innerWidth - 24));
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 310 && rect.top > 240;

    let left = rect.right - menuWidth;
    if (left < 12) left = Math.max(12, rect.left);
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }

    setMenuPos({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      width: menuWidth,
      openUpward,
    });
  }, []);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setIsAddingInline(false);
    setNewPresetText('');
  }, []);

  const toggleMenu = useCallback(() => {
    if (!presetsEnabled) return;
    if (isOpen) {
      closeMenu();
      return;
    }
    updateMenuPosition();
    setIsOpen(true);
  }, [presetsEnabled, isOpen, closeMenu, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        (containerRef.current && containerRef.current.contains(target)) ||
        (dropdownRef.current && dropdownRef.current.contains(target))
      ) {
        return;
      }
      closeMenu();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMenu();
        localInputRef.current?.focus({ preventScroll: true });
      }
    };
    const handleReposition = () => {
      updateMenuPosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, closeMenu, updateMenuPosition]);

  const trimmedDraft = draft.trim();
  const isDraftAlreadyPreset = useMemo(() => {
    if (!trimmedDraft) return true;
    const lower = trimmedDraft.toLowerCase();
    return (
      matchingCustomPresets.some((p) => p.text.trim().toLowerCase() === lower) ||
      defaultPresets.some((p) => p.trim().toLowerCase() === lower)
    );
  }, [trimmedDraft, matchingCustomPresets, defaultPresets]);

  const handleSavePresetText = async (textToSave: string) => {
    if (!onSavePreset || !presetScope || isSavingPreset) return;
    const cleaned = textToSave.trim();
    if (!cleaned) return;
    setIsSavingPreset(true);
    try {
      const saved = await onSavePreset({
        text: cleaned,
        scope: presetScope,
        subject: presetScope === 'subject' ? presetSubject || null : null,
      });
      if (saved) {
        setNewPresetText('');
        setIsAddingInline(false);
      }
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleRemovePreset = async (e: React.MouseEvent, presetId: string) => {
    e.stopPropagation();
    if (!onDeletePreset || deletingPresetId) return;
    setDeletingPresetId(presetId);
    try {
      await onDeletePreset(presetId);
    } finally {
      setDeletingPresetId(null);
    }
  };

  const scopeHeading =
    presetScope === 'class_teacher'
      ? 'Class Teacher Presets'
      : presetSubject
      ? `${presetSubject} Presets`
      : 'Subject Remark Presets';

  return (
    <div
      ref={containerRef}
      className="group/remcell relative flex items-center flex-1 min-w-0 h-10"
    >
      <input
        ref={(el) => {
          localInputRef.current = el;
          inputRefCbRef.current?.(el);
        }}
        type="text"
        readOnly={readOnly}
        aria-label={ariaLabel}
        value={draft}
        placeholder={placeholder}
        onFocus={(e) => {
          isFocusedRef.current = true;
          onFocusRef.current?.(e);
        }}
        onBlur={() => {
          isFocusedRef.current = false;
          flushPending();
        }}
        onChange={(e) => {
          if (readOnly) return;
          const next = e.target.value;
          draftRef.current = next;
          setDraft(next);
          cancelPending();
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            if (draftRef.current !== lastCommittedRef.current) {
              lastCommittedRef.current = draftRef.current;
              onCommitRef.current(draftRef.current);
            }
          }, DEBOUNCE_MS);
        }}
        onKeyDown={(e) => {
          if (presetsEnabled && e.altKey && e.key === 'ArrowDown') {
            e.preventDefault();
            toggleMenu();
            return;
          }
          if (isOpen && e.key === 'Escape') {
            e.preventDefault();
            closeMenu();
            return;
          }
          if (
            !readOnly &&
            (e.key === 'Enter' ||
              e.key === 'ArrowDown' ||
              e.key === 'ArrowUp' ||
              e.key === 'ArrowLeft' ||
              e.key === 'ArrowRight' ||
              e.key === 'Tab')
          ) {
            flushPending();
          }
          onKeyDownRef.current?.(e);
        }}
        className={className}
      />

      {presetsEnabled && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Choose ${scopeHeading.toLowerCase()}`}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          title="Pick or save a remark preset (Alt + Down)"
          onMouseDown={(e) => {
            // Prevent input blur before toggling so edits flush smoothly
            e.preventDefault();
          }}
          onClick={(e) => {
            e.stopPropagation();
            toggleMenu();
          }}
          className={`w-7 h-7 mr-1.5 rounded-lg flex items-center justify-center shrink-0 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
            isOpen
              ? 'bg-slate-900 text-white opacity-100'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100 opacity-70 sm:opacity-0 sm:group-hover/remcell:opacity-100 sm:group-focus-within/remcell:opacity-100'
          }`}
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      {isOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            role="listbox"
            aria-label={scopeHeading}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              top: menuPos.openUpward ? undefined : `${menuPos.top}px`,
              bottom: menuPos.openUpward
                ? `${Math.max(12, window.innerHeight - menuPos.top)}px`
                : undefined,
            }}
            className="z-[90] bg-white border border-slate-200/90 rounded-2xl shadow-[0_14px_34px_rgba(15,23,42,0.12)] overflow-hidden flex flex-col max-h-[340px]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-white shrink-0">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {scopeHeading}
              </span>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close preset list"
                className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Preset List */}
            <div className="overflow-y-auto py-1.5 flex-1">
              {matchingCustomPresets.length > 0 && (
                <div>
                  <div className="px-3.5 pt-1 pb-1 text-[11px] font-medium text-slate-500">
                    Saved by Teachers
                  </div>
                  {matchingCustomPresets.map((preset) => {
                    const isSelected =
                      trimmedDraft.toLowerCase() === preset.text.trim().toLowerCase();
                    const canDelete =
                      Boolean(onDeletePreset) &&
                      (isAdmin ||
                        (Boolean(currentUserId) && preset.createdBy === currentUserId));

                    return (
                      <div
                        key={preset.id}
                        className="group/preset flex items-start gap-1 px-2"
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            commitImmediately(preset.text);
                            closeMenu();
                          }}
                          className={`flex-1 min-w-0 px-2 py-2 rounded-xl text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-blue-50/80 text-blue-950'
                              : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs leading-snug break-words">
                              {preset.text}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {preset.subject ? preset.subject : 'All Subjects'}
                              <span aria-hidden="true"> · </span>
                              {preset.createdByName}
                            </p>
                          </div>
                          {isSelected && (
                            <Check
                              className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={(e) => void handleRemovePreset(e, preset.id)}
                            disabled={deletingPresetId === preset.id}
                            aria-label="Delete saved preset"
                            title="Delete saved preset"
                            className="mt-1.5 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-75 sm:opacity-0 sm:group-hover/preset:opacity-100 transition-all cursor-pointer shrink-0"
                          >
                            {deletingPresetId === preset.id ? (
                              <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {defaultPresets.length > 0 && (
                <div
                  className={
                    matchingCustomPresets.length > 0
                      ? 'mt-1.5 pt-1.5 border-t border-slate-100'
                      : ''
                  }
                >
                  <div className="px-3.5 pt-1 pb-1 text-[11px] font-medium text-slate-500">
                    Ready to Use
                  </div>
                  {defaultPresets.map((presetText) => {
                    const isSelected =
                      trimmedDraft.toLowerCase() === presetText.trim().toLowerCase();
                    return (
                      <div key={presetText} className="px-2">
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            commitImmediately(presetText);
                            closeMenu();
                          }}
                          className={`w-full px-2 py-2 rounded-xl text-left text-xs leading-snug transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-blue-50/80 text-blue-950 font-medium'
                              : 'hover:bg-slate-50 text-slate-700 hover:text-slate-950'
                          }`}
                        >
                          <span className="break-words">{presetText}</span>
                          {isSelected && (
                            <Check
                              className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Save Footer */}
            {onSavePreset && (
              <div className="border-t border-slate-100 bg-slate-50/75 p-2.5 space-y-2 shrink-0">
                {trimmedDraft.length >= 3 && !isDraftAlreadyPreset && (
                  <button
                    type="button"
                    disabled={isSavingPreset}
                    onClick={() => void handleSavePresetText(trimmedDraft)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 hover:bg-slate-50 text-left text-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <BookmarkPlus
                      className="w-3.5 h-3.5 text-blue-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-slate-800 font-medium truncate">
                      Save &ldquo;{trimmedDraft}&rdquo; as preset
                    </span>
                  </button>
                )}

                {isAddingInline ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSavePresetText(newPresetText);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={MAX_REMARK_PRESET_LENGTH}
                      value={newPresetText}
                      onChange={(e) => setNewPresetText(e.target.value)}
                      placeholder={`New ${
                        presetSubject || (presetScope === 'class_teacher' ? 'class' : 'subject')
                      } preset...`}
                      className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white border border-slate-200/90 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                    />
                    <button
                      type="submit"
                      disabled={isSavingPreset || newPresetText.trim().length < 2}
                      className="h-8 px-3 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {isSavingPreset ? 'Saving...' : 'Save'}
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingInline(true)}
                    className="w-full flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-100/80 border border-slate-200/85 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Add new preset</span>
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}, (prev, next) => (
  prev.value === next.value &&
  prev.readOnly === next.readOnly &&
  prev.ariaLabel === next.ariaLabel &&
  prev.placeholder === next.placeholder &&
  prev.className === next.className &&
  prev.presetScope === next.presetScope &&
  prev.presetSubject === next.presetSubject &&
  prev.customPresets === next.customPresets &&
  prev.defaultPresetsOverride === next.defaultPresetsOverride &&
  prev.currentUserId === next.currentUserId &&
  prev.isAdmin === next.isAdmin
));

export default RemarkCellInput;
