'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Order } from '@repo/shared';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Badge,
  Separator,
  PhoneNumberInput
} from '@repo/ui';
import { getToken, saveToken, saveDriverData, getDriverData, clearToken, clearDriverData, DriverData } from '@/lib/token';
import { initQueueDrain, readQueue } from '@/lib/queue';
import { apiRequest } from '@/lib/api';

/** Whole-rupee formatting, matching the business dashboard. */
function formatPKR(amount: number | string | null | undefined): string {
  const n = typeof amount === 'number' ? amount : Number(amount ?? 0);
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(Number.isNaN(n) ? 0 : n);
}

export default function DriverPage() {
  const [token, setToken] = useState<string | null>(null);
  const [driver, setDriver] = useState<DriverData | null>(null);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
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
      console.log('[Driver] Fetching orders...');
      const data = await apiRequest<{ orders: Order[] }>('/api/driver/orders', {}, token);
      console.log('[Driver] Fetched orders:', data.orders.length);
      setOrders(data.orders || []);
    } catch (e) {
      console.error('[Driver] Failed to fetch orders:', e);
    } finally {
      setRefreshing(false);
    }
  }, [token]);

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
      <div className="flex justify-center items-center min-h-screen">
        <div className="text-center">
          <div className="text-3xl mb-2 animate-bounce">🚗</div>
          <p className="text-muted-foreground text-sm">Loading...</p>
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

