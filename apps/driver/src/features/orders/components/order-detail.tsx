import { useState, useEffect } from 'react';
import { Button } from '@repo/ui/components/button';
import { Input } from '@repo/ui/components/input';
import { Card, CardContent } from '@repo/ui/components/card';
import { Badge } from '@repo/ui/components/badge';
import { LocationTrustBadge } from '@repo/ui/components/location-trust-badge';
import { MapPin, Navigation, Wallet, CircleCheckBig, Smartphone, TriangleAlert, Banknote, User, Phone, Package, ArrowLeft, LoaderCircle, Truck } from 'lucide-react';
import type { Order } from '@repo/shared/schemas';
import { getNavigationUrl, getLocationTrust } from '@repo/shared/geo';
import { normalizePhone, formatPhoneForDisplay } from '@repo/shared/phone';
import { ApiHttpError, apiRequest } from '@/lib/api';
import { submitAction } from '@/lib/queue';
import { formatPKR, STATUS_LABEL } from '@/utils/formatters';
import { ErrorBanner } from '@/components/ui/error-banner';
import { FieldLabel } from '@/components/ui/field-label';

/**
 * Why the delivery failed. The code — not the label — decides what happens to
 * the order: only a driver-side problem is worth handing to another driver.
 * See REPORT_REASONS in the driver orders API.
 */
const REPORT_REASONS = [
  { code: 'customer_unreachable', label: 'Customer unreachable' },
  { code: 'wrong_address', label: 'Wrong address' },
  { code: 'customer_refused', label: 'Customer refused' },
  { code: 'driver_unavailable', label: 'Cannot deliver today' },
] as const;

/** Status pill colours, matching the delivery list's semantic accents. */
function statusPillClass(status: string): string {
  switch (status) {
    case 'assigned':
      return 'border-primary/20 bg-primary/10 text-primary';
    case 'in_transit':
    case 'picked_up':
      return 'border-warning-border/40 bg-warning-surface text-warning';
    case 'delivered':
      return 'border-success-border/40 bg-success-surface text-success';
    default:
      return 'border-border bg-muted text-muted-foreground';
  }
}

