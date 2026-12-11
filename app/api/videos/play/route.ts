import { getFileAccess, fileSignInRequired } from "@/lib/auth/file-access";
import { createAdminClient, isSupabaseConfigured } from "@/lib/supabase/admin";
import { getFallbackStore, isProduction } from "@/lib/queries/fallback-store";
import { streamObject } from "@/lib/storage/stream-object";
import { materialLink } from "@/lib/utils/material-link";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await getFileAccess();
  if (!access) return fileSignInRequired();
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return new Response(null, { status: 400 });

  if (!isSupabaseConfigured()) {
    if (isProduction()) return new Response(null, { status: 503 });
    const store = getFallbackStore();
    const video = store.videos.find(row => row.id === id);
    const lesson = store.lessons.find(row => row.id === video?.lesson_id);
    const module = store.modules.find(row => row.id === lesson?.module_id);
    const subject = store.subjects.find(row => row.id === module?.subject_id);
    if (!video || (access !== "admin" && ![video, lesson, module, subject].every(row => row?.published))) {
      return new Response(null, { status: 404 });
    }
    const sample = materialLink(video.storage_path)?.href ||
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";
    return new Response(null, { status: 302, headers: { Location: sample, "Cache-Control": "private, no-store" } });
  }

  const { data: video, error } = await createAdminClient().from("videos")
    .select("*, lessons(*, modules(*, subjects(*)))").eq("id", id).maybeSingle();
  if (error || !video) return new Response(null, { status: 404 });
  const lesson = video.lessons;
  const hierarchy = [video, lesson, lesson?.modules, lesson?.modules?.subjects];
  if (video.deleted_at || (access !== "admin" && hierarchy.some(row => !row?.published || row.deleted_at))) {
    return new Response(null, { status: 404 });
  }
  return streamObject(request, "engivault-videos", video.storage_path);
}
