/** Whole-rupee formatting, matching the business dashboard. */
export function formatPKR(amount: number | string | null | undefined): string {
  const n = typeof amount === 'number' ? amount : Number(amount ?? 0);
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(Number.isNaN(n) ? 0 : n);
}

export const STATUS_LABEL = (status: string) => (status === 'in_transit' ? 'In Transit' : status);

/** Payment method as shown on the delivery card: "COD" / "JazzCash". */
export const PAYMENT_LABEL = (method: string | null | undefined) =>
  method === 'jazzcash' ? 'JazzCash' : 'COD';
