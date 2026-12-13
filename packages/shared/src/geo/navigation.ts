import { isValidLatLng, type OrderLocationFields } from "./types";

/**
 * The single source of truth for building a Google Maps navigation URL from an
 * order. Every surface (dashboard detail, driver app, customer confirmation)
 * MUST call this instead of hand-building a URL, so that the moment an order has
 * verified coordinates it upgrades from a fuzzy text search to an exact
 * destination pin / turn-by-turn everywhere at once.
 *
 * Precedence:
 *   1. Valid coordinates    → `dir` URL with an exact `lat,lng` destination.
 *   2. Usable text address  → `search` URL with the address as the query.
 *   3. Nothing usable       → "" (callers hide the button on empty string).
 *
 * "Not Provided" / "Not provided" is the placeholder the intake pipeline writes
 * when no address was captured; it is treated as no address.
 */
export function getNavigationUrl(order: {
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  dropoff_address?: string | null;
}): string {
  if (isValidLatLng(order.dropoff_lat, order.dropoff_lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${order.dropoff_lat},${order.dropoff_lng}`;
  }

  const address = (order.dropoff_address ?? "").trim();
  if (!address || address.toLowerCase() === "not provided") return "";

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/**
 * Generic variant so pickup navigation reuses the same precedence. Pass the
 * pickup fields explicitly. Keeps a single implementation for both legs.
 */
export function getNavigationUrlFor(loc: {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}): string {
  return getNavigationUrl({
    dropoff_lat: loc.lat,
    dropoff_lng: loc.lng,
    dropoff_address: loc.address,
  });
}

/** Convenience for callers that hold a full order-like object. */
export function getDropoffNavigationUrl(order: OrderLocationFields): string {
  return getNavigationUrl(order);
}
