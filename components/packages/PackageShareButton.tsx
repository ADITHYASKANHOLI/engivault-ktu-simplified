"use client";

import React, { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import {
  Share2,
  Link2,
  Check,
  X,
  MessageCircle,
  Send,
  Copy,
  QrCode,
  Download,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatPackageShareCaption,
  getPackagePermanentUrl,
} from "@/lib/packages/flyer";
import { copyTextToClipboard } from "@/components/works/WorksShareButton";

export interface PackageShareInfo {
  id: string;
  title: string;
  slug: string;
  subjectTitle?: string | null;
  materialCount: number;
  hasCover?: boolean;
  version?: number;
  updatedAt?: string;
}

export interface PackageShareButtonProps {
  pkg: PackageShareInfo;
  variant?: "card" | "detail-header" | "detail-sidebar" | "admin-row";
  className?: string;
}

async function fetchOriginalFlyerFile(pkg: PackageShareInfo): Promise<File | null> {
  if (typeof window === "undefined" || !pkg.hasCover) return null;
  try {
    const v = encodeURIComponent(`${pkg.version ?? 1}-${pkg.updatedAt || "1"}`);
    const url = `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?v=${v}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = blob.type || "image/png";
    const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
    const safeName = (pkg.slug || "fole-package").replace(/[^a-z0-9-]/gi, "-");
    return new File([blob], `${safeName}-flyer.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

export function PackageShareButton({
  pkg,
  variant = "card",
  className,
}: PackageShareButtonProps) {
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedMode, setCopiedMode] = useState<"link" | "caption" | null>(null);
  const [sharingNative, setSharingNative] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const shareUrl = getPackagePermanentUrl(pkg.slug);
  const shareCaption = formatPackageShareCaption({
    title: pkg.title,
    materialCount: pkg.materialCount,
    subjectTitle: pkg.subjectTitle,
    url: shareUrl,
  });

  const vToken = encodeURIComponent(`${pkg.version ?? 1}-${pkg.updatedAt || "1"}`);
  const flyerDownloadUrl = `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?download=1&v=${vToken}`;

  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      setCanNativeShare(true);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!qrOpen || qrDataUrl) return;
    QRCode.toDataURL(shareUrl, {
      width: 512,
      margin: 2,
      color: {
        dark: "#050908",
        light: "#FFFFFF",
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.warn("[PackageShare] QR generation error:", err));
  }, [qrOpen, qrDataUrl, shareUrl]);

  const showFeedback = (mode: "link" | "caption") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setCopiedMode(mode);
    timerRef.current = setTimeout(() => setCopiedMode(null), 2400);
  };

  const handleCopyLink = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      showFeedback("link");
    } else {
      setShareOpen(true);
    }
  };

  const handleCopyCaption = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const ok = await copyTextToClipboard(shareCaption);
    if (ok) {
      showFeedback("caption");
    } else {
      setShareOpen(true);
    }
  };

  const handleNativeShare = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (!canNativeShare || typeof navigator.share !== "function") {
      setShareOpen(true);
      return;
    }

    setSharingNative(true);
    try {
      // Primary: Try sharing original flyer image file + caption + permanent URL if supported
      if (pkg.hasCover && typeof navigator.canShare === "function") {
        const flyerFile = await fetchOriginalFlyerFile(pkg);
        if (flyerFile && navigator.canShare({ files: [flyerFile] })) {
          try {
            await navigator.share({
              title: `${pkg.title} — FOLE Packages`,
              text: shareCaption,
              url: shareUrl,
              files: [flyerFile],
            });
            return;
          } catch (err: any) {
            if (err?.name === "AbortError") {
              return; // User cancelled share sheet — never treat as an error
            }
          }
        }
      }

      // Secondary: Link + caption native share fallback
      await navigator.share({
        title: `${pkg.title} — FOLE Packages`,
        text: shareCaption,
        url: shareUrl,
      });
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return; // Cancellation silently ignored
      }
      setShareOpen(true);
    } finally {
      setSharingNative(false);
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareCaption)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(
    `${pkg.title} (${pkg.materialCount} curated study materials) — FOLE Packages`
  )}`;

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `${(pkg.slug || "package").replace(/[^a-z0-9-]/gi, "-")}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <>
      {variant === "card" && (
        <div className={cn("inline-flex items-center gap-1.5", className)}>
          <button
            type="button"
            disabled={sharingNative}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShareOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors min-h-[44px] sm:min-h-[38px]"
            aria-label={`Share ${pkg.title}`}
            title="Share package options"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className={cn(
              "inline-flex items-center justify-center p-2 rounded-xl border transition-colors min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px]",
              copiedMode === "link"
                ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/40"
                : "text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
            )}
            aria-label={`Copy link for ${pkg.title}`}
            title={copiedMode === "link" ? "Link copied!" : "Copy package link"}
          >
            {copiedMode === "link" ? <Check className="w-4 h-4 text-emerald-500" /> : <Link2 className="w-4 h-4" />}
          </button>
        </div>
      )}

      {variant === "detail-header" && (
        <div className={cn("inline-flex flex-wrap items-center gap-2", className)}>
          {canNativeShare && (
            <button
              type="button"
              disabled={sharingNative}
              onClick={handleNativeShare}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors min-h-[44px] shadow-xs"
            >
              <Share2 className="w-4 h-4" />
              <span>{sharingNative ? "Preparing..." : "Share Package"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors min-h-[44px]"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Share Options</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors min-h-[44px]",
              copiedMode === "link"
                ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/40"
                : "text-slate-800 dark:text-slate-100 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
            )}
          >
            {copiedMode === "link" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5 text-slate-400" />}
            <span>{copiedMode === "link" ? "Link Copied!" : "Copy Link"}</span>
          </button>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors min-h-[44px]"
            aria-label="Open package QR code"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-500" />
            <span>QR Code</span>
          </button>
        </div>
      )}

      {variant === "detail-sidebar" && (
        <div className={cn("space-y-2.5", className)}>
          <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400 block font-semibold">
            Share Curated Package
          </span>

          <div className="grid grid-cols-2 gap-2">
            {canNativeShare ? (
              <button
                type="button"
                disabled={sharingNative}
                onClick={handleNativeShare}
                className="col-span-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors min-h-[44px] shadow-xs"
              >
                <Share2 className="w-4 h-4" />
                <span>{sharingNative ? "Preparing Flyer & Link..." : "Share with Flyer"}</span>
              </button>
            ) : null}

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 transition-colors min-h-[44px]"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 border border-sky-200 dark:border-sky-800/60 transition-colors min-h-[44px]"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Telegram</span>
            </a>

            <button
              type="button"
              onClick={handleCopyLink}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors min-h-[44px]",
                copiedMode === "link"
                  ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/40"
                  : "text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
              )}
            >
              {copiedMode === "link" ? <Check className="w-4 h-4 text-emerald-500" /> : <Link2 className="w-4 h-4" />}
              <span>{copiedMode === "link" ? "Copied!" : "Copy Link"}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyCaption}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors min-h-[44px]",
                copiedMode === "caption"
                  ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/40"
                  : "text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
              )}
            >
              {copiedMode === "caption" ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              <span>{copiedMode === "caption" ? "Copied!" : "Copy Caption"}</span>
            </button>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors min-h-[44px]"
            >
              <QrCode className="w-4 h-4 text-emerald-500" />
              <span>QR Code</span>
            </button>

            {pkg.hasCover && (
              <a
                href={flyerDownloadUrl}
                download
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors min-h-[44px]"
              >
                <Download className="w-4 h-4 text-emerald-500" />
                <span>Save Flyer</span>
              </a>
            )}
          </div>
        </div>
      )}

      {variant === "admin-row" && (
        <div className={cn("inline-flex items-center gap-1", className)}>
          <button
            type="button"
            onClick={handleCopyLink}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
            title={copiedMode === "link" ? "Share link copied!" : "Copy shareable link"}
            aria-label={`Copy shareable link for ${pkg.title}`}
          >
            {copiedMode === "link" ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
            title="Share menu, WhatsApp, caption, QR code"
            aria-label={`Share options for ${pkg.title}`}
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Share Sheet Dialog (Desktop + Fallback + Social Apps) */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={(e) => {
            e.stopPropagation();
            setShareOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pkg-share-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  FOLE PACKAGES SHARE
                </span>
                <h3 id="pkg-share-modal-title" className="text-base font-bold text-slate-900 dark:text-white mt-0.5 break-words">
                  {pkg.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close share dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono uppercase text-slate-500">
                Permanent Package URL
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 min-h-[44px] shrink-0"
                >
                  {copiedMode === "link" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {canNativeShare && (
                <button
                  type="button"
                  disabled={sharingNative}
                  onClick={handleNativeShare}
                  className="col-span-2 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors min-h-[44px]"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{sharingNative ? "Opening Share Sheet..." : "Share Natively with Cover Flyer"}</span>
                </button>
              )}

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800/60 min-h-[44px]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>

              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 border border-sky-200 dark:border-sky-800/60 min-h-[44px]"
              >
                <Send className="w-4 h-4" />
                <span>Telegram</span>
              </a>

              <button
                type="button"
                onClick={handleCopyCaption}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 min-h-[44px]"
              >
                <FileText className="w-4 h-4 text-emerald-500" />
                <span>{copiedMode === "caption" ? "Caption Copied!" : "Copy Caption"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShareOpen(false);
                  setQrOpen(true);
                }}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 min-h-[44px]"
              >
                <QrCode className="w-4 h-4 text-emerald-500" />
                <span>QR Code</span>
              </button>

              {pkg.hasCover && (
                <a
                  href={flyerDownloadUrl}
                  download
                  className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 min-h-[44px]"
                >
                  <Download className="w-4 h-4 text-emerald-500" />
                  <span>Download Original Cover Flyer</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QR Code Dialog */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={(e) => {
            e.stopPropagation();
            setQrOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pkg-qr-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 max-w-sm w-full shadow-2xl space-y-4 text-center"
          >
            <div className="flex items-center justify-between">
              <h3 id="pkg-qr-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Package QR Code
              </h3>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Close QR dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200 inline-flex items-center justify-center">
              {qrDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${pkg.title}`}
                  className="w-56 h-56 object-contain"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 break-all font-mono">
              {shareUrl}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={handleDownloadQr}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 min-h-[44px]"
              >
                <Download className="w-4 h-4" />
                <span>Download QR PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Copied Status Banner */}
      {copiedMode && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-[9999] flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-900 text-white border border-emerald-500/50 shadow-2xl"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold">
            {copiedMode === "link" ? "Package link copied!" : "Formatted share caption copied!"}
          </span>
        </div>
      )}
    </>
  );
}
