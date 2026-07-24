"use server";

import { geocodeAddress, isGeocodingConfigured } from "@repo/shared";
import type { GeocodeResult } from "@repo/shared";

export interface GeocodeActionResult {
  /** True when a geocoding provider is configured for this deployment. */
  configured: boolean;
  /** The resolved location, or null if nothing matched / not configured. */
  result: GeocodeResult | null;
}

/**
 * Server action so the dashboard can resolve a typed address to coordinates
 * without exposing the geocoding key to the browser. Never throws — returns a
 * null result the caller can surface as "couldn't verify".
 */
export async function geocodeAddressAction(
  address: string,
): Promise<GeocodeActionResult> {
  const configured = isGeocodingConfigured();
  if (!configured) return { configured: false, result: null };

  const result = await geocodeAddress(address);
  return { configured: true, result };
}
