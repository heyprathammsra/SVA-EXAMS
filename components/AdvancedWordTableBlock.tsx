'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  Calculator,
  Columns3,
  Grid2x2,
  Merge,
  PaintBucket,
  Plus,
  RotateCcw,
  Split,
} from 'lucide-react';
import type { WordCustomElementBlock } from '@/lib/report-card-template';
import {
  computeTableColumnWidthPercents,
  getWordCellPaddingClass,
  insertTableColumnAt,
  insertTableRowAt,
  resolveMailMergeText,
} from '@/lib/report-card-template';
import {
  normalizeCellRange,
  TableCellRangeSelection,
  WordAdvancedTableCellMeta,
} from '@/lib/studio-pro-engine';
import {
  clampRowHeightPx,
  computeAdjacentColumnPctResize,
  computeEqualColumnWidthsPct,
  formatPxWithMm,
} from '@/lib/word-table-resize-math';
import {
  applyBorderPresetToTableBlock,
  applyCellStylingToRange,
  mergeSelectedTableCellsInBlock,
  MODERN_TABLE_BORDER_PRESETS,
  SOFT_CELL_SHADING_SWATCHES,
  splitSelectedTableCellInBlock,
} from '@/lib/word-modern-themes';
import {
  evaluateAllTableFormulasInBlock,
  evaluateEnhancedTableFormula,
  TABLE_FORMULA_SNIPPETS,
} from '@/lib/word-report-card-studio';
import StudioRichTextEditor from './StudioRichTextEditor';

export interface AdvancedWordTableBlockProps {
  block: WordCustomElementBlock;
  tokenMap: Record<string, string>;
  previewMode: 'merged' | 'tags';
  editable: boolean;
  isActiveBlock?: boolean;
  selectedCellRange: TableCellRangeSelection | null;
  onSelectCellRange: (range: TableCellRangeSelection) => void;
  onUpdateBlock: (
    updater: (b: WordCustomElementBlock) => WordCustomElementBlock,
    options?: { skipHistory?: boolean }
  ) => void;
  onCommitUndoSnapshot?: () => void;
  onFocusEditor?: (editor: Editor | null) => void;
  onSelectBlock?: () => void;
}

type TableMicroPopover = 'borders' | 'fill' | 'align' | 'formula' | null;

