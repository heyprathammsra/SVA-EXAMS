'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Trash2,
  Upload,
  UserCheck,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { StudentReportRow } from '@/lib/report-card-types';
import {
  compressImageFileForPassport,
  matchPhotoFilesToStudents,
  PhotoMatchReason,
} from '@/lib/student-photo-matcher';
import { isSafeDisplayImageUrl, uploadMediaFileToServer } from '@/lib/asset-client';
import ServerAssetImg from '@/components/ServerAssetImg';

interface BulkStudentPhotoModalProps {
  open: boolean;
  onClose: () => void;
  classLabel: string;
  students: StudentReportRow[];
  onApplyStudentPhotos: (patchesByStudentId: Record<string, Partial<StudentReportRow>>) => void;
  showToast?: (msg: string) => void;
}

interface StagedPhotoItem {
  id: string;
  file: File;
  fileName: string;
  fileSize: number;
  previewUrl: string;
  matchedStudentId: string | null;
  matchReason: PhotoMatchReason;
  conflictWarning?: string;
  uploadStatus: 'pending' | 'uploading' | 'saved' | 'error';
}

const MATCH_REASON_LABELS: Record<PhotoMatchReason, string> = {
  'roll-exact': 'Matched by Roll No',
  'name-exact': 'Matched by Full Name',
  'name-partial': 'Matched by Name',
  manual: 'Assigned Manually',
  unmatched: 'Needs Assignment',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getStudentInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function BulkStudentPhotoModal({
  open,
  onClose,
  classLabel,
  students,
  onApplyStudentPhotos,
  showToast,
}: BulkStudentPhotoModalProps) {
  const [activeTab, setActiveTab] = useState<'bulk' | 'roster'>('bulk');
  const [stagedItems, setStagedItems] = useState<StagedPhotoItem[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [missingOnlyFilter, setMissingOnlyFilter] = useState(false);
  const [uploadingStudentId, setUploadingStudentId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bulkFileInputRef = useRef<HTMLInputElement>(null);
  const singleFileInputRef = useRef<HTMLInputElement>(null);
  const singleTargetStudentRef = useRef<StudentReportRow | null>(null);
  const previewUrlsRef = useRef<string[]>([]);

  const sortedStudents = useMemo(
    () =>
      [...students].sort(
        (a, b) => (parseInt(a.rollNo, 10) || 0) - (parseInt(b.rollNo, 10) || 0)
      ),
    [students]
  );

  const photosReadyCount = useMemo(
    () => sortedStudents.filter((s) => isSafeDisplayImageUrl(s.photoUrl)).length,
    [sortedStudents]
  );

  useEffect(() => {
    if (!open) {
      for (const url of previewUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      previewUrlsRef.current = [];
      setStagedItems([]);
      setErrorMsg(null);
      setUploadProgress(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUploadingBatch) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isUploadingBatch, onClose]);

  useEffect(() => {
    return () => {
      for (const url of previewUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      previewUrlsRef.current = [];
    };
  }, []);

  const handleStageFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      setErrorMsg('Please select PNG, JPG, or WebP student passport photo files.');
      return;
    }
    setErrorMsg(null);

    const existingFiles = stagedItems.map((item) => ({
      id: item.id,
      file: item.file,
      fileName: item.fileName,
      fileSize: item.fileSize,
      previewUrl: item.previewUrl,
    }));

    const newEntries = incoming.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.push(previewUrl);
      return {
        id: `staged-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        fileName: file.name || `photo-${idx + 1}.jpg`,
        fileSize: file.size,
        previewUrl,
      };
    });

    const combined = [...existingFiles, ...newEntries];
    const matched = matchPhotoFilesToStudents(
      combined.map((c) => ({ id: c.id, fileName: c.fileName, fileSize: c.fileSize })),
      sortedStudents
    );

    const nextStaged: StagedPhotoItem[] = combined.map((entry, idx) => {
      const m = matched[idx];
      return {
        ...entry,
        matchedStudentId: m.matchedStudentId,
        matchReason: m.matchReason,
        conflictWarning: m.conflictWarning,
        uploadStatus: 'pending',
      };
    });

    setStagedItems(nextStaged);
    setActiveTab('bulk');
  };

  const handleManualStudentChange = (itemId: string, nextStudentId: string) => {
    const chosenId = nextStudentId || null;
    setStagedItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return {
            ...item,
            matchedStudentId: chosenId,
            matchReason: chosenId ? 'manual' : 'unmatched',
            conflictWarning: undefined,
          };
        }
        if (chosenId && item.matchedStudentId === chosenId) {
          return {
            ...item,
            matchedStudentId: null,
            matchReason: 'unmatched',
            conflictWarning: 'Reassigned to another photo',
          };
        }
        return item;
      })
    );
  };

  const handleRemoveStagedItem = (itemId: string) => {
    setStagedItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const matchedStagedItems = useMemo(
    () => stagedItems.filter((item) => Boolean(item.matchedStudentId)),
    [stagedItems]
  );

  const handleUploadMatchedBatch = async () => {
    const toUpload = stagedItems.filter(
      (item) => item.matchedStudentId && item.uploadStatus !== 'saved'
    );
    if (toUpload.length === 0) return;

    setIsUploadingBatch(true);
    setErrorMsg(null);
    setUploadProgress({ done: 0, total: toUpload.length });

    const patches: Record<string, Partial<StudentReportRow>> = {};
    let savedCount = 0;

    for (let i = 0; i < toUpload.length; i++) {
      const item = toUpload[i];
      const student = sortedStudents.find((s) => s.id === item.matchedStudentId);
      if (!student) continue;

      setStagedItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, uploadStatus: 'uploading' } : row))
      );

      try {
        const compressed = await compressImageFileForPassport(item.file);
        const safeFileName = `roll-${student.rollNo || student.id}-photo.jpg`;
        const assetUrl = await uploadMediaFileToServer(compressed, 'student-photo', safeFileName);
        if (assetUrl && isSafeDisplayImageUrl(assetUrl)) {
          patches[student.id] = { photoUrl: assetUrl };
          savedCount += 1;
          setStagedItems((prev) =>
            prev.map((row) => (row.id === item.id ? { ...row, uploadStatus: 'saved' } : row))
          );
        } else {
          setStagedItems((prev) =>
            prev.map((row) => (row.id === item.id ? { ...row, uploadStatus: 'error' } : row))
          );
        }
      } catch {
        setStagedItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, uploadStatus: 'error' } : row))
        );
      }

      setUploadProgress({ done: i + 1, total: toUpload.length });
    }

    if (Object.keys(patches).length > 0) {
      onApplyStudentPhotos(patches);
      showToast?.(
        `Saved ${savedCount} student passport photo${savedCount === 1 ? '' : 's'} to School Server`
      );
    }

    setIsUploadingBatch(false);
  };

  const handleSinglePhotoPick = async (file: File, student: StudentReportRow) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please choose a valid PNG, JPG, or WebP image.');
      return;
    }
    setUploadingStudentId(student.id);
    setErrorMsg(null);
    try {
      const compressed = await compressImageFileForPassport(file);
      const assetUrl = await uploadMediaFileToServer(
        compressed,
        'student-photo',
        `roll-${student.rollNo || student.id}-photo.jpg`
      );
      if (assetUrl && isSafeDisplayImageUrl(assetUrl)) {
        onApplyStudentPhotos({ [student.id]: { photoUrl: assetUrl } });
        showToast?.(`Saved passport photo for ${student.name}`);
      } else {
        setErrorMsg(`Could not upload photo for ${student.name}.`);
      }
    } catch {
      setErrorMsg(`Upload failed for ${student.name}.`);
    } finally {
      setUploadingStudentId(null);
    }
  };

  const filteredRosterStudents = useMemo(
    () =>
      missingOnlyFilter
        ? sortedStudents.filter((s) => !isSafeDisplayImageUrl(s.photoUrl))
        : sortedStudents,
    [sortedStudents, missingOnlyFilter]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Student Passport Photos - ${classLabel}`}
      data-testid="bulk-student-photo-modal"
      className="fixed inset-0 z-[125] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Student Passport Photos — {classLabel}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {photosReadyCount} of {sortedStudents.length} students have photos saved on School Server
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Student Photos"
            className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs + Primary Action */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              data-testid="photo-studio-tab-bulk"
              onClick={() => setActiveTab('bulk')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'bulk'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulk Auto-Match Upload
            </button>
            <button
              type="button"
              data-testid="photo-studio-tab-roster"
              onClick={() => setActiveTab('roster')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'roster'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Class Photo Grid ({photosReadyCount}/{sortedStudents.length})
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={bulkFileInputRef}
              data-testid="bulk-student-photo-file-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleStageFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <input
              ref={singleFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                const stu = singleTargetStudentRef.current;
                e.target.value = '';
                if (file && stu) {
                  void handleSinglePhotoPick(file, stu);
                }
              }}
            />
            {activeTab === 'bulk' ? (
              <button
                type="button"
                onClick={() => bulkFileInputRef.current?.click()}
                disabled={isUploadingBatch}
                className="h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Select Photo Files</span>
              </button>
            ) : (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={missingOnlyFilter}
                  onChange={(e) => setMissingOnlyFilter(e.target.checked)}
                  className="rounded border-slate-300 text-[#185ABD] focus:ring-[#185ABD]"
                />
                <span>Missing photos only</span>
              </label>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-white">
          {errorMsg && (
            <div className="mb-4 px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {activeTab === 'bulk' ? (
            <div className="space-y-4">
              {/* Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleStageFiles(e.dataTransfer.files);
                  }
                }}
                className={`p-6 border border-dashed rounded-lg text-center transition-colors ${
                  isDragOver
                    ? 'border-[#185ABD] bg-blue-50/70'
                    : 'border-slate-300 bg-slate-50/60'
                }`}
              >
                <Camera className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-900">
                  Drop an entire class folder of student photos here
                </div>
                <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto">
                  Files named by roll number or student name (such as <span className="font-mono text-slate-700">01.jpg</span>, <span className="font-mono text-slate-700">Roll_05.png</span>, or <span className="font-mono text-slate-700">Ajinkya_Gurav.jpg</span>) are matched automatically and compressed to crisp passport size before saving to your School Server.
                </p>
                <button
                  type="button"
                  onClick={() => bulkFileInputRef.current?.click()}
                  disabled={isUploadingBatch}
                  className="mt-3.5 h-8 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#134A9E] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose Multiple Photos</span>
                </button>
              </div>

              {/* Staged Auto-Match Table */}
              {stagedItems.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {stagedItems.length} photo{stagedItems.length === 1 ? '' : 's'} queued
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 font-medium">
                        {matchedStagedItems.length} matched
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        {stagedItems.length - matchedStagedItems.length} unmatched
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStagedItems([])}
                      disabled={isUploadingBatch}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Clear queue
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                          <th className="py-2 px-3 w-14">Photo</th>
                          <th className="py-2 px-3">File Name</th>
                          <th className="py-2 px-3">Assigned Student</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3 w-10 text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stagedItems.map((item) => (
                          <tr
                            key={item.id}
                            data-testid={`staged-photo-row-${item.fileName}`}
                            className="hover:bg-slate-50/60"
                          >
                            <td className="py-2 px-3">
                              <div className="w-9 h-11 rounded border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={item.previewUrl}
                                  alt={item.fileName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 max-w-[200px]">
                              <div className="font-medium text-slate-900 truncate" title={item.fileName}>
                                {item.fileName}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {formatFileSize(item.fileSize)}
                              </div>
                              {item.conflictWarning && (
                                <div className="text-[11px] text-amber-700 mt-0.5 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{item.conflictWarning}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <select
                                aria-label={`Assign student for ${item.fileName}`}
                                value={item.matchedStudentId || ''}
                                disabled={isUploadingBatch || item.uploadStatus === 'saved'}
                                onChange={(e) => handleManualStudentChange(item.id, e.target.value)}
                                className="w-full max-w-[240px] h-8 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#185ABD]"
                              >
                                <option value="">— Select Student —</option>
                                {sortedStudents.map((stu) => (
                                  <option key={stu.id} value={stu.id}>
                                    Roll {stu.rollNo} · {stu.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {item.uploadStatus === 'saved' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Saved
                                </span>
                              ) : item.uploadStatus === 'uploading' ? (
                                <span className="text-[#185ABD] font-medium">Uploading...</span>
                              ) : item.uploadStatus === 'error' ? (
                                <span className="text-red-600 font-medium">Upload failed</span>
                              ) : (
                                <span
                                  className={
                                    item.matchedStudentId
                                      ? 'text-slate-700 font-medium'
                                      : 'text-amber-700 font-medium'
                                  }
                                >
                                  {MATCH_REASON_LABELS[item.matchReason]}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                aria-label={`Remove ${item.fileName}`}
                                onClick={() => handleRemoveStagedItem(item.id)}
                                disabled={isUploadingBatch}
                                className="h-7 w-7 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Class Photo Grid */
            <div className="space-y-3">
              {filteredRosterStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  {missingOnlyFilter
                    ? 'Every student in this class already has a passport photo.'
                    : 'No students found in this class.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {filteredRosterStudents.map((stu) => {
                    const hasPhoto = isSafeDisplayImageUrl(stu.photoUrl);
                    const isBusy = uploadingStudentId === stu.id;
                    return (
                      <div
                        key={stu.id}
                        data-testid={`roster-photo-card-${stu.rollNo}`}
                        className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col items-center text-center gap-2"
                      >
                        <div className="w-16 h-20 rounded-md border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                          {hasPhoto ? (
                            <ServerAssetImg
                              src={stu.photoUrl}
                              alt={stu.name}
                              className="w-full h-full object-cover"
                              fallback={
                                <span className="text-xs font-semibold text-slate-500">
                                  {getStudentInitials(stu.name)}
                                </span>
                              }
                            />
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">
                              {getStudentInitials(stu.name)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 w-full">
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            Roll {stu.rollNo}
                          </div>
                          <div
                            className="text-xs font-semibold text-slate-900 truncate"
                            title={stu.name}
                          >
                            {stu.name}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 w-full pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              singleTargetStudentRef.current = stu;
                              singleFileInputRef.current?.click();
                            }}
                            className="flex-1 h-7 px-2 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer whitespace-nowrap"
                          >
                            {isBusy ? 'Saving...' : hasPhoto ? 'Replace' : 'Upload'}
                          </button>
                          {hasPhoto && (
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Remove photo for ${stu.name}`}
                              onClick={() => {
                                onApplyStudentPhotos({ [stu.id]: { photoUrl: '' } });
                                showToast?.(`Removed photo for ${stu.name}`);
                              }}
                              className="h-7 w-7 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-sm inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 tabular-nums">
            {uploadProgress ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#185ABD]">
                <UserCheck className="w-3.5 h-3.5" />
                Processed {uploadProgress.done} of {uploadProgress.total} photos
              </span>
            ) : (
              <span>Photos sync directly to your local School Server SQLite database</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
            >
              Done
            </button>
            {activeTab === 'bulk' && matchedStagedItems.length > 0 && (
              <button
                type="button"
                data-testid="upload-matched-photos-btn"
                disabled={
                  isUploadingBatch ||
                  matchedStagedItems.every((item) => item.uploadStatus === 'saved')
                }
                onClick={() => void handleUploadMatchedBatch()}
                className="h-8 px-4 text-xs font-semibold text-white bg-[#185ABD] hover:bg-[#134A9E] disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {isUploadingBatch
                    ? 'Uploading Photos...'
                    : `Upload & Save ${matchedStagedItems.filter((i) => i.uploadStatus !== 'saved').length || matchedStagedItems.length} Matched`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
