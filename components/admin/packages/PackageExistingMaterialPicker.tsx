"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  FileText,
  CheckSquare,
  Square,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ExternalLink,
  Layers,
} from "lucide-react";
import { Material } from "@/types";
import { cn, formatFileSize } from "@/lib/utils";

type EligibleMaterial = Material & { package_count?: number };

interface PackageExistingMaterialPickerProps {
  subjectId: string;
  selectedMaterialIds: string[];
  onToggleMaterial: (material: Material) => void;
  onSelectMany: (materials: Material[]) => void;
  onDeselectMany: (materialIds: string[]) => void;
  disabled?: boolean;
}

const PAGE_SIZE = 8;

export function PackageExistingMaterialPicker({
  subjectId,
  selectedMaterialIds,
  onToggleMaterial,
  onSelectMany,
  onDeselectMany,
  disabled = false,
}: PackageExistingMaterialPickerProps) {
  const [materials, setMaterials] = useState<EligibleMaterial[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [lessonFilter, setLessonFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [page, setPage] = useState(1);
  const [previewMaterial, setPreviewMaterial] = useState<EligibleMaterial | null>(null);

  useEffect(() => {
    let cancelled = false;
    setModuleFilter("");
    setLessonFilter("");
    setPage(1);

    if (!subjectId) {
      setMaterials([]);
      return;
    }

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/admin/packages/eligible-materials?subjectId=${encodeURIComponent(subjectId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Failed to load materials for subject.");
        }
        const data: EligibleMaterial[] = await res.json();
        if (!cancelled) setMaterials(data);
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "Failed to load materials.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  const moduleOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of materials) {
      const modId = m.module_id || m.module?.id;
      const modTitle = m.module?.title;
      if (modId && modTitle) map.set(modId, modTitle);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [materials]);

  const lessonOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of materials) {
      if (moduleFilter && (m.module_id || m.module?.id) !== moduleFilter) continue;
      if (m.lesson_id && m.lesson?.title) map.set(m.lesson_id, m.lesson.title);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [materials, moduleFilter]);

  const filtered = useMemo(() => {
    return materials.filter((mat) => {
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matchTitle = mat.title.toLowerCase().includes(q);
        const matchFile = (mat.original_filename || "").toLowerCase().includes(q);
        if (!matchTitle && !matchFile) return false;
      }
      if (moduleFilter && (mat.module_id || mat.module?.id) !== moduleFilter) return false;
      if (lessonFilter && mat.lesson_id !== lessonFilter) return false;
      if (typeFilter && mat.material_type !== typeFilter) return false;
      if (statusFilter === "published" && !mat.published) return false;
      if (statusFilter === "draft" && mat.published) return false;
      return true;
    });
  }, [materials, search, moduleFilter, lessonFilter, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selectedSet = useMemo(() => new Set(selectedMaterialIds), [selectedMaterialIds]);
  const selectedMatchingCount = filtered.filter((m) => selectedSet.has(m.id)).length;

  if (!subjectId) {
    return (
      <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
        Choose an academic Subject first to browse matching study materials.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search + Filters */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search subject materials by title or filename..."
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white min-h-[42px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setLessonFilter("");
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 min-h-[40px]"
            aria-label="Filter by module"
          >
            <option value="">All Modules</option>
            {moduleOptions.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.title}
              </option>
            ))}
          </select>

          <select
            value={lessonFilter}
            onChange={(e) => {
              setLessonFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 min-h-[40px]"
            aria-label="Filter by lecture"
          >
            <option value="">All Lectures</option>
            {lessonOptions.map((les) => (
              <option key={les.id} value={les.id}>
                {les.title}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 min-h-[40px]"
            aria-label="Filter by file type"
          >
            <option value="">All File Types</option>
            <option value="pdf">PDF</option>
            <option value="notes">Notes</option>
            <option value="question_paper">Question Bank</option>
            <option value="presentation">Slides (PPT)</option>
            <option value="other">Other / ZIP</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as any);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 min-h-[40px]"
            aria-label="Filter by publication status"
          >
            <option value="all">All Statuses</option>
            <option value="published">Published Only</option>
            <option value="draft">Draft / Unpublished Only</option>
          </select>
        </div>

        {/* Action & Counter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
          <div className="font-mono text-slate-600 dark:text-slate-300">
            <strong className="text-emerald-600 dark:text-emerald-400">{selectedMaterialIds.length}</strong> selected
            {" · "}
            {filtered.length} matching in subject
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled || filtered.length === 0}
              onClick={() => onSelectMany(filtered)}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/20 disabled:opacity-40"
            >
              Select All Matching ({filtered.length})
            </button>
            {selectedMatchingCount > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onDeselectMany(filtered.map((f) => f.id))}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300"
              >
                Deselect All
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
          <span>Loading subject study materials...</span>
        </div>
      ) : paginated.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-xs text-slate-500 space-y-1">
          <FileText className="w-7 h-7 text-slate-400 mx-auto mb-1" />
          <p className="font-semibold text-slate-700 dark:text-slate-300">No matching materials in this subject</p>
          <p>Try clearing search filters or upload new documents using the upload tab.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {paginated.map((mat) => {
            const checked = selectedSet.has(mat.id);
            return (
              <div
                key={mat.id}
                className={cn(
                  "p-3.5 rounded-xl border transition-all flex items-start justify-between gap-3",
                  checked
                    ? "border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300"
                )}
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onToggleMaterial(mat)}
                  className="flex items-start gap-3 text-left flex-1 min-w-0"
                >
                  <span className="mt-0.5 text-emerald-600 shrink-0">
                    {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white break-words">
                        {mat.title}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase",
                          mat.published
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        )}
                      >
                        {mat.published ? "Published" : "Draft"}
                      </span>
                      {(mat.package_count ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          In {mat.package_count} pkg{mat.package_count === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono uppercase font-semibold">{mat.material_type}</span>
                      <span>•</span>
                      <span>{mat.file_size ? formatFileSize(mat.file_size) : "Size unknown"}</span>
                      {mat.module?.title && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                            <Layers className="w-3 h-3 shrink-0" />
                            {mat.module.title}
                          </span>
                        </>
                      )}
                      {mat.lesson?.title && (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-[180px]">{mat.lesson.title}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewMaterial(mat)}
                  className="p-2 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  title="Preview material details"
                  aria-label={`Preview ${mat.title}`}
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Selected Material Preview Modal */}
      {previewMaterial && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setPreviewMaterial(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-600 font-bold">
                  Material Details
                </span>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  {previewMaterial.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div><strong>Filename:</strong> <span className="font-mono">{previewMaterial.original_filename}</span></div>
              <div><strong>Type:</strong> <span className="font-mono uppercase">{previewMaterial.material_type}</span></div>
              <div><strong>Size:</strong> {previewMaterial.file_size ? formatFileSize(previewMaterial.file_size) : "Unavailable"}</div>
              <div><strong>Module:</strong> {previewMaterial.module?.title || "—"}</div>
              <div><strong>Lecture:</strong> {previewMaterial.lesson?.title || "—"}</div>
              <div><strong>Status:</strong> {previewMaterial.published ? "Published" : "Draft / Unpublished"}</div>
              {previewMaterial.description && (
                <div><strong>Description:</strong> {previewMaterial.description}</div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <a
                href={`/api/materials/download?id=${encodeURIComponent(previewMaterial.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 min-h-[40px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Document</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  onToggleMaterial(previewMaterial);
                  setPreviewMaterial(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 min-h-[40px]"
              >
                {selectedSet.has(previewMaterial.id) ? "Remove from Selection" : "Add to Package"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
