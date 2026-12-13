import { Preferences } from '@capacitor/preferences';
import { Network } from '@capacitor/network';
import { API_URL } from './api';
import { getDriverData, getToken } from './token';

const QUEUE_KEY = 'driver_action_queue';
const BASE_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;
const MAX_RETRY_ATTEMPTS = 5;

export type QueuedAction = {
  id: string;
  driverId: string;
  orderId: string;
  status: 'in_transit' | 'delivered';
  /** Set only on delivery: did the driver actually collect the money? */
  paymentCollected?: boolean;
  queuedAt: string;
};

export type EnqueueActionInput = Omit<QueuedAction, 'id' | 'queuedAt'>;

export interface QueueSyncError {
  status: number;
  message: string;
  action: QueuedAction;
}

export interface DrainOptions {
  onUnauthorized?: () => void;
  onSyncError?: (error: QueueSyncError) => void;
}

export interface InitQueueDrainOptions extends DrainOptions {
  getDriverId?: () => string | null | undefined;
}

export interface DrainResult {
  hadTransientFailure: boolean;
  hadUnauthorized: boolean;
  remainingForDriver: number;
}

export type SubmitResult =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'unauthorized' }
  | { outcome: 'rejected'; message: string };

type QueueListener = (queue: QueuedAction[]) => void;

const queueListeners = new Set<QueueListener>();

let queueMutex: Promise<void> = Promise.resolve();
let drainMutex: Promise<void> = Promise.resolve();

function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queueMutex.then(fn, fn);
  queueMutex = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function withDrainLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = drainMutex.then(fn, fn);
  drainMutex = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function createActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isQueuedAction(value: unknown): value is QueuedAction {
  if (typeof value !== 'object' || value === null) return false;
  if (!('id' in value) || typeof value.id !== 'string' || value.id.length === 0) return false;
  if (!('driverId' in value) || typeof value.driverId !== 'string' || value.driverId.length === 0) {
    return false;
  }
  if (!('orderId' in value) || typeof value.orderId !== 'string' || value.orderId.length === 0) {
    return false;
  }
  if (!('status' in value) || (value.status !== 'in_transit' && value.status !== 'delivered')) {
    return false;
  }
  if (!('queuedAt' in value) || typeof value.queuedAt !== 'string' || value.queuedAt.length === 0) {
    return false;
  }
  if (
    'paymentCollected' in value &&
    value.paymentCollected !== undefined &&
    typeof value.paymentCollected !== 'boolean'
  ) {
    return false;
  }
  return true;
}

function notifyQueueListeners(queue: QueuedAction[]): void {
  const snapshot = queue.slice();
  for (const listener of queueListeners) {
    try {
      listener(snapshot);
    } catch {
      // Isolate listener failures from queue persistence.
    }
  }
}

export function subscribeQueueChanges(listener: QueueListener): () => void {
  queueListeners.add(listener);
  return () => {
    queueListeners.delete(listener);
  };
}

async function readQueueUnlocked(): Promise<QueuedAction[]> {
  const { value } = await Preferences.get({ key: QUEUE_KEY });
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isQueuedAction);
  } catch {
    return [];
  }
}

async function writeQueueUnlocked(queue: QueuedAction[]): Promise<void> {
  await Preferences.set({ key: QUEUE_KEY, value: JSON.stringify(queue) });
}

export async function readQueue(): Promise<QueuedAction[]> {
  return withQueueLock(readQueueUnlocked);
}

export async function enqueue(action: EnqueueActionInput): Promise<void> {
  await withQueueLock(async () => {
    const current = await readQueueUnlocked();
    const existingIndex = current.findIndex(
      (item) =>
        item.driverId === action.driverId &&
        item.orderId === action.orderId &&
        item.status === action.status,
    );

    const queuedAt = new Date().toISOString();
    let next: QueuedAction[];

    if (existingIndex !== -1) {
      const existing = current[existingIndex];
      next = current.slice();
      next[existingIndex] = {
        ...existing,
        ...action,
        id: existing.id,
        queuedAt,
      };
    } else {
      next = [
        ...current,
        {
          ...action,
          id: createActionId(),
          queuedAt,
        },
      ];
    }

    await writeQueueUnlocked(next);
    notifyQueueListeners(next);
  });
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof data.error === 'string' &&
      data.error.length > 0
    ) {
      return data.error;
    }
  } catch {
    // Keep fallback message when body is empty or non-JSON.
  }
  return fallback;
}

function buildActionPayload(action: Pick<QueuedAction, 'status' | 'paymentCollected'>): string {
  return JSON.stringify({
    status: action.status,
    ...(action.paymentCollected === undefined
      ? {}
      : { payment_collected: action.paymentCollected }),
  });
}

