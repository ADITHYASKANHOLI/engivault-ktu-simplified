import fs from "fs/promises";
import path from "path";
import { createAdminClient, isSupabaseConfigured } from "@/lib/supabase/admin";
import { validateImageBytes } from "@/lib/security/magic-bytes";
import { validateFlyerBuffer } from "@/lib/space/flyer";
import { getFallbackPackageCoverAsset, isProduction } from "@/lib/queries/fallback-store";
import { PACKAGE_FLYER_BUCKET } from "./flyer";

export interface LoadedCoverBytes {
  buffer: Buffer;
  mimeType: string;
  width?: number;
  height?: number;
  ext: string;
}

function extFromMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

/**
 * Loads validated binary bytes for a stored package cover flyer across:
 * 1. Verified static FOLE public branding/campus assets (/branding/*, /images/*)
 * 2. Supabase Storage private bucket 'engivault-package-covers' (and legacy 'engivault-thumbnails')
 * 3. Local dev store assets (only when non-production and Supabase not configured)
 *
 * Strictly validates raster magic bytes before returning.
 */
export async function loadPackageCoverBytes(coverPath: string | null | undefined): Promise<LoadedCoverBytes | null> {
  if (!coverPath || typeof coverPath !== "string") return null;
  const trimmed = coverPath.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\")) {
    return null;
  }

  let rawBuffer: Buffer | null = null;

  // 1. Safe curated static assets under /public/branding or /public/images
  if (trimmed.startsWith("/branding/") || trimmed.startsWith("/images/")) {
    const publicRoot = path.resolve(process.cwd(), "public");
    const candidate = path.resolve(publicRoot, trimmed.replace(/^\/+/, ""));
    if (
      candidate.startsWith(path.join(publicRoot, "branding") + path.sep) ||
      candidate.startsWith(path.join(publicRoot, "images") + path.sep)
    ) {
      try {
        rawBuffer = await fs.readFile(candidate);
      } catch {
        rawBuffer = null;
      }
    }
  }

  // 2. Supabase Storage
  if (!rawBuffer && isSupabaseConfigured() && !trimmed.startsWith("/")) {
    const supabase = createAdminClient();
    const { data, error } = await supabase.storage.from(PACKAGE_FLYER_BUCKET).download(trimmed);
    if (!error && data) {
      rawBuffer = Buffer.from(await data.arrayBuffer());
    } else {
      // Legacy fallback if stored in engivault-thumbnails
      const { data: legacyData, error: legacyErr } = await supabase.storage
        .from("engivault-thumbnails")
        .download(trimmed);
      if (!legacyErr && legacyData) {
        rawBuffer = Buffer.from(await legacyData.arrayBuffer());
      }
    }
  }

  // 3. Local development store fallback (strictly disabled in production)
  if (!rawBuffer && !isProduction() && !isSupabaseConfigured()) {
    const localAsset = getFallbackPackageCoverAsset(trimmed);
    if (localAsset?.dataBase64) {
      rawBuffer = Buffer.from(localAsset.dataBase64, "base64");
    }
  }

  if (!rawBuffer) return null;

  const magic = validateImageBytes(rawBuffer);
  if (!magic.valid || !magic.detectedType) {
    return null;
  }

  const parsed = validateFlyerBuffer(rawBuffer);
  return {
    buffer: rawBuffer,
    mimeType: magic.detectedType,
    width: parsed.width,
    height: parsed.height,
    ext: extFromMime(magic.detectedType),
  };
}
