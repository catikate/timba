// docs/adr/0010: the site's own origin, plus the comma-separated ALLOWED_ORIGINS.
export function originAllowed(request: Request, extra: string | undefined): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === new URL(request.url).origin) return true;
  return (extra ?? "").split(",").some((entry) => entry.trim() === origin);
}
