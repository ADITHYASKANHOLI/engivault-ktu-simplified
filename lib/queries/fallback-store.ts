import fs from "fs";
import path from "path";
import {
  Subject,
  Module,
  Lesson,
  Video,
  Material,
  SiteSettings,
  ActivityLog,
  Department,
  Semester,
  Topic,
  Faculty,
  WorksActivity,
  MaterialPackage,
  PackageMaterialItem,
} from "@/types";
import { isSupabaseConfigured } from "../supabase/server";
import {
  initialFallbackSiteSettings,
  initialFallbackDepartments,
  initialFallbackSemesters,
  initialFallbackFaculty,
  initialFallbackSubjects,
  initialFallbackModules,
  initialFallbackTopics,
  initialFallbackLessons,
  initialFallbackVideos,
  initialFallbackMaterials,
  initialFallbackActivity,
  initialFallbackWorksActivities,
  initialFallbackMaterialPackages,
  initialFallbackPackageMaterials,
} from "./seed-data";

export interface PackageCoverLocalAsset {
  dataBase64: string;
  mimeType: string;
  width?: number;
  height?: number;
  bytes: number;
  filename?: string;
  createdAt: string;
}

export interface FallbackStoreData {
  siteSettings: SiteSettings;
  departments: Department[];
  semesters: Semester[];
  faculty: Faculty[];
  topics: Topic[];
  subjects: Subject[];
  modules: Module[];
  lessons: Lesson[];
  videos: Video[];
  materials: Material[];
  activity: ActivityLog[];
  worksActivities: WorksActivity[];
  materialPackages: MaterialPackage[];
  packageMaterials: PackageMaterialItem[];
  packageCoverAssets: Record<string, PackageCoverLocalAsset>;
}

const STORE_FILE_PATH = path.join(process.cwd(), ".engivault-local-store.json");

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

export function isLocalFallbackAllowed(): boolean {
  if (isProduction()) {
    return false;
  }
  if (!isSupabaseConfigured()) {
    return true;
  }
  return process.env.ENGIVAULT_ALLOW_LOCAL_FALLBACK === "true";
}

export function getInitialFallbackStore(): FallbackStoreData {
  return {
    siteSettings: { ...initialFallbackSiteSettings },
    departments: [...initialFallbackDepartments],
    semesters: [...initialFallbackSemesters],
    faculty: [...initialFallbackFaculty],
    topics: [...initialFallbackTopics],
    subjects: [...initialFallbackSubjects],
    modules: [...initialFallbackModules],
    lessons: [...initialFallbackLessons],
    videos: [...initialFallbackVideos],
    materials: [...initialFallbackMaterials],
    activity: [...initialFallbackActivity],
    worksActivities: [...initialFallbackWorksActivities],
    materialPackages: [...initialFallbackMaterialPackages],
    packageMaterials: [...initialFallbackPackageMaterials],
    packageCoverAssets: {},
  };
}

