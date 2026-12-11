import { fileSignInRequired, getFileAccess } from "@/lib/auth/file-access";
import { createClient } from "@/lib/supabase/server";
import { streamObject } from "@/lib/storage/stream-object";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ bucket: string; key: string[] }> }) {
  if (!(await getFileAccess())) return fileSignInRequired();
  const { bucket, key } = await context.params;
  if (key.some(part => !part || part === "." || part === ".." || /[/\\%]/.test(part))) {
    return new Response(null, { status: 400 });
  }
  if (bucket === "engivault-avatars") {
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user || user.is_anonymous || key[0] !== user.id) return new Response(null, { status: 403 });
  } else if (bucket !== "engivault-thumbnails" && bucket !== "engivault-branding") {
    return new Response(null, { status: 404 });
  }
  return streamObject(request, bucket, key.join("/"));
}
