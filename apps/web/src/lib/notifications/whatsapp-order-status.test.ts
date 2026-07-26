import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import {
  formatOrderStatusMessage,
  sendOrderStatusWhatsAppNotification,
} from './whatsapp-order-status';
import { createServiceRoleClient } from '@repo/shared/supabase/server';

vi.mock('@repo/shared/supabase/server', () => ({
  createServiceRoleClient: vi.fn(),
}));

const { mockCreateMessage } = vi.hoisted(() => ({
  mockCreateMessage: vi.fn(),
}));

vi.mock('twilio', () => ({
  default: vi.fn(() => ({
    messages: {
      create: mockCreateMessage,
    },
  })),
}));

describe('whatsapp-order-status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_WHATSAPP_NUMBER;
  });

  describe('formatOrderStatusMessage', () => {
    it('formats confirmed status message', () => {
      const msg = formatOrderStatusMessage({
        status: 'confirmed',
        customerName: 'Alice',
        orderNumber: 101,
        businessName: 'SuperStore',
      });
      expect(msg).toContain('✅ *Order Confirmed!*');
      expect(msg).toContain('Alice');
      expect(msg).toContain('#101');
      expect(msg).toContain('SuperStore');
    });

    it('formats assigned status message with driver name and phone number', () => {
      const msg = formatOrderStatusMessage({
        status: 'assigned',
        customerName: 'Bob',
        orderNumber: 102,
        driverName: 'Dave Driver',
        driverPhone: '+923001112223',
      });
      expect(msg).toContain('📦 *Order Assigned!*');
      expect(msg).toContain('Dave Driver will get you your order');
      expect(msg).toContain('+923001112223');
    });

    it('formats in_transit status message', () => {
      const msg = formatOrderStatusMessage({
        status: 'in_transit',
        customerName: 'Charlie',
        orderNumber: 103,
      });
      expect(msg).toContain('🚚 *Order In Transit!*');
    });

    it('formats delivered status message', () => {
      const msg = formatOrderStatusMessage({
        status: 'delivered',
        customerName: 'Diana',
        orderNumber: 104,
      });
      expect(msg).toContain('🎉 *Your order has been delivered!*');
    });

    it('formats cancelled status message', () => {
      const msg = formatOrderStatusMessage({
        status: 'cancelled',
        customerName: 'Edward',
        orderNumber: 105,
      });
      expect(msg).toContain('❌ *Order Cancelled*');
    });
  });

  describe('sendOrderStatusWhatsAppNotification', () => {
    it('returns false if previousStatus matches newStatus', async () => {
      const result = await sendOrderStatusWhatsAppNotification({
        orderId: 'ord-1',
        newStatus: 'in_transit',
        previousStatus: 'in_transit',
      });
      expect(result).toBe(false);
      expect(createServiceRoleClient).not.toHaveBeenCalled();
    });

    it('logs content and returns false when Twilio creds are missing', async () => {
      const mockSingle = vi.fn().mockResolvedValue({
        data: {
          id: 'ord-1',
          order_number: 101,
          customer_name: 'Alice',
          customer_phone: '+923001234567',
          business_id: 'biz-1',
        },
        error: null,
      });

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
              single: mockSingle,
        })),
      };

      (createServiceRoleClient as Mock).mockReturnValue(mockSupabase);

      const result = await sendOrderStatusWhatsAppNotification({
        orderId: 'ord-1',
        newStatus: 'in_transit',
        previousStatus: 'assigned',
      });

      expect(result).toBe(false);
      expect(mockCreateMessage).not.toHaveBeenCalled();
    });

    it('sends WhatsApp message via Twilio when configured', async () => {
      process.env.TWILIO_ACCOUNT_SID = 'AC123';
      process.env.TWILIO_AUTH_TOKEN = 'secret';
      process.env.TWILIO_WHATSAPP_NUMBER = 'whatsapp:+14155238886';

      const mockOrder = {
        id: 'ord-1',
        order_number: 101,
        customer_name: 'Alice',
        customer_phone: '+923001234567',
        business_id: 'biz-1',
        assigned_driver_id: null,
      };

      const mockBiz = {
        name: 'FreshMart',
        twilio_number: '+14155238886',
      };

      const mockSupabase = {
        from: vi.fn((table: string) => {
          if (table === 'orders') {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: mockOrder, error: null }),
            };
          }
          if (table === 'businesses') {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: mockBiz, error: null }),
            };
          }
          return {};
        }),
      };

      (createServiceRoleClient as Mock).mockReturnValue(mockSupabase);
      mockCreateMessage.mockResolvedValue({ sid: 'SM123' });

      const result = await sendOrderStatusWhatsAppNotification({
        orderId: 'ord-1',
        newStatus: 'in_transit',
        previousStatus: 'assigned',
      });

      expect(result).toBe(true);
      expect(mockCreateMessage).toHaveBeenCalledWith({
        body: expect.stringContaining('🚚 *Order In Transit!*'),
        from: 'whatsapp:+14155238886',
        to: 'whatsapp:+923001234567',
      });
    });
  });
});
