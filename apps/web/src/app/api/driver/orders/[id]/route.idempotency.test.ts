import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { createServiceRoleClient } from '@repo/shared/supabase/server';
import { verifyDriverToken } from '@/lib/auth/driver-jwt';
import * as twilio from 'twilio';

// Mock dependencies
vi.mock('@repo/shared/supabase/server', () => ({
  createServiceRoleClient: vi.fn(),
}));

vi.mock('@/lib/auth/driver-jwt', () => ({
  verifyDriverToken: vi.fn(),
}));

// Mock Twilio
const mockCreateMessage = vi.fn();
vi.mock('twilio', () => ({
  default: vi.fn(() => ({
    messages: {
      create: mockCreateMessage,
    },
  })),
}));

describe('PATCH /api/driver/orders/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (verifyDriverToken as any).mockResolvedValue({ driverId: 'd1', name: 'Test Driver' });
    process.env.TWILIO_ACCOUNT_SID = 'test_sid';
    process.env.TWILIO_AUTH_TOKEN = 'test_token';
    process.env.TWILIO_WHATSAPP_NUMBER = 'whatsapp:+123';
  });

  function createMockRequest(body: any) {
    return new NextRequest('http://localhost/api/driver/orders/123', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify(body),
    });
  }

  function setupSupabaseMock(orderStatus: string) {
    const mockUpdate = vi.fn().mockReturnThis();
    const mockEq = vi.fn().mockReturnThis();
    const mockSelect = vi.fn().mockReturnThis();
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', status: orderStatus, business_id: 'b1', customer_phone: '123' },
      error: null,
    });
    
    // For the update step
    const mockUpdateSingle = vi.fn().mockResolvedValue({
      data: { id: '123', status: 'delivered' },
      error: null,
    });

    const mockIs = vi.fn().mockResolvedValue({ error: null });

    const supabaseMock = {
      from: vi.fn((table) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnThis(),
            update: vi.fn().mockReturnThis(),
            eq: mockEq,
            single: table === 'orders' ? mockSingle : undefined,
          };
        }
        if (table === 'assignments') {
          return { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: mockIs };
        }
        if (table === 'businesses') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: { twilio_number: '123' } }),
          };
        }
      }),
    };

    // Replace the order fetch single mock to handle the second 'update' query differently
    let callCount = 0;
    supabaseMock.from = vi.fn((table) => {
      if (table === 'orders') {
        return {
          select: vi.fn().mockReturnThis(),
          update: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn(() => {
            callCount++;
            if (callCount === 1) {
              return Promise.resolve({
                data: { id: '123', status: orderStatus, business_id: 'b1', customer_phone: '123', customer_name: 'Test' },
                error: null,
              });
            } else {
              return Promise.resolve({
                data: { id: '123', status: 'delivered' },
                error: null,
              });
            }
          }),
        };
      }
      if (table === 'assignments') {
        return { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: mockIs };
      }
      if (table === 'businesses') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: { twilio_number: '123', name: 'Test Biz' } }),
        };
      }
    });

    (createServiceRoleClient as any).mockReturnValue(supabaseMock);
    return supabaseMock;
  }

  it('short-circuits and does not call Twilio if order is already delivered', async () => {
    const supabaseMock = setupSupabaseMock('delivered');
    const req = createMockRequest({ status: 'delivered' });
    
    const response = await PATCH(req, { params: Promise.resolve({ id: '123' }) });
    const json = await response.json();
    
    expect(response.status).toBe(200);
    expect(json.status).toBe('delivered');
    
    // Twilio should not be called
    expect(mockCreateMessage).not.toHaveBeenCalled();
    
    // Update should not be called (since it short-circuits)
    // The single() function was only called once
    expect(supabaseMock.from).toHaveBeenCalledTimes(1); 
  });

  it('proceeds with update and calls Twilio if transitioning from in_transit to delivered', async () => {
    const supabaseMock = setupSupabaseMock('in_transit');
    const req = createMockRequest({ status: 'delivered' });
    
    const response = await PATCH(req, { params: Promise.resolve({ id: '123' }) });
    
    expect(response.status).toBe(200);
    
    // Twilio should be called
    expect(mockCreateMessage).toHaveBeenCalled();
  });
});
