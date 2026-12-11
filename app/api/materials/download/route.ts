import { getFileAccess, fileSignInRequired } from "@/lib/auth/file-access";
import { materialLink } from "@/lib/utils/material-link";
import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublishedMaterialsForCatalog, getAllMaterials, getPublishedPackageBySlug } from "@/lib/queries";
import { streamObject } from "@/lib/storage/stream-object";
import { isProduction } from "@/lib/queries/fallback-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const access = await getFileAccess();
  if (!access) return fileSignInRequired();

  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path")?.trim();
  const id = searchParams.get("id")?.trim();

  if (!path && !id) {
    return NextResponse.json({ error: "Missing material path or id" }, { status: 400 });
  }

  const packageSlug = searchParams.get("package");
  if (packageSlug !== null) {
    const pkg = await getPublishedPackageBySlug(packageSlug);
    if (!id || !pkg?.materials?.some(material => material.id === id)) {
      return NextResponse.json({ error: "Package material not found." }, { status: 404 });
    }
  }

  // Prevent path traversal attempts
  if (path && (path.includes("..") || path.startsWith("/") || path.includes("\\"))) {
    return NextResponse.json({ error: "Invalid material storage path" }, { status: 400 });
  }

  const isAdmin = access === "admin";

  // 1. Production / Supabase Connected Mode
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminClient();
      let query = supabase.from("materials").select(`
        id,
        storage_path,
        published,
        deleted_at,
        original_filename,
        lesson_id,
        lessons (*, modules (*, subjects (*)))
      `);

      if (id) {
        query = query.eq("id", id);
      } else if (path) {
        query = query.eq("storage_path", path);
      }

      const { data, error } = await query.maybeSingle();

      if (error || !data) {
        return NextResponse.json({ error: "Study material not found" }, { status: 404 });
      }

      // Authorization & Publication Hierarchy Verification
      const lesson = (data as any).lessons;
      const hierarchy = [data, lesson, lesson?.modules, lesson?.modules?.subjects];
      if (data.deleted_at || (!isAdmin && hierarchy.some(row => !row?.published || row.deleted_at))) {
        return NextResponse.json({ error: "This study material is not publicly available" }, { status: 403 });
      }

      const url = materialLink(data.storage_path);
      if (url) return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });

      return await streamObject(request, "engivault-materials", data.storage_path, data.original_filename || "material");
    } catch (err) {
      console.error("[MATERIALS DOWNLOAD] Error:", err);
      return NextResponse.json({ error: "Internal download error" }, { status: 500 });
    }
  }

  // 2. Offline / Local Fallback Mode
  if (isProduction()) return new Response(null, { status: 503 });
  const publishedMaterials = await getPublishedMaterialsForCatalog();
  let matched = publishedMaterials.find(
    (m) => id ? m.id === id : m.storage_path === path
  );

  // If not in published catalog, allow admin to access via all materials
  if (!matched && isAdmin) {
    const allMaterials = await getAllMaterials();
    matched = allMaterials.find(
      (m) => id ? m.id === id : m.storage_path === path
    );
  }

  if (!matched || matched.deleted_at) {
    return NextResponse.json({ error: "Study material not found" }, { status: 404 });
  }

  const url = materialLink(matched.storage_path);
  if (url) return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });

  // In offline dev mode, return a dummy PDF text representation with proper PDF headers
  const samplePdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>/Contents 4 0 R>>endobj
4 0 obj<</Length 51>>stream
BT /F1 14 Tf 50 700 Td (${matched.title}) Tj ET
endstream
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000052 00000 n 
0000000101 00000 n 
0000000192 00000 n 
trailer<</Size 5/Root 1 0 R>>
startxref
293
%%EOF`;

  return new NextResponse(samplePdf, {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${matched.original_filename || "material.pdf"}"`,
    },
  });
}
