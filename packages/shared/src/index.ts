// Shared utilities and the Supabase client.
//
// `auth-context` is deliberately NOT re-exported here. apps/web has its own
// AuthProvider/useAuth, and exporting a second pair from the barrel meant any
// file importing `@repo/shared` pulled in a competing React context. Combined
// with apps/web's auth-context importing this very barrel, that formed an import
// cycle: during SSR the app's `AuthContext` was still uninitialised when
// `useAuth` ran, so it read `undefined` and threw
// "useAuth must be used within an AuthProvider". Import it from
// `@repo/shared/auth` if it is ever genuinely needed.
export * from "./supabase";

// Zod validation schemas
export * from "./schemas";

// Geolocation: navigation URLs, geocoding, trust badge logic
export * from "./geo";

// Dates and times: one fixed-locale, fixed-timezone rendering everywhere
export * from "./datetime";

// Phone numbers: E.164 normalization for storage, local formatting for display
export * from "./phone";
export * from "./phone/phone-number";

// API utilities and React Query hooks
export * from "./api/api-client";
export * from "./api/api-types";
export * from "./api/query-client";
export * from "./api/query-keys";
export * from "./api/hooks/use-orders";
