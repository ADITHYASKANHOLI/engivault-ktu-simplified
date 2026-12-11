import { getFileAccess, fileSignInRequired } from "@/lib/auth/file-access";
import { NextRequest, NextResponse } from "next/server";
import { searchContent } from "@/lib/queries";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await getFileAccess())) return fileSignInRequired();
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";

  if (!q.trim()) {
    return NextResponse.json([]);
  }

  const results = await searchContent(q);
  return NextResponse.json(results, { headers: { "Cache-Control": "private, no-store" } });
}
