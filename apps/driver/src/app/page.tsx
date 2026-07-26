'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Order } from '@repo/shared';
import { LoaderCircle } from 'lucide-react';

import { getToken, saveToken, saveDriverData, getDriverData, clearToken, clearDriverData, DriverData } from '@/lib/token';
import { initQueueDrain, readQueue } from '@/lib/queue';
import { apiRequest } from '@/lib/api';

import { LoginScreen } from '@/features/auth/components/login-screen';
import { ResetPinScreen } from '@/features/auth/components/reset-pin-screen';
import { DeliveriesList } from '@/features/orders/components/deliveries-list';
import { IncomingOffers, type DriverOffer } from '@/features/orders/components/incoming-offers';
import { OrderDetail } from '@/features/orders/components/order-detail';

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
  const drainInitRef = useRef(false);

  // Load persisted auth on mount
  useEffect(() => {
    (async () => {
      const t = await getToken();
      const d = await getDriverData();
      if (t && d) {
        setToken(t);
        setDriver(d);
      }
      setLoading(false);
    })();
  }, []);

  // Init queue drain once authenticated
  useEffect(() => {
    if (token && !drainInitRef.current) {
      drainInitRef.current = true;
      initQueueDrain();
    }
  }, [token]);

  // Fetch orders when authenticated
  const [refreshing, setRefreshing] = useState(false);

  const fetchOrders = useCallback(async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      console.log(`[Driver] Fetching ${filter} orders...`);
      const data = await apiRequest<{ orders: Order[] }>(`/api/driver/orders?filter=${filter}`, {}, token);
      console.log(`[Driver] Fetched ${filter} orders:`, data.orders.length);
      setOrders(data.orders || []);
    } catch (e) {
      console.error('[Driver] Failed to fetch orders:', e);
    } finally {
      setRefreshing(false);
    }
  }, [token, filter]);

  // Offers expire in 90 seconds, so they are fetched on their own faster cadence
  // rather than riding the 20s order poll — a driver should not lose a third of
  // the window waiting for the next tick.
  const fetchOffers = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiRequest<DriverOffer[]>('/api/driver/offers', {}, token);
      setOffers(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('[Driver] Failed to fetch offers:', e);
    }
  }, [token]);

  const respondToOffer = useCallback(async (offer: DriverOffer, action: 'accept' | 'decline') => {
    if (!token) return;
    try {
      await apiRequest(`/api/driver/orders/${offer.order_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }, token);
    } catch (e) {
      console.error(`[Driver] Failed to ${action} offer:`, e);
    } finally {
      // Either way the offer is no longer open; accepting also puts the order in
      // the deliveries list, so refresh both.
      setOffers((prev) => prev.filter((o) => o.id !== offer.id));
      await Promise.all([fetchOffers(), fetchOrders()]);
    }
  }, [token, fetchOffers, fetchOrders]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) fetchOrders();
  }, [token, fetchOrders]);

  useEffect(() => {
    if (!token) return;
    void fetchOffers();
    const OFFER_POLL_MS = 8000;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchOffers();
    }, OFFER_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void fetchOffers(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, fetchOffers]);

  // Poll for new/updated orders.
  //
  // This used to be a Supabase Realtime subscription, which could never work:
  // the driver app authenticates with its own PIN-issued JWT, not Supabase
  // Auth, so it holds only the anon key. Every RLS policy on `orders` is
  // TO authenticated, so an anon client reads zero rows — and postgres_changes
  // enforces RLS. The channel connected and then silently never fired.
  //
  // Orders reach the driver through /api/driver/orders, which is service-role
  // backed and authenticates the driver JWT, so polling it works.
  useEffect(() => {
    if (!token) return;

    const POLL_MS = 20000;
    const interval = setInterval(() => {
      // Skip while backgrounded — a phone in a pocket should not keep polling.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchOrders();
    }, POLL_MS);

    // Catch up immediately when the driver returns to the app.
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchOrders();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, fetchOrders]);

  // Refresh pending queue state
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(async () => {
      const q = await readQueue();
      setPendingIds(new Set(q.map(a => a.orderId)));
    }, 3000);
    return () => clearInterval(interval);
  }, [token]);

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
        onLogin={(t, d) => { setToken(t); setDriver(d); }}
        onForgotPin={() => setResettingPin(true)}
      />
    );
  }

  if (selectedOrder) {
    return (
      <OrderDetail
        orderId={selectedOrder}
        token={token}
        isPending={pendingIds.has(selectedOrder)}
        onBack={() => { setSelectedOrder(null); fetchOrders(); }}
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
      onRefresh={() => { fetchOrders(); void fetchOffers(); }}
      refreshing={refreshing}
      offersSlot={<IncomingOffers offers={offers} onRespond={respondToOffer} />}
      onLogout={async () => {
        await clearToken();
        await clearDriverData();
        setToken(null);
        setDriver(null);
        drainInitRef.current = false;
      }}
    />
  );
}
