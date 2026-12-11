"use client";

import React, { useRef, useState } from "react";
import {
  Upload,
  Image as ImageIcon,
  Trash2,
  Download,
  AlertCircle,
  Loader2,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn, formatFileSize } from "@/lib/utils";
import {
  MAX_PACKAGE_FLYER_DIMENSION,
  MAX_PACKAGE_FLYER_PIXELS,
} from "@/lib/packages/flyer";

export interface CoverFlyerValue {
  path: string | null;
  alt: string;
  width: number | null;
  height: number | null;
  previewUrl?: string | null;
}

interface PackageCoverUploaderProps {
  value: CoverFlyerValue;
  onChange: (next: CoverFlyerValue) => void;
  disabled?: boolean;
  packageId?: string;
}

function getAspectLabel(width?: number | null, height?: number | null): string {
  if (!width || !height) return "Natural Proportions";
  const ratio = width / height;
  if (ratio >= 0.92 && ratio <= 1.08) return `Square (${width} × ${height})`;
  if (ratio < 0.92) return `Portrait (${width} × ${height})`;
  return `Landscape (${width} × ${height})`;
}

async function decodeImageDimensions(file: File): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file);
    const width = bmp.width;
    const height = bmp.height;
    bmp.close();
    return { width, height };
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      URL.revokeObjectURL(url);
      resolve({ width: w, height: h });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Selected image could not be decoded as a valid JPEG, PNG, or WebP file."));
    };
    img.src = url;
  });
}

