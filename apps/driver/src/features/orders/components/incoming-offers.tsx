import { useEffect, useRef, useState } from 'react';
import { Button } from '@repo/ui/components/button';
import { MapPin, LoaderCircle, Check, X, Timer } from 'lucide-react';
import { formatPKR } from '@/utils/formatters';

/**
 * Incoming dispatch offers.
 *
 * An order is OFFERED to the least-loaded driver rather than assigned outright:
 * it stays `pending` until someone accepts here. Declining — or letting the
 * 90-second window lapse — cascades it to the next driver, so this screen is the
 * only place a driver can complete that loop.
 */
export interface DriverOffer {
  id: string;
  order_id: string;
  rank: number;
  offered_at: string;
  expires_at: string;
  orders: {
    id: string;
    order_number: number;
    customer_name: string | null;
    dropoff_address: string | null;
    total_amount: number | string | null;
    special_instructions: string | null;
  } | null;
}

/** Seconds left, floored at 0. */
function secondsLeft(expiresAt: string): number {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

function Countdown({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [left, setLeft] = useState(() => secondsLeft(expiresAt));
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const id = setInterval(() => {
      const next = secondsLeft(expiresAt);
      setLeft(next);
      // Drop it from the list the moment it lapses rather than leaving a dead
      // card the driver can still tap.
      if (next === 0) onExpireRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const urgent = left <= 20;
  return (
    <span
      className={`flex items-center gap-1 text-sm font-bold tabular-nums ${
        urgent ? 'text-destructive' : 'text-muted-foreground'
      }`}
    >
      <Timer className="size-4" aria-hidden />
      {left}s
    </span>
  );
}

export function IncomingOffers({
  offers,
  onRespond,
}: {
  offers: DriverOffer[];
  /** Resolves once the server has recorded the response. */
  onRespond: (offer: DriverOffer, action: 'accept' | 'decline') => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  // Locally hidden once expired, so a lapsed offer disappears without waiting
  // for the next poll.
  const [expired, setExpired] = useState<Set<string>>(new Set());

  const live = offers.filter((o) => !expired.has(o.id) && secondsLeft(o.expires_at) > 0);
  if (live.length === 0) return null;

  const respond = async (offer: DriverOffer, action: 'accept' | 'decline') => {
    setBusyId(offer.id);
    try {
      await onRespond(offer, action);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="border-b border-border/70 bg-primary/5 px-3 py-3">
      <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-primary">
        New {live.length === 1 ? 'delivery offer' : 'delivery offers'}
      </h3>

      <div className="flex flex-col gap-3">
        {live.map((offer) => {
          const order = offer.orders;
          const busy = busyId === offer.id;
          return (
            <div
              key={offer.id}
              className="rounded-2xl border-2 border-primary/40 bg-card p-4 shadow-md animate-in fade-in slide-in-from-top-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  #{order?.order_number ?? '—'}
                </span>
                <Countdown
                  expiresAt={offer.expires_at}
                  onExpire={() => setExpired((prev) => new Set(prev).add(offer.id))}
                />
              </div>

              <div className="mt-2 flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <p className="line-clamp-3 min-w-0 flex-1 text-base font-semibold leading-snug text-foreground">
                  {order?.dropoff_address ?? 'Address not provided'}
                </p>
              </div>

              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="truncate text-sm font-medium text-muted-foreground">
                  {order?.customer_name ?? 'Customer'}
                </span>
                <span className="text-base font-extrabold tabular-nums text-foreground">
                  {formatPKR(order?.total_amount ?? 0)}
                </span>
              </div>

              {order?.special_instructions && (
                <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                  {order.special_instructions}
                </p>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  onClick={() => respond(offer, 'decline')}
                  disabled={busy}
                  variant="outline"
                  className="h-12 rounded-xl border-border text-base font-bold text-muted-foreground active:scale-[0.98]"
                >
                  {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : (
                    <><X className="size-5" aria-hidden /> Decline</>
                  )}
                </Button>
                <Button
                  onClick={() => respond(offer, 'accept')}
                  disabled={busy}
                  className="h-12 rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 active:scale-[0.98]"
                >
                  {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : (
                    <><Check className="size-5" aria-hidden /> Accept</>
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
