"use client";

import { MaterialLinkForm } from "@/components/admin/MaterialLinkForm";
import React, { useState, useEffect, useRef } from "react";
import {
  UploadCloud,
  FileText,
  Trash2,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Lesson, Material, MaterialType, Module } from "@/types";
import { createClient } from "@/lib/supabase/client";
import { cn, formatFileSize } from "@/lib/utils";

export interface QueuedUploadItem {
  queueId: string;
  file: File;
  title: string;
  description: string;
  materialType: MaterialType;
  moduleId: string;
  lessonId: string;
  published: boolean;
  status: "queued" | "uploading" | "completed" | "error";
  progress: number;
  errorMessage?: string | null;
  // Idempotency checkpoints: prevent duplicate storage/DB records on retry
  uploadedStoragePath?: string | null;
  createdMaterial?: Material | null;
}

interface PackageMultiUploadQueueProps {
  subjectId: string;
  subjectTitle?: string;
  existingMaterialIds?: Set<string>;
  onMaterialsCompleted: (materials: Material[]) => void;
  disabled?: boolean;
}

const VALID_EXTENSIONS = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt", ".zip"];
const MAX_MATERIAL_BYTES = 104857600; // 100MB
const MAX_CONCURRENT_UPLOADS = 2;

function inferMaterialType(filename: string): MaterialType {
  const lower = filename.toLowerCase();
  if (lower.includes("pyq") || lower.includes("question") || lower.includes("qp")) return "question_paper";
  if (lower.endsWith(".ppt") || lower.endsWith(".pptx")) return "presentation";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".zip")) return "other";
  return "notes";
}

