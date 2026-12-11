"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Save,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { Material, MaterialPackage, Subject } from "@/types";
import { validatePackagePublicationReadinessClient } from "@/lib/validation/packages";
import { cn, formatFileSize } from "@/lib/utils";
import { CoverFlyerValue, PackageCoverUploader } from "./PackageCoverUploader";
import { PackageExistingMaterialPicker } from "./PackageExistingMaterialPicker";
import { PackageMultiUploadQueue } from "./PackageMultiUploadQueue";
import {
  OrderedPackageMaterialEntry,
  PackageOrderedList,
} from "./PackageOrderedList";

interface PackageEditorWorkspaceProps {
  mode: "create" | "edit";
  initialCreationMethod?: "upload" | "select";
  initialPackage?: MaterialPackage | null;
  preselectedSubjectId?: string;
  preselectedMaterialIds?: string[];
  onSaved?: (pkg: MaterialPackage) => void;
  onPublished?: (pkg: MaterialPackage) => void;
  onCancel?: () => void;
  embeddedInWizard?: boolean;
}

function buildInitialOrderedEntries(pkg?: MaterialPackage | null): OrderedPackageMaterialEntry[] {
  if (!pkg) return [];
  if (pkg.package_materials && pkg.package_materials.length > 0) {
    return [...pkg.package_materials]
      .sort((a, b) => a.display_order - b.display_order)
      .filter((pm): pm is typeof pm & { material: Material } => Boolean(pm.material))
      .map((pm) => ({
        material: pm.material,
        ineligibleReason: pm.ineligible_reason || null,
      }));
  }
  if (pkg.materials && pkg.materials.length > 0) {
    return pkg.materials.map((m) => ({
      material: m,
      ineligibleReason: null,
    }));
  }
  return [];
}

function areIdListsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

