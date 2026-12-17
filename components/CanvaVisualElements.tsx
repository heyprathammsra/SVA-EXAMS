'use client';

import React from 'react';
import ServerAssetImg from '@/components/ServerAssetImg';
import {
  CANVA_VECTOR_GRAPHICS,
  CanvaImageCropSettings,
  CanvaPhotoMaskId,
  CanvaTextEffectId,
  CanvaVectorGraphicId,
  getCanvaTextEffectStyle,
  getPhotoMaskCss,
  WORD_24_SHAPES_CATALOG,
  type Word24ShapePresetId,
  type WordChartConfig,
  type WordSmartArtConfig,
} from '@/lib/studio-pro-engine';

export interface CurvedTextSvgProps {
  id: string;
  text: string;
  curveAngleDeg: number;
  fontFamily?: string;
  fontSizePx?: number;
  textColor?: string;
  bold?: boolean;
  italic?: boolean;
  letterSpacingPx?: number;
  textEffect?: CanvaTextEffectId;
  textEffectColor?: string;
}

/**
 * Renders Canva-style Arched / Curved SVG text along a quadratic Bezier arc.
 * Positive curveAngleDeg arches upward (rainbow); negative dips downward (smile).
 */
export function CurvedTextSvg({
  id,
  text,
  curveAngleDeg,
  fontFamily,
  fontSizePx = 22,
  textColor = '#1E3A8A',
  bold = true,
  italic = false,
  letterSpacingPx = 1,
  textEffect = 'none',
  textEffectColor = '#93C5FD',
}: CurvedTextSvgProps) {
  const safeAngle = Math.max(-180, Math.min(180, curveAngleDeg || 0));
  const width = 460;
  const height = Math.max(76, Math.round(Math.abs(safeAngle) * 0.72 + fontSizePx * 2.4));
  const midY = height / 2 + (safeAngle >= 0 ? 12 : -6);
  const controlDelta = (safeAngle / 100) * 62;
  const pathId = `curved-path-${id}`;
  const gradId = `curved-grad-${id}`;
  const pathD = `M 24 ${midY} Q ${width / 2} ${midY - controlDelta} ${width - 24} ${midY}`;

  const filterShadow =
    textEffect === 'shadow'
      ? `drop-shadow(2px 3px 4px ${textEffectColor}99)`
      : textEffect === 'lift'
      ? 'drop-shadow(0 4px 8px rgba(15,23,42,0.4))'
      : textEffect === 'neon'
      ? `drop-shadow(0 0 6px ${textEffectColor})`
      : undefined;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto overflow-visible select-none"
      style={{ filter: filterShadow }}
      data-testid="canva-curved-text-svg"
    >
      <defs>
        <path id={pathId} d={pathD} fill="none" />
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={textColor} />
          <stop offset="100%" stopColor={textEffectColor || '#2563EB'} />
        </linearGradient>
      </defs>
      <text
        fill={
          textEffect === 'hollow'
            ? 'transparent'
            : textEffect === 'gradient'
            ? `url(#${gradId})`
            : textColor
        }
        stroke={textEffect === 'hollow' || textEffect === 'splice' ? textColor : undefined}
        strokeWidth={textEffect === 'hollow' ? 1.4 : textEffect === 'splice' ? 0.8 : undefined}
        style={{
          fontFamily,
          fontSize: `${fontSizePx}px`,
          fontWeight: bold ? 800 : 500,
          fontStyle: italic ? 'italic' : 'normal',
          letterSpacing: `${letterSpacingPx}px`,
        }}
      >
        <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
          {text || 'CURVED HEADING'}
        </textPath>
      </text>
    </svg>
  );
}

export interface CanvaVectorGraphicRenderProps {
  graphicId: CanvaVectorGraphicId;
  fillColor?: string;
  strokeColor?: string;
  overlayText?: string;
  fontSizePx?: number;
  fontFamily?: string;
  textEffect?: CanvaTextEffectId;
  textEffectColor?: string;
}

