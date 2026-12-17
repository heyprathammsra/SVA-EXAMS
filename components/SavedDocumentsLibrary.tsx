'use client';

import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus2,
  FileText,
  FileUp,
  FolderOpen,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  SCHOOL_DOCUMENT_CATEGORIES,
  SCHOOL_DOCUMENT_STARTER_PRESETS,
  type SchoolDocumentCategory,
  type SchoolDocumentRecord,
  type SchoolDocumentStarterPreset,
} from '@/lib/school-documents';

export interface SavedDocumentsLibraryProps {
  documents: SchoolDocumentRecord[];
  activeDocumentId: string | null;
  loading: boolean;
  importingDocx: boolean;
  schoolName: string;
  onClose?: () => void;
  onOpenDocument: (doc: SchoolDocumentRecord) => void;
  onCreateFromPreset: (preset: SchoolDocumentStarterPreset) => void;
  onDuplicateDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  onExportDocumentDocx: (doc: SchoolDocumentRecord) => void;
  onTriggerImportDocx: () => void;
}

const CATEGORY_LABEL_MAP: Record<SchoolDocumentCategory, string> = {
  circular: 'Circular',
  notice: 'Notice',
  'question-paper': 'Question Paper',
  letter: 'Official Letter',
  certificate: 'Certificate',
  imported: 'Imported Word',
  general: 'General',
};

