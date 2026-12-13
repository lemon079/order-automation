/**
 * Pure route-matching helpers for the session middleware.
 * Kept free of Supabase and Next.js imports so unit tests and edge code can
 * import the exact predicates without side effects.
 */

/** Public page and static-metadata paths that do not require a session. */
export const PUBLIC_PATHS = [
  "/",
  "/signin",
  "/signup",
  "/callback",
  "/signout",
  "/forgot-password",
  "/reset-password",
  "/manifest.webmanifest",
  "/manifest.json",
  "/robots.txt",
  "/sitemap.xml",
  "/icon",
  "/apple-icon",
  "/favicon.ico",
] as const;

/**
 * API prefixes authenticated by their own mechanism (driver JWT, Twilio
 * signature, bearer CRON_SECRET, or deliberately open health check).
 */
export const PUBLIC_API_PREFIXES = [
  "/api/driver",
  "/api/health",
  "/api/v1/webhook",
  "/api/cron",
] as const;

/** True when `pathname` is an allowlisted public page or static asset path. */
export function isPublicPagePath(pathname: string): boolean {
  return (PUBLIC_PATHS as readonly string[]).includes(pathname);
}

/**
 * True when `pathname` matches an allowlisted API prefix on a whole path
 * segment boundary (so `/api/drivers` does NOT match `/api/driver`).
 */
export function isPublicApiPath(pathname: string): boolean {
  return PUBLIC_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** True when the session middleware lets `pathname` through without a session. */
export function bypassesSessionCheck(pathname: string): boolean {
  return isPublicPagePath(pathname) || isPublicApiPath(pathname);
}