export function CanvaVectorGraphicRender({
  graphicId,
  fillColor,
  strokeColor,
  overlayText,
  fontSizePx = 13,
  fontFamily,
  textEffect,
  textEffectColor,
}: CanvaVectorGraphicRenderProps) {
  const meta =
    CANVA_VECTOR_GRAPHICS.find((g) => g.id === graphicId) || CANVA_VECTOR_GRAPHICS[0];
  const resolvedFill = fillColor || meta.defaultFill;
  const resolvedStroke = strokeColor || meta.defaultStroke;
  const fxStyle = getCanvaTextEffectStyle(textEffect, textEffectColor, '#FFFFFF');

  return (
    <div
      data-testid={`canva-vector-${graphicId}`}
      className="relative w-full h-full flex items-center justify-center"
      style={
        {
          color: resolvedFill,
          ['--v-stroke' as string]: resolvedStroke,
        } as React.CSSProperties
      }
    >
      <svg
        viewBox={meta.viewBox}
        className="w-full h-full max-h-full"
        preserveAspectRatio="xMidYMid meet"
        dangerouslySetInnerHTML={{ __html: meta.svgBody }}
      />
      {overlayText && overlayText.trim().length > 0 && (
        <div
          className="absolute inset-0 flex items-center justify-center px-3 text-center font-bold pointer-events-none leading-tight"
          style={{
            fontSize: `${fontSizePx}px`,
            fontFamily,
            color: meta.category === 'ribbons' ? '#FFFFFF' : '#0F172A',
            ...fxStyle,
          }}
        >
          {overlayText}
        </div>
      )}
    </div>
  );
}

export interface CanvaMaskedImageProps {
  src: string;
  alt: string;
  heightPx: number;
  mask?: CanvaPhotoMaskId;
  crop?: CanvaImageCropSettings;
  fallbackLabel?: string;
}

export function CanvaMaskedImage({
  src,
  alt,
  heightPx,
  mask = 'none',
  crop,
  fallbackLabel,
}: CanvaMaskedImageProps) {
  const maskStyle = getPhotoMaskCss(mask);
  const zoom = crop?.zoom ?? 1;
  const offsetX = crop?.offsetX ?? 0;
  const offsetY = crop?.offsetY ?? 0;
  const brightness = crop?.brightness ?? 100;
  const contrast = crop?.contrast ?? 100;
  const grayscale = crop?.grayscale ? 'grayscale(100%)' : '';
  const sepia = crop?.sepia && crop.sepia > 0 ? `sepia(${crop.sepia}%)` : '';
  const saturate =
    typeof crop?.saturate === 'number' && crop.saturate !== 100
      ? `saturate(${crop.saturate}%)`
      : '';

  return (
    <div
      data-testid="canva-masked-image"
      className="relative overflow-hidden mx-auto flex items-center justify-center bg-slate-100"
      style={{
        height: `${heightPx}px`,
        width: mask === 'circle' || mask === 'hexagon' || mask === 'star' ? `${heightPx}px` : '100%',
        ...maskStyle,
      }}
    >
      {src ? (
        <ServerAssetImg
          src={src}
          alt={alt}
          className="w-full h-full object-cover select-none"
          style={{
            transform: `scale(${zoom}) translate(${offsetX}%, ${offsetY}%)`,
            filter: `brightness(${brightness}%) contrast(${contrast}%) ${grayscale} ${sepia} ${saturate}`.trim(),
          }}
        />
      ) : (
        <div className="text-[11px] font-semibold text-slate-500 text-center px-2">
          {fallbackLabel || 'Student Photo'}
        </div>
      )}
    </div>
  );
}

export interface DecorativePageBorderOverlayProps {
  preset?:
    | 'none'
    | 'inherit'
    | 'classic-double'
    | 'certificate-gold'
    | 'royal-corner'
    | 'modern-minimal';
  color?: string;
}

