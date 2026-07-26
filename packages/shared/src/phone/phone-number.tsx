"use client";

import * as React from "react";
import { formatPhoneForDisplay, normalizePhone } from "./index";

/**
 * Renders a stored E.164 number the way a human reads it, and — when asked to
 * link it — puts the UNFORMATTED number in the `tel:` href.
 *
 * That split is the entire reason this component exists. Formatting a number
 * and then dropping the same string into `href={\`tel:${…}\`}` is an easy and
 * silent mistake: the label looks right while the link dials something the
 * handset may not parse. Here the two can never diverge.
 *
 *   <PhoneNumber value={order.customer_phone} />           → 0300 1234567
 *   <PhoneNumber value={driver.phone_number} link />       → tel:+923001234567
 *   <PhoneNumber value={null} fallback="Not provided" />   → Not provided
 */
export function PhoneNumber({
  value,
  link = false,
  fallback = "—",
  className,
}: {
  /** The stored number, normally E.164. National input is tolerated. */
  value: string | null | undefined;
  /** Wrap in a `tel:` link. Only rendered when the number actually parses. */
  link?: boolean;
  /** Shown when there is no usable number. */
  fallback?: string;
  className?: string;
}) {
  const e164 = normalizePhone(value);
  const display = formatPhoneForDisplay(value, fallback);

  // Nothing dialable — render the fallback as plain text, never as a dead link.
  if (!e164) {
    return <span className={className}>{display}</span>;
  }

  if (!link) {
    // tabular-nums keeps digits from shifting between values in a list.
    return <span className={`tabular-nums ${className ?? ""}`}>{display}</span>;
  }

  return (
    <a href={`tel:${e164}`} className={`tabular-nums ${className ?? ""}`}>
      {display}
    </a>
  );
}
