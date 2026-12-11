import React from "react";
import { notFound } from "next/navigation";
import { getPackageByIdForAdmin } from "@/lib/queries";
import { PackageEditorWorkspace } from "@/components/admin/packages/PackageEditorWorkspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface AdminEditPackagePageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminEditPackagePage({
  params,
}: AdminEditPackagePageProps) {
  const { id } = await params;
  const pkg = await getPackageByIdForAdmin(id);

  if (!pkg) {
    notFound();
  }

  return <PackageEditorWorkspace mode="edit" initialPackage={pkg} />;
}
