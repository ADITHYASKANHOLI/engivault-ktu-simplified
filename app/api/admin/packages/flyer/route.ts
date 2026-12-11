import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { isSafeOrigin } from "@/lib/security/origin";
import { loadPackageCoverBytes } from "@/lib/packages/flyer-server";
import { safeDeletePackageCoverIfUnreferenced } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only route for previewing, downloading, or safely cleaning up staged package flyer files
 * referenced by storage path prior to or during package editing.
 */
export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const coverPath = searchParams.get("path")?.trim();
  const download = searchParams.get("download") === "1";

  if (!coverPath || coverPath.includes("..") || coverPath.includes("\\")) {
    return NextResponse.json({ error: "Invalid flyer path." }, { status: 400 });
  }

  const loaded = await loadPackageCoverBytes(coverPath);
  if (!loaded) {
    return NextResponse.json({ error: "Flyer image not found." }, { status: 404 });
  }

  const safeFilename = (coverPath.split("/").pop() || `package-flyer.${loaded.ext}`).replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );

  return new NextResponse(new Uint8Array(loaded.buffer), {
    headers: {
      "Content-Type": loaded.mimeType,
      "Content-Length": loaded.buffer.length.toString(),
      "Content-Disposition": download ? `attachment; filename="${safeFilename}"` : "inline",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(request: NextRequest) {
  if (!isSafeOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const coverPath = searchParams.get("path")?.trim();
  const packageId = searchParams.get("packageId")?.trim();

  if (!coverPath || coverPath.includes("..") || coverPath.includes("\\")) {
    return NextResponse.json({ error: "Invalid flyer path." }, { status: 400 });
  }

  await safeDeletePackageCoverIfUnreferenced(coverPath, packageId);
  return NextResponse.json({ success: true });
}
