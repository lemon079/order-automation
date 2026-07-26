import { describe, it, expect } from 'vitest';
import { getGoogleMapsUrl, canTransitionTo, getConnectionStatusColor } from '../dashboard-helpers';

describe('Dashboard Helpers', () => {
  describe('getGoogleMapsUrl', () => {
    it('should format search link correctly', () => {
      expect(getGoogleMapsUrl('DHA Lahore')).toContain('query=DHA%20Lahore');
      expect(getGoogleMapsUrl('')).toBe('');
      expect(getGoogleMapsUrl('Not Provided')).toBe('');
    });
  });

  describe('canTransitionTo', () => {
    it('should allow valid transitions', () => {
      expect(canTransitionTo('pending', 'assigned')).toBe(true);
      expect(canTransitionTo('assigned', 'in_transit')).toBe(true);
      expect(canTransitionTo('in_transit', 'delivered')).toBe(true);
    });

    it('should prevent invalid transitions', () => {
      expect(canTransitionTo('delivered', 'pending')).toBe(false);
      expect(canTransitionTo('cancelled', 'in_transit')).toBe(false);
    });

    // The Assign Driver button on an order card is gated on this predicate
    // rather than on a hardcoded status list. It used to require
    // `status === "pending"`, which silently excluded `needs_attention` — where
    // an order lands when the offer cascade runs out of drivers. The owner
    // could see the order badged "All Drivers Declined" in the Pending column
    // but had no control to rescue it.
    describe('manual rescue after the offer cascade fails', () => {
      it('lets the owner assign an order no driver accepted', () => {
        expect(canTransitionTo('needs_attention', 'assigned')).toBe(true);
      });

      it('lets the owner cancel it instead', () => {
        expect(canTransitionTo('needs_attention', 'cancelled')).toBe(true);
      });

      it('does not let a parked order skip straight to delivered', () => {
        expect(canTransitionTo('needs_attention', 'delivered')).toBe(false);
        expect(canTransitionTo('needs_attention', 'in_transit')).toBe(false);
      });

      it('keeps the button off orders that are already moving or finished', () => {
        // The gate renders the dropdown exactly when this is true, so these
        // also assert the button does NOT appear where it would be wrong.
        expect(canTransitionTo('in_transit', 'assigned')).toBe(false);
        expect(canTransitionTo('delivered', 'assigned')).toBe(false);
        expect(canTransitionTo('cancelled', 'assigned')).toBe(false);
      });
    });
  });

  describe('getConnectionStatusColor', () => {
    it('should map status codes to color classes', () => {
      expect(getConnectionStatusColor('SUBSCRIBED')).toContain('bg-emerald-500');
      expect(getConnectionStatusColor('CLOSED')).toContain('bg-amber-500');
    });
  });
});
