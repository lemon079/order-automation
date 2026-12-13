/**
 * Format a monetary amount as Pakistani Rupees (whole rupees — PKR is not used
 * with paisa in practice). Non-finite or nullish values fall back to `0`.
 */
export function formatPKR(amount: number | string | null | undefined): string {
  const n = typeof amount === "number" ? amount : Number(amount ?? 0);
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);
}
