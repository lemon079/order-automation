import { OrderStatus } from '@repo/shared';

/**
 * Returns Google Maps search link for a given address
 */
export function getGoogleMapsUrl(address: string): string {
  if (!address || address === 'Not Provided') return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/**
 * Verifies if an order can transition to a new status
 */
export function canTransitionTo(current: OrderStatus, target: OrderStatus): boolean {
  const transitions: Record<OrderStatus, OrderStatus[]> = {
    pending: ['assigned', 'cancelled'],
    confirmed: ['assigned', 'cancelled'],
    assigned: ['in_transit', 'cancelled'],
    picked_up: ['in_transit', 'delivered', 'cancelled'],
    in_transit: ['delivered', 'cancelled'],
    delivered: [],
    cancelled: [],
  };
  return (transitions[current] || []).includes(target);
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
