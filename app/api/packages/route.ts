import { getPackageAccess, packageSignInRequired } from "@/lib/auth/package-access";
import { NextRequest, NextResponse } from "next/server";
import { getPublishedPackagesForCatalog } from "@/lib/queries";
import { mapPackageErrorToResponse } from "@/lib/packages/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  if (!(await getPackageAccess())) return packageSignInRequired();

  try {
    const { searchParams } = new URL(request.url);
    const subject = searchParams.get("subject") || undefined;
    const department = searchParams.get("dept") || undefined;
    const semester = searchParams.get("sem") || undefined;
    const search = searchParams.get("q") || undefined;

    const packages = await getPublishedPackagesForCatalog({
      subject,
      department,
      semester,
      search,
    });

    return NextResponse.json(packages, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