export function OrderDetail({
  orderId, driverId, token, isPending, onBack, onUnauthorized,
}: {
  orderId: string;
  driverId: string;
  token: string;
  isPending: boolean;
  onBack: () => void;
  onUnauthorized?: () => void;
}) {
  const [order, setOrder] = useState<(Order & { jazzcash_number?: string | null }) | null>(null);
  const [loadedOrderId, setLoadedOrderId] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');

  const loading = loadedOrderId !== orderId;

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      try {
        const data = await apiRequest<Order & { jazzcash_number?: string | null }>(
          `/api/driver/orders/${orderId}`,
          { signal: controller.signal },
          token,
        );
        if (!controller.signal.aborted) {
          setOrder(data);
          setError('');
        }
      } catch (e: unknown) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiHttpError && e.status === 401) {
          onUnauthorized?.();
          return;
        }
        setError(e instanceof Error ? e.message : 'Failed to load order');
      } finally {
        if (!controller.signal.aborted) {
          setLoadedOrderId(orderId);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [orderId, token, onUnauthorized]);

  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonCode, setReasonCode] = useState('');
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
            reason_code: reasonCode,
            reason: reasonNote.trim() ? `${reason} — ${reasonNote.trim()}` : reason,
          }),
        },
        token,
      );
      setReporting(false);
      onBack();
    } catch (e: unknown) {
      if (e instanceof ApiHttpError && e.status === 401) {
        onUnauthorized?.();
        return;
      }
      setError(e instanceof Error ? e.message : 'Could not report the problem. Check your connection.');
    } finally {
      setActing(false);
    }
  };

  const handleMark = async (status: 'in_transit' | 'delivered', paymentCollected?: boolean) => {
    if (!order) return;
    setActing(true);
    setError('');

    const result = await submitAction({ driverId, orderId: order.id, status, paymentCollected }, token);

    if (result.outcome === 'unauthorized') {
      setActing(false);
      onUnauthorized?.();
      return;
    }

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
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="size-10 animate-spin text-primary" aria-hidden />
          <p className="text-base font-semibold text-muted-foreground">Loading order…</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex min-h-dvh flex-col gap-4 bg-background p-4">
        {error && <ErrorBanner message={error} />}
        <Button
          onClick={onBack}
          className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98] hover:bg-primary/90"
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
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border/70 bg-card/85 px-3 py-2.5 backdrop-blur-md">
        <button
          onClick={onBack}
          className="flex h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-base font-bold text-foreground shadow-sm transition active:scale-95"
        >
          <ArrowLeft className="size-5" aria-hidden /> Back
        </button>
        <div className="flex flex-wrap justify-end gap-1.5">
          {isPending && (
            <Badge className="border border-warning-border/40 bg-warning-surface px-2 py-1 text-xs font-bold text-warning">
              Sync pending
            </Badge>
          )}
          <Badge className={`border px-2.5 py-1 text-xs font-bold capitalize ${statusPillClass(order.status)}`}>
            {STATUS_LABEL(order.status)}
          </Badge>
        </div>
      </div>

      <div
        className="flex flex-col gap-3 p-3 animate-in fade-in duration-300"
        style={{ paddingBottom: isActionable ? 'calc(env(safe-area-inset-bottom) + 15rem)' : '2.5rem' }}
      >
        {error && <ErrorBanner message={error} />}

        {/* ── ADDRESS ── */}
        <Card className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel>Deliver to</FieldLabel>
              <LocationTrustBadge
                trust={getLocationTrust({
                  source: order.dropoff_source,
                  precision: order.dropoff_precision,
                  lat: order.dropoff_lat,
                  lng: order.dropoff_lng,
                })}
              />
            </div>
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                <MapPin className="size-5 text-primary" aria-hidden />
              </div>
              <p className="text-xl font-bold leading-snug text-foreground">{order.dropoff_address}</p>
            </div>
            {(() => {
              const navUrl = getNavigationUrl(order);
              return navUrl ? (
                <Button
                  className="mt-1 h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98] hover:bg-primary/90"
                  asChild
                >
                  <a href={navUrl} target="_blank" rel="noopener noreferrer">
                    <Navigation className="size-6" aria-hidden /> Open in Google Maps
                  </a>
                </Button>
              ) : null;
            })()}
          </CardContent>
        </Card>

        {/* ── PAYMENT ──
            The driver needs to know what to collect before arriving.
            This card used to key off the business's jazzcash_number alone, so a
            cash order displayed JazzCash transfer instructions. */}
        <Card className={order.payment_status === 'paid'
          ? 'rounded-2xl border border-success-border/50 bg-success-surface shadow-sm'
          : 'rounded-2xl border border-warning-border/50 bg-warning-surface shadow-sm'}>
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
                    Jazzcash:{" "}
                    <strong className="font-extrabold tabular-nums">
                      {formatPhoneForDisplay(order.jazzcash_number, '—')}
                    </strong>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-surface p-2.5 font-bold text-destructive">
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
        <Card className="rounded-2xl border border-border/60 bg-card shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4">
            <FieldLabel>Customer</FieldLabel>
            <div className="flex items-center gap-2.5">
              <User className="size-6 shrink-0 text-muted-foreground" aria-hidden />
              <span className="text-lg font-bold text-foreground">{order.customer_name}</span>
            </div>
            {(() => {
              const customerPhoneHref = normalizePhone(order.customer_phone);
              const customerPhoneDisplay = formatPhoneForDisplay(order.customer_phone, '—');
              if (!customerPhoneHref) return null;
              return (
                <Button
                  variant="outline"
                  className="h-14 w-full rounded-xl border border-border bg-card text-lg font-bold tabular-nums text-foreground shadow-sm transition active:scale-[0.98] hover:bg-accent"
                  asChild
                >
                  <a href={`tel:${customerPhoneHref}`}>
                    <Phone className="size-6 text-primary" aria-hidden />{' '}
                    <span className="tabular-nums">{customerPhoneDisplay}</span>
                  </a>
                </Button>
              );
            })()}
          </CardContent>
        </Card>

        {/* ── ITEMS ── */}
        <Card className="rounded-2xl border border-border/60 bg-card shadow-sm">
          <CardContent className="flex flex-col gap-1 p-4">
            <div className="mb-1 flex items-center gap-2">
              <Package className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <FieldLabel>Items</FieldLabel>
            </div>
            {Array.isArray(order.items) && order.items.map((item: { name?: string, quantity?: number }, i: number) => (
              <div
                key={i}
                className="flex justify-between gap-3 border-b border-border/70 py-2.5 text-base font-semibold text-foreground last:border-0"
              >
                <span>{item.name}</span>
                <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm font-bold tabular-nums text-muted-foreground">×{item.quantity}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {order.status === 'delivered' && (
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-success-border/50 bg-success-surface px-4 py-7 text-center shadow-sm animate-in fade-in zoom-in-95 duration-300">
            <div className="mb-1 flex size-14 items-center justify-center rounded-full bg-success/10">
              <CircleCheckBig className="size-8 text-success" aria-hidden />
            </div>
            <p className="text-lg font-extrabold text-foreground">Order Delivered</p>
            <p className="text-sm font-semibold text-muted-foreground">Customer notified</p>
          </div>
        )}
      </div>

      {/* ── STICKY ACTION BAR (thumb reach) ── */}
      {isActionable && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px] rounded-t-3xl border border-b-0 border-border/70 bg-card/95 px-3 pt-3.5 shadow-[0_-8px_28px_rgba(15,23,42,0.10)] backdrop-blur-md"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
        >
          {/* Grab handle for the sheet-like feel. */}
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border" aria-hidden />

          {confirmingDelivery ? (
            <div className="flex flex-col gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200">
              {order.payment_status === 'paid' ? (
                <>
                  <p className="text-base font-bold text-foreground">Already paid — nothing to collect.</p>
                  <Button
                    className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98] hover:bg-primary/90"
                    disabled={acting}
                    onClick={() => handleMark('delivered')}
                  >
                    {acting ? 'Saving…' : 'Confirm Delivery'}
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-base font-bold text-foreground">
                    Did you collect {formatPKR(order.total_amount)}
                    {order.payment_method === 'jazzcash' ? ' via JazzCash?' : ' in cash?'}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      className="h-14 flex-1 rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98] hover:bg-primary/90"
                      disabled={acting}
                      onClick={() => handleMark('delivered', true)}
                    >
                      {acting ? 'Saving…' : 'Yes, collected'}
                    </Button>
                    <Button
                      className="h-14 flex-1 rounded-xl border border-border bg-card text-base font-bold text-foreground transition active:scale-[0.98] hover:bg-accent"
                      variant="outline"
                      disabled={acting}
                      onClick={() => handleMark('delivered', false)}
                    >
                      Not yet
                    </Button>
                  </div>
                </>
              )}
              <Button
                variant="ghost"
                className="h-11 rounded-xl text-base font-bold text-muted-foreground"
                onClick={() => setConfirmingDelivery(false)}
                disabled={acting}
              >
                Cancel
              </Button>
              {order.payment_status !== 'paid' && (
                <p className="text-xs font-medium text-muted-foreground">
                  Either way the order is marked delivered — this only records whether the money arrived.
                </p>
              )}
            </div>
          ) : reporting ? (
            <div className="flex max-h-[70dvh] flex-col gap-2.5 overflow-y-auto animate-in fade-in slide-in-from-bottom-2 duration-200">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                What went wrong?
              </label>
              <div className="flex flex-wrap gap-2">
                {REPORT_REASONS.map(({ code, label: r }) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setReason(r); setReasonCode(code); }}
                    className={`h-11 rounded-full px-4 text-sm font-bold transition active:scale-95 ${reason === r
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'border border-border bg-card text-foreground'
                      }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <Input
                placeholder="Add a detail (optional)"
                value={reasonNote}
                onChange={e => setReasonNote(e.target.value)}
                className="h-12 rounded-xl border border-input bg-card text-base text-foreground transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
              />
              <div className="flex gap-2">
                <Button
                  className="h-14 flex-1 rounded-xl bg-destructive text-base font-bold text-white shadow-lg shadow-destructive/20 transition active:scale-[0.98] hover:bg-destructive/90"
                  variant="destructive"
                  disabled={!reason || acting}
                  onClick={handleReport}
                >
                  {acting ? 'Sending…' : 'Send back to business'}
                </Button>
                <Button
                  variant="outline"
                  className="h-14 rounded-xl border border-border bg-card px-5 text-base font-bold text-foreground transition active:scale-[0.98] hover:bg-accent"
                  onClick={() => { setReporting(false); setReason(''); setReasonCode(''); setReasonNote(''); }}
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
                  className="h-14 w-full rounded-xl bg-warning text-base font-bold text-white shadow-lg shadow-warning/20 transition active:scale-[0.98] hover:bg-warning/90"
                  // Note: 'picked_up' is a deprecated legacy status. We use 'in_transit' as the modern equivalent for this action.
                  onClick={() => handleMark('in_transit')}
                  disabled={acting}
                >
                  <Truck className="size-6" aria-hidden />
                  {acting ? 'Updating…' : 'Mark Picked Up'}
                </Button>
              )}

              {/* Only once the goods are actually in hand. Offering this on an
                  `assigned` order let a driver close a delivery they had never
                  picked up, skipping in_transit entirely. */}
              {order.status === 'in_transit' && (
                <Button
                  className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98] hover:bg-primary/90"
                  onClick={() => setConfirmingDelivery(true)}
                  disabled={acting}
                >
                  <CircleCheckBig className="size-6" aria-hidden /> Mark Delivered
                </Button>
              )}

              <Button
                variant="outline"
                className="h-12 w-full rounded-xl border border-border bg-card text-base font-bold text-foreground transition active:scale-[0.98] hover:bg-accent"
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