function formatDocumentDate(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export default function SavedDocumentsLibrary({
  documents,
  activeDocumentId,
  loading,
  importingDocx,
  onClose,
  onOpenDocument,
  onCreateFromPreset,
  onDuplicateDocument,
  onDeleteDocument,
  onExportDocumentDocx,
  onTriggerImportDocx,
}: SavedDocumentsLibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | SchoolDocumentCategory>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (activeCategory !== 'all' && doc.category !== activeCategory) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        CATEGORY_LABEL_MAP[doc.category]?.toLowerCase().includes(q) ||
        doc.updatedBy.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, activeCategory]);

  return (
    <div
      data-testid="saved-documents-library-view"
      className="flex-1 min-h-0 overflow-y-auto bg-[#F4F6F9] px-4 sm:px-6 py-5"
    >
      <div className="max-w-6xl mx-auto flex flex-col gap-5">
        {/* Top Library Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#0F172A]">
              Saved School Documents
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Draft circulars, notices, official letters, question papers, and imported Word files—stored safely alongside your Report Card templates.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="library-import-docx-btn"
              disabled={importingDocx}
              onClick={onTriggerImportDocx}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5 text-[#185ABD]" />
              <span>{importingDocx ? 'Importing .docx...' : 'Import .docx'}</span>
            </button>
            <button
              type="button"
              data-testid="library-new-blank-doc-btn"
              onClick={() => onCreateFromPreset(SCHOOL_DOCUMENT_STARTER_PRESETS[0])}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#144B9E] rounded-lg cursor-pointer whitespace-nowrap transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Blank Document</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Return to Editor"
                className="inline-flex items-center justify-center w-8 h-8 text-slate-500 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Starter Presets Strip */}
        <section aria-label="Start a new document">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2">
            Start from a School Template
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {SCHOOL_DOCUMENT_STARTER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`library-preset-${preset.id}`}
                onClick={() => onCreateFromPreset(preset)}
                className="group text-left bg-white hover:border-[#185ABD]/60 border border-slate-200/90 rounded-lg p-3 flex flex-col gap-1.5 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <FileText className="w-4 h-4 text-[#185ABD] shrink-0" />
                  <span className="text-[10px] font-mono text-slate-400 group-hover:text-[#185ABD] transition-colors">
                    A4
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-900 leading-snug">
                  {preset.label}
                </div>
                <div className="text-[11px] text-slate-500 leading-relaxed line-clamp-2">
                  {preset.description}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Saved Documents Table Panel */}
        <section className="bg-white border border-slate-200/90 rounded-lg overflow-hidden">
          {/* Search & Category Filter Bar */}
          <div className="px-3.5 py-2.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`h-7 px-2.5 text-xs rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                  activeCategory === 'all'
                    ? 'bg-slate-900 text-white font-medium'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                All ({documents.length})
              </button>
              {SCHOOL_DOCUMENT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`h-7 px-2.5 text-xs rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    activeCategory === cat.id
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved documents..."
                data-testid="library-search-input"
                className="w-full h-7 pl-8 pr-2.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#185ABD] focus:bg-white transition-colors"
              />
            </div>
          </div>

          {/* Loading Skeleton State */}
          {loading ? (
            <div className="divide-y divide-slate-100" aria-busy="true">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={`doc-skel-${idx}`}
                  className="h-11 px-4 flex items-center justify-between gap-4 animate-pulse"
                >
                  <div className="h-3.5 w-52 bg-slate-200/80 rounded" />
                  <div className="h-3 w-24 bg-slate-100 rounded" />
                  <div className="h-3 w-28 bg-slate-100 rounded" />
                  <div className="h-3 w-24 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : filteredDocuments.length === 0 ? (
            /* Empty State */
            <div
              data-testid="library-empty-state"
              className="py-12 px-6 text-center flex flex-col items-center gap-2.5"
            >
              <FolderOpen className="w-8 h-8 text-slate-300" />
              <div className="text-sm font-semibold text-slate-800">
                {documents.length === 0
                  ? 'No saved school documents yet'
                  : 'No documents match your filter'}
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                {documents.length === 0
                  ? 'Pick a starter school template above, start a blank A4 document, or import an existing Microsoft Word (.docx) file.'
                  : 'Try clearing your search query or switching back to All categories.'}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {documents.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onCreateFromPreset(SCHOOL_DOCUMENT_STARTER_PRESETS[1])}
                      className="h-8 px-3 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#144B9E] rounded-lg cursor-pointer"
                    >
                      Create Parent Circular
                    </button>
                    <button
                      type="button"
                      onClick={onTriggerImportDocx}
                      className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      Import .docx File
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveCategory('all');
                    }}
                    className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Populated High-Density Document Table */
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2 px-4">Document Title</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3 text-right">Length</th>
                    <th className="py-2 px-3 text-right">Last Updated</th>
                    <th className="py-2 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredDocuments.map((doc) => {
                    const isActive = doc.id === activeDocumentId;
                    const isConfirmingDelete = confirmDeleteId === doc.id;
                    return (
                      <tr
                        key={doc.id}
                        data-testid={`saved-doc-row-${doc.id}`}
                        className={`h-11 transition-colors ${
                          isActive ? 'bg-[#185ABD]/[0.05]' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="flex items-center gap-2 text-left group cursor-pointer max-w-[320px]"
                          >
                            <FileText
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-[#185ABD]' : 'text-slate-400 group-hover:text-[#185ABD]'
                              }`}
                            />
                            <span className="font-medium text-slate-900 group-hover:text-[#185ABD] truncate">
                              {doc.title}
                            </span>
                            {isActive && (
                              <span className="text-[10px] font-mono text-[#185ABD] shrink-0">
                                · Open
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {CATEGORY_LABEL_MAP[doc.category] || 'General'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {doc.pageCount} {doc.pageCount === 1 ? 'pg' : 'pgs'} · {doc.wordCount} w
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatDocumentDate(doc.updatedAt)}
                        </td>
                        <td className="py-2 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc)}
                              className="h-6 px-2 text-[11px] font-medium text-[#185ABD] hover:bg-blue-50 rounded cursor-pointer transition-colors"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              title="Export as Microsoft Word (.docx)"
                              onClick={() => onExportDocumentDocx(doc)}
                              className="h-6 w-6 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate document"
                              onClick={() => onDuplicateDocument(doc.id)}
                              className="h-6 w-6 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {isConfirmingDelete ? (
                              <span className="inline-flex items-center gap-1 pl-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteDocument(doc.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="h-6 px-2 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-6 px-1.5 text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                title="Delete document"
                                onClick={() => setConfirmDeleteId(doc.id)}
                                className="h-6 w-6 inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
