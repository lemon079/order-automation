import { MapPin, MapPinOff } from "lucide-react";

import { cn } from "../lib/utils";

/**
 * Small, unobtrusive indicator of whether an order's delivery location has been
 * map-verified. Purely presentational — the caller computes `trust` via
 * `getLocationTrust()` from @repo/shared so this component stays dependency-free
 * and usable from both the dashboard and the driver app.
 */
export function LocationTrustBadge({
  trust,
  label,
  className,
  showLabel = true,
}: {
  trust: "verified" | "unverified";
  /** Optional tooltip/aria description (e.g. describeLocationSource(...)). */
  label?: string;
  className?: string;
  showLabel?: boolean;
}) {
  const verified = trust === "verified";
  const Icon = verified ? MapPin : MapPinOff;
  const text = verified ? "Verified" : "Unverified";

  return (
    <span
      data-slot="location-trust-badge"
      title={label ?? text}
      aria-label={label ?? `Location ${text.toLowerCase()}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap",
        verified
          ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
        className,
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      {showLabel && <span>{text}</span>}
    </span>
  );
}
