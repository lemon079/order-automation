'use client';

import { useState } from 'react';
import { Button, LocationTrustBadge } from '@repo/ui';
import { MapPin, Loader2, Check, TriangleAlert } from 'lucide-react';
import { getLocationTrust, type LocationSource } from '@repo/shared';
import { geocodeAddressAction } from '@/app/actions/geocode';

export interface ResolvedLocation {
  lat: number | null;
  lng: number | null;
  place_id: string | null;
  source: LocationSource;
  precision: string | null;
  formatted_address?: string | null;
}

/**
 * Drop-off / pickup location input with a "Verify on map" step.
 *
 * Google Places Autocomplete needs the Maps JS SDK + a browser key, which this
 * deployment does not yet ship. Until then this component gives staff an
 * explicit verify action: it geocodes the typed address server-side and, on a
 * confirmed match, records coordinates + a `manual_pin` source (a human
 * confirmed the point). If staff submit without verifying, the fields stay
 * empty and the API route geocodes on write, falling back to `text_only`.
 *
 * The parent owns the address text (via `value`/`onAddressChange`, typically a
 * react-hook-form–registered textarea) and receives the resolved coordinates
 * through `onResolved` so it can push them into the form.
 */
export function LocationPicker({
  id,
  value,
  onAddressChange,
  onResolved,
  onClear,
  placeholder,
  error,
}: {
  id: string;
  value: string;
  onAddressChange: (address: string) => void;
  onResolved: (loc: ResolvedLocation) => void;
  onClear: () => void;
  placeholder?: string;
  error?: string;
}) {
  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'failed' | 'unavailable'>('idle');
  const [resolvedLabel, setResolvedLabel] = useState<string | null>(null);
  const [resolvedPrecision, setResolvedPrecision] = useState<string | null>(null);

  const verify = async () => {
    const address = value.trim();
    if (!address) return;
    setStatus('verifying');
    try {
      const { configured, result } = await geocodeAddressAction(address);
      if (!configured) {
        setStatus('unavailable');
        return;
      }
      if (!result) {
        setStatus('failed');
        onClear();
        return;
      }
      setResolvedLabel(result.formattedAddress ?? address);
      setResolvedPrecision(result.precision);
      setStatus('verified');
      onResolved({
        lat: result.lat,
        lng: result.lng,
        place_id: result.placeId,
        // A human explicitly confirmed this map match, so treat it as a pin.
        source: 'manual_pin',
        precision: result.precision,
        formatted_address: result.formattedAddress,
      });
    } catch {
      setStatus('failed');
      onClear();
    }
  };

  // Any edit invalidates a prior verification — the coordinates no longer match.
  const handleChange = (v: string) => {
    onAddressChange(v);
    if (status !== 'idle') {
      setStatus('idle');
      setResolvedLabel(null);
      setResolvedPrecision(null);
      onClear();
    }
  };

  return (
    <div className="space-y-2">
      <textarea
        id={id}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        className="w-full min-h-[80px] max-h-[160px] resize-y px-3 py-2 border rounded-md"
        placeholder={placeholder}
      />

      <div className="flex items-center gap-2 flex-wrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={verify}
          disabled={!value.trim() || status === 'verifying'}
        >
          {status === 'verifying'
            ? <Loader2 className="size-4 mr-1.5 animate-spin" />
            : <MapPin className="size-4 mr-1.5" />}
          Verify on map
        </Button>

        {status === 'verified' && (
          <span className="inline-flex items-center gap-1.5 text-xs">
            <LocationTrustBadge
              trust={getLocationTrust({
                source: 'manual_pin',
                precision: resolvedPrecision,
                lat: 0,
                lng: 0,
              })}
            />
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Check className="size-3.5" /> {resolvedLabel}
            </span>
          </span>
        )}

        {status === 'failed' && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700">
            <TriangleAlert className="size-3.5" /> Couldn&apos;t find that address — it will be saved as unverified.
          </span>
        )}

        {status === 'unavailable' && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <TriangleAlert className="size-3.5" /> Map verification isn&apos;t configured — the address will be geocoded on save.
          </span>
        )}
      </div>

      {error && <p className="text-sm text-destructive mt-1">{error}</p>}
    </div>
  );
}
