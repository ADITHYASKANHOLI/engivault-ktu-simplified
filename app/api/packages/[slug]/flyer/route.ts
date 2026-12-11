import { NextRequest, NextResponse } from "next/server";
import { getPublishedPackageBySlug } from "@/lib/queries";
import { loadPackageCoverBytes } from "@/lib/packages/flyer-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

/**
 * Public verified flyer delivery for published packages.
 * Strictly returns 404 for drafts, archived packages, deleted packages, or unpublished subjects.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { slug } = await params;
    const pkg = await getPublishedPackageBySlug(slug);

    if (!pkg || pkg.status !== "published" || pkg.deleted_at || !pkg.cover_image_path) {
      return NextResponse.json({ error: "Package flyer not available." }, { status: 404 });
    }

    const loaded = await loadPackageCoverBytes(pkg.cover_image_path);
    if (!loaded) {
      return NextResponse.json({ error: "Flyer image unavailable." }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const download = searchParams.get("download") === "1";
    const hasVersion = Boolean(searchParams.get("v"));
    const safeName = `${(pkg.slug || "fole-package").replace(/[^a-z0-9-]/gi, "-")}-flyer.${loaded.ext}`;

    return new NextResponse(new Uint8Array(loaded.buffer), {
      headers: {
        "Content-Type": loaded.mimeType,
        "Content-Length": loaded.buffer.length.toString(),
        "Content-Disposition": download ? `attachment; filename="${safeName}"` : "inline",
        "Cache-Control": hasVersion
          ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600"
          : "public, max-age=300, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[PACKAGES FLYER] Error:", err);
    return NextResponse.json({ error: "Unable to load flyer." }, { status: 500 });
  }
}
