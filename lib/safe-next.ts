// مسارات الدخول لازم تفضل جوه الموقع — منع أي redirect للخارج.
export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/kitchen",
): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\"))
    return fallback;
  return raw;
}
