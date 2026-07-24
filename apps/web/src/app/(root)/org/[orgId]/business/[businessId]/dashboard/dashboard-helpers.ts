import { getNavigationUrl } from '@repo/shared';

export { canTransitionTo } from '@repo/shared';

/**
 * Returns a Google Maps link for a text-only address.
 *
 * Thin back-compat wrapper over the shared {@link getNavigationUrl}: callers
 * that hold a full order should call getNavigationUrl(order) directly so
 * coordinates win over text; this signature is kept for the text-only call
 * sites (and their tests).
 */
export function getGoogleMapsUrl(address: string): string {
  return getNavigationUrl({ dropoff_address: address });
}

/**
 * Returns badge class styles for connection dot status
 */
export function getConnectionStatusColor(status: string): string {
  switch (status) {
    case 'SUBSCRIBED':
      return 'bg-emerald-500 animate-pulse';
    case 'TIMED_OUT':
    case 'CLOSED':
    case 'CHANNEL_ERROR':
    default:
      return 'bg-amber-500 animate-pulse';
  }
}
