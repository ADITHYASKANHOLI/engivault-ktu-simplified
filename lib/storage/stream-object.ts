import { createAdminClient } from "@/lib/supabase/admin";

// The signed URL stays on the server. Byte ranges preserve video seeking and
// streaming keeps large lectures out of serverless memory.
export async function streamObject(request: Request, bucket: string, path: string, filename?: string) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
  });
  if (!path || path.split("/").some(part => !part || part === "." || part === "..")) {
    return new Response(null, { status: 404, headers });
  }
  const { data, error } = await createAdminClient().storage.from(bucket).createSignedUrl(path, 60);
  if (error || !data) return new Response(null, { status: 404, headers });

  const upstreamHeaders = new Headers({ "Accept-Encoding": "identity" });
  const range = request.headers.get("range");
  if (range) upstreamHeaders.set("Range", range);
  const object = await fetch(data.signedUrl, {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers: upstreamHeaders,
    redirect: "error",
    cache: "no-store",
    signal: request.signal,
  });
  if (!object.ok && object.status !== 416) {
    await object.body?.cancel();
    return new Response(null, { status: object.status === 404 ? 404 : 502, headers });
  }
  for (const key of ["content-type", "accept-ranges", "content-range", "content-length"]) {
    const value = object.headers.get(key);
    if (value && !(key === "content-length" && object.headers.has("content-encoding"))) headers.set(key, value);
  }
  if (filename) {
    headers.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g, "%27")}`);
  }
  return new Response(object.body, { status: object.status, headers });
}
