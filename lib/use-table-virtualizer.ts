'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface UseTableVirtualizerOptions {
  /** Scroll container holding the <table> element */
  containerRef: RefObject<HTMLElement | null>;
  /** Total number of data rows */
  count: number;
  /** Fixed pixel height of each table row (default: 40px for h-10 rows) */
  rowHeight?: number;
  /** Extra rows rendered above and below the visible viewport for smooth scrolling & keyboard nav */
  overscan?: number;
  /** Only activate DOM windowing when row count exceeds this threshold */
  threshold?: number;
  /** Estimated height of sticky thead in px so scrollToIndex avoids hiding row behind sticky header */
  headerHeight?: number;
  /** Optional reset key (e.g. tab/view/section switch) to re-measure container immediately */
  resetKey?: string | number;
}

export interface TableVirtualizerResult {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  isVirtualized: boolean;
  scrollToIndex: (index: number) => void;
}

/**
 * Zero-dependency, table-safe DOM row virtualizer.
 *
 * Keeps standard <table><tbody> semantics via top/bottom spacer <tr> rows so
 * sticky <thead> headers and sticky left Roll/Name columns remain 100% intact.
 */
export function useTableVirtualizer({
  containerRef,
  count,
  rowHeight = 40,
  overscan = 12,
  threshold = 55,
  headerHeight = 44,
  resetKey,
}: UseTableVirtualizerOptions): TableVirtualizerResult {
  const shouldVirtualize = count > threshold;
  const [scrollState, setScrollState] = useState<{ scrollTop: number; viewportHeight: number }>({
    scrollTop: 0,
    viewportHeight: 680,
  });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!shouldVirtualize) return;
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const nextScrollTop = el.scrollTop;
      const nextHeight = el.clientHeight > 0 ? el.clientHeight : 680;
      setScrollState((prev) =>
        prev.scrollTop === nextScrollTop && prev.viewportHeight === nextHeight
          ? prev
          : { scrollTop: nextScrollTop, viewportHeight: nextHeight },
      );
    };

    const handleScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        measure();
      });
    };

    measure();
    el.addEventListener('scroll', handleScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (ro) ro.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [containerRef, shouldVirtualize, resetKey]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const el = containerRef.current;
      if (!el || count <= 0) return;
      const clamped = Math.max(0, Math.min(count - 1, index));
      const rowTop = clamped * rowHeight;
      const rowBottom = rowTop + rowHeight;
      const visibleTop = el.scrollTop;
      const visibleBottom = el.scrollTop + Math.max(el.clientHeight - headerHeight, rowHeight);

      if (rowTop < visibleTop) {
        el.scrollTop = Math.max(0, rowTop - rowHeight);
      } else if (rowBottom > visibleBottom) {
        el.scrollTop = Math.max(0, rowBottom - Math.max(el.clientHeight - headerHeight, rowHeight) + rowHeight);
      }
    },
    [containerRef, count, rowHeight, headerHeight],
  );

  if (!shouldVirtualize || count === 0) {
    return {
      startIndex: 0,
      endIndex: Math.max(-1, count - 1),
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      isVirtualized: false,
      scrollToIndex,
    };
  }

  const effectiveScrollTop = Math.max(0, scrollState.scrollTop - headerHeight);
  const visibleCount = Math.ceil(scrollState.viewportHeight / rowHeight) + 1;
  const rawStart = Math.floor(effectiveScrollTop / rowHeight) - overscan;
  const startIndex = Math.max(0, Math.min(count - 1, rawStart));
  const rawEnd = startIndex + visibleCount + overscan * 2;
  const endIndex = Math.max(startIndex, Math.min(count - 1, rawEnd));

  const topSpacerHeight = startIndex * rowHeight;
  const bottomSpacerHeight = Math.max(0, (count - 1 - endIndex) * rowHeight);

  return {
    startIndex,
    endIndex,
    topSpacerHeight,
    bottomSpacerHeight,
    isVirtualized: true,
    scrollToIndex,
  };
}
