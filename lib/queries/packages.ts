import { getPackageAccess } from "@/lib/auth/package-access";
import {
  Material,
  MaterialPackage,
  MaterialPackageMetrics,
  MaterialPackageStatus,
  PackageMaterialItem,
  SearchResultItem,
  Subject,
  Module,
  Lesson,
  Department,
  Semester,
} from "@/types";
import { createClient as createServerSupabase, isSupabaseConfigured } from "../supabase/server";
import { createAdminClient } from "../supabase/admin";
import { getSignedMaterialUrl } from "../storage/signed-urls";
import { slugify } from "../utils";
import {
  matchesAcademicTarget,
  matchesSubjectQuery,
} from "../utils/academic-search";
import { PackageDomainError } from "../packages/errors";
import {
  PACKAGE_FLYER_BUCKET,
  getPackageCanonicalOrigin,
} from "../packages/flyer";
import {
  isProduction,
  isLocalFallbackAllowed,
  getFallbackStore,
  saveFallbackStore,
  fallbackSubjects,
  fallbackModules,
  fallbackLessons,
  fallbackMaterials,
  fallbackDepartments,
  fallbackSemesters,
  fallbackActivity,
  fallbackMaterialPackages,
  fallbackPackageMaterials,
  deleteFallbackPackageCoverAsset,
} from "./fallback-store";

async function recordPackageActivity(
  action: string,
  entityType: string,
  metadata: Record<string, unknown> = {}
) {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminClient();
      await supabase.from("activity_logs").insert({
        action,
        entity_type: entityType,
        metadata,
      });
    } catch (err) {
      console.warn("Supabase package logActivity notice:", err);
    }
  }

  if (!isProduction()) {
    fallbackActivity.unshift({
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      action,
      entity_type: entityType,
      metadata,
      created_at: new Date().toISOString(),
    });
    if (fallbackActivity.length > 100) fallbackActivity.pop();
  }
}

function getVersionToken(pkg: { updated_at?: string | null; version?: number | null }): string {
  return encodeURIComponent(`${pkg.version ?? 1}-${pkg.updated_at || "1"}`);
}

function enrichSubjectWithDeptSem(
  subject: Subject | undefined,
  departments: Department[],
  semesters: Semester[]
): Subject | undefined {
  if (!subject) return undefined;
  const dept = subject.department_id
    ? departments.find((d) => d.id === subject.department_id)
    : undefined;
  const sem = subject.semester_id
    ? semesters.find((s) => s.id === subject.semester_id)
    : subject.semester_number
    ? semesters.find((s) => (s.number ?? s.semester_number) === subject.semester_number)
    : undefined;
  return {
    ...subject,
    department: subject.department || dept,
    semester: subject.semester || sem,
  };
}

/**
 * Resolves a material's canonical hierarchy via material -> lesson -> module -> subject
 * and determines public access eligibility + diagnostic reason if restricted.
 */
function inspectMaterialChain(params: {
  material: any;
  packageSubjectId: string;
  lessonsMap: Map<string, Lesson>;
  modulesMap: Map<string, Module>;
  subjectsMap: Map<string, Subject>;
}): {
  canonicalSubjectId: string | null;
  lesson?: Lesson;
  module?: Module;
  subject?: Subject;
  isEligibleForPublic: boolean;
  ineligibleReason: string | null;
} {
  const { material, packageSubjectId, lessonsMap, modulesMap, subjectsMap } = params;
  if (!material || material.deleted_at) {
    return {
      canonicalSubjectId: null,
      isEligibleForPublic: false,
      ineligibleReason: "Material has been deleted.",
    };
  }

  const lesson = lessonsMap.get(material.lesson_id);
  if (!lesson) {
    return {
      canonicalSubjectId: null,
      isEligibleForPublic: false,
      ineligibleReason: "Attached lecture was not found.",
    };
  }

  const mod = modulesMap.get(lesson.module_id);
  if (!mod) {
    return {
      canonicalSubjectId: null,
      lesson,
      isEligibleForPublic: false,
      ineligibleReason: "Parent module was not found.",
    };
  }

  const canonicalSubjectId = mod.subject_id || null;
  const subject = canonicalSubjectId ? subjectsMap.get(canonicalSubjectId) : undefined;
  if (!subject) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      isEligibleForPublic: false,
      ineligibleReason: "Parent subject was not found.",
    };
  }

  if (canonicalSubjectId !== packageSubjectId) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      subject,
      isEligibleForPublic: false,
      ineligibleReason: `Cross-subject mismatch: material belongs to ${subject.title}.`,
    };
  }

  if (!subject.published) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      subject,
      isEligibleForPublic: false,
      ineligibleReason: "Subject is not published.",
    };
  }
  if (!mod.published) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      subject,
      isEligibleForPublic: false,
      ineligibleReason: `Module "${mod.title}" is unpublished.`,
    };
  }
  if (!lesson.published) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      subject,
      isEligibleForPublic: false,
      ineligibleReason: `Lecture "${lesson.title}" is unpublished.`,
    };
  }
  if (!material.published) {
    return {
      canonicalSubjectId,
      lesson,
      module: mod,
      subject,
      isEligibleForPublic: false,
      ineligibleReason: "Material is currently unpublished (draft).",
    };
  }

  return {
    canonicalSubjectId,
    lesson,
    module: mod,
    subject,
    isEligibleForPublic: true,
    ineligibleReason: null,
  };
}

function summarizePackageMetrics(items: PackageMaterialItem[]): {
  material_count: number;
  published_material_count: number;
  total_file_size: number;
  known_size_count: number;
} {
  let totalSize = 0;
  let knownSizeCount = 0;
  let publishedCount = 0;

  for (const item of items) {
    if (item.is_eligible_for_public) publishedCount++;
    const size = item.material?.file_size;
    if (typeof size === "number" && Number.isFinite(size) && size > 0) {
      totalSize += size;
      knownSizeCount++;
    }
  }

  return {
    material_count: items.length,
    published_material_count: publishedCount,
    total_file_size: totalSize,
    known_size_count: knownSizeCount,
  };
}

function buildCoverUrls(pkg: {
  id: string;
  slug: string;
  cover_image_path?: string | null;
  updated_at?: string | null;
  version?: number | null;
}) {
  const ver = getVersionToken(pkg);
  const hasCover = Boolean(pkg.cover_image_path && pkg.cover_image_path.trim());
  const origin = getPackageCanonicalOrigin();
  return {
    cover_preview_url: hasCover
      ? `/api/admin/packages/${encodeURIComponent(pkg.id)}/flyer?v=${ver}`
      : null,
    public_cover_url: hasCover
      ? `/api/packages/${encodeURIComponent(pkg.slug)}/flyer?v=${ver}`
      : null,
    og_image_url: `${origin}/api/packages/${encodeURIComponent(pkg.slug)}/og?v=${ver}`,
  };
}

