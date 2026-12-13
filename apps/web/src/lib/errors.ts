/**
 * Maps raw Supabase / server errors to user-friendly messages.
 * Keep this file as the single source of truth for error copy.
 */

const RLS_CODES = new Set(["42501"]);
const UNIQUE_CODES = new Set(["23505"]);
const AUTH_CODES = new Set(["PGRST301"]);

export function friendlyError(rawError: string | null | undefined): string {
  if (!rawError) return "Something went wrong. Please try again.";

  // RLS / permission denied
  if (
    rawError.includes("row-level security") ||
    rawError.includes("permission denied") ||
    RLS_CODES.has(rawError)
  ) {
    return "You don't have permission to do that.";
  }

  // Unique constraint (e.g. duplicate slug)
  if (rawError.includes("duplicate key") || UNIQUE_CODES.has(rawError)) {
    return "That name is already taken. Please choose another.";
  }

  // Auth / JWT expired
  if (
    rawError.includes("JWT expired") ||
    rawError.includes("invalid claim") ||
    AUTH_CODES.has(rawError)
  ) {
    return "Your session has expired. Please sign in again.";
  }

  // Network / fetch
  if (rawError.includes("fetch failed") || rawError.includes("ECONNREFUSED")) {
    return "Network error. Please check your connection and try again.";
  }

  // Foreign key delete-restrict (record still referenced by dependent rows)
  if (rawError.includes("is still referenced")) {
    return "This record cannot be deleted because it is still referenced by other records.";
  }

  // Foreign key missing parent
  if (rawError.includes("foreign key")) {
    return "This action references a record that no longer exists.";
  }

  // Not found
  if (rawError.includes("No rows") || rawError.includes("PGRST116")) {
    return "The requested record was not found.";
  }

  // Generic fallback — never leak raw Postgres errors to the user
  return "Something went wrong. Please try again.";
}
