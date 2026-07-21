'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Order } from '@repo/shared';
import {
  Button,
  Input,
  Card,
  CardContent,
  Badge,
  PhoneNumberInput
} from '@repo/ui';
import {
  RefreshCw,
  LogOut,
  Package,
  MapPin,
  Navigation,
  Phone,
  User,
  ChevronRight,
  ArrowLeft,
  CircleAlert,
  CircleCheckBig,
  TriangleAlert,
  Truck,
  Wallet,
  Banknote,
  Smartphone,
  CloudUpload,
  LoaderCircle,
} from 'lucide-react';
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

/** Small uppercase field label — readable in sunlight, never below 12px. */
function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
      {children}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border-2 border-destructive bg-destructive-surface p-3 text-sm font-semibold text-destructive"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

const STATUS_LABEL = (status: string) => (status === 'in_transit' ? 'In Transit' : status);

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
    <div className="flex min-h-dvh flex-col justify-center bg-card px-5 py-8">
      <div className="mb-8 flex flex-col items-center gap-3">
        <div className="flex size-16 items-center justify-center rounded-2xl bg-foreground">
          <Truck className="size-9 text-white" aria-hidden />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">Driver Sign In</h1>
        <p className="text-center text-sm font-medium text-muted-foreground">
          Enter your phone number and PIN to start deliveries
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {error && <ErrorBanner message={error} />}

        <div className="flex flex-col gap-2">
          <FieldLabel>Phone number</FieldLabel>
          <PhoneNumberInput
            value={phone}
            onChange={setPhone}
            disabled={submitting}
            className="h-14 border-2 border-input bg-card text-lg font-semibold text-foreground"
          />
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel>4-digit PIN</FieldLabel>
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="••••"
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            required
            className="h-14 border-2 border-input bg-card text-center font-mono text-2xl tracking-[0.6em] text-foreground"
          />
        </div>

        <Button
          type="submit"
          disabled={submitting || pin.length < 4}
          className="mt-2 h-14 w-full bg-foreground text-base font-bold text-white hover:bg-foreground/90"
        >
          {submitting ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Signing in…
            </>
          ) : 'Sign In'}
        </Button>
      </form>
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
    <div className="min-h-dvh bg-background">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b-2 border-border bg-card px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-extrabold tracking-tight text-foreground">
            Hi, {driver.name}
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            {orders.length} active {orders.length === 1 ? 'delivery' : 'deliveries'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh deliveries"
            className="size-12 border-2 border-input bg-card p-0 text-foreground"
          >
            <RefreshCw className={refreshing ? 'size-6 animate-spin' : 'size-6'} aria-hidden />
          </Button>
          <Button
            variant="outline"
            onClick={onLogout}
            aria-label="Log out"
            className="size-12 border-2 border-input bg-card p-0 text-destructive"
          >
            <LogOut className="size-6" aria-hidden />
          </Button>
        </div>
      </div>

      {pendingIds.size > 0 && (
        <div className="flex items-center justify-center gap-2 border-b-2 border-warning-border bg-warning-surface px-4 py-2.5 text-sm font-bold text-warning">
          <CloudUpload className="size-5 shrink-0" aria-hidden />
          {pendingIds.size} action{pendingIds.size > 1 ? 's' : ''} pending sync
        </div>
      )}

      <div className="flex flex-col gap-3 p-3 pb-10">
        {orders.length === 0 ? (
          <div className="py-20 text-center">
            <div className="mb-4 text-5xl">📦</div>
            <h3 className="text-lg font-extrabold text-foreground">No active deliveries</h3>
            <p className="mt-1 text-sm font-medium text-muted-foreground">Waiting for new assignments</p>
          </div>
        ) : (
          orders.map(order => {
            const itemsSummary = Array.isArray(order.items)
              ? order.items.map((item: { name?: string, quantity?: number }) => `${item.quantity}x ${item.name}`).join(', ')
              : '';
            return (
              <Card
                key={order.id}
                role="button"
                tabIndex={0}
                className="cursor-pointer rounded-xl border-2 border-border bg-card shadow-sm transition active:scale-[0.99] active:bg-accent"
                onClick={() => onSelect(order.id)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(order.id); } }}
              >
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      #{order.order_number || order.id.slice(0, 8)}
                    </span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {pendingIds.has(order.id) && (
                        <Badge className="border border-warning-border bg-warning-surface px-2 py-1 text-xs font-bold text-warning">
                          Sync pending
                        </Badge>
                      )}
                      <Badge className="border-0 bg-foreground px-2 py-1 text-xs font-bold capitalize text-white">
                        {STATUS_LABEL(order.status)}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 size-6 shrink-0 text-foreground" aria-hidden />
                    <p className="line-clamp-3 text-lg font-semibold leading-snug text-foreground">
                      {order.dropoff_address}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-3 border-t-2 border-border pt-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                        {order.payment_status === 'paid' ? 'Paid' : 'Collect'}
                      </div>
                      <div className="text-2xl font-extrabold tabular-nums text-foreground">
                        {order.payment_status === 'paid' ? '—' : formatPKR(order.total_amount)}
                      </div>
                    </div>
                    <ChevronRight className="mb-1 size-7 shrink-0 text-muted-foreground" aria-hidden />
                  </div>

                  <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                    <User className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{order.customer_name}</span>
                  </div>

                  {itemsSummary && (
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <Package className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{itemsSummary}</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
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
      <div className="flex min-h-dvh items-center justify-center bg-card">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="size-10 animate-spin text-foreground" aria-hidden />
          <p className="text-base font-semibold text-muted-foreground">Loading order…</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex min-h-dvh flex-col gap-4 bg-card p-4">
        {error && <ErrorBanner message={error} />}
        <Button
          onClick={onBack}
          className="h-14 w-full bg-foreground text-base font-bold text-white hover:bg-foreground/90"
        >
          <ArrowLeft className="size-5" aria-hidden /> Back
        </Button>
      </div>
    );
  }

  const isActionable = order.status === 'assigned' || order.status === 'in_transit';

  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b-2 border-border bg-card px-3 py-2.5">
        <Button
          variant="outline"
          onClick={onBack}
          className="h-12 gap-1.5 border-2 border-input bg-card px-3 text-base font-bold text-foreground"
        >
          <ArrowLeft className="size-5" aria-hidden /> Back
        </Button>
        <div className="flex flex-wrap justify-end gap-1.5">
          {isPending && (
            <Badge className="border border-warning-border bg-warning-surface px-2 py-1 text-xs font-bold text-warning">
              Sync pending
            </Badge>
          )}
          <Badge className="border-0 bg-foreground px-2 py-1 text-xs font-bold capitalize text-white">
            {STATUS_LABEL(order.status)}
          </Badge>
        </div>
      </div>

      <div
        className="flex flex-col gap-3 p-3"
        style={{ paddingBottom: isActionable ? 'calc(env(safe-area-inset-bottom) + 15rem)' : '2.5rem' }}
      >
        {error && <ErrorBanner message={error} />}

        {/* ── ADDRESS ── */}
        <Card className="rounded-xl border-2 border-border bg-card shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4">
            <FieldLabel>Deliver to</FieldLabel>
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-1 size-7 shrink-0 text-foreground" aria-hidden />
              <p className="text-xl font-bold leading-snug text-foreground">{order.dropoff_address}</p>
            </div>
            <Button
              className="h-14 w-full bg-primary text-base font-bold text-white hover:bg-primary/90"
              asChild
            >
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.dropoff_address)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation className="size-6" aria-hidden /> Open in Google Maps
              </a>
            </Button>
          </CardContent>
        </Card>

        {/* ── PAYMENT ──
            The driver needs to know what to collect before arriving.
            This card used to key off the business's jazzcash_number alone, so a
            cash order displayed JazzCash transfer instructions. */}
        <Card className={order.payment_status === 'paid'
          ? 'rounded-xl border-2 border-success-border bg-success-surface shadow-sm'
          : 'rounded-xl border-2 border-warning-border bg-warning-surface shadow-sm'}>
          <CardContent className="flex flex-col gap-2 p-4">
            <div className="flex items-center gap-2">
              <Wallet className="size-5 shrink-0 text-foreground" aria-hidden />
              <FieldLabel>
                {order.payment_status === 'paid' ? 'Payment — order total' : 'Collect on delivery'}
              </FieldLabel>
            </div>

            <div className="text-3xl font-extrabold tabular-nums leading-none text-foreground">
              {formatPKR(order.total_amount)}
            </div>

            {order.payment_status === 'paid' ? (
              <div className="flex items-start gap-2 text-base font-bold text-success">
                <CircleCheckBig className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span>Already paid — collect nothing.</span>
              </div>
            ) : order.payment_method === 'jazzcash' ? (
              <div className="text-base text-foreground">
                <div className="flex items-start gap-2 font-bold text-warning">
                  <Smartphone className="mt-0.5 size-5 shrink-0" aria-hidden />
                  <span>Customer pays by JazzCash.</span>
                </div>
                {order.jazzcash_number ? (
                  <div className="mt-1.5 font-medium">
                    Ask them to send <strong className="font-extrabold">{formatPKR(order.total_amount)}</strong> to{' '}
                    <strong className="font-extrabold tabular-nums">{order.jazzcash_number}</strong>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-start gap-2 rounded-lg border-2 border-destructive bg-destructive-surface p-2.5 font-bold text-destructive">
                    <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                    <span>No JazzCash number is set for this business — call them before collecting.</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-2 text-base font-bold text-warning">
                <Banknote className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span>Collect {formatPKR(order.total_amount)} in cash on delivery.</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── CUSTOMER ── */}
        <Card className="rounded-xl border-2 border-border bg-card shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4">
            <FieldLabel>Customer</FieldLabel>
            <div className="flex items-center gap-2.5">
              <User className="size-6 shrink-0 text-foreground" aria-hidden />
              <span className="text-lg font-bold text-foreground">{order.customer_name}</span>
            </div>
            <Button
              className="h-14 w-full bg-foreground text-lg font-bold tabular-nums text-white hover:bg-foreground/90"
              asChild
            >
              <a href={`tel:${order.customer_phone}`}>
                <Phone className="size-6" aria-hidden /> {order.customer_phone}
              </a>
            </Button>
          </CardContent>
        </Card>

        {/* ── ITEMS ── */}
        <Card className="rounded-xl border-2 border-border bg-card shadow-sm">
          <CardContent className="flex flex-col gap-1 p-4">
            <div className="mb-1 flex items-center gap-2">
              <Package className="size-5 shrink-0 text-foreground" aria-hidden />
              <FieldLabel>Items</FieldLabel>
            </div>
            {Array.isArray(order.items) && order.items.map((item: { name?: string, quantity?: number }, i: number) => (
              <div
                key={i}
                className="flex justify-between gap-3 border-b-2 border-border py-2 text-base font-semibold text-foreground last:border-0"
              >
                <span>{item.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">×{item.quantity}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ── META (secondary) ── */}
        <div className="px-1 pt-1 text-sm font-medium text-muted-foreground">
          Order #{order.order_number || order.id.slice(0, 8)} · created{' '}
          {new Date(order.created_at).toLocaleString()}
        </div>

        {order.status === 'delivered' && (
          <div className="flex flex-col items-center gap-1 rounded-xl border-2 border-success-border bg-success-surface px-4 py-6 text-center">
            <CircleCheckBig className="size-10 text-success" aria-hidden />
            <p className="text-lg font-extrabold text-foreground">Order Delivered</p>
            <p className="text-sm font-semibold text-muted-foreground">Customer notified</p>
          </div>
        )}
      </div>

      {/* ── STICKY ACTION BAR (thumb reach) ── */}
      {isActionable && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px] border-t-2 border-border bg-card px-3 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
        >
          {confirmingDelivery ? (
            <div className="flex flex-col gap-2.5">
              {order.payment_status === 'paid' ? (
                <p className="text-base font-bold text-foreground">Already paid — nothing to collect.</p>
              ) : (
                <p className="text-base font-bold text-foreground">
                  Did you collect {formatPKR(order.total_amount)}
                  {order.payment_method === 'jazzcash' ? ' via JazzCash?' : ' in cash?'}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  className="h-14 flex-1 bg-primary text-base font-bold text-white hover:bg-primary/90"
                  disabled={acting}
                  onClick={() => handleMark('delivered', true)}
                >
                  {acting ? 'Saving…' : 'Yes, collected'}
                </Button>
                <Button
                  className="h-14 flex-1 border-2 border-input bg-card text-base font-bold text-foreground"
                  variant="outline"
                  disabled={acting}
                  onClick={() => handleMark('delivered', false)}
                >
                  Not yet
                </Button>
              </div>
              <Button
                variant="ghost"
                className="h-11 text-base font-bold text-muted-foreground"
                onClick={() => setConfirmingDelivery(false)}
                disabled={acting}
              >
                Cancel
              </Button>
              <p className="text-xs font-medium text-muted-foreground">
                Either way the order is marked delivered — this only records whether the money arrived.
              </p>
            </div>
          ) : reporting ? (
            <div className="flex max-h-[70dvh] flex-col gap-2.5 overflow-y-auto">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                What went wrong?
              </label>
              <div className="flex flex-wrap gap-2">
                {['Customer unreachable', 'Wrong address', 'Customer refused', 'Cannot deliver today'].map(r => (
                  <Button
                    key={r}
                    type="button"
                    variant={reason === r ? 'default' : 'outline'}
                    onClick={() => setReason(r)}
                    className={reason === r
                      ? 'h-11 bg-foreground text-sm font-bold text-white hover:bg-foreground/90'
                      : 'h-11 border-2 border-input bg-card text-sm font-bold text-foreground'}
                  >
                    {r}
                  </Button>
                ))}
              </div>
              <Input
                placeholder="Add a detail (optional)"
                value={reasonNote}
                onChange={e => setReasonNote(e.target.value)}
                className="h-12 border-2 border-input bg-card text-base text-foreground"
              />
              <div className="flex gap-2">
                <Button
                  className="h-14 flex-1 bg-destructive text-base font-bold text-white hover:bg-destructive/90"
                  variant="destructive"
                  disabled={!reason || acting}
                  onClick={handleReport}
                >
                  {acting ? 'Sending…' : 'Send back to business'}
                </Button>
                <Button
                  variant="outline"
                  className="h-14 border-2 border-input bg-card px-5 text-base font-bold text-foreground"
                  onClick={() => { setReporting(false); setReason(''); setReasonNote(''); }}
                >
                  Cancel
                </Button>
              </div>
              <p className="text-xs font-medium text-muted-foreground">
                The order returns to the business as Pending so they can reassign it.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {order.status === 'assigned' && (
                <Button
                  className="h-14 w-full bg-warning text-base font-bold text-white hover:bg-warning/90"
                  onClick={() => handleMark('in_transit')}
                  disabled={acting}
                >
                  <Truck className="size-6" aria-hidden />
                  {acting ? 'Updating…' : 'Mark Picked Up'}
                </Button>
              )}

              <Button
                className="h-14 w-full bg-primary text-base font-bold text-white hover:bg-primary/90"
                onClick={() => setConfirmingDelivery(true)}
                disabled={acting}
              >
                <CircleCheckBig className="size-6" aria-hidden /> Mark Delivered
              </Button>

              <Button
                variant="outline"
                className="h-12 w-full border-2 border-input bg-card text-base font-bold text-foreground"
                onClick={() => setReporting(true)}
                disabled={acting}
              >
                <TriangleAlert className="size-5" aria-hidden /> Report a problem
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
