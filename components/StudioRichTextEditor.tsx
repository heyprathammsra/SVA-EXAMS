'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Editor, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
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
  Bold,
  Highlighter,
  Italic,
  RemoveFormatting,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Underline as UnderlineIcon,
} from 'lucide-react';
import {
  resolveMailMergeRichHtml,
  sanitizeRichHtml,
  stripRichHtmlToPlainText,
} from '@/lib/studio-pro-engine';
import { cleanPastedWordHtml } from '@/lib/word-paste-cleaner';
import {
  findWordBoundsAtOffset,
  hydrateMustacheTokensToChips,
  MERGE_FIELD_CATALOG,
  serializeChipsToMustacheHtml,
} from '@/lib/tiptap-merge-chip';
import { MergeTokenNode, WordMergeContext } from './WordMergeChipExtension';

export interface StudioRichTextEditorProps {
  /** Stored sanitized HTML (takes precedence over plainText when present) */
  richHtml?: string;
  /** Plain-text fallback / synchronized mirror */
  plainText: string;
  /** Live student mail-merge token map */
  tokenMap: Record<string, string>;
  /** 'merged' renders real student data; 'tags' renders blue design chips */
  previewMode: 'merged' | 'tags';
  /** Whether the user is actively editing on the canvas (false in PDF/print preview) */
  editable: boolean;
  /** Placeholder shown when empty */
  placeholder?: string;
  /** Single-line heading/cell mode prevents unnecessary extra spacing */
  compact?: boolean;
  /** Inherited CSS styles from the parent block */
  style?: React.CSSProperties;
  className?: string;
  /** Called whenever rich HTML or plain text changes */
  onChange: (nextHtml: string, nextPlainText: string) => void;
  /** Called when this editor receives focus so the top Ribbon binds to it */
  onFocusEditor?: (editor: Editor | null) => void;
  /** Optional double-click or click handler */
  onActivate?: () => void;
  /** External counter incremented when keyboard Tab/Shift+Tab enters this cell */
  autoFocusRequestKey?: number;
  /** Optional Tab / Shift+Tab navigation callback for spreadsheet-smooth table flow */
  onNavigateKey?: (dir: 'tab' | 'shift-tab') => void;
}

function escapeToParagraphHtml(plain: string): string {
  if (!plain) return '<p></p>';
  const escaped = plain
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\r?\n/)
    .map((line) => `<p>${line || '<br/>'}</p>`)
    .join('');
}

const PROSE_RESET_CLASSES =
  '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:m-0 [&_h1]:text-[1.45em] [&_h1]:font-bold [&_h1]:m-0 [&_h2]:text-[1.2em] [&_h2]:font-bold [&_h2]:m-0 [&_h3]:text-[1.05em] [&_h3]:font-semibold [&_h3]:m-0';