export function DecorativePageBorderOverlay({
  preset,
  color = '#1E3A8A',
}: DecorativePageBorderOverlayProps) {
  if (!preset || preset === 'none' || preset === 'inherit') return null;

  if (preset === 'modern-minimal') {
    return (
      <div
        data-testid="page-border-overlay"
        className="pointer-events-none absolute inset-[6mm] z-10 rounded-md"
        style={{ border: `1.5px solid ${color}` }}
      />
    );
  }

  if (preset === 'classic-double') {
    return (
      <div
        data-testid="page-border-overlay"
        className="pointer-events-none absolute inset-[5.5mm] z-10"
        style={{
          border: `3px double ${color}`,
          boxShadow: `inset 0 0 0 3px #FFFFFF, inset 0 0 0 4px ${color}`,
        }}
      />
    );
  }

  if (preset === 'certificate-gold') {
    const gold = color || '#B45309';
    return (
      <div
        data-testid="page-border-overlay"
        className="pointer-events-none absolute inset-[5mm] z-10"
        style={{ border: `2.5px solid ${gold}` }}
      >
        <div
          className="absolute inset-[2.5mm]"
          style={{ border: `1px dashed ${gold}` }}
        />
        {[
          'top-[-2px] left-[-2px]',
          'top-[-2px] right-[-2px] rotate-90',
          'bottom-[-2px] right-[-2px] rotate-180',
          'bottom-[-2px] left-[-2px] -rotate-90',
        ].map((pos, idx) => (
          <svg
            key={idx}
            viewBox="0 0 28 28"
            className={`w-7 h-7 absolute ${pos}`}
            style={{ color: gold }}
          >
            <path
              d="M2 26V6a4 4 0 0 1 4-4h20"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
            />
            <circle cx="8" cy="8" r="2.5" fill="currentColor" />
          </svg>
        ))}
      </div>
    );
  }

  // royal-corner
  return (
    <div
      data-testid="page-border-overlay"
      className="pointer-events-none absolute inset-[5.5mm] z-10"
      style={{ border: `1.5px solid ${color}` }}
    >
      <div
        className="absolute inset-[1.5mm]"
        style={{ border: `0.75px solid ${color}80` }}
      />
      {[
        'top-0 left-0 border-t-4 border-l-4',
        'top-0 right-0 border-t-4 border-r-4',
        'bottom-0 left-0 border-b-4 border-l-4',
        'bottom-0 right-0 border-b-4 border-r-4',
      ].map((cls, idx) => (
        <div
          key={idx}
          className={`w-6 h-6 absolute ${cls}`}
          style={{ borderColor: color }}
        />
      ))}
    </div>
  );
}

/* ============================================================================
   MICROSOFT WORD 24 VECTOR SHAPES, LIVE MARKS CHARTS & SMARTART DIAGRAMS
   ============================================================================ */

export interface WordShapeSvgRenderProps {
  presetId: Word24ShapePresetId;
  fillColor?: string;
  strokeColor?: string;
  text?: string;
  fontFamily?: string;
  fontSizePx?: number;
  textColor?: string;
}

export function WordShapeSvgRender({
  presetId,
  fillColor = '#EFF6FF',
  strokeColor = '#185ABD',
  text,
  fontFamily,
  fontSizePx = 12,
  textColor = '#0F172A',
}: WordShapeSvgRenderProps) {
  const meta =
    WORD_24_SHAPES_CATALOG.find((s) => s.id === presetId) || WORD_24_SHAPES_CATALOG[0];
  return (
    <div
      data-testid={`word-24-shape-${presetId}`}
      className="relative w-full h-full flex items-center justify-center"
      style={
        {
          color: fillColor,
          ['--s-stroke' as string]: strokeColor,
          WebkitTextStroke: '0px',
        } as React.CSSProperties
      }
    >
      <svg
        viewBox="0 0 100 64"
        preserveAspectRatio="none"
        className="w-full h-full"
        dangerouslySetInnerHTML={{ __html: meta.svgElement }}
      />
      {text && text.trim().length > 0 && (
        <div
          className="absolute inset-0 flex items-center justify-center px-3 text-center font-semibold pointer-events-none leading-tight"
          style={{
            fontFamily,
            fontSize: `${fontSizePx}px`,
            color: textColor,
          }}
        >
          {text}
        </div>
      )}
    </div>
  );
}

