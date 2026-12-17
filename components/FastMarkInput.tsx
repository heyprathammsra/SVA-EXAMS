'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface FastMarkInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'ref'> {
  value: string | number;
  scopeKey?: string;
  onCommitValue: (value: string) => void;
  inputRef?: (el: HTMLInputElement | null) => void;
  replaceOnNextKeyRef?: React.MutableRefObject<boolean>;
  debounceMs?: number;
}

/**
 * Isolated local-draft mark cell input.
 * Typing updates only this tiny component at 60fps+ instead of triggering a full
 * 12k-line SchoolErpApp + roster re-render on every single digit, while flushing
 * synchronously on Enter, Tab, Arrow keys, Escape, Blur, Scope change, and Unmount so zero marks are lost.
 */
const FastMarkInput = React.memo(function FastMarkInput({
  value,
  scopeKey,
  onCommitValue,
  inputRef,
  replaceOnNextKeyRef,
  debounceMs = 110,
  onKeyDown,
  onBlur,
  onFocus,
  readOnly,
  ...rest
}: FastMarkInputProps) {
  const normalizedValue = value === null || value === undefined ? '' : String(value);
  const [draft, setDraft] = useState<string>(normalizedValue);
  const prevScopeKeyRef = useRef<string | undefined>(scopeKey);
  const prevValueRef = useRef<string>(normalizedValue);
  const valueRef = useRef<string>(normalizedValue);
  const latestDraftRef = useRef<string>(normalizedValue);
  const dirtyRef = useRef<boolean>(false);
  const focusedRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommitValue);

  // If cell identity (exam/student/subject) changed without unmounting, flush any pending draft
  // to the PREVIOUS cell's commit callback before switching to the new cell's value.
  if (prevScopeKeyRef.current !== scopeKey) {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onCommitRef.current(latestDraftRef.current);
    }
    prevScopeKeyRef.current = scopeKey;
    prevValueRef.current = normalizedValue;
    latestDraftRef.current = normalizedValue;
    focusedRef.current = false;
    if (draft !== normalizedValue) {
      setDraft(normalizedValue);
    }
  }

  onCommitRef.current = onCommitValue;
  valueRef.current = normalizedValue;

  // Synchronize external updates (Undo, Paste, Exam switch, SSE sync, Commit ack)
  if (prevValueRef.current !== normalizedValue) {
    prevValueRef.current = normalizedValue;
    const isInProgressDecimalOrPrefix =
      focusedRef.current &&
      !dirtyRef.current &&
      ((latestDraftRef.current.endsWith('.') &&
        normalizedValue !== '' &&
        Number(latestDraftRef.current) === Number(normalizedValue)) ||
        (latestDraftRef.current.trim().toUpperCase() === 'A' && normalizedValue === 'AB'));
    if (!isInProgressDecimalOrPrefix && (!dirtyRef.current || latestDraftRef.current === normalizedValue)) {
      latestDraftRef.current = normalizedValue;
      dirtyRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (draft !== normalizedValue) {
        setDraft(normalizedValue);
      }
    }
  }

  const flushDraft = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    onCommitRef.current(latestDraftRef.current);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onCommitRef.current(latestDraftRef.current);
      }
    };
  }, []);

  const scheduleCommit = (nextVal: string) => {
    setDraft(nextVal);
    latestDraftRef.current = nextVal;
    dirtyRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flushDraft();
    }, debounceMs);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      readOnly={readOnly}
      value={draft}
      onFocus={(e) => {
        focusedRef.current = true;
        onFocus?.(e);
      }}
      onChange={(e) => {
        if (readOnly) return;
        scheduleCommit(e.target.value);
      }}
      onKeyDown={(e) => {
        // Fast single-click overwrite on first digit/A/B without re-rendering the entire ERP shell
        if (
          !readOnly &&
          replaceOnNextKeyRef?.current &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          /^[0-9aAbB.]$/.test(e.key)
        ) {
          e.preventDefault();
          replaceOnNextKeyRef.current = false;
          const nextChar = e.key.toUpperCase();
          scheduleCommit(nextChar);
          return;
        }

        // Commit pending draft synchronously before any navigation or undo/copy/escape key runs
        if (
          e.key === 'Enter' ||
          e.key === 'Tab' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'Escape' ||
          ((e.ctrlKey || e.metaKey) &&
            (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y' || e.key === 'c' || e.key === 'C'))
        ) {
          flushDraft();
        }

        onKeyDown?.(e);

        // If parent keydown cleared the cell directly (e.g. Delete/Backspace on focused cell)
        if (e.defaultPrevented && e.currentTarget.value !== latestDraftRef.current) {
          const domVal = e.currentTarget.value;
          latestDraftRef.current = domVal;
          dirtyRef.current = false;
          if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          setDraft(domVal);
        }
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const hadPending = dirtyRef.current;
        flushDraft();
        onBlur?.(e);
        if (hadPending) {
          // If the entered value was rejected or clamped by validation, snap display back on next frame
          requestAnimationFrame(() => {
            if (!focusedRef.current && !dirtyRef.current && latestDraftRef.current !== valueRef.current) {
              latestDraftRef.current = valueRef.current;
              setDraft(valueRef.current);
            }
          });
        }
      }}
    />
  );
});

export default FastMarkInput;
