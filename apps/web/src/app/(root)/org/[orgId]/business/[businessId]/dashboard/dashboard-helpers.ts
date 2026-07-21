export { canTransitionTo } from '@repo/shared';

/**
 * Returns Google Maps search link for a given address
 */
export function getGoogleMapsUrl(address: string): string {
  if (!address || address === 'Not Provided') return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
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