// ─── LOGIN ──────────────────────────────────────────────
function LoginScreen({ onLogin }: { onLogin: (token: string, driver: DriverData) => void }) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const data = await apiRequest<{ token: string; driver: DriverData }>(
        '/api/driver/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ phone_number: phone, pin }),
        },
      );

      await saveToken(data.token);
      await saveDriverData(data.driver);
      onLogin(data.token, data.driver);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col justify-center min-h-screen p-6 max-w-md mx-auto">
      <Card className="border-border">
        <CardHeader className="text-center">
          <div className="text-4xl mb-2">🚗</div>
          <CardTitle className="text-xl font-bold">Driver Login</CardTitle>
          <CardDescription>Enter your phone number and PIN to start deliveries</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <div className="bg-destructive/10 text-destructive border border-destructive/20 text-sm p-3 rounded-md">
                {error}
              </div>
            )}

            <PhoneNumberInput
              value={phone}
              onChange={setPhone}
              disabled={submitting}
              className="bg-muted/50 text-foreground"
            />

            <Input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="4-digit PIN"
              value={pin}
              onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              required
              className="bg-muted/50 text-center tracking-widest text-lg font-mono"
            />

            <Button type="submit" disabled={submitting || pin.length < 4} className="w-full mt-2">
              {submitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── DELIVERIES LIST ────────────────────────────────────
function DeliveriesList({
  orders, driver, pendingIds, onSelect, onRefresh, onLogout, refreshing = false,
}: {
  orders: Order[];
  driver: DriverData;
  pendingIds: Set<string>;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onLogout: () => void;
  refreshing?: boolean;
}) {
  return (
    <div className="min-h-screen bg-background pb-12">
      <div className="flex justify-between items-center p-4 border-b border-border sticky top-0 bg-background/95 backdrop-blur z-10">
        <div>
          <h2 className="font-bold text-lg">Hi, {driver.name} 👋</h2>
          <p className="text-muted-foreground text-xs">{orders.length} active {orders.length === 1 ? 'delivery' : 'deliveries'}</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh deliveries"
            className="h-9 px-3"
          >
            <span className={refreshing ? 'inline-block animate-spin' : 'inline-block'}>↻</span>
          </Button>
          <Button variant="destructive" size="sm" onClick={onLogout} className="h-9 px-3">
            Logout
          </Button>
        </div>
      </div>

      {pendingIds.size > 0 && (
        <div className="bg-destructive/10 text-destructive text-center py-2 text-xs font-semibold animate-pulse border-b border-destructive/20">
          ⏳ {pendingIds.size} action{pendingIds.size > 1 ? 's' : ''} pending sync
        </div>
      )}

      <div className="p-4 flex flex-col gap-4">
        {orders.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-5xl mb-4">📦</div>
            <h3 className="font-semibold text-lg mb-1">No active deliveries</h3>
            <p className="text-muted-foreground text-sm">Waiting for new assignments</p>
          </div>
        ) : (
          orders.map(order => (
            <Card
              key={order.id}
              className="cursor-pointer hover:bg-accent/40 active:scale-[0.98] transition border-border"
              onClick={() => onSelect(order.id)}
            >
              <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-bold">
                  Order #{order.order_number || order.id.slice(0, 8)}
                </CardTitle>
                <div className="flex gap-2">
                  {pendingIds.has(order.id) && (
                    <Badge variant="destructive" className="animate-pulse py-0.5 px-2 text-[10px]">
                      Sync pending
                    </Badge>
                  )}
                  <Badge variant="secondary" className="capitalize py-0.5 px-2 text-[10px]">
                    {order.status === 'in_transit' ? 'In Transit' : order.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-4 pt-0 pb-3 text-sm flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <span className="text-muted-foreground">📍</span>
                  <span className="line-clamp-2">{order.dropoff_address}</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground text-xs mt-1">
                  <span>🧑 {order.customer_name}</span>
                </div>
              </CardContent>
              <Separator />
              <CardFooter className="p-3 justify-end gap-3 text-xs text-muted-foreground">
                <span className="truncate max-w-[200px]">
                  {Array.isArray(order.items) && order.items.map((item: { name?: string, quantity?: number }) => `${item.quantity}x ${item.name}`).join(', ')}
                </span>
              </CardFooter>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

// ─── ORDER DETAIL ───────────────────────────────────────
function OrderDetail({
  orderId, token, isPending, onBack,
}: {
  orderId: string;
  token: string;
  isPending: boolean;
  onBack: () => void;
}) {
  const [order, setOrder] = useState<(Order & { jazzcash_number?: string | null }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const data = await apiRequest<Order & { jazzcash_number?: string | null }>(`/api/driver/orders/${orderId}`, {}, token);
        setOrder(data);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load order');
      } finally {
        setLoading(false);
      }
    })();
  }, [orderId, token]);

  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonNote, setReasonNote] = useState('');

  // Reporting a problem is not queued offline: it hands the order back to the
  // business, and doing that from stale state hours later would be worse than
  // failing now.
  const handleReport = async () => {
    if (!order || !reason) return;
    setActing(true);
    setError('');
    try {
      await apiRequest(
        `/api/driver/orders/${order.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            action: 'report_problem',
            reason: reasonNote.trim() ? `${reason} — ${reasonNote.trim()}` : reason,
          }),
        },
        token,
      );
      setReporting(false);
      onBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not report the problem. Check your connection.');
    } finally {
      setActing(false);
    }
  };

  const handleMark = async (status: 'in_transit' | 'delivered', paymentCollected?: boolean) => {
    if (!order) return;
    setActing(true);
    setError('');

    const { submitAction } = await import('@/lib/queue');
    const result = await submitAction({ orderId: order.id, status, paymentCollected }, token);

    if (result.outcome === 'rejected') {
      // The server refused the change, so do NOT show it as applied.
      setError(result.message);
    } else {
      // 'sent', or queued offline and will sync — show it as applied.
      setOrder(prev => prev ? {
        ...prev,
        status,
        ...(paymentCollected === undefined
          ? {}
          : { payment_status: paymentCollected ? 'paid' : 'unpaid' }),
      } : prev);
      setConfirmingDelivery(false);
    }
    setActing(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <p className="text-muted-foreground text-sm">Loading order...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="p-4 flex flex-col gap-4">
        {error && (
          <div className="bg-destructive/10 text-destructive border border-destructive/20 text-sm p-3 rounded-md">
            {error}
          </div>
        )}
        <Button onClick={onBack}>← Back</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-12">
      <div className="flex justify-between items-center p-4 border-b border-border sticky top-0 bg-background/95 backdrop-blur z-10">
        <Button variant="outline" size="sm" onClick={onBack} className="h-9 px-3">
          ← Back
        </Button>
        <div className="flex gap-2">
          {isPending && (
            <Badge variant="destructive" className="animate-pulse">
              Sync pending
            </Badge>
          )}
          <Badge className="capitalize">
            {order.status === 'in_transit' ? 'In Transit' : order.status}
          </Badge>
        </div>
      </div>

      <div className="p-4 flex flex-col gap-4 max-w-md mx-auto">
        {error && (
          <div className="bg-destructive/10 text-destructive border border-destructive/20 text-sm p-3 rounded-md">
            {error}
          </div>
        )}

        <div>
          <h2 className="font-extrabold text-2xl">Order #{order.order_number || order.id.slice(0, 8)}</h2>
          <p className="text-muted-foreground text-xs mt-1">
            Created {new Date(order.created_at).toLocaleString()}
          </p>
        </div>

        {/* Customer Card */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span>👤</span> Customer Details
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-sm font-medium">{order.customer_name}</div>
            <Button
              className="mt-3 w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
              asChild
            >
              <a href={`tel:${order.customer_phone}`}>
                📞 Call {order.customer_phone}
              </a>
            </Button>
          </CardContent>
        </Card>

        {/* Delivery Address Card */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span>📍</span> Delivery Location
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex flex-col gap-3">
            <div className="text-sm">{order.dropoff_address}</div>
            <Button
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              asChild
            >
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.dropoff_address)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                🗺️ Open in Google Maps
              </a>
            </Button>
          </CardContent>
        </Card>

        {/* Items Card */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span>📦</span> Items List
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex flex-col gap-1">
            {Array.isArray(order.items) && order.items.map((item: { name?: string, quantity?: number }, i: number) => (
              <div key={i} className="flex justify-between text-sm py-1.5 border-b border-border/40 last:border-0">
                <span>{item.name}</span>
                <span className="text-muted-foreground font-semibold">×{item.quantity}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Payment — the driver needs to know what to collect before arriving.
            This card used to key off the business's jazzcash_number alone, so a
            cash order displayed JazzCash transfer instructions. */}
        <Card className={order.payment_status === 'paid'
          ? 'border-emerald-500/40 bg-emerald-500/5'
          : 'border-amber-500/40 bg-amber-500/5'}>
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span>💳</span> Payment
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <span className="text-muted-foreground text-sm">Order total</span>
              <span className="text-2xl font-extrabold tabular-nums">
                {formatPKR(order.total_amount)}
              </span>
            </div>

            {order.payment_status === 'paid' ? (
              <div className="text-sm font-semibold text-emerald-600">
                ✅ Already paid — collect nothing.
              </div>
            ) : order.payment_method === 'jazzcash' ? (
              <div className="text-sm">
                <div className="font-semibold text-amber-600">Customer pays by JazzCash.</div>
                {order.jazzcash_number ? (
                  <div className="mt-1">
                    Ask them to send <strong>{formatPKR(order.total_amount)}</strong> to{' '}
                    <strong className="tabular-nums">{order.jazzcash_number}</strong>
                  </div>
                ) : (
                  <div className="mt-1 text-destructive">
                    No JazzCash number is set for this business — call them before collecting.
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm font-semibold text-amber-600">
                💵 Collect {formatPKR(order.total_amount)} in cash on delivery.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="flex flex-col gap-3 mt-4">
          {order.status === 'assigned' && (
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              onClick={() => handleMark('in_transit')}
              disabled={acting}
            >
              {acting ? 'Updating...' : '🚗 Mark Picked Up'}
            </Button>
          )}

          {(order.status === 'assigned' || order.status === 'in_transit') && (
            confirmingDelivery ? (
              <div className="flex flex-col gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
                {order.payment_status === 'paid' ? (
                  <p className="text-sm font-semibold">Already paid — nothing to collect.</p>
                ) : (
                  <p className="text-sm font-semibold">
                    Did you collect {formatPKR(order.total_amount)}
                    {order.payment_method === 'jazzcash' ? ' via JazzCash?' : ' in cash?'}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    disabled={acting}
                    onClick={() => handleMark('delivered', true)}
                  >
                    {acting ? 'Saving...' : 'Yes, collected'}
                  </Button>
                  <Button
                    className="flex-1"
                    variant="outline"
                    disabled={acting}
                    onClick={() => handleMark('delivered', false)}
                  >
                    Not yet
                  </Button>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setConfirmingDelivery(false)} disabled={acting}>
                  Cancel
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Either way the order is marked delivered — this only records whether the money arrived.
                </p>
              </div>
            ) : (
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                onClick={() => setConfirmingDelivery(true)}
                disabled={acting}
              >
                ✅ Mark Delivered
              </Button>
            )
          )}

          {(order.status === 'assigned' || order.status === 'in_transit') && (
            reporting ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <label className="text-xs font-semibold text-muted-foreground">
                  What went wrong?
                </label>
                <div className="flex flex-wrap gap-2">
                  {['Customer unreachable', 'Wrong address', 'Customer refused', 'Cannot deliver today'].map(r => (
                    <Button
                      key={r}
                      type="button"
                      variant={reason === r ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setReason(r)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
                <Input
                  placeholder="Add a detail (optional)"
                  value={reasonNote}
                  onChange={e => setReasonNote(e.target.value)}
                />
                <div className="flex gap-2 mt-1">
                  <Button
                    className="flex-1"
                    variant="destructive"
                    disabled={!reason || acting}
                    onClick={handleReport}
                  >
                    {acting ? 'Sending...' : 'Send back to business'}
                  </Button>
                  <Button variant="outline" onClick={() => { setReporting(false); setReason(''); setReasonNote(''); }}>
                    Cancel
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  The order returns to the business as Pending so they can reassign it.
                </p>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setReporting(true)} disabled={acting}>
                ⚠️ Report a problem
              </Button>
            )
          )}

          {order.status === 'delivered' && (
            <div className="text-center py-6 bg-accent/40 rounded-lg border border-border">
              <div className="text-4xl mb-2">✅</div>
              <p className="font-bold text-sm">Order Delivered</p>
              <p className="text-muted-foreground text-xs mt-1">Customer notified</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
