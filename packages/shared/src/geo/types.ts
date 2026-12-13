/**
 * Shared geolocation types.
 *
 * These describe the structured, verified location that now travels with an
 * order alongside the human-readable `dropoff_address` / `pickup_address`
 * strings. They are the single vocabulary used by the DB columns, the Zod
 * schema, the geocoder, and the UI trust badge.
 */

/**
 * Where a set of coordinates originated. Mirrors the CHECK constraint on
 * `orders.dropoff_source` / `orders.pickup_source`.
 *
 *  - `whatsapp_pin` — the customer shared a native WhatsApp location pin.
 *  - `geocoded`     — coordinates were resolved from a text address by the geocoder.
 *  - `manual_pin`   — staff selected a place / dropped a pin in the dashboard.
 *  - `text_only`    — free-text address, no coordinates (or geocoding unavailable).
 */
export const LOCATION_SOURCES = [
  "whatsapp_pin",
  "geocoded",
  "manual_pin",
  "text_only",
] as const;

export type LocationSource = (typeof LOCATION_SOURCES)[number];

/**
 * Google Geocoding API `location_type`, ordered most → least precise.
 * We store this verbatim in `dropoff_precision` so the trust badge and backfill
 * flagging can reason about it. Non-Google providers should map onto the same
 * four buckets.
 */
export const GEOCODE_PRECISIONS = [
  "ROOFTOP",
  "RANGE_INTERPOLATED",
  "GEOMETRIC_CENTER",
  "APPROXIMATE",
] as const;

export type GeocodePrecision = (typeof GEOCODE_PRECISIONS)[number];

/** True when both coordinates are finite numbers within WGS84 bounds. */
export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

/**
 * A successful geocode result. `null` is returned by the geocoder for a
 * zero-result / failed / unconfigured lookup — callers treat that as
 * "unverified", never as a fatal error, so existing text-only flows keep working.
 */
export interface GeocodeResult {
  lat: number;
  lng: number;
  placeId: string | null;
  precision: GeocodePrecision;
  formattedAddress: string | null;
}

/** The minimal structured-location shape carried on an order for any surface. */
export interface OrderLocationFields {
  dropoff_address?: string | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  dropoff_place_id?: string | null;
  dropoff_source?: LocationSource | null;
  dropoff_precision?: string | null;
}