export interface WordChartSeriesItem {
  label: string;
  value: number;
  max?: number;
}

export interface WordChartSvgRenderProps {
  config: WordChartConfig;
  subjectSeries: WordChartSeriesItem[];
  resolvedTitle?: string;
  fontFamily?: string;
}

const CHART_PALETTE = ['#185ABD', '#0284C7', '#059669', '#D97706', '#7C3AED', '#DC2626', '#0D9488'];

export function WordChartSvgRender({
  config,
  subjectSeries,
  resolvedTitle,
  fontFamily,
}: WordChartSvgRenderProps) {
  const accent = config.accentColor || '#185ABD';
  const rawSeries =
    config.dataSource === 'custom' && config.customSeries && config.customSeries.length > 0
      ? config.customSeries.map((s) => ({ label: s.label, value: s.value, max: 100 }))
      : subjectSeries;
  const series = rawSeries.slice(0, 10);
  const titleText = resolvedTitle || config.title || 'Subject Performance Chart';

  return (
    <div
      data-testid={`word-chart-${config.chartType}`}
      className="w-full bg-white border border-slate-300 rounded-xs p-2.5"
      style={{ fontFamily, WebkitTextStroke: '0px' }}
    >
      <div className="text-[12px] font-bold text-slate-900 text-center mb-1.5">{titleText}</div>
      {series.length === 0 ? (
        <div className="text-[11px] text-slate-500 text-center py-6">
          No subject marks loaded yet. Select a student record to plot chart.
        </div>
      ) : config.chartType === 'column' ? (
        <svg viewBox="0 0 420 156" className="w-full h-auto">
          {[25, 50, 75, 100].map((pct) => {
            const y = 122 - (pct / 100) * 102;
            return (
              <g key={pct}>
                <line x1="34" y1={y} x2="408" y2={y} stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 2" />
                <text x="28" y={y + 3} fontSize="8.5" textAnchor="end" fill="#64748B">
                  {pct}%
                </text>
              </g>
            );
          })}
          <line x1="34" y1="122" x2="408" y2="122" stroke="#64748B" strokeWidth="1.2" />
          {series.map((item, idx) => {
            const maxVal = item.max && item.max > 0 ? item.max : 100;
            const pct = Math.max(0, Math.min(100, Math.round((item.value / maxVal) * 100)));
            const slotW = (408 - 44) / Math.max(1, series.length);
            const barW = Math.min(34, Math.max(14, slotW * 0.58));
            const x = 44 + idx * slotW + (slotW - barW) / 2;
            const barH = Math.max(3, (pct / 100) * 102);
            const y = 122 - barH;
            const fill = idx === 0 ? accent : CHART_PALETTE[idx % CHART_PALETTE.length];
            return (
              <g key={`${item.label}-${idx}`}>
                <rect x={x} y={y} width={barW} height={barH} rx="2" fill={fill} />
                {config.showDataLabels !== false && (
                  <text x={x + barW / 2} y={Math.max(12, y - 4)} fontSize="9" fontWeight="700" textAnchor="middle" fill="#0F172A">
                    {pct}%
                  </text>
                )}
                <text x={x + barW / 2} y="138" fontSize="8.5" fontWeight="600" textAnchor="middle" fill="#334155">
                  {item.label.slice(0, 10)}
                </text>
              </g>
            );
          })}
        </svg>
      ) : config.chartType === 'bar' ? (
        <svg viewBox="0 0 420 156" className="w-full h-auto">
          {series.slice(0, 6).map((item, idx) => {
            const maxVal = item.max && item.max > 0 ? item.max : 100;
            const pct = Math.max(0, Math.min(100, Math.round((item.value / maxVal) * 100)));
            const rowH = 22;
            const y = 10 + idx * rowH;
            const barW = Math.max(4, (pct / 100) * 246);
            return (
              <g key={`${item.label}-${idx}`}>
                <text x="98" y={y + 13} fontSize="9" fontWeight="600" textAnchor="end" fill="#1E293B">
                  {item.label.slice(0, 14)}
                </text>
                <rect x="106" y={y + 3} width="246" height="13" rx="2" fill="#F1F5F9" />
                <rect x="106" y={y + 3} width={barW} height="13" rx="2" fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                <text x={112 + barW} y={y + 13} fontSize="9" fontWeight="700" fill="#0F172A">
                  {pct}%
                </text>
              </g>
            );
          })}
        </svg>
      ) : config.chartType === 'pie' ? (
        <div className="flex flex-wrap items-center justify-center gap-5 py-1">
          <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0">
            {(() => {
              const total = series.reduce((a, b) => a + Math.max(0.1, b.value), 0) || 1;
              let cumAngle = -Math.PI / 2;
              return series.map((item, idx) => {
                const slice = (Math.max(0.1, item.value) / total) * Math.PI * 2;
                const x1 = 60 + 50 * Math.cos(cumAngle);
                const y1 = 60 + 50 * Math.sin(cumAngle);
                cumAngle += slice;
                const x2 = 60 + 50 * Math.cos(cumAngle);
                const y2 = 60 + 50 * Math.sin(cumAngle);
                const largeArc = slice > Math.PI ? 1 : 0;
                const d = `M 60 60 L ${x1} ${y1} A 50 50 0 ${largeArc} 1 ${x2} ${y2} Z`;
                return (
                  <path
                    key={`${item.label}-${idx}`}
                    d={d}
                    fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                );
              });
            })()}
          </svg>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px]">
            {series.map((item, idx) => {
              const maxVal = item.max && item.max > 0 ? item.max : 100;
              const pct = Math.round((item.value / maxVal) * 100);
              return (
                <div key={`${item.label}-${idx}`} className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 inline-block shrink-0"
                    style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                  />
                  <span className="font-semibold text-slate-800 truncate max-w-[90px]">{item.label}</span>
                  <span className="font-mono text-slate-600 tabular-nums">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <svg viewBox="0 0 260 156" className="w-full max-w-[300px] mx-auto h-auto">
          {[0.33, 0.66, 1].map((rPct) => (
            <circle key={rPct} cx="130" cy="78" r={54 * rPct} fill="none" stroke="#CBD5E1" strokeWidth="1" />
          ))}
          {(() => {
            const count = Math.max(3, series.length);
            const pts = series.map((item, idx) => {
              const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
              const maxVal = item.max && item.max > 0 ? item.max : 100;
              const ratio = Math.max(0.1, Math.min(1, item.value / maxVal));
              const rx = 130 + 54 * ratio * Math.cos(angle);
              const ry = 78 + 54 * ratio * Math.sin(angle);
              const lx = 130 + 67 * Math.cos(angle);
              const ly = 78 + 67 * Math.sin(angle);
              return { rx, ry, lx, ly, label: item.label.slice(0, 8), axX: 130 + 54 * Math.cos(angle), axY: 78 + 54 * Math.sin(angle) };
            });
            return (
              <>
                {pts.map((p, i) => (
                  <g key={i}>
                    <line x1="130" y1="78" x2={p.axX} y2={p.axY} stroke="#E2E8F0" strokeWidth="1" />
                    <text x={p.lx} y={p.ly + 3} fontSize="8" fontWeight="600" textAnchor="middle" fill="#334155">
                      {p.label}
                    </text>
                  </g>
                ))}
                <polygon
                  points={pts.map((p) => `${p.rx},${p.ry}`).join(' ')}
                  fill={accent}
                  fillOpacity="0.25"
                  stroke={accent}
                  strokeWidth="2"
                />
                {pts.map((p, i) => (
                  <circle key={i} cx={p.rx} cy={p.ry} r="3" fill={accent} />
                ))}
              </>
            );
          })()}
        </svg>
      )}
    </div>
  );
}

export interface WordSmartArtRenderProps {
  config: WordSmartArtConfig;
  resolveText: (raw: string) => string;
  fontFamily?: string;
}

export function WordSmartArtRender({
  config,
  resolveText,
  fontFamily,
}: WordSmartArtRenderProps) {
  const accent = config.accentColor || '#185ABD';
  const nodes = config.nodes || [];

  if (config.layout === 'hierarchy') {
    const root = nodes[0];
    const children = nodes.slice(1);
    return (
      <div
        data-testid="word-smartart-hierarchy"
        className="w-full py-2 flex flex-col items-center gap-2"
        style={{ fontFamily, WebkitTextStroke: '0px' }}
      >
        {root && (
          <div
            className="px-4 py-1.5 text-center border rounded-xs text-white font-bold text-[11px]"
            style={{ backgroundColor: accent, borderColor: accent }}
          >
            <div>{resolveText(root.title)}</div>
            {root.subtitle && <div className="text-[9.5px] font-normal opacity-90">{resolveText(root.subtitle)}</div>}
          </div>
        )}
        {children.length > 0 && (
          <>
            <div className="w-px h-3 bg-slate-400" />
            <div className="flex flex-wrap justify-center gap-3 w-full">
              {children.map((ch) => (
                <div
                  key={ch.id}
                  className="px-3 py-1.5 text-center bg-white border border-slate-400 rounded-xs min-w-[120px]"
                >
                  <div className="text-[11px] font-bold text-slate-900">{resolveText(ch.title)}</div>
                  {ch.subtitle && <div className="text-[9.5px] text-slate-600">{resolveText(ch.subtitle)}</div>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  if (config.layout === 'pyramid') {
    return (
      <div
        data-testid="word-smartart-pyramid"
        className="w-full py-1.5 flex flex-col items-center gap-1"
        style={{ fontFamily, WebkitTextStroke: '0px' }}
      >
        {nodes.map((node, idx) => {
          const widthPct = Math.min(96, 46 + idx * 18);
          return (
            <div
              key={node.id}
              className="py-1.5 px-3 text-center text-white font-semibold text-[11px] rounded-xs"
              style={{
                width: `${widthPct}%`,
                backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
              }}
            >
              {resolveText(node.title)}
            </div>
          );
        })}
      </div>
    );
  }

  // process / cycle / list horizontal smart diagram
  return (
    <div
      data-testid={`word-smartart-${config.layout}`}
      className="w-full py-1.5 grid gap-2 items-stretch"
      style={{
        gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, nodes.length))}, minmax(0, 1fr))`,
        fontFamily,
        WebkitTextStroke: '0px',
      }}
    >
      {nodes.map((node, idx) => (
        <div
          key={node.id}
          className="relative px-2.5 py-2 border rounded-xs bg-white flex flex-col justify-center text-center"
          style={{ borderColor: accent }}
        >
          <div className="text-[9px] font-mono font-bold uppercase tracking-wider" style={{ color: accent }}>
            {config.layout === 'cycle' ? `Stage ${idx + 1}` : `Step ${idx + 1}`}
          </div>
          <div className="text-[11px] font-bold text-slate-900 leading-tight mt-0.5">
            {resolveText(node.title)}
          </div>
          {node.subtitle && (
            <div className="text-[9.5px] text-slate-600 mt-0.5 leading-tight">
              {resolveText(node.subtitle)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
