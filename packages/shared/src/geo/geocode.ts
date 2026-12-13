import { isValidLatLng, type GeocodePrecision, type GeocodeResult } from "./types";

const GEOCODE_TIMEOUT_MS = 5000;

function scrubGeocodeError(err: unknown, apiKey: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  let scrubbed = raw
    .replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(
      /https?:\/\/maps\.googleapis\.com\/maps\/api\/geocode\/json[^\s"']*/gi,
      "[geocode-url]",
    );
  if (apiKey) {
    scrubbed = scrubbed.split(apiKey).join("[REDACTED]");
    const encodedKey = encodeURIComponent(apiKey);
    if (encodedKey !== apiKey) {
      scrubbed = scrubbed.split(encodedKey).join("[REDACTED]");
    }
  }
  return scrubbed;
}

/**
 * Precision buckets we consider "low confidence" — a street/area centroid or a
 * whole-locality approximation rather than an actual point. A low-precision (or
 * absent) geocode is treated as a hard validation error in the intake pipeline
 * and is surfaced as "unverified" in the UI.
 */
export function isLowPrecision(
  precision: GeocodePrecision | string | null | undefined,
): boolean {
  // Missing precision is never trustworthy.
  if (!precision) return true;
  return precision === "APPROXIMATE";
}

/** A geocode is "good" when it resolved to a reasonably precise point. */
export function isHighPrecision(
  precision: GeocodePrecision | string | null | undefined,
): boolean {
  return (
    precision === "ROOFTOP" ||
    precision === "RANGE_INTERPOLATED" ||
    precision === "GEOMETRIC_CENTER"
  );
}

/**
 * Resolve the server-side Google Geocoding API key from `GOOGLE_MAPS_API_KEY`
 * or `GOOGLE_GEOCODING_API_KEY`. Returns `undefined` when unconfigured so the
 * geocoder degrades to a no-op.
 */
export function getGeocodingApiKey(): string | undefined {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_GEOCODING_API_KEY ||
    undefined
  );
}

/** Whether server-side geocoding can actually run in this environment. */
export function isGeocodingConfigured(): boolean {
  return Boolean(getGeocodingApiKey());
}

export interface GeocodeOptions {
  /** Bias results to a region (ISO 3166-1 alpha-2). Defaults to Pakistan. */
  region?: string;
  /** Override the API key (else resolved from env). */
  apiKey?: string;
  /** Injectable fetch for tests. Defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

/**
 * Geocode a free-text address via the Google Geocoding API.
 *
 * Returns `null` — never throws — for: no API key configured, an empty address,
 * a zero-result response, a non-OK HTTP status, or a network error. Callers must
 * treat `null` as "unverified" (which the pipeline escalates to a validation
 * error), so a missing key or a bad address degrades gracefully instead of
 * breaking order intake.
 */
export async function geocodeAddress(
  address: string | null | undefined,
  opts: GeocodeOptions = {},
): Promise<GeocodeResult | null> {
  const query = (address ?? "").trim();
  if (!query || query.toLowerCase() === "not provided") return null;

  const apiKey = opts.apiKey ?? getGeocodingApiKey();
  if (!apiKey) return null;

  const region = opts.region ?? "pk";
  const doFetch = opts.fetchImpl ?? fetch;

  const url =
    "https://maps.googleapis.com/maps/api/geocode/json" +
    `?address=${encodeURIComponent(query)}` +
    `&region=${encodeURIComponent(region)}` +
    `&key=${encodeURIComponent(apiKey)}`;

  try {
    const fetchInit: RequestInit | undefined =
      typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS) }
        : undefined;
    const res = fetchInit ? await doFetch(url, fetchInit) : await doFetch(url);
    if (!res.ok) {
      console.error(`[geocodeAddress] HTTP ${res.status} for "${query}"`);
      return null;
    }
    const data = (await res.json()) as {
      status: string;
      results?: Array<{
        geometry?: { location?: { lat: number; lng: number }; location_type?: string };
        place_id?: string;
        formatted_address?: string;
      }>;
    };

    if (data.status !== "OK" || !data.results || data.results.length === 0) {
      // ZERO_RESULTS / OVER_QUERY_LIMIT / REQUEST_DENIED etc.
      if (data.status !== "ZERO_RESULTS") {
        console.error(`[geocodeAddress] status=${data.status} for "${query}"`);
      }
      return null;
    }

    const top = data.results[0];
    const loc = top.geometry?.location;
    if (!loc || !isValidLatLng(loc.lat, loc.lng)) {
      return null;
    }

    const precision = normalizePrecision(top.geometry?.location_type);

    return {
      lat: loc.lat,
      lng: loc.lng,
      placeId: top.place_id ?? null,
      precision,
      formattedAddress: top.formatted_address ?? null,
    };
  } catch (err) {
    const errName = err instanceof Error ? err.name : "Error";
    console.error(
      `[geocodeAddress] failed for "${query}": ${errName}: ${scrubGeocodeError(err, apiKey)}`,
    );
    return null;
  }
}

/** Coerce an arbitrary provider precision string into our enum. */
export function normalizePrecision(
  raw: string | null | undefined,
): GeocodePrecision {
  switch (raw) {
    case "ROOFTOP":
    case "RANGE_INTERPOLATED":
    case "GEOMETRIC_CENTER":
    case "APPROXIMATE":
      return raw;
    default:
      // Unknown / missing → conservative worst case so it flags for review.
      return "APPROXIMATE";
  }
}
