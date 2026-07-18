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
  });

  describe('getConnectionStatusColor', () => {
    it('should map status codes to color classes', () => {
      expect(getConnectionStatusColor('SUBSCRIBED')).toContain('bg-emerald-500');
      expect(getConnectionStatusColor('CLOSED')).toContain('bg-amber-500');
    });
  });
});
