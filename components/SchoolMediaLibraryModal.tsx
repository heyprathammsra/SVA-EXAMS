'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaAssetCategory } from '@/lib/db/adapter';
import {
  deleteServerMediaAssetWithResult,
  fetchAndCacheServerAsset,
  listServerMediaAssets,
  ServerMediaAssetSummary,
  uploadMediaFileToServer,
} from '@/lib/asset-client';

interface SchoolMediaLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onInsertImageUrl: (assetUrl: string, title: string) => void;
  onSetSchoolLogoUrl: (assetUrl: string) => void;
}

type LibraryFilterTab = 'all' | 'school-logo' | 'document-image' | 'signature' | 'student-photo';

const FILTER_TABS: Array<{ id: LibraryFilterTab; label: string }> = [
  { id: 'all', label: 'All Assets' },
  { id: 'school-logo', label: 'Logos' },
  { id: 'document-image', label: 'Images & Seals' },
  { id: 'signature', label: 'Signatures' },
  { id: 'student-photo', label: 'Student Photos' },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SchoolMediaLibraryModal({
  open,
  onClose,
  onInsertImageUrl,
  onSetSchoolLogoUrl,
}: SchoolMediaLibraryModalProps) {
  const [activeFilter, setActiveFilter] = useState<LibraryFilterTab>('all');
  const [assets, setAssets] = useState<ServerMediaAssetSummary[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAssets = useCallback(async (tab: LibraryFilterTab, silent = false) => {
    if (!silent) setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listServerMediaAssets(tab === 'all' ? undefined : tab);
      const imageAssets = list.filter((item) => item.mimeType.startsWith('image/'));
      setAssets(imageAssets);
      void Promise.all(
        imageAssets.map(async (item) => {
          const dataUrl = await fetchAndCacheServerAsset(item.url);
          if (dataUrl) {
            setPreviewUrls((prev) =>
              prev[item.id] === dataUrl ? prev : { ...prev, [item.id]: dataUrl }
            );
          }
        })
      );
    } catch {
      setErrorMsg('Could not load saved school media assets.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadAssets(activeFilter);
    }
  }, [open, activeFilter, loadAssets]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onClose]);

  const handleUploadFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArray.length === 0) {
      setErrorMsg('Please choose a PNG, JPG, GIF, or WebP image file.');
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    const targetCategory: MediaAssetCategory =
      activeFilter === 'all' ? 'document-image' : activeFilter;
    try {
      for (const file of fileArray) {
        await uploadMediaFileToServer(file, targetCategory, file.name);
      }
      await loadAssets(activeFilter, true);
    } catch {
      setErrorMsg('Upload failed. Please check the image file size (max 8 MB).');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (asset: ServerMediaAssetSummary) => {
    setDeletingId(asset.id);
    setErrorMsg(null);
    try {
      const res = await deleteServerMediaAssetWithResult(asset.id);
      if (res.ok) {
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      } else {
        setErrorMsg(res.error || 'Could not delete saved school media asset.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleAssets = normalizedQuery
    ? assets.filter(
        (a) =>
          a.originalName.toLowerCase().includes(normalizedQuery) ||
          a.category.toLowerCase().includes(normalizedQuery)
      )
    : assets;

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="School Server Media Library"
      data-testid="school-media-library-modal"
      className="fixed inset-0 z-[120] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[84vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              School Server Media Library
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stored once on your local school server and reused across templates without bloating files
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAssets(activeFilter)}
              disabled={loading}
              aria-label="Refresh media library"
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close media library"
              className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs + Upload Action */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by file name..."
                aria-label="Filter media files"
                className="h-8 pl-8 pr-2.5 w-44 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-900"
              />
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="h-8 px-3.5 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#134A9E] rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          className={`flex-1 overflow-y-auto p-5 transition-colors ${
            isDragOver ? 'bg-blue-50/60' : 'bg-white'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void handleUploadFiles(e.dataTransfer.files);
            }
          }}
        >
          {errorMsg && (
            <div className="mb-4 px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-44 rounded-lg border border-slate-200 bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : visibleAssets.length === 0 ? (
            <div className="py-12 px-6 text-center border border-dashed border-slate-300 rounded-lg bg-slate-50/60">
              <ImageIcon className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-slate-800">
                {normalizedQuery
                  ? `No media files matching "${searchQuery}"`
                  : 'No saved images in this category yet'}
              </div>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {normalizedQuery
                  ? 'Try clearing your search filter or switching category tabs.'
                  : 'Drag and drop school logos, stamps, signatures, or pictures here—or click Upload Image to store them on your school server.'}
              </p>
              {!normalizedQuery && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 h-9 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#134A9E] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload First Image</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {visibleAssets.map((asset) => (
                <div
                  key={asset.id}
                  data-testid={`server-media-asset-${asset.id}`}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col"
                >
                  <div className="h-28 bg-slate-50 border-b border-slate-100 flex items-center justify-center p-2 overflow-hidden relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrls[asset.id] || asset.url}
                      alt={asset.originalName}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                    />
                    <span
                      className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        asset.inUse === false
                          ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                      }`}
                    >
                      {asset.inUse === false ? 'Unused' : 'In Use'}
                    </span>
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className="text-xs font-semibold text-slate-900 truncate"
                        title={asset.originalName}
                      >
                        {asset.originalName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5">
                        <span>{formatBytes(asset.byteSize)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{asset.category}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertImageUrl(asset.url, asset.originalName.replace(/\.[^.]+$/, ''));
                          onClose();
                        }}
                        className="flex-1 h-7 px-2 text-[11px] font-semibold text-white bg-[#185ABD] hover:bg-[#134A9E] rounded-sm cursor-pointer whitespace-nowrap"
                      >
                        Insert
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSetSchoolLogoUrl(asset.url);
                          onClose();
                        }}
                        title="Use as School Crest Logo"
                        className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>Logo</span>
                      </button>
                      {asset.inUse ? (
                        <span
                          title="Protected: currently used by a student photo or report card template"
                          aria-label="Protected asset in use"
                          className="h-7 w-7 text-slate-400 bg-slate-50 rounded-sm inline-flex items-center justify-center shrink-0"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleDelete(asset)}
                          disabled={deletingId === asset.id}
                          aria-label={`Delete ${asset.originalName}`}
                          title="Delete unused file from server"
                          className="h-7 w-7 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-sm inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
