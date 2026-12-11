import { validateImageBytes } from "@/lib/security/magic-bytes";
import { validateFlyerBuffer, AllowedFlyerMime, ALLOWED_FLYER_MIME_TYPES } from "@/lib/space/flyer";

/**
 * Configurable safety bounds for package cover flyer uploads.
 * Values can be tuned via server environment variables without code changes.
 */
function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export const PACKAGE_FLYER_BUCKET = "engivault-package-covers";
export const MAX_PACKAGE_FLYER_BYTES = parsePositiveIntEnv(
  process.env.PACKAGE_FLYER_MAX_BYTES,
  10 * 1024 * 1024 // 10 MB default
);
export const MAX_PACKAGE_FLYER_DIMENSION = parsePositiveIntEnv(
  process.env.PACKAGE_FLYER_MAX_DIMENSION,
  8192 // 8K single-axis ceiling against decompression bombs
);
export const MAX_PACKAGE_FLYER_PIXELS = parsePositiveIntEnv(
  process.env.PACKAGE_FLYER_MAX_PIXELS,
  40_000_000 // 40 MP ceiling against pixel bombs
);
export const MIN_PACKAGE_FLYER_DIMENSION = 16;

export interface PackageFlyerValidationResult {
  valid: boolean;
  mime?: AllowedFlyerMime;
  width?: number;
  height?: number;
  bytes?: number;
  error?: string;
}

/**
 * Verifies raster container integrity beyond initial magic bytes:
 * - Rejects malformed containers and extreme header dimensions (pixel bombs)
 * - Allows arbitrary natural aspect ratios (portrait, square, landscape, panoramic)
 */
export function validatePackageFlyerBuffer(buffer: Buffer): PackageFlyerValidationResult {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 16) {
    return { valid: false, error: "Flyer file buffer is empty or truncated." };
  }

  if (buffer.length > MAX_PACKAGE_FLYER_BYTES) {
    return {
      valid: false,
      error: `Cover flyer exceeds the ${(MAX_PACKAGE_FLYER_BYTES / (1024 * 1024)).toFixed(0)}MB limit.`,
    };
  }

  // Reject XML/HTML/SVG payloads explicitly even if prefixed later
  const headText = buffer.subarray(0, Math.min(buffer.length, 256)).toString("utf8").trimStart().toLowerCase();
  if (headText.startsWith("<svg") || headText.startsWith("<?xml") || headText.startsWith("<!doctype") || headText.startsWith("<html")) {
    return {
      valid: false,
      error: "Vector SVG and markup files are not allowed. Upload a genuine JPEG, PNG, or WebP raster image.",
    };
  }

  const magicCheck = validateImageBytes(buffer);
  if (!magicCheck.valid || !magicCheck.detectedType) {
    return {
      valid: false,
      error: magicCheck.error || "Invalid image bytes. Only JPEG, PNG, and WebP are accepted.",
    };
  }

  const mime = magicCheck.detectedType as AllowedFlyerMime;
  if (!ALLOWED_FLYER_MIME_TYPES.includes(mime)) {
    return {
      valid: false,
      error: "Unsupported image format. Allowed formats: JPEG, PNG, WebP.",
    };
  }

  // Structural header check & natural dimension parsing
  const flyerCheck = validateFlyerBuffer(buffer);
  if (!flyerCheck.isValid) {
    return {
      valid: false,
      error: flyerCheck.error || "Failed structural raster header validation.",
    };
  }

  // Verify container framing signatures for stricter safety against truncated/polyglot images
  if (mime === "image/png") {
    const hasIhdr = buffer.length >= 24 && buffer.toString("ascii", 12, 16) === "IHDR";
    if (!hasIhdr) {
      return { valid: false, error: "Malformed PNG image: missing IHDR chunk." };
    }
  } else if (mime === "image/webp") {
    const riffDeclaredSize = buffer.readUInt32LE(4) + 8;
    if (riffDeclaredSize < 20 || buffer.length < 20) {
      return { valid: false, error: "Malformed WebP container header." };
    }
  }

  const width = flyerCheck.width;
  const height = flyerCheck.height;

  if (!width || !height) {
    return {
      valid: false,
      error: "Could not read decoded image dimensions from flyer file. Ensure the image is not corrupted.",
    };
  }

  if (width < MIN_PACKAGE_FLYER_DIMENSION || height < MIN_PACKAGE_FLYER_DIMENSION) {
    return {
      valid: false,
      error: `Cover flyer dimensions (${width}x${height}) are too small. Minimum ${MIN_PACKAGE_FLYER_DIMENSION}px on each side.`,
    };
  }

  if (width > MAX_PACKAGE_FLYER_DIMENSION || height > MAX_PACKAGE_FLYER_DIMENSION) {
    return {
      valid: false,
      error: `Cover flyer dimensions (${width}x${height}) exceed safety limit of ${MAX_PACKAGE_FLYER_DIMENSION}px.`,
    };
  }

  if (width * height > MAX_PACKAGE_FLYER_PIXELS) {
    return {
      valid: false,
      error: `Cover flyer pixel count exceeds decoded safety limit (${Math.round(MAX_PACKAGE_FLYER_PIXELS / 1_000_000)}MP).`,
    };
  }

  return {
    valid: true,
    mime,
    width,
    height,
    bytes: buffer.length,
  };
}

/**
 * Computes exact proportional box for placing an arbitrary-aspect flyer inside a target frame
 * using contain-style scaling without cropping or distortion.
 */
export function computeContainBox(
  naturalWidth: number | null | undefined,
  naturalHeight: number | null | undefined,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (!naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

/**
 * Computes trusted canonical site origin from server/client environment variables.
 */
export function getPackageCanonicalOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }

  let raw = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000"
  ).trim();

  if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
    raw = `https://${raw}`;
  }

  if (process.env.NODE_ENV === "production" && raw.startsWith("http://") && !raw.includes("localhost")) {
    raw = raw.replace("http://", "https://");
  }

  return raw.replace(/\/+$/, "");
}

export function getPackagePermanentUrl(slug: string, origin?: string): string {
  const cleanSlug = encodeURIComponent(String(slug || "").trim());
  const base = (origin || getPackageCanonicalOrigin()).replace(/\/+$/, "");
  return `${base}/packages/${cleanSlug}`;
}

export function formatPackageShareCaption(input: {
  title: string;
  materialCount: number;
  subjectTitle?: string | null;
  url: string;
}): string {
  const count = Math.max(0, input.materialCount || 0);
  const unit = count === 1 ? "curated study material" : "curated study materials";
  const subjectSuffix = input.subjectTitle ? ` for ${input.subjectTitle}` : "";
  return [
    "FOLE PACKAGES",
    "",
    input.title.trim(),
    "",
    `${count} ${unit}${subjectSuffix}, including notes, previous year questions and revision resources.`,
    "",
    "Access the complete package:",
    input.url,
    "",
    "FOLE — Learn together.",
  ].join("\n");
}
