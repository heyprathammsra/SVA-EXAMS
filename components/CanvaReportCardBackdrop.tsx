'use client';

import React from 'react';
import type { CanvaVisualLayoutStyle } from '@/lib/report-card-template';

export interface CanvaReportCardBackdropProps {
  layoutStyle?: CanvaVisualLayoutStyle;
  accentColor: string;
  secondaryColor?: string;
  headerHeightPx?: number;
}

export function isDarkBannerLayout(layoutStyle?: CanvaVisualLayoutStyle): boolean {
  return (
    layoutStyle === 'hero-banner' ||
    layoutStyle === 'executive-dark' ||
    layoutStyle === 'stem-tech'
  );
}

/**
 * Shared designer-grade SVG & architectural backdrop rendered cleanly inside
 * BOTH the live A4 Report Card Sheet (WordTemplateReportCardSheet) and every
 * live visual thumbnail in the Template Gallery so thumbnails are 100% WYSIWYG.
 */
export function CanvaReportCardBackdrop({
  layoutStyle,
  accentColor,
  secondaryColor = '#F59E0B',
  headerHeightPx = 122,
}: CanvaReportCardBackdropProps) {
  if (!layoutStyle || layoutStyle === 'classic') return null;

  if (layoutStyle === 'sleek-pill-bar') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Sleek floating top accent bar with duo-tone segment */}
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute top-[10px] left-[22px] right-[22px] h-[5px] rounded-full"
        />
        <div
          style={{ backgroundColor: secondaryColor }}
          className="absolute top-[10px] right-[22px] w-[84px] h-[5px] rounded-r-full"
        />
        {/* Crisp ultra-fine outer studio frame */}
        <div
          style={{ borderColor: `${accentColor}1E` }}
          className="absolute inset-[10px] rounded-[8px] border"
        />
        {/* Subtle bottom accent capsule */}
        <div
          style={{ backgroundColor: `${accentColor}55` }}
          className="absolute bottom-[10px] left-1/2 -translate-x-1/2 w-[110px] h-[3px] rounded-full"
        />
      </div>
    );
  }

  if (layoutStyle === 'minimal-duo-line') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Architectural double-hairline top rule */}
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute top-0 left-0 right-0 h-[4px]"
        />
        <div
          style={{ backgroundColor: `${accentColor}40` }}
          className="absolute top-[7px] left-[22px] right-[22px] h-[1px]"
        />
        {/* Minimalist left margin index tick */}
        <div
          style={{ backgroundColor: secondaryColor }}
          className="absolute top-[26px] left-0 w-[5px] h-[58px] rounded-r-sm"
        />
        {/* Clean bottom hairline */}
        <div
          style={{ backgroundColor: `${accentColor}30` }}
          className="absolute bottom-[10px] left-[22px] right-[22px] h-[1px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'studio-floating-card') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Soft studio top wash */}
        <div
          style={{
            height: `${headerHeightPx + 10}px`,
            background: `linear-gradient(180deg, ${accentColor}0D 0%, transparent 100%)`,
          }}
          className="absolute top-0 left-0 right-0"
        />
        {/* Floating inner card frame with accented top border */}
        <div
          style={{
            borderColor: `${accentColor}26`,
            borderTopColor: accentColor,
            borderTopWidth: '3.5px',
          }}
          className="absolute inset-[11px] rounded-[6px] border"
        />
        {/* Corner micro-accent dot */}
        <div
          style={{ backgroundColor: secondaryColor }}
          className="absolute top-[11px] right-[11px] w-[42px] h-[3.5px] rounded-tr-[6px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'hero-banner') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Full-bleed sleek gradient top banner */}
        <div
          style={{
            height: `${headerHeightPx}px`,
            background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}F2 68%, ${secondaryColor} 150%)`,
          }}
          className="absolute top-0 left-0 right-0"
        />
        {/* Subtle editorial geometric arcs inside banner */}
        <svg
          viewBox="0 0 800 160"
          preserveAspectRatio="none"
          style={{ height: `${headerHeightPx}px` }}
          className="absolute top-0 left-0 w-full"
        >
          <circle cx="755" cy="18" r="88" fill="#FFFFFF" fillOpacity="0.08" />
          <circle cx="685" cy="122" r="52" fill={secondaryColor} fillOpacity="0.18" />
          <rect x="0" y="155" width="800" height="5" fill={secondaryColor} fillOpacity="0.9" />
        </svg>
        {/* Crisp footer accent rule */}
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute bottom-0 left-0 right-0 h-[5px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'diagonal-wave') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Refined smooth architectural curve along top edge */}
        <svg
          viewBox="0 0 800 150"
          preserveAspectRatio="none"
          className="absolute top-0 left-0 w-full h-[120px]"
        >
          <path
            d="M0,0 L800,0 L800,66 C620,112 420,28 210,82 C110,106 42,92 0,78 Z"
            fill={accentColor}
            fillOpacity="0.09"
          />
          <path
            d="M0,0 L800,0 L800,32 C610,72 390,10 190,44 C95,60 35,50 0,40 Z"
            fill={accentColor}
          />
          <path
            d="M0,38 C135,62 375,6 615,52 C700,68 755,56 800,44 L800,50 C748,64 692,74 608,58 C372,14 135,68 0,44 Z"
            fill={secondaryColor}
            fillOpacity="0.88"
          />
        </svg>
        {/* Subtle bottom wave trim */}
        <svg
          viewBox="0 0 800 60"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-[40px]"
        >
          <path
            d="M0,60 L800,60 L800,20 C650,48 480,36 310,50 C175,60 70,52 0,44 Z"
            fill={accentColor}
            fillOpacity="0.08"
          />
        </svg>
      </div>
    );
  }

  if (layoutStyle === 'sidebar-accent') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Sleek full-height left vertical studio band */}
        <div
          style={{
            background: `linear-gradient(180deg, ${accentColor} 0%, ${accentColor}E6 80%, ${secondaryColor} 100%)`,
          }}
          className="absolute top-0 bottom-0 left-0 w-[14px]"
        />
        <div
          style={{ backgroundColor: secondaryColor }}
          className="absolute top-0 bottom-0 left-[14px] w-[3px] opacity-85"
        />
        {/* Clean top-right corner accent line */}
        <div
          style={{ backgroundColor: `${accentColor}18` }}
          className="absolute top-0 left-[17px] right-0 h-[4px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'executive-dark') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Obsidian / Deep Executive Masthead */}
        <div
          style={{
            height: `${headerHeightPx}px`,
            background: `linear-gradient(110deg, #0B1120 0%, ${accentColor} 82%, #1E293B 100%)`,
          }}
          className="absolute top-0 left-0 right-0"
        />
        {/* Crisp accent hairline divider under masthead */}
        <div
          style={{ top: `${headerHeightPx}px`, backgroundColor: secondaryColor }}
          className="absolute left-0 right-0 h-[3.5px]"
        />
        {/* Subtle architectural diagonal lines inside dark masthead */}
        <svg
          viewBox="0 0 800 130"
          preserveAspectRatio="none"
          style={{ height: `${headerHeightPx}px` }}
          className="absolute top-0 left-0 w-full"
        >
          <line x1="610" y1="0" x2="675" y2="130" stroke={secondaryColor} strokeOpacity="0.2" strokeWidth="1.5" />
          <line x1="650" y1="0" x2="715" y2="130" stroke="#FFFFFF" strokeOpacity="0.08" strokeWidth="1" />
        </svg>
        {/* Bottom dark hairline */}
        <div className="absolute bottom-0 left-0 right-0 h-[4px] bg-slate-900" />
      </div>
    );
  }

  if (layoutStyle === 'heritage-gold') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Classic double diploma frame */}
        <div
          style={{ borderColor: accentColor }}
          className="absolute inset-[10px] border-[2.5px]"
        />
        <div
          style={{ borderColor: secondaryColor }}
          className="absolute inset-[15px] border-[1px]"
        />
        {/* 4 Refined Corner Ornaments */}
        <svg viewBox="0 0 800 1120" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
          <path d="M18,48 L18,18 L48,18" fill="none" stroke={accentColor} strokeWidth="3.5" />
          <circle cx="26" cy="26" r="4" fill={secondaryColor} />
          <path d="M752,18 L782,18 L782,48" fill="none" stroke={accentColor} strokeWidth="3.5" />
          <circle cx="774" cy="26" r="4" fill={secondaryColor} />
          <path d="M18,1072 L18,1102 L48,1102" fill="none" stroke={accentColor} strokeWidth="3.5" />
          <circle cx="26" cy="1094" r="4" fill={secondaryColor} />
          <path d="M752,1102 L782,1102 L782,1072" fill="none" stroke={accentColor} strokeWidth="3.5" />
          <circle cx="774" cy="1094" r="4" fill={secondaryColor} />
        </svg>
      </div>
    );
  }

  if (layoutStyle === 'montessori-fun') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Warm playful pastel top band with gentle rounded scallops */}
        <svg
          viewBox="0 0 800 110"
          preserveAspectRatio="none"
          className="absolute top-0 left-0 w-full h-[90px]"
        >
          <rect x="0" y="0" width="800" height="14" fill={accentColor} fillOpacity="0.85" />
          <rect x="0" y="14" width="800" height="4" fill={secondaryColor} fillOpacity="0.9" />
          <circle cx="42" cy="54" r="10" fill={secondaryColor} fillOpacity="0.18" />
          <circle cx="758" cy="50" r="13" fill={accentColor} fillOpacity="0.14" />
        </svg>
        {/* Soft rounded inner border */}
        <div
          style={{ borderColor: `${accentColor}30` }}
          className="absolute inset-[10px] rounded-[10px] border-[1.5px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'editorial-swiss') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        {/* Modernist Swiss top bar */}
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute top-0 left-0 right-0 h-[8px]"
        />
        <div
          style={{ backgroundColor: secondaryColor }}
          className="absolute top-0 right-0 w-[120px] h-[8px]"
        />
        {/* Clean bottom folio rule */}
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute bottom-0 left-6 right-6 h-[2px] opacity-35"
        />
      </div>
    );
  }

  if (layoutStyle === 'ribbon-shield') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute top-0 left-0 right-0 h-[6px]"
        />
        <div
          style={{ backgroundColor: `${accentColor}0C`, borderColor: `${accentColor}26` }}
          className="absolute top-[6px] left-0 right-0 h-[108px] border-b"
        />
        <div
          style={{ backgroundColor: accentColor }}
          className="absolute bottom-0 left-0 right-0 h-[5px]"
        />
      </div>
    );
  }

  if (layoutStyle === 'stem-tech') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
      >
        <div
          style={{
            height: `${headerHeightPx}px`,
            background: `linear-gradient(125deg, #0F172A 0%, ${accentColor} 90%)`,
          }}
          className="absolute top-0 left-0 right-0"
        />
        <svg
          viewBox="0 0 800 140"
          preserveAspectRatio="none"
          style={{ height: `${headerHeightPx}px` }}
          className="absolute top-0 left-0 w-full"
        >
          <defs>
            <pattern id="stem-grid-dots" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.1" fill="#FFFFFF" fillOpacity="0.14" />
            </pattern>
          </defs>
          <rect width="800" height="140" fill="url(#stem-grid-dots)" />
          <rect x="0" y="136" width="800" height="4" fill={secondaryColor} />
        </svg>
      </div>
    );
  }

  return null;
}
