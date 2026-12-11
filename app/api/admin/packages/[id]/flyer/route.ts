import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getPackageByIdForAdmin } from "@/lib/queries";
import { loadPackageCoverBytes } from "@/lib/packages/flyer-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const pkg = await getPackageByIdForAdmin(id);
  if (!pkg || !pkg.cover_image_path) {
    return NextResponse.json({ error: "Package flyer not found." }, { status: 404 });
  }

  const loaded = await loadPackageCoverBytes(pkg.cover_image_path);
  if (!loaded) {
    return NextResponse.json({ error: "Flyer image binary not found." }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const download = searchParams.get("download") === "1";
  const safeName = `${(pkg.slug || "package").replace(/[^a-z0-9-]/gi, "-")}-flyer.${loaded.ext}`;

  return new NextResponse(new Uint8Array(loaded.buffer), {
    headers: {
      "Content-Type": loaded.mimeType,
      "Content-Length": loaded.buffer.length.toString(),
      "Content-Disposition": download ? `attachment; filename="${safeName}"` : "inline",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
