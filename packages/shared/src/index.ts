// Shared browser-safe Supabase client
export * from "./supabase";

// Zod validation schemas
export * from "./schemas";

// Geolocation: navigation URLs, geocoding, trust badge logic
export * from "./geo";

// Dates and times: one fixed-locale, fixed-timezone rendering everywhere
export * from "./datetime";

// Currency and display formatters
export * from "./format";

// Phone numbers: E.164 normalization for storage, local formatting for display
export * from "./phone";
export * from "./phone/phone-number";

// API utilities and React Query hooks
export * from "./api/api-client";
export * from "./api/api-types";
export * from "./api/query-client";
export * from "./api/query-keys";
export * from "./api/hooks/use-orders";
