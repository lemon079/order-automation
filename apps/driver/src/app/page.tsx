'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Order } from '@repo/shared';
import { LoaderCircle } from 'lucide-react';

import { getToken, saveToken, saveDriverData, getDriverData, clearToken, clearDriverData, DriverData } from '@/lib/token';
import { initQueueDrain, readQueue } from '@/lib/queue';
import { apiRequest } from '@/lib/api';

import { LoginScreen } from '@/features/auth/components/login-screen';
import { DeliveriesList } from '@/features/orders/components/deliveries-list';
import { OrderDetail } from '@/features/orders/components/order-detail';

export default function DriverPage() {
  const [token, setToken] = useState<string | null>(null);
  const [driver, setDriver] = useState<DriverData | null>(null);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) fetchOrders();
  }, [token, fetchOrders]);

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
    return <LoginScreen onLogin={(t, d) => { setToken(t); setDriver(d); }} />;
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
      onRefresh={fetchOrders}
      refreshing={refreshing}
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
