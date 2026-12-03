import React from "react";
import {
  getAllPackagesForAdmin,
  getAllSubjects,
  getPackageMetrics,
} from "@/lib/queries";
import { AdminPackagesDashboard } from "@/components/admin/packages/AdminPackagesDashboard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminPackagesPage() {
  const [packages, metrics, subjects] = await Promise.all([
    getAllPackagesForAdmin(),
    getPackageMetrics(),
    getAllSubjects(),
  ]);

  return (
    <AdminPackagesDashboard
      initialPackages={packages}
      initialMetrics={metrics}
      subjects={subjects}
    />
  );
}
