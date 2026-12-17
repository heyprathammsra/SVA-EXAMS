'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { uploadMediaFileToServer } from '@/lib/asset-client';
import { buildHtmlTableFromTsv } from '@/lib/word-overlay-utils';
import { cleanPastedWordHtml, computeWordDocumentStats } from '@/lib/word-paste-cleaner';
import {
  Editor,
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
  TableView,
  updateColumns,
} from '@tiptap/extension-table';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { NodeSelection } from '@tiptap/pm/state';
import Image from '@tiptap/extension-image';
import {
  Color,
  FontFamily,
  FontSize,
  LineHeight,
  TextStyle,
} from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns3,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Merge,
  Move,
  PaintBucket,
  Replace,
  RotateCw,
  Sigma,
  Split,
  Trash2,
  Unlink,
} from 'lucide-react';
import type { WordTextWrapMode } from '@/lib/report-card-template';
import {
  resolveMailMergeRichHtml,
  sanitizeRichHtml,
} from '@/lib/studio-pro-engine';
import {
  hydrateMustacheTokensToChips,
  serializeChipsToMustacheHtml,
} from '@/lib/tiptap-merge-chip';
import {
  clampRowHeightPx,
  computeEqualColumnWidthsPx,
  formatPxWithMm,
  scaleColumnWidthsProportionally,
} from '@/lib/word-table-resize-math';
import {
  computeAutoWrapWidthPx,
  computeDraggedWordImageInAnchor,
  isFloatingWordImageWrap,
  normalizeWordImageWrapMode,
  resolveFloatingAnchorGeometry,
  wrapModeToLegacyAlign,
} from '@/lib/word-image-wrap-drag';
import { SOFT_CELL_SHADING_SWATCHES } from '@/lib/word-modern-themes';
import { MergeTokenNode, WordMergeContext } from './WordMergeChipExtension';

/* ============================================================================
   1. PREMIUM MICROSOFT WORD TABLE VIEW (Side Handles, Corner Resize, Quick +)
   ============================================================================ */

type TableResizeMode = 'e' | 'w' | 'se' | 's';

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function snapTablePercent(rawPct: number, maxBleedPct: number): { pct: number; snapLabel: string } {
  const milestones: Array<{ val: number; label: string }> = [
    { val: 50, label: '50%' },
    { val: 75, label: '75%' },
    { val: 100, label: 'Margin Fit' },
  ];
  if (maxBleedPct > 103) {
    milestones.push({ val: maxBleedPct, label: 'Full Page' });
  }
  for (const m of milestones) {
    if (Math.abs(rawPct - m.val) <= 2.2) {
      return { pct: m.val, snapLabel: m.label };
    }
  }
  return { pct: Math.round(rawPct), snapLabel: '' };
}

class WordTableView extends TableView {
  private view?: EditorView;
  private hudEl: HTMLDivElement;
  private handlesRoot: HTMLDivElement;
  private isDragging = false;

  constructor(
    node: ProseMirrorNode,
    cellMinWidth: number,
    view?: EditorView,
    HTMLAttributes: Record<string, unknown> = {}
  ) {
    super(node, cellMinWidth, view, HTMLAttributes);
    this.view = view;
    this.dom.classList.add('word-table-wrapper');
    this.dom.setAttribute('data-word-table-wrapper', 'true');

    // Create chrome container ignored by ProseMirror & hidden in print
    this.handlesRoot = document.createElement('div');
    this.handlesRoot.className = 'word-table-chrome print:hidden no-print';
    this.handlesRoot.setAttribute('data-editor-chrome', 'true');
    this.handlesRoot.setAttribute('contenteditable', 'false');

    // Live drag measurement HUD
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'word-resize-hud';
    this.hudEl.style.display = 'none';
    this.handlesRoot.appendChild(this.hudEl);

    // Top-left MS Word 4-arrow table selector button
    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'word-table-select-handle';
    selectBtn.title = 'Click to select entire table';
    selectBtn.setAttribute('aria-label', 'Select table');
    selectBtn.innerHTML =
      '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 1v10M1 6h10M4 3l2-2 2 2M4 9l2 2 2-2M3 4L1 6l2 2M9 4l2 2-2 2"/></svg>';
    selectBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.selectWholeTable();
    });
    this.handlesRoot.appendChild(selectBtn);

    // Left side resize rail + grip pill (w)
    this.handlesRoot.appendChild(this.makeResizeHandle('w', 'Drag left edge to resize table width'));
    // Right side resize rail + grip pill (e)
    this.handlesRoot.appendChild(
      this.makeResizeHandle('e', 'Drag right edge to resize table width (pull past margin for full page width)')
    );
    // Bottom resize grip pill (s) for row height / vertical padding
    this.handlesRoot.appendChild(this.makeResizeHandle('s', 'Drag bottom edge to adjust row height'));
    // Classic MS Word bottom-right corner handle (se) for width + height
    this.handlesRoot.appendChild(
      this.makeResizeHandle('se', 'Drag corner to resize table width & row height')
    );

    // Quick +Row button (bottom-left hover affordance)
    const addRowBtn = document.createElement('button');
    addRowBtn.type = 'button';
    addRowBtn.className = 'word-table-quick-add word-table-quick-add-row';
    addRowBtn.title = 'Add row at bottom';
    addRowBtn.setAttribute('aria-label', 'Add row');
    addRowBtn.textContent = '+';
    addRowBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dispatchTableQuickAction('addRow');
    });
    this.handlesRoot.appendChild(addRowBtn);

    // Quick +Col button (top-right hover affordance)
    const addColBtn = document.createElement('button');
    addColBtn.type = 'button';
    addColBtn.className = 'word-table-quick-add word-table-quick-add-col';
    addColBtn.title = 'Add column on right';
    addColBtn.setAttribute('aria-label', 'Add column');
    addColBtn.textContent = '+';
    addColBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dispatchTableQuickAction('addCol');
    });
    this.handlesRoot.appendChild(addColBtn);

    this.dom.appendChild(this.handlesRoot);
    this.attachRowHeightResizeDelegation();
    this.syncVisualAttrs(node);
  }

  private findHoveredRowEdge(e: PointerEvent): { tr: HTMLTableRowElement; rowIdx: number } | null {
    if (!this.view || !this.view.editable || this.isDragging) return null;
    const rows = Array.from(this.table.querySelectorAll('tr'));
    for (let i = 0; i < rows.length; i++) {
      const tr = rows[i];
      const rect = tr.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        Math.abs(e.clientY - rect.bottom) <= 4
      ) {
        return { tr, rowIdx: i };
      }
    }
    return null;
  }

  private attachRowHeightResizeDelegation() {
    this.table.addEventListener('pointermove', (e) => {
      if (this.isDragging) return;
      const hit = this.findHoveredRowEdge(e);
      if (hit) {
        this.table.style.cursor = 'row-resize';
      } else if (this.table.style.cursor === 'row-resize') {
        this.table.style.cursor = '';
      }
    });

    this.table.addEventListener('pointerleave', () => {
      if (!this.isDragging && this.table.style.cursor === 'row-resize') {
        this.table.style.cursor = '';
      }
    });

    this.table.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.isDragging) return;
      const hit = this.findHoveredRowEdge(e);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      this.startRowHeightResize(e, hit.tr, hit.rowIdx);
    });
  }

  private startRowHeightResize(
    e: PointerEvent,
    trEl: HTMLTableRowElement,
    rowIdx: number
  ) {
    if (!this.view || !this.view.editable) return;
    const { scale } = this.getMaxBleedInfo();
    const startY = e.clientY;
    const startHeightPx = Math.max(20, Math.round(trEl.offsetHeight || 32));
    let latestHeight = startHeightPx;

    this.isDragging = true;
    this.dom.setAttribute('data-table-resizing', 'true');
    this.hudEl.style.display = 'inline-flex';
    this.hudEl.textContent = `Row ${rowIdx + 1} · ${formatPxWithMm(latestHeight)}`;

    const onMove = (ev: PointerEvent) => {
      const dyUnscaled = (ev.clientY - startY) / scale;
      latestHeight = clampRowHeightPx(startHeightPx + dyUnscaled);
      trEl.style.height = `${latestHeight}px`;
      this.hudEl.textContent = `Row ${rowIdx + 1} · ${formatPxWithMm(latestHeight)}`;
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.isDragging = false;
      this.table.style.cursor = '';
      this.dom.removeAttribute('data-table-resizing');
      this.hudEl.style.display = 'none';
      this.commitRowHeightToDoc(rowIdx, latestHeight);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  private commitRowHeightToDoc(rowIdx: number, heightPx: number) {
    if (!this.view) return;
    const tablePos = this.getTableNodePos();
    if (tablePos === null) return;
    const tableNode = this.view.state.doc.nodeAt(tablePos);
    if (!tableNode || tableNode.type.name !== 'table') return;
    if (rowIdx < 0 || rowIdx >= tableNode.childCount) return;

    let offset = tablePos + 1;
    for (let r = 0; r < rowIdx; r++) {
      offset += tableNode.child(r).nodeSize;
    }
    const rowNode = tableNode.child(rowIdx);
    if (!rowNode || rowNode.type.name !== 'tableRow') return;

    const tr = this.view.state.tr.setNodeMarkup(offset, undefined, {
      ...rowNode.attrs,
      rowHeightPx: heightPx,
    });
    this.view.dispatch(tr);
  }

  private getTableNodePos(): number | null {
    if (!this.view) return null;
    try {
      const insidePos = this.view.posAtDOM(this.table, 0);
      const $pos = this.view.state.doc.resolve(insidePos);
      for (let d = $pos.depth; d >= 0; d--) {
        if ($pos.node(d).type.name === 'table') {
          return $pos.before(d);
        }
      }
      // Fallback: check node directly at pos - 1 or pos
      const direct = this.view.state.doc.nodeAt(insidePos);
      if (direct && direct.type.name === 'table') return insidePos;
      if (insidePos > 0) {
        const prev = this.view.state.doc.nodeAt(insidePos - 1);
        if (prev && prev.type.name === 'table') return insidePos - 1;
      }
    } catch {
      return null;
    }
    return null;
  }

  private selectWholeTable() {
    if (!this.view) return;
    const pos = this.getTableNodePos();
    if (pos === null) return;
    try {
      const tr = this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos));
      this.view.dispatch(tr);
      this.view.focus();
    } catch {
      // Fallback: place cursor inside first cell
      const tr = this.view.state.tr;
      this.view.dispatch(tr);
      this.view.focus();
    }
  }

  private dispatchTableQuickAction(kind: 'addRow' | 'addCol') {
    if (!this.view) return;
    const pos = this.getTableNodePos();
    if (pos === null) return;
    const event = new CustomEvent('word-table-quick-action', {
      bubbles: true,
      detail: { kind, tablePos: pos },
    });
    this.dom.dispatchEvent(event);
  }

  private makeResizeHandle(mode: TableResizeMode, title: string): HTMLDivElement {
    const handle = document.createElement('div');
    handle.className = `word-table-handle word-table-handle-${mode}`;
    handle.setAttribute('data-table-resize-handle', mode);
    handle.title = title;

    const pill = document.createElement('span');
    pill.className = 'word-table-handle-grip';
    handle.appendChild(pill);

    handle.addEventListener('pointerdown', (e) => this.startResize(e, mode));
    return handle;
  }

  private getMaxBleedInfo(): { printableWidth: number; maxBleedPct: number; scale: number } {
    const pm = this.dom.closest('.ProseMirror') as HTMLElement | null;
    const sheet = this.dom.closest('.a4-report-card-sheet') as HTMLElement | null;
    const pmOffsetW = pm?.offsetWidth || 640;
    const pmRectW = pm?.getBoundingClientRect().width || pmOffsetW;
    const scale = pmOffsetW > 0 ? pmRectW / pmOffsetW : 1;
    const sheetOffsetW = sheet?.offsetWidth || pmOffsetW;
    const maxBleedPct = Math.max(100, Math.min(130, Math.round((sheetOffsetW / Math.max(200, pmOffsetW)) * 100)));
    return { printableWidth: pmOffsetW, maxBleedPct, scale: Math.max(0.25, scale) };
  }

  private startResize(e: PointerEvent, mode: TableResizeMode) {
    if (e.button !== 0) return;
    if (this.view && !this.view.editable) return;
    e.preventDefault();
    e.stopPropagation();

    const { printableWidth, maxBleedPct, scale } = this.getMaxBleedInfo();
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidthPx = this.dom.offsetWidth || printableWidth;
    const startWidthPct =
      typeof this.node.attrs.tableWidthPct === 'number'
        ? this.node.attrs.tableWidthPct
        : Math.round((startWidthPx / Math.max(120, printableWidth)) * 100);
    const startPadY =
      typeof this.node.attrs.cellPaddingY === 'number' ? this.node.attrs.cellPaddingY : 6;
    const tableAlign = (this.node.attrs.tableAlign as 'left' | 'center' | 'right') || 'left';

    this.isDragging = true;
    this.dom.setAttribute('data-table-resizing', 'true');
    this.hudEl.style.display = 'inline-flex';

    let latestPct = startWidthPct;
    let latestPadY = startPadY;

    const applyPreview = (pct: number, padY: number, snapLabel: string) => {
      this.applyWidthStyle(pct, tableAlign);
      this.table.style.setProperty('--word-cell-pad-y', `${padY}px`);
      const estPx = Math.round((printableWidth * pct) / 100);
      const parts = [];
      if (mode !== 's') {
        parts.push(snapLabel ? `${pct}% · ${snapLabel} (${estPx}px)` : `${pct}% (${estPx}px)`);
      }
      if (mode === 's' || mode === 'se') {
        parts.push(`Row Pad ${padY}px`);
      }
      this.hudEl.textContent = parts.join(' · ');
    };

    applyPreview(latestPct, latestPadY, '');

    const onMove = (ev: PointerEvent) => {
      const dxUnscaled = (ev.clientX - startX) / scale;
      const dyUnscaled = (ev.clientY - startY) / scale;

      let nextPct = startWidthPct;
      let snapLabel = '';
      if (mode === 'e' || mode === 'se') {
        const factor = tableAlign === 'center' ? 2 : 1;
        const targetPx = startWidthPx + dxUnscaled * factor;
        const rawPct = clampNum((targetPx / Math.max(120, printableWidth)) * 100, 25, maxBleedPct);
        const snapped = snapTablePercent(rawPct, maxBleedPct);
        nextPct = snapped.pct;
        snapLabel = snapped.snapLabel;
      } else if (mode === 'w') {
        const factor = tableAlign === 'center' ? 2 : 1;
        const targetPx = startWidthPx - dxUnscaled * factor;
        const rawPct = clampNum((targetPx / Math.max(120, printableWidth)) * 100, 25, maxBleedPct);
        const snapped = snapTablePercent(rawPct, maxBleedPct);
        nextPct = snapped.pct;
        snapLabel = snapped.snapLabel;
      }

      let nextPadY = startPadY;
      if (mode === 's' || mode === 'se') {
        nextPadY = clampNum(Math.round(startPadY + dyUnscaled / 4), 3, 24);
      }

      latestPct = nextPct;
      latestPadY = nextPadY;
      applyPreview(latestPct, latestPadY, snapLabel);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.isDragging = false;
      this.dom.removeAttribute('data-table-resizing');
      this.hudEl.style.display = 'none';

      this.commitResizeToDoc(
        latestPct,
        latestPadY,
        mode !== 's',
        startWidthPct > 0 ? latestPct / startWidthPct : 1
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  private commitResizeToDoc(
    nextPct: number,
    nextPadY: number,
    widthChanged: boolean,
    widthRatio: number
  ) {
    if (!this.view) return;
    const tablePos = this.getTableNodePos();
    if (tablePos === null) return;
    const currentNode = this.view.state.doc.nodeAt(tablePos);
    if (!currentNode || currentNode.type.name !== 'table') return;

    const tr = this.view.state.tr;
    tr.setNodeMarkup(tablePos, undefined, {
      ...currentNode.attrs,
      tableWidthPct: nextPct,
      cellPaddingY: nextPadY,
    });

    // Proportionally scale tuned column widths instead of wiping them out
    if (widthChanged && Math.abs(widthRatio - 1) > 0.005) {
      currentNode.descendants((child, relPos) => {
        if (
          (child.type.name === 'tableCell' || child.type.name === 'tableHeader') &&
          Array.isArray(child.attrs.colwidth) &&
          child.attrs.colwidth.length > 0
        ) {
          tr.setNodeMarkup(tablePos + 1 + relPos, undefined, {
            ...child.attrs,
            colwidth: scaleColumnWidthsProportionally(child.attrs.colwidth, widthRatio),
          });
        }
      });
    }

    this.view.dispatch(tr);
  }

  private applyWidthStyle(pct: number, align: 'left' | 'center' | 'right') {
    const safePct = clampNum(pct, 25, 130);
    this.dom.style.width = `${safePct}%`;
    if (safePct > 100) {
      // Bleed symmetrically across left & right margins like MS Word full-page tables
      const overflowHalf = (safePct - 100) / 2;
      this.dom.style.marginLeft = `-${overflowHalf}%`;
      this.dom.style.marginRight = `-${overflowHalf}%`;
    } else if (align === 'center') {
      this.dom.style.marginLeft = 'auto';
      this.dom.style.marginRight = 'auto';
    } else if (align === 'right') {
      this.dom.style.marginLeft = 'auto';
      this.dom.style.marginRight = '0';
    } else {
      this.dom.style.marginLeft = '0';
      this.dom.style.marginRight = 'auto';
    }
    this.table.style.width = '100%';
    this.table.style.minWidth = '0';
  }

  private syncVisualAttrs(node: ProseMirrorNode) {
    const borderStyle = (node.attrs.borderStyle as string) || 'single';
    if (borderStyle && borderStyle !== 'single') {
      this.table.setAttribute('data-border-style', borderStyle);
    } else {
      this.table.removeAttribute('data-border-style');
    }

    if (node.attrs.stripedRows) {
      this.table.setAttribute('data-striped', 'true');
    } else {
      this.table.removeAttribute('data-striped');
    }

    const padY = typeof node.attrs.cellPaddingY === 'number' ? node.attrs.cellPaddingY : null;
    if (padY !== null) {
      this.table.style.setProperty('--word-cell-pad-y', `${padY}px`);
    } else {
      this.table.style.removeProperty('--word-cell-pad-y');
    }

    const align = (node.attrs.tableAlign as 'left' | 'center' | 'right') || 'left';
    const widthPct = typeof node.attrs.tableWidthPct === 'number' ? node.attrs.tableWidthPct : 100;

    if (!this.isDragging) {
      this.applyWidthStyle(widthPct, align);
    }
  }

  override update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    updateColumns(node, this.colgroup, this.table, this.cellMinWidth);
    this.syncVisualAttrs(node);
    return true;
  }
}

/** Extended Table supporting MS Word border presets, side-handle width, alignment, striped rows & row padding */
const WordTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderStyle: {
        default: 'single',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-border-style') || 'single',
        renderHTML: (attributes: { borderStyle?: string }) => {
          if (!attributes.borderStyle || attributes.borderStyle === 'single') return {};
          return { 'data-border-style': attributes.borderStyle };
        },
      },
      tableWidthPct: {
        default: 100,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-table-width');
          const n = raw ? Number(raw) : NaN;
          return Number.isFinite(n) && n >= 25 && n <= 130 ? n : 100;
        },
        renderHTML: (attributes: { tableWidthPct?: number }) => {
          const pct = typeof attributes.tableWidthPct === 'number' ? attributes.tableWidthPct : 100;
          if (pct === 100) return {};
          const overflowStyle =
            pct > 100
              ? `width: ${pct}%; margin-left: -${(pct - 100) / 2}%; margin-right: -${(pct - 100) / 2}%;`
              : `width: ${pct}%;`;
          return {
            'data-table-width': String(pct),
            style: overflowStyle,
          };
        },
      },
      tableAlign: {
        default: 'left',
        parseHTML: (element: HTMLElement) =>
          (element.getAttribute('data-table-align') as 'left' | 'center' | 'right') || 'left',
        renderHTML: (attributes: { tableAlign?: string }) => {
          if (!attributes.tableAlign || attributes.tableAlign === 'left') return {};
          return { 'data-table-align': attributes.tableAlign };
        },
      },
      cellPaddingY: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-cell-pad-y');
          const n = raw ? Number(raw) : NaN;
          return Number.isFinite(n) && n >= 2 && n <= 32 ? n : null;
        },
        renderHTML: (attributes: { cellPaddingY?: number | null }) => {
          if (typeof attributes.cellPaddingY !== 'number') return {};
          return {
            'data-cell-pad-y': String(attributes.cellPaddingY),
            style: `--word-cell-pad-y: ${attributes.cellPaddingY}px;`,
          };
        },
      },
      stripedRows: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-striped') === 'true',
        renderHTML: (attributes: { stripedRows?: boolean }) => {
          if (!attributes.stripedRows) return {};
          return { 'data-striped': 'true' };
        },
      },
    };
  },
});

