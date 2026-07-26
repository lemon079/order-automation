/**
 * Re-export of the shared phone helpers.
 *
 * The implementation moved to `@repo/shared/phone` so the driver app and the
 * agent use the same normalization — a second copy would drift, and a number
 * normalized differently in two places stops matching itself.
 *
 * Imported from the SUBPATH, not the package barrel: the barrel pulls in
 * auth-context.tsx, which breaks the scratch scripts that run this module under
 * `node --experimental-strip-types`.
 */
export * from "@repo/shared/phone";
