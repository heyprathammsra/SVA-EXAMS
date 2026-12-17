'use client';

import React, { useEffect, useRef, useState } from 'react';

interface ResponsiveA4StageProps {
  /** Desktop zoom factor (e.g. '75%', '90%', '100%', '115%', '125%', or 0.3–2.5). Mobile auto-fits container width when zoom <= 1. */
  zoom?: '75%' | '80%' | '90%' | '100%' | '115%' | '125%' | number;
  /** When true, always honor the exact numeric zoom factor instead of auto-shrinking to container width. */
  exactZoom?: boolean;
  /** Unscaled paper sheet width in CSS pixels (default 794px = 210mm @ 96dpi). */
  baseWidth?: number;
  /** Whether to show non-printing millimeter rulers along the top and left edges of the stage. */
  showRulers?: boolean;
  /** Paper width in millimeters for ruler tick labels (default 210mm). */
  widthMm?: number;
  /** Paper height in millimeters for ruler tick labels (default 297mm). */
  heightMm?: number;
  /** Extra horizontal pixels outside the sheet (e.g. left vertical ruler + unit toggle) to reserve when auto-fitting narrow screens. */
  extraHorizontalPadding?: number;
  children: React.ReactNode;
  className?: string;
}

function parseZoomFactor(zoom: ResponsiveA4StageProps['zoom']): number {
  if (typeof zoom === 'number') {
    return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  }
  if (typeof zoom === 'string') {
    const numeric = parseFloat(zoom.replace('%', '').trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      return zoom.includes('%') ? numeric / 100 : numeric;
    }
  }
  return 1;
}

/**
 * Responsive studio artboard stage that renders a fixed-width paper report card
 * proportionally scaled to fit any desktop, tablet, or mobile viewport without
 * horizontal overflow, while resetting cleanly to 1:1 dimensions during print.
 */
export default function ResponsiveA4Stage({
  zoom = '100%',
  exactZoom = false,
  baseWidth = 794,
  showRulers = false,
  widthMm = 210,
  heightMm = 297,
  extraHorizontalPadding = 0,
  children,
  className = '',
}: ResponsiveA4StageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState<number>(baseWidth);
  const [contentHeight, setContentHeight] = useState<number>(0);

  useEffect(() => {
    const stageEl = stageRef.current;
    const contentEl = contentRef.current;
    if (!stageEl || !contentEl) return;

    const measureStage = () => {
      const style = window.getComputedStyle(stageEl);
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const padRight = parseFloat(style.paddingRight) || 0;
      const innerWidth = Math.max(240, stageEl.clientWidth - padLeft - padRight);
      setAvailableWidth((prev) => (Math.abs(prev - innerWidth) > 0.5 ? innerWidth : prev));
    };

    const measureContent = () => {
      const nextHeight = contentEl.scrollHeight || contentEl.offsetHeight || 0;
      setContentHeight((prev) => (Math.abs(prev - nextHeight) > 0.5 ? nextHeight : prev));
    };

    const stageObserver = new ResizeObserver(measureStage);
    const contentObserver = new ResizeObserver(measureContent);

    stageObserver.observe(stageEl);
    contentObserver.observe(contentEl);

    return () => {
      stageObserver.disconnect();
      contentObserver.disconnect();
    };
  }, []);

  const usableStageWidth = Math.max(220, availableWidth - extraHorizontalPadding);
  const fitScale = Math.min(1, usableStageWidth / baseWidth);
  const clampedZoom = parseZoomFactor(zoom);
  const effectiveScale = exactZoom
    ? Math.max(0.25, Math.min(2.5, clampedZoom))
    : clampedZoom > 1
    ? Math.min(2.5, clampedZoom)
    : Math.max(0.25, Math.min(fitScale, clampedZoom));
  const scaledWidth = Math.round(baseWidth * effectiveScale);
  const scaledHeight = contentHeight > 0 ? Math.ceil(contentHeight * effectiveScale) : undefined;

  const horizontalTicks: number[] = [];
  for (let mm = 0; mm <= widthMm; mm += 20) {
    horizontalTicks.push(mm);
  }
  const verticalTicks: number[] = [];
  for (let mm = 0; mm <= heightMm; mm += 20) {
    verticalTicks.push(mm);
  }

  return (
    <div
      ref={stageRef}
      className={`responsive-a4-stage w-full flex ${
        scaledWidth > availableWidth ? 'justify-start' : 'justify-center'
      } py-0.5 ${className}`.trim()}
    >
      <div
        className="responsive-a4-scale-box relative shrink-0"
        style={{
          width: `${scaledWidth}px`,
          height: scaledHeight ? `${scaledHeight}px` : undefined,
        }}
      >
        <div
          ref={contentRef}
          className="relative"
          style={{
            width: `${baseWidth}px`,
            transform: Math.abs(effectiveScale - 1) > 0.001 ? `scale(${effectiveScale})` : undefined,
            transformOrigin: 'top left',
          }}
        >
          {showRulers && (
            <>
              {/* Top Horizontal Millimeter Ruler */}
              <div
                data-testid="studio-horizontal-ruler"
                className="print:hidden no-print pointer-events-none select-none h-5 mb-1.5 bg-slate-900/90 text-slate-200 rounded-t-md border border-slate-700 relative overflow-hidden flex items-end"
              >
                {horizontalTicks.map((mm) => {
                  const pct = Math.min(100, (mm / Math.max(1, widthMm)) * 100);
                  return (
                    <div
                      key={`h-tick-${mm}`}
                      className="absolute bottom-0 flex flex-col items-start"
                      style={{ left: `${pct}%` }}
                    >
                      <span className="text-[8.5px] font-mono leading-none pl-0.5 text-cyan-300">
                        {mm}
                      </span>
                      <div className="w-px h-1.5 bg-cyan-400" />
                    </div>
                  );
                })}
                <span className="ml-auto pr-2 pb-0.5 text-[8.5px] font-mono text-slate-400">
                  {widthMm}mm × {heightMm}mm
                </span>
              </div>

              {/* Left Vertical Millimeter Ruler */}
              <div
                data-testid="studio-vertical-ruler"
                className="print:hidden no-print pointer-events-none select-none w-5 bg-slate-900/90 text-slate-200 rounded-l-md border border-slate-700 absolute -left-6 top-6 bottom-0 overflow-hidden hidden sm:block"
              >
                {verticalTicks.map((mm) => {
                  const pct = Math.min(100, (mm / Math.max(1, heightMm)) * 100);
                  return (
                    <div
                      key={`v-tick-${mm}`}
                      className="absolute left-0 right-0 flex items-center justify-between px-0.5"
                      style={{ top: `${pct}%` }}
                    >
                      <span className="text-[7.5px] font-mono leading-none text-cyan-300">
                        {mm}
                      </span>
                      <div className="w-1.5 h-px bg-cyan-400" />
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