export function PackageMultiUploadQueue({
  subjectId,
  subjectTitle,
  existingMaterialIds,
  onMaterialsCompleted,
  disabled = false,
}: PackageMultiUploadQueueProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modules, setModules] = useState<Module[]>([]);
  const [lessonsByModule, setLessonsByModule] = useState<Record<string, Lesson[]>>({});
  const [commonModuleId, setCommonModuleId] = useState<string>("");
  const [commonLessonId, setCommonLessonId] = useState<string>("");
  const [defaultPublished, setDefaultPublished] = useState<boolean>(false);
  const [queue, setQueue] = useState<QueuedUploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const queueRef = useRef<QueuedUploadItem[]>([]);
  const activeRunRef = useRef(false);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  // Load modules strictly for subjectId
  useEffect(() => {
    let cancelled = false;
    setQueue([]);
    setCommonModuleId("");
    setCommonLessonId("");
    setLessonsByModule({});
    setBatchError(null);

    if (!subjectId) {
      setModules([]);
      return;
    }

    async function fetchHierarchy() {
      try {
        const modRes = await fetch(`/api/admin/modules?subjectId=${encodeURIComponent(subjectId)}`, {
          cache: "no-store",
        });
        if (!modRes.ok || cancelled) return;
        const modData: Module[] = await modRes.json();
        if (cancelled) return;
        setModules(modData);

        if (modData.length > 0) {
          const firstMod = modData[0].id;
          setCommonModuleId(firstMod);

          // Pre-fetch lessons for all modules of this subject (usually 3-6 modules) so per-file overrides are instantaneous
          const lessonEntries = await Promise.all(
            modData.map(async (m) => {
              try {
                const lRes = await fetch(`/api/admin/lessons?moduleId=${encodeURIComponent(m.id)}`, {
                  cache: "no-store",
                });
                if (!lRes.ok) return [m.id, []] as const;
                const lData: Lesson[] = await lRes.json();
                return [m.id, lData] as const;
              } catch {
                return [m.id, []] as const;
              }
            })
          );

          if (cancelled) return;
          const map: Record<string, Lesson[]> = {};
          for (const [mid, list] of lessonEntries) {
            map[mid] = [...list];
          }
          setLessonsByModule(map);
          setCommonLessonId(map[firstMod]?.[0]?.id || "");
        }
      } catch (err) {
        console.error("[PackageMultiUploadQueue] Failed loading subject hierarchy:", err);
      }
    }

    fetchHierarchy();
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  // Keep commonLessonId synced when commonModuleId changes
  const handleCommonModuleChange = (nextModId: string) => {
    setCommonModuleId(nextModId);
    const modLessons = lessonsByModule[nextModId] || [];
    setCommonLessonId(modLessons[0]?.id || "");
  };

  const applyCommonHierarchyToPending = () => {
    if (!commonModuleId || !commonLessonId) return;
    setQueue((prev) =>
      prev.map((item) =>
        item.status === "completed" || item.status === "uploading"
          ? item
          : { ...item, moduleId: commonModuleId, lessonId: commonLessonId }
      )
    );
  };

  const addFilesToQueue = (files: FileList | File[]) => {
    setBatchError(null);
    const arr = Array.from(files);
    const rejected: string[] = [];
    const accepted: QueuedUploadItem[] = [];

    for (const file of arr) {
      const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
      if (!VALID_EXTENSIONS.includes(ext)) {
        rejected.push(`${file.name} (unsupported type)`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_MATERIAL_BYTES) {
        rejected.push(`${file.name} (must be >0B and <=100MB)`);
        continue;
      }

      // Duplicate file guard against currently queued/uploading/completed files of same name & size
      const duplicateInQueue = queueRef.current.some(
        (q) => q.file.name === file.name && q.file.size === file.size && q.status !== "error"
      );
      if (duplicateInQueue) {
        rejected.push(`${file.name} (already queued)`);
        continue;
      }

      const fallbackModId = commonModuleId || modules[0]?.id || "";
      const fallbackLessons = lessonsByModule[fallbackModId] || [];
      const fallbackLessonId =
        commonLessonId && fallbackLessons.some((l) => l.id === commonLessonId)
          ? commonLessonId
          : fallbackLessons[0]?.id || "";

      accepted.push({
        queueId: crypto.randomUUID(),
        file,
        title: file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "),
        description: "",
        materialType: inferMaterialType(file.name),
        moduleId: fallbackModId,
        lessonId: fallbackLessonId,
        published: defaultPublished,
        status: "queued",
        progress: 0,
      });
    }

    if (rejected.length > 0) {
      setBatchError(`Skipped: ${rejected.join(", ")}`);
    }
    if (accepted.length > 0) {
      const next = [...queueRef.current, ...accepted];
      queueRef.current = next;
      setQueue(next);
    }
  };

  const updateItem = (queueId: string, patch: Partial<QueuedUploadItem>) => {
    setQueue((prev) => {
      const next = prev.map((it) => (it.queueId === queueId ? { ...it, ...patch } : it));
      queueRef.current = next;
      return next;
    });
  };

  const removeItem = (queueId: string) => {
    setQueue((prev) => {
      const next = prev.filter((it) => it.queueId !== queueId);
      queueRef.current = next;
      return next;
    });
  };

  const uploadSingleItem = async (queueId: string): Promise<Material | null> => {
    const item = queueRef.current.find((q) => q.queueId === queueId);
    if (!item || item.status === "uploading") return null;

    // Duplicate protection: if material record already exists from an earlier attempt, just report completion cleanly
    if (item.createdMaterial && existingMaterialIds?.has(item.createdMaterial.id)) {
      updateItem(queueId, { status: "completed", progress: 100, errorMessage: null });
      return item.createdMaterial;
    }

    if (!subjectId || !item.moduleId || !item.lessonId) {
      updateItem(queueId, {
        status: "error",
        errorMessage: "Module and Lecture selection are required before uploading.",
      });
      return null;
    }

    if (!item.title.trim() || item.title.trim().length < 2) {
      updateItem(queueId, {
        status: "error",
        errorMessage: "Material title must be at least 2 characters.",
      });
      return null;
    }

    updateItem(queueId, { status: "uploading", progress: 15, errorMessage: null });

    let storagePath = item.uploadedStoragePath || null;
    let targetBucket = "engivault-materials";

    try {
      // Stage 1 + 2: Upload bytes ONLY if not already uploaded in a previous partial attempt
      if (!storagePath) {
        const authRes = await fetch("/api/admin/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bucket: targetBucket,
            filename: item.file.name,
            mime_type: item.file.type || "application/pdf",
            file_size: item.file.size,
            subject_id: subjectId,
            module_id: item.moduleId,
            lesson_id: item.lessonId,
          }),
        });

        if (!authRes.ok) {
          const authErr = await authRes.json().catch(() => ({}));
          throw new Error(authErr.error || `Upload authorization failed (${authRes.status})`);
        }

        const authData = await authRes.json();
        targetBucket = authData.bucket || targetBucket;
        storagePath = authData.storagePath;

        updateItem(queueId, { progress: 45 });

        if (authData.mode === "supabase-direct" && authData.token && storagePath) {
          try {
            const supabase = createClient();
            const { error: uploadErr } = await supabase.storage
              .from(targetBucket)
              .uploadToSignedUrl(storagePath, authData.token, item.file);
            if (uploadErr) throw uploadErr;
          } catch (signedErr: any) {
            console.warn("Signed upload fallback to server multipart:", signedErr?.message);
            const formData = new FormData();
            formData.append("file", item.file);
            formData.append("bucket", targetBucket);
            formData.append("subject_id", subjectId);
            formData.append("module_id", item.moduleId);
            formData.append("lesson_id", item.lessonId);

            const multiRes = await fetch("/api/admin/upload", { method: "POST", body: formData });
            const multiData = await multiRes.json().catch(() => ({}));
            if (!multiRes.ok) {
              throw new Error(multiData.error || "Storage upload failed.");
            }
            storagePath = multiData.storagePath || storagePath;
          }
        } else if (authData.mode !== "local-simulation") {
          const formData = new FormData();
          formData.append("file", item.file);
          formData.append("bucket", targetBucket);
          formData.append("subject_id", subjectId);
          formData.append("module_id", item.moduleId);
          formData.append("lesson_id", item.lessonId);

          const multiRes = await fetch("/api/admin/upload", { method: "POST", body: formData });
          const multiData = await multiRes.json().catch(() => ({}));
          if (!multiRes.ok) {
            throw new Error(multiData.error || "Storage upload failed.");
          }
          storagePath = multiData.storagePath || storagePath;
        }

        // Persist checkpoint so retries won't re-upload or duplicate storage files
        updateItem(queueId, { uploadedStoragePath: storagePath, progress: 75 });
      } else {
        updateItem(queueId, { progress: 75 });
      }

      // Stage 3: Create standard material DB record ONLY if not already created
      let created = item.createdMaterial || null;
      if (!created) {
        const matRes = await fetch("/api/admin/materials", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lesson_id: item.lessonId,
            subject_id: subjectId,
            module_id: item.moduleId,
            title: item.title.trim(),
            description: item.description.trim() || null,
            material_type: item.materialType,
            storage_path: storagePath,
            original_filename: item.file.name,
            mime_type: item.file.type || "application/pdf",
            file_size: item.file.size,
            published: item.published,
          }),
        });

        const matData = await matRes.json().catch(() => ({}));
        if (!matRes.ok) {
          // If binary verification rejected file, clear storagePath checkpoint too
          if (matRes.status === 400) {
            updateItem(queueId, { uploadedStoragePath: null });
          }
          throw new Error(matData.error || `Failed to save material metadata (${matRes.status})`);
        }
        created = matData as Material;
      }

      // Enrich locally with selected module/lesson context for smooth parent display
      const modObj = modules.find((m) => m.id === item.moduleId);
      const lessonObj = (lessonsByModule[item.moduleId] || []).find((l) => l.id === item.lessonId);
      const hydrated: Material = {
        ...created,
        module: created.module || modObj,
        lesson: created.lesson || lessonObj,
      };

      updateItem(queueId, {
        status: "completed",
        progress: 100,
        createdMaterial: hydrated,
        errorMessage: null,
      });

      return hydrated;
    } catch (err: any) {
      updateItem(queueId, {
        status: "error",
        progress: 0,
        errorMessage: err?.message || "Upload failed.",
      });
      return null;
    }
  };

  const runBatchUploads = async () => {
    if (activeRunRef.current || disabled) return;
    const targetIds = queueRef.current
      .filter((q) => q.status === "queued" || q.status === "error")
      .map((q) => q.queueId);

    if (targetIds.length === 0) return;
    activeRunRef.current = true;
    setIsBatchRunning(true);
    setBatchError(null);

    const completedBatch: Material[] = [];
    let cursor = 0;

    async function worker() {
      while (cursor < targetIds.length) {
        const nextIdx = cursor++;
        const id = targetIds[nextIdx];
        const res = await uploadSingleItem(id);
        if (res) completedBatch.push(res);
      }
    }

    try {
      const workers = Array.from(
        { length: Math.min(MAX_CONCURRENT_UPLOADS, targetIds.length) },
        () => worker()
      );
      await Promise.all(workers);

      if (completedBatch.length > 0) {
        onMaterialsCompleted(completedBatch);
      }
    } finally {
      activeRunRef.current = false;
      setIsBatchRunning(false);
    }
  };

  const handleRetrySingle = async (queueId: string) => {
    if (disabled || isBatchRunning) return;
    const mat = await uploadSingleItem(queueId);
    if (mat) {
      onMaterialsCompleted([mat]);
    }
  };

  const pendingCount = queue.filter((q) => q.status === "queued" || q.status === "error").length;
  const completedCount = queue.filter((q) => q.status === "completed").length;

  return (
    <div className="space-y-4">
      {!subjectId ? (
        <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
          Select an academic Subject first before uploading package materials.
        </div>
      ) : (
        <>
          {/* Common Default Destination Bar */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                <span>Default Target Hierarchy for {subjectTitle || "Selected Subject"}</span>
              </div>
              {queue.length > 0 && commonModuleId && commonLessonId && (
                <button
                  type="button"
                  onClick={applyCommonHierarchyToPending}
                  className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Apply Module &amp; Lecture to All Queued
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Default Module
                </label>
                <select
                  value={commonModuleId}
                  onChange={(e) => handleCommonModuleChange(e.target.value)}
                  disabled={disabled || modules.length === 0}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white min-h-[42px]"
                >
                  {modules.length === 0 ? (
                    <option value="">No modules found for subject</option>
                  ) : (
                    modules.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Default Lecture *
                </label>
                <select
                  value={commonLessonId}
                  onChange={(e) => setCommonLessonId(e.target.value)}
                  disabled={disabled || !(lessonsByModule[commonModuleId]?.length)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white min-h-[42px]"
                >
                  {(lessonsByModule[commonModuleId] || []).length === 0 ? (
                    <option value="">No lectures in selected module</option>
                  ) : (
                    (lessonsByModule[commonModuleId] || []).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="pkg-new-upload-published"
                checked={defaultPublished}
                onChange={(e) => setDefaultPublished(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600"
              />
              <label htmlFor="pkg-new-upload-published" className="text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                Mark new materials as published immediately (otherwise keep as draft until package publication)
              </label>
            </div>
          </div>

          <MaterialLinkForm key={subjectId} subjectId={subjectId} moduleId={commonModuleId}
            lessonId={commonLessonId} published={defaultPublished} disabled={disabled || isBatchRunning}
            onSaved={onMaterialsCompleted} />

          {/* Multi-File Dropzone */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.zip"
            disabled={disabled || isBatchRunning}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                addFilesToQueue(e.target.files);
                e.target.value = "";
              }
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                addFilesToQueue(e.dataTransfer.files);
              }
            }}
            onClick={() => !disabled && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !disabled) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "p-6 rounded-2xl border-2 border-dashed text-center cursor-pointer transition-all",
              isDragging
                ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/20"
                : "border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/50 dark:bg-slate-900/40"
            )}
          >
            <UploadCloud className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              Drag &amp; drop multiple study documents, or click to add files
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Supports PDF, DOC, DOCX, PPT, PPTX, TXT, ZIP up to 100MB per file
            </div>
          </div>

          {batchError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{batchError}</span>
            </div>
          )}

          {/* Upload Queue List */}
          {queue.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                  Upload Queue: {completedCount}/{queue.length} uploaded
                </span>
                {pendingCount > 0 && (
                  <button
                    type="button"
                    disabled={disabled || isBatchRunning || modules.length === 0}
                    onClick={runBatchUploads}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 min-h-[40px] shadow-xs"
                  >
                    {isBatchRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Uploading Queue...</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>Upload {pendingCount} Queued File{pendingCount > 1 ? "s" : ""}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {queue.map((item) => {
                  const rowLessons = lessonsByModule[item.moduleId] || [];
                  const isLocked = item.status === "uploading" || item.status === "completed";
                  return (
                    <div
                      key={item.queueId}
                      className={cn(
                        "p-4 rounded-2xl border space-y-3 bg-white dark:bg-slate-900",
                        item.status === "error"
                          ? "border-rose-300 dark:border-rose-800/60"
                          : item.status === "completed"
                          ? "border-emerald-300 dark:border-emerald-800/60"
                          : "border-slate-200 dark:border-slate-800"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-slate-500 truncate">
                              {item.file.name} • {formatFileSize(item.file.size)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase",
                              item.status === "completed" && "bg-emerald-500/15 text-emerald-600",
                              item.status === "uploading" && "bg-cyan-500/15 text-cyan-600",
                              item.status === "error" && "bg-rose-500/15 text-rose-600",
                              item.status === "queued" && "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            )}
                          >
                            {item.status}
                          </span>

                          {item.status === "error" && (
                            <button
                              type="button"
                              onClick={() => handleRetrySingle(item.queueId)}
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                              title="Retry failed upload"
                              aria-label={`Retry ${item.file.name}`}
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {item.status !== "uploading" && (
                            <button
                              type="button"
                              onClick={() => removeItem(item.queueId)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Remove from queue"
                              aria-label={`Remove ${item.file.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Material Title *
                          </label>
                          <input
                            type="text"
                            disabled={isLocked}
                            value={item.title}
                            onChange={(e) => updateItem(item.queueId, { title: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Type
                          </label>
                          <select
                            disabled={isLocked}
                            value={item.materialType}
                            onChange={(e) =>
                              updateItem(item.queueId, { materialType: e.target.value as MaterialType })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          >
                            <option value="pdf">PDF Notes</option>
                            <option value="notes">Class Notes</option>
                            <option value="question_paper">Question Bank / PYQ</option>
                            <option value="presentation">Slides (PPT)</option>
                            <option value="other">Other / Archive</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Visibility
                          </label>
                          <select
                            disabled={isLocked}
                            value={item.published ? "published" : "draft"}
                            onChange={(e) =>
                              updateItem(item.queueId, { published: e.target.value === "published" })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          >
                            <option value="draft">Draft (Unpublished)</option>
                            <option value="published">Published Immediately</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Module
                          </label>
                          <select
                            disabled={isLocked}
                            value={item.moduleId}
                            onChange={(e) => {
                              const nextMod = e.target.value;
                              const firstLes = lessonsByModule[nextMod]?.[0]?.id || "";
                              updateItem(item.queueId, { moduleId: nextMod, lessonId: firstLes });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          >
                            {modules.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Lecture *
                          </label>
                          <select
                            disabled={isLocked}
                            value={item.lessonId}
                            onChange={(e) => updateItem(item.queueId, { lessonId: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          >
                            {rowLessons.length === 0 ? (
                              <option value="">No lectures in module</option>
                            ) : (
                              rowLessons.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.title}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Optional Description
                          </label>
                          <input
                            type="text"
                            disabled={isLocked}
                            value={item.description}
                            onChange={(e) => updateItem(item.queueId, { description: e.target.value })}
                            placeholder="Short description for students..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </div>
                      </div>

                      {item.status === "uploading" && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                            <span>Uploading &amp; verifying document...</span>
                            <span>{item.progress}%</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {item.status === "completed" && (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Uploaded &amp; added to package list</span>
                        </div>
                      )}

                      {item.status === "error" && item.errorMessage && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-rose-600 dark:text-rose-400">
                          <span className="flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.errorMessage}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRetrySingle(item.queueId)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-500 shrink-0"
                          >
                            Retry
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