export function PackageEditorWorkspace({
  mode,
  initialCreationMethod = "select",
  initialPackage = null,
  preselectedSubjectId,
  preselectedMaterialIds,
  onSaved,
  onPublished,
  onCancel,
  embeddedInWizard = false,
}: PackageEditorWorkspaceProps) {
  const router = useRouter();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);

  const [packageRecord, setPackageRecord] = useState<MaterialPackage | null>(initialPackage);
  const [serverVersion, setServerVersion] = useState<number | undefined>(
    initialPackage?.version
  );

  const [title, setTitle] = useState<string>(initialPackage?.title || "");
  const [subjectId, setSubjectId] = useState<string>(
    initialPackage?.subject_id || preselectedSubjectId || ""
  );
  const [description, setDescription] = useState<string>(initialPackage?.description || "");
  const [cover, setCover] = useState<CoverFlyerValue>({
    path: initialPackage?.cover_image_path || null,
    alt: initialPackage?.cover_image_alt || "",
    width: initialPackage?.cover_image_width ?? null,
    height: initialPackage?.cover_image_height ?? null,
    previewUrl: initialPackage?.cover_preview_url || null,
  });

  const [orderedItems, setOrderedItems] = useState<OrderedPackageMaterialEntry[]>(() =>
    buildInitialOrderedEntries(initialPackage)
  );
  const [materialSourceTab, setMaterialSourceTab] = useState<"select" | "upload">(
    initialCreationMethod === "upload" ? "upload" : "select"
  );

  // Modals & UI alerts
  const [pendingSubjectChange, setPendingSubjectChange] = useState<string | null>(null);
  const [unpublishedPrompt, setUnpublishedPrompt] = useState<{
    materials: Array<{ id: string; title: string; published: boolean }>;
  } | null>(null);
  const [approvedUnpublishedIds, setApprovedUnpublishedIds] = useState<Set<string>>(new Set());

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusChanging, setStatusChanging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(Boolean(preselectedMaterialIds?.length));

  const isSubmittingRef = useRef(false);
  const hydratedPreselectRef = useRef(false);

  // Track unsaved changes before unload
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  // Load subjects for dropdown + context display
  useEffect(() => {
    let cancelled = false;
    async function loadSubjects() {
      setLoadingSubjects(true);
      try {
        const res = await fetch("/api/admin/subjects", { cache: "no-store" });
        if (res.ok) {
          const list: Subject[] = await res.json();
          if (!cancelled) {
            setSubjects(list);
          }
        }
      } catch (err) {
        console.error("Failed to fetch admin subjects:", err);
      } finally {
        if (!cancelled) setLoadingSubjects(false);
      }
    }
    loadSubjects();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate preselected material IDs if supplied via URL / Bulk Materials workflow
  useEffect(() => {
    if (
      hydratedPreselectRef.current ||
      mode !== "create" ||
      !subjectId ||
      !preselectedMaterialIds ||
      preselectedMaterialIds.length === 0
    ) {
      return;
    }

    hydratedPreselectRef.current = true;
    let cancelled = false;

    async function hydratePreselected() {
      try {
        const res = await fetch(
          `/api/admin/packages/eligible-materials?subjectId=${encodeURIComponent(subjectId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const candidates: Material[] = await res.json();
        if (cancelled) return;

        const map = new Map(candidates.map((m) => [m.id, m]));
        const matched: OrderedPackageMaterialEntry[] = [];
        for (const id of preselectedMaterialIds!) {
          const mat = map.get(id);
          if (mat) {
            matched.push({ material: mat, ineligibleReason: null });
          }
        }
        if (matched.length > 0) {
          setOrderedItems(matched);
          setIsDirty(true);
        }
      } catch (err) {
        console.warn("Could not pre-hydrate selected materials:", err);
      }
    }
    hydratePreselected();

    return () => {
      cancelled = true;
    };
  }, [mode, subjectId, preselectedMaterialIds]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) || packageRecord?.subject || null,
    [subjects, subjectId, packageRecord]
  );

  const selectedMaterialIds = useMemo(
    () => orderedItems.map((i) => i.material.id),
    [orderedItems]
  );

  const existingMaterialIdSet = useMemo(
    () => new Set(selectedMaterialIds),
    [selectedMaterialIds]
  );

  const unpublishedInPlaylist = useMemo(
    () => orderedItems.filter((i) => i.material.published === false),
    [orderedItems]
  );

  const totalKnownSize = useMemo(
    () =>
      orderedItems.reduce(
        (sum, entry) =>
          sum + (typeof entry.material.file_size === "number" ? entry.material.file_size : 0),
        0
      ),
    [orderedItems]
  );

  const readiness = useMemo(
    () =>
      validatePackagePublicationReadinessClient({
        title,
        subject_id: subjectId,
        cover_image_path: cover.path,
        materials_count: orderedItems.length,
      }),
    [title, subjectId, cover.path, orderedItems.length]
  );

  const applyServerPackageSnapshot = (pkg: MaterialPackage) => {
    setPackageRecord(pkg);
    setServerVersion(pkg.version);
    setTitle(pkg.title);
    setSubjectId(pkg.subject_id);
    setDescription(pkg.description || "");
    setCover({
      path: pkg.cover_image_path || null,
      alt: pkg.cover_image_alt || "",
      width: pkg.cover_image_width ?? null,
      height: pkg.cover_image_height ?? null,
      previewUrl: pkg.cover_preview_url || null,
    });
    setOrderedItems(buildInitialOrderedEntries(pkg));
    setIsDirty(false);
    setConflictError(null);
  };

  const handleReloadLatest = async () => {
    if (!packageRecord?.id) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/admin/packages/${packageRecord.id}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not reload latest package state.");
      }
      applyServerPackageSnapshot(data as MaterialPackage);
      setSuccessMsg("Reloaded latest package state from server.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to reload package.");
    }
  };

  const handleSubjectSelectChange = (nextSubjectId: string) => {
    if (nextSubjectId === subjectId) return;
    if (orderedItems.length > 0) {
      setPendingSubjectChange(nextSubjectId);
      return;
    }
    setSubjectId(nextSubjectId);
    setIsDirty(true);
  };

  const confirmSubjectChange = () => {
    if (pendingSubjectChange === null) return;
    setSubjectId(pendingSubjectChange);
    setOrderedItems([]);
    setPendingSubjectChange(null);
    setIsDirty(true);
  };

  const handleToggleMaterial = (mat: Material) => {
    setIsDirty(true);
    setOrderedItems((prev) => {
      const exists = prev.some((e) => e.material.id === mat.id);
      if (exists) {
        return prev.filter((e) => e.material.id !== mat.id);
      }
      return [...prev, { material: mat, ineligibleReason: null }];
    });
  };

  const handleSelectMany = (mats: Material[]) => {
    if (mats.length === 0) return;
    setIsDirty(true);
    setOrderedItems((prev) => {
      const existingSet = new Set(prev.map((e) => e.material.id));
      const additions = mats
        .filter((m) => !existingSet.has(m.id))
        .map((m) => ({ material: m, ineligibleReason: null }));
      return [...prev, ...additions];
    });
  };

  const handleDeselectMany = (ids: string[]) => {
    if (ids.length === 0) return;
    const removeSet = new Set(ids);
    setIsDirty(true);
    setOrderedItems((prev) => prev.filter((e) => !removeSet.has(e.material.id)));
  };

  const handleUploadsCompleted = (newMaterials: Material[]) => {
    if (newMaterials.length === 0) return;
    setIsDirty(true);
    setOrderedItems((prev) => {
      const existingSet = new Set(prev.map((e) => e.material.id));
      const additions = newMaterials
        .filter((m) => !existingSet.has(m.id))
        .map((m) => ({ material: m, ineligibleReason: null }));
      return [...prev, ...additions];
    });
    setSuccessMsg(
      `${newMaterials.length} new material${newMaterials.length === 1 ? "" : "s"} uploaded and queued in package playlist.`
    );
  };

  const handleRemoveFromPlaylist = (materialId: string) => {
    setIsDirty(true);
    setOrderedItems((prev) => prev.filter((e) => e.material.id !== materialId));
  };

  const handleReorderPlaylist = (next: OrderedPackageMaterialEntry[]) => {
    setIsDirty(true);
    setOrderedItems(next);
  };

  /**
   * Core atomic-style persistence routine: creates new package or updates existing metadata,
   * reconciles material attachments & sequence with optimistic concurrency tracking.
   */
  const persistPackageToServer = async (): Promise<MaterialPackage> => {
    if (!title.trim() || title.trim().length < 2) {
      throw new Error("Package title must be at least 2 characters.");
    }
    if (!subjectId) {
      throw new Error("Please select an academic subject for this package.");
    }

    const desiredIds = orderedItems.map((i) => i.material.id);

    if (!packageRecord) {
      const createRes = await fetch("/api/admin/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subject_id: subjectId,
          description: description.trim() || null,
          cover_image_path: cover.path || null,
          cover_image_alt: cover.alt?.trim() || null,
          cover_image_width: cover.width ?? null,
          cover_image_height: cover.height ?? null,
          status: "draft",
          material_ids: desiredIds,
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        throw new Error(createData.error || "Failed to create study package.");
      }
      const created = createData as MaterialPackage;
      applyServerPackageSnapshot(created);
      return created;
    }

    // Existing package update path
    const subjectChanged = subjectId !== packageRecord.subject_id;
    let latestVersion = serverVersion ?? packageRecord.version;

    const patchRes = await fetch(`/api/admin/packages/${packageRecord.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        subject_id: subjectId,
        description: description.trim() || null,
        cover_image_path: cover.path || null,
        cover_image_alt: cover.alt?.trim() || null,
        cover_image_width: cover.width ?? null,
        cover_image_height: cover.height ?? null,
        expected_version: latestVersion,
        clear_incompatible_materials: subjectChanged,
      }),
    });

    const patchData = await patchRes.json().catch(() => ({}));
    if (patchRes.status === 409) {
      setConflictError(
        patchData.error ||
          "This package was modified in another tab or session. Reload the latest version before saving."
      );
      throw new Error(patchData.error || "Version conflict detected.");
    }
    if (!patchRes.ok) {
      throw new Error(patchData.error || "Failed to save package metadata.");
    }

    let latestPkg = patchData as MaterialPackage;
    latestVersion = latestPkg.version;

    const serverIds = (
      latestPkg.package_materials?.map((pm) => pm.material_id) ||
      latestPkg.materials?.map((m) => m.id) ||
      []
    );

    const toRemove = serverIds.filter((id) => !desiredIds.includes(id));
    const toAdd = desiredIds.filter((id) => !serverIds.includes(id));

    if (toRemove.length > 0) {
      const remRes = await fetch(`/api/admin/packages/${packageRecord.id}/materials`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          material_ids: toRemove,
          expected_version: latestVersion,
        }),
      });
      const remData = await remRes.json().catch(() => ({}));
      if (remRes.status === 409) {
        setConflictError(remData.error || "Version conflict while removing materials.");
        throw new Error(remData.error || "Version conflict.");
      }
      if (!remRes.ok) {
        throw new Error(remData.error || "Failed to remove deselected materials.");
      }
      latestPkg = remData.package as MaterialPackage;
      latestVersion = latestPkg.version;
    }

    if (toAdd.length > 0) {
      const addRes = await fetch(`/api/admin/packages/${packageRecord.id}/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          material_ids: toAdd,
          expected_version: latestVersion,
        }),
      });
      const addData = await addRes.json().catch(() => ({}));
      if (addRes.status === 409) {
        setConflictError(addData.error || "Version conflict while adding materials.");
        throw new Error(addData.error || "Version conflict.");
      }
      if (!addRes.ok) {
        throw new Error(addData.error || "Failed to attach selected materials.");
      }
      latestPkg = addData.package as MaterialPackage;
      latestVersion = latestPkg.version;
    }

    const afterMutationServerIds =
      latestPkg.package_materials?.map((pm) => pm.material_id) ||
      latestPkg.materials?.map((m) => m.id) ||
      [];

    if (desiredIds.length > 0 && !areIdListsEqual(afterMutationServerIds, desiredIds)) {
      const reorderRes = await fetch(`/api/admin/packages/${packageRecord.id}/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ordered_material_ids: desiredIds,
          expected_version: latestVersion,
        }),
      });
      const reorderData = await reorderRes.json().catch(() => ({}));
      if (reorderRes.status === 409) {
        setConflictError(reorderData.error || "Version conflict while saving playlist order.");
        throw new Error(reorderData.error || "Version conflict.");
      }
      if (!reorderRes.ok) {
        throw new Error(reorderData.error || "Failed to persist playlist ordering.");
      }
      latestPkg = (reorderData.package || reorderData) as MaterialPackage;
    }

    applyServerPackageSnapshot(latestPkg);
    return latestPkg;
  };

  const handleSaveDraft = async () => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConflictError(null);

    try {
      const saved = await persistPackageToServer();
      setSuccessMsg(
        saved.status === "published"
          ? "Changes saved and live package updated."
          : "Draft saved successfully."
      );
      onSaved?.(saved);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save package.");
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  };

  const handlePreviewPackage = async () => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSaving(true);
    setErrorMsg(null);

    try {
      const targetPkg = isDirty || !packageRecord ? await persistPackageToServer() : packageRecord;
      router.push(`/admin/dashboard/packages/${targetPkg.id}/preview`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Save your title and subject before previewing.");
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  };

  const executePublishStatus = async (
    targetPkg: MaterialPackage,
    publishMaterialIds: string[]
  ) => {
    const res = await fetch(`/api/admin/packages/${targetPkg.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "published",
        publish_material_ids: publishMaterialIds,
        expected_version: targetPkg.version,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 409) {
      setConflictError(
        data.error || "Version conflict detected while publishing. Please reload latest state."
      );
      throw new Error(data.error || "Version conflict detected.");
    }

    if (res.status === 400 && data.code === "UNPUBLISHED_MATERIALS") {
      const list = Array.isArray(data.unpublishedMaterials)
        ? data.unpublishedMaterials.map((m: any) => ({
            id: String(m.id),
            title: String(m.title || "Untitled Material"),
            published: false,
          }))
        : unpublishedInPlaylist.map((u) => ({
            id: u.material.id,
            title: u.material.title,
            published: false,
          }));
      setApprovedUnpublishedIds(new Set(list.map((m: any) => m.id)));
      setUnpublishedPrompt({ materials: list });
      return null;
    }

    if (!res.ok) {
      throw new Error(data.error || "Could not publish package.");
    }

    const published = data as MaterialPackage;
    applyServerPackageSnapshot(published);
    setUnpublishedPrompt(null);
    setSuccessMsg("Package published! Public catalog and shareable landing page are live.");
    onPublished?.(published);
    return published;
  };

  const handlePublishClick = async (explicitApproveIds?: string[]) => {
    if (isSubmittingRef.current) return;
    if (!readiness.isReady) {
      setErrorMsg(
        `Complete required items before publishing: ${readiness.missing.join(", ")}.`
      );
      return;
    }

    // Proactive confirmation if playlist contains unpublished/draft materials and admin hasn't explicitly confirmed
    if (!explicitApproveIds && unpublishedInPlaylist.length > 0) {
      const list = unpublishedInPlaylist.map((u) => ({
        id: u.material.id,
        title: u.material.title,
        published: false,
      }));
      setApprovedUnpublishedIds(new Set(list.map((m) => m.id)));
      setUnpublishedPrompt({ materials: list });
      return;
    }

    isSubmittingRef.current = true;
    setPublishing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConflictError(null);

    try {
      const saved =
        isDirty || !packageRecord ? await persistPackageToServer() : packageRecord;
      await executePublishStatus(saved, explicitApproveIds || []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to publish package.");
    } finally {
      setPublishing(false);
      isSubmittingRef.current = false;
    }
  };

  const handleConfirmUnpublishedPublish = async () => {
    if (!unpublishedPrompt || isSubmittingRef.current) return;
    const promptIds = new Set(unpublishedPrompt.materials.map((m) => m.id));
    const approveList = Array.from(approvedUnpublishedIds);
    const toRemoveIds = new Set(
      unpublishedPrompt.materials.filter((m) => !approvedUnpublishedIds.has(m.id)).map((m) => m.id)
    );

    const remainingCount = orderedItems.filter((item) => !toRemoveIds.has(item.material.id)).length;
    if (remainingCount === 0) {
      setErrorMsg(
        "A package requires at least one material to publish. Approve at least one unpublished material or attach a published material."
      );
      setUnpublishedPrompt(null);
      return;
    }

    isSubmittingRef.current = true;
    setPublishing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConflictError(null);

    try {
      if (toRemoveIds.size > 0) {
        const filtered = orderedItems.filter((item) => !toRemoveIds.has(item.material.id));
        setOrderedItems(filtered);
        // Re-sync playlist with removed items before publishing
        const desiredIds = filtered.map((i) => i.material.id);
        let targetPkg = packageRecord;
        if (!targetPkg) {
          const createRes = await fetch("/api/admin/packages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: title.trim(),
              subject_id: subjectId,
              description: description.trim() || null,
              cover_image_path: cover.path || null,
              cover_image_alt: cover.alt?.trim() || null,
              cover_image_width: cover.width ?? null,
              cover_image_height: cover.height ?? null,
              status: "draft",
              material_ids: desiredIds,
            }),
          });
          const createData = await createRes.json().catch(() => ({}));
          if (!createRes.ok) throw new Error(createData.error || "Failed to save package.");
          targetPkg = createData as MaterialPackage;
          applyServerPackageSnapshot(targetPkg);
        } else {
          const remRes = await fetch(`/api/admin/packages/${targetPkg.id}/materials`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              material_ids: Array.from(toRemoveIds),
              expected_version: serverVersion ?? targetPkg.version,
            }),
          });
          const remData = await remRes.json().catch(() => ({}));
          if (!remRes.ok) throw new Error(remData.error || "Failed to remove unchecked materials.");
          targetPkg = remData.package as MaterialPackage;
          applyServerPackageSnapshot(targetPkg);
        }
        await executePublishStatus(targetPkg, approveList.filter((id) => promptIds.has(id)));
      } else {
        const saved =
          isDirty || !packageRecord ? await persistPackageToServer() : packageRecord;
        await executePublishStatus(saved, approveList);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to publish package.");
    } finally {
      setPublishing(false);
      isSubmittingRef.current = false;
    }
  };

  const handleSecondaryStatusChange = async (targetStatus: "draft" | "archived") => {
    if (!packageRecord || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setStatusChanging(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const saved = isDirty ? await persistPackageToServer() : packageRecord;
      const res = await fetch(`/api/admin/packages/${saved.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: targetStatus,
          expected_version: saved.version,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflictError(data.error || "Version conflict detected. Reload before retrying.");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || `Failed to move package to ${targetStatus}.`);
      }
      applyServerPackageSnapshot(data as MaterialPackage);
      setSuccessMsg(
        targetStatus === "archived"
          ? "Package archived. Public page now returns not found while original files stay intact."
          : "Package reverted to Draft status."
      );
      onSaved?.(data as MaterialPackage);
    } catch (err: any) {
      setErrorMsg(err?.message || "Status transition failed.");
    } finally {
      setStatusChanging(false);
      isSubmittingRef.current = false;
    }
  };

  const handleCancelClick = () => {
    if (
      isDirty &&
      !window.confirm(
        "You have unsaved changes in this package editor. Leave without saving?"
      )
    ) {
      return;
    }
    if (onCancel) {
      onCancel();
    } else {
      router.push("/admin/dashboard/packages");
    }
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5">
          {!embeddedInWizard && (
            <Link
              href="/admin/dashboard/packages"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-600 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to FOLE Packages
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {packageRecord
                ? `Edit Package: ${packageRecord.title}`
                : "Create Study Material Package"}
            </h1>
            {packageRecord && (
              <span
                className={cn(
                  "px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border",
                  packageRecord.status === "published"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    : packageRecord.status === "archived"
                    ? "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30"
                    : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                )}
              >
                {packageRecord.status}
              </span>
            )}
            {packageRecord && (
              <span className="text-[11px] font-mono text-slate-400">
                v{packageRecord.version}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Curate a subject-scoped study package with an uncropped promotional flyer and ordered FOLE materials.
          </p>
        </div>

        {/* Sticky / Quick Top Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {packageRecord?.status === "published" && (
            <Link
              href={`/packages/${packageRecord.slug}`}
              target="_blank"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 inline-flex items-center gap-1.5 transition-colors"
            >
              View Live <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={handleCancelClick}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || publishing || statusChanging}
            onClick={handleSaveDraft}
            className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {packageRecord?.status === "published" ? "Save Changes" : "Save Draft"}
          </button>
          <button
            type="button"
            disabled={saving || publishing || statusChanging}
            onClick={() => handlePublishClick()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
          >
            {publishing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            Publish Package
          </button>
        </div>
      </div>

      {/* Banners */}
      {conflictError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-bold">Concurrent Edit Detected</p>
              <p className="text-xs opacity-90">{conflictError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReloadLatest}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reload Latest Package
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span className="font-medium">{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span className="font-medium">{successMsg}</span>
          </div>
          {packageRecord && (
            <div className="flex items-center gap-2">
              <Link
                href={`/admin/dashboard/packages/${packageRecord.id}/preview`}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
              >
                Admin Preview
              </Link>
              {packageRecord.status === "published" && (
                <Link
                  href={`/packages/${packageRecord.slug}`}
                  target="_blank"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500"
                >
                  Open Public Page
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Grid: Workspace (Left 2 cols) + Readiness Sidebar (Right 1 col) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
        <div className="xl:col-span-8 space-y-7">
          {/* SECTION 1: PACKAGE METADATA & COVER FLYER */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-6 shadow-xs">
            <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  1. Package Details & Cover Flyer
                </h2>
                <p className="text-xs text-slate-500">
                  Packages are scoped to one academic subject. Shareable slugs remain permanent once published.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="pkg-title-input"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Package Title *
                </label>
                <input
                  id="pkg-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="e.g., Linear Algebra & Calculus Complete Exam Prep Bundle"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="pkg-subject-select"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Academic Subject *
                </label>
                <select
                  id="pkg-subject-select"
                  value={subjectId}
                  disabled={loadingSubjects}
                  onChange={(e) => handleSubjectSelectChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="">
                    {loadingSubjects ? "Loading subjects..." : "— Select Subject —"}
                  </option>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code ? `[${sub.code}] ` : ""}
                      {sub.title}
                      {sub.semester_number ? ` (S${sub.semester_number})` : ""}
                    </option>
                  ))}
                </select>

                {/* Auto-derived Department & Semester context */}
                {activeSubject && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-500/20">
                      <BookOpen className="w-3 h-3" />
                      {activeSubject.code ? `${activeSubject.code} • ` : ""}
                      {activeSubject.title}
                    </span>
                    {activeSubject.department?.name && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                        {activeSubject.department.name}
                      </span>
                    )}
                    {(activeSubject.semester?.title || activeSubject.semester_number) && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                        {activeSubject.semester?.title || `Semester ${activeSubject.semester_number}`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="pkg-description-input"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Package Description (Optional)
                </label>
                <textarea
                  id="pkg-description-input"
                  rows={3}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Describe what students will master in this bundle, syllabus coverage, or exam focus..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Cover Flyer / Promotional Banner *
                </label>
                <span className="text-[11px] text-slate-400">
                  Displayed uncropped in original proportions
                </span>
              </div>
              <PackageCoverUploader
                value={cover}
                packageId={packageRecord?.id}
                onChange={(nextCover) => {
                  setCover(nextCover);
                  setIsDirty(true);
                }}
              />
            </div>
          </section>

          {/* SECTION 2: MATERIALS IN THIS PACKAGE */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    2. Materials Playlist
                  </h2>
                  <p className="text-xs text-slate-500">
                    Attach existing subject materials or upload new documents directly into FOLE and this package.
                  </p>
                </div>
              </div>

              {/* Segmented Method Switcher */}
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setMaterialSourceTab("select")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer",
                    materialSourceTab === "select"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                  )}
                >
                  <FolderPlus className="w-3.5 h-3.5 text-emerald-600" />
                  Select Existing
                </button>
                <button
                  type="button"
                  onClick={() => setMaterialSourceTab("upload")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer",
                    materialSourceTab === "upload"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                  )}
                >
                  <UploadCloud className="w-3.5 h-3.5 text-emerald-600" />
                  Upload New
                </button>
              </div>
            </div>

            {materialSourceTab === "select" ? (
              <PackageExistingMaterialPicker
                subjectId={subjectId}
                selectedMaterialIds={selectedMaterialIds}
                onToggleMaterial={handleToggleMaterial}
                onSelectMany={handleSelectMany}
                onDeselectMany={handleDeselectMany}
              />
            ) : (
              <PackageMultiUploadQueue
                subjectId={subjectId}
                subjectTitle={activeSubject?.title}
                existingMaterialIds={existingMaterialIdSet}
                onMaterialsCompleted={handleUploadsCompleted}
              />
            )}

            {/* Curated Sequence Reorder List */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  Curated Package Playlist ({orderedItems.length})
                </h3>
                {totalKnownSize > 0 && (
                  <span className="text-[11px] font-mono text-slate-500">
                    Total known size: {formatFileSize(totalKnownSize)}
                  </span>
                )}
              </div>

              <PackageOrderedList
                items={orderedItems}
                onReorder={handleReorderPlaylist}
                onRemove={handleRemoveFromPlaylist}
              />
            </div>
          </section>
        </div>

        {/* SECTION 3: READINESS & PUBLICATION SIDEBAR */}
        <aside className="xl:col-span-4 space-y-5 xl:sticky xl:top-24">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xs">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                3. Preview & Publication Readiness
              </h2>
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                { label: "Package title provided", ok: title.trim().length >= 2 },
                { label: "Subject selected", ok: Boolean(subjectId) },
                { label: "Cover flyer uploaded", ok: Boolean(cover.path) },
                {
                  label: `Materials attached (${orderedItems.length})`,
                  ok: orderedItems.length > 0,
                },
              ].map((check) => (
                <div key={check.label} className="flex items-center justify-between">
                  <span
                    className={
                      check.ok
                        ? "text-slate-700 dark:text-slate-200 font-medium"
                        : "text-slate-400"
                    }
                  >
                    {check.label}
                  </span>
                  {check.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                  )}
                </div>
              ))}
            </div>

            {unpublishedInPlaylist.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  {unpublishedInPlaylist.length} Unpublished Material
                  {unpublishedInPlaylist.length === 1 ? "" : "s"}
                </p>
                <p className="text-[11px] opacity-90">
                  Draft materials remain hidden from public visitors unless you explicitly approve publishing them when publishing this package.
                </p>
              </div>
            )}

            {packageRecord?.slug && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Permanent Public Route
                </p>
                <p className="text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
                  /packages/{packageRecord.slug}
                </p>
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={saving || publishing || statusChanging}
                onClick={handlePreviewPackage}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4 text-emerald-600" />
                Preview Package
              </button>

              <button
                type="button"
                disabled={saving || publishing || statusChanging}
                onClick={handleSaveDraft}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {packageRecord?.status === "published" ? "Save Changes" : "Save Draft"}
              </button>

              <button
                type="button"
                disabled={saving || publishing || statusChanging || !readiness.isReady}
                onClick={() => handlePublishClick()}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
              >
                {publishing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Globe className="w-4 h-4" />
                )}
                Publish Package
              </button>

              {packageRecord && packageRecord.status !== "draft" && (
                <button
                  type="button"
                  disabled={saving || publishing || statusChanging}
                  onClick={() => handleSecondaryStatusChange("draft")}
                  className="w-full py-2 px-4 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Move to Draft (Unpublish)
                </button>
              )}

              {packageRecord && packageRecord.status !== "archived" && (
                <button
                  type="button"
                  disabled={saving || publishing || statusChanging}
                  onClick={() => handleSecondaryStatusChange("archived")}
                  className="w-full py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive Package
                </button>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* Subject Change Confirmation Modal */}
      {pendingSubjectChange !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="subject-change-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="subject-change-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Change Package Subject?
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Changing the subject will remove all currently linked materials ({orderedItems.length}) from this package because packages are strictly scoped to one subject. The original study materials will remain safe in FOLE.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingSubjectChange(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Keep Current Subject
              </button>
              <button
                type="button"
                onClick={confirmSubjectChange}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                Change & Clear Materials
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Unpublished Materials Confirmation Modal */}
      {unpublishedPrompt && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unpublished-materials-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="unpublished-materials-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Unpublished Materials Detected
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {unpublishedPrompt.materials.length} material
                  {unpublishedPrompt.materials.length === 1 ? " is" : "s are"} currently unpublished (draft). Select which materials to publish alongside this package, or cancel to keep them private and adjust your playlist. Unselected modules or lectures remain unchanged.
                </p>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
              {unpublishedPrompt.materials.map((mat) => {
                const checked = approvedUnpublishedIds.has(mat.id);
                return (
                  <label
                    key={mat.id}
                    className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setApprovedUnpublishedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(mat.id)) next.delete(mat.id);
                          else next.add(mat.id);
                          return next;
                        });
                      }}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-medium truncate">{mat.title}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnpublishedPrompt(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={handleConfirmUnpublishedPublish}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {publishing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                {approvedUnpublishedIds.size === unpublishedPrompt.materials.length
                  ? "Publish Materials & Package"
                  : "Publish Checked & Remove Unchecked"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
