import { getPackageAccess, packageSignInRequired } from "@/lib/auth/package-access";
import { NextRequest, NextResponse } from "next/server";
import { getPublishedPackageBySlug } from "@/lib/queries";
import { mapPackageErrorToResponse } from "@/lib/packages/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  if (!(await getPackageAccess())) return packageSignInRequired();

  try {
    const { slug } = await params;
    const pkg = await getPublishedPackageBySlug(slug);

    if (!pkg || pkg.status !== "published" || pkg.deleted_at) {
      return NextResponse.json({ error: "Package not found." }, { status: 404 });
    }

    return NextResponse.json(pkg, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