export function getFallbackStore(): FallbackStoreData {
  if (isProduction()) {
    return getInitialFallbackStore();
  }
  try {
    if (fs.existsSync(STORE_FILE_PATH)) {
      const content = fs.readFileSync(STORE_FILE_PATH, "utf-8");
      const parsed = JSON.parse(content);
      if (parsed && Array.isArray(parsed.subjects) && parsed.subjects.length > 0) {
        if (!Array.isArray(parsed.departments) || parsed.departments.length === 0) {
          parsed.departments = [...initialFallbackDepartments];
        }
        if (!Array.isArray(parsed.semesters) || parsed.semesters.length === 0) {
          parsed.semesters = [...initialFallbackSemesters];
        }
        if (!Array.isArray(parsed.faculty) || parsed.faculty.length === 0) {
          parsed.faculty = [...initialFallbackFaculty];
        }
        if (!Array.isArray(parsed.topics) || parsed.topics.length === 0) {
          parsed.topics = [...initialFallbackTopics];
        }
        if (!Array.isArray(parsed.worksActivities) || parsed.worksActivities.length === 0) {
          parsed.worksActivities = [...initialFallbackWorksActivities];
        }
        if (!Array.isArray(parsed.materialPackages)) {
          parsed.materialPackages = [...initialFallbackMaterialPackages];
        }
        if (!Array.isArray(parsed.packageMaterials)) {
          parsed.packageMaterials = [...initialFallbackPackageMaterials];
        }
        if (!parsed.packageCoverAssets || typeof parsed.packageCoverAssets !== "object") {
          parsed.packageCoverAssets = {};
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Notice: Reading fallback store file:", err);
  }
  const init = getInitialFallbackStore();
  try {
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(init, null, 2), "utf-8");
  } catch {}
  return init;
}

export function saveFallbackStore(data: FallbackStoreData): void {
  if (isProduction()) {
    return; // Strictly no filesystem writes on Vercel/production
  }
  try {
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to save local store:", err);
  }
}

export function createStoreArrayProxy<T>(key: Exclude<keyof FallbackStoreData, "siteSettings" | "packageCoverAssets">): T[] {
  return new Proxy([] as unknown as T[], {
    get(_target, prop, _receiver) {
      const store = getFallbackStore();
      const arr = store[key] as unknown as any[];
      const val = Reflect.get(arr, prop, arr);
      if (typeof val === "function") {
        return function (...args: any[]) {
          const s = getFallbackStore();
          const currentArr = s[key] as unknown as any[];
          const res = Reflect.apply(val, currentArr, args);
          if (["push", "pop", "shift", "unshift", "splice", "sort", "reverse"].includes(String(prop))) {
            saveFallbackStore(s);
          }
          return res;
        };
      }
      return val;
    },
    set(_target, prop, value) {
      const s = getFallbackStore();
      Reflect.set(s[key] as unknown as any, prop, value, s[key]);
      saveFallbackStore(s);
      return true;
    },
  });
}

export const fallbackSiteSettings: SiteSettings = new Proxy({} as SiteSettings, {
  get(_target, prop, _receiver) {
    const s = getFallbackStore().siteSettings;
    return Reflect.get(s, prop, s);
  },
  set(_target, prop, value) {
    const s = getFallbackStore();
    Reflect.set(s.siteSettings, prop, value, s.siteSettings);
    saveFallbackStore(s);
    return true;
  },
});

export const fallbackDepartments: Department[] = createStoreArrayProxy<Department>("departments");
export const fallbackSemesters: Semester[] = createStoreArrayProxy<Semester>("semesters");
export const fallbackFaculty: Faculty[] = createStoreArrayProxy<Faculty>("faculty");
export const fallbackTopics: Topic[] = createStoreArrayProxy<Topic>("topics");
export const fallbackSubjects: Subject[] = createStoreArrayProxy<Subject>("subjects");
export const fallbackModules: Module[] = createStoreArrayProxy<Module>("modules");
export const fallbackLessons: Lesson[] = createStoreArrayProxy<Lesson>("lessons");
export const fallbackVideos: Video[] = createStoreArrayProxy<Video>("videos");
export const fallbackMaterials: Material[] = createStoreArrayProxy<Material>("materials");
export const fallbackActivity: ActivityLog[] = createStoreArrayProxy<ActivityLog>("activity");
export const fallbackWorksActivities: WorksActivity[] = createStoreArrayProxy<WorksActivity>("worksActivities");
export const fallbackMaterialPackages: MaterialPackage[] = createStoreArrayProxy<MaterialPackage>("materialPackages");
export const fallbackPackageMaterials: PackageMaterialItem[] = createStoreArrayProxy<PackageMaterialItem>("packageMaterials");

export function saveFallbackPackageCoverAsset(storagePath: string, asset: PackageCoverLocalAsset): void {
  if (isProduction()) return;
  const store = getFallbackStore();
  store.packageCoverAssets[storagePath] = asset;
  saveFallbackStore(store);
}

export function getFallbackPackageCoverAsset(storagePath: string): PackageCoverLocalAsset | null {
  if (isProduction()) return null;
  const store = getFallbackStore();
  return store.packageCoverAssets?.[storagePath] || null;
}

export function deleteFallbackPackageCoverAsset(storagePath: string): void {
  if (isProduction()) return;
  const store = getFallbackStore();
  if (store.packageCoverAssets && store.packageCoverAssets[storagePath]) {
    delete store.packageCoverAssets[storagePath];
    saveFallbackStore(store);
  }
}
