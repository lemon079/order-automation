'use client';

/**
 * Drop-off / pickup address input.
 *
 * Staff type the address as free text; for WhatsApp orders, the customer's
 * shared location pin is used for delivery navigation when available.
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
