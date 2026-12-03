import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { isSafeOrigin } from "@/lib/security/origin";
import {
  packageMaterialsAttachSchema,
  packageMaterialsRemoveSchema,
} from "@/lib/validation/schemas";
import {
  attachMaterialsToPackage,
  removeMaterialsFromPackage,
} from "@/lib/queries";
import { revalidatePackage } from "@/lib/cache/revalidate";
import { mapPackageErrorToResponse } from "@/lib/packages/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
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
    const parsed = packageMaterialsAttachSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const result = await attachMaterialsToPackage(
      id,
      parsed.data.material_ids,
      parsed.data.expected_version
    );

    revalidatePackage({
      packageId: result.package.id,
      slug: result.package.slug,
      subjectSlug: result.package.subject?.slug,
    });

    return NextResponse.json({
      success: true,
      package: result.package,
      addedIds: result.addedIds,
      skippedIds: result.skippedIds,
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  if (!isSafeOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const queryMaterialId = searchParams.get("materialId") || undefined;

    let rawBody: any = {};
    if (!queryMaterialId) {
      try {
        rawBody = await request.json();
      } catch {
        rawBody = {};
      }
    } else {
      rawBody = { material_id: queryMaterialId };
    }

    const parsed = packageMaterialsRemoveSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const idsToRemove = parsed.data.material_ids
      ? parsed.data.material_ids
      : parsed.data.material_id
      ? [parsed.data.material_id]
      : [];

    const updated = await removeMaterialsFromPackage(
      id,
      idsToRemove,
      parsed.data.expected_version
    );

    revalidatePackage({
      packageId: updated.id,
      slug: updated.slug,
      subjectSlug: updated.subject?.slug,
    });

    return NextResponse.json({
      success: true,
      package: updated,
    });
  } catch (err) {
    const mapped = mapPackageErrorToResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
