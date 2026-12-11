import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Lock,
  Package,
} from "lucide-react";
import { getPackageByIdForAdmin } from "@/lib/queries";
import { formatFileSize } from "@/lib/utils";
import { PackageShareButton } from "@/components/packages/PackageShareButton";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface AdminPreviewPackagePageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminPreviewPackagePage({
  params,
}: AdminPreviewPackagePageProps) {
  const { id } = await params;
  const pkg = await getPackageByIdForAdmin(id);

  if (!pkg) {
    notFound();
  }

  const flyerUrl = pkg.cover_image_path
    ? `/api/admin/packages/${pkg.id}/flyer?v=${encodeURIComponent(
        `${pkg.version}-${pkg.updated_at}`
      )}`
    : null;

  const items = pkg.package_materials || [];
  const unpublishedCount = items.filter((i) => i.material && i.material.published === false).length;

  return (
    <div className="space-y-6 pb-20">
      {/* Admin Preview Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
              Admin Preview • {pkg.status}
            </span>
            {unpublishedCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[10px] font-bold inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> {unpublishedCount} Unpublished Material
                {unpublishedCount === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <p className="text-xs text-amber-900 dark:text-amber-100">
            This admin preview shows how your flyer and ordered playlist look regardless of draft/archived status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/admin/dashboard/packages"
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Packages
          </Link>
          <Link
            href={`/admin/dashboard/packages/${pkg.id}/edit`}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit Package
          </Link>
          {pkg.status === "published" && (
            <Link
              href={`/packages/${pkg.slug}`}
              target="_blank"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-500"
            >
              Open Public Page <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Preview Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Flyer Column (Natural Uncropped Rendering) */}
        <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 sm:p-5 space-y-4">
          <div className="rounded-2xl overflow-hidden bg-slate-900/70 border border-slate-800 flex items-center justify-center min-h-[240px]">
            {flyerUrl ? (
              <img
                src={flyerUrl}
                alt={pkg.cover_image_alt || pkg.title}
                className="w-full h-auto max-h-[680px] object-contain"
              />
            ) : (
              <div className="p-8 text-center space-y-2 text-slate-400">
                <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
                <p className="text-xs font-semibold">No Cover Flyer Uploaded Yet</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              {pkg.cover_image_width && pkg.cover_image_height
                ? `${pkg.cover_image_width} × ${pkg.cover_image_height} px (Uncropped)`
                : "Original Ratio"}
            </span>
            {flyerUrl && (
              <a
                href={`${flyerUrl}&download=1`}
                download
                className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Download Flyer
              </a>
            )}
          </div>
        </div>

        {/* Metadata & Materials Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                <Package className="w-3.5 h-3.5" />
                FOLE Packages
              </span>
              {pkg.subject && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                  {pkg.subject.code ? `${pkg.subject.code} • ` : ""}
                  {pkg.subject.title}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {pkg.title}
            </h1>

            {pkg.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {pkg.description}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>
                  <strong className="text-slate-900 dark:text-white">{items.length}</strong> attached document
                  {items.length === 1 ? "" : "s"}
                </span>
                {pkg.total_file_size > 0 && (
                  <span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatFileSize(pkg.total_file_size)}
                    </strong>{" "}
                    total size
                  </span>
                )}
              </div>

              {pkg.status === "published" && (
                <PackageShareButton
                  variant="detail-header"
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
            </div>
          </div>

          {/* Playlist Order Preview */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider font-mono">
              Curated Study Playlist ({items.length})
            </h2>

            {items.length === 0 ? (
              <p className="text-xs text-slate-500">No materials are attached to this package yet.</p>
            ) : (
              <div className="space-y-2.5">
                {items.map((item, idx) => {
                  const mat = item.material;
                  if (!mat) return null;
                  const isHidden = mat.published === false || Boolean(item.ineligible_reason);

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-mono font-bold text-slate-700 dark:text-slate-300 shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {mat.title}
                            </p>
                            {isHidden && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                {item.ineligible_reason || "Unpublished"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {mat.module?.title ? `${mat.module.title} • ` : ""}
                            {mat.lesson?.title || ""}
                            {typeof mat.file_size === "number"
                              ? ` • ${formatFileSize(mat.file_size)}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      <a
                        href={`/api/materials/download?id=${encodeURIComponent(mat.id)}&inline=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 shrink-0 inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5 text-emerald-500" />
                        Open
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
