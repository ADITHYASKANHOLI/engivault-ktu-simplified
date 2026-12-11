"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Layers,
  Package,
} from "lucide-react";
import { MaterialPackage } from "@/types";
import { formatFileSize } from "@/lib/utils";
import { PackageShareButton } from "./PackageShareButton";

interface PackageCardProps {
  pkg: MaterialPackage;
}

export function PackageCard({ pkg }: PackageCardProps) {
  const versionToken = encodeURIComponent(`${pkg.version ?? 1}-${pkg.updated_at || "1"}`);
  const flyerSrc = pkg.cover_image_path
    ? `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?v=${versionToken}`
    : null;

  return (
    <article className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 overflow-hidden flex flex-col shadow-xs hover:shadow-xl hover:border-emerald-500/40 transition-all duration-300">
      {/* Uncropped Flyer Showcase */}
      <Link
        href={`/packages/${pkg.slug}`}
        className="relative bg-slate-950 border-b border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center min-h-[200px] max-h-[250px] overflow-hidden"
      >
        <span className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-950/85 backdrop-blur-xs border border-emerald-500/40 text-emerald-400 text-[10px] font-bold tracking-wider uppercase font-mono">
          <Package className="w-3 h-3" />
          FOLE PACKAGES
        </span>

        {flyerSrc ? (
          <img
            src={flyerSrc}
            alt={pkg.cover_image_alt || pkg.title}
            loading="lazy"
            className="max-h-[220px] w-auto h-auto object-contain rounded-lg transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-slate-500 py-8">
            <Package className="w-10 h-10 text-emerald-500/70" />
            <span className="text-[11px] font-mono">Study Package</span>
          </div>
        )}
      </Link>

      {/* Content */}
      <div className="p-5 flex-1 flex flex-col gap-3">
        {pkg.subject && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-500/20">
              <BookOpen className="w-3 h-3 shrink-0" />
              {pkg.subject.code ? `${pkg.subject.code} • ` : ""}
              {pkg.subject.title}
            </span>
          </div>
        )}

        <div className="space-y-1.5">
          <Link href={`/packages/${pkg.slug}`} className="block">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
              {pkg.title}
            </h3>
          </Link>
          {pkg.description && (
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
              {pkg.description}
            </p>
          )}
        </div>

        {/* Metadata Strip */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="w-3.5 h-3.5 text-emerald-500" />
            {pkg.material_count} material{pkg.material_count === 1 ? "" : "s"}
          </span>
          {pkg.total_file_size > 0 && (
            <span className="inline-flex items-center gap-1">
              <Layers className="w-3 h-3 text-slate-400" />
              {formatFileSize(pkg.total_file_size)}
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <Link
            href={`/packages/${pkg.slug}`}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold transition-colors min-h-[40px]"
          >
            <span>Open Package</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          <PackageShareButton
            variant="card"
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
        </div>
      </div>
    </article>
  );
}
