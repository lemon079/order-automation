import { Preferences } from '@capacitor/preferences';
import { Network } from '@capacitor/network';
import { getToken } from './token';

const QUEUE_KEY = 'driver_action_queue';
const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? '' : 'http://localhost:3000');

export type QueuedAction = {
  orderId: string;
  status: 'in_transit' | 'delivered';
  /** Set only on delivery: did the driver actually collect the money? */
  paymentCollected?: boolean;
  queuedAt: string;
};

export async function readQueue(): Promise<QueuedAction[]> {
  const { value } = await Preferences.get({ key: QUEUE_KEY });
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

async function writeQueue(queue: QueuedAction[]): Promise<void> {
  await Preferences.set({ key: QUEUE_KEY, value: JSON.stringify(queue) });
}

export async function enqueue(action: Omit<QueuedAction, 'queuedAt'>): Promise<void> {
  const current = await readQueue();
  // Dedupe by orderId — newest status wins
  const filtered = current.filter(item => item.orderId !== action.orderId);
  filtered.push({ ...action, queuedAt: new Date().toISOString() });
  await writeQueue(filtered);
}

export async function drain(token: string | null): Promise<void> {
  if (!token) return;
  const queue = await readQueue();
  if (queue.length === 0) return;

  const remaining: QueuedAction[] = [];

  for (const action of queue) {
    try {
      const res = await fetch(`${API_URL}/api/driver/orders/${action.orderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
        status: action.status,
        ...(action.paymentCollected === undefined
          ? {}
          : { payment_collected: action.paymentCollected }),
      }),
      });

      if (res.status >= 500) {
        remaining.push(action);
      }
      // 2xx or 4xx — drop from queue
    } catch {
      // Network error — keep for retry
      remaining.push(action);
    }
  }

  await writeQueue(remaining);
}

export function initQueueDrain(): void {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', async () => {
      const token = await getToken();
      await drain(token);
    });
  }

  Network.addListener('networkStatusChange', async (s) => {
    if (s.connected) {
      const token = await getToken();
      await drain(token);
    }
  });
}

export type SubmitResult =
  /** The server accepted the change. */
  | { outcome: 'sent' }
  /** Offline or server error — stored locally and retried later. */
  | { outcome: 'queued' }
  /** The server refused it (e.g. the order is no longer in a state that allows this). */
  | { outcome: 'rejected'; message: string };

/** Try online first, fall back to queue */
export async function submitAction(
  action: Omit<QueuedAction, 'queuedAt'>,
  token: string | null,
): Promise<SubmitResult> {
  if (!token) {
    await enqueue(action);
    return { outcome: 'queued' };
  }

  try {
    const status = await Network.getStatus();
    if (!status.connected) {
      await enqueue(action);
      return { outcome: 'queued' };
    }

    const res = await fetch(`${API_URL}/api/driver/orders/${action.orderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        status: action.status,
        ...(action.paymentCollected === undefined
          ? {}
          : { payment_collected: action.paymentCollected }),
      }),
    });

    // 5xx is transient — worth retrying later.
    if (res.status >= 500) {
      await enqueue(action);
      return { outcome: 'queued' };
    }

    // A 4xx will never succeed on retry (the order was cancelled, reassigned,
    // or already delivered). Surface it instead of queueing it forever — and
    // never let the caller show an optimistic "delivered" for it.
    if (!res.ok) {
      let message = 'Could not update this order.';
      try {
        const data = await res.json();
        if (data?.error) message = String(data.error);
      } catch {
        /* keep the default message */
      }
      return { outcome: 'rejected', message };
    }

    return { outcome: 'sent' };
  } catch {
    await enqueue(action);
    return { outcome: 'queued' };
  }
}
