import React from "react";
import { PackageEditorWorkspace } from "@/components/admin/packages/PackageEditorWorkspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface AdminCreatePackagePageProps {
  searchParams: Promise<{
    mode?: string;
    subjectId?: string;
    materialIds?: string;
  }>;
}

export default async function AdminCreatePackagePage({
  searchParams,
}: AdminCreatePackagePageProps) {
  const params = await searchParams;
  const creationMethod = params.mode === "upload" ? "upload" : "select";
  const preselectedSubjectId = params.subjectId?.trim() || undefined;
  const preselectedMaterialIds = params.materialIds
    ? params.materialIds
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : undefined;

  return (
    <PackageEditorWorkspace
      mode="create"
      initialCreationMethod={creationMethod}
      preselectedSubjectId={preselectedSubjectId}
      preselectedMaterialIds={preselectedMaterialIds}
    />
  );
}
