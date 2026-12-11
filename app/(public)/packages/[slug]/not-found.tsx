import React from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Package } from "lucide-react";

export default function PackageNotFoundPage() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-slate-50 dark:bg-[#0B1120]">
      <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-500 mx-auto">
          <Package className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            Study Package Unavailable
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            This FOLE Package may still be a draft, was archived, or no longer exists. Browse other published packages and subject resources below.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/materials?view=packages"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Study Packages
          </Link>
          <Link
            href="/subjects"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-emerald-500/40"
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
            Browse Subjects
          </Link>
        </div>
      </div>
    </div>
  );
}
