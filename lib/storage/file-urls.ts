export function materialDownloadUrl(id: string) {
  return `/api/materials/download?id=${encodeURIComponent(id)}`;
}

export function videoPlaybackUrl(id: string) {
  return `/api/videos/play?id=${encodeURIComponent(id)}`;
}

// Old profile and thumbnail records store absolute public Storage URLs.
export function privateImageUrl(value: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !value.startsWith("http")) return value;
  try {
    const url = new URL(value);
    const prefix = "/storage/v1/object/public/";
    if (url.origin !== new URL(base).origin || !url.pathname.startsWith(prefix)) return value;
    const [bucket, ...parts] = url.pathname.slice(prefix.length).split("/");
    if (!["engivault-thumbnails", "engivault-branding", "engivault-avatars"].includes(bucket)) return value;
    return `/api/files/image/${bucket}/${parts.join("/")}${url.search}`;
  } catch {
    return value;
  }
}
