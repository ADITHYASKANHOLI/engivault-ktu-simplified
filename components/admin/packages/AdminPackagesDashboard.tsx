"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  LayoutGrid,
  LayoutList,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  MaterialPackage,
  MaterialPackageMetrics,
  MaterialPackageStatus,
  Subject,
} from "@/types";
import { cn, formatDate, formatFileSize } from "@/lib/utils";
import { PackageShareButton } from "@/components/packages/PackageShareButton";

interface AdminPackagesDashboardProps {
  initialPackages: MaterialPackage[];
  initialMetrics: MaterialPackageMetrics;
  subjects: Subject[];
}

const STATUS_BADGE_MAP: Record<MaterialPackageStatus, string> = {
  published:
    "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  draft: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
  archived:
    "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30",
};

export function AdminPackagesDashboard({
  initialPackages,
  initialMetrics,
  subjects,
}: AdminPackagesDashboardProps) {
  const router = useRouter();
  const [packages, setPackages] = useState<MaterialPackage[]>(initialPackages);
  const [metrics, setMetrics] = useState<MaterialPackageMetrics>(initialMetrics);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | MaterialPackageStatus>("all");
  const [viewMode, setViewMode] = useState<"list" | "card">("list");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaterialPackage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refreshPackages = async () => {
    try {
      const res = await fetch("/api/admin/packages?includeMetrics=1", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.packages)) setPackages(data.packages);
      if (data.metrics) setMetrics(data.metrics);
    } catch (err) {
      console.error("Failed to refresh packages:", err);
    }
  };

  const filteredPackages = useMemo(() => {
    const q = search.toLowerCase().trim();
    return packages.filter((pkg) => {
      if (statusFilter !== "all" && pkg.status !== statusFilter) return false;
      if (subjectFilter !== "all" && pkg.subject_id !== subjectFilter) return false;
      if (q) {
        const hit =
          pkg.title.toLowerCase().includes(q) ||
          pkg.slug.toLowerCase().includes(q) ||
          (pkg.description || "").toLowerCase().includes(q) ||
          (pkg.subject?.title || "").toLowerCase().includes(q) ||
          (pkg.subject?.code || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [packages, search, subjectFilter, statusFilter]);

  const handleStatusTransition = async (
    pkg: MaterialPackage,
    targetStatus: MaterialPackageStatus
  ) => {
    if (busyId) return;
    setBusyId(pkg.id);
    setErrorMsg(null);
    setStatusToast(null);
    try {
      const res = await fetch(`/api/admin/packages/${pkg.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: targetStatus,
          expected_version: pkg.version,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 && data.code === "UNPUBLISHED_MATERIALS") {
        setErrorMsg(
          `"${pkg.title}" contains unpublished materials. Open the package editor to review and explicitly approve publishing them.`
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Status update failed.");
      }
      await refreshPackages();
      setStatusToast(`"${pkg.title}" is now ${targetStatus}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update package status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (pkg: MaterialPackage) => {
    if (busyId) return;
    setBusyId(pkg.id);
    setErrorMsg(null);
    setStatusToast(null);
    try {
      const res = await fetch(`/api/admin/packages/${pkg.id}/duplicate`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to duplicate package.");
      }
      await refreshPackages();
      setStatusToast(`Duplicated "${pkg.title}" into a new Draft package.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to duplicate package.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    setStatusToast(null);
    try {
      const res = await fetch(`/api/admin/packages/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete package.");
      }
      setStatusToast(
        `Removed "${deleteTarget.title}". Original study materials remain available in FOLE.`
      );
      setDeleteTarget(null);
      await refreshPackages();
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not delete package.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-600 shrink-0">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                FOLE Packages
              </h1>
              <span className="text-[10px] font-bold tracking-wider font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 rounded-full uppercase">
                Study Bundles
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Curate subject-scoped material bundles with uncropped promotional flyers and shareable public pages.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/materials?view=packages"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 min-h-[42px]"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
            Public Catalog
          </Link>
          <Link
            href="/admin/dashboard/uploads"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 min-h-[42px]"
          >
            <UploadCloud className="w-3.5 h-3.5 text-emerald-500" />
            Upload Wizard
          </Link>
          <Link
            href="/admin/dashboard/packages/create"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            Create Package
          </Link>
        </div>
      </div>

      {/* Summary Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold uppercase tracking-wider font-mono text-slate-400">
            Total Packages
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono mt-1">
            {metrics.total}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold uppercase tracking-wider font-mono text-emerald-600">
            Published
          </p>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
            {metrics.published}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold uppercase tracking-wider font-mono text-amber-600">
            Drafts
          </p>
          <p className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
            {metrics.draft}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold uppercase tracking-wider font-mono text-slate-500">
            Archived
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-700 dark:text-slate-300 font-mono mt-1">
            {metrics.archived}
          </p>
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2.5"
        >
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusToast && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* Filter & View Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search packages by title, slug, or subject..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter packages by subject"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium"
          >
            <option value="all">All Subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code ? `[${sub.code}] ` : ""}
                {sub.title}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {(["all", "published", "draft", "archived"] as const).map((statusOpt) => (
              <button
                key={statusOpt}
                type="button"
                onClick={() => setStatusFilter(statusOpt)}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-all cursor-pointer",
                  statusFilter === statusOpt
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                )}
              >
                {statusOpt}
              </button>
            ))}
          </div>
        </div>

        {/* List / Card View Switcher */}
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-end lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            aria-label="List view"
            className={cn(
              "px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer",
              viewMode === "list"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                : "text-slate-500"
            )}
          >
            <LayoutList className="w-3.5 h-3.5" /> List
          </button>
          <button
            type="button"
            onClick={() => setViewMode("card")}
            aria-label="Card view"
            className={cn(
              "px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer",
              viewMode === "card"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                : "text-slate-500"
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Cards
          </button>
        </div>
      </div>

      {/* Package Collection View */}
      {filteredPackages.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <Package className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No matching study packages found
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {packages.length === 0
              ? "Create your first curated FOLE study package with an uncropped flyer and ordered materials."
              : "Try adjusting your search query, subject filter, or status filter."}
          </p>
          <Link
            href="/admin/dashboard/packages/create"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500"
          >
            <Plus className="w-3.5 h-3.5" /> Create Package
          </Link>
        </div>
      ) : viewMode === "list" ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 font-mono">
                  <th className="py-3.5 px-4">Package</th>
                  <th className="py-3.5 px-4">Subject</th>
                  <th className="py-3.5 px-4">Materials</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Updated</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredPackages.map((pkg) => {
                  const isBusy = busyId === pkg.id;
                  const flyerSrc = pkg.cover_image_path
                    ? `/api/admin/packages/${pkg.id}/flyer?v=${encodeURIComponent(
                        `${pkg.version}-${pkg.updated_at}`
                      )}`
                    : null;

                  return (
                    <tr
                      key={pkg.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-[230px]">
                          <div className="w-16 h-12 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                            {flyerSrc ? (
                              <img
                                src={flyerSrc}
                                alt={pkg.cover_image_alt || pkg.title}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-slate-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/admin/dashboard/packages/${pkg.id}/edit`}
                              className="font-bold text-slate-900 dark:text-slate-100 hover:text-emerald-600 line-clamp-1"
                            >
                              {pkg.title}
                            </Link>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              /packages/{pkg.slug}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5 max-w-[180px]">
                          <p className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {pkg.subject?.title || pkg.subject_id}
                          </p>
                          {pkg.subject?.code && (
                            <p className="text-[10px] font-mono text-slate-400">
                              {pkg.subject.code}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                            <FileText className="w-3.5 h-3.5 text-emerald-500" />
                            {pkg.material_count}
                          </span>
                          {pkg.total_file_size > 0 && (
                            <p className="text-[10px] font-mono text-slate-400">
                              {formatFileSize(pkg.total_file_size)}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            "inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                            STATUS_BADGE_MAP[pkg.status]
                          )}
                        >
                          {pkg.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                        {formatDate(pkg.updated_at)}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <Link
                            href={`/admin/dashboard/packages/${pkg.id}/edit`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:text-emerald-600"
                            title="Edit Package"
                            aria-label={`Edit ${pkg.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Link>

                          <Link
                            href={`/admin/dashboard/packages/${pkg.id}/preview`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:text-emerald-600"
                            title="Preview Package"
                            aria-label={`Preview ${pkg.title}`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Link>

                          {pkg.status === "published" && (
                            <PackageShareButton
                              variant="admin-row"
                              pkg={{
                                id: pkg.id,
                                title: pkg.title,
                                slug: pkg.slug,
                                subjectTitle: pkg.subject?.title,
                                materialCount: pkg.material_count,
                                hasCover: Boolean(pkg.cover_image_path),
                                version: pkg.version,
                                updatedAt: pkg.updated_at,
                              }}
                            />
                          )}

                          {pkg.status !== "published" ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStatusTransition(pkg, "published")}
                              className="p-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                              title={pkg.status === "archived" ? "Restore & Publish" : "Publish"}
                              aria-label={`Publish ${pkg.title}`}
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Globe className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStatusTransition(pkg, "draft")}
                              className="p-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                              title="Unpublish (Move to Draft)"
                              aria-label={`Unpublish ${pkg.title}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {pkg.status !== "archived" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStatusTransition(pkg, "archived")}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Archive Package"
                              aria-label={`Archive ${pkg.title}`}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDuplicate(pkg)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 cursor-pointer"
                            title="Duplicate Package"
                            aria-label={`Duplicate ${pkg.title}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(pkg)}
                            className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                            title="Delete Package"
                            aria-label={`Delete ${pkg.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredPackages.map((pkg) => {
            const flyerSrc = pkg.cover_image_path
              ? `/api/admin/packages/${pkg.id}/flyer?v=${encodeURIComponent(
                  `${pkg.version}-${pkg.updated_at}`
                )}`
              : null;

            return (
              <div
                key={pkg.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col shadow-xs"
              >
                <div className="bg-slate-950 border-b border-slate-800 p-3 flex items-center justify-center min-h-[190px] max-h-[260px]">
                  {flyerSrc ? (
                    <img
                      src={flyerSrc}
                      alt={pkg.cover_image_alt || pkg.title}
                      className="max-h-[230px] w-auto h-auto object-contain rounded-lg"
                    />
                  ) : (
                    <Package className="w-10 h-10 text-slate-600" />
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                        STATUS_BADGE_MAP[pkg.status]
                      )}
                    >
                      {pkg.status}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {pkg.material_count} material{pkg.material_count === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                      {pkg.title}
                    </h3>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      {pkg.subject?.code ? `${pkg.subject.code} • ` : ""}
                      {pkg.subject?.title || pkg.subject_id}
                    </p>
                  </div>

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => router.push(`/admin/dashboard/packages/${pkg.id}/edit`)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700 cursor-pointer"
                      >
                        Edit
                      </button>
                      <Link
                        href={`/admin/dashboard/packages/${pkg.id}/preview`}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                      >
                        Preview
                      </Link>
                    </div>
                    <div className="flex items-center gap-1">
                      {pkg.status === "published" && (
                        <PackageShareButton
                          variant="admin-row"
                          pkg={{
                            id: pkg.id,
                            title: pkg.title,
                            slug: pkg.slug,
                            subjectTitle: pkg.subject?.title,
                            materialCount: pkg.material_count,
                            hasCover: Boolean(pkg.cover_image_path),
                            version: pkg.version,
                            updatedAt: pkg.updated_at,
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(pkg)}
                        className="p-1.5 rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        aria-label={`Delete ${pkg.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Exact Required Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-package-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3
                  id="delete-package-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Delete &ldquo;{deleteTarget.title}&rdquo;?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Deleting this package will remove the collection and its shareable page. The original study materials will remain available in FOLE.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Package
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
