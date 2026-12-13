import { Card, CardContent } from '@repo/ui/components/card';
import { Badge } from '@repo/ui/components/badge';
import { LocationTrustBadge } from '@repo/ui/components/location-trust-badge';
import { RefreshCw, LogOut, CloudUpload, MapPin, User, Package } from 'lucide-react';
import type { Order } from '@repo/shared/schemas';
import { getLocationTrust } from '@repo/shared/geo';
import { DriverData } from '@/lib/token';
import { formatPKR, STATUS_LABEL, PAYMENT_LABEL } from '@/utils/formatters';

/**
 * Per-status visual accent: the coloured left rail on the card and the status
 * pill. Colours follow the shared theme's semantic tokens (green primary =
 * assigned/queued, amber warning = on the road, emerald success = done).
 */
function statusAccent(status: string): { rail: string; pill: string } {
  switch (status) {
    case 'assigned':
      return {
        rail: 'border-l-primary',
        pill: 'border-primary/20 bg-primary/10 text-primary',
      };
    case 'in_transit':
    case 'picked_up':
      return {
        rail: 'border-l-warning-border',
        pill: 'border-warning-border/40 bg-warning-surface text-warning',
      };
    case 'delivered':
      return {
        rail: 'border-l-success-border',
        pill: 'border-success-border/40 bg-success-surface text-success',
      };
    default:
      return {
        rail: 'border-l-border',
        pill: 'border-border bg-muted text-muted-foreground',
      };
  }
}

export function DeliveriesList({
  orders, driver, pendingIds, filter, onFilterChange, onSelect, onRefresh, onLogout, refreshing = false,
  offersSlot, errorSlot,
}: {
  orders: Order[];
  driver: DriverData;
  pendingIds: Set<string>;
  filter: 'active' | 'completed';
  onFilterChange: (f: 'active' | 'completed') => void;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onLogout: () => void;
  refreshing?: boolean;
  /** Incoming dispatch offers, rendered above the list — time-critical, so they
   *  sit under the header where they cannot be scrolled past. */
  offersSlot?: React.ReactNode;
  errorSlot?: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      {/* ── Header ── */}
      <div className="sticky top-0 z-10 border-b border-border/70 bg-card/85 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-bold tracking-tight text-foreground">
              My Deliveries
            </h2>
            {/* Keep the literal "active deliveries" / "completed deliveries"
                wording — tests/driver-app.spec.ts asserts on it. */}
            <p className="truncate text-sm font-medium text-muted-foreground">
              {driver.name} · {orders.length}{' '}
              {filter === 'active' ? 'active' : 'completed'}{' '}
              {orders.length === 1 ? 'delivery' : 'deliveries'}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh deliveries"
              className="flex size-11 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              <RefreshCw className={refreshing ? 'size-5 animate-spin' : 'size-5'} aria-hidden />
            </button>
            <button
              onClick={onLogout}
              aria-label="Log out"
              className="flex size-11 items-center justify-center rounded-xl border border-border bg-card text-destructive shadow-sm transition active:scale-95"
            >
              <LogOut className="size-5" aria-hidden />
            </button>
          </div>
        </div>

        {/* ── Segmented filter (sliding pill) ── */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {(['active', 'completed'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => onFilterChange(tab)}
              className={`rounded-lg py-2 text-sm font-bold capitalize transition ${filter === tab
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground'
                }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {errorSlot}

      {offersSlot}

      {/* ── Offline sync banner ── */}
      {pendingIds.size > 0 && (
        <div className="flex items-center justify-center gap-2 border-b border-warning-border/40 bg-warning-surface px-4 py-2.5 text-sm font-bold text-warning">
          <CloudUpload className="size-5 shrink-0" aria-hidden />
          {pendingIds.size} action{pendingIds.size > 1 ? 's' : ''} pending sync
        </div>
      )}

      {/* ── List ── */}
      <div className="flex flex-col gap-3 p-3 pb-10">
        {orders.length === 0 ? (
          <div className="mt-10 flex flex-col items-center px-6 py-16 text-center animate-in fade-in duration-500">
            <div className="mb-5 flex size-20 items-center justify-center rounded-3xl bg-muted text-4xl">
              📦
            </div>
            <h3 className="text-lg font-bold text-foreground">
              {filter === 'active' ? 'No active deliveries' : 'No completed deliveries'}
            </h3>
            <p className="mt-1.5 text-sm font-medium text-muted-foreground">
              {filter === 'active' ? 'New deliveries will appear here automatically' : 'Past deliveries will appear here'}
            </p>
          </div>
        ) : (
          orders.map((order, i) => {
            const itemsSummary = Array.isArray(order.items)
              ? order.items.map((item: { name?: string, quantity?: number }) => `${item.quantity}x ${item.name}`).join(', ')
              : '';
            const accent = statusAccent(order.status);
            return (
              <Card
                key={order.id}
                role="button"
                tabIndex={0}
                style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                className={`cursor-pointer rounded-2xl border border-border/60 border-l-4 ${accent.rail} bg-card shadow-sm transition duration-200 animate-in fade-in slide-in-from-bottom-2 fill-mode-both hover:shadow-md active:scale-[0.99]`}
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
                        <Badge className="border border-warning-border/40 bg-warning-surface px-2 py-0.5 text-[11px] font-bold text-warning">
                          Sync pending
                        </Badge>
                      )}
                      <Badge className={`border px-2 py-0.5 text-[11px] font-bold capitalize ${accent.pill}`}>
                        {STATUS_LABEL(order.status)}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <p className="line-clamp-3 min-w-0 flex-1 text-base font-semibold leading-snug text-foreground">
                      {order.dropoff_address}
                    </p>
                  </div>

                  {/* Trust on the left, money on the right — the driver's two
                      "can I act on this?" signals on one scannable line. */}
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <LocationTrustBadge
                      trust={getLocationTrust({
                        source: order.dropoff_source,
                        precision: order.dropoff_precision,
                        lat: order.dropoff_lat,
                        lng: order.dropoff_lng,
                      })}
                    />
                    <span
                      className={`text-base font-extrabold tabular-nums ${order.payment_status === 'paid' ? 'text-success' : 'text-foreground'
                        }`}
                    >
                      {order.payment_status === 'paid'
                        ? 'Paid'
                        : `${formatPKR(order.total_amount)} · ${PAYMENT_LABEL(order.payment_method)}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-medium text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <User className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{order.customer_name}</span>
                    </span>
                    {itemsSummary && (
                      <span className="flex min-w-0 items-center gap-1.5 text-xs">
                        <Package className="size-4 shrink-0" aria-hidden />
                        <span className="truncate">{itemsSummary}</span>
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
