'use client';

import React, { useRef, useState } from 'react';
import type { WordPageMargins } from '@/lib/report-card-template';
import {
  buildWordRulerTicks,
  formatRulerMeasurement,
  type MagneticSnapGuide,
  type WordRulerUnit,
} from '@/lib/studio-pro-engine';

export interface InteractiveTopRulerProps {
  widthMm: number;
  margins: WordPageMargins;
  tabStopsMm: number[];
  firstLineIndentMm?: number;
  hangingIndentMm?: number;
  rightIndentMm?: number;
  unit?: WordRulerUnit;
  onChangeUnit?: (next: WordRulerUnit) => void;
  onChangeMargins: (next: WordPageMargins) => void;
  onChangeTabStops: (next: number[]) => void;
  onChangeIndents?: (next: {
    firstLineIndentMm: number;
    hangingIndentMm: number;
    rightIndentMm: number;
  }) => void;
}

const TAB_ALIGN_GLYPHS: Record<
  'left' | 'center' | 'right' | 'decimal',
  { glyph: string; label: string }
> = {
  left: { glyph: '∟', label: 'Left Tab Stop' },
  center: { glyph: '⊥', label: 'Center Tab Stop' },
  right: { glyph: '⌟', label: 'Right Tab Stop' },
  decimal: { glyph: '⊥·', label: 'Decimal Tab Stop' },
};

/**
 * Authentic Microsoft Word Horizontal Ruler:
 * - Zero-origin at the left margin (`| · 2 · | · 1 · |  · 1 · | · 2 · ... · 15 · |`)
 * - Shaded grey non-printable margins with draggable boundary seams (`0..60mm`)
 * - Genuine MS Word Hourglass Left Indent Control:
 *     - Top ▼ = First-Line Indent
 *     - Bottom ▲ = Hanging Indent
 *     - Bottom ▬ = Left Indent (drags First-Line + Hanging together)
 *   plus Right Indent ▲
 * - Interactive Tab Stops: click track to place, drag horizontally to move, drag off ruler to delete
 * - Live full-height vertical dashed alignment guide + measurement readout while dragging
 * - One-click `cm` / `in` unit toggle
 */
