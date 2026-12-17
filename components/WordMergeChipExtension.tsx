'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Search, Trash2 } from 'lucide-react';
import {
  formatMergeTokenLabel,
  resolveMergeTokenValue,
  searchMergeFieldCatalog,
  type MergeFieldGroup,
} from '@/lib/tiptap-merge-chip';

export interface WordMergeContextValue {
  tokenMap: Record<string, string>;
  previewMode: 'merged' | 'tags';
}

export const WordMergeContext = createContext<WordMergeContextValue>({
  tokenMap: {},
  previewMode: 'merged',
});

function MergeTokenNodeView({
  node,
  selected,
  editor,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const { tokenMap, previewMode } = useContext(WordMergeContext);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<MergeFieldGroup | 'All'>('All');
  const wrapperRef = useRef<HTMLSpanElement | null>(null);

  const tokenKey = String(node.attrs.tokenKey || '').trim();
  const label = formatMergeTokenLabel(tokenKey);
  const resolvedValue = resolveMergeTokenValue(tokenKey, tokenMap);
  const isEditable = editor.isEditable;

  useEffect(() => {
    if (!popoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as globalThis.Node)) {
        setPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPopoverOpen(false);
        editor.commands.focus();
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [popoverOpen, editor]);

  const filterTabs: Array<{ id: MergeFieldGroup | 'All'; label: string }> = [
    { id: 'All', label: 'All' },
    { id: 'Student Info', label: 'Student' },
    { id: 'Academic Result', label: 'Result' },
    { id: 'Co-Scholastic', label: 'Co-Schol' },
    { id: 'School & Exam', label: 'School' },
  ];
  const filteredFields = searchMergeFieldCatalog(searchQuery, activeGroup);

  return (
    <NodeViewWrapper
      as="span"
      ref={wrapperRef}
      data-merge-token={tokenKey}
      data-testid={`inline-merge-chip-${tokenKey}`}
      className="relative inline align-baseline"
    >
      <span
        role={isEditable ? 'button' : undefined}
        tabIndex={-1}
        title={
          isEditable
            ? previewMode === 'merged'
              ? `Live field: ${label} (click to swap or press Backspace to remove)`
              : `Field tag: {{${tokenKey}}} — currently "${resolvedValue}" (click to swap)`
            : undefined
        }
        onClick={(e) => {
          if (!isEditable) return;
          e.preventDefault();
          e.stopPropagation();
          setPopoverOpen((v) => {
            if (!v) {
              setSearchQuery('');
              setActiveGroup('All');
            }
            return !v;
          });
        }}
        className={
          previewMode === 'tags'
            ? `inline-flex items-baseline px-1.5 py-[0.5px] mx-[1px] rounded-[4px] bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] text-[0.86em] font-medium leading-tight select-none transition-colors ${
                isEditable ? 'cursor-pointer hover:bg-[#E0E7FF]' : ''
              } ${selected ? 'ring-1 ring-[#185ABD]' : ''}`
            : `inline rounded-[2px] transition-colors ${
                isEditable
                  ? 'cursor-pointer hover:bg-[#EEF2FF] hover:decoration-[#185ABD]/50 hover:underline decoration-dotted underline-offset-2'
                  : ''
              } ${
                selected && isEditable
                  ? 'bg-[#EEF2FF] ring-1 ring-[#185ABD]/70'
                  : ''
              } print:bg-transparent print:no-underline`
        }
      >
        {previewMode === 'tags' ? label : resolvedValue || label}
      </span>

      {popoverOpen && isEditable && (
        <span
          data-editor-chrome="true"
          data-studio-mini-toolbar="true"
          contentEditable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="print:hidden no-print absolute left-0 top-full mt-1.5 z-50 w-64 rounded-xl bg-white border border-slate-200/95 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18),0_2px_6px_rgba(15,23,42,0.06)] p-2 text-left font-sans not-italic font-normal text-slate-800 block"
          style={{ WebkitTextStroke: '0px', lineHeight: 1.35 }}
        >
          <span className="flex items-center justify-between pb-1.5 border-b border-slate-100 mb-1.5">
            <span className="text-[11px] font-semibold text-slate-700 truncate">
              Swap Live Field
            </span>
            <button
              type="button"
              title="Remove live field"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPopoverOpen(false);
                deleteNode();
                editor.commands.focus();
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-red-600 hover:bg-red-50 rounded cursor-pointer transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              Remove
            </button>
          </span>

          <span className="relative block mb-1.5">
            <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student or exam field…"
              className="w-full h-7 pl-6 pr-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#185ABD] focus:bg-white"
            />
          </span>

          <span className="flex items-center gap-1 mb-1.5 overflow-x-auto pb-0.5">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setActiveGroup(tab.id);
                }}
                className={`px-1.5 py-0.5 text-[10px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                  activeGroup === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </span>

          <span className="block max-h-48 overflow-y-auto pr-0.5 space-y-0.5">
            {filteredFields.length === 0 ? (
              <span className="block px-2 py-3 text-[11px] text-slate-400 text-center">
                No matching live fields
              </span>
            ) : (
              filteredFields.map((item) => {
                const isActive = item.key === tokenKey;
                const sampleVal = resolveMergeTokenValue(item.key, tokenMap);
                const showSample = sampleVal && !sampleVal.startsWith('{{');
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      updateAttributes({ tokenKey: item.key });
                      setPopoverOpen(false);
                      editor.commands.focus();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-[11px] rounded-md text-left cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#EEF2FF] text-[#3730A3] font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {showSample && (
                      <span className="text-[10px] text-slate-400 truncate max-w-[90px] tabular-nums">
                        {sampleVal}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </span>
        </span>
      )}
    </NodeViewWrapper>
  );
}

/**
 * TipTap inline atom Node representing a live student/exam mail-merge token.
 * Renders resolved student values in `Live Data` mode without locking editing,
 * and serializes back to canonical `{{Token_Name}}` on save.
 */
export const MergeTokenNode = Node.create({
  name: 'mergeToken',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      tokenKey: {
        default: 'Student_Name',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-merge-token') ||
          element.textContent?.replace(/^\{\{|\}\}$/g, '').trim() ||
          'Student_Name',
        renderHTML: (attributes: { tokenKey?: string }) => {
          const key = String(attributes.tokenKey || 'Student_Name').replace(
            /[^A-Za-z0-9_]/g,
            ''
          );
          return {
            'data-merge-token': key,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-merge-token]',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const key = String(node.attrs.tokenKey || 'Student_Name').replace(/[^A-Za-z0-9_]/g, '');
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-merge-token': key }),
      `{{${key}}}`,
    ];
  },

  renderText({ node }) {
    const key = String(node.attrs.tokenKey || 'Student_Name').replace(/[^A-Za-z0-9_]/g, '');
    return `{{${key}}}`;
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\{\{([A-Za-z0-9_]+)\}\}$/,
        handler: ({ state, range, match }) => {
          const tokenKey = match[1];
          if (!tokenKey) return null;
          const { tr } = state;
          tr.replaceWith(range.from, range.to, this.type.create({ tokenKey }));
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MergeTokenNodeView);
  },
});