export default function AdvancedWordTableBlock({
  block,
  tokenMap,
  previewMode,
  editable,
  isActiveBlock = false,
  selectedCellRange,
  onSelectCellRange,
  onUpdateBlock,
  onCommitUndoSnapshot,
  onFocusEditor,
  onSelectBlock,
}: AdvancedWordTableBlockProps) {
  const rows = block.tableRows || [];
  const colCount = rows[0]?.cells.length || 2;
  const colWidths =
    block.tableColumnWidthsPct && block.tableColumnWidthsPct.length === colCount
      ? block.tableColumnWidthsPct
      : computeTableColumnWidthPercents(colCount, block.tableColumnRatioPreset);
  const rowHeightsMap = block.tableRowHeightsPx || {};
  const hasCustomRowHeights = Object.keys(rowHeightsMap).length > 0;

  const [isDraggingRange, setIsDraggingRange] = useState(false);
  const [activeResizeCol, setActiveResizeCol] = useState<number | null>(null);
  const [activeResizeRow, setActiveResizeRow] = useState<number | null>(null);
  const [resizeHudText, setResizeHudText] = useState<string | null>(null);
  const [openPopover, setOpenPopover] = useState<TableMicroPopover>(null);
  const [tabFocusTarget, setTabFocusTarget] = useState<{
    key: string;
    seq: number;
  } | null>(null);

  const dragAnchorRef = useRef<{ r: number; c: number } | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openPopover]);

  const cellPadClass = getWordCellPaddingClass(block.paddingSize || 'compact');
  const defaultBorderColor = block.borderColor || '#000000';
  const defaultBorderWidth = block.borderWidthPx ?? 1;
  const defaultBorderStyle =
    block.borderStyle === 'none'
      ? 'none'
      : block.borderStyle === 'dashed'
      ? 'dashed'
      : block.borderStyle === 'double'
      ? 'double'
      : 'solid';

  const activeRange =
    selectedCellRange && selectedCellRange.blockId === block.id
      ? normalizeCellRange(selectedCellRange)
      : null;

  const hasMultiCellSelection = Boolean(
    activeRange &&
      (activeRange.maxRow > activeRange.minRow || activeRange.maxCol > activeRange.minCol)
  );
  const activeAnchorMeta = activeRange
    ? block.tableCellMeta?.[`${activeRange.minRow}:${activeRange.minCol}`]
    : undefined;
  const canSplitActiveCell = Boolean(
    activeAnchorMeta &&
      ((activeAnchorMeta.rowSpan || 1) > 1 || (activeAnchorMeta.colSpan || 1) > 1)
  );

  const isCellInSelection = (r: number, c: number) => {
    if (!activeRange) return false;
    return (
      r >= activeRange.minRow &&
      r <= activeRange.maxRow &&
      c >= activeRange.minCol &&
      c <= activeRange.maxCol
    );
  };

  const handleCellMouseDown = (r: number, c: number, e: React.MouseEvent) => {
    if (!editable) return;
    onSelectBlock?.();
    if (e.shiftKey && activeRange) {
      e.preventDefault();
      onSelectCellRange({
        blockId: block.id,
        startRow: activeRange.minRow,
        startCol: activeRange.minCol,
        endRow: r,
        endCol: c,
      });
      return;
    }
    dragAnchorRef.current = { r, c };
    setIsDraggingRange(true);
    onSelectCellRange({
      blockId: block.id,
      startRow: r,
      startCol: c,
      endRow: r,
      endCol: c,
    });
  };

  const handleCellMouseEnter = (r: number, c: number) => {
    if (!editable || !isDraggingRange || !dragAnchorRef.current) return;
    onSelectCellRange({
      blockId: block.id,
      startRow: dragAnchorRef.current.r,
      startCol: dragAnchorRef.current.c,
      endRow: r,
      endCol: c,
    });
  };

  const handleMouseUp = () => {
    if (isDraggingRange) {
      setIsDraggingRange(false);
    }
  };

  const handleTabNavigateCell = (fromRow: number, fromCol: number, dir: 'tab' | 'shift-tab') => {
    const visibleCoords: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < rows.length; r++) {
      const isMergedTop = Boolean(block.firstRowMergedBanner && r === 0);
      for (let c = 0; c < rows[r].cells.length; c++) {
        if (isMergedTop && c > 0) continue;
        if (block.tableCellMeta?.[`${r}:${c}`]?.mergedInto) continue;
        visibleCoords.push({ r, c });
      }
    }
    const idx = visibleCoords.findIndex((pt) => pt.r === fromRow && pt.c === fromCol);
    if (idx < 0) return;

    const nextIdx = dir === 'tab' ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < visibleCoords.length) {
      const target = visibleCoords[nextIdx];
      onSelectCellRange({
        blockId: block.id,
        startRow: target.r,
        startCol: target.c,
        endRow: target.r,
        endCol: target.c,
      });
      setTabFocusTarget((prev) => ({
        key: `${target.r}:${target.c}`,
        seq: (prev?.seq || 0) + 1,
      }));
    } else if (dir === 'tab' && nextIdx >= visibleCoords.length) {
      // Pressing Tab on the very last cell appends a new row automatically like MS Word
      onCommitUndoSnapshot?.();
      const newRowIdx = rows.length;
      onUpdateBlock(
        (b) => insertTableRowAt(b, Math.max(0, (b.tableRows || []).length - 1), 'below'),
        { skipHistory: true }
      );
      onSelectCellRange({
        blockId: block.id,
        startRow: newRowIdx,
        startCol: 0,
        endRow: newRowIdx,
        endCol: 0,
      });
      setTabFocusTarget((prev) => ({
        key: `${newRowIdx}:0`,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  };

  const startColumnResize = (colIdx: number, e: React.PointerEvent) => {
    if (!editable || !tableRef.current || colIdx >= colCount - 1) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectBlock?.();
    onCommitUndoSnapshot?.();

    const tableWidth = tableRef.current.getBoundingClientRect().width || 600;
    const startX = e.clientX;
    const initialWidths = [...colWidths];

    setActiveResizeCol(colIdx);
    setResizeHudText(
      `Col ${colIdx + 1}: ${initialWidths[colIdx]}% · Col ${colIdx + 2}: ${initialWidths[colIdx + 1]}%`
    );

    const onMove = (ev: PointerEvent) => {
      const deltaPct = ((ev.clientX - startX) / Math.max(120, tableWidth)) * 100;
      const updated = computeAdjacentColumnPctResize(initialWidths, colIdx, deltaPct, 8);
      setResizeHudText(
        `Col ${colIdx + 1}: ${updated[colIdx]}% · Col ${colIdx + 2}: ${updated[colIdx + 1]}%`
      );
      onUpdateBlock(
        (b) => ({
          ...b,
          tableColumnWidthsPct: updated,
        }),
        { skipHistory: true }
      );
    };

    const onUp = () => {
      setActiveResizeCol(null);
      setResizeHudText(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startRowResize = (rowIdx: number, rowId: string, e: React.PointerEvent) => {
    if (!editable || !tableRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectBlock?.();
    onCommitUndoSnapshot?.();

    const trEl = (e.currentTarget as HTMLElement).closest('tr') as HTMLTableRowElement | null;
    const tableRect = tableRef.current.getBoundingClientRect();
    const tableOffsetW = tableRef.current.offsetWidth || tableRect.width || 600;
    const visualScale = Math.max(0.25, tableRect.width / Math.max(1, tableOffsetW));

    const startY = e.clientY;
    const startHeightPx =
      rowHeightsMap[rowId] ?? (trEl ? Math.round(trEl.offsetHeight) : 32);

    setActiveResizeRow(rowIdx);
    setResizeHudText(`Row ${rowIdx + 1} · ${formatPxWithMm(startHeightPx)}`);

    const onMove = (ev: PointerEvent) => {
      const dyUnscaled = (ev.clientY - startY) / visualScale;
      const nextHeight = clampRowHeightPx(startHeightPx + dyUnscaled);
      setResizeHudText(`Row ${rowIdx + 1} · ${formatPxWithMm(nextHeight)}`);
      onUpdateBlock(
        (b) => ({
          ...b,
          tableRowHeightsPx: {
            ...(b.tableRowHeightsPx || {}),
            [rowId]: nextHeight,
          },
        }),
        { skipHistory: true }
      );
    };

    const onUp = () => {
      setActiveResizeRow(null);
      setResizeHudText(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const getEffectiveTargetRange = (): TableCellRangeSelection => {
    if (activeRange) {
      return {
        blockId: block.id,
        startRow: activeRange.minRow,
        startCol: activeRange.minCol,
        endRow: activeRange.maxRow,
        endCol: activeRange.maxCol,
      };
    }
    return {
      blockId: block.id,
      startRow: 0,
      startCol: 0,
      endRow: Math.max(0, rows.length - 1),
      endCol: Math.max(0, colCount - 1),
    };
  };

  const handleQuickAddRow = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onCommitUndoSnapshot?.();
    onUpdateBlock(
      (b) => insertTableRowAt(b, Math.max(0, (b.tableRows || []).length - 1), 'below'),
      { skipHistory: true }
    );
  };

  const handleQuickAddCol = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onCommitUndoSnapshot?.();
    onUpdateBlock(
      (b) => {
        const currentCols = b.tableRows?.[0]?.cells.length || colCount;
        const updated = insertTableColumnAt(b, Math.max(0, currentCols - 1), 'right');
        const nextColCount = updated.tableRows?.[0]?.cells.length || currentCols + 1;
        return {
          ...updated,
          tableColumnWidthsPct: computeEqualColumnWidthsPct(nextColCount),
        };
      },
      { skipHistory: true }
    );
  };

  const handleDistributeColumnsEvenly = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onCommitUndoSnapshot?.();
    const equalWidths = computeEqualColumnWidthsPct(colCount);
    onUpdateBlock(
      (b) => ({
        ...b,
        tableColumnWidthsPct: equalWidths,
      }),
      { skipHistory: true }
    );
  };

  const handleResetRowHeights = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onCommitUndoSnapshot?.();
    onUpdateBlock(
      (b) => ({
        ...b,
        tableRowHeightsPx: undefined,
      }),
      { skipHistory: true }
    );
  };

  return (
    <div
      ref={rootRef}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className="relative w-full group/advtable"
    >
      {/* Live Column/Row Resize Measurement HUD */}
      {resizeHudText && (
        <div
          data-editor-chrome="true"
          data-testid={`advanced-table-resize-hud-${block.id}`}
          className="print:hidden no-print pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-[10px] font-mono font-medium tabular-nums px-2 py-0.5 rounded-md shadow-md whitespace-nowrap"
          style={{ WebkitTextStroke: '0px' }}
        >
          {resizeHudText}
        </div>
      )}

      {/* Edge-Hover +Row & +Column Quick Handles */}
      {editable && (
        <>
          <button
            type="button"
            data-editor-chrome="true"
            title="Add Row at Bottom"
            aria-label="Add Row"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handleQuickAddRow}
            className="print:hidden no-print opacity-0 group-hover/advtable:opacity-95 hover:!opacity-100 absolute -bottom-2.5 left-2 z-30 w-5 h-5 rounded-full bg-white border border-slate-300 text-slate-600 hover:bg-[#185ABD] hover:text-white hover:border-[#185ABD] shadow-xs inline-flex items-center justify-center cursor-pointer transition-all"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-editor-chrome="true"
            title="Add Column on Right"
            aria-label="Add Column"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handleQuickAddCol}
            className="print:hidden no-print opacity-0 group-hover/advtable:opacity-95 hover:!opacity-100 absolute top-2 -right-2.5 z-30 w-5 h-5 rounded-full bg-white border border-slate-300 text-slate-600 hover:bg-[#185ABD] hover:text-white hover:border-[#185ABD] shadow-xs inline-flex items-center justify-center cursor-pointer transition-all"
          >
            <Plus className="w-3 h-3" />
          </button>
        </>
      )}

      <table
        ref={tableRef}
        data-testid={`advanced-word-table-${block.id}`}
        className="w-full border-collapse table-fixed"
        style={{
          border:
            block.borderStyle === 'none'
              ? 'none'
              : block.borderStyle === 'double'
              ? `3px double ${defaultBorderColor}`
              : block.borderStyle === 'thick'
              ? `2.5px solid ${defaultBorderColor}`
              : `${defaultBorderWidth}px ${defaultBorderStyle} ${defaultBorderColor}`,
        }}
      >
        <colgroup>
          {colWidths.map((w, idx) => (
            <col key={`col-${idx}`} style={{ width: `${w}%` }} />
          ))}
        </colgroup>
        <tbody>
          {rows.map((row, rIdx) => {
            const isMergedTopBanner = block.firstRowMergedBanner && rIdx === 0;
            const isHeaderRow =
              rIdx === 0 || (block.firstRowMergedBanner && rIdx === 1);
            const isHighlightedLast =
              block.highlightLastRow && rIdx === rows.length - 1 && rows.length > 1;
            const customRowHeight = rowHeightsMap[row.id];

            return (
              <tr
                key={row.id}
                style={{
                  height: customRowHeight ? `${customRowHeight}px` : undefined,
                }}
              >
                {row.cells.map((cellText, cIdx) => {
                  if (isMergedTopBanner && cIdx > 0) return null;
                  const cellKey = `${rIdx}:${cIdx}`;
                  const meta: WordAdvancedTableCellMeta | undefined =
                    block.tableCellMeta?.[cellKey];
                  if (meta?.mergedInto) return null;

                  const legacyStyle = block.cellStyles?.[cellKey];
                  const rowSpan = meta?.rowSpan || 1;
                  const colSpan = isMergedTopBanner ? colCount : meta?.colSpan || 1;
                  const rightEdgeColIdx = cIdx + colSpan - 1;
                  const canResizeRightBorder =
                    editable && rightEdgeColIdx < colCount - 1 && !isMergedTopBanner;
                  const inSelection = editable && isCellInSelection(rIdx, cIdx);

                  const defaultBg = isHeaderRow
                    ? block.tableHeaderShading || '#EEF2FF'
                    : isHighlightedLast
                    ? block.tableHeaderShading || '#F1F5F9'
                    : rIdx % 2 === 1 && block.tableZebraColor
                    ? block.tableZebraColor
                    : block.backgroundColor || '#FFFFFF';

                  const cellBg = legacyStyle?.bgColor || defaultBg;
                  const cellColor =
                    legacyStyle?.textColor ||
                    (isHeaderRow ? block.tableHeaderTextColor || block.textColor : block.textColor) ||
                    '#0F172A';

                  const edgeCss = (
                    edge?: { style: string; widthPx: number; color: string }
                  ) => {
                    if (!edge) {
                      return block.borderStyle === 'none'
                        ? 'none'
                        : `${defaultBorderWidth}px ${
                            defaultBorderStyle === 'double' ? 'solid' : defaultBorderStyle
                          } ${defaultBorderColor}`;
                    }
                    if (edge.style === 'none' || edge.widthPx <= 0) return 'none';
                    return `${edge.widthPx}px ${edge.style} ${edge.color}`;
                  };

                  return (
                    <td
                      key={cellKey}
                      rowSpan={rowSpan}
                      colSpan={colSpan}
                      onMouseDown={(e) => handleCellMouseDown(rIdx, cIdx, e)}
                      onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                      className={`relative tabular-nums ${cellPadClass} ${
                        inSelection ? 'ring-1 ring-inset ring-[#185ABD]' : ''
                      }`}
                      style={{
                        backgroundColor: inSelection ? '#DBEAFE' : cellBg,
                        color: cellColor,
                        verticalAlign: meta?.vAlign || 'middle',
                        textAlign:
                          legacyStyle?.align ||
                          (isMergedTopBanner
                            ? 'center'
                            : block.alignment === 'justify'
                            ? 'left'
                            : block.alignment || 'center'),
                        fontWeight:
                          legacyStyle?.bold ?? (isHeaderRow || isHighlightedLast || block.bold)
                            ? 700
                            : 400,
                        fontSize: `${block.fontSizePx || 13}px`,
                        fontFamily: block.fontFamily,
                        borderTop: edgeCss(meta?.borders?.top),
                        borderRight: edgeCss(meta?.borders?.right),
                        borderBottom: edgeCss(meta?.borders?.bottom),
                        borderLeft: edgeCss(meta?.borders?.left),
                      }}
                    >
                      {meta?.diagonalSplit ? (
                        <div
                          data-testid={`diagonal-cell-${rIdx}-${cIdx}`}
                          className="relative w-full min-h-[38px] overflow-hidden"
                        >
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          >
                            <line
                              x1="0"
                              y1="0"
                              x2="100"
                              y2="100"
                              stroke={meta.diagonalSplit.lineColor || '#334155'}
                              strokeWidth="1.5"
                            />
                          </svg>
                          <div className="relative z-10 flex justify-end text-[0.78em] font-bold leading-tight pr-0.5">
                            {editable ? (
                              <input
                                type="text"
                                aria-label="Diagonal Top-Right Label"
                                value={meta.diagonalSplit.topRightLabel}
                                onClick={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  onUpdateBlock((b) => ({
                                    ...b,
                                    tableCellMeta: {
                                      ...(b.tableCellMeta || {}),
                                      [cellKey]: {
                                        ...(b.tableCellMeta?.[cellKey] || {}),
                                        diagonalSplit: {
                                          ...(b.tableCellMeta?.[cellKey]?.diagonalSplit || {
                                            topRightLabel: '',
                                            bottomLeftLabel: 'SUBJECT',
                                          }),
                                          topRightLabel: val,
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className="w-1/2 text-right bg-transparent focus:bg-white/80 focus:outline-none text-[10px] font-bold"
                              />
                            ) : (
                              <span>
                                {resolveMailMergeText(
                                  meta.diagonalSplit.topRightLabel,
                                  tokenMap,
                                  previewMode
                                )}
                              </span>
                            )}
                          </div>
                          <div className="relative z-10 flex justify-start text-[0.78em] font-bold leading-tight mt-2 pl-0.5">
                            {editable ? (
                              <input
                                type="text"
                                aria-label="Diagonal Bottom-Left Label"
                                value={meta.diagonalSplit.bottomLeftLabel}
                                onClick={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  onUpdateBlock((b) => ({
                                    ...b,
                                    tableCellMeta: {
                                      ...(b.tableCellMeta || {}),
                                      [cellKey]: {
                                        ...(b.tableCellMeta?.[cellKey] || {}),
                                        diagonalSplit: {
                                          ...(b.tableCellMeta?.[cellKey]?.diagonalSplit || {
                                            topRightLabel: 'TERM',
                                            bottomLeftLabel: '',
                                          }),
                                          bottomLeftLabel: val,
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className="w-1/2 text-left bg-transparent focus:bg-white/80 focus:outline-none text-[10px] font-bold"
                              />
                            ) : (
                              <span>
                                {resolveMailMergeText(
                                  meta.diagonalSplit.bottomLeftLabel,
                                  tokenMap,
                                  previewMode
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <StudioRichTextEditor
                          richHtml={meta?.richHtml}
                          plainText={cellText}
                          tokenMap={tokenMap}
                          previewMode={previewMode}
                          editable={editable}
                          compact
                          placeholder="Type..."
                          autoFocusRequestKey={
                            tabFocusTarget?.key === cellKey ? tabFocusTarget.seq : undefined
                          }
                          onNavigateKey={(dir) => handleTabNavigateCell(rIdx, cIdx, dir)}
                          onActivate={() => {
                            onSelectBlock?.();
                            onSelectCellRange({
                              blockId: block.id,
                              startRow: rIdx,
                              startCol: cIdx,
                              endRow: rIdx,
                              endCol: cIdx,
                            });
                          }}
                          onFocusEditor={onFocusEditor}
                          onChange={(nextHtml, nextPlain) => {
                            onUpdateBlock((b) => ({
                              ...b,
                              tableRows: (b.tableRows || []).map((tr, ri) =>
                                ri === rIdx
                                  ? {
                                      ...tr,
                                      cells: tr.cells.map((ct, ci) =>
                                        ci === cIdx ? nextPlain : ct
                                      ),
                                    }
                                  : tr
                              ),
                              tableCellMeta: {
                                ...(b.tableCellMeta || {}),
                                [cellKey]: {
                                  ...(b.tableCellMeta?.[cellKey] || {}),
                                  richHtml: nextHtml,
                                },
                              },
                            }));
                          }}
                        />
                      )}

                      {/* Draggable Column Resize Handle on EVERY row */}
                      {canResizeRightBorder && (
                        <div
                          data-editor-chrome="true"
                          data-testid={`col-resize-handle-${block.id}-${rIdx}-${rightEdgeColIdx}`}
                          onPointerDown={(e) => startColumnResize(rightEdgeColIdx, e)}
                          title="Drag border to resize column width"
                          className={`print:hidden no-print absolute top-0 right-[-3px] bottom-0 w-1.5 cursor-col-resize z-20 transition-colors ${
                            activeResizeCol === rightEdgeColIdx
                              ? 'bg-[#185ABD]'
                              : 'hover:bg-[#185ABD]/55'
                          }`}
                        />
                      )}

                      {/* Draggable Row Height Handle on EVERY row's bottom border */}
                      {editable && rowSpan === 1 && (
                        <div
                          data-editor-chrome="true"
                          data-testid={`row-resize-handle-${block.id}-${rIdx}`}
                          onPointerDown={(e) => startRowResize(rIdx, row.id, e)}
                          title="Drag bottom border to adjust row height"
                          className={`print:hidden no-print absolute left-0 right-0 bottom-[-3px] h-1.5 cursor-row-resize z-20 transition-colors ${
                            activeResizeRow === rIdx
                              ? 'bg-[#185ABD]'
                              : 'hover:bg-[#185ABD]/45'
                          }`}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Pro Table On-Canvas Micro-Bar (Borders, Fill, 9-Pt Align, Banded, Merge/Split, Distribute) */}
      {editable && isActiveBlock && (
        <div
          data-editor-chrome="true"
          data-testid={`advanced-table-micro-bar-${block.id}`}
          className="print:hidden no-print absolute -bottom-8 right-0 z-30 inline-flex items-center gap-0.5 bg-white/98 backdrop-blur-xs border border-slate-200/95 rounded-lg shadow-sm px-1.5 py-0.5 text-[10px] font-sans text-slate-700"
          style={{ WebkitTextStroke: '0px' }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Borders Studio Popover */}
          <div className="relative">
            <button
              type="button"
              title="Table Border Presets"
              onClick={() => setOpenPopover((v) => (v === 'borders' ? null : 'borders'))}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                openPopover === 'borders'
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Grid2x2 className="w-3 h-3" />
              <span>Borders</span>
            </button>
            {openPopover === 'borders' && (
              <div className="absolute right-0 bottom-full mb-1.5 z-50 w-52 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-0.5">
                {MODERN_TABLE_BORDER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onCommitUndoSnapshot?.();
                      onUpdateBlock(
                        (b) => applyBorderPresetToTableBlock(b, preset.id),
                        { skipHistory: true }
                      );
                      setOpenPopover(null);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    <div className="text-[11px] font-semibold text-slate-800">{preset.label}</div>
                    <div className="text-[10px] text-slate-500 leading-tight">
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Soft-Accent Cell Shading Popover */}
          <div className="relative">
            <button
              type="button"
              title="Cell Shading Color"
              onClick={() => setOpenPopover((v) => (v === 'fill' ? null : 'fill'))}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                openPopover === 'fill'
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <PaintBucket className="w-3 h-3" />
              <span>Fill</span>
            </button>
            {openPopover === 'fill' && (
              <div className="absolute right-0 bottom-full mb-1.5 z-50 w-44 bg-white border border-slate-200 rounded-xl shadow-lg p-2">
                <div className="text-[10px] font-semibold text-slate-500 mb-1.5">
                  Cell Shading ({activeRange ? 'Selected Cells' : 'All Cells'})
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {SOFT_CELL_SHADING_SWATCHES.map((sw) => (
                    <button
                      key={sw.label}
                      type="button"
                      title={sw.label}
                      onClick={() => {
                        onCommitUndoSnapshot?.();
                        const targetRange = getEffectiveTargetRange();
                        onUpdateBlock(
                          (b) =>
                            applyCellStylingToRange(b, targetRange, {
                              bgColor: sw.bgHex || null,
                              textColor: sw.textHex || null,
                            }),
                          { skipHistory: true }
                        );
                        setOpenPopover(null);
                      }}
                      className="w-5 h-5 rounded border border-slate-300 hover:scale-110 transition-transform cursor-pointer"
                      style={{ backgroundColor: sw.bgHex || '#FFFFFF' }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 9-Point Alignment Matrix Popover */}
          <div className="relative">
            <button
              type="button"
              title="9-Point Cell Alignment"
              onClick={() => setOpenPopover((v) => (v === 'align' ? null : 'align'))}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                openPopover === 'align'
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <AlignCenter className="w-3 h-3" />
              <span>Align</span>
            </button>
            {openPopover === 'align' && (
              <div className="absolute right-0 bottom-full mb-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-lg p-2">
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
                          onCommitUndoSnapshot?.();
                          const targetRange = getEffectiveTargetRange();
                          onUpdateBlock(
                            (b) =>
                              applyCellStylingToRange(b, targetRange, {
                                hAlign,
                                vAlign,
                              }),
                            { skipHistory: true }
                          );
                          setOpenPopover(null);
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

          {/* Banded Zebra Toggle */}
          <button
            type="button"
            title="Toggle subtle alternating row striping"
            onClick={() => {
              onCommitUndoSnapshot?.();
              onUpdateBlock(
                (b) => ({
                  ...b,
                  tableZebraColor: b.tableZebraColor ? '' : '#F8FAFC',
                }),
                { skipHistory: true }
              );
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
              block.tableZebraColor
                ? 'bg-slate-900 text-white font-medium'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            Banded
          </button>

          {/* Merge / Split Cells */}
          {hasMultiCellSelection && activeRange && (
            <button
              type="button"
              title="Merge Selected Cells"
              onClick={() => {
                onCommitUndoSnapshot?.();
                onUpdateBlock(
                  (b) =>
                    mergeSelectedTableCellsInBlock(b, {
                      blockId: block.id,
                      startRow: activeRange.minRow,
                      startCol: activeRange.minCol,
                      endRow: activeRange.maxRow,
                      endCol: activeRange.maxCol,
                    }),
                  { skipHistory: true }
                );
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF] font-medium cursor-pointer transition-colors whitespace-nowrap"
            >
              <Merge className="w-3 h-3" />
              <span>Merge</span>
            </button>
          )}
          {canSplitActiveCell && activeRange && (
            <button
              type="button"
              title="Split Merged Cell"
              onClick={() => {
                onCommitUndoSnapshot?.();
                onUpdateBlock(
                  (b) => splitSelectedTableCellInBlock(b, activeRange.minRow, activeRange.minCol),
                  { skipHistory: true }
                );
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Split className="w-3 h-3" />
              <span>Split</span>
            </button>
          )}

          {/* Phase 15: Live Table Formula Studio (fx) Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="table-micro-formula-btn"
              title="Insert or Recalculate Table Formulas (=SUM, =AVERAGE, =MAX, =MIN, =PERCENT)"
              onClick={() => setOpenPopover((v) => (v === 'formula' ? null : 'formula'))}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                openPopover === 'formula'
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Calculator className="w-3 h-3" />
              <span>fx</span>
            </button>
            {openPopover === 'formula' && (
              <div className="absolute right-0 bottom-full mb-1.5 z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                <div className="flex items-center justify-between px-1.5 pt-0.5 pb-1 border-b border-slate-100">
                  <span className="text-[10px] font-semibold text-slate-500">
                    Live Table Formulas
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onCommitUndoSnapshot?.();
                      onUpdateBlock(
                        (b) => evaluateAllTableFormulasInBlock(b).block,
                        { skipHistory: true }
                      );
                      setOpenPopover(null);
                    }}
                    className="text-[10px] font-semibold text-[#185ABD] hover:underline cursor-pointer"
                  >
                    Recalculate All
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {TABLE_FORMULA_SNIPPETS.map((sn) => (
                    <button
                      key={sn.formula}
                      type="button"
                      onClick={() => {
                        const targetR = activeRange ? activeRange.minRow : Math.max(0, rows.length - 1);
                        const targetC = activeRange ? activeRange.minCol : Math.max(0, colCount - 1);
                        onCommitUndoSnapshot?.();
                        onUpdateBlock(
                          (b) => {
                            const curRows = b.tableRows || [];
                            const matrix = curRows.map((r) => [...r.cells]);
                            const computed = evaluateEnhancedTableFormula(
                              sn.formula,
                              matrix,
                              targetR,
                              targetC
                            );
                            const nextRows = curRows.map((r, rIdx) =>
                              rIdx === targetR
                                ? {
                                    ...r,
                                    cells: r.cells.map((cell, cIdx) =>
                                      cIdx === targetC ? computed : cell
                                    ),
                                  }
                                : r
                            );
                            const cellKey = `${targetR}:${targetC}`;
                            const nextMeta = { ...(b.tableCellMeta || {}) };
                            if (nextMeta[cellKey]?.richHtml) {
                              const cleanedMeta = { ...nextMeta[cellKey] };
                              delete cleanedMeta.richHtml;
                              nextMeta[cellKey] = cleanedMeta;
                            }
                            return { ...b, tableRows: nextRows, tableCellMeta: nextMeta };
                          },
                          { skipHistory: true }
                        );
                        setOpenPopover(null);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-slate-100 text-left cursor-pointer transition-colors"
                      title={sn.description}
                    >
                      <span className="text-[11px] font-medium text-slate-800">{sn.label}</span>
                      <span className="text-[10px] font-mono text-slate-500">{sn.formula}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="w-px h-3.5 bg-slate-200 mx-0.5" />

          <button
            type="button"
            title="Distribute all columns evenly"
            onClick={handleDistributeColumnsEvenly}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Columns3 className="w-3 h-3" />
            <span>Even</span>
          </button>
          {hasCustomRowHeights && (
            <button
              type="button"
              title="Reset all custom row heights to auto"
              onClick={handleResetRowHeights}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