export function InteractiveTopRuler({
  widthMm,
  margins,
  tabStopsMm,
  firstLineIndentMm = 0,
  hangingIndentMm = 0,
  rightIndentMm = 0,
  unit: controlledUnit,
  onChangeUnit,
  onChangeMargins,
  onChangeTabStops,
  onChangeIndents,
}: InteractiveTopRulerProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [localUnit, setLocalUnit] = useState<WordRulerUnit>('cm');
  const unit = controlledUnit ?? localUnit;
  const setUnit = (next: WordRulerUnit) => {
    setLocalUnit(next);
    onChangeUnit?.(next);
  };

  const [activeGuide, setActiveGuide] = useState<{
    posMm: number;
    label: string;
  } | null>(null);
  const [tabStopAlignType, setTabStopAlignType] = useState<
    'left' | 'center' | 'right' | 'decimal'
  >('left');
  const [tabAlignByMm, setTabAlignByMm] = useState<
    Record<number, 'left' | 'center' | 'right' | 'decimal'>
  >({});

  const ticks = React.useMemo(
    () => buildWordRulerTicks(widthMm, margins.leftMm, margins.rightMm, unit),
    [widthMm, margins.leftMm, margins.rightMm, unit]
  );

  const cycleTabStopAlignType = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const order: Array<'left' | 'center' | 'right' | 'decimal'> = [
      'left',
      'center',
      'right',
      'decimal',
    ];
    const next = order[(order.indexOf(tabStopAlignType) + 1) % order.length];
    setTabStopAlignType(next);
  };

  const clientXToMm = (clientX: number) => {
    if (!rulerRef.current) return 15;
    const rect = rulerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * widthMm * 2) / 2; // 0.5mm precision
  };

  const startDragMargin = (side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: MouseEvent) => {
      const mm = clientXToMm(ev.clientX);
      if (side === 'left') {
        const maxLeft = Math.min(60, widthMm - margins.rightMm - 40);
        const clamped = Math.max(0, Math.min(maxLeft, Math.round(mm)));
        setActiveGuide({
          posMm: clamped,
          label: `Left Margin · ${formatRulerMeasurement(clamped, unit)}`,
        });
        onChangeMargins({ ...margins, leftMm: clamped });
      } else {
        const maxRight = Math.min(60, widthMm - margins.leftMm - 40);
        const clamped = Math.max(0, Math.min(maxRight, Math.round(widthMm - mm)));
        setActiveGuide({
          posMm: widthMm - clamped,
          label: `Right Margin · ${formatRulerMeasurement(clamped, unit)}`,
        });
        onChangeMargins({ ...margins, rightMm: clamped });
      }
    };
    const onUp = () => {
      setActiveGuide(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startDragIndent = (
    target: 'firstLine' | 'hanging' | 'leftBoth' | 'right',
    e: React.MouseEvent
  ) => {
    if (!onChangeIndents) return;
    e.preventDefault();
    e.stopPropagation();
    const startFirst = firstLineIndentMm;
    const startHang = hangingIndentMm;
    const startMouseMm = clientXToMm(e.clientX);
    const printableWidth = Math.max(40, widthMm - margins.leftMm - margins.rightMm);

    const onMove = (ev: MouseEvent) => {
      const mm = clientXToMm(ev.clientX);
      if (target === 'firstLine') {
        const nextFirst = Math.max(
          -margins.leftMm,
          Math.min(printableWidth - 20, Math.round(mm - margins.leftMm))
        );
        setActiveGuide({
          posMm: margins.leftMm + nextFirst,
          label: `First-Line Indent · ${formatRulerMeasurement(nextFirst, unit)}`,
        });
        onChangeIndents({
          firstLineIndentMm: nextFirst,
          hangingIndentMm: startHang,
          rightIndentMm,
        });
      } else if (target === 'hanging') {
        const nextHang = Math.max(
          0,
          Math.min(printableWidth - 20, Math.round(mm - margins.leftMm))
        );
        setActiveGuide({
          posMm: margins.leftMm + nextHang,
          label: `Hanging Indent · ${formatRulerMeasurement(nextHang, unit)}`,
        });
        onChangeIndents({
          firstLineIndentMm: startFirst,
          hangingIndentMm: nextHang,
          rightIndentMm,
        });
      } else if (target === 'leftBoth') {
        const deltaMm = Math.round(mm - startMouseMm);
        const minDelta = -startHang;
        const maxDelta = printableWidth - 20 - Math.max(startFirst, startHang);
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaMm));
        const nextHang = Math.max(0, startHang + clampedDelta);
        const nextFirst = Math.max(-margins.leftMm, startFirst + clampedDelta);
        setActiveGuide({
          posMm: margins.leftMm + nextHang,
          label: `Left Indent · ${formatRulerMeasurement(nextHang, unit)}`,
        });
        onChangeIndents({
          firstLineIndentMm: nextFirst,
          hangingIndentMm: nextHang,
          rightIndentMm,
        });
      } else {
        const rightEdgeMm = widthMm - margins.rightMm;
        const nextRight = Math.max(
          0,
          Math.min(printableWidth - 20, Math.round(rightEdgeMm - mm))
        );
        setActiveGuide({
          posMm: rightEdgeMm - nextRight,
          label: `Right Indent · ${formatRulerMeasurement(nextRight, unit)}`,
        });
        onChangeIndents({
          firstLineIndentMm: startFirst,
          hangingIndentMm: startHang,
          rightIndentMm: nextRight,
        });
      }
    };
    const onUp = () => {
      setActiveGuide(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startDragTabStop = (origMm: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const origAlign = tabAlignByMm[origMm] || 'left';
    let currentMm = origMm;
    let draggedOff = false;

    const onMove = (ev: MouseEvent) => {
      const rect = rulerRef.current?.getBoundingClientRect();
      if (rect && (ev.clientY > rect.bottom + 24 || ev.clientY < rect.top - 24)) {
        draggedOff = true;
        setActiveGuide({
          posMm: currentMm,
          label: 'Release to remove tab stop',
        });
        return;
      }
      draggedOff = false;
      const nextMm = Math.max(
        Math.round(margins.leftMm + 2),
        Math.min(Math.round(widthMm - margins.rightMm - 2), Math.round(clientXToMm(ev.clientX)))
      );
      currentMm = nextMm;
      setActiveGuide({
        posMm: nextMm,
        label: `${TAB_ALIGN_GLYPHS[origAlign].label} · ${formatRulerMeasurement(
          Math.max(0, nextMm - margins.leftMm),
          unit
        )}`,
      });
    };

    const onUp = () => {
      setActiveGuide(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (draggedOff) {
        onChangeTabStops(tabStopsMm.filter((t) => t !== origMm));
      } else if (currentMm !== origMm) {
        const filtered = tabStopsMm.filter((t) => t !== origMm && t !== currentMm);
        setTabAlignByMm((prev) => {
          const next = { ...prev };
          delete next[origMm];
          next[currentMm] = origAlign;
          return next;
        });
        onChangeTabStops([...filtered, currentMm].sort((a, b) => a - b));
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleRulerClick = (e: React.MouseEvent) => {
    const mm = Math.round(clientXToMm(e.clientX));
    if (mm <= margins.leftMm + 2 || mm >= widthMm - margins.rightMm - 2) return;
    const existingIdx = tabStopsMm.findIndex((t) => Math.abs(t - mm) <= 2);
    if (existingIdx >= 0) {
      onChangeTabStops(tabStopsMm.filter((_, idx) => idx !== existingIdx));
    } else if (tabStopsMm.length < 12) {
      setTabAlignByMm((prev) => ({ ...prev, [mm]: tabStopAlignType }));
      onChangeTabStops([...tabStopsMm, mm].sort((a, b) => a - b));
    }
  };

  const firstLinePosMm = Math.max(0, Math.min(widthMm - 2, margins.leftMm + firstLineIndentMm));
  const hangingPosMm = Math.max(0, Math.min(widthMm - 2, margins.leftMm + hangingIndentMm));
  const rightIndentPosMm = Math.max(
    2,
    Math.min(widthMm, widthMm - margins.rightMm - rightIndentMm)
  );
  const leftMarginPct = (margins.leftMm / widthMm) * 100;
  const rightMarginPct = (margins.rightMm / widthMm) * 100;
  const rightMarginEdgePct = ((widthMm - margins.rightMm) / widthMm) * 100;

  return (
    <div
      data-editor-chrome="true"
      className="print:hidden no-print relative z-20 pb-1"
    >
      <div className="relative flex items-center w-full">
      {/* Left Corner Box: Tab-Stop Selector + cm/in Unit Toggle (aligned directly above Left Vertical Ruler) */}
      <div className="absolute -left-7 flex items-center gap-0.5">
        <button
          type="button"
          data-testid="ruler-tab-stop-align-selector"
          onClick={cycleTabStopAlignType}
          title={`Active Tab Stop: ${TAB_ALIGN_GLYPHS[tabStopAlignType].label} (click to cycle Left / Center / Right / Decimal)`}
          className="w-5 h-5 bg-white hover:bg-slate-100 border border-slate-300 rounded-[2px] flex items-center justify-center text-[10px] font-mono font-bold text-slate-700 cursor-pointer shadow-2xs"
        >
          {TAB_ALIGN_GLYPHS[tabStopAlignType].glyph}
        </button>
      </div>

      {/* Main Horizontal Word Ruler Bar */}
      <div
        ref={rulerRef}
        data-testid="interactive-top-ruler"
        onClick={handleRulerClick}
        title="Microsoft Word Ruler · Drag shaded margin edges for Left/Right margins · Drag hourglass handles (▼/▲/▬) for First-Line, Hanging & Left indents · Click track for Tab Stops (drag down to remove)"
        className="relative h-5 w-full bg-white border border-slate-300/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] select-none cursor-default overflow-visible"
      >
        {/* Shaded Non-Printable Left Margin Zone (MS Word #D8DADF grey) */}
        <div
          className="absolute top-0 bottom-0 left-0 bg-[#D8DADF] pointer-events-none"
          style={{ width: `${leftMarginPct}%` }}
        />
        {/* Shaded Non-Printable Right Margin Zone */}
        <div
          className="absolute top-0 bottom-0 right-0 bg-[#D8DADF] pointer-events-none"
          style={{ width: `${rightMarginPct}%` }}
        />

        {/* Subtle Inner Track Border */}
        <div
          className="absolute top-0 bottom-0 pointer-events-none border-x border-slate-400/50"
          style={{ left: `${leftMarginPct}%`, right: `${rightMarginPct}%` }}
        />

        {/* Authentic MS Word Margin-Origin Ticks, Quarter Dots & Numerals */}
        {ticks.map((tick, idx) => {
          const leftPct = (tick.posMm / widthMm) * 100;
          const nearLeftHandle =
            Math.abs(tick.posMm - margins.leftMm) <= 2.2 ||
            Math.abs(tick.posMm - firstLinePosMm) <= 2.2 ||
            Math.abs(tick.posMm - hangingPosMm) <= 2.2;
          const nearRightHandle =
            Math.abs(tick.posMm - (widthMm - margins.rightMm)) <= 2.2 ||
            Math.abs(tick.posMm - rightIndentPosMm) <= 2.2;

          if (tick.kind === 'major') {
            if (nearLeftHandle || nearRightHandle) return null;
            return (
              <span
                key={`maj-${idx}-${tick.posMm}`}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 text-[9px] font-sans font-medium tabular-nums leading-none pointer-events-none ${
                  tick.inMargin ? 'text-slate-600' : 'text-slate-700'
                }`}
                style={{ left: `${leftPct}%` }}
              >
                {tick.label}
              </span>
            );
          }

          if (tick.kind === 'half') {
            return (
              <div
                key={`half-${idx}-${tick.posMm}`}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-px h-2 pointer-events-none ${
                  tick.inMargin ? 'bg-slate-500/80' : 'bg-slate-500/75'
                }`}
                style={{ left: `${leftPct}%` }}
              />
            );
          }

          return (
            <div
              key={`qtr-${idx}-${tick.posMm}`}
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[1.5px] h-[1.5px] rounded-full pointer-events-none ${
                tick.inMargin ? 'bg-slate-500/70' : 'bg-slate-400/85'
              }`}
              style={{ left: `${leftPct}%` }}
            />
          );
        })}

        {/* Interactive Tab Stop Markers (drag horizontally to move, drag down to delete) */}
        {tabStopsMm.map((tMm) => {
          const alignKind = tabAlignByMm[tMm] || 'left';
          const glyphMeta = TAB_ALIGN_GLYPHS[alignKind];
          return (
            <button
              key={`tab-${tMm}`}
              type="button"
              data-testid={`ruler-tab-stop-${tMm}`}
              onMouseDown={(e) => startDragTabStop(tMm, e)}
              onClick={(e) => e.stopPropagation()}
              title={`${glyphMeta.label} at ${formatRulerMeasurement(
                Math.max(0, tMm - margins.leftMm),
                unit
              )} (drag to move, drag down off ruler to remove)`}
              className="absolute bottom-0 -translate-x-1/2 px-0.5 text-[10px] font-mono font-extrabold text-slate-900 hover:text-blue-600 leading-none cursor-ew-resize z-30"
              style={{ left: `${(tMm / widthMm) * 100}%` }}
            >
              {glyphMeta.glyph}
            </button>
          );
        })}

        {/* Left Margin Boundary Seam (MS Word cursor-ew-resize drag zone) */}
        <div
          data-testid="ruler-left-margin-handle"
          onMouseDown={(e) => startDragMargin('left', e)}
          onClick={(e) => e.stopPropagation()}
          title={`Left Margin: ${formatRulerMeasurement(margins.leftMm, unit)} (drag to resize)`}
          className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 cursor-ew-resize z-20 group flex items-center justify-center"
          style={{ left: `${leftMarginPct}%` }}
        >
          <span className="w-0.5 h-full bg-transparent group-hover:bg-blue-500/80 transition-colors" />
        </div>

        {/* Right Margin Boundary Seam */}
        <div
          data-testid="ruler-right-margin-handle"
          onMouseDown={(e) => startDragMargin('right', e)}
          onClick={(e) => e.stopPropagation()}
          title={`Right Margin: ${formatRulerMeasurement(margins.rightMm, unit)} (drag to resize)`}
          className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 cursor-ew-resize z-20 group flex items-center justify-center"
          style={{ left: `${rightMarginEdgePct}%` }}
        >
          <span className="w-0.5 h-full bg-transparent group-hover:bg-blue-500/80 transition-colors" />
        </div>

        {/* MS Word Hourglass Top: First-Line Indent (▼ pentagon) */}
        <button
          type="button"
          data-testid="ruler-first-line-indent"
          onMouseDown={(e) => startDragIndent('firstLine', e)}
          onClick={(e) => e.stopPropagation()}
          aria-label="First-Line Indent"
          title={`First-Line Indent: ${formatRulerMeasurement(firstLineIndentMm, unit)} (drag to adjust)`}
          className="absolute -top-0.5 -translate-x-1/2 w-3 h-2.5 flex items-start justify-center cursor-ew-resize z-30 group"
          style={{ left: `${(firstLinePosMm / widthMm) * 100}%` }}
        >
          <svg viewBox="0 0 10 8" className="w-2.5 h-2 overflow-visible drop-shadow-[0_0.5px_0.5px_rgba(0,0,0,0.25)]">
            <polygon
              points="0.5,0.5 9.5,0.5 9.5,3.5 5,7.5 0.5,3.5"
              className="fill-white stroke-slate-600 group-hover:fill-blue-50 group-hover:stroke-blue-600 transition-colors"
              strokeWidth="1"
            />
          </svg>
        </button>

        {/* MS Word Hourglass Middle: Hanging Indent (▲ pentagon) */}
        <button
          type="button"
          data-testid="ruler-hanging-indent"
          onMouseDown={(e) => startDragIndent('hanging', e)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Hanging Indent"
          title={`Hanging Indent: ${formatRulerMeasurement(hangingIndentMm, unit)} (drag to adjust)`}
          className="absolute bottom-0.5 -translate-x-1/2 w-3 h-2 flex items-end justify-center cursor-ew-resize z-30 group"
          style={{ left: `${(hangingPosMm / widthMm) * 100}%` }}
        >
          <svg viewBox="0 0 10 8" className="w-2.5 h-2 overflow-visible drop-shadow-[0_0.5px_0.5px_rgba(0,0,0,0.25)]">
            <polygon
              points="5,0.5 9.5,4.5 9.5,7.5 0.5,7.5 0.5,4.5"
              className="fill-white stroke-slate-600 group-hover:fill-blue-50 group-hover:stroke-blue-600 transition-colors"
              strokeWidth="1"
            />
          </svg>
        </button>

        {/* MS Word Hourglass Base: Left Indent Rectangle (▬ drags First-Line + Hanging together) */}
        <button
          type="button"
          data-testid="ruler-left-indent"
          onMouseDown={(e) => startDragIndent('leftBoth', e)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Left Indent"
          title={`Left Indent: ${formatRulerMeasurement(hangingIndentMm, unit)} (drags both First-Line and Hanging indents together)`}
          className="absolute -bottom-1.5 -translate-x-1/2 w-2.5 h-1.5 bg-white hover:bg-blue-50 border border-slate-600 hover:border-blue-600 rounded-[0.5px] cursor-ew-resize z-30 shadow-2xs transition-colors"
          style={{ left: `${(hangingPosMm / widthMm) * 100}%` }}
        />

        {/* MS Word Right Indent (▲ pentagon) */}
        <button
          type="button"
          data-testid="ruler-right-indent"
          onMouseDown={(e) => startDragIndent('right', e)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Right Indent"
          title={`Right Indent: ${formatRulerMeasurement(rightIndentMm, unit)} (drag to adjust)`}
          className="absolute -bottom-0.5 -translate-x-1/2 w-3 h-2.5 flex items-end justify-center cursor-ew-resize z-30 group"
          style={{ left: `${(rightIndentPosMm / widthMm) * 100}%` }}
        >
          <svg viewBox="0 0 10 8" className="w-2.5 h-2 overflow-visible drop-shadow-[0_0.5px_0.5px_rgba(0,0,0,0.25)]">
            <polygon
              points="5,0.5 9.5,4.5 9.5,7.5 0.5,7.5 0.5,4.5"
              className="fill-white stroke-slate-600 group-hover:fill-blue-50 group-hover:stroke-blue-600 transition-colors"
              strokeWidth="1"
            />
          </svg>
        </button>

        {/* Crisp Unit Switcher (cm / in) tucked cleanly at right outside edge */}
        <button
          type="button"
          data-testid="ruler-unit-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setUnit(unit === 'cm' ? 'in' : 'cm');
          }}
          title={`Ruler unit: ${unit === 'cm' ? 'Centimeters' : 'Inches'} (click to switch)`}
          className="absolute -right-8 top-0 h-5 px-1.5 text-[9.5px] font-mono font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-[3px] cursor-pointer shadow-2xs transition-colors"
        >
          {unit}
        </button>

        {/* Live Full-Page Vertical Dashed Guide Line while dragging margin, indent, or tab stop */}
        {activeGuide !== null && (
          <div
            data-testid="ruler-active-vertical-guide"
            className="pointer-events-none absolute top-5 h-[1180px] border-l border-dashed border-slate-600/80 z-50"
            style={{ left: `${(activeGuide.posMm / widthMm) * 100}%` }}
          >
            <span className="inline-block bg-slate-900 text-white text-[9.5px] font-sans font-medium tabular-nums px-1.5 py-0.5 rounded shadow-sm ml-1.5 mt-1 whitespace-nowrap">
              {activeGuide.label}
            </span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

export interface InteractiveLeftRulerProps {
  heightMm: number;
  margins: WordPageMargins;
  unit?: WordRulerUnit;
  onChangeMargins: (next: WordPageMargins) => void;
}

/**
 * Authentic Microsoft Word Vertical Ruler with margin-origin numbering,
 * shaded top/bottom margins, draggable Top & Bottom margin seams (`0..60mm`),
 * and a live full-width horizontal dashed guide line while dragging.
 */
export function InteractiveLeftRuler({
  heightMm,
  margins,
  unit = 'cm',
  onChangeMargins,
}: InteractiveLeftRulerProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [activeGuide, setActiveGuide] = useState<{
    posMm: number;
    label: string;
  } | null>(null);

  const ticks = React.useMemo(
    () => buildWordRulerTicks(heightMm, margins.topMm, margins.bottomMm, unit),
    [heightMm, margins.topMm, margins.bottomMm, unit]
  );

  const clientYToMm = (clientY: number) => {
    if (!rulerRef.current) return 12;
    const rect = rulerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return Math.round(ratio * heightMm);
  };

  const startDragMargin = (side: 'top' | 'bottom', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: MouseEvent) => {
      const mm = clientYToMm(ev.clientY);
      if (side === 'top') {
        const maxTop = Math.min(60, heightMm - margins.bottomMm - 40);
        const clamped = Math.max(0, Math.min(maxTop, mm));
        setActiveGuide({
          posMm: clamped,
          label: `Top Margin · ${formatRulerMeasurement(clamped, unit)}`,
        });
        onChangeMargins({ ...margins, topMm: clamped });
      } else {
        const maxBottom = Math.min(60, heightMm - margins.topMm - 40);
        const clamped = Math.max(0, Math.min(maxBottom, Math.round(heightMm - mm)));
        setActiveGuide({
          posMm: heightMm - clamped,
          label: `Bottom Margin · ${formatRulerMeasurement(clamped, unit)}`,
        });
        onChangeMargins({ ...margins, bottomMm: clamped });
      }
    };
    const onUp = () => {
      setActiveGuide(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const topMarginPct = (margins.topMm / heightMm) * 100;
  const bottomMarginPct = (margins.bottomMm / heightMm) * 100;
  const bottomEdgePct = ((heightMm - margins.bottomMm) / heightMm) * 100;

  return (
    <div
      ref={rulerRef}
      data-editor-chrome="true"
      data-testid="interactive-left-ruler"
      title="Microsoft Word Vertical Ruler · Drag shaded margin boundaries to adjust Top/Bottom margins"
      className="relative w-5 shrink-0 bg-white border border-slate-300/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] select-none overflow-visible mr-2"
    >
      {/* Shaded Non-Printable Top & Bottom Margin Zones */}
      <div
        className="absolute left-0 right-0 top-0 bg-[#D8DADF] pointer-events-none"
        style={{ height: `${topMarginPct}%` }}
      />
      <div
        className="absolute left-0 right-0 bottom-0 bg-[#D8DADF] pointer-events-none"
        style={{ height: `${bottomMarginPct}%` }}
      />

      {/* Subtle Printable Inner Track Lines */}
      <div
        className="absolute left-0 right-0 pointer-events-none border-y border-slate-400/50"
        style={{ top: `${topMarginPct}%`, bottom: `${bottomMarginPct}%` }}
      />

      {/* Authentic Margin-Origin Vertical Ticks & Numerals */}
      {ticks.map((tick, idx) => {
        const topPct = (tick.posMm / heightMm) * 100;
        const nearTop = Math.abs(tick.posMm - margins.topMm) <= 2.2;
        const nearBottom = Math.abs(tick.posMm - (heightMm - margins.bottomMm)) <= 2.2;

        if (tick.kind === 'major') {
          if (nearTop || nearBottom) return null;
          return (
            <span
              key={`vmaj-${idx}-${tick.posMm}`}
              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 text-[8.5px] font-sans font-medium tabular-nums leading-none pointer-events-none ${
                tick.inMargin ? 'text-slate-600' : 'text-slate-700'
              }`}
              style={{ top: `${topPct}%` }}
            >
              {tick.label}
            </span>
          );
        }

        if (tick.kind === 'half') {
          return (
            <div
              key={`vhalf-${idx}-${tick.posMm}`}
              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-px w-2 pointer-events-none ${
                tick.inMargin ? 'bg-slate-500/80' : 'bg-slate-500/75'
              }`}
              style={{ top: `${topPct}%` }}
            />
          );
        }

        return (
          <div
            key={`vqtr-${idx}-${tick.posMm}`}
            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1.5px] h-[1.5px] rounded-full pointer-events-none ${
              tick.inMargin ? 'bg-slate-500/70' : 'bg-slate-400/85'
            }`}
            style={{ top: `${topPct}%` }}
          />
        );
      })}

      {/* Draggable Top Margin Seam */}
      <div
        data-testid="ruler-top-margin-handle"
        onMouseDown={(e) => startDragMargin('top', e)}
        title={`Top Margin: ${formatRulerMeasurement(margins.topMm, unit)} (drag to resize)`}
        className="absolute left-0 right-0 h-2.5 -translate-y-1/2 cursor-ns-resize z-20 group flex items-center justify-center"
        style={{ top: `${topMarginPct}%` }}
      >
        <span className="h-0.5 w-full bg-transparent group-hover:bg-blue-500/80 transition-colors" />
      </div>

      {/* Draggable Bottom Margin Seam */}
      <div
        data-testid="ruler-bottom-margin-handle"
        onMouseDown={(e) => startDragMargin('bottom', e)}
        title={`Bottom Margin: ${formatRulerMeasurement(margins.bottomMm, unit)} (drag to resize)`}
        className="absolute left-0 right-0 h-2.5 -translate-y-1/2 cursor-ns-resize z-20 group flex items-center justify-center"
        style={{ top: `${bottomEdgePct}%` }}
      >
        <span className="h-0.5 w-full bg-transparent group-hover:bg-blue-500/80 transition-colors" />
      </div>

      {/* Live Full-Width Horizontal Dashed Guide Line while dragging Top/Bottom margin */}
      {activeGuide !== null && (
        <div
          data-testid="ruler-active-horizontal-guide"
          className="pointer-events-none absolute left-5 w-[860px] border-t border-dashed border-slate-600/80 z-50"
          style={{ top: `${(activeGuide.posMm / heightMm) * 100}%` }}
        >
          <span className="inline-block bg-slate-900 text-white text-[9.5px] font-sans font-medium tabular-nums px-1.5 py-0.5 rounded shadow-sm ml-2 mt-1 whitespace-nowrap">
            {activeGuide.label}
          </span>
        </div>
      )}
    </div>
  );
}

export interface MagneticSnapGuidesOverlayProps {
  guides: MagneticSnapGuide[];
  paperWidthMm: number;
  paperHeightMm: number;
}

/**
 * Renders live Canva-style magenta alignment snap lines with exact mm coordinate labels.
 */
export function MagneticSnapGuidesOverlay({
  guides,
  paperWidthMm,
  paperHeightMm,
}: MagneticSnapGuidesOverlayProps) {
  if (!guides || guides.length === 0) return null;

  return (
    <div
      data-editor-chrome="true"
      data-testid="magnetic-snap-guides"
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
    >
      {guides.map((g, idx) =>
        g.axis === 'x' ? (
          <div
            key={`guide-x-${idx}`}
            className="absolute top-0 bottom-0 border-l border-dashed border-pink-600"
            style={{ left: `${(g.positionMm / paperWidthMm) * 100}%` }}
          >
            <span className="absolute top-2 left-1 bg-pink-600 text-white text-[9px] font-mono tabular-nums px-1 py-0.5 rounded whitespace-nowrap shadow-xs">
              {g.label ? `${g.label} · ` : ''}
              {g.positionMm}mm
            </span>
          </div>
        ) : (
          <div
            key={`guide-y-${idx}`}
            className="absolute left-0 right-0 border-t border-dashed border-pink-600"
            style={{ top: `${(g.positionMm / paperHeightMm) * 100}%` }}
          >
            <span className="absolute left-2 top-1 bg-pink-600 text-white text-[9px] font-mono tabular-nums px-1 py-0.5 rounded whitespace-nowrap shadow-xs">
              {g.label ? `${g.label} · ` : ''}
              {g.positionMm}mm
            </span>
          </div>
        )
      )}
    </div>
  );
}
