'use client';

import type { LocationSource } from '@repo/shared';

export interface ResolvedLocation {
  lat: number | null;
  lng: number | null;
  place_id: string | null;
  source: LocationSource;
  precision: string | null;
  formatted_address?: string | null;
}

/**
 * Drop-off / pickup address input.
 *
 * Google Maps geocoding / Places is intentionally not used here — the delivery
 * point comes from the customer's shared WhatsApp location. Staff just type the
 * address as free text; it is stored as-is (text-only) and the driver navigates
 * using the customer's shared pin when available.
 *
 * `onResolved` / `onClear` are kept in the props so the parent form's wiring is
 * unchanged, but this component no longer resolves coordinates itself.
 */
export function LocationPicker({
  id,
  value,
  onAddressChange,
  placeholder,
  error,
}: {
  id: string;
  value: string;
  onAddressChange: (address: string) => void;
  onResolved?: (loc: ResolvedLocation) => void;
  onClear?: () => void;
  placeholder?: string;
  error?: string;
}) {
  return (
    <div className="space-y-2">
      <textarea
        id={id}
        value={value}
        onChange={(e) => onAddressChange(e.target.value)}
        className="w-full min-h-[80px] max-h-[160px] resize-y px-3 py-2 border rounded-md"
        placeholder={placeholder}
      />
      <p className="text-xs text-muted-foreground">
        For WhatsApp orders, the customer&apos;s shared location is used for delivery.
      </p>
      {error && <p className="text-sm text-destructive mt-1">{error}</p>}
    </div>
  );
}
