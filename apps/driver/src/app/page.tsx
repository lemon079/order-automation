'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Order } from '@repo/shared/schemas';
import { LoaderCircle } from 'lucide-react';

import { getToken, getDriverData, clearToken, clearDriverData, type DriverData } from '@/lib/token';
import { initQueueDrain, readQueue, subscribeQueueChanges, type QueuedAction } from '@/lib/queue';
import { ApiHttpError, apiRequest, isJwtExpired } from '@/lib/api';

import { ErrorBanner } from '@/components/ui/error-banner';
import { LoginScreen } from '@/features/auth/components/login-screen';
import { ResetPinScreen } from '@/features/auth/components/reset-pin-screen';
import { DeliveriesList } from '@/features/orders/components/deliveries-list';
import { IncomingOffers, type DriverOffer } from '@/features/orders/components/incoming-offers';
import { OrderDetail } from '@/features/orders/components/order-detail';

const SESSION_EXPIRED_MESSAGE = 'Your session expired. Please sign in again.';

export default function DriverPage() {
  const [token, setToken] = useState<string | null>(null);
  const [driver, setDriver] = useState<DriverData | null>(null);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
  const [resettingPin, setResettingPin] = useState(false);
  const [offers, setOffers] = useState<DriverOffer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const clearSession = useCallback(async (message: string | null) => {
    await clearToken();
    await clearDriverData();
    setToken(null);
    setDriver(null);
    setOrders([]);
    setOffers([]);
    setSelectedOrder(null);
    setPendingIds(new Set());
    setError(null);
    setSessionMessage(message);
  }, []);

  const handleUnauthorized = useCallback(() => {
    void clearSession(SESSION_EXPIRED_MESSAGE);
  }, [clearSession]);

  // Load persisted auth on mount and reject expired tokens before polling starts.
  useEffect(() => {
    let active = true;
    (async () => {
      const savedToken = await getToken();
      const savedDriver = await getDriverData();
      if (!active) return;

      if (savedToken && isJwtExpired(savedToken)) {
        await clearToken();
        await clearDriverData();
        if (!active) return;
        setSessionMessage(SESSION_EXPIRED_MESSAGE);
      } else if (savedToken && savedDriver) {
        setToken(savedToken);
        setDriver(savedDriver);
      }

      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  // Init offline queue drain while authenticated and tear down listeners on logout/unmount.
  useEffect(() => {
    if (!token || !driver) return;
    return initQueueDrain({
      getDriverId: () => driver.id,
      onUnauthorized: handleUnauthorized,
      onSyncError: ({ message }) => {
        setError(message);
      },
    });
  }, [token, driver, handleUnauthorized]);

  const fetchOrders = useCallback(async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      const data = await apiRequest<{ orders: Order[] }>(`/api/driver/orders?filter=${filter}`, {}, token);
      setOrders(data.orders || []);
    } catch (e: unknown) {
      if (e instanceof ApiHttpError && e.status === 401) {
        handleUnauthorized();
        return;
      }
      console.error('[Driver] Failed to fetch orders:', e);
    } finally {
      setRefreshing(false);
    }
  }, [token, filter, handleUnauthorized]);

  // Offers expire in 90 seconds, so they are fetched on their own faster cadence
  // rather than riding the 20s order poll.
  const fetchOffers = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiRequest<DriverOffer[]>('/api/driver/offers', {}, token);
      setOffers(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      if (e instanceof ApiHttpError && e.status === 401) {
        handleUnauthorized();
        return;
      }
      console.error('[Driver] Failed to fetch offers:', e);
    }
  }, [token, handleUnauthorized]);

  const respondToOffer = useCallback(async (offer: DriverOffer, action: 'accept' | 'decline') => {
    if (!token) return;
    setError(null);
    let unauthorized = false;
    try {
      await apiRequest(`/api/driver/orders/${offer.order_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }, token);
    } catch (e: unknown) {
      if (e instanceof ApiHttpError && e.status === 401) {
        unauthorized = true;
        handleUnauthorized();
        return;
      }
      setError(e instanceof Error ? e.message : `Could not ${action} offer.`);
    } finally {
      if (!unauthorized) {
        setOffers((prev) => prev.filter((o) => o.id !== offer.id));
        await Promise.all([fetchOffers(), fetchOrders()]);
      }
    }
  }, [token, fetchOffers, fetchOrders, handleUnauthorized]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      if (!active) return;
      await fetchOrders();
    })();
    return () => {
      active = false;
    };
  }, [token, fetchOrders]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      if (!active) return;
      await fetchOffers();
    })();
    const OFFER_POLL_MS = 8000;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchOffers();
    }, OFFER_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void fetchOffers(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, fetchOffers]);

  // Poll for new/updated orders through /api/driver/orders (authenticated by driver JWT).
  useEffect(() => {
    if (!token) return;

    const POLL_MS = 20000;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchOrders();
    }, POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible') void fetchOrders();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, fetchOrders]);

  // Subscribe to offline queue mutations instead of polling Preferences every 3 seconds.
  useEffect(() => {
    if (!token || !driver) return;
    let active = true;
    const syncPending = (queue: QueuedAction[]) => {
      if (!active) return;
      setPendingIds(
        new Set(queue.filter((item) => item.driverId === driver.id).map((item) => item.orderId)),
      );
    };
    void readQueue().then(syncPending);
    const unsubscribe = subscribeQueueChanges(syncPending);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [token, driver]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-card">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="size-10 animate-spin text-foreground" aria-hidden />
          <p className="text-base font-semibold text-muted-foreground">Loading…</p>
        </div>
      </div>
    );
  }

  if (!token || !driver) {
    return resettingPin ? (
      <ResetPinScreen onBack={() => setResettingPin(false)} />
    ) : (
      <LoginScreen
        sessionMessage={sessionMessage}
        onLogin={(t, d) => {
          setToken(t);
          setDriver(d);
          setSessionMessage(null);
          setError(null);
        }}
        onForgotPin={() => setResettingPin(true)}
      />
    );
  }

  if (selectedOrder) {
    return (
      <OrderDetail
        orderId={selectedOrder}
        driverId={driver.id}
        token={token}
        isPending={pendingIds.has(selectedOrder)}
        onUnauthorized={handleUnauthorized}
        onBack={() => { setSelectedOrder(null); void fetchOrders(); }}
      />
    );
  }

  return (
    <DeliveriesList
      orders={orders}
      driver={driver}
      pendingIds={pendingIds}
      filter={filter}
      onFilterChange={setFilter}
      onSelect={setSelectedOrder}
      onRefresh={() => {
        setError(null);
        void fetchOrders();
        void fetchOffers();
      }}
      refreshing={refreshing}
      errorSlot={error ? <div className="px-3 pt-3"><ErrorBanner message={error} /></div> : null}
      offersSlot={<IncomingOffers offers={offers} onRespond={respondToOffer} />}
      onLogout={() => {
        void clearSession(null);
      }}
    />
  );
}
