import { Button, Card, CardContent, Badge, LocationTrustBadge } from '@repo/ui';
import { RefreshCw, LogOut, CloudUpload, MapPin, ChevronRight, User, Package } from 'lucide-react';
import type { Order } from '@repo/shared';
import { getLocationTrust } from '@repo/shared';
import { DriverData } from '@/lib/token';
import { formatPKR, STATUS_LABEL } from '@/utils/formatters';

export function DeliveriesList({
  orders, driver, pendingIds, filter, onFilterChange, onSelect, onRefresh, onLogout, refreshing = false,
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

      <div className="flex bg-card p-2 border-b-2 border-border gap-2 justify-center">
        <Button
          variant={filter === 'active' ? 'default' : 'outline'}
          onClick={() => onFilterChange('active')}
          className={`flex-1 ${filter === 'active' ? 'bg-foreground text-white' : 'text-muted-foreground'}`}
        >
          Active
        </Button>
        <Button
          variant={filter === 'completed' ? 'default' : 'outline'}
          onClick={() => onFilterChange('completed')}
          className={`flex-1 ${filter === 'completed' ? 'bg-foreground text-white' : 'text-muted-foreground'}`}
        >
          Completed
        </Button>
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
            <h3 className="text-lg font-extrabold text-foreground">
              {filter === 'active' ? 'No active deliveries' : 'No completed deliveries'}
            </h3>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              {filter === 'active' ? 'Waiting for new assignments' : 'Past deliveries will appear here'}
            </p>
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
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-3 text-lg font-semibold leading-snug text-foreground">
                        {order.dropoff_address}
                      </p>
                      <LocationTrustBadge
                        className="mt-1"
                        trust={getLocationTrust({
                          source: order.dropoff_source,
                          precision: order.dropoff_precision,
                          lat: order.dropoff_lat,
                          lng: order.dropoff_lng,
                        })}
                      />
                    </div>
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
