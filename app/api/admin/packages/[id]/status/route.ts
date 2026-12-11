import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { isSafeOrigin } from "@/lib/security/origin";
import { packageStatusTransitionSchema } from "@/lib/validation/schemas";
import { transitionPackageStatus } from "@/lib/queries";
import { revalidateContentHierarchy, revalidatePackage } from "@/lib/cache/revalidate";
import { mapPackageErrorToResponse } from "@/lib/packages/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

async function handleStatusChange(request: NextRequest, { params }: RouteParams) {
  if (!isSafeOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = packageStatusTransitionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const updated = await transitionPackageStatus(id, parsed.data.status, {
      publishMaterialIds: parsed.data.publish_material_ids,
      expectedVersion: parsed.data.expected_version,
    });

    revalidatePackage({
      packageId: updated.id,
      slug: updated.slug,
      subjectSlug: updated.subject?.slug,
    });

    if (parsed.data.publish_material_ids?.length) {
      revalidateContentHierarchy({
        subjectSlug: updated.subject?.slug,
      });
    }

    return NextResponse.json(updated);
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export const PATCH = handleStatusChange;
export const POST = handleStatusChange;
