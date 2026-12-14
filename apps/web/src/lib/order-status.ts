import { OrderStatus } from "@repo/shared";

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: "bg-warning-surface text-warning border border-warning-border",
  confirmed: "bg-info-surface text-info border border-info-border",
  assigned: "bg-primary/10 text-primary border border-primary/25",
  picked_up: "bg-primary/10 text-primary border border-primary/25",
  in_transit: "bg-info-surface text-info border border-info-border",
  delivered: "bg-success-surface text-success border border-success-border",
  cancelled: "bg-destructive-surface text-destructive border border-destructive-border",
  needs_attention: "bg-warning-surface text-warning border border-warning-border",
};

const FALLBACK_COLOR = "bg-muted text-muted-foreground border border-border";

export function getStatusColorClasses(status: OrderStatus | string): string {
  const normalized = status.toLowerCase();
  if (normalized in STATUS_COLORS) {
    return STATUS_COLORS[normalized as OrderStatus];
  }
  return FALLBACK_COLOR;
}
