import { describe, it, expect, vi, beforeEach } from 'vitest';
import { canTransitionTo, ORDER_TRANSITIONS, OrderStatus } from '@repo/shared';
import { formatOrderStatusMessage } from './whatsapp-order-status';

describe('Ranked Offer Cascade Lifecycle & Schema', () => {
  it('allows pending -> needs_attention transition when cascade is exhausted', () => {
    expect(canTransitionTo('pending', 'needs_attention')).toBe(true);
  });

  it('allows needs_attention -> assigned transition for manual owner resolution', () => {
    expect(canTransitionTo('needs_attention', 'assigned')).toBe(true);
  });

  it('allows needs_attention -> cancelled transition', () => {
    expect(canTransitionTo('needs_attention', 'cancelled')).toBe(true);
  });

  it('does NOT allow invalid transitions out of terminal states', () => {
    expect(canTransitionTo('delivered', 'assigned')).toBe(false);
    expect(canTransitionTo('cancelled', 'assigned')).toBe(false);
  });

  it('does NOT generate WhatsApp message while order is pending or needs_attention', () => {
    // Only assigned, in_transit, delivered, confirmed, cancelled produce messages
    const pendingMsg = formatOrderStatusMessage({
      status: 'pending' as OrderStatus,
      customerName: 'Alice',
      orderNumber: 101,
    });
    expect(pendingMsg).toBeNull();

    const needsAttentionMsg = formatOrderStatusMessage({
      status: 'needs_attention' as OrderStatus,
      customerName: 'Alice',
      orderNumber: 101,
    });
    expect(needsAttentionMsg).toBeNull();
  });

  it('generates WhatsApp message ONLY after genuine assignment', () => {
    const assignedMsg = formatOrderStatusMessage({
      status: 'assigned',
      customerName: 'Bob',
      orderNumber: 102,
      driverName: 'Dave Driver',
      driverPhone: '+923001234567',
    });
    expect(assignedMsg).toContain('📦 *Order Assigned!*');
    expect(assignedMsg).toContain('Dave Driver will get you your order');
    expect(assignedMsg).toContain('+923001234567');
  });
});
