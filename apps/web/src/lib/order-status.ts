import { OrderStatus } from "@repo/shared";

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400",
  confirmed: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400",
  assigned: "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400",
  picked_up: "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400",
  in_transit: "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400",
  delivered: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400",
  cancelled: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400",
  needs_attention: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-400",
};

const FALLBACK_COLOR =
  "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400";

/**
 * Returns Tailwind classes for the given order status.
 * Exhaustively aligned with the `OrderStatus` union.
 */
export function getStatusColorClasses(status: OrderStatus | string): string {
  const normalized = status.toLowerCase();
  if (normalized in STATUS_COLORS) {
    return STATUS_COLORS[normalized as OrderStatus];
  }
  return FALLBACK_COLOR;
}
