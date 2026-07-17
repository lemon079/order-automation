import { OrderStatus } from "@repo/shared";

/**
 * Returns Tailwind classes for the given order status.
 * Supports light and dark modes per design spec.
 */
export function getStatusColorClasses(status: OrderStatus | string): string {
  switch (status.toLowerCase()) {
    case "pending":
      return "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400";
    case "confirmed":
    case "preparing":
    case "processing":
      return "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400";
    case "assigned":
    case "out for delivery":
    case "picked_up":
    case "in_transit":
      return "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400";
    case "delivered":
    case "completed":
      return "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400";
    case "cancelled":
    case "failed":
      return "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400";
    case "new":
    case "draft":
    default:
      return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400";
  }
}