/** Extended TableRow supporting per-row drag-resized heights (rowHeightPx) */
const WordTableRow = TableRow.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      rowHeightPx: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const attrRaw = element.getAttribute('data-row-height');
          const styleRaw = element.style.height ? parseFloat(element.style.height) : NaN;
          const n = attrRaw ? Number(attrRaw) : styleRaw;
          return Number.isFinite(n) && n >= 20 && n <= 280 ? Math.round(n) : null;
        },
        renderHTML: (attributes: { rowHeightPx?: number | null }) => {
          if (typeof attributes.rowHeightPx !== 'number') return {};
          const clamped = clampRowHeightPx(attributes.rowHeightPx);
          return {
            'data-row-height': String(clamped),
            style: `height: ${clamped}px;`,
          };
        },
      },
    };
  },
});

/** Extended TableCell supporting MS Word per-cell shading colors & vertical alignment */
const WordTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      backgroundColor: {
        default: null,
        parseHTML: (element: HTMLElement) => element.style.backgroundColor || null,
        renderHTML: (attributes: { backgroundColor?: string | null }) => {
          if (!attributes.backgroundColor) return {};
          return {
            style: `background-color: ${attributes.backgroundColor}`,
          };
        },
      },
      verticalAlign: {
        default: null,
        parseHTML: (element: HTMLElement) => element.style.verticalAlign || null,
        renderHTML: (attributes: { verticalAlign?: string | null }) => {
          if (!attributes.verticalAlign) return {};
          return {
            style: `vertical-align: ${attributes.verticalAlign}`,
          };
        },
      },
    };
  },
});

/** Extended TableHeader supporting MS Word per-cell shading colors & vertical alignment */
const WordTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      backgroundColor: {
        default: null,
        parseHTML: (element: HTMLElement) => element.style.backgroundColor || null,
        renderHTML: (attributes: { backgroundColor?: string | null }) => {
          if (!attributes.backgroundColor) return {};
          return {
            style: `background-color: ${attributes.backgroundColor}`,
          };
        },
      },
      verticalAlign: {
        default: null,
        parseHTML: (element: HTMLElement) => element.style.verticalAlign || null,
        renderHTML: (attributes: { verticalAlign?: string | null }) => {
          if (!attributes.verticalAlign) return {};
          return {
            style: `vertical-align: ${attributes.verticalAlign}`,
          };
        },
      },
    };
  },
});

/* ============================================================================
   2. PREMIUM MICROSOFT WORD IMAGE NODE VIEW (8 Handles, Scale-Aware, Full Width)
   ============================================================================ */

type ImageHandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function WordImageNodeView({
  node,
  selected,
  editor,
  getPos,
  updateAttributes,
}: NodeViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [liveDims, setLiveDims] = useState<{
    width: number;
    height: number | null;
    pct: number;
    snapLabel: string;
  } | null>(null);
  const [livePos, setLivePos] = useState<{
    posX: number;
    posY: number;
    pageX: number;
    pageY: number;
    snapLabel: string;
    snappedCenterX: boolean;
    targetWrap: WordTextWrapMode;
  } | null>(null);

  const src = (node.attrs.src as string) || '';
  const alt = (node.attrs.alt as string) || 'Inserted image';
  const title = (node.attrs.title as string) || undefined;
  const attrWidth = typeof node.attrs.width === 'number' ? node.attrs.width : null;
  const attrHeight = typeof node.attrs.height === 'number' ? node.attrs.height : null;
  const wrapMode = normalizeWordImageWrapMode(
    node.attrs.wrapMode as string | undefined,
    node.attrs.align as string | undefined
  );
  const align = wrapModeToLegacyAlign(wrapMode);
  const attrPosX = typeof node.attrs.posX === 'number' && Number.isFinite(node.attrs.posX) ? node.attrs.posX : null;
  const attrPosY = typeof node.attrs.posY === 'number' && Number.isFinite(node.attrs.posY) ? node.attrs.posY : null;
  const rotateDeg = Number(node.attrs.rotateDeg || 0) % 360;
  const cropPreset = (node.attrs.cropPreset as string) || 'none';
  const shadowPreset = (node.attrs.shadowPreset as string) || 'none';
  const isEditable = editor.isEditable;

  const effectiveWrapMode: WordTextWrapMode = livePos ? livePos.targetWrap : wrapMode;
  const isFloating = isFloatingWordImageWrap(effectiveWrapMode);
  const isBehindText = effectiveWrapMode === 'behind-text';
  const displayPosX = livePos ? livePos.posX : (attrPosX ?? 24);
  const displayPosY = livePos ? livePos.posY : (attrPosY ?? 24);
  const displayWidth = liveDims?.width ?? attrWidth;
  const displayHeight = liveDims ? liveDims.height : attrHeight;

  const selectThisImage = useCallback(() => {
    if (!isEditable) return;
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos === 'number') {
      editor.chain().focus().setNodeSelection(pos).run();
    }
  }, [editor, getPos, isEditable]);

  const startMove = (e: React.PointerEvent, thresholdPx: number) => {
    if (!isEditable || e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-image-resize-handle]')) return;
    e.preventDefault();
    e.stopPropagation();
    selectThisImage();

    const containerEl = containerRef.current;
    const imgEl = imgRef.current;
    if (!containerEl || !imgEl) return;

    const pmEl = containerEl.closest('.ProseMirror') as HTMLElement | null;
    if (!pmEl) return;

    const wrapperEl =
      (containerEl.closest('[data-word-image-wrapper="true"]') as HTMLElement | null) ||
      containerEl;
    const pmOffsetW = pmEl.offsetWidth || 640;
    const pmOffsetH = pmEl.offsetHeight || 760;
    const anchorGeo = resolveFloatingAnchorGeometry(wrapperEl, pmEl);
    const scale = anchorGeo.scale;

    const cRect = containerEl.getBoundingClientRect();
    const renderedImgW = Math.round(imgEl.offsetWidth || attrWidth || cRect.width / scale || 180);
    const renderedImgH = Math.round(imgEl.offsetHeight || attrHeight || cRect.height / scale || 120);

    const startX =
      isFloatingWordImageWrap(wrapMode) && attrPosX !== null
        ? attrPosX
        : anchorGeo.initialPosX;
    const startY =
      isFloatingWordImageWrap(wrapMode) && attrPosY !== null
        ? attrPosY
        : anchorGeo.initialPosY;

    const pointerStartX = e.clientX;
    const pointerStartY = e.clientY;
    const targetWrap: WordTextWrapMode =
      wrapMode === 'behind-text' ? 'behind-text' : 'in-front-of-text';

    let hasStarted = thresholdPx === 0;
    let latestPos: {
      posX: number;
      posY: number;
      pageX: number;
      pageY: number;
      snapLabel: string;
      snappedCenterX: boolean;
    } | null = null;

    if (hasStarted) {
      latestPos = {
        posX: startX,
        posY: startY,
        pageX: Math.round(startX + anchorGeo.anchorOffsetX),
        pageY: Math.round(startY + anchorGeo.anchorOffsetY),
        snapLabel: '',
        snappedCenterX: false,
      };
      setLivePos({ ...latestPos, targetWrap });
    }

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - pointerStartX;
      const dyPx = ev.clientY - pointerStartY;
      if (!hasStarted) {
        if (Math.hypot(dxPx, dyPx) < thresholdPx) return;
        hasStarted = true;
      }
      const next = computeDraggedWordImageInAnchor({
        startX,
        startY,
        anchorOffsetX: anchorGeo.anchorOffsetX,
        anchorOffsetY: anchorGeo.anchorOffsetY,
        dxPx,
        dyPx,
        scale,
        imgWidth: renderedImgW,
        imgHeight: renderedImgH,
        containerWidth: pmOffsetW,
        containerHeight: pmOffsetH,
      });
      latestPos = next;
      setLivePos({ ...next, targetWrap });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setLivePos(null);
      if (hasStarted && latestPos) {
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        updateAttributes({
          wrapMode: targetWrap,
          align: wrapModeToLegacyAlign(targetWrap),
          posX: latestPos.posX,
          posY: latestPos.posY,
          ...(attrWidth ? {} : { width: renderedImgW }),
        });
        if (typeof pos === 'number') {
          requestAnimationFrame(() => {
            if (!editor.isDestroyed) {
              editor.chain().focus().setNodeSelection(pos).run();
            }
          });
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResize = (e: React.PointerEvent, dir: ImageHandleDir) => {
    if (!isEditable || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    selectThisImage();

    const imgEl = imgRef.current;
    const containerEl = containerRef.current;
    if (!imgEl || !containerEl) return;

    const pmEl = containerEl.closest('.ProseMirror') as HTMLElement | null;
    const sheetEl = containerEl.closest('.a4-report-card-sheet') as HTMLElement | null;
    const pmOffsetW = pmEl?.offsetWidth || 640;
    const pmRectW = pmEl?.getBoundingClientRect().width || pmOffsetW;
    const scale = Math.max(0.25, pmRectW / Math.max(1, pmOffsetW));
    const maxWidthPx = Math.max(pmOffsetW, sheetEl?.offsetWidth || pmOffsetW);

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = imgEl.offsetWidth || attrWidth || 240;
    const startH = imgEl.offsetHeight || attrHeight || 160;
    const aspect = startW > 0 && startH > 0 ? startW / startH : 1.5;

    const isEast = dir === 'e' || dir === 'ne' || dir === 'se';
    const isSouth = dir === 's' || dir === 'se' || dir === 'sw';
    const isHorizontalSide = dir === 'e' || dir === 'w';
    const isVerticalSide = dir === 'n' || dir === 's';

    let finalW = Math.round(startW);
    let finalH: number | null = attrHeight;

    const snapWidth = (rawW: number): { w: number; snapLabel: string } => {
      const snaps = [
        { w: Math.round(pmOffsetW * 0.25), label: '25%' },
        { w: Math.round(pmOffsetW * 0.5), label: '50%' },
        { w: Math.round(pmOffsetW * 0.75), label: '75%' },
        { w: Math.round(pmOffsetW), label: '100% Width' },
      ];
      for (const s of snaps) {
        if (Math.abs(rawW - s.w) <= 8) {
          return { w: s.w, snapLabel: s.label };
        }
      }
      return { w: Math.round(rawW), snapLabel: '' };
    };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      const centerFactor = effectiveWrapMode === 'top-bottom' && (isHorizontalSide || (!isHorizontalSide && !isVerticalSide)) ? 2 : 1;

      if (isHorizontalSide) {
        const rawW = clampNum(
          startW + (isEast ? dx : -dx) * centerFactor,
          48,
          maxWidthPx
        );
        const { w, snapLabel } = snapWidth(rawW);
        finalW = w;
        finalH = ev.altKey ? Math.round(startH) : null;
        setLiveDims({
          width: finalW,
          height: finalH,
          pct: Math.round((finalW / Math.max(1, pmOffsetW)) * 100),
          snapLabel,
        });
      } else if (isVerticalSide) {
        const rawH = clampNum(startH + (isSouth ? dy : -dy), 36, 900);
        if (ev.shiftKey) {
          const nextW = clampNum(Math.round(rawH * aspect), 48, maxWidthPx);
          finalW = nextW;
          finalH = null;
        } else {
          finalW = Math.round(startW);
          finalH = Math.round(rawH);
        }
        setLiveDims({
          width: finalW,
          height: finalH,
          pct: Math.round((finalW / Math.max(1, pmOffsetW)) * 100),
          snapLabel: finalH ? 'Free Height' : '',
        });
      } else {
        const deltaW = (isEast ? dx : -dx) * centerFactor;
        const deltaH = isSouth ? dy : -dy;
        const primaryW =
          Math.abs(deltaW) >= Math.abs(deltaH * aspect)
            ? startW + deltaW
            : (startH + deltaH) * aspect;
        const rawW = clampNum(primaryW, 48, maxWidthPx);
        const { w, snapLabel } = snapWidth(rawW);
        finalW = w;
        if (ev.shiftKey) {
          finalH = clampNum(Math.round(startH + deltaH), 36, 900);
        } else {
          finalH = null;
        }
        setLiveDims({
          width: finalW,
          height: finalH,
          pct: Math.round((finalW / Math.max(1, pmOffsetW)) * 100),
          snapLabel,
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setLiveDims(null);
      const pos = typeof getPos === 'function' ? getPos() : undefined;
      updateAttributes({
        width: finalW,
        height: finalH,
      });
      if (typeof pos === 'number') {
        requestAnimationFrame(() => {
          if (!editor.isDestroyed) {
            editor.chain().focus().setNodeSelection(pos).run();
          }
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const wrapperStyle: React.CSSProperties = isFloating
    ? {
        position: 'absolute',
        left: `${displayPosX}px`,
        top: `${displayPosY}px`,
        margin: 0,
        maxWidth: 'none',
        // Important: leave zIndex unset for behind-text so NodeViewWrapper creates NO stacking
        // context — img renders at zIndex -1 behind text while handles render at zIndex 35 above text!
        ...(isBehindText ? { pointerEvents: 'none' } : { zIndex: 25 }),
      }
    : effectiveWrapMode === 'square-left'
    ? {
        float: 'left',
        display: 'inline-block',
        margin: '4px 16px 8px 0',
        maxWidth: '100%',
      }
    : effectiveWrapMode === 'square-right'
    ? {
        float: 'right',
        display: 'inline-block',
        margin: '4px 0 8px 16px',
        maxWidth: '100%',
      }
    : effectiveWrapMode === 'top-bottom'
    ? {
        display: 'block',
        clear: 'both',
        margin: '10px auto',
        width: 'fit-content',
        maxWidth: '100%',
      }
    : {
        display: 'inline-block',
        verticalAlign: 'middle',
        margin: '2px 4px',
        maxWidth: '100%',
      };

  const handles: Array<{
    dir: ImageHandleDir;
    posClass: string;
    gripClass: string;
    title: string;
  }> = [
    {
      dir: 'nw',
      posClass: '-top-2.5 -left-2.5 w-5 h-5 cursor-nwse-resize',
      gripClass: 'w-2.5 h-2.5 rounded-full',
      title: 'Drag corner to scale proportionally',
    },
    {
      dir: 'ne',
      posClass: '-top-2.5 -right-2.5 w-5 h-5 cursor-nesw-resize',
      gripClass: 'w-2.5 h-2.5 rounded-full',
      title: 'Drag corner to scale proportionally',
    },
    {
      dir: 'sw',
      posClass: '-bottom-2.5 -left-2.5 w-5 h-5 cursor-nesw-resize',
      gripClass: 'w-2.5 h-2.5 rounded-full',
      title: 'Drag corner to scale proportionally',
    },
    {
      dir: 'se',
      posClass: '-bottom-2.5 -right-2.5 w-5 h-5 cursor-nwse-resize',
      gripClass: 'w-2.5 h-2.5 rounded-full',
      title: 'Drag corner to scale proportionally',
    },
    {
      dir: 'w',
      posClass: 'top-1/2 -translate-y-1/2 -left-2.5 w-5 h-11 cursor-ew-resize',
      gripClass: 'w-1.5 h-7 rounded-full',
      title: 'Drag left side handle to resize width (snaps to 25% / 50% / 75% / 100%)',
    },
    {
      dir: 'e',
      posClass: 'top-1/2 -translate-y-1/2 -right-2.5 w-5 h-11 cursor-ew-resize',
      gripClass: 'w-1.5 h-7 rounded-full',
      title: 'Drag right side handle to resize width (snaps to 25% / 50% / 75% / 100%)',
    },
    {
      dir: 'n',
      posClass: '-top-2.5 left-1/2 -translate-x-1/2 w-11 h-5 cursor-ns-resize',
      gripClass: 'w-7 h-1.5 rounded-full',
      title: 'Drag top side handle to adjust height',
    },
    {
      dir: 's',
      posClass: '-bottom-2.5 left-1/2 -translate-x-1/2 w-11 h-5 cursor-ns-resize',
      gripClass: 'w-7 h-1.5 rounded-full',
      title: 'Drag bottom side handle to adjust height',
    },
  ];

  return (
    <NodeViewWrapper
      as="span"
      draggable={false}
      onDragStart={(e: React.DragEvent) => e.preventDefault()}
      className="word-image-node-wrapper"
      data-word-image-wrapper="true"
      data-wrap={effectiveWrapMode}
      data-align={align}
      data-selected={selected ? 'true' : undefined}
      style={wrapperStyle}
    >
      <div
        ref={containerRef}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => startMove(e, 5)}
        onClick={(e) => {
          e.stopPropagation();
          selectThisImage();
        }}
        className={`group/img relative inline-block select-none touch-none rounded-[2px] transition-shadow ${
          isFloating ? '' : 'max-w-full'
        } ${
          isEditable ? 'cursor-grab active:cursor-grabbing' : ''
        } ${
          (selected || livePos) && isEditable
            ? isBehindText
              ? 'ring-2 ring-dashed ring-[#185ABD] ring-offset-1'
              : 'ring-2 ring-[#185ABD] ring-offset-1 shadow-sm'
            : isEditable
            ? 'hover:ring-1 hover:ring-[#185ABD]/55'
            : ''
        }`}
        style={{
          width: displayWidth ? `${displayWidth}px` : undefined,
          maxWidth: isFloating ? 'none' : '100%',
          pointerEvents: isBehindText && !selected && !livePos && !liveDims ? 'none' : 'auto',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          title={title}
          draggable={false}
          data-wrap={effectiveWrapMode !== 'inline' ? effectiveWrapMode : undefined}
          data-align={align !== 'inline' ? align : undefined}
          data-rotate={rotateDeg || undefined}
          data-crop={cropPreset !== 'none' ? cropPreset : undefined}
          data-shadow={shadowPreset !== 'none' ? shadowPreset : undefined}
          className="block max-w-full rounded-[2px] pointer-events-none select-none"
          style={{
            width: displayWidth ? '100%' : undefined,
            height: displayHeight ? `${displayHeight}px` : 'auto',
            objectFit: displayHeight && cropPreset === 'none' ? 'cover' : undefined,
            ...(isBehindText ? { position: 'relative', zIndex: -1 } : {}),
          }}
        />

        {/* Drag-to-Move Handle Badge (always clickable even when Behind Text so users never lose an image!) */}
        {isEditable && (selected || isBehindText || livePos) && (
          <button
            type="button"
            data-editor-chrome="true"
            data-testid="word-image-drag-handle"
            title="Drag to move image freely anywhere on page"
            onPointerDown={(e) => startMove(e, 0)}
            onClick={(e) => {
              e.stopPropagation();
              selectThisImage();
            }}
            style={{ pointerEvents: 'auto' }}
            className={`print:hidden no-print absolute -top-6 left-0 z-35 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shadow-sm cursor-grab active:cursor-grabbing whitespace-nowrap transition-opacity ${
              selected || livePos
                ? 'bg-[#185ABD] text-white opacity-100'
                : 'bg-slate-800/80 text-white opacity-75 hover:opacity-100'
            }`}
          >
            <Move className="w-2.5 h-2.5" />
            <span>{isBehindText ? 'Behind · Drag' : 'Drag'}</span>
          </button>
        )}

        {/* Live Size HUD during resize */}
        {liveDims && (
          <div
            data-editor-chrome="true"
            className="print:hidden no-print pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-[10px] font-mono font-medium tabular-nums px-2 py-0.5 rounded-md shadow-md whitespace-nowrap"
          >
            {liveDims.width}
            {liveDims.height ? ` × ${liveDims.height}` : ''} px · {liveDims.pct}%
            {liveDims.snapLabel ? ` · ${liveDims.snapLabel}` : ''}
          </div>
        )}

        {/* Live Position HUD during drag */}
        {livePos && (
          <div
            data-editor-chrome="true"
            data-testid="word-image-drag-hud"
            className="print:hidden no-print pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-[10px] font-mono font-medium tabular-nums px-2 py-0.5 rounded-md shadow-md whitespace-nowrap"
          >
            X: {livePos.pageX}px · Y: {livePos.pageY}px
            {livePos.snapLabel ? ` · ${livePos.snapLabel}` : ''}
          </div>
        )}

        {/* 8 Interactive Microsoft Word Resize Handles (4 Corners + 4 Side Pills) */}
        {isEditable &&
          handles.map((h) => (
            <div
              key={h.dir}
              data-editor-chrome="true"
              data-image-resize-handle={h.dir}
              title={h.title}
              onPointerDown={(e) => startResize(e, h.dir)}
              style={{ pointerEvents: selected || liveDims ? 'auto' : undefined }}
              className={`print:hidden no-print absolute ${h.posClass} z-35 flex items-center justify-center transition-opacity duration-100 ${
                selected || liveDims
                  ? 'opacity-100'
                  : 'opacity-0 group-hover/img:opacity-100'
              }`}
            >
              <span
                className={`${h.gripClass} bg-white border-2 border-[#185ABD] shadow-[0_1px_3px_rgba(15,23,42,0.28)] transition-colors hover:bg-[#185ABD]`}
              />
            </div>
          ))}
      </div>
    </NodeViewWrapper>
  );
}

/** Extended Image with full 8-handle React NodeView, Free Drag, 6-Mode Wrap/Float, Rotation, Crop Frame, & Drop Shadow */
const WordImage = Image.extend({
  draggable: false,
  addAttributes() {
    return {
      ...this.parent?.(),
      wrapMode: {
        default: 'inline',
        parseHTML: (element: HTMLElement) =>
          normalizeWordImageWrapMode(
            element.getAttribute('data-wrap'),
            element.getAttribute('data-align')
          ),
        renderHTML: (attributes: { wrapMode?: string; posX?: number | null; posY?: number | null }) => {
          const mode = normalizeWordImageWrapMode(attributes.wrapMode, undefined);
          if (mode === 'inline') return {};
          if (mode === 'in-front-of-text' || mode === 'behind-text') {
            const x = typeof attributes.posX === 'number' && Number.isFinite(attributes.posX) ? Math.round(attributes.posX) : 24;
            const y = typeof attributes.posY === 'number' && Number.isFinite(attributes.posY) ? Math.round(attributes.posY) : 24;
            return {
              'data-wrap': mode,
              style: `position:absolute;left:${x}px;top:${y}px;z-index:${mode === 'behind-text' ? -1 : 25};`,
            };
          }
          return { 'data-wrap': mode };
        },
      },
      posX: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-pos-x');
          if (raw === null || raw === '') return null;
          const n = Number(raw);
          return Number.isFinite(n) ? Math.round(n) : null;
        },
        renderHTML: (attributes: { posX?: number | null; wrapMode?: string }) => {
          if (!isFloatingWordImageWrap(normalizeWordImageWrapMode(attributes.wrapMode, undefined))) {
            return {};
          }
          if (typeof attributes.posX !== 'number' || !Number.isFinite(attributes.posX)) return {};
          return { 'data-pos-x': String(Math.round(attributes.posX)) };
        },
      },
      posY: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-pos-y');
          if (raw === null || raw === '') return null;
          const n = Number(raw);
          return Number.isFinite(n) ? Math.round(n) : null;
        },
        renderHTML: (attributes: { posY?: number | null; wrapMode?: string }) => {
          if (!isFloatingWordImageWrap(normalizeWordImageWrapMode(attributes.wrapMode, undefined))) {
            return {};
          }
          if (typeof attributes.posY !== 'number' || !Number.isFinite(attributes.posY)) return {};
          return { 'data-pos-y': String(Math.round(attributes.posY)) };
        },
      },
      align: {
        default: 'inline',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-align') || 'inline',
        renderHTML: (attributes: { align?: string; wrapMode?: string }) => {
          const mode = normalizeWordImageWrapMode(attributes.wrapMode, attributes.align);
          const legacy = wrapModeToLegacyAlign(mode);
          if (legacy === 'inline') return {};
          return { 'data-align': legacy };
        },
      },
      rotateDeg: {
        default: 0,
        parseHTML: (element: HTMLElement) =>
          Number(element.getAttribute('data-rotate') || 0) || 0,
        renderHTML: (attributes: { rotateDeg?: number }) => {
          const deg = Number(attributes.rotateDeg || 0) % 360;
          if (!deg) return {};
          return { 'data-rotate': String(deg) };
        },
      },
      cropPreset: {
        default: 'none',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-crop') || 'none',
        renderHTML: (attributes: { cropPreset?: string }) => {
          if (!attributes.cropPreset || attributes.cropPreset === 'none') return {};
          return { 'data-crop': attributes.cropPreset };
        },
      },
      shadowPreset: {
        default: 'none',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-shadow') || 'none',
        renderHTML: (attributes: { shadowPreset?: string }) => {
          if (!attributes.shadowPreset || attributes.shadowPreset === 'none') return {};
          return { 'data-shadow': attributes.shadowPreset };
        },
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(WordImageNodeView);
  },
});

/* ============================================================================
   3. HELPERS (TSV Paste, Formulas, Table Sort, Page Break)
   ============================================================================ */

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export { buildHtmlTableFromTsv };

export function evaluateFormulaInActiveTable(ed: Editor): string | null {
  const { $from } = ed.state.selection;
  let tableDepth = -1;
  let cellDepth = -1;
  for (let d = $from.depth; d >= 0; d--) {
    const name = $from.node(d).type.name;
    if (cellDepth < 0 && (name === 'tableCell' || name === 'tableHeader')) {
      cellDepth = d;
    }
    if (name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0 || cellDepth < 0) return null;

  const tableNode = $from.node(tableDepth);
  const activeCellPos = $from.before(cellDepth);
  const grid: Array<Array<{ text: string; pos: number; size: number }>> = [];
  let targetRow = -1;
  let targetCol = -1;

  let rowOffset = $from.start(tableDepth);
  for (let r = 0; r < tableNode.childCount; r++) {
    const rowNode = tableNode.child(r);
    const rowCells: Array<{ text: string; pos: number; size: number }> = [];
    let cellOffset = rowOffset + 1;
    for (let c = 0; c < rowNode.childCount; c++) {
      const cellNode = rowNode.child(c);
      if (cellOffset === activeCellPos) {
        targetRow = r;
        targetCol = c;
      }
      rowCells.push({
        text: cellNode.textContent.trim(),
        pos: cellOffset,
        size: cellNode.nodeSize,
      });
      cellOffset += cellNode.nodeSize;
    }
    grid.push(rowCells);
    rowOffset += rowNode.nodeSize;
  }

  if (targetRow < 0 || targetCol < 0) return null;
  const rawCell = grid[targetRow][targetCol].text;
  const formulaMatch = rawCell.match(/^=\s*(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(([^)]*)\)/i);
  const fnName = (formulaMatch?.[1] || 'SUM').toUpperCase();
  const argRaw = (formulaMatch?.[2] || 'ABOVE').trim().toUpperCase();

  let values: number[] = [];
  if (argRaw === 'LEFT') {
    values = grid[targetRow]
      .slice(0, targetCol)
      .map((c) => Number.parseFloat(c.text.replace(/,/g, '')))
      .filter((n) => Number.isFinite(n));
  } else if (argRaw === 'ABOVE' || argRaw === '') {
    values = grid
      .slice(0, targetRow)
      .map((row) => row[targetCol])
      .filter(Boolean)
      .map((c) => Number.parseFloat(c.text.replace(/,/g, '')))
      .filter((n) => Number.isFinite(n));
  } else {
    const rangeMatch = argRaw.match(/^([A-Z]+)(\d+)\s*:\s*([A-Z]+)(\d+)$/);
    if (rangeMatch) {
      const colToIdx = (colStr: string) =>
        colStr.split('').reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
      const c1 = colToIdx(rangeMatch[1]);
      const r1 = Number.parseInt(rangeMatch[2], 10) - 1;
      const c2 = colToIdx(rangeMatch[3]);
      const r2 = Number.parseInt(rangeMatch[4], 10) - 1;
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
          const val = Number.parseFloat(grid[r]?.[c]?.text.replace(/,/g, '') || '');
          if (Number.isFinite(val)) values.push(val);
        }
      }
    } else {
      values = argRaw
        .split(/[\s,;]+/)
        .map((part) => Number.parseFloat(part.replace(/,/g, '')))
        .filter((n) => Number.isFinite(n));
    }
  }

  let computed = 0;
  if (fnName === 'COUNT') computed = values.length;
  else if (values.length === 0) computed = 0;
  else if (fnName === 'AVERAGE' || fnName === 'AVG') {
    computed = values.reduce((a, b) => a + b, 0) / values.length;
  } else if (fnName === 'MIN') {
    computed = Math.min(...values);
  } else if (fnName === 'MAX') {
    computed = Math.max(...values);
  } else {
    computed = values.reduce((a, b) => a + b, 0);
  }

  const formatted = Number.isInteger(computed)
    ? String(computed)
    : computed.toFixed(2).replace(/\.?0+$/, '');

  const cellStart = activeCellPos + 1;
  const cellEnd = activeCellPos + grid[targetRow][targetCol].size - 1;
  ed.chain()
    .focus()
    .insertContentAt({ from: cellStart, to: cellEnd }, `<p>${formatted}</p>`)
    .run();
  return formatted;
}

export function sortActiveTableInEditor(ed: Editor, dir: 'asc' | 'desc'): boolean {
  const { $from } = ed.state.selection;
  let tableDepth = -1;
  let cellDepth = -1;
  for (let d = $from.depth; d >= 0; d--) {
    const name = $from.node(d).type.name;
    if (cellDepth < 0 && (name === 'tableCell' || name === 'tableHeader')) {
      cellDepth = d;
    }
    if (name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0) return false;
  const tableNode = $from.node(tableDepth);
  if (tableNode.childCount <= 2) return false;

  const activeCellPos = cellDepth >= 0 ? $from.before(cellDepth) : -1;
  let sortCol = 0;
  let rowOffset = $from.start(tableDepth);
  const rowsData: Array<{ isHeader: boolean; cells: string[] }> = [];

  for (let r = 0; r < tableNode.childCount; r++) {
    const rowNode = tableNode.child(r);
    const cells: string[] = [];
    let isHeader = false;
    let cellOffset = rowOffset + 1;
    for (let c = 0; c < rowNode.childCount; c++) {
      const cellNode = rowNode.child(c);
      if (cellNode.type.name === 'tableHeader') isHeader = true;
      if (cellOffset === activeCellPos) {
        sortCol = c;
      }
      cells.push(cellNode.textContent.trim());
      cellOffset += cellNode.nodeSize;
    }
    rowsData.push({ isHeader: r === 0 && isHeader, cells });
    rowOffset += rowNode.nodeSize;
  }

  const hasHeader = rowsData[0]?.isHeader ?? true;
  const headerRows = hasHeader ? [rowsData[0]] : [];
  const bodyRows = hasHeader ? rowsData.slice(1) : [...rowsData];
  const factor = dir === 'asc' ? 1 : -1;

  bodyRows.sort((a, b) => {
    const va = a.cells[sortCol] || '';
    const vb = b.cells[sortCol] || '';
    return va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' }) * factor;
  });

  const mergedRows = [...headerRows, ...bodyRows];
  const borderStyle = (tableNode.attrs?.borderStyle as string) || 'single';
  const borderAttr =
    borderStyle !== 'single' ? ` data-border-style="${escapeHtmlBasic(borderStyle)}"` : '';
  const htmlRows = mergedRows
    .map((row) => {
      const tag = row.isHeader ? 'th' : 'td';
      const cellsHtml = row.cells
        .map((c) => `<${tag}><p>${escapeHtmlBasic(c)}</p></${tag}>`)
        .join('');
      return `<tr>${cellsHtml}</tr>`;
    })
    .join('');

  const tableFrom = $from.before(tableDepth);
  const tableTo = tableFrom + tableNode.nodeSize;
  ed.chain()
    .focus()
    .insertContentAt({ from: tableFrom, to: tableTo }, `<table${borderAttr}><tbody>${htmlRows}</tbody></table>`)
    .run();
  return true;
}

/** Extended HorizontalRule supporting MS Word hard Page Break */
const WordHorizontalRule = HorizontalRule.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      pageBreak: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-word-page-break') === 'true' ? 'true' : null,
        renderHTML: (attributes: { pageBreak?: string | null }) => {
          if (attributes.pageBreak === 'true') {
            return {
              'data-word-page-break': 'true',
              title: 'Page Break (prints on a new page)',
            };
          }
          return {};
        },
      },
    };
  },
});

export interface ContinuousWordEditorProps {
  htmlContent: string;
  tokenMap: Record<string, string>;
  previewMode: 'merged' | 'tags';
  editable: boolean;
  onChangeHtml: (nextHtml: string) => void;
  onFocusEditor?: (editor: Editor | null) => void;
  onOpenInsertTableModal?: () => void;
  onSwitchToReportCardLayout?: () => void;
  onActiveContextChange?: (ctx: { isTable: boolean; isImage: boolean }) => void;
  onExitPreviewMode?: () => void;
  bodyFont?: string;
  bodySizePx?: number;
  firstLineIndentMm?: number;
  hangingIndentMm?: number;
  rightIndentMm?: number;
  paperHeightMm?: number;
  marginTopMm?: number;
  marginBottomMm?: number;
  headerText?: string;
  footerText?: string;
  showPageNumbers?: boolean;
  onPaginationChange?: (info: { pageCount: number; wordCount: number; charCount: number }) => void;
}

export default function ContinuousWordEditor({
  htmlContent,
  tokenMap,
  previewMode,
  editable,
  onChangeHtml,
  onFocusEditor,
  onActiveContextChange,
  onExitPreviewMode,
  bodyFont,
  bodySizePx = 13,
  firstLineIndentMm = 0,
  hangingIndentMm = 0,
  rightIndentMm = 0,
  paperHeightMm = 297,
  marginTopMm = 16,
  marginBottomMm = 16,
  headerText = '',
  footerText = '',
  showPageNumbers = false,
  onPaginationChange,
}: ContinuousWordEditorProps) {
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [showInlineLinkInput, setShowInlineLinkInput] = useState(false);
  const [inlineLinkUrl, setInlineLinkUrl] = useState('');
  const [showFillPopover, setShowFillPopover] = useState(false);
  const [showAlignPopover, setShowAlignPopover] = useState(false);
  const [floatingPos, setFloatingPos] = useState<{
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null>(null);
  const [pageBreakMarkersPx, setPageBreakMarkersPx] = useState<number[]>([]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedHtmlRef = useRef<string>('');
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const hasAutoFocusedBlankRef = useRef(false);
  const lastCtxRef = useRef<{ isTable: boolean; isImage: boolean }>({
    isTable: false,
    isImage: false,
  });
  const lastPaginationRef = useRef<{ pageCount: number; wordCount: number; charCount: number }>({
    pageCount: 1,
    wordCount: 0,
    charCount: 0,
  });

  const sanitizedSource = sanitizeRichHtml(htmlContent || '<p></p>');
  const hydratedSource = useMemo(
    () => hydrateMustacheTokensToChips(sanitizedSource || '<p></p>'),
    [sanitizedSource]
  );
  const mergeContextValue = useMemo(
    () => ({ tokenMap, previewMode }),
    [tokenMap, previewMode]
  );
  // Only print/PDF or explicitly non-editable contexts render the static readonly view.
  // Live Data mode stays 100% directly editable via atomic inline MergeTokenNode chips.
  const isMailMergePreviewReadonly = !editable;

  const insertImageFileIntoEditor = (ed: Editor, file: File) => {
    if (!file.type.startsWith('image/') || file.size > 8_000_000) return;
    void uploadMediaFileToServer(file, 'document-image', file.name || 'document-image.png').then(
      (assetUrl) => {
        if (assetUrl && !ed.isDestroyed) {
          ed.chain()
            .focus()
            .setImage({ src: assetUrl, alt: file.name || 'Inserted image' })
            .run();
        }
      }
    );
  };

  const editor = useEditor({
    immediatelyRender: false,
    editable: !isMailMergePreviewReadonly,
    content: hydratedSource,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: true,
        },
      }),
      MergeTokenNode,
      WordHorizontalRule,
      WordTable.configure({
        resizable: true,
        lastColumnResizable: true,
        allowTableNodeSelection: true,
        handleWidth: 8,
        cellMinWidth: 36,
        View: WordTableView,
      }),
      WordTableRow,
      WordTableCell,
      WordTableHeader,
      WordImage.configure({
        inline: true,
        allowBase64: true,
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      LineHeight,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
        alignments: ['left', 'center', 'right', 'justify'],
      }),
      Subscript,
      Superscript,
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    editorProps: {
      handlePaste: (view, event) => {
        const items = Array.from(event.clipboardData?.items || []);
        const imageItem = items.find((it) => it.type.startsWith('image/'));
        if (imageItem) {
          const file = imageItem.getAsFile();
          if (file && editor) {
            event.preventDefault();
            insertImageFileIntoEditor(editor, file);
            return true;
          }
        }
        const htmlClip = event.clipboardData?.getData('text/html') || '';
        const textClip = event.clipboardData?.getData('text/plain') || '';
        if (!htmlClip.includes('<table') && textClip.includes('\t')) {
          const tableHtml = buildHtmlTableFromTsv(textClip);
          if (tableHtml && editor) {
            event.preventDefault();
            editor.chain().focus().insertContent(tableHtml).run();
            return true;
          }
        }
        // Clean pasted Microsoft Word / Google Docs HTML to strip mso-* clutter & preserve clean structure
        if (
          htmlClip &&
          editor &&
          (/Mso[A-Za-z]|urn:schemas-microsoft-com|docs-internal-guid|mso-/i.test(htmlClip) ||
            /<style[\s>]|<script[\s>]/i.test(htmlClip))
        ) {
          const cleaned = sanitizeRichHtml(cleanPastedWordHtml(htmlClip));
          if (cleaned) {
            event.preventDefault();
            editor.chain().focus().insertContent(cleaned).run();
            return true;
          }
        }
        void view;
        return false;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files || []);
        const imageFile = files.find((f) => f.type.startsWith('image/'));
        if (imageFile && editor) {
          event.preventDefault();
          insertImageFileIntoEditor(editor, imageFile);
          return true;
        }
        void view;
        return false;
      },
      handleKeyDown: (_view, event) => {
        if (!editor) return false;

        // Genuine MS Word Tab / Shift+Tab behavior
        if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          if (editor.isActive('table')) {
            return false;
          }
          if (editor.isActive('listItem')) {
            event.preventDefault();
            if (event.shiftKey) {
              editor.chain().focus().liftListItem('listItem').run();
            } else {
              editor.chain().focus().sinkListItem('listItem').run();
            }
            return true;
          }
          if (editor.isActive('taskItem')) {
            event.preventDefault();
            if (event.shiftKey) {
              editor.chain().focus().liftListItem('taskItem').run();
            } else {
              editor.chain().focus().sinkListItem('taskItem').run();
            }
            return true;
          }
          event.preventDefault();
          if (!event.shiftKey) {
            editor.chain().focus().insertContent('\u00a0\u00a0\u00a0\u00a0').run();
          } else {
            const { $from } = editor.state.selection;
            const blockStart = $from.start();
            const prefix = editor.state.doc.textBetween(
              blockStart,
              Math.min(blockStart + 4, $from.end()),
              ''
            );
            const leadingSpaces = prefix.match(/^[\u00a0 ]{1,4}/)?.[0].length ?? 0;
            if (leadingSpaces > 0) {
              editor
                .chain()
                .focus()
                .deleteRange({ from: blockStart, to: blockStart + leadingSpaces })
                .run();
            }
          }
          return true;
        }

        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          editor
            .chain()
            .focus()
            .insertContent('<hr data-word-page-break="true" /><p></p>')
            .run();
          return true;
        }
        if ((event.ctrlKey || event.metaKey) && event.altKey && !event.shiftKey) {
          if (event.key === '0') {
            event.preventDefault();
            editor.chain().focus().setParagraph().run();
            return true;
          }
          if (event.key === '1' || event.key === '2' || event.key === '3') {
            event.preventDefault();
            editor
              .chain()
              .focus()
              .toggleHeading({ level: Number(event.key) as 1 | 2 | 3 })
              .run();
            return true;
          }
        }
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey) {
          const k = event.key.toLowerCase();
          if (k === 'l') {
            event.preventDefault();
            editor.chain().focus().toggleBulletList().run();
            return true;
          }
          if (event.key === '7' || event.key === '&') {
            event.preventDefault();
            editor.chain().focus().toggleOrderedList().run();
            return true;
          }
          if (event.key === '8' || event.key === '*') {
            event.preventDefault();
            editor.chain().focus().toggleTaskList().run();
            return true;
          }
        }
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
          const k = event.key.toLowerCase();
          if (k === 'k') {
            event.preventDefault();
            const existingHref = (editor.getAttributes('link').href as string) || '';
            setInlineLinkUrl(existingHref || 'https://');
            setShowInlineLinkInput(true);
            return true;
          }
          if (k === 'l') {
            event.preventDefault();
            editor.chain().focus().setTextAlign('left').run();
            return true;
          }
          if (k === 'e') {
            event.preventDefault();
            editor.chain().focus().setTextAlign('center').run();
            return true;
          }
          if (k === 'r') {
            event.preventDefault();
            editor.chain().focus().setTextAlign('right').run();
            return true;
          }
          if (k === 'j') {
            event.preventDefault();
            editor.chain().focus().setTextAlign('justify').run();
            return true;
          }
        }
        if (event.key === 'Escape') {
          setShowInlineLinkInput(false);
          setShowFillPopover(false);
          setShowAlignPopover(false);
          return false;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = sanitizeRichHtml(serializeChipsToMustacheHtml(ed.getHTML()));
      lastCommittedHtmlRef.current = nextHtml;
      onChangeHtml(nextHtml);
      setSelectionVersion((v) => v + 1);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      onFocusEditor?.(ed);
      const isTable = ed.isActive('table');
      const isImage = ed.isActive('image');
      if (!isTable) {
        setShowFillPopover(false);
        setShowAlignPopover(false);
      }
      if (
        lastCtxRef.current.isTable !== isTable ||
        lastCtxRef.current.isImage !== isImage
      ) {
        lastCtxRef.current = { isTable, isImage };
        onActiveContextChange?.({ isTable, isImage });
      }
      setSelectionVersion((v) => v + 1);
    },
    onFocus: ({ editor: ed }) => {
      onFocusEditor?.(ed);
      setSelectionVersion((v) => v + 1);
    },
  });

  // Handle quick +Row / +Col clicks coming from WordTableView chrome buttons
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !editor || editor.isDestroyed) return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ kind: 'addRow' | 'addCol'; tablePos: number }>).detail;
      if (!detail || editor.isDestroyed) return;
      const tableNode = editor.state.doc.nodeAt(detail.tablePos);
      if (!tableNode || tableNode.type.name !== 'table') return;
      // Place cursor inside the last cell of the table, then invoke native Tiptap table commands
      const lastCellInnerPos = Math.max(
        detail.tablePos + 2,
        detail.tablePos + tableNode.nodeSize - 4
      );
      if (detail.kind === 'addRow') {
        editor.chain().focus().setTextSelection(lastCellInnerPos).addRowAfter().run();
      } else {
        editor.chain().focus().setTextSelection(lastCellInnerPos).addColumnAfter().run();
      }
    };
    root.addEventListener('word-table-quick-action', handler);
    return () => root.removeEventListener('word-table-quick-action', handler);
  }, [editor]);

  // Sync external changes (Undo/Redo, Converter, Find & Replace, Ribbon insertions)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (sanitizedSource !== lastCommittedHtmlRef.current) {
      const current = sanitizeRichHtml(serializeChipsToMustacheHtml(editor.getHTML()));
      if (current !== sanitizedSource) {
        editor.commands.setContent(hydratedSource, { emitUpdate: false });
      }
      lastCommittedHtmlRef.current = sanitizedSource;
    }
  }, [editor, sanitizedSource, hydratedSource]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!isMailMergePreviewReadonly);
  }, [editor, isMailMergePreviewReadonly]);

  useEffect(() => {
    if (editor && editable && !editor.isDestroyed) {
      onFocusEditor?.(editor);
      if (
        !hasAutoFocusedBlankRef.current &&
        !isMailMergePreviewReadonly &&
        (sanitizedSource === '<p></p>' || sanitizedSource.trim() === '')
      ) {
        hasAutoFocusedBlankRef.current = true;
        editor.commands.focus('end');
      }
    }
  }, [editor, editable, isMailMergePreviewReadonly, sanitizedSource, onFocusEditor]);

  const isInTable = Boolean(editor && !editor.isDestroyed && editor.isActive('table'));
  const isOnImage = Boolean(editor && !editor.isDestroyed && editor.isActive('image'));
  const hasTextSelection = Boolean(
    editor &&
      !editor.isDestroyed &&
      !editor.state.selection.empty &&
      !isOnImage &&
      editor.state.doc
        .textBetween(editor.state.selection.from, editor.state.selection.to, ' ')
        .trim().length > 0
  );
  const showFloatingBar = Boolean(
    !isMailMergePreviewReadonly && editor && (hasTextSelection || isInTable || isOnImage)
  );

  // Zero-Overlap Smart Anchor Calculation: ALWAYS place toolbar ABOVE or BELOW active element, NEVER on top of it!
  const recomputeFloatingPos = useCallback(() => {
    if (!showFloatingBar || !editor || editor.isDestroyed || !rootRef.current) {
      setFloatingPos(null);
      return;
    }
    const root = rootRef.current;
    const rootRect = root.getBoundingClientRect();
    const scaleX = Math.max(0.25, rootRect.width / Math.max(1, root.offsetWidth));
    const scaleY = Math.max(0.25, rootRect.height / Math.max(1, root.offsetHeight));

    let targetRect: DOMRect | null = null;
    try {
      const { from, to } = editor.state.selection;
      if (isOnImage) {
        const nodeDom = editor.view.nodeDOM(from) as HTMLElement | null;
        const imgWrap =
          nodeDom?.closest?.('[data-word-image-wrapper="true"]') ||
          nodeDom?.querySelector?.('img') ||
          nodeDom;
        if (imgWrap) targetRect = imgWrap.getBoundingClientRect();
      } else if (isInTable && !hasTextSelection) {
        const domAt = editor.view.domAtPos(from);
        const startEl =
          domAt.node.nodeType === 1
            ? (domAt.node as HTMLElement)
            : domAt.node.parentElement;
        const tableEl = startEl?.closest('.word-table-wrapper, table') as HTMLElement | null;
        if (tableEl) targetRect = tableEl.getBoundingClientRect();
      } else if (hasTextSelection) {
        const startCoords = editor.view.coordsAtPos(from);
        const endCoords = editor.view.coordsAtPos(to);
        const left = Math.min(startCoords.left, endCoords.left);
        const right = Math.max(startCoords.right, endCoords.right);
        const top = Math.min(startCoords.top, endCoords.top);
        const bottom = Math.max(startCoords.bottom, endCoords.bottom);
        targetRect = new DOMRect(left, top, Math.max(8, right - left), Math.max(14, bottom - top));
      }
    } catch {
      targetRect = null;
    }

    if (!targetRect) {
      setFloatingPos(null);
      return;
    }

    const toolbarHeight = toolbarRef.current?.offsetHeight || 36;
    const relTop = (targetRect.top - rootRect.top) / scaleY;
    const relBottom = (targetRect.bottom - rootRect.top) / scaleY;
    const relCenterX =
      (targetRect.left + targetRect.width / 2 - rootRect.left) / scaleX;

    // Smart placement: prefer ABOVE (can float cleanly into top margin), flip BELOW if close to top ruler/ribbon
    const rulerEl = document.querySelector('[data-testid="interactive-top-ruler"]');
    const rulerBottom = rulerEl ? rulerEl.getBoundingClientRect().bottom + 8 : 112;
    const neededScreenPx = (toolbarHeight + 14) * scaleY;
    const fitsAbove = targetRect.top - neededScreenPx >= rulerBottom;
    const fitsBelow = targetRect.bottom + neededScreenPx <= window.innerHeight - 16;

    const placement: 'above' | 'below' = fitsAbove
      ? 'above'
      : fitsBelow || targetRect.height < 260
      ? 'below'
      : 'above';

    const top =
      placement === 'above'
        ? Math.round(relTop - toolbarHeight - 10)
        : Math.round(relBottom + 12);

    const maxCenter = root.offsetWidth;
    const left = clampNum(Math.round(relCenterX), 0, maxCenter);

    setFloatingPos({ top, left, placement });
  }, [showFloatingBar, editor, isOnImage, isInTable, hasTextSelection]);

  useLayoutEffect(() => {
    recomputeFloatingPos();
  }, [recomputeFloatingPos, selectionVersion, showInlineLinkInput]);

  useEffect(() => {
    if (!showFloatingBar) return;
    const onScrollOrResize = () => recomputeFloatingPos();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [showFloatingBar, recomputeFloatingPos]);

  // Measure live multi-page sheet boundaries & word/page metrics without disrupting ProseMirror
  const recomputePageMetrics = useCallback(() => {
    const bodyEl = editorBodyRef.current;
    const stats = computeWordDocumentStats(sanitizedSource);
    const printableHeightMm = Math.max(120, paperHeightMm - marginTopMm - marginBottomMm);
    const printableHeightPx = Math.round((printableHeightMm / 25.4) * 96);

    let markers: number[] = [];
    if (bodyEl && printableHeightPx > 120) {
      const contentH = Math.max(bodyEl.scrollHeight, bodyEl.offsetHeight);
      const bodyRect = bodyEl.getBoundingClientRect();
      const scaleY = bodyRect.height > 0 ? contentH / bodyRect.height : 1;

      const explicitBreakYs = Array.from(
        bodyEl.querySelectorAll<HTMLElement>('hr[data-word-page-break="true"]')
      )
        .map((hr) => Math.round((hr.getBoundingClientRect().top - bodyRect.top) * scaleY))
        .filter((y) => y > 32 && y < contentH - 24);

      const computed: number[] = [];
      let y = printableHeightPx;
      while (y < contentH - 24 && computed.length < 30) {
        const nearbyExplicit = explicitBreakYs.some((ey) => Math.abs(ey - y) < 64);
        if (!nearbyExplicit) {
          computed.push(y);
        }
        y += printableHeightPx;
      }
      markers = computed;
    }

    setPageBreakMarkersPx((prev) =>
      prev.length === markers.length && prev.every((v, idx) => Math.abs(v - markers[idx]) < 4)
        ? prev
        : markers
    );

    const estimatedPages = Math.max(1, 1 + markers.length + stats.explicitPageBreaks);
    const nextInfo = {
      pageCount: estimatedPages,
      wordCount: stats.words,
      charCount: stats.characters,
    };
    if (
      lastPaginationRef.current.pageCount !== nextInfo.pageCount ||
      lastPaginationRef.current.wordCount !== nextInfo.wordCount ||
      lastPaginationRef.current.charCount !== nextInfo.charCount
    ) {
      lastPaginationRef.current = nextInfo;
      onPaginationChange?.(nextInfo);
    }
  }, [sanitizedSource, paperHeightMm, marginTopMm, marginBottomMm, onPaginationChange]);

  useEffect(() => {
    recomputePageMetrics();
    const bodyEl = editorBodyRef.current;
    if (!bodyEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => recomputePageMetrics());
    ro.observe(bodyEl);
    return () => ro.disconnect();
  }, [recomputePageMetrics]);

  const indentStyle: React.CSSProperties = {
    fontFamily: bodyFont,
    fontSize: `${bodySizePx}px`,
    paddingLeft: hangingIndentMm ? `${hangingIndentMm}mm` : undefined,
    paddingRight: rightIndentMm ? `${rightIndentMm}mm` : undefined,
    ['--word-first-line-indent' as string]: firstLineIndentMm
      ? `${firstLineIndentMm}mm`
      : '0mm',
  };

  // Helper: resize active image by % of printable page width
  const resizeActiveImageByPercent = (pct: number) => {
    if (!editor || editor.isDestroyed) return;
    const pmWidth = rootRef.current?.offsetWidth || 640;
    const nextPx = Math.max(48, Math.round((pmWidth * pct) / 100));
    editor
      .chain()
      .focus()
      .updateAttributes('image', { width: nextPx, height: null })
      .run();
  };

  // Helper: resize active table to % (100 = Margin Fit, 114 = Full Bleed Page Width)
  const resizeActiveTableByPercent = (pct: number) => {
    if (!editor || editor.isDestroyed) return;
    const { $from } = editor.state.selection;
    let tablePos = -1;
    for (let d = $from.depth; d >= 0; d--) {
      if ($from.node(d).type.name === 'table') {
        tablePos = $from.before(d);
        break;
      }
    }
    if (tablePos < 0) return;
    const tableNode = editor.state.doc.nodeAt(tablePos);
    if (!tableNode) return;

    let targetPct = pct;
    if (pct > 100 && rootRef.current) {
      const sheetEl = rootRef.current.closest('.a4-report-card-sheet') as HTMLElement | null;
      const pmW = rootRef.current.offsetWidth || 640;
      const sheetW = sheetEl?.offsetWidth || pmW;
      targetPct = Math.max(100, Math.min(130, Math.round((sheetW / Math.max(200, pmW)) * 100)));
    }

    const prevPct =
      typeof tableNode.attrs.tableWidthPct === 'number' && tableNode.attrs.tableWidthPct > 0
        ? tableNode.attrs.tableWidthPct
        : 100;
    const widthRatio = targetPct / prevPct;

    const tr = editor.state.tr;
    tr.setNodeMarkup(tablePos, undefined, {
      ...tableNode.attrs,
      tableWidthPct: targetPct,
    });
    if (Math.abs(widthRatio - 1) > 0.005) {
      tableNode.descendants((child, relPos) => {
        if (
          (child.type.name === 'tableCell' || child.type.name === 'tableHeader') &&
          Array.isArray(child.attrs.colwidth) &&
          child.attrs.colwidth.length > 0
        ) {
          tr.setNodeMarkup(tablePos + 1 + relPos, undefined, {
            ...child.attrs,
            colwidth: scaleColumnWidthsProportionally(child.attrs.colwidth, widthRatio),
          });
        }
      });
    }
    editor.view.dispatch(tr);
    editor.commands.focus();
  };

  // Helper: distribute all columns evenly across the active table's width
  const distributeActiveTableColumns = () => {
    if (!editor || editor.isDestroyed) return;
    const { $from } = editor.state.selection;
    let tablePos = -1;
    for (let d = $from.depth; d >= 0; d--) {
      if ($from.node(d).type.name === 'table') {
        tablePos = $from.before(d);
        break;
      }
    }
    if (tablePos < 0) return;
    const tableNode = editor.state.doc.nodeAt(tablePos);
    if (!tableNode || tableNode.childCount === 0) return;

    // Count logical columns from first row
    const firstRow = tableNode.child(0);
    let colCount = 0;
    for (let c = 0; c < firstRow.childCount; c++) {
      colCount += Number(firstRow.child(c).attrs.colspan || 1);
    }
    if (colCount <= 1) return;

    const pmWidth = rootRef.current?.offsetWidth || 640;
    const pct =
      typeof tableNode.attrs.tableWidthPct === 'number' ? tableNode.attrs.tableWidthPct : 100;
    const tablePx = Math.round((pmWidth * pct) / 100);
    const equalWidths = computeEqualColumnWidthsPx(colCount, tablePx, 36);

    const tr = editor.state.tr;
    let rowOffset = tablePos + 1;
    for (let r = 0; r < tableNode.childCount; r++) {
      const rowNode = tableNode.child(r);
      let cellOffset = rowOffset + 1;
      let colCursor = 0;
      for (let c = 0; c < rowNode.childCount; c++) {
        const cellNode = rowNode.child(c);
        const span = Math.max(1, Number(cellNode.attrs.colspan || 1));
        const slice = Array.from({ length: span }, (_, idx) => {
          const targetIdx = Math.min(equalWidths.length - 1, colCursor + idx);
          return equalWidths[targetIdx];
        });
        tr.setNodeMarkup(cellOffset, undefined, {
          ...cellNode.attrs,
          colwidth: slice,
        });
        colCursor += span;
        cellOffset += cellNode.nodeSize;
      }
      rowOffset += rowNode.nodeSize;
    }
    editor.view.dispatch(tr);
    editor.commands.focus();
  };

  // Read-only / Print / PDF View OR Mailings -> Preview Results ('merged' when tokens exist)
  if (isMailMergePreviewReadonly) {
    const resolvedHtml = resolveMailMergeRichHtml(
      sanitizedSource,
      tokenMap,
      previewMode
    );
    return (
      <div
        className={`word-continuous-editor relative z-10 ${
          editable ? 'cursor-text' : ''
        }`}
        data-testid="continuous-word-readonly-view"
        title={editable ? 'Click anywhere to edit document directly' : undefined}
        onClick={(e) => {
          if (!editable) return;
          e.stopPropagation();
          onExitPreviewMode?.();
          setTimeout(() => {
            if (editor && !editor.isDestroyed) {
              editor.commands.focus();
            }
          }, 20);
        }}
        style={indentStyle}
      >
        <div
          className="ProseMirror"
          dangerouslySetInnerHTML={{ __html: resolvedHtml }}
        />
      </div>
    );
  }

  void selectionVersion;
  const isDocumentCompletelyEmpty = Boolean(
    editor &&
      !editor.isDestroyed &&
      !isInTable &&
      !isOnImage &&
      editor.getText().trim().length === 0 &&
      !sanitizedSource.includes('<img') &&
      !sanitizedSource.includes('<table')
  );

  const activeTableAttrs = isInTable && editor ? editor.getAttributes('table') : {};
  const activeTableWidthPct =
    typeof activeTableAttrs.tableWidthPct === 'number' ? activeTableAttrs.tableWidthPct : 100;
  const activeTableAlign =
    (activeTableAttrs.tableAlign as 'left' | 'center' | 'right') || 'left';
  const activeTableStriped = Boolean(activeTableAttrs.stripedRows);

  return (
    <WordMergeContext.Provider value={mergeContextValue}>
    <div
      ref={rootRef}
      className="word-continuous-editor relative z-10 min-h-[780px] cursor-text"
      data-testid="continuous-word-editor-root"
      style={indentStyle}
      onClick={(e) => {
        e.stopPropagation();
        if (!editor || editor.isDestroyed) return;
        const target = e.target as HTMLElement | null;
        // Clicking empty paper area below the document naturally moves the cursor to the end
        // without interfering with exact character-level clicks inside ProseMirror.
        const clickedInsideProseMirror = Boolean(target?.closest('.ProseMirror'));
        if (!clickedInsideProseMirror) {
          const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
          if (hit && typeof hit.pos === 'number') {
            editor.chain().focus().setTextSelection(hit.pos).run();
          } else {
            editor.commands.focus('end');
          }
        } else if (!editor.isFocused) {
          editor.commands.focus();
        }
      }}
    >
      <input
        ref={imageUploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && editor) {
            insertImageFileIntoEditor(editor, file);
          }
          e.target.value = '';
        }}
      />

      {/* Subtle Non-Printing Blank Document Placeholder */}
      {isDocumentCompletelyEmpty && (
        <div
          aria-hidden="true"
          data-editor-chrome="true"
          className="print:hidden no-print pointer-events-none select-none absolute top-0.5 left-0 text-slate-400/75 text-[13px] leading-relaxed"
        >
          Start typing, paste from Word or Excel, or insert a table or image…
        </div>
      )}

      {/* Zero-Overlap Smart-Anchored Floating Contextual Toolbar (ALWAYS above or below active element) */}
      {showFloatingBar && editor && floatingPos && (
        <div
          ref={toolbarRef}
          data-editor-chrome="true"
          data-studio-mini-toolbar="true"
          data-placement={floatingPos.placement}
          style={{
            top: `${floatingPos.top}px`,
            left: '50%',
            transform: 'translateX(-50%)',
            WebkitTextStroke: '0px',
          }}
          onMouseDown={(e) => {
            const tag = (e.target as HTMLElement).tagName;
            if (tag !== 'SELECT' && tag !== 'INPUT') {
              e.preventDefault();
            }
          }}
          onClick={(e) => e.stopPropagation()}
          className="print:hidden no-print erp-menu-enter absolute z-40 w-max max-w-[min(104%,calc(100vw-24px))] bg-white/98 backdrop-blur-md border border-slate-200/95 rounded-xl shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.06)] px-2 py-1 text-[11px] text-slate-700"
        >
          {/* 1. TEXT SELECTION MINI-TOOLBAR */}
          {hasTextSelection && (
            <div className="flex flex-col gap-1">
              <div
                data-testid="continuous-text-selection-bar"
                className="flex flex-nowrap items-center gap-0.5 overflow-x-auto no-scrollbar"
              >
                <button
                  type="button"
                  onClick={() => editor.chain().focus().setParagraph().run()}
                  className={`h-6 px-2 text-xs rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    editor.isActive('paragraph')
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Text
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                  className={`h-6 px-2 text-xs rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    editor.isActive('heading', { level: 1 })
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  H1
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  className={`h-6 px-2 text-xs rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    editor.isActive('heading', { level: 2 })
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  H2
                </button>
                <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />
                <button
                  type="button"
                  title="Bold (Ctrl+B)"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={`w-6 h-6 font-bold rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('bold')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  title="Italic (Ctrl+I)"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className={`w-6 h-6 italic font-serif rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('italic')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  I
                </button>
                <button
                  type="button"
                  title="Underline (Ctrl+U)"
                  onClick={() => editor.chain().focus().toggleUnderline().run()}
                  className={`w-6 h-6 underline rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('underline')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  U
                </button>
                <button
                  type="button"
                  title="Strikethrough"
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                  className={`w-6 h-6 line-through rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('strike')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  S
                </button>
                <button
                  type="button"
                  onClick={() =>
                    editor.chain().focus().toggleHighlight({ color: '#FEF08A' }).run()
                  }
                  title="Highlight text"
                  className={`h-6 px-2 text-xs rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    editor.isActive('highlight')
                      ? 'bg-amber-200 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Highlight
                </button>
                <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />
                <div className="inline-flex items-center gap-1 px-0.5 shrink-0" title="Text color">
                  {[
                    { hex: '#111827', label: 'Ink' },
                    { hex: '#1E3A8A', label: 'Navy' },
                    { hex: '#185ABD', label: 'Blue' },
                    { hex: '#B91C1C', label: 'Crimson' },
                    { hex: '#047857', label: 'Emerald' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={`Text color: ${c.label}`}
                      onClick={() => editor.chain().focus().setColor(c.hex).run()}
                      className="w-3.5 h-3.5 rounded-full border border-slate-300/90 hover:scale-110 transition-transform cursor-pointer"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
                <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />
                <button
                  type="button"
                  title="Align Left (Ctrl+L)"
                  onClick={() => editor.chain().focus().setTextAlign('left').run()}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive({ textAlign: 'left' })
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Align Center (Ctrl+E)"
                  onClick={() => editor.chain().focus().setTextAlign('center').run()}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive({ textAlign: 'center' })
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Align Right (Ctrl+R)"
                  onClick={() => editor.chain().focus().setTextAlign('right').run()}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive({ textAlign: 'right' })
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Bulleted List (Ctrl+Shift+L)"
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('bulletList')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Numbered List (Ctrl+Shift+7)"
                  onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('orderedList')
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={
                    editor.isActive('link')
                      ? 'Edit or remove link (Ctrl+K)'
                      : 'Add hyperlink (Ctrl+K)'
                  }
                  onClick={() => {
                    const existingHref = (editor.getAttributes('link').href as string) || '';
                    setInlineLinkUrl(existingHref || 'https://');
                    setShowInlineLinkInput((v) => !v);
                  }}
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    editor.isActive('link') || showInlineLinkInput
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
                {editor.isActive('link') && (
                  <button
                    type="button"
                    title="Remove link"
                    onClick={() => {
                      editor.chain().focus().extendMarkRange('link').unsetLink().run();
                      setShowInlineLinkInput(false);
                    }}
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md text-red-600 hover:bg-red-50 cursor-pointer transition-colors shrink-0"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </button>
                )}
                <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />
                <button
                  type="button"
                  title="Clear formatting"
                  onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
                  className="h-6 px-2 text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              </div>

              {showInlineLinkInput && (
                <div className="flex items-center gap-1 pt-1 border-t border-slate-100">
                  <input
                    type="url"
                    aria-label="Hyperlink URL"
                    placeholder="https://example.com"
                    value={inlineLinkUrl}
                    onChange={(e) => setInlineLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const trimmed = inlineLinkUrl.trim();
                        if (trimmed) {
                          const normalized = /^https?:\/\/|^mailto:|^tel:/i.test(trimmed)
                            ? trimmed
                            : `https://${trimmed}`;
                          editor
                            .chain()
                            .focus()
                            .extendMarkRange('link')
                            .setLink({ href: normalized })
                            .run();
                        }
                        setShowInlineLinkInput(false);
                      } else if (e.key === 'Escape') {
                        setShowInlineLinkInput(false);
                        editor.commands.focus();
                      }
                    }}
                    className="h-6 w-52 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = inlineLinkUrl.trim();
                      if (trimmed) {
                        const normalized = /^https?:\/\/|^mailto:|^tel:/i.test(trimmed)
                          ? trimmed
                          : `https://${trimmed}`;
                        editor
                          .chain()
                          .focus()
                          .extendMarkRange('link')
                          .setLink({ href: normalized })
                          .run();
                      }
                      setShowInlineLinkInput(false);
                    }}
                    className="h-6 px-2 text-xs font-medium bg-slate-900 text-white rounded-md cursor-pointer hover:bg-slate-800"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInlineLinkInput(false)}
                    className="h-6 px-1.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. SLEEK SINGLE-ROW TABLE CONTEXTUAL BAR (Never overlaps table cells!) */}
          {isInTable && !hasTextSelection && (
            <div
              data-testid="continuous-table-context-bar"
              className="flex flex-nowrap items-center gap-0.5 overflow-x-auto no-scrollbar"
            >
              {/* Row & Column Structure */}
              <button
                type="button"
                title="Insert Row Above"
                onClick={() => editor.chain().focus().addRowBefore().run()}
                className="h-6 px-1.5 inline-flex items-center gap-1 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowUpToLine className="w-3.5 h-3.5 text-slate-500" />
                <span>Row</span>
              </button>
              <button
                type="button"
                title="Insert Row Below"
                onClick={() => editor.chain().focus().addRowAfter().run()}
                className="h-6 px-1.5 inline-flex items-center gap-1 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowDownToLine className="w-3.5 h-3.5 text-slate-500" />
                <span>Row</span>
              </button>
              <button
                type="button"
                title="Delete Current Row"
                onClick={() => editor.chain().focus().deleteRow().run()}
                className="h-6 px-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                −Row
              </button>

              <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

              <button
                type="button"
                title="Insert Column Left"
                onClick={() => editor.chain().focus().addColumnBefore().run()}
                className="h-6 px-1.5 inline-flex items-center gap-1 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftToLine className="w-3.5 h-3.5 text-slate-500" />
                <span>Col</span>
              </button>
              <button
                type="button"
                title="Insert Column Right"
                onClick={() => editor.chain().focus().addColumnAfter().run()}
                className="h-6 px-1.5 inline-flex items-center gap-1 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowRightToLine className="w-3.5 h-3.5 text-slate-500" />
                <span>Col</span>
              </button>
              <button
                type="button"
                title="Delete Current Column"
                onClick={() => editor.chain().focus().deleteColumn().run()}
                className="h-6 px-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                −Col
              </button>

              <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

              <button
                type="button"
                disabled={!editor.can().mergeCells()}
                onClick={() => editor.chain().focus().mergeCells().run()}
                title="Merge selected cells (Shift+Click multiple cells first)"
                className="w-6 h-6 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer disabled:opacity-35 transition-colors shrink-0"
              >
                <Merge className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!editor.can().splitCell()}
                onClick={() => editor.chain().focus().splitCell().run()}
                title="Split merged cell"
                className="w-6 h-6 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer disabled:opacity-35 transition-colors shrink-0"
              >
                <Split className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Header Row"
                onClick={() => editor.chain().focus().toggleHeaderRow().run()}
                className="h-6 px-1.5 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                Header
              </button>
              <button
                type="button"
                title="Toggle Alternating Banded Rows"
                onClick={() =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('table', { stripedRows: !activeTableStriped })
                    .run()
                }
                className={`h-6 px-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  activeTableStriped
                    ? 'bg-slate-900 text-white font-medium'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                Banded
              </button>

              <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

              {/* Width & Alignment Quick Controls */}
              <button
                type="button"
                title="Fit Table to 100% Margin Width"
                onClick={() => resizeActiveTableByPercent(100)}
                className={`h-6 px-1.5 font-mono tabular-nums rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  activeTableWidthPct === 100
                    ? 'bg-blue-50 text-[#185ABD] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                100%
              </button>
              <button
                type="button"
                title="Expand Table to Full Page Width (Edge-to-Edge)"
                onClick={() => resizeActiveTableByPercent(115)}
                className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                  activeTableWidthPct > 100
                    ? 'bg-blue-50 text-[#185ABD]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-testid="continuous-table-distribute-cols-btn"
                title="Distribute Columns Evenly"
                onClick={distributeActiveTableColumns}
                className="h-6 px-1.5 inline-flex items-center gap-1 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Columns3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Even</span>
              </button>
              {(
                [
                  { id: 'left', icon: AlignLeft, title: 'Align Table Left' },
                  { id: 'center', icon: AlignCenter, title: 'Center Table on Page' },
                  { id: 'right', icon: AlignRight, title: 'Align Table Right' },
                ] as const
              ).map(({ id, icon: Icon, title }) => (
                <button
                  key={id}
                  type="button"
                  title={title}
                  onClick={() =>
                    editor.chain().focus().updateAttributes('table', { tableAlign: id }).run()
                  }
                  className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors shrink-0 ${
                    activeTableAlign === id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}

              <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

              {/* Compact Soft-Accent Cell Shading Popover */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  title="Cell Shading Color"
                  onClick={() => {
                    setShowAlignPopover(false);
                    setShowFillPopover((v) => !v);
                  }}
                  className={`h-6 px-1.5 inline-flex items-center gap-1 rounded-md cursor-pointer transition-colors ${
                    showFillPopover
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <PaintBucket className="w-3.5 h-3.5" />
                </button>
                {showFillPopover && (
                  <div className="absolute right-0 top-8 z-50 w-44 bg-white border border-slate-200 rounded-xl shadow-lg p-2">
                    <div className="text-[10px] font-semibold text-slate-500 mb-1.5">
                      Soft-Accent Shading
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {SOFT_CELL_SHADING_SWATCHES.map((sw) => (
                        <button
                          key={sw.label}
                          type="button"
                          title={sw.label}
                          onClick={() => {
                            const chain = editor
                              .chain()
                              .focus()
                              .setCellAttribute('backgroundColor', sw.bgHex || null);
                            if (sw.textHex) {
                              chain.setColor(sw.textHex);
                            }
                            chain.run();
                            setShowFillPopover(false);
                          }}
                          className="w-5 h-5 rounded border border-slate-300 hover:scale-110 transition-transform cursor-pointer"
                          style={{ backgroundColor: sw.bgHex || '#FFFFFF' }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 9-Point Cell Alignment Matrix Popover */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  title="9-Point Cell Alignment"
                  onClick={() => {
                    setShowFillPopover(false);
                    setShowAlignPopover((v) => !v);
                  }}
                  className={`h-6 px-1.5 inline-flex items-center gap-1 rounded-md cursor-pointer transition-colors ${
                    showAlignPopover
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                {showAlignPopover && (
                  <div className="absolute right-0 top-8 z-50 bg-white border border-slate-200 rounded-xl shadow-lg p-2">
                    <div className="text-[10px] font-semibold text-slate-500 mb-1.5 whitespace-nowrap">
                      9-Point Alignment
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['top', 'middle', 'bottom'] as const).map((vAlign) =>
                        (['left', 'center', 'right'] as const).map((hAlign) => (
                          <button
                            key={`${vAlign}-${hAlign}`}
                            type="button"
                            title={`Align ${vAlign} ${hAlign}`}
                            onClick={() => {
                              editor
                                .chain()
                                .focus()
                                .setCellAttribute('verticalAlign', vAlign)
                                .setTextAlign(hAlign)
                                .run();
                              setShowAlignPopover(false);
                            }}
                            className="w-6 h-6 rounded border border-slate-200 hover:bg-[#EEF2FF] hover:border-[#185ABD] flex flex-col cursor-pointer transition-colors p-1"
                            style={{
                              justifyContent:
                                vAlign === 'top'
                                  ? 'flex-start'
                                  : vAlign === 'bottom'
                                  ? 'flex-end'
                                  : 'center',
                              alignItems:
                                hAlign === 'left'
                                  ? 'flex-start'
                                  : hAlign === 'right'
                                  ? 'flex-end'
                                  : 'center',
                            }}
                          >
                            <span className="w-2.5 h-1 rounded-xs bg-slate-600 block" />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <select
                aria-label="Table Border Style"
                data-testid="continuous-table-border-select"
                value={(activeTableAttrs.borderStyle as string) || 'single'}
                onChange={(e) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('table', { borderStyle: e.target.value })
                    .run()
                }
                className="h-6 px-1.5 text-[11px] bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-md cursor-pointer shrink-0 focus:outline-none"
              >
                <option value="modern-horizontal">Modern Horizontal</option>
                <option value="header-accent">Header Accent</option>
                <option value="soft-grid">Soft Grid</option>
                <option value="outer-frame">Outer Frame</option>
                <option value="single">Classic Grid</option>
                <option value="double">Double</option>
                <option value="dashed">Dashed</option>
                <option value="none">No Border</option>
              </select>

              <button
                type="button"
                data-testid="continuous-table-formula-btn"
                title="Evaluate =SUM(ABOVE), =AVERAGE(LEFT), =MIN(), =MAX(), =COUNT() in current cell"
                onClick={() => evaluateFormulaInActiveTable(editor)}
                className="w-6 h-6 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors shrink-0"
              >
                <Sigma className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                title="Delete Table"
                onClick={() => editor.chain().focus().deleteTable().run()}
                className="w-6 h-6 inline-flex items-center justify-center text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 3. SLEEK SINGLE-ROW IMAGE CONTEXTUAL BAR */}
          {isOnImage && (
            <div
              data-testid="continuous-image-context-bar"
              className="flex flex-nowrap items-center gap-0.5 overflow-x-auto no-scrollbar"
            >
              {(
                [
                  { id: 'inline', label: 'Inline' },
                  { id: 'square-left', label: 'Wrap Left' },
                  { id: 'square-right', label: 'Wrap Right' },
                  { id: 'top-bottom', label: 'Top & Bottom' },
                  { id: 'behind-text', label: 'Behind' },
                  { id: 'in-front-of-text', label: 'In Front' },
                ] as const
              ).map((opt) => {
                const imgAttrs = editor.getAttributes('image');
                const activeMode = normalizeWordImageWrapMode(
                  imgAttrs.wrapMode as string | undefined,
                  imgAttrs.align as string | undefined
                );
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`continuous-image-wrap-${opt.id}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const pmEl = rootRef.current?.querySelector('.ProseMirror') as HTMLElement | null;
                      const pmWidth = pmEl?.offsetWidth || 640;
                      const currentW = typeof imgAttrs.width === 'number' ? imgAttrs.width : null;
                      const nextWidth = computeAutoWrapWidthPx(currentW, pmWidth, opt.id);
                      const nextAttrs: Record<string, unknown> = {
                        wrapMode: opt.id,
                        align: wrapModeToLegacyAlign(opt.id),
                      };
                      if (nextWidth !== null) {
                        nextAttrs.width = nextWidth;
                      }
                      if (isFloatingWordImageWrap(opt.id)) {
                        if (typeof imgAttrs.posX !== 'number' || typeof imgAttrs.posY !== 'number') {
                          const selectedWrapEl = rootRef.current?.querySelector(
                            '[data-word-image-wrapper="true"][data-selected="true"]'
                          ) as HTMLElement | null;
                          if (pmEl && selectedWrapEl) {
                            const geo = resolveFloatingAnchorGeometry(selectedWrapEl, pmEl);
                            nextAttrs.posX = geo.initialPosX;
                            nextAttrs.posY = geo.initialPosY;
                          } else {
                            nextAttrs.posX = 24;
                            nextAttrs.posY = 24;
                          }
                        }
                      }
                      const imgNodePos =
                        editor.state.selection instanceof NodeSelection
                          ? editor.state.selection.from
                          : null;
                      const chain = editor.chain().focus().updateAttributes('image', nextAttrs);
                      if (imgNodePos !== null) {
                        chain.setNodeSelection(imgNodePos);
                      }
                      chain.run();
                    }}
                    className={`h-6 px-2 text-[11px] font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      activeMode === opt.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />

              {([25, 50, 75, 100] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  title={`Resize image width to ${pct}% of page`}
                  onClick={() => resizeActiveImageByPercent(pct)}
                  className="h-6 px-1.5 text-[11px] font-mono tabular-nums text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors shrink-0"
                >
                  {pct}%
                </button>
              ))}

              <div className="w-px h-4 bg-slate-200 mx-1 shrink-0" />

              <button
                type="button"
                title="Rotate Image 90° Clockwise"
                onClick={() => {
                  const cur = Number(editor.getAttributes('image').rotateDeg || 0);
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('image', { rotateDeg: (cur + 90) % 360 })
                    .run();
                }}
                className="w-6 h-6 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <select
                aria-label="Crop Image Frame"
                title="Crop / Aspect Frame"
                value={(editor.getAttributes('image').cropPreset as string) || 'none'}
                onChange={(e) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('image', { cropPreset: e.target.value })
                    .run()
                }
                className="h-6 px-1.5 text-[11px] bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer shrink-0 focus:outline-none"
              >
                <option value="none">Original</option>
                <option value="square">1:1 Square</option>
                <option value="landscape">16:9 Wide</option>
                <option value="portrait">3:4 Portrait</option>
                <option value="circle">Circle</option>
              </select>

              <select
                aria-label="Image Drop Shadow"
                title="Image Drop Shadow & Frame"
                value={(editor.getAttributes('image').shadowPreset as string) || 'none'}
                onChange={(e) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('image', { shadowPreset: e.target.value })
                    .run()
                }
                className="h-6 px-1.5 text-[11px] bg-slate-50 border border-slate-200/80 rounded-md cursor-pointer shrink-0 focus:outline-none"
              >
                <option value="none">No Shadow</option>
                <option value="soft">Soft Shadow</option>
                <option value="medium">Elevated</option>
                <option value="frame">Photo Frame</option>
              </select>

              <button
                type="button"
                title="Replace Image"
                onClick={() => imageUploadInputRef.current?.click()}
                className="w-6 h-6 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer transition-colors shrink-0"
              >
                <Replace className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                title="Delete Image"
                onClick={() => editor.chain().focus().deleteSelection().run()}
                className="w-6 h-6 inline-flex items-center justify-center text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Free-Flowing Microsoft Word Document Surface */}
      <div
        ref={editorBodyRef}
        className="relative"
        style={{
          fontFamily: bodyFont,
          fontSize: `${bodySizePx}px`,
        }}
      >
        <EditorContent editor={editor} />

        {/* Live Visual Multi-Page Sheet Boundaries (Pure editor overlay; stripped during Print/PDF) */}
        {pageBreakMarkersPx.map((markerTopPx, idx) => {
          const endedPage = idx + 1;
          const nextPage = idx + 2;
          const totalPages = pageBreakMarkersPx.length + 1;
          return (
            <div
              key={`page-boundary-${endedPage}`}
              aria-hidden="true"
              data-editor-chrome="true"
              data-word-page-gap-overlay="true"
              data-testid={`word-auto-page-boundary-${nextPage}`}
              style={{ top: `${markerTopPx}px` }}
              className="print:hidden no-print pointer-events-none absolute -left-8 -right-8 z-20 select-none"
            >
              <div className="flex items-center justify-between px-8 py-0.5 text-[10px] font-mono tabular-nums text-slate-400 bg-white/95 border-b border-slate-200/90">
                <span className="truncate max-w-[60%]">{footerText?.trim() || ''}</span>
                <span>
                  {showPageNumbers
                    ? `Page ${endedPage} of ${totalPages}`
                    : `End of Page ${endedPage}`}
                </span>
              </div>
              <div className="h-3.5 bg-[#F4F6F9] border-y border-slate-200/90 shadow-inner" />
              <div className="flex items-center justify-between px-8 py-0.5 text-[10px] font-mono tabular-nums text-slate-400 bg-white/95 border-t border-slate-100">
                <span className="truncate max-w-[65%]">{headerText?.trim() || ''}</span>
                <span className="text-[#185ABD] font-medium">Page {nextPage}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
    </WordMergeContext.Provider>
  );
}