export default function StudioRichTextEditor({
  richHtml,
  plainText,
  tokenMap,
  previewMode,
  editable,
  placeholder = 'Click to type...',
  compact = false,
  style,
  className = '',
  onChange,
  onFocusEditor,
  onActivate,
  autoFocusRequestKey,
  onNavigateKey,
}: StudioRichTextEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [toolbarPlacement, setToolbarPlacement] = useState<'above' | 'below'>('above');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedHtmlRef = useRef<string>('');
  const pendingClickRef = useRef<{ x: number; y: number; selectWord: boolean } | null>(null);
  const lastAutoFocusKeyRef = useRef<number>(autoFocusRequestKey || 0);
  const onNavigateKeyRef = useRef(onNavigateKey);
  onNavigateKeyRef.current = onNavigateKey;

  const effectiveSourceHtml =
    richHtml && richHtml.trim().length > 0
      ? sanitizeRichHtml(richHtml)
      : escapeToParagraphHtml(plainText);

  const hydratedSourceHtml = useMemo(
    () => hydrateMustacheTokensToChips(effectiveSourceHtml),
    [effectiveSourceHtml]
  );

  const mergeContextValue = useMemo(
    () => ({ tokenMap, previewMode }),
    [tokenMap, previewMode]
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: editable && isEditing,
    content: hydratedSourceHtml,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      MergeTokenNode,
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
      attributes: {
        class: `outline-none focus:outline-none prose-none ${PROSE_RESET_CLASSES}`,
      },
      handlePaste: (_view, event) => {
        const htmlClip = event.clipboardData?.getData('text/html') || '';
        if (
          htmlClip &&
          editor &&
          (/Mso[A-Za-z]|urn:schemas-microsoft-com|docs-internal-guid|mso-/i.test(htmlClip) ||
            /<style[\s>]|<script[\s>]/i.test(htmlClip))
        ) {
          const cleaned = hydrateMustacheTokensToChips(
            sanitizeRichHtml(cleanPastedWordHtml(htmlClip))
          );
          if (cleaned) {
            event.preventDefault();
            editor.chain().focus().insertContent(cleaned).run();
            return true;
          }
        }
        return false;
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Tab' && onNavigateKeyRef.current) {
          event.preventDefault();
          setHasSelection(false);
          setIsEditing(false);
          onNavigateKeyRef.current(event.shiftKey ? 'shift-tab' : 'tab');
          return true;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setHasSelection(false);
          setIsEditing(false);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const canonicalHtml = sanitizeRichHtml(serializeChipsToMustacheHtml(ed.getHTML()));
      lastCommittedHtmlRef.current = canonicalHtml;
      const nextPlain = stripRichHtmlToPlainText(canonicalHtml);
      onChange(canonicalHtml, nextPlain);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to } = ed.state.selection;
      const selectedNow = to > from;
      setHasSelection(selectedNow);
      if (selectedNow && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const rulerEl = document.querySelector('[data-testid="interactive-top-ruler"]');
        const safeTop = rulerEl ? rulerEl.getBoundingClientRect().bottom + 44 : 152;
        setToolbarPlacement(rect.top < safeTop ? 'below' : 'above');
      }
    },
    onFocus: ({ editor: ed }) => {
      onFocusEditor?.(ed);
    },
    onBlur: ({ event }) => {
      // Keep editor alive if user clicked the top Ribbon or floating toolbar
      const related = event?.relatedTarget as HTMLElement | null;
      if (
        related &&
        (related.closest('[data-studio-ribbon="true"]') ||
          related.closest('[data-studio-mini-toolbar="true"]') ||
          related.closest('[data-studio-chip-tray="true"]'))
      ) {
        return;
      }
      setHasSelection(false);
      setIsEditing(false);
    },
  });

  // Sync external updates (e.g. Undo/Redo or Data Chip insertion from outside)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (effectiveSourceHtml !== lastCommittedHtmlRef.current) {
      const currentCanonicalHtml = sanitizeRichHtml(
        serializeChipsToMustacheHtml(editor.getHTML())
      );
      if (currentCanonicalHtml !== effectiveSourceHtml) {
        editor.commands.setContent(hydratedSourceHtml, { emitUpdate: false });
      }
      lastCommittedHtmlRef.current = effectiveSourceHtml;
    }
  }, [editor, effectiveSourceHtml, hydratedSourceHtml]);

  // Activate edit mode when keyboard Tab / Shift+Tab jumps into this cell
  useEffect(() => {
    if (!editable || !autoFocusRequestKey) return;
    if (autoFocusRequestKey !== lastAutoFocusKeyRef.current) {
      lastAutoFocusKeyRef.current = autoFocusRequestKey;
      pendingClickRef.current = null;
      setIsEditing(true);
    }
  }, [editable, autoFocusRequestKey]);

  // Exact Coordinate-Mapped Caret Placement on zero-shift activation
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(editable && isEditing);
    if (!editable || !isEditing) return;

    const coords = pendingClickRef.current;
    pendingClickRef.current = null;

    const rafId = window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      if (coords) {
        try {
          const hit = editor.view.posAtCoords({ left: coords.x, top: coords.y });
          if (hit && typeof hit.pos === 'number') {
            if (coords.selectWord) {
              const $pos = editor.state.doc.resolve(hit.pos);
              const parentText = $pos.parent.textContent || '';
              const localOffset = $pos.parentOffset;
              const bounds = findWordBoundsAtOffset(parentText, localOffset);
              const blockStart = $pos.start();
              if (bounds.end > bounds.start) {
                editor
                  .chain()
                  .focus()
                  .setTextSelection({
                    from: blockStart + bounds.start,
                    to: blockStart + bounds.end,
                  })
                  .run();
                onFocusEditor?.(editor);
                return;
              }
            }
            editor.chain().focus().setTextSelection(hit.pos).run();
            onFocusEditor?.(editor);
            return;
          }
        } catch {
          // Fall back gracefully to end-of-block focus
        }
      }
      editor.commands.focus('end');
      onFocusEditor?.(editor);
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [editor, editable, isEditing, onFocusEditor]);

  const enterEditMode = (e: React.MouseEvent, selectWord = false) => {
    if (!editable) return;
    e.stopPropagation();
    onActivate?.();
    if (!isEditing) {
      pendingClickRef.current = {
        x: e.clientX,
        y: e.clientY,
        selectWord,
      };
      setIsEditing(true);
    } else if (editor) {
      onFocusEditor?.(editor);
    }
  };

  if (!editable || !isEditing) {
    const renderedHtml = resolveMailMergeRichHtml(
      effectiveSourceHtml,
      tokenMap,
      previewMode
    );
    const isBlank = stripRichHtmlToPlainText(effectiveSourceHtml).length === 0;
    return (
      <div
        ref={containerRef}
        onClick={(e) => enterEditMode(e, false)}
        onDoubleClick={(e) => enterEditMode(e, true)}
        data-testid="studio-richtext-display"
        title={editable ? 'Click anywhere to type directly' : undefined}
        style={style}
        className={`studio-richtext-scope ${className} ${
          editable
            ? 'cursor-text hover:ring-1 hover:ring-[#185ABD]/30 rounded-[2px] transition-shadow'
            : ''
        } ${compact ? 'leading-snug' : ''} ${PROSE_RESET_CLASSES}`}
      >
        {isBlank ? (
          editable ? (
            <span className="opacity-45 italic text-[0.9em] select-none">{placeholder}</span>
          ) : null
        ) : (
          <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        )}
      </div>
    );
  }

  return (
    <WordMergeContext.Provider value={mergeContextValue}>
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="studio-richtext-editor-active"
        style={style}
        className={`studio-richtext-scope relative rounded-[2px] ring-1 ring-[#185ABD]/75 ring-offset-[1px] ${
          compact ? 'leading-snug' : ''
        } ${className}`}
      >
        {/* Clean Collision-Free Floating Mini-Toolbar on text selection */}
        {editor && hasSelection && (
          <div
            data-studio-mini-toolbar="true"
            data-testid="studio-floating-mini-toolbar"
            data-placement={toolbarPlacement}
            onMouseDown={(e) => e.preventDefault()}
            className={`print:hidden no-print absolute left-0 z-50 flex items-center gap-0.5 bg-white/98 backdrop-blur-md text-slate-700 px-1.5 py-1 rounded-lg shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18),0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/95 whitespace-nowrap ${
              toolbarPlacement === 'below' ? 'top-full mt-1.5' : '-top-9'
            }`}
          >
            <button
              type="button"
              title="Bold (Ctrl+B)"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('bold')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Italic (Ctrl+I)"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('italic')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Underline (Ctrl+U)"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('underline')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <UnderlineIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Strikethrough"
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('strike')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
            <button
              type="button"
              title="Subscript"
              onClick={() => editor.chain().focus().toggleSubscript().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('subscript')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <SubscriptIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Superscript"
              onClick={() => editor.chain().focus().toggleSuperscript().run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('superscript')
                  ? 'bg-slate-900 text-white'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <SuperscriptIcon className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
            <button
              type="button"
              title="Highlight Yellow"
              onClick={() => editor.chain().focus().toggleHighlight({ color: '#FEF08A' }).run()}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editor.isActive('highlight')
                  ? 'bg-amber-200 text-slate-900'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
            </button>
            {['#0F172A', '#1E3A8A', '#185ABD', '#B91C1C', '#0F766E'].map((hex) => (
              <button
                key={hex}
                type="button"
                title={`Color ${hex}`}
                onClick={() => editor.chain().focus().setColor(hex).run()}
                className="w-3.5 h-3.5 rounded-full border border-slate-300 mx-0.5 cursor-pointer hover:scale-110 transition-transform"
                style={{ backgroundColor: hex }}
              />
            ))}
            <button
              type="button"
              title="Clear Inline Formatting"
              onClick={() => editor.chain().focus().unsetAllMarks().run()}
              className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer transition-colors"
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
            <select
              aria-label="Insert Live Data Field at Cursor"
              data-testid="mini-toolbar-insert-chip"
              value=""
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => {
                const tokenKey = e.target.value;
                if (!tokenKey) return;
                editor
                  .chain()
                  .focus()
                  .insertContent({ type: 'mergeToken', attrs: { tokenKey } })
                  .run();
              }}
              className="h-5 px-1 text-[10px] font-semibold bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] rounded cursor-pointer focus:outline-none"
            >
              <option value="">+ Field</option>
              {MERGE_FIELD_CATALOG.slice(0, 14).map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <EditorContent editor={editor} />
      </div>
    </WordMergeContext.Provider>
  );
}
