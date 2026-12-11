// External material locations share the existing storage_path field with bucket keys.
export function materialLink(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 4096 || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}
