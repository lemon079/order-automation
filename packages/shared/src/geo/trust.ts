import { isHighPrecision } from "./geocode";
import { isValidLatLng, type GeocodeResult, type LocationSource } from "./types";

export type LocationTrust = "verified" | "unverified";

export interface LocationTrustInput {
  source?: LocationSource | string | null;
  precision?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * The single rule driving the location trust badge (Fix 9), used identically by
 * the dashboard and the driver app.
 *
 * Verified when there are real coordinates AND the origin is trustworthy:
 *   - `whatsapp_pin` / `manual_pin` — a human placed an exact point.
 *   - `geocoded` with a non-approximate precision.
 * Everything else — `text_only`, a missing source, an approximate geocode, or
 * absent coordinates — is unverified.
 */
export function getLocationTrust(input: LocationTrustInput): LocationTrust {
  if (!isValidLatLng(input.lat, input.lng)) return "unverified";

  switch (input.source) {
    case "whatsapp_pin":
    case "manual_pin":
      return "verified";
    case "geocoded":
      return isHighPrecision(input.precision) ? "verified" : "unverified";
    default:
      // text_only, null, or anything unexpected.
      return "unverified";
  }
}

export interface BackfillClassification {
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  source: LocationSource;
  precision: string | null;
  /**
   * True when the result must NOT be trusted silently — either no coordinates
   * were found, or the geocode is only approximate. The backfill job stores
   * these with their precision and lets Fix 9's badge surface them as
   * unverified rather than marking them verified.
   */
  needsReview: boolean;
}

/**
 * Pure decision used by the backfill job (Fix 10): turn a geocode result into
 * the columns to persist plus a manual-review flag. A missing or approximate
 * result is recorded (so we keep the coordinates we did get) but flagged for
 * review instead of being treated as verified.
 */
export function classifyGeocodeForBackfill(
  geo: GeocodeResult | null,
): BackfillClassification {
  if (!geo || !isValidLatLng(geo.lat, geo.lng)) {
    return {
      lat: null,
      lng: null,
      placeId: null,
      source: "text_only",
      precision: null,
      needsReview: true,
    };
  }

  const trust = getLocationTrust({
    source: "geocoded",
    precision: geo.precision,
    lat: geo.lat,
    lng: geo.lng,
  });

  return {
    lat: geo.lat,
    lng: geo.lng,
    placeId: geo.placeId,
    source: "geocoded",
    precision: geo.precision,
    needsReview: trust === "unverified",
  };
}

/** Short human label for the badge / tooltips. */
export function describeLocationSource(
  source?: LocationSource | string | null,
): string {
  switch (source) {
    case "whatsapp_pin":
      return "Customer shared a WhatsApp location pin";
    case "manual_pin":
      return "Pinned on the map by staff";
    case "geocoded":
      return "Matched to a map location";
    case "text_only":
      return "Typed address — not map-verified";
    default:
      return "No verified location";
  }
}