async function generateCollisionSafeSlug(title: string, supabase?: ReturnType<typeof createAdminClient>): Promise<string> {
  const baseRaw = slugify(title) || "fole-package";
  const base = baseRaw.slice(0, 90).replace(/-+$/g, "") || "fole-package";

  if (supabase) {
    const { data } = await supabase
      .from("material_packages")
      .select("slug")
      .like("slug", `${base}%`);
    const existing = new Set((data || []).map((r: any) => String(r.slug)));
    if (!existing.has(base)) return base;
    for (let i = 2; i < 1000; i++) {
      const candidate = `${base}-${i}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  const existing = new Set(fallbackMaterialPackages.map((p) => p.slug));
  if (!existing.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Safely deletes a cover flyer asset from storage or local dev store ONLY if zero
 * other non-deleted packages reference that path. Never deletes static public paths (/branding, /images).
 */
export async function safeDeletePackageCoverIfUnreferenced(
  coverPath: string | null | undefined,
  excludingPackageId?: string
): Promise<void> {
  if (!coverPath) return;
  const trimmed = coverPath.trim();
  if (!trimmed || trimmed.startsWith("/branding/") || trimmed.startsWith("/images/")) {
    return;
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminClient();
      let query = supabase
        .from("material_packages")
        .select("id", { count: "exact", head: true })
        .eq("cover_image_path", trimmed)
        .is("deleted_at", null);

      if (excludingPackageId) {
        query = query.neq("id", excludingPackageId);
      }

      const { count, error } = await query;
      if (error || (count ?? 0) > 0) {
        return; // Still referenced by another package or check failed -> preserve safely
      }

      await supabase.storage.from(PACKAGE_FLYER_BUCKET).remove([trimmed]);
    } catch (err) {
      console.warn("Notice: safeDeletePackageCoverIfUnreferenced failed:", err);
    }
    return;
  }

  if (!isProduction()) {
    const stillUsed = fallbackMaterialPackages.some(
      (p) => !p.deleted_at && p.id !== excludingPackageId && p.cover_image_path === trimmed
    );
    if (!stillUsed) {
      deleteFallbackPackageCoverAsset(trimmed);
    }
  }
}

// ============================================================================
// PUBLIC QUERIES
// ============================================================================

export interface PublicPackageFilter {
  subject?: string;
  department?: string;
  semester?: string | number;
  search?: string;
}

export async function getPublishedPackagesForCatalog(
  filter?: PublicPackageFilter
): Promise<MaterialPackage[]> {
  const access = await getPackageAccess();
  if (!access) return [];

  let packages: MaterialPackage[] = [];

  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase database configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    packages = await buildPublishedPackagesFallback();
  } else {
    try {
      const supabase = access === "admin" ? createAdminClient() : await createServerSupabase();
      const { data: rawPkgs, error: pkgErr } = await supabase
        .from("material_packages")
        .select(`
          id, subject_id, title, slug, description,
          cover_image_path, cover_image_alt, cover_image_width, cover_image_height,
          status, version, created_at, updated_at, published_at, archived_at, deleted_at,
          subjects!inner (
            id, title, slug, code, published, department_id, semester_id, semester_number
          )
        `)
        .eq("status", "published")
        .is("deleted_at", null)
        .eq("subjects.published", true)
        .order("updated_at", { ascending: false });

      if (pkgErr) {
        if (isLocalFallbackAllowed()) {
          packages = await buildPublishedPackagesFallback();
        } else {
          throw new PackageDomainError(`Failed to fetch packages: ${pkgErr.message}`, { status: 500 });
        }
      } else {
        const pkgRows = (rawPkgs || []) as any[];
        if (pkgRows.length === 0) return [];

        const pkgIds = pkgRows.map((p) => p.id);
        const [{ data: depts }, { data: sems }, { data: pmRows }] = await Promise.all([
          supabase.from("departments").select("*"),
          supabase.from("semesters").select("*"),
          supabase
            .from("package_materials")
            .select(`
              id, package_id, material_id, display_order, added_at,
              materials!inner (
                id, lesson_id, subject_id, module_id, title, description, material_type,
                storage_path, original_filename, mime_type, file_size, published, display_order,
                created_at, updated_at, deleted_at,
                lessons!inner (
                  id, title, slug, published, module_id,
                  modules!inner (
                    id, title, slug, display_order, published, subject_id,
                    subjects!inner ( id, title, slug, code, published, department_id, semester_number )
                  )
                )
              )
            `)
            .in("package_id", pkgIds)
            .order("display_order", { ascending: true }),
        ]);

        const deptList = (depts || []) as Department[];
        const semList = (sems || []) as Semester[];

        const itemsByPkg = new Map<string, PackageMaterialItem[]>();
        for (const row of (pmRows || []) as any[]) {
          const mat = row.materials;
          const les = mat?.lessons;
          const mod = les?.modules;
          const sub = mod?.subjects;
          if (!mat || mat.deleted_at || !mat.published || !les?.published || !mod?.published || !sub?.published) {
            continue;
          }

          const parentPkg = pkgRows.find((p) => p.id === row.package_id);
          if (!parentPkg || mod.subject_id !== parentPkg.subject_id) {
            continue;
          }

          const download_url = await getSignedMaterialUrl(mat.storage_path);
          const cleanMat: Material = {
            id: mat.id,
            lesson_id: mat.lesson_id,
            subject_id: mod.subject_id,
            module_id: mod.id,
            title: mat.title,
            description: mat.description,
            material_type: mat.material_type,
            storage_path: mat.storage_path,
            original_filename: mat.original_filename,
            mime_type: mat.mime_type,
            file_size: mat.file_size,
            published: true,
            display_order: mat.display_order,
            created_at: mat.created_at,
            updated_at: mat.updated_at,
            deleted_at: null,
            download_url,
            lesson: les,
            module: mod,
            subject: sub,
          };

          const arr = itemsByPkg.get(row.package_id) || [];
          arr.push({
            id: row.id,
            package_id: row.package_id,
            material_id: row.material_id,
            display_order: row.display_order,
            added_at: row.added_at,
            material: cleanMat,
            is_eligible_for_public: true,
            ineligible_reason: null,
          });
          itemsByPkg.set(row.package_id, arr);
        }

        packages = await Promise.all(
          pkgRows.map(async (raw) => {
            const sub = enrichSubjectWithDeptSem(raw.subjects, deptList, semList);
            const items = (itemsByPkg.get(raw.id) || []).sort((a, b) => a.display_order - b.display_order);
            const stats = summarizePackageMetrics(items);
            const urls = buildCoverUrls(raw);
            return {
              id: raw.id,
              subject_id: raw.subject_id,
              title: raw.title,
              slug: raw.slug,
              description: raw.description,
              cover_image_path: raw.cover_image_path,
              cover_image_alt: raw.cover_image_alt,
              cover_image_width: raw.cover_image_width,
              cover_image_height: raw.cover_image_height,
              status: "published" as const,
              version: raw.version || 1,
              created_by: null,
              created_at: raw.created_at,
              updated_at: raw.updated_at,
              published_at: raw.published_at,
              archived_at: raw.archived_at,
              deleted_at: null,
              ...stats,
              subject: sub,
              package_materials: items,
              materials: items.map((i) => i.material!).filter(Boolean),
              cover_preview_url: urls.public_cover_url,
              og_image_url: urls.og_image_url,
            };
          })
        );
      }
    } catch (err) {
      if (isLocalFallbackAllowed()) {
        packages = await buildPublishedPackagesFallback();
      } else {
        throw err;
      }
    }
  }

  return applyPublicPackageFilter(packages, filter);
}

async function buildPublishedPackagesFallback(): Promise<MaterialPackage[]> {
  const lessonsMap = new Map(fallbackLessons.map((l) => [l.id, l]));
  const modulesMap = new Map(fallbackModules.map((m) => [m.id, m]));
  const subjectsMap = new Map(fallbackSubjects.map((s) => [s.id, s]));

  const results: MaterialPackage[] = [];
  for (const raw of fallbackMaterialPackages) {
    if (raw.deleted_at || raw.status !== "published") continue;
    const rawSub = subjectsMap.get(raw.subject_id);
    if (!rawSub || !rawSub.published) continue;
    const sub = enrichSubjectWithDeptSem(rawSub, fallbackDepartments, fallbackSemesters);

    const linked = fallbackPackageMaterials
      .filter((pm) => pm.package_id === raw.id)
      .sort((a, b) => a.display_order - b.display_order);

    const eligibleItems: PackageMaterialItem[] = [];
    for (const pm of linked) {
      const mat = fallbackMaterials.find((m) => m.id === pm.material_id);
      if (!mat) continue;
      const check = inspectMaterialChain({
        material: mat,
        packageSubjectId: raw.subject_id,
        lessonsMap,
        modulesMap,
        subjectsMap,
      });
      if (!check.isEligibleForPublic) continue;

      const download_url = await getSignedMaterialUrl(mat.storage_path);
      eligibleItems.push({
        ...pm,
        is_eligible_for_public: true,
        ineligible_reason: null,
        material: {
          ...mat,
          subject_id: check.canonicalSubjectId,
          module_id: check.module?.id,
          download_url,
          lesson: check.lesson,
          module: check.module,
          subject: sub,
        },
      });
    }

    const stats = summarizePackageMetrics(eligibleItems);
    const urls = buildCoverUrls(raw);
    results.push({
      ...raw,
      status: "published",
      version: raw.version || 1,
      ...stats,
      subject: sub,
      package_materials: eligibleItems,
      materials: eligibleItems.map((i) => i.material!).filter(Boolean),
      cover_preview_url: urls.public_cover_url,
      og_image_url: urls.og_image_url,
    });
  }

  return results.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
}

function applyPublicPackageFilter(packages: MaterialPackage[], filter?: PublicPackageFilter): MaterialPackage[] {
  if (!filter) return packages;
  return packages.filter((pkg) => {
    if (filter.subject) {
      const s = filter.subject.toLowerCase().trim();
      const matchesSub =
        pkg.subject_id === filter.subject ||
        pkg.subject?.id === filter.subject ||
        (pkg.subject?.slug || "").toLowerCase() === s;
      if (!matchesSub) return false;
    }

    if (filter.department) {
      const d = filter.department.toLowerCase().trim();
      const matchesDept =
        pkg.subject?.department_id === filter.department ||
        (pkg.subject?.department?.slug || "").toLowerCase() === d ||
        (pkg.subject?.department?.code || "").toLowerCase() === d;
      if (!matchesDept) return false;
    }

    if (filter.semester) {
      const semNum = parseInt(String(filter.semester), 10);
      if (!Number.isNaN(semNum) && pkg.subject?.semester_number !== semNum) {
        return false;
      }
    }

    if (filter.search && filter.search.trim()) {
      const q = filter.search.toLowerCase().trim();
      const titleHit = pkg.title.toLowerCase().includes(q);
      const descHit = (pkg.description || "").toLowerCase().includes(q);
      const subHit =
        (pkg.subject?.title || "").toLowerCase().includes(q) ||
        (pkg.subject?.code || "").toLowerCase().includes(q);
      const deptHit =
        (pkg.subject?.department?.name || "").toLowerCase().includes(q) ||
        (pkg.subject?.department?.code || "").toLowerCase().includes(q);
      if (!titleHit && !descHit && !subHit && !deptHit) return false;
    }

    return true;
  });
}

export async function getPublishedPackagesForSubject(subjectId: string): Promise<MaterialPackage[]> {
  if (!subjectId) return [];
  const all = await getPublishedPackagesForCatalog({ subject: subjectId });
  return all;
}

export async function getPublishedPackageBySlug(slug: string): Promise<MaterialPackage | null> {
  if (!slug || typeof slug !== "string") return null;
  const cleanSlug = slug.trim();
  const all = await getPublishedPackagesForCatalog();
  return all.find((p) => p.slug === cleanSlug || p.id === cleanSlug) || null;
}

/**
 * Search helper invoked inside searchContent(). Only surfaces publicly published packages
 * whose parent subject is published.
 */
export async function searchPublishedPackages(
  rawQuery: string,
  candidateTerms: string[],
  matchedSubjectIds?: Set<string>
): Promise<SearchResultItem[]> {
  const packages = await getPublishedPackagesForCatalog();
  const results: SearchResultItem[] = [];

  for (const pkg of packages) {
    const titleHit = matchesAcademicTarget(pkg.title, rawQuery, candidateTerms);
    const descHit = matchesAcademicTarget(pkg.description, rawQuery, candidateTerms);
    const subMatch = pkg.subject
      ? matchesSubjectQuery(pkg.subject, rawQuery, candidateTerms)
      : false;
    const parentMatched = matchedSubjectIds?.has(pkg.subject_id) || false;

    if (titleHit || descHit || subMatch || parentMatched) {
      results.push({
        id: pkg.id,
        type: "package",
        title: pkg.title,
        description:
          pkg.description ||
          `${pkg.material_count} curated ${pkg.material_count === 1 ? "resource" : "resources"}`,
        url: `/packages/${encodeURIComponent(pkg.slug)}`,
        badge: "Package",
        subjectTitle: pkg.subject?.title,
        subjectSlug: pkg.subject?.slug,
        code: pkg.subject?.code || undefined,
        semester: pkg.subject?.semester_number || undefined,
        material_count: pkg.material_count,
        cover_image_url: pkg.cover_preview_url || null,
      });
    }
  }

  return results;
}

// ============================================================================
// ADMIN QUERIES
// ============================================================================

export interface AdminPackageFilter {
  status?: string;
  subjectId?: string;
  search?: string;
}

async function buildAdminPackagesFallback(filter?: AdminPackageFilter): Promise<MaterialPackage[]> {
  const lessonsMap = new Map(fallbackLessons.map((l) => [l.id, l]));
  const modulesMap = new Map(fallbackModules.map((m) => [m.id, m]));
  const subjectsMap = new Map(fallbackSubjects.map((s) => [s.id, s]));

  let list: MaterialPackage[] = [];

  for (const raw of fallbackMaterialPackages) {
    if (raw.deleted_at) continue;
    const sub = enrichSubjectWithDeptSem(
      subjectsMap.get(raw.subject_id),
      fallbackDepartments,
      fallbackSemesters
    );

    const linked = fallbackPackageMaterials
      .filter((pm) => pm.package_id === raw.id)
      .sort((a, b) => a.display_order - b.display_order);

    const items: PackageMaterialItem[] = [];
    for (const pm of linked) {
      const mat = fallbackMaterials.find((m) => m.id === pm.material_id);
      if (!mat || mat.deleted_at) continue;
      const chain = inspectMaterialChain({
        material: mat,
        packageSubjectId: raw.subject_id,
        lessonsMap,
        modulesMap,
        subjectsMap,
      });
      items.push({
        ...pm,
        is_eligible_for_public: chain.isEligibleForPublic,
        ineligible_reason: chain.ineligibleReason,
        material: {
          ...mat,
          subject_id: chain.canonicalSubjectId,
          module_id: chain.module?.id,
          lesson: chain.lesson,
          module: chain.module,
          subject: chain.subject,
        },
      });
    }

    const stats = summarizePackageMetrics(items);
    const urls = buildCoverUrls(raw);
    list.push({
      ...raw,
      version: raw.version || 1,
      ...stats,
      subject: sub,
      package_materials: items,
      materials: items.map((i) => i.material!).filter(Boolean),
      cover_preview_url: urls.cover_preview_url,
      og_image_url: urls.og_image_url,
    });
  }

  list = filterAdminPackageList(list, filter);
  return list.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
}

function filterAdminPackageList(list: MaterialPackage[], filter?: AdminPackageFilter): MaterialPackage[] {
  if (!filter) return list;
  return list.filter((pkg) => {
    if (filter.status && filter.status !== "all" && pkg.status !== filter.status) {
      return false;
    }
    if (filter.subjectId && filter.subjectId !== "all" && pkg.subject_id !== filter.subjectId) {
      return false;
    }
    if (filter.search && filter.search.trim()) {
      const q = filter.search.toLowerCase().trim();
      const hit =
        pkg.title.toLowerCase().includes(q) ||
        pkg.slug.toLowerCase().includes(q) ||
        (pkg.description || "").toLowerCase().includes(q) ||
        (pkg.subject?.title || "").toLowerCase().includes(q) ||
        (pkg.subject?.code || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export async function getAllPackagesForAdmin(filter?: AdminPackageFilter): Promise<MaterialPackage[]> {
  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase database configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    return buildAdminPackagesFallback(filter);
  }

  try {
    const supabase = createAdminClient();
    const { data: rawPkgs, error } = await supabase
      .from("material_packages")
      .select(`
        *,
        subjects (
          id, title, slug, code, published, department_id, semester_id, semester_number
        )
      `)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false });

    if (error) {
      if (isLocalFallbackAllowed()) return buildAdminPackagesFallback(filter);
      throw new PackageDomainError(`Failed to fetch packages: ${error.message}`, { status: 500 });
    }

    const pkgRows = (rawPkgs || []) as any[];
    if (pkgRows.length === 0) return [];

    const pkgIds = pkgRows.map((p) => p.id);
    const [{ data: depts }, { data: sems }, { data: pmRows }] = await Promise.all([
      supabase.from("departments").select("*"),
      supabase.from("semesters").select("*"),
      supabase
        .from("package_materials")
        .select(`
          id, package_id, material_id, display_order, added_at,
          materials (
            id, lesson_id, subject_id, module_id, title, description, material_type,
            storage_path, original_filename, mime_type, file_size, published, display_order,
            created_at, updated_at, deleted_at,
            lessons (
              id, title, slug, published, module_id,
              modules (
                id, title, slug, display_order, published, subject_id,
                subjects ( id, title, slug, code, published, department_id, semester_number )
              )
            )
          )
        `)
        .in("package_id", pkgIds)
        .order("display_order", { ascending: true }),
    ]);

    const deptList = (depts || []) as Department[];
    const semList = (sems || []) as Semester[];

    const itemsByPkg = new Map<string, PackageMaterialItem[]>();
    for (const row of (pmRows || []) as any[]) {
      const mat = row.materials;
      if (!mat || mat.deleted_at) continue;
      const les = mat.lessons;
      const mod = les?.modules;
      const sub = mod?.subjects;
      const pkgRow = pkgRows.find((p) => p.id === row.package_id);

      let ineligibleReason: string | null = null;
      if (!les) ineligibleReason = "Attached lecture was not found.";
      else if (!mod) ineligibleReason = "Parent module was not found.";
      else if (!sub) ineligibleReason = "Parent subject was not found.";
      else if (pkgRow && mod.subject_id !== pkgRow.subject_id) {
        ineligibleReason = `Cross-subject mismatch: material belongs to ${sub.title}.`;
      } else if (!sub.published) ineligibleReason = "Subject is unpublished.";
      else if (!mod.published) ineligibleReason = `Module "${mod.title}" is unpublished.`;
      else if (!les.published) ineligibleReason = `Lecture "${les.title}" is unpublished.`;
      else if (!mat.published) ineligibleReason = "Material is unpublished (draft).";

      const cleanMat: Material = {
        ...mat,
        subject_id: mod?.subject_id || mat.subject_id,
        module_id: mod?.id || mat.module_id,
        lesson: les,
        module: mod,
        subject: sub,
      };

      const arr = itemsByPkg.get(row.package_id) || [];
      arr.push({
        id: row.id,
        package_id: row.package_id,
        material_id: row.material_id,
        display_order: row.display_order,
        added_at: row.added_at,
        material: cleanMat,
        is_eligible_for_public: ineligibleReason === null,
        ineligible_reason: ineligibleReason,
      });
      itemsByPkg.set(row.package_id, arr);
    }

    const enriched: MaterialPackage[] = pkgRows.map((raw) => {
      const sub = enrichSubjectWithDeptSem(raw.subjects, deptList, semList);
      const items = (itemsByPkg.get(raw.id) || []).sort((a, b) => a.display_order - b.display_order);
      const stats = summarizePackageMetrics(items);
      const urls = buildCoverUrls(raw);
      return {
        id: raw.id,
        subject_id: raw.subject_id,
        title: raw.title,
        slug: raw.slug,
        description: raw.description,
        cover_image_path: raw.cover_image_path,
        cover_image_alt: raw.cover_image_alt,
        cover_image_width: raw.cover_image_width,
        cover_image_height: raw.cover_image_height,
        status: raw.status,
        version: raw.version || 1,
        created_by: raw.created_by,
        created_at: raw.created_at,
        updated_at: raw.updated_at,
        published_at: raw.published_at,
        archived_at: raw.archived_at,
        deleted_at: raw.deleted_at,
        ...stats,
        subject: sub,
        package_materials: items,
        materials: items.map((i) => i.material!).filter(Boolean),
        cover_preview_url: urls.cover_preview_url,
        og_image_url: urls.og_image_url,
      };
    });

    return filterAdminPackageList(enriched, filter);
  } catch (err) {
    if (isLocalFallbackAllowed()) return buildAdminPackagesFallback(filter);
    throw err;
  }
}

export async function getPackageByIdForAdmin(id: string): Promise<MaterialPackage | null> {
  if (!id) return null;
  const all = await getAllPackagesForAdmin();
  return all.find((p) => p.id === id) || null;
}

export async function getPackageMetrics(): Promise<MaterialPackageMetrics> {
  const all = await getAllPackagesForAdmin();
  return {
    total: all.length,
    published: all.filter((p) => p.status === "published").length,
    draft: all.filter((p) => p.status === "draft").length,
    archived: all.filter((p) => p.status === "archived").length,
  };
}

export async function getPackagesContainingMaterial(
  materialId: string
): Promise<Array<{ id: string; slug: string; subjectSlug?: string | null }>> {
  if (!materialId) return [];
  const all = await getAllPackagesForAdmin();
  return all
    .filter((p) => p.package_materials?.some((pm) => pm.material_id === materialId))
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      subjectSlug: p.subject?.slug || null,
    }));
}

/**
 * Retrieves all non-deleted materials whose canonical hierarchy (material -> lesson -> module -> subject)
 * matches `subjectId`, annotated with active package usage count.
 */
export async function getEligibleMaterialsForSubject(
  subjectId: string
): Promise<(Material & { package_count?: number })[]> {
  if (!subjectId) return [];

  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase database configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    const activePkgIds = new Set(
      fallbackMaterialPackages.filter((p) => !p.deleted_at).map((p) => p.id)
    );
    const usageCount = new Map<string, number>();
    for (const pm of fallbackPackageMaterials) {
      if (activePkgIds.has(pm.package_id)) {
        usageCount.set(pm.material_id, (usageCount.get(pm.material_id) || 0) + 1);
      }
    }

    const lessonsMap = new Map(fallbackLessons.map((l) => [l.id, l]));
    const modulesMap = new Map(fallbackModules.map((m) => [m.id, m]));
    const subjectsMap = new Map(fallbackSubjects.map((s) => [s.id, s]));

    const result: (Material & { package_count?: number })[] = [];
    for (const mat of fallbackMaterials) {
      if (mat.deleted_at) continue;
      const lesson = lessonsMap.get(mat.lesson_id);
      const mod = lesson ? modulesMap.get(lesson.module_id) : undefined;
      if (!mod || mod.subject_id !== subjectId) continue;
      const subject = subjectsMap.get(mod.subject_id);
      result.push({
        ...mat,
        subject_id: mod.subject_id,
        module_id: mod.id,
        lesson,
        module: mod,
        subject,
        package_count: usageCount.get(mat.id) || 0,
      });
    }
    return result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  const supabase = createAdminClient();
  const [{ data: mats, error }, { data: pmRows }] = await Promise.all([
    supabase
      .from("materials")
      .select(`
        *,
        lessons!inner (
          id, title, slug, published, module_id,
          modules!inner (
            id, title, slug, display_order, published, subject_id,
            subjects!inner ( id, title, slug, code, published, department_id, semester_number )
          )
        )
      `)
      .eq("lessons.modules.subject_id", subjectId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("package_materials")
      .select("material_id, material_packages!inner(id, deleted_at)")
      .is("material_packages.deleted_at", null),
  ]);

  if (error) {
    throw new PackageDomainError(`Failed to fetch materials for subject: ${error.message}`, {
      status: 500,
    });
  }

  const usageCount = new Map<string, number>();
  for (const pm of (pmRows || []) as any[]) {
    usageCount.set(pm.material_id, (usageCount.get(pm.material_id) || 0) + 1);
  }

  return (mats || []).map((mat: any) => ({
    ...mat,
    subject_id: mat.lessons?.modules?.subject_id || mat.subject_id,
    module_id: mat.lessons?.modules?.id || mat.module_id,
    lesson: mat.lessons,
    module: mat.lessons?.modules,
    subject: mat.lessons?.modules?.subjects,
    package_count: usageCount.get(mat.id) || 0,
  }));
}

// ============================================================================
// ADMIN MUTATIONS
// ============================================================================

async function assertMaterialsBelongToSubject(
  materialIds: string[],
  subjectId: string
): Promise<{
  canonicalSubjectTitle?: string;
  unpublishedReady: Array<{
    id: string;
    title: string;
    moduleTitle?: string;
    lessonTitle?: string;
  }>;
  hierarchyBlocked: string[];
}> {
  if (materialIds.length === 0) {
    return { unpublishedReady: [], hierarchyBlocked: [] };
  }

  const uniqueIds = Array.from(new Set(materialIds));

  if (!isSupabaseConfigured()) {
    const sub = fallbackSubjects.find((s) => s.id === subjectId);
    if (!sub) {
      throw new PackageDomainError("Selected academic subject was not found.", { status: 404 });
    }
    const lessonsMap = new Map(fallbackLessons.map((l) => [l.id, l]));
    const modulesMap = new Map(fallbackModules.map((m) => [m.id, m]));
    const subjectsMap = new Map(fallbackSubjects.map((s) => [s.id, s]));

    const conflicting: Array<{ id: string; title: string; actualSubject?: string }> = [];
    const unpublishedReady: Array<{
      id: string;
      title: string;
      moduleTitle?: string;
      lessonTitle?: string;
    }> = [];
    const hierarchyBlocked: string[] = [];

    for (const matId of uniqueIds) {
      const mat = fallbackMaterials.find((m) => m.id === matId && !m.deleted_at);
      if (!mat) {
        throw new PackageDomainError(`Study material ${matId} was not found or has been deleted.`, {
          status: 400,
        });
      }
      const chain = inspectMaterialChain({
        material: mat,
        packageSubjectId: subjectId,
        lessonsMap,
        modulesMap,
        subjectsMap,
      });
      if (chain.canonicalSubjectId !== subjectId) {
        conflicting.push({
          id: mat.id,
          title: mat.title,
          actualSubject: chain.subject?.title || "Unknown Subject",
        });
      } else {
        if (!chain.module?.published || !chain.lesson?.published) {
          hierarchyBlocked.push(
            `${mat.title} (${!chain.module?.published ? `Module "${chain.module?.title}" unpublished` : `Lecture "${chain.lesson?.title}" unpublished`})`
          );
        } else if (!mat.published) {
          unpublishedReady.push({
            id: mat.id,
            title: mat.title,
            moduleTitle: chain.module?.title,
            lessonTitle: chain.lesson?.title,
          });
        }
      }
    }

    if (conflicting.length > 0) {
      throw new PackageDomainError(
        `Cross-subject materials cannot be added to "${sub.title}": ${conflicting
          .map((c) => `${c.title} (${c.actualSubject})`)
          .join(", ")}`,
        {
          status: 400,
          code: "CROSS_SUBJECT_CONFLICT",
          details: { conflicting },
        }
      );
    }

    return { canonicalSubjectTitle: sub.title, unpublishedReady, hierarchyBlocked };
  }

  const supabase = createAdminClient();
  const [{ data: sub, error: subErr }, { data: mats, error: matErr }] = await Promise.all([
    supabase.from("subjects").select("id, title, published").eq("id", subjectId).maybeSingle(),
    supabase
      .from("materials")
      .select(`
        id, title, published, deleted_at, lesson_id,
        lessons (
          id, title, published, module_id,
          modules (
            id, title, published, subject_id,
            subjects ( id, title, published )
          )
        )
      `)
      .in("id", uniqueIds),
  ]);

  if (subErr || !sub) {
    throw new PackageDomainError("Selected academic subject was not found.", { status: 404 });
  }
  if (matErr) {
    throw new PackageDomainError(`Failed to inspect materials: ${matErr.message}`, { status: 500 });
  }

  const foundMap = new Map((mats || []).map((m: any) => [m.id, m]));
  const conflicting: Array<{ id: string; title: string; actualSubject?: string }> = [];
  const unpublishedReady: Array<{
    id: string;
    title: string;
    moduleTitle?: string;
    lessonTitle?: string;
  }> = [];
  const hierarchyBlocked: string[] = [];

  for (const matId of uniqueIds) {
    const m = foundMap.get(matId);
    if (!m || m.deleted_at) {
      throw new PackageDomainError(`Study material ${matId} was not found or has been deleted.`, {
        status: 400,
      });
    }
    const mod = m.lessons?.modules;
    const matSub = mod?.subjects;
    if (!mod || mod.subject_id !== subjectId) {
      conflicting.push({
        id: m.id,
        title: m.title,
        actualSubject: matSub?.title || "Unknown Subject",
      });
    } else if (!mod.published || !m.lessons?.published) {
      hierarchyBlocked.push(
        `${m.title} (${!mod.published ? `Module "${mod.title}" unpublished` : `Lecture "${m.lessons?.title}" unpublished`})`
      );
    } else if (!m.published) {
      unpublishedReady.push({
        id: m.id,
        title: m.title,
        moduleTitle: mod.title,
        lessonTitle: m.lessons?.title,
      });
    }
  }

  if (conflicting.length > 0) {
    throw new PackageDomainError(
      `Cross-subject materials cannot be added to "${sub.title}": ${conflicting
        .map((c) => `${c.title} (${c.actualSubject})`)
        .join(", ")}`,
      {
        status: 400,
        code: "CROSS_SUBJECT_CONFLICT",
        details: { conflicting },
      }
    );
  }

  return { canonicalSubjectTitle: sub.title, unpublishedReady, hierarchyBlocked };
}

export interface CreatePackageInput {
  title: string;
  subject_id: string;
  description?: string | null;
  cover_image_path?: string | null;
  cover_image_alt?: string | null;
  cover_image_width?: number | null;
  cover_image_height?: number | null;
  status?: MaterialPackageStatus;
  material_ids?: string[];
  publish_material_ids?: string[];
}

export async function createPackage(input: CreatePackageInput): Promise<MaterialPackage> {
  const cleanTitle = input.title.trim();
  const initialStatus: MaterialPackageStatus = input.status || "draft";
  const materialIds = Array.from(new Set(input.material_ids || []));

  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    const sub = fallbackSubjects.find((s) => s.id === input.subject_id);
    if (!sub) {
      throw new PackageDomainError("Selected academic subject does not exist.", { status: 404 });
    }
    const validation = await assertMaterialsBelongToSubject(materialIds, input.subject_id);
    if (initialStatus === "published") {
      if (!sub.published) {
        throw new PackageDomainError("Selected subject must be published before publishing this package.", {
          status: 400,
        });
      }
      if (!input.cover_image_path || !input.cover_image_path.trim()) {
        throw new PackageDomainError("A validated cover flyer is required before publishing.", {
          status: 400,
        });
      }
      if (materialIds.length === 0) {
        throw new PackageDomainError("At least one study material is required before publishing.", {
          status: 400,
        });
      }
      if (validation.hierarchyBlocked.length > 0) {
        throw new PackageDomainError(
          `Cannot publish: parent lecture or module is unpublished for: ${validation.hierarchyBlocked.join("; ")}`,
          { status: 400 }
        );
      }
      const confirmedPublishSet = new Set(input.publish_material_ids || []);
      const unapproved = validation.unpublishedReady.filter((u) => !confirmedPublishSet.has(u.id));
      if (unapproved.length > 0) {
        throw new PackageDomainError(
          `${unapproved.length} selected material(s) are unpublished. Confirm publishing them alongside the package or remove them.`,
          {
            status: 400,
            code: "UNPUBLISHED_MATERIALS",
            details: { unpublishedMaterials: unapproved },
          }
        );
      }
      // Explicitly approve only selected materials belonging to this package + subject
      const now = new Date().toISOString();
      for (const m of fallbackMaterials) {
        if (confirmedPublishSet.has(m.id) && materialIds.includes(m.id)) {
          m.published = true;
          m.updated_at = now;
        }
      }
    }

    const slug = await generateCollisionSafeSlug(cleanTitle);
    const now = new Date().toISOString();
    const newPkgId = crypto.randomUUID();

    const store = getFallbackStore();
    const newRecord: MaterialPackage = {
      id: newPkgId,
      subject_id: input.subject_id,
      title: cleanTitle,
      slug,
      description: input.description?.trim() || null,
      cover_image_path: input.cover_image_path?.trim() || null,
      cover_image_alt: input.cover_image_alt?.trim() || null,
      cover_image_width: input.cover_image_width ?? null,
      cover_image_height: input.cover_image_height ?? null,
      status: initialStatus,
      version: 1,
      created_by: null,
      created_at: now,
      updated_at: now,
      published_at: initialStatus === "published" ? now : null,
      archived_at: initialStatus === "archived" ? now : null,
      deleted_at: null,
      material_count: materialIds.length,
      total_file_size: 0,
    };

    store.materialPackages.unshift(newRecord);
    materialIds.forEach((matId, idx) => {
      store.packageMaterials.push({
        id: crypto.randomUUID(),
        package_id: newPkgId,
        material_id: matId,
        display_order: idx + 1,
        added_at: now,
      });
    });
    saveFallbackStore(store);

    await recordPackageActivity("Package Created", "package", {
      id: newPkgId,
      title: cleanTitle,
      slug,
      subject_id: input.subject_id,
      status: initialStatus,
      material_count: materialIds.length,
    });

    return (await getPackageByIdForAdmin(newPkgId))!;
  }

  const supabase = createAdminClient();
  const { data: sub, error: subErr } = await supabase
    .from("subjects")
    .select("id, published")
    .eq("id", input.subject_id)
    .maybeSingle();

  if (subErr || !sub) {
    throw new PackageDomainError("Selected academic subject does not exist.", { status: 404 });
  }

  if (materialIds.length > 0) {
    await assertMaterialsBelongToSubject(materialIds, input.subject_id);
  }

  const slug = await generateCollisionSafeSlug(cleanTitle, supabase);
  const now = new Date().toISOString();

  // Always insert as draft first, then attach materials and invoke atomic rpc_package_publish
  // if initialStatus === "published" so all workflow constraints run inside the same DB rules.
  const insertRow = {
    subject_id: input.subject_id,
    title: cleanTitle,
    slug,
    description: input.description?.trim() || null,
    cover_image_path: input.cover_image_path?.trim() || null,
    cover_image_alt: input.cover_image_alt?.trim() || null,
    cover_image_width: input.cover_image_width ?? null,
    cover_image_height: input.cover_image_height ?? null,
    status: initialStatus === "archived" ? "archived" : "draft",
    version: 1,
    created_by: null,
    created_at: now,
    updated_at: now,
    archived_at: initialStatus === "archived" ? now : null,
  };

  const { data: createdPkg, error: insertErr } = await supabase
    .from("material_packages")
    .insert(insertRow)
    .select()
    .single();

  if (insertErr || !createdPkg) {
    throw new PackageDomainError(`Failed to create package: ${insertErr?.message || "Unknown error"}`, {
      status: 500,
    });
  }

  try {
    if (materialIds.length > 0) {
      const { error: addErr } = await supabase.rpc("rpc_package_add_materials", {
        p_package_id: createdPkg.id,
        p_material_ids: materialIds,
        p_expected_version: 1,
      });
      if (addErr) {
        throw new PackageDomainError(addErr.message, { status: 400 });
      }
    }

    if (initialStatus === "published") {
      await transitionPackageStatus(createdPkg.id, "published", {
        publishMaterialIds: input.publish_material_ids,
      });
    }
  } catch (err) {
    // Compensating cleanup ONLY on freshly created package row (never touches existing materials!)
    await supabase.from("material_packages").delete().eq("id", createdPkg.id);
    throw err;
  }

  await recordPackageActivity("Package Created", "package", {
    id: createdPkg.id,
    title: cleanTitle,
    slug,
    subject_id: input.subject_id,
    status: initialStatus,
    material_count: materialIds.length,
  });

  const hydrated = await getPackageByIdForAdmin(createdPkg.id);
  if (!hydrated) {
    throw new PackageDomainError("Package created but could not be reloaded.", { status: 500 });
  }
  return hydrated;
}

export interface UpdatePackageInput {
  title?: string;
  subject_id?: string;
  description?: string | null;
  cover_image_path?: string | null;
  cover_image_alt?: string | null;
  cover_image_width?: number | null;
  cover_image_height?: number | null;
  expected_version?: number;
  clear_incompatible_materials?: boolean;
}

export async function updatePackage(
  id: string,
  updates: UpdatePackageInput
): Promise<MaterialPackage> {
  const existing = await getPackageByIdForAdmin(id);
  if (!existing) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }

  if (updates.expected_version !== undefined && existing.version !== updates.expected_version) {
    throw new PackageDomainError(
      `This package was updated concurrently (expected v${updates.expected_version}, found v${existing.version}). Reload before saving.`,
      {
        status: 409,
        code: "CONCURRENT_MODIFICATION",
        details: { currentVersion: existing.version },
      }
    );
  }

  const nextSubjectId = updates.subject_id || existing.subject_id;
  const oldCoverPath = existing.cover_image_path || null;
  const nextCoverPath =
    updates.cover_image_path !== undefined ? updates.cover_image_path?.trim() || null : oldCoverPath;

  const activeItems = existing.package_materials || [];
  const incompatibleItems =
    nextSubjectId !== existing.subject_id
      ? activeItems.filter((pm) => pm.material?.subject_id !== nextSubjectId)
      : [];

  if (incompatibleItems.length > 0 && !updates.clear_incompatible_materials) {
    throw new PackageDomainError(
      `Changing subject leaves ${incompatibleItems.length} incompatible material(s) attached. Remove them explicitly before changing subject.`,
      {
        status: 400,
        code: "CROSS_SUBJECT_CONFLICT",
        details: {
          incompatibleMaterials: incompatibleItems.map((i) => ({
            id: i.material_id,
            title: i.material?.title || i.material_id,
          })),
        },
      }
    );
  }

  const now = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    if (nextSubjectId !== existing.subject_id) {
      const subExists = fallbackSubjects.some((s) => s.id === nextSubjectId);
      if (!subExists) {
        throw new PackageDomainError("Target subject was not found.", { status: 404 });
      }
    }

    const store = getFallbackStore();
    const idx = store.materialPackages.findIndex((p) => p.id === id && !p.deleted_at);
    if (idx === -1) {
      throw new PackageDomainError("Package not found.", { status: 404 });
    }
    const current = store.materialPackages[idx];
    if (updates.expected_version !== undefined && current.version !== updates.expected_version) {
      throw new PackageDomainError("Concurrent package modification detected.", {
        status: 409,
        code: "CONCURRENT_MODIFICATION",
      });
    }

    if (incompatibleItems.length > 0 && updates.clear_incompatible_materials) {
      const removeSet = new Set(incompatibleItems.map((i) => i.material_id));
      store.packageMaterials = store.packageMaterials.filter(
        (pm) => !(pm.package_id === id && removeSet.has(pm.material_id))
      );
      // Normalize remaining order
      let order = 1;
      for (const pm of store.packageMaterials) {
        if (pm.package_id === id) {
          pm.display_order = order++;
        }
      }
    }

    store.materialPackages[idx] = {
      ...current,
      // Slug intentionally remains IMMUTABLE even if title changes (permanent shareable URL)!
      title: updates.title !== undefined ? updates.title.trim() : current.title,
      subject_id: nextSubjectId,
      description: updates.description !== undefined ? updates.description?.trim() || null : current.description,
      cover_image_path: nextCoverPath,
      cover_image_alt:
        updates.cover_image_alt !== undefined ? updates.cover_image_alt?.trim() || null : current.cover_image_alt,
      cover_image_width:
        updates.cover_image_width !== undefined ? updates.cover_image_width : current.cover_image_width,
      cover_image_height:
        updates.cover_image_height !== undefined ? updates.cover_image_height : current.cover_image_height,
      version: (current.version || 1) + 1,
      updated_at: now,
    };

    saveFallbackStore(store);

    if (oldCoverPath && oldCoverPath !== nextCoverPath) {
      await safeDeletePackageCoverIfUnreferenced(oldCoverPath, id);
    }

    await recordPackageActivity("Package Updated", "package", {
      id,
      title: store.materialPackages[idx].title,
      version: store.materialPackages[idx].version,
    });

    return (await getPackageByIdForAdmin(id))!;
  }

  const supabase = createAdminClient();
  if (nextSubjectId !== existing.subject_id) {
    const { data: targetSub } = await supabase
      .from("subjects")
      .select("id")
      .eq("id", nextSubjectId)
      .maybeSingle();
    if (!targetSub) {
      throw new PackageDomainError("Target subject was not found.", { status: 404 });
    }
  }

  if (incompatibleItems.length > 0 && updates.clear_incompatible_materials) {
    const removeIds = incompatibleItems.map((i) => i.material_id);
    await supabase
      .from("package_materials")
      .delete()
      .eq("package_id", id)
      .in("material_id", removeIds);
  }

  const updatePayload: Record<string, unknown> = {
    version: existing.version + 1,
    updated_at: now,
  };
  if (updates.title !== undefined) updatePayload.title = updates.title.trim();
  if (updates.subject_id !== undefined) updatePayload.subject_id = nextSubjectId;
  if (updates.description !== undefined) updatePayload.description = updates.description?.trim() || null;
  if (updates.cover_image_path !== undefined) updatePayload.cover_image_path = nextCoverPath;
  if (updates.cover_image_alt !== undefined) updatePayload.cover_image_alt = updates.cover_image_alt?.trim() || null;
  if (updates.cover_image_width !== undefined) updatePayload.cover_image_width = updates.cover_image_width;
  if (updates.cover_image_height !== undefined) updatePayload.cover_image_height = updates.cover_image_height;

  let query = supabase
    .from("material_packages")
    .update(updatePayload)
    .eq("id", id)
    .is("deleted_at", null);

  if (updates.expected_version !== undefined) {
    query = query.eq("version", updates.expected_version);
  } else {
    query = query.eq("version", existing.version);
  }

  const { data: updatedRow, error: updateErr } = await query.select().maybeSingle();
  if (updateErr) {
    throw new PackageDomainError(`Failed to update package: ${updateErr.message}`, { status: 500 });
  }
  if (!updatedRow) {
    throw new PackageDomainError(
      "Concurrent update conflict detected while saving package. Please reload and try again.",
      { status: 409, code: "CONCURRENT_MODIFICATION" }
    );
  }

  if (oldCoverPath && oldCoverPath !== nextCoverPath) {
    await safeDeletePackageCoverIfUnreferenced(oldCoverPath, id);
  }

  await recordPackageActivity("Package Updated", "package", {
    id,
    title: updatedRow.title,
    version: updatedRow.version,
  });

  return (await getPackageByIdForAdmin(id))!;
}

export async function attachMaterialsToPackage(
  packageId: string,
  materialIds: string[],
  expectedVersion?: number
): Promise<{
  package: MaterialPackage;
  addedIds: string[];
  skippedIds: string[];
}> {
  const pkg = await getPackageByIdForAdmin(packageId);
  if (!pkg) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }
  if (expectedVersion !== undefined && pkg.version !== expectedVersion) {
    throw new PackageDomainError(
      `Concurrent modification detected (expected v${expectedVersion}, found v${pkg.version}).`,
      { status: 409, code: "CONCURRENT_MODIFICATION", details: { currentVersion: pkg.version } }
    );
  }

  const cleanIds = Array.from(new Set(materialIds.map((m) => m.trim()).filter(Boolean)));
  await assertMaterialsBelongToSubject(cleanIds, pkg.subject_id);

  if (!isSupabaseConfigured()) {
    const store = getFallbackStore();
    const pkgIdx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
    if (pkgIdx === -1) throw new PackageDomainError("Package not found.", { status: 404 });

    const currentMaxOrder = store.packageMaterials
      .filter((pm) => pm.package_id === packageId)
      .reduce((max, pm) => Math.max(max, pm.display_order || 0), 0);

    let nextOrder = currentMaxOrder + 1;
    const addedIds: string[] = [];
    const skippedIds: string[] = [];
    const now = new Date().toISOString();

    for (const matId of cleanIds) {
      const exists = store.packageMaterials.some(
        (pm) => pm.package_id === packageId && pm.material_id === matId
      );
      if (exists) {
        skippedIds.push(matId);
      } else {
        store.packageMaterials.push({
          id: crypto.randomUUID(),
          package_id: packageId,
          material_id: matId,
          display_order: nextOrder++,
          added_at: now,
        });
        addedIds.push(matId);
      }
    }

    store.materialPackages[pkgIdx].version = (store.materialPackages[pkgIdx].version || 1) + 1;
    store.materialPackages[pkgIdx].updated_at = now;
    saveFallbackStore(store);

    await recordPackageActivity("Package Materials Attached", "package", {
      packageId,
      addedCount: addedIds.length,
      skippedCount: skippedIds.length,
    });

    return {
      package: (await getPackageByIdForAdmin(packageId))!,
      addedIds,
      skippedIds,
    };
  }

  const supabase = createAdminClient();
  const { data: rpcData, error: rpcErr } = await supabase.rpc("rpc_package_add_materials", {
    p_package_id: packageId,
    p_material_ids: cleanIds,
    p_expected_version: expectedVersion ?? null,
  });

  if (rpcErr) {
    throw new PackageDomainError(rpcErr.message, { status: 400 });
  }

  await recordPackageActivity("Package Materials Attached", "package", {
    packageId,
    addedIds: rpcData?.added_ids || [],
  });

  return {
    package: (await getPackageByIdForAdmin(packageId))!,
    addedIds: rpcData?.added_ids || [],
    skippedIds: rpcData?.skipped_ids || [],
  };
}

export async function removeMaterialsFromPackage(
  packageId: string,
  materialIds: string[],
  expectedVersion?: number
): Promise<MaterialPackage> {
  const pkg = await getPackageByIdForAdmin(packageId);
  if (!pkg) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }
  if (expectedVersion !== undefined && pkg.version !== expectedVersion) {
    throw new PackageDomainError(
      `Concurrent modification detected (expected v${expectedVersion}, found v${pkg.version}).`,
      { status: 409, code: "CONCURRENT_MODIFICATION", details: { currentVersion: pkg.version } }
    );
  }

  const removeSet = new Set(materialIds.map((m) => m.trim()).filter(Boolean));
  if (removeSet.size === 0) {
    throw new PackageDomainError("Specify at least one material ID to remove.", { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    const store = getFallbackStore();
    const pkgIdx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
    if (pkgIdx === -1) throw new PackageDomainError("Package not found.", { status: 404 });

    store.packageMaterials = store.packageMaterials.filter(
      (pm) => !(pm.package_id === packageId && removeSet.has(pm.material_id))
    );
    let seq = 1;
    for (const pm of store.packageMaterials
      .filter((pm) => pm.package_id === packageId)
      .sort((a, b) => a.display_order - b.display_order)) {
      pm.display_order = seq++;
    }
    store.materialPackages[pkgIdx].version = (store.materialPackages[pkgIdx].version || 1) + 1;
    store.materialPackages[pkgIdx].updated_at = new Date().toISOString();
    saveFallbackStore(store);

    await recordPackageActivity("Package Materials Removed", "package", {
      packageId,
      removedIds: Array.from(removeSet),
    });

    return (await getPackageByIdForAdmin(packageId))!;
  }

  const supabase = createAdminClient();
  const { error: delErr } = await supabase
    .from("package_materials")
    .delete()
    .eq("package_id", packageId)
    .in("material_id", Array.from(removeSet));

  if (delErr) {
    throw new PackageDomainError(`Failed to remove materials: ${delErr.message}`, { status: 500 });
  }

  // Re-normalize remaining sequence and bump package version cleanly
  const { data: remaining } = await supabase
    .from("package_materials")
    .select("material_id")
    .eq("package_id", packageId)
    .order("display_order", { ascending: true });

  if (remaining && remaining.length > 0) {
    await supabase.rpc("rpc_package_reorder_materials", {
      p_package_id: packageId,
      p_ordered_material_ids: remaining.map((r: any) => r.material_id),
      p_expected_version: null,
    });
  } else {
    await supabase
      .from("material_packages")
      .update({ version: pkg.version + 1, updated_at: new Date().toISOString() })
      .eq("id", packageId);
  }

  await recordPackageActivity("Package Materials Removed", "package", {
    packageId,
    removedIds: Array.from(removeSet),
  });

  return (await getPackageByIdForAdmin(packageId))!;
}

export async function reorderPackageMaterials(
  packageId: string,
  orderedMaterialIds: string[],
  expectedVersion?: number
): Promise<MaterialPackage> {
  const pkg = await getPackageByIdForAdmin(packageId);
  if (!pkg) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }
  if (expectedVersion !== undefined && pkg.version !== expectedVersion) {
    throw new PackageDomainError(
      `Concurrent modification detected (expected v${expectedVersion}, found v${pkg.version}).`,
      { status: 409, code: "CONCURRENT_MODIFICATION", details: { currentVersion: pkg.version } }
    );
  }

  if (new Set(orderedMaterialIds).size !== orderedMaterialIds.length) {
    throw new PackageDomainError("Duplicate material IDs detected in reorder sequence.", { status: 400 });
  }

  const activeItems = pkg.package_materials || [];
  if (orderedMaterialIds.length !== activeItems.length) {
    throw new PackageDomainError(
      `Reorder sequence must include all ${activeItems.length} materials in this package.`,
      { status: 400 }
    );
  }
  const activeSet = new Set(activeItems.map((i) => i.material_id));
  if (orderedMaterialIds.some((mid) => !activeSet.has(mid))) {
    throw new PackageDomainError("Reorder sequence contains material IDs outside this package.", {
      status: 400,
    });
  }

  if (!isSupabaseConfigured()) {
    const store = getFallbackStore();
    const pkgIdx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
    if (pkgIdx === -1) throw new PackageDomainError("Package not found.", { status: 404 });

    const orderMap = new Map(orderedMaterialIds.map((mid, index) => [mid, index + 1]));
    for (const pm of store.packageMaterials) {
      if (pm.package_id === packageId) {
        const nextPos = orderMap.get(pm.material_id);
        if (nextPos !== undefined) {
          pm.display_order = nextPos;
        }
      }
    }
    store.materialPackages[pkgIdx].version = (store.materialPackages[pkgIdx].version || 1) + 1;
    store.materialPackages[pkgIdx].updated_at = new Date().toISOString();
    saveFallbackStore(store);

    await recordPackageActivity("Package Materials Reordered", "package", {
      packageId,
      count: orderedMaterialIds.length,
    });

    return (await getPackageByIdForAdmin(packageId))!;
  }

  const supabase = createAdminClient();
  const { error: rpcErr } = await supabase.rpc("rpc_package_reorder_materials", {
    p_package_id: packageId,
    p_ordered_material_ids: orderedMaterialIds,
    p_expected_version: expectedVersion ?? null,
  });

  if (rpcErr) {
    throw new PackageDomainError(rpcErr.message, { status: 400 });
  }

  await recordPackageActivity("Package Materials Reordered", "package", {
    packageId,
    count: orderedMaterialIds.length,
  });

  return (await getPackageByIdForAdmin(packageId))!;
}

export async function transitionPackageStatus(
  packageId: string,
  targetStatus: MaterialPackageStatus,
  options?: { publishMaterialIds?: string[]; expectedVersion?: number }
): Promise<MaterialPackage> {
  const pkg = await getPackageByIdForAdmin(packageId);
  if (!pkg) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }

  if (options?.expectedVersion !== undefined && pkg.version !== options.expectedVersion) {
    throw new PackageDomainError(
      `Concurrent modification detected (expected v${options.expectedVersion}, found v${pkg.version}).`,
      { status: 409, code: "CONCURRENT_MODIFICATION", details: { currentVersion: pkg.version } }
    );
  }

  if (targetStatus === "published") {
    if (!pkg.title || pkg.title.trim().length < 2) {
      throw new PackageDomainError("Package title is required before publishing.", { status: 400 });
    }
    if (!pkg.cover_image_path || !pkg.cover_image_path.trim()) {
      throw new PackageDomainError("Valid cover flyer image is required before publishing.", {
        status: 400,
      });
    }
    if (!pkg.subject?.published) {
      throw new PackageDomainError(
        `Subject "${pkg.subject?.title || pkg.subject_id}" must be published before publishing this package.`,
        { status: 400 }
      );
    }

    const activeItems = pkg.package_materials || [];
    if (activeItems.length === 0) {
      throw new PackageDomainError("At least one study material must be attached before publishing.", {
        status: 400,
      });
    }

    const matIds = activeItems.map((i) => i.material_id);
    const check = await assertMaterialsBelongToSubject(matIds, pkg.subject_id);

    if (check.hierarchyBlocked.length > 0) {
      throw new PackageDomainError(
        `Cannot publish because parent module or lecture is unpublished: ${check.hierarchyBlocked.join("; ")}`,
        { status: 400 }
      );
    }

    const approvedSet = new Set(options?.publishMaterialIds || []);
    const unapproved = check.unpublishedReady.filter((u) => !approvedSet.has(u.id));
    if (unapproved.length > 0) {
      throw new PackageDomainError(
        `${unapproved.length} associated material(s) are unpublished. Confirm publishing them together with the package or remove them before publishing.`,
        {
          status: 400,
          code: "UNPUBLISHED_MATERIALS",
          details: { unpublishedMaterials: unapproved },
        }
      );
    }

    if (!isSupabaseConfigured()) {
      const store = getFallbackStore();
      const now = new Date().toISOString();
      for (const m of store.materials) {
        if (approvedSet.has(m.id) && matIds.includes(m.id)) {
          m.published = true;
          m.updated_at = now;
        }
      }
      const pkgIdx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
      if (pkgIdx === -1) throw new PackageDomainError("Package not found.", { status: 404 });
      store.materialPackages[pkgIdx] = {
        ...store.materialPackages[pkgIdx],
        status: "published",
        published_at: store.materialPackages[pkgIdx].published_at || now,
        archived_at: null,
        version: (store.materialPackages[pkgIdx].version || 1) + 1,
        updated_at: now,
      };
      saveFallbackStore(store);

      await recordPackageActivity("Package Published", "package", {
        id: packageId,
        slug: pkg.slug,
        autoPublishedMaterials: Array.from(approvedSet),
      });

      return (await getPackageByIdForAdmin(packageId))!;
    }

    const supabase = createAdminClient();
    const { error: rpcErr } = await supabase.rpc("rpc_package_publish", {
      p_package_id: packageId,
      p_publish_material_ids: Array.from(approvedSet),
      p_expected_version: options?.expectedVersion ?? null,
    });
    if (rpcErr) {
      throw new PackageDomainError(rpcErr.message, { status: 400 });
    }

    await recordPackageActivity("Package Published", "package", {
      id: packageId,
      slug: pkg.slug,
      publishedMaterialIds: Array.from(approvedSet),
    });

    return (await getPackageByIdForAdmin(packageId))!;
  }

  // Non-publish transition: "draft" (unpublish / restore) or "archived"
  const now = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = getFallbackStore();
    const pkgIdx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
    if (pkgIdx === -1) throw new PackageDomainError("Package not found.", { status: 404 });
    store.materialPackages[pkgIdx] = {
      ...store.materialPackages[pkgIdx],
      status: targetStatus,
      archived_at: targetStatus === "archived" ? now : null,
      version: (store.materialPackages[pkgIdx].version || 1) + 1,
      updated_at: now,
    };
    saveFallbackStore(store);

    await recordPackageActivity(
      targetStatus === "archived" ? "Package Archived" : "Package Moved to Draft",
      "package",
      { id: packageId, slug: pkg.slug, status: targetStatus }
    );
    return (await getPackageByIdForAdmin(packageId))!;
  }

  const supabase = createAdminClient();
  let q = supabase
    .from("material_packages")
    .update({
      status: targetStatus,
      archived_at: targetStatus === "archived" ? now : null,
      version: pkg.version + 1,
      updated_at: now,
    })
    .eq("id", packageId)
    .is("deleted_at", null);

  if (options?.expectedVersion !== undefined) {
    q = q.eq("version", options.expectedVersion);
  } else {
    q = q.eq("version", pkg.version);
  }

  const { data: updated, error } = await q.select().maybeSingle();
  if (error) {
    throw new PackageDomainError(`Failed to update package status: ${error.message}`, { status: 500 });
  }
  if (!updated) {
    throw new PackageDomainError("Concurrent modification detected while changing package status.", {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
    });
  }

  await recordPackageActivity(
    targetStatus === "archived" ? "Package Archived" : "Package Moved to Draft",
    "package",
    { id: packageId, slug: pkg.slug, status: targetStatus }
  );

  return (await getPackageByIdForAdmin(packageId))!;
}

export async function duplicatePackage(packageId: string): Promise<MaterialPackage> {
  const source = await getPackageByIdForAdmin(packageId);
  if (!source) {
    throw new PackageDomainError("Package not found.", { status: 404, code: "NOT_FOUND" });
  }

  const materialIds = (source.package_materials || [])
    .filter((pm) => pm.material && !pm.material.deleted_at && pm.material.subject_id === source.subject_id)
    .sort((a, b) => a.display_order - b.display_order)
    .map((pm) => pm.material_id);

  const created = await createPackage({
    title: `${source.title} (Copy)`,
    subject_id: source.subject_id,
    description: source.description || null,
    // Shared cover path is safe because deletion checks reference counts across active packages
    cover_image_path: source.cover_image_path || null,
    cover_image_alt: source.cover_image_alt || null,
    cover_image_width: source.cover_image_width ?? null,
    cover_image_height: source.cover_image_height ?? null,
    status: "draft",
    material_ids: materialIds,
  });

  await recordPackageActivity("Package Duplicated", "package", {
    sourceId: packageId,
    newId: created.id,
    slug: created.slug,
  });

  return created;
}

export async function deletePackage(packageId: string, soft = true): Promise<boolean> {
  const existing = await getPackageByIdForAdmin(packageId);
  if (!existing) return false;

  const oldCoverPath = existing.cover_image_path;

  if (!isSupabaseConfigured()) {
    if (isProduction()) {
      throw new PackageDomainError("Supabase configuration is required in production.", {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    const store = getFallbackStore();
    const idx = store.materialPackages.findIndex((p) => p.id === packageId && !p.deleted_at);
    if (idx === -1) return false;

    if (soft) {
      store.materialPackages[idx].deleted_at = new Date().toISOString();
    } else {
      store.materialPackages.splice(idx, 1);
    }
    // Only delete junction rows, NEVER original materials
    store.packageMaterials = store.packageMaterials.filter((pm) => pm.package_id !== packageId);
    saveFallbackStore(store);

    await safeDeletePackageCoverIfUnreferenced(oldCoverPath, packageId);
    await recordPackageActivity("Package Deleted", "package", {
      id: packageId,
      title: existing.title,
      slug: existing.slug,
      soft,
    });
    return true;
  }

  const supabase = createAdminClient();
  if (soft) {
    const { error } = await supabase
      .from("material_packages")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", packageId);
    if (error) {
      throw new PackageDomainError(`Failed to delete package: ${error.message}`, { status: 500 });
    }
    await supabase.from("package_materials").delete().eq("package_id", packageId);
  } else {
    const { error } = await supabase.from("material_packages").delete().eq("id", packageId);
    if (error) {
      throw new PackageDomainError(`Failed to permanently delete package: ${error.message}`, {
        status: 500,
      });
    }
  }

  await safeDeletePackageCoverIfUnreferenced(oldCoverPath, packageId);
  await recordPackageActivity("Package Deleted", "package", {
    id: packageId,
    title: existing.title,
    slug: existing.slug,
    soft,
  });

  return true;
}
