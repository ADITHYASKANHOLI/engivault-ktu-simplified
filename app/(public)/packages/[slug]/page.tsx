import { getPackageAccess, packageSignInUrl } from "@/lib/auth/package-access";
import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Package,
  Sparkles,
} from "lucide-react";
import { getPublishedPackageBySlug } from "@/lib/queries";
import {
  getPackageCanonicalOrigin,
  getPackagePermanentUrl,
} from "@/lib/packages/flyer";
import { formatDate, formatFileSize } from "@/lib/utils";
import { PackageShareButton } from "@/components/packages/PackageShareButton";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface PublicPackagePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PublicPackagePageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!(await getPackageAccess())) return { title: "Sign in to view FOLE Packages" };
  const pkg = await getPublishedPackageBySlug(slug);

  if (!pkg) {
    notFound();
  }

  const origin = getPackageCanonicalOrigin();
  const canonicalUrl = getPackagePermanentUrl(pkg.slug, origin);
  const versionToken = encodeURIComponent(`${pkg.version ?? 1}-${pkg.updated_at || "1"}`);
  const ogImageUrl = `${origin}/api/packages/${encodeURIComponent(pkg.slug)}/og?v=${versionToken}`;

  const materialCount = pkg.material_count ?? pkg.materials?.length ?? 0;
  const subjectPart = pkg.subject?.title ? ` for ${pkg.subject.title}` : "";
  const description =
    pkg.description?.trim().slice(0, 220) ||
    `${materialCount} curated study material${
      materialCount === 1 ? "" : "s"
    }${subjectPart} — notes, question banks & revision resources on FOLE.`;

  return {
    title: `${pkg.title} — FOLE Packages`,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: pkg.title,
      description,
      url: canonicalUrl,
      siteName: "FOLE — Free Open Learning & Education",
      type: "website",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: pkg.cover_image_alt || pkg.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: pkg.title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function PublicPackageDetailPage({
  params,
}: PublicPackagePageProps) {
  const { slug } = await params;
  if (!(await getPackageAccess())) redirect(packageSignInUrl(`/packages/${encodeURIComponent(slug)}`));
  const pkg = await getPublishedPackageBySlug(slug);

  if (!pkg) {
    notFound();
  }

  const versionToken = encodeURIComponent(`${pkg.version ?? 1}-${pkg.updated_at || "1"}`);
  const flyerUrl = pkg.cover_image_path
    ? `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?v=${versionToken}`
    : null;
  const flyerDownloadUrl = flyerUrl
    ? `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?download=1&v=${versionToken}`
    : null;

  const materials = pkg.materials || [];
  const shareInfo = {
    id: pkg.id,
    title: pkg.title,
    slug: pkg.slug,
    subjectTitle: pkg.subject?.title,
    materialCount: materials.length,
    hasCover: Boolean(pkg.cover_image_path),
    version: pkg.version,
    updatedAt: pkg.updated_at,
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
        {/* Breadcrumb Navigation */}
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"
        >
          <Link href="/" className="hover:text-emerald-600 transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <Link
            href="/materials?view=packages"
            className="hover:text-emerald-600 transition-colors"
          >
            Packages
          </Link>
          {pkg.subject && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <Link
                href={`/subjects/${pkg.subject.slug}`}
                className="hover:text-emerald-600 transition-colors"
              >
                {pkg.subject.code ? `${pkg.subject.code} • ` : ""}
                {pkg.subject.title}
              </Link>
            </>
          )}
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-900 dark:text-slate-100 font-semibold truncate max-w-[260px]">
            {pkg.title}
          </span>
        </nav>

        {/* Main Hero & Playlist Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Uncropped Natural-Proportion Promotional Flyer */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 sm:p-5 shadow-xl space-y-4">
              <div className="rounded-2xl bg-slate-900/70 border border-slate-800/90 overflow-hidden flex items-center justify-center min-h-[260px]">
                {flyerUrl ? (
                  <img
                    src={flyerUrl}
                    alt={pkg.cover_image_alt || pkg.title}
                    className="w-full h-auto max-h-[780px] object-contain"
                  />
                ) : (
                  <div className="py-16 text-center space-y-2 text-slate-400">
                    <Package className="w-12 h-12 mx-auto text-emerald-500/70" />
                    <p className="text-xs font-mono uppercase tracking-wider">FOLE PACKAGES</p>
                  </div>
                )}
              </div>

              {/* Flyer Utility Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] font-mono text-slate-400">
                  {pkg.cover_image_width && pkg.cover_image_height
                    ? `${pkg.cover_image_width} × ${pkg.cover_image_height} px • Uncropped Flyer`
                    : "FOLE Package Flyer"}
                </span>
                {flyerDownloadUrl && (
                  <a
                    href={flyerDownloadUrl}
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/50 text-xs font-semibold text-emerald-400 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Flyer
                  </a>
                )}
              </div>
            </div>

            {/* Secondary Share Box */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Share this Study Bundle
                </p>
                <p className="text-[11px] text-slate-500">
                  WhatsApp, Telegram, QR code & flyer share ready
                </p>
              </div>
              <PackageShareButton variant="detail-sidebar" pkg={shareInfo} />
            </div>
          </div>

          {/* Right Column: Title, Context, Share & Ordered Materials */}
          <div className="lg:col-span-7 space-y-6">
            {/* Header Summary Card */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold uppercase tracking-wider font-mono">
                  <Package className="w-3.5 h-3.5" />
                  FOLE PACKAGES
                </span>
                {pkg.subject && (
                  <Link
                    href={`/subjects/${pkg.subject.slug}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/10 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                    {pkg.subject.code ? `${pkg.subject.code} • ` : ""}
                    {pkg.subject.title}
                  </Link>
                )}
                {pkg.subject?.department?.name && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[11px] font-medium">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                    {pkg.subject.department.name}
                  </span>
                )}
                {(pkg.subject?.semester?.title || pkg.subject?.semester_number) && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[11px] font-medium">
                    {pkg.subject.semester?.title || `Semester ${pkg.subject.semester_number}`}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <h1 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                  {pkg.title}
                </h1>
                {pkg.description && (
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {pkg.description}
                  </p>
                )}
              </div>

              {/* Meta & Primary Share Bar */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <FileText className="w-4 h-4 text-emerald-500" />
                    {materials.length} Study Material{materials.length === 1 ? "" : "s"}
                  </span>
                  {pkg.total_file_size > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-slate-400" />
                      {formatFileSize(pkg.total_file_size)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-slate-400" />
                    Updated {formatDate(pkg.updated_at)}
                  </span>
                </div>

                <PackageShareButton variant="detail-header" pkg={shareInfo} />
              </div>
            </section>

            {/* Curated Study Playlist Section */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Included Study Materials ({materials.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ordered sequentially for structured revision. Each file opens securely via FOLE storage.
                  </p>
                </div>
                {pkg.subject && (
                  <Link
                    href={`/subjects/${pkg.subject.slug}`}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-500 inline-flex items-center gap-1"
                  >
                    Explore full subject <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              {materials.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-center space-y-3">
                  <Package className="w-9 h-9 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    No publicly accessible materials are currently active in this bundle
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Some documents in this package may be undergoing faculty review or unpublished updates.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {pkg.subject && (
                      <Link
                        href={`/subjects/${pkg.subject.slug}`}
                        className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500"
                      >
                        Visit {pkg.subject.title}
                      </Link>
                    )}
                    <Link
                      href="/materials?view=packages"
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Browse Other Packages
                    </Link>
                  </div>
                </div>
              ) : (
                <ol className="space-y-3">
                  {materials.map((mat, index) => {
                    const isLink = mat.mime_type === "text/uri-list";
                    const viewHref = `/api/materials/download?package=${encodeURIComponent(pkg.slug)}&id=${encodeURIComponent(
                      mat.id
                    )}&inline=1`;
                    const downloadHref = `/api/materials/download?package=${encodeURIComponent(pkg.slug)}&id=${encodeURIComponent(
                      mat.id
                    )}`;

                    return (
                      <li
                        key={mat.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-emerald-500/35 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-emerald-950/80 border border-slate-800 dark:border-emerald-500/30 text-white dark:text-emerald-300 text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {index + 1}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                                {mat.title}
                              </h3>
                              <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold uppercase text-slate-600 dark:text-slate-300">
                                {mat.material_type}
                              </span>
                            </div>

                            {mat.description && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                                {mat.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              {mat.module?.title && <span>{mat.module.title}</span>}
                              {mat.module?.title && mat.lesson?.title && <span>•</span>}
                              {mat.lesson?.title && <span>{mat.lesson.title}</span>}
                              {typeof mat.file_size === "number" && mat.file_size > 0 && (
                                <>
                                  <span>•</span>
                                  <span className="font-mono">
                                    {formatFileSize(mat.file_size)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <a
                            href={viewHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[40px]"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
                            <span>{isLink ? "Open link" : "View"}</span>
                          </a>

                          {!isLink && <a
                            href={downloadHref}
                            download={mat.original_filename || true}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs min-h-[40px]"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </a>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {/* Bottom Back Link */}
            <div className="pt-2">
              <Link
                href="/materials?view=packages"
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-emerald-600 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> Back to all Study Packages & Materials
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
