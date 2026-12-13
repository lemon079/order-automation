import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();
let networkConnected = true;
const networkListeners = new Set<(status: { connected: boolean }) => void>();
const removeHandleSpy = vi.fn(async () => {});

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: storage.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      storage.set(key, value);
    }),
    remove: vi.fn(async ({ key }: { key: string }) => {
      storage.delete(key);
    }),
  },
}));

vi.mock('@capacitor/network', () => ({
  Network: {
    getStatus: vi.fn(async () => ({ connected: networkConnected, connectionType: networkConnected ? 'wifi' : 'none' })),
    addListener: vi.fn(async (_event: string, cb: (status: { connected: boolean }) => void) => {
      networkListeners.add(cb);
      return {
        remove: async () => {
          networkListeners.delete(cb);
          await removeHandleSpy();
        },
      };
    }),
  },
}));

import {
  drain,
  enqueue,
  initQueueDrain,
  readQueue,
  submitAction,
  subscribeQueueChanges,
} from '../queue';
import { saveDriverData, saveToken } from '../token';

function jsonResponse(status: number, body: unknown = { ok: true }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('offline action queue', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    storage.clear();
    networkConnected = true;
    networkListeners.clear();
    removeHandleSpy.mockClear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('preserves FIFO in_transit -> delivered sequence for the same order', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({
      driverId: 'driver-1',
      orderId: 'order-1',
      status: 'delivered',
      paymentCollected: true,
    });

    const queued = await readQueue();
    expect(queued).toHaveLength(2);
    expect(queued.map((a) => a.status)).toEqual(['in_transit', 'delivered']);
    expect(queued[0].id).toBeTruthy();
    expect(queued[1].id).toBeTruthy();
    expect(queued[0].id).not.toBe(queued[1].id);
    expect(queued[0].driverId).toBe('driver-1');
    expect(queued[1].driverId).toBe('driver-1');

    fetchMock.mockResolvedValueOnce(jsonResponse(200)).mockResolvedValueOnce(jsonResponse(200));

    await drain('token-1', 'driver-1');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(firstBody).toEqual({ status: 'in_transit' });
    expect(secondBody).toEqual({ status: 'delivered', payment_collected: true });
    expect(await readQueue()).toEqual([]);
  });

  it('deduplicates identical (driverId, orderId, status) without clobbering distinct transitions or order', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({
      driverId: 'driver-1',
      orderId: 'order-1',
      status: 'delivered',
      paymentCollected: false,
    });
    await enqueue({
      driverId: 'driver-1',
      orderId: 'order-1',
      status: 'delivered',
      paymentCollected: true,
    });
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({ driverId: 'driver-2', orderId: 'order-1', status: 'in_transit' });

    const queued = await readQueue();
    expect(queued).toHaveLength(3);
    expect(queued.map((a) => [a.driverId, a.orderId, a.status, a.paymentCollected])).toEqual([
      ['driver-1', 'order-1', 'in_transit', undefined],
      ['driver-1', 'order-1', 'delivered', true],
      ['driver-2', 'order-1', 'in_transit', undefined],
    ]);
  });

  it('does not lose actions concurrently enqueued while drain is awaiting network', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });

    let releaseFetch!: () => void;
    let fetchStarted!: () => void;
    const fetchStartedPromise = new Promise<void>((resolve) => {
      fetchStarted = resolve;
    });

    fetchMock.mockImplementationOnce(async () => {
      fetchStarted();
      await new Promise<void>((resolve) => {
        releaseFetch = resolve;
      });
      return jsonResponse(200);
    });

    const drainPromise = drain('token-1', 'driver-1');
    await fetchStartedPromise;

    await enqueue({
      driverId: 'driver-1',
      orderId: 'order-1',
      status: 'delivered',
      paymentCollected: true,
    });
    await enqueue({ driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' });

    releaseFetch();
    await drainPromise;

    const remaining = await readQueue();
    expect(remaining.map((a) => [a.orderId, a.status])).toEqual([
      ['order-1', 'delivered'],
      ['order-2', 'in_transit'],
    ]);
  });

  it('retains items on 401 and invokes onUnauthorized without dropping queue', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({ driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' });

    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: 'Unauthorized' }));
    const onUnauthorized = vi.fn();
    const onSyncError = vi.fn();

    await drain('expired-token', 'driver-1', { onUnauthorized, onSyncError });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onSyncError).not.toHaveBeenCalled();
    expect((await readQueue()).map((a) => a.orderId)).toEqual(['order-1', 'order-2']);
  });

  it('retains items on 429 and 500 without invoking onSyncError', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'delivered' });

    fetchMock.mockResolvedValueOnce(jsonResponse(429, { error: 'Too many requests' }));
    const onSyncError = vi.fn();

    await drain('token-1', 'driver-1', { onSyncError });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onSyncError).not.toHaveBeenCalled();
    expect((await readQueue()).map((a) => a.status)).toEqual(['in_transit', 'delivered']);

    fetchMock.mockReset();
    await enqueue({ driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: 'Internal error' }))
      .mockResolvedValueOnce(jsonResponse(200));

    await drain('token-1', 'driver-1', { onSyncError });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/order-1');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/order-2');
    expect(onSyncError).not.toHaveBeenCalled();
    expect((await readQueue()).map((a) => [a.orderId, a.status])).toEqual([
      ['order-1', 'in_transit'],
      ['order-1', 'delivered'],
    ]);
  });

  it('removes 409 action, skips dependent transitions for that orderId, invokes onSyncError, and drains other orders', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    await enqueue({
      driverId: 'driver-1',
      orderId: 'order-1',
      status: 'delivered',
      paymentCollected: true,
    });
    await enqueue({ driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' });

    fetchMock
      .mockResolvedValueOnce(jsonResponse(409, { error: 'Order already cancelled' }))
      .mockResolvedValueOnce(jsonResponse(200));

    const onSyncError = vi.fn();

    await drain('token-1', 'driver-1', { onSyncError });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/order-1');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/order-2');
    expect(onSyncError).toHaveBeenCalledTimes(1);
    expect(onSyncError.mock.calls[0][0]).toMatchObject({
      status: 409,
      message: 'Order already cancelled',
      action: expect.objectContaining({
        driverId: 'driver-1',
        orderId: 'order-1',
        status: 'in_transit',
      }),
    });

    const remaining = await readQueue();
    expect(remaining.map((a) => [a.orderId, a.status])).toEqual([['order-1', 'delivered']]);
  });

  it('isolates queued actions across drivers on a shared device', async () => {
    await enqueue({ driverId: 'driver-a', orderId: 'order-a', status: 'in_transit' });
    await enqueue({ driverId: 'driver-b', orderId: 'order-b', status: 'delivered', paymentCollected: true });

    fetchMock.mockResolvedValueOnce(jsonResponse(200));

    await drain('token-b', 'driver-b');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/order-b');

    const remaining = await readQueue();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({
      driverId: 'driver-a',
      orderId: 'order-a',
      status: 'in_transit',
    });
  });

  it('fails safely to [] when persisted queue JSON is corrupted or not an array', async () => {
    for (const badPayload of ['{not-valid-json', '{"foo":"bar"}', 'null', '123', '"text"', '[null, 42, {"orderId":"x"}]']) {
      storage.set('driver_action_queue', badPayload);
      await expect(readQueue()).resolves.toEqual([]);
    }

    await enqueue({ driverId: 'driver-1', orderId: 'order-9', status: 'in_transit' });
    expect((await readQueue()).map((a) => a.orderId)).toEqual(['order-9']);
  });

  it('notifies subscribeQueueChanges listeners on enqueue and drain and respects unsubscribe', async () => {
    const snapshots: number[] = [];
    const unsubscribe = subscribeQueueChanges((queue) => {
      snapshots.push(queue.length);
    });

    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });
    fetchMock.mockResolvedValueOnce(jsonResponse(200));
    await drain('token-1', 'driver-1');

    unsubscribe();
    await enqueue({ driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' });

    expect(snapshots).toEqual([1, 0]);
  });

  it('initQueueDrain runs initial drain, unsubscribes listeners on cleanup, and retries 5xx with backoff', async () => {
    vi.useFakeTimers();
    await saveToken('token-1');
    await saveDriverData({
      id: 'driver-1',
      name: 'Ali',
      phone_number: '+923001234567',
      whatsapp_number: '+923001234567',
    });
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });

    fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: 'Temporary failure' }))
      .mockResolvedValueOnce(jsonResponse(200));

    const cleanup = initQueueDrain({});

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await readQueue()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await readQueue()).toHaveLength(0);

    cleanup();
    await vi.advanceTimersByTimeAsync(0);
    expect(removeHandleSpy).toHaveBeenCalledTimes(1);
    expect(networkListeners.size).toBe(0);
  });

  it('submitAction queues when a prior action for the same order is already pending', async () => {
    await enqueue({ driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' });

    const result = await submitAction(
      { driverId: 'driver-1', orderId: 'order-1', status: 'delivered', paymentCollected: true },
      'token-1',
    );

    expect(result).toEqual({ outcome: 'queued' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await readQueue()).map((a) => a.status)).toEqual(['in_transit', 'delivered']);
  });

  it('submitAction queues and returns unauthorized on 401 and queues on 429', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: 'Expired' }));
    const res401 = await submitAction(
      { driverId: 'driver-1', orderId: 'order-1', status: 'in_transit' },
      'expired-token',
    );
    expect(res401).toEqual({ outcome: 'unauthorized' });
    expect((await readQueue()).map((a) => a.orderId)).toEqual(['order-1']);

    fetchMock.mockResolvedValueOnce(jsonResponse(429, { error: 'Rate limited' }));
    const res429 = await submitAction(
      { driverId: 'driver-1', orderId: 'order-2', status: 'in_transit' },
      'token-1',
    );
    expect(res429).toEqual({ outcome: 'queued' });
    expect((await readQueue()).map((a) => a.orderId)).toEqual(['order-1', 'order-2']);
  });
});