export function PackageCoverUploader({
  value,
  onChange,
  disabled = false,
  packageId,
}: PackageCoverUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);

  const activePreviewUrl =
    localObjectUrl ||
    value.previewUrl ||
    (value.path
      ? `/api/admin/packages/flyer?path=${encodeURIComponent(value.path)}`
      : null);

  const downloadHref = value.path
    ? `/api/admin/packages/flyer?path=${encodeURIComponent(value.path)}&download=1`
    : activePreviewUrl;

  const uploadFlyerFile = async (file: File) => {
    if (disabled || uploading) return;
    setError(null);

    const allowedMimes = ["image/jpeg", "image/png", "image/webp"];
    const lowerName = file.name.toLowerCase();
    const looksLikeValidExt =
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".webp");

    if (
      lowerName.endsWith(".svg") ||
      file.type?.includes("svg") ||
      (file.type && !allowedMimes.includes(file.type.toLowerCase())) ||
      (!file.type && !looksLikeValidExt)
    ) {
      setError("Invalid image type. Only genuine JPEG, PNG, or WebP raster flyers are permitted.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Cover flyer exceeds the 10MB file size limit.");
      return;
    }

    setUploading(true);
    let clientDims: { width: number; height: number } | null = null;
    try {
      clientDims = await decodeImageDimensions(file);
      if (
        clientDims.width > MAX_PACKAGE_FLYER_DIMENSION ||
        clientDims.height > MAX_PACKAGE_FLYER_DIMENSION ||
        clientDims.width * clientDims.height > MAX_PACKAGE_FLYER_PIXELS
      ) {
        throw new Error(
          `Image resolution (${clientDims.width}×${clientDims.height}) exceeds safe decoded dimensions.`
        );
      }
    } catch (decodeErr: any) {
      setUploading(false);
      setError(decodeErr?.message || "Image failed decoding validation.");
      return;
    }

    const previousPath = value.path;

    try {
      // 1. Request authorized signed upload target
      const authRes = await fetch("/api/admin/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bucket: "engivault-package-covers",
          filename: file.name,
          mime_type: file.type || "image/png",
          file_size: file.size,
          folder: "package-covers",
        }),
      });

      const authData = await authRes.json().catch(() => ({}));
      if (!authRes.ok) {
        throw new Error(authData.error || "Failed to authorize flyer upload.");
      }

      let verifiedPath = authData.storagePath as string;
      let verifiedWidth = clientDims.width;
      let verifiedHeight = clientDims.height;
      let previewUrl = authData.previewUrl as string | undefined;

      if (authData.mode === "supabase-direct" && authData.token && authData.storagePath) {
        try {
          const supabase = createClient();
          const { error: uploadErr } = await supabase.storage
            .from("engivault-package-covers")
            .uploadToSignedUrl(authData.storagePath, authData.token, file);
          if (uploadErr) throw uploadErr;

          const verifyRes = await fetch("/api/admin/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "verify",
              bucket: "engivault-package-covers",
              storagePath: authData.storagePath,
              filename: file.name,
            }),
          });
          const verifyData = await verifyRes.json().catch(() => ({}));
          if (!verifyRes.ok) {
            throw new Error(verifyData.error || "Uploaded cover failed server binary verification.");
          }
          verifiedWidth = verifyData.width || verifiedWidth;
          verifiedHeight = verifyData.height || verifiedHeight;
          previewUrl = verifyData.previewUrl;
        } catch (signedErr: any) {
          console.warn("Direct signed cover upload failed, falling back to multipart:", signedErr?.message);
          const formData = new FormData();
          formData.append("file", file);
          formData.append("bucket", "engivault-package-covers");
          formData.append("folder", "package-covers");

          const multiRes = await fetch("/api/admin/upload", {
            method: "POST",
            body: formData,
          });
          const multiData = await multiRes.json().catch(() => ({}));
          if (!multiRes.ok) {
            throw new Error(multiData.error || "Cover flyer server upload failed.");
          }
          verifiedPath = multiData.storagePath;
          verifiedWidth = multiData.width || verifiedWidth;
          verifiedHeight = multiData.height || verifiedHeight;
          previewUrl = multiData.previewUrl;
        }
      } else {
        // Local simulation / server multipart path: send real bytes for magic-byte + pixel checks
        const formData = new FormData();
        formData.append("file", file);
        formData.append("bucket", "engivault-package-covers");
        formData.append("folder", "package-covers");

        const multiRes = await fetch("/api/admin/upload", {
          method: "POST",
          body: formData,
        });
        const multiData = await multiRes.json().catch(() => ({}));
        if (!multiRes.ok) {
          throw new Error(multiData.error || "Cover flyer upload validation failed.");
        }
        verifiedPath = multiData.storagePath;
        verifiedWidth = multiData.width || verifiedWidth;
        verifiedHeight = multiData.height || verifiedHeight;
        previewUrl = multiData.previewUrl;
      }

      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      setLocalObjectUrl(URL.createObjectURL(file));
      setFileMeta({ name: file.name, size: file.size });

      onChange({
        path: verifiedPath,
        alt: value.alt || file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "),
        width: verifiedWidth,
        height: verifiedHeight,
        previewUrl:
          previewUrl || `/api/admin/packages/flyer?path=${encodeURIComponent(verifiedPath)}`,
      });

      // Safe cleanup of previously staged unsaved draft flyer (never removes shared/saved covers)
      if (!packageId && previousPath && previousPath !== verifiedPath && previousPath.startsWith("package-covers/")) {
        fetch(`/api/admin/packages/flyer?path=${encodeURIComponent(previousPath)}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    } catch (err: any) {
      setError(err?.message || "Failed to upload cover flyer.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    const pathToCleanup = value.path;
    if (localObjectUrl) {
      URL.revokeObjectURL(localObjectUrl);
      setLocalObjectUrl(null);
    }
    setFileMeta(null);
    setError(null);
    onChange({
      path: null,
      alt: value.alt,
      width: null,
      height: null,
      previewUrl: null,
    });

    if (!packageId && pathToCleanup && pathToCleanup.startsWith("package-covers/")) {
      fetch(`/api/admin/packages/flyer?path=${encodeURIComponent(pathToCleanup)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || uploading}
        onChange={(e) => {
          if (e.target.files?.[0]) {
            uploadFlyerFile(e.target.files[0]);
          }
        }}
        className="hidden"
      />

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !uploading) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.[0]) {
              uploadFlyerFile(e.dataTransfer.files[0]);
            }
          }}
          onClick={() => !disabled && !uploading && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !disabled && !uploading) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          aria-label={value.path ? "Replace cover flyer image" : "Upload cover flyer image"}
          className={cn(
            "p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center text-center gap-3 min-h-[240px]",
            isDragging
              ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
              : "border-slate-200 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/60 dark:bg-slate-900/50",
            (disabled || uploading) && "opacity-60 cursor-wait"
          )}
        >
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            {uploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
          </div>
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              {uploading
                ? "Validating & Storing Cover Flyer..."
                : value.path
                ? "Drag & drop or click to replace flyer"
                : "Drag & drop cover flyer, or browse"}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              Portrait, square, landscape, or custom ratios supported with zero forced cropping. JPEG, PNG, WebP up to 10MB.
            </p>
          </div>
          {fileMeta && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="truncate max-w-[200px]">{fileMeta.name}</span>
              <span>({formatFileSize(fileMeta.size)})</span>
            </span>
          )}
        </div>

        {/* Full Proportions Preview Pane (object-contain) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
              <span>Uncropped Flyer Preview</span>
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {getAspectLabel(value.width, value.height)}
            </span>
          </div>

          {activePreviewUrl ? (
            <div className="w-full rounded-xl bg-slate-950 border border-slate-200 dark:border-slate-800 p-2 flex items-center justify-center min-h-[200px] max-h-[420px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePreviewUrl}
                alt={value.alt || "Package cover flyer preview"}
                className="max-w-full max-h-[390px] w-auto h-auto object-contain rounded-lg"
              />
            </div>
          ) : (
            <div className="w-full min-h-[200px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-slate-400 p-6">
              <ImageIcon className="w-8 h-8 stroke-1" />
              <span className="text-xs font-medium">No cover flyer uploaded yet</span>
              <span className="text-[10px] font-mono">Required before publishing</span>
            </div>
          )}

          {value.path && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || uploading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 min-h-[36px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Replace</span>
                </button>
                {downloadHref && (
                  <a
                    href={downloadHref}
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 min-h-[36px]"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Original</span>
                  </a>
                )}
              </div>
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={handleRemove}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Flyer</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Optional Alt Text */}
      <div>
        <label
          htmlFor="pkg-cover-alt"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
        >
          Flyer Accessibility Description (Optional)
        </label>
        <input
          id="pkg-cover-alt"
          type="text"
          value={value.alt}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, alt: e.target.value })}
          placeholder="e.g. Engineering Mathematics S1 Exam Essentials poster with syllabus highlights"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 min-h-[44px]"
        />
      </div>
    </div>
  );
}
