"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Trash2,
  Plus,
  Download,
  ArrowDownToLine,
  Package,
  AlertTriangle,
  CheckCircle2,
  FolderPlus,
  Search,
  Loader2,
  X,
  Eye,
  Lock,
} from "lucide-react";
import { Material, MaterialPackage } from "@/types";
import { formatFileSize, formatDate, cn } from "@/lib/utils";

function resolveMaterialSubjectId(m: Material): string {
  return m.subject_id || m.module?.subject_id || m.subject?.id || "";
}

function resolveMaterialSubjectLabel(m: Material): string {
  if (m.subject?.code && m.subject?.title) {
    return `${m.subject.code} • ${m.subject.title}`;
  }
  return m.subject?.title || "Unknown Subject";
}

export default function AdminMaterialsPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingPublishId, setTogglingPublishId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add to existing package modal state
  const [showAttachModal, setShowAttachModal] = useState(false);
  const [matchingPackages, setMatchingPackages] = useState<MaterialPackage[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [targetPackageId, setTargetPackageId] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "success" | "error";
    message: string;
    packageId?: string;
  } | null>(null);

  const fetchMaterials = async () => {
    try {
      const res = await fetch("/api/admin/materials", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMaterials(data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMaterials();
  }, []);

  const filteredMaterials = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.original_filename || "").toLowerCase().includes(q) ||
        (m.subject?.title || "").toLowerCase().includes(q) ||
        (m.subject?.code || "").toLowerCase().includes(q) ||
        (m.module?.title || "").toLowerCase().includes(q)
    );
  }, [materials, search]);

  const selectedMaterials = useMemo(() => {
    const idSet = new Set(selectedIds);
    return materials.filter((m) => idSet.has(m.id));
  }, [materials, selectedIds]);

  const selectedSubjectGroups = useMemo(() => {
    const groups = new Map<string, { subjectId: string; label: string; count: number; materialIds: string[] }>();
    for (const m of selectedMaterials) {
      const subId = resolveMaterialSubjectId(m);
      const existing = groups.get(subId);
      if (existing) {
        existing.count += 1;
        existing.materialIds.push(m.id);
      } else {
        groups.set(subId, {
          subjectId: subId,
          label: resolveMaterialSubjectLabel(m),
          count: 1,
          materialIds: [m.id],
        });
      }
    }
    return Array.from(groups.values());
  }, [selectedMaterials]);

  const hasMultiSubjectConflict = selectedSubjectGroups.length > 1;
  const singleSelectedSubjectId =
    selectedSubjectGroups.length === 1 ? selectedSubjectGroups[0].subjectId : "";

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredMaterials.map((m) => m.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      const removeSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete "${title}"? This cannot be undone.`)) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/materials?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(`Failed to delete material: ${err.error || "Server error"}`);
      } else {
        setSelectedIds((prev) => prev.filter((item) => item !== id));
        await fetchMaterials();
      }
    } catch (err) {
      console.error(err);
      alert("Network error deleting material.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleTogglePublished = async (m: Material) => {
    if (togglingPublishId) return;
    setTogglingPublishId(m.id);
    try {
      const res = await fetch("/api/admin/materials", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, published: m.published === false }),
      });
      if (res.ok) {
        await fetchMaterials();
      }
    } catch (err) {
      console.error("Failed to toggle material publish state:", err);
    } finally {
      setTogglingPublishId(null);
    }
  };

  const handleCreatePackageFromSelected = () => {
    if (selectedIds.length === 0 || hasMultiSubjectConflict || !singleSelectedSubjectId) return;
    router.push(
      `/admin/dashboard/packages/create?mode=select&subjectId=${encodeURIComponent(
        singleSelectedSubjectId
      )}&materialIds=${encodeURIComponent(selectedIds.join(","))}`
    );
  };

  const openAttachToExistingModal = async () => {
    if (selectedIds.length === 0 || hasMultiSubjectConflict || !singleSelectedSubjectId) return;
    setShowAttachModal(true);
    setLoadingPackages(true);
    setFeedbackBanner(null);
    try {
      const res = await fetch(
        `/api/admin/packages?subjectId=${encodeURIComponent(singleSelectedSubjectId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data: MaterialPackage[] = await res.json();
        setMatchingPackages(data);
        setTargetPackageId(data[0]?.id || "");
      }
    } catch (err) {
      console.error("Failed to load subject packages:", err);
    } finally {
      setLoadingPackages(false);
    }
  };

  const confirmAttachToExisting = async () => {
    if (!targetPackageId || selectedIds.length === 0 || attaching) return;
    setAttaching(true);
    try {
      const targetPkg = matchingPackages.find((p) => p.id === targetPackageId);
      const res = await fetch(`/api/admin/packages/${targetPackageId}/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          material_ids: selectedIds,
          expected_version: targetPkg?.version,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to attach selected materials.");
      }
      setShowAttachModal(false);
      setSelectedIds([]);
      setFeedbackBanner({
        type: "success",
        message: `Added ${data.addedIds?.length ?? selectedIds.length} material(s) to "${
          data.package?.title || targetPkg?.title || "package"
        }"${
          data.skippedIds?.length
            ? ` (${data.skippedIds.length} already linked)`
            : ""
        }.`,
        packageId: targetPackageId,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: "error",
        message: err?.message || "Failed to add selected materials to package.",
      });
      setShowAttachModal(false);
    } finally {
      setAttaching(false);
    }
  };

  const getDownloadUrl = (m: Material) => {
    return (
      m.download_url ||
      (m.storage_path
        ? `/api/materials/download?path=${encodeURIComponent(m.storage_path)}`
        : `/api/materials/download?id=${m.id}`)
    );
  };

  return (
    <div className="space-y-6 sm:space-y-8 pb-24">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Study Materials & Notes
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage downloadable handwritten notes, university question banks, and curate FOLE Packages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/dashboard/packages"
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 min-h-[44px]"
          >
            <Package className="w-4 h-4 text-emerald-600" />
            <span>Manage Packages</span>
          </Link>
          <Link
            href="/admin/dashboard/uploads"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors shadow-xs min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Material</span>
          </Link>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.type === "error" ? "alert" : "status"}
          className={cn(
            "p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs",
            feedbackBanner.type === "error"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
          )}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedbackBanner.message}</span>
          </div>
          {feedbackBanner.packageId && (
            <Link
              href={`/admin/dashboard/packages/${feedbackBanner.packageId}/edit`}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500"
            >
              Edit & Publish Package
            </Link>
          )}
        </div>
      )}

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search materials by title, filename, subject, or module..."
            className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white self-start sm:self-auto"
          >
            Clear selection ({selectedIds.length})
          </button>
        )}
      </div>

      {/* Bulk Package Action Bar + Multi-Subject Conflict Resolver */}
      {selectedIds.length > 0 && (
        <div
          className={cn(
            "rounded-2xl border p-4 space-y-3 shadow-sm transition-all",
            hasMultiSubjectConflict
              ? "bg-amber-500/10 border-amber-500/35"
              : "bg-emerald-500/10 border-emerald-500/35"
          )}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {hasMultiSubjectConflict ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    Selected {selectedIds.length} materials across {selectedSubjectGroups.length} different subjects
                  </>
                ) : (
                  <>
                    <Package className="w-4 h-4 text-emerald-600 shrink-0" />
                    {selectedIds.length} material{selectedIds.length === 1 ? "" : "s"} selected ({selectedSubjectGroups[0]?.label})
                  </>
                )}
              </p>

              {hasMultiSubjectConflict && (
                <p className="text-[11px] text-amber-800 dark:text-amber-200">
                  A FOLE package belongs to a single subject. Deselect materials from other subjects or filter your selection to one subject below:
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={hasMultiSubjectConflict || !singleSelectedSubjectId}
                onClick={handleCreatePackageFromSelected}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" />
                Create package from selected
              </button>

              <button
                type="button"
                disabled={hasMultiSubjectConflict || !singleSelectedSubjectId}
                onClick={openAttachToExistingModal}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Add selected to existing package
              </button>
            </div>
          </div>

          {hasMultiSubjectConflict && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-500/20">
              <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-100">
                Keep only:
              </span>
              {selectedSubjectGroups.map((grp) => (
                <button
                  key={grp.subjectId}
                  type="button"
                  onClick={() => setSelectedIds(grp.materialIds)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:border-amber-500 cursor-pointer"
                >
                  {grp.label} ({grp.count})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mobile Stacked Record Cards (Narrow screens < 768px) */}
      <div className="block md:hidden space-y-3.5">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            Loading study materials...
          </div>
        ) : filteredMaterials.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-semibold text-slate-700 dark:text-slate-300">No study materials found.</p>
          </div>
        ) : (
          filteredMaterials.map((m) => {
            const isSelected = selectedIds.includes(m.id);
            return (
              <div
                key={m.id}
                className={cn(
                  "bg-white dark:bg-slate-900 rounded-2xl border p-4 shadow-xs space-y-3 transition-colors",
                  isSelected
                    ? "border-emerald-500 ring-1 ring-emerald-500/30"
                    : "border-slate-200 dark:border-slate-800"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(m.id)}
                      aria-label={`Select ${m.title}`}
                      className="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                    />
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                        {m.title}
                      </h2>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                        {resolveMaterialSubjectLabel(m)}
                      </p>
                      {m.original_filename && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate max-w-[200px]">
                          {m.original_filename}
                        </p>
                      )}
                    </div>
                  </div>

                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    {m.material_type}
                  </span>
                </div>

                {/* Meta information row */}
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span>{formatFileSize(m.file_size)}</span>
                  <span>•</span>
                  <span>{formatDate(m.created_at)}</span>
                  <span>•</span>
                  <button
                    type="button"
                    disabled={togglingPublishId === m.id}
                    onClick={() => handleTogglePublished(m)}
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                      m.published !== false
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    )}
                  >
                    {m.published !== false ? "Published" : "Draft"}
                  </button>
                </div>

                {/* Action buttons with compliance to 44px min touch target */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={getDownloadUrl(m)}
                    download={m.original_filename || true}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
                    <span>Download</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => handleDelete(m.id, m.title)}
                    disabled={deletingId === m.id}
                    className="h-11 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50"
                    aria-label={`Delete ${m.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span className="hidden xs:inline">Delete</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Data Table (Screens >= 768px) */}
      <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
              <tr>
                <th className="p-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all visible materials"
                    checked={
                      filteredMaterials.length > 0 &&
                      filteredMaterials.every((m) => selectedIds.includes(m.id))
                    }
                    onChange={toggleSelectAllFiltered}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                </th>
                <th className="p-4">Material Title & Subject</th>
                <th className="p-4">Type</th>
                <th className="p-4">Status</th>
                <th className="p-4">File Size</th>
                <th className="p-4">Uploaded</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Loading study materials...
                  </td>
                </tr>
              ) : filteredMaterials.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No matching materials found.
                  </td>
                </tr>
              ) : (
                filteredMaterials.map((m) => {
                  const isSelected = selectedIds.includes(m.id);
                  return (
                    <tr
                      key={m.id}
                      className={cn(
                        "hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors",
                        isSelected && "bg-emerald-50/40 dark:bg-emerald-950/20"
                      )}
                    >
                      <td className="p-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(m.id)}
                          aria-label={`Select ${m.title}`}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="p-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2.5">
                          <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div>
                            <div>{m.title}</div>
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                              {resolveMaterialSubjectLabel(m)}
                              {m.module?.title ? ` • ${m.module.title}` : ""}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono font-normal truncate max-w-xs">
                              {m.original_filename}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-mono uppercase font-bold text-slate-600 dark:text-slate-300">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]">
                          {m.material_type}
                        </span>
                      </td>
                      <td className="p-4">
                        <button
                          type="button"
                          disabled={togglingPublishId === m.id}
                          onClick={() => handleTogglePublished(m)}
                          title="Toggle material published status"
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer border",
                            m.published !== false
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          )}
                        >
                          {m.published !== false ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <Lock className="w-3 h-3" />
                          )}
                          {m.published !== false ? "Published" : "Draft"}
                        </button>
                      </td>
                      <td className="p-4 font-mono text-slate-600 dark:text-slate-400">
                        {formatFileSize(m.file_size)}
                      </td>
                      <td className="p-4 text-slate-500 dark:text-slate-400">
                        {formatDate(m.created_at)}
                      </td>
                      <td className="p-4 text-right space-x-1.5">
                        <a
                          href={getDownloadUrl(m)}
                          download={m.original_filename || true}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="Download file"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id, m.title)}
                          disabled={deletingId === m.id}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors disabled:opacity-50"
                          title="Delete file"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Selected Materials to Existing Package Modal */}
      {showAttachModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="attach-existing-package-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="attach-existing-package-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Add {selectedIds.length} Material{selectedIds.length === 1 ? "" : "s"} to Existing Package
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Showing packages for {selectedSubjectGroups[0]?.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAttachModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingPackages ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                Loading packages for subject...
              </div>
            ) : matchingPackages.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 space-y-2">
                <p>No existing packages exist for this subject yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachModal(false);
                    handleCreatePackageFromSelected();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                >
                  Create a new package instead
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <select
                  value={targetPackageId}
                  onChange={(e) => setTargetPackageId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium"
                >
                  {matchingPackages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      [{pkg.status.toUpperCase()}] {pkg.title} ({pkg.material_count} items)
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAttachModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!targetPackageId || attaching}
                    onClick={confirmAttachToExisting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {attaching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Add to Package
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
