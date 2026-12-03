import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { isSafeOrigin } from "@/lib/security/origin";
import { materialPackageCreateSchema } from "@/lib/validation/schemas";
import {
  getAllPackagesForAdmin,
  getPackageMetrics,
  createPackage,
} from "@/lib/queries";
import { revalidatePackage } from "@/lib/cache/revalidate";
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
    const status = searchParams.get("status") || undefined;
    const subjectId = searchParams.get("subjectId") || undefined;
    const search = searchParams.get("search") || undefined;
    const includeMetrics = searchParams.get("includeMetrics") === "1";

    const packages = await getAllPackagesForAdmin({ status, subjectId, search });

    if (includeMetrics) {
      const metrics = await getPackageMetrics();
      return NextResponse.json(
        { packages, metrics },
        {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
        }
      );
    }

    return NextResponse.json(packages, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      },
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function POST(request: NextRequest) {
  if (!isSafeOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = materialPackageCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const created = await createPackage(parsed.data);
    revalidatePackage({
      packageId: created.id,
      slug: created.slug,
      subjectSlug: created.subject?.slug,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
