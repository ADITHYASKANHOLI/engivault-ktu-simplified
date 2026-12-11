import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getEligibleMaterialsForSubject } from "@/lib/queries";
import { mapPackageErrorToResponse } from "@/lib/packages/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const subjectId = searchParams.get("subjectId")?.trim();
    if (!subjectId) {
      return NextResponse.json({ error: "subjectId query parameter is required." }, { status: 400 });
    }

    const materials = await getEligibleMaterialsForSubject(subjectId);
    return NextResponse.json(materials, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