export async function drain(
  token: string | null,
  driverId: string | null,
  options: DrainOptions = {},
): Promise<DrainResult> {
  if (!token || !driverId) {
    return { hadTransientFailure: false, hadUnauthorized: false, remainingForDriver: 0 };
  }

  return withDrainLock(async () => {
    const snapshot = await withQueueLock(readQueueUnlocked);
    const driverActions = snapshot.filter((item) => item.driverId === driverId);
    if (driverActions.length === 0) {
      return { hadTransientFailure: false, hadUnauthorized: false, remainingForDriver: 0 };
    }

    const removeIds = new Set<string>();
    const blockedOrderIds = new Set<string>();
    let hadTransientFailure = false;
    let hadUnauthorized = false;

    for (const action of driverActions) {
      if (blockedOrderIds.has(action.orderId)) {
        continue;
      }

      try {
        const res = await fetch(`${API_URL}/api/driver/orders/${action.orderId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: buildActionPayload(action),
        });

        if (res.status === 401) {
          hadUnauthorized = true;
          options.onUnauthorized?.();
          break;
        }

        if (res.status === 429) {
          hadTransientFailure = true;
          break;
        }

        if (res.status >= 500) {
          hadTransientFailure = true;
          blockedOrderIds.add(action.orderId);
          continue;
        }

        if (!res.ok) {
          const message = await parseErrorMessage(res, `Could not sync order update (${res.status}).`);
          removeIds.add(action.id);
          blockedOrderIds.add(action.orderId);
          options.onSyncError?.({ status: res.status, message, action });
          continue;
        }

        removeIds.add(action.id);
      } catch {
        hadTransientFailure = true;
        break;
      }
    }

    const remainingForDriver = await withQueueLock(async () => {
      const latest = await readQueueUnlocked();
      if (removeIds.size === 0) {
        return latest.filter((item) => item.driverId === driverId).length;
      }
      const next = latest.filter((item) => !removeIds.has(item.id));
      await writeQueueUnlocked(next);
      notifyQueueListeners(next);
      return next.filter((item) => item.driverId === driverId).length;
    });

    return { hadTransientFailure, hadUnauthorized, remainingForDriver };
  });
}

export function initQueueDrain(options: InitQueueDrainOptions = {}): () => void {
  let disposed = false;
  let retryAttempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const runDrain = async () => {
    if (disposed) return;

    try {
      const status = await Network.getStatus();
      if (!status.connected || disposed) return;
    } catch {
      return;
    }

    const token = await getToken();
    const driverId = options.getDriverId
      ? (options.getDriverId() ?? null)
      : ((await getDriverData())?.id ?? null);

    if (!token || !driverId || disposed) return;

    const result = await drain(token, driverId, {
      onUnauthorized: options.onUnauthorized,
      onSyncError: options.onSyncError,
    });

    if (disposed || result.hadUnauthorized) {
      clearRetryTimer();
      return;
    }

    if (result.hadTransientFailure && result.remainingForDriver > 0) {
      if (retryAttempt < MAX_RETRY_ATTEMPTS) {
        const delay = Math.min(BASE_RETRY_MS * 2 ** retryAttempt, MAX_RETRY_MS);
        retryAttempt += 1;
        clearRetryTimer();
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void runDrain();
        }, delay);
      }
    } else {
      retryAttempt = 0;
      clearRetryTimer();
    }
  };

  const handleOnline = () => {
    if (disposed) return;
    retryAttempt = 0;
    clearRetryTimer();
    void runDrain();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  void Network.addListener('networkStatusChange', (status) => {
    if (disposed || !status.connected) return;
    retryAttempt = 0;
    clearRetryTimer();
    void runDrain();
  }).then((handle) => {
    if (disposed) {
      void handle.remove();
    } else {
      listenerHandle = handle;
    }
  });

  void runDrain();

  return () => {
    disposed = true;
    clearRetryTimer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    if (listenerHandle) {
      const handle = listenerHandle;
      listenerHandle = null;
      void handle.remove();
    }
  };
}

/** Try online first, fall back to queue while preserving per-order FIFO order. */
export async function submitAction(
  action: EnqueueActionInput,
  token: string | null,
): Promise<SubmitResult> {
  if (!token) {
    await enqueue(action);
    return { outcome: 'queued' };
  }

  const pending = await readQueue();
  const hasPriorForOrder = pending.some(
    (item) => item.driverId === action.driverId && item.orderId === action.orderId,
  );
  if (hasPriorForOrder) {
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
        Authorization: `Bearer ${token}`,
      },
      body: buildActionPayload(action),
    });

    if (res.status === 401) {
      await enqueue(action);
      return { outcome: 'unauthorized' };
    }

    if (res.status === 429 || res.status >= 500) {
      await enqueue(action);
      return { outcome: 'queued' };
    }

    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Could not update this order.');
      return { outcome: 'rejected', message };
    }

    return { outcome: 'sent' };
  } catch {
    await enqueue(action);
    return { outcome: 'queued' };
  }
}
