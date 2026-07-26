/**
 * One way to render a timestamp.
 *
 * The app had three: `toLocaleString()` in the order timeline and driver
 * details, `format(d, 'MMM d, h:mm a')` on the orders list, and
 * `formatDistanceToNow` on the board cards. The same moment therefore read as
 * "7/26/2026, 6:40:23 PM" in one panel and "Jul 26, 6:40 PM" in the next.
 *
 * `toLocaleString()` was also a hydration hazard: it formats in whatever locale
 * and timezone the *runtime* has, so the server (UTC on Vercel) and the browser
 * (Asia/Karachi) produced different strings for the same order and React warned
 * about the mismatch.
 *
 * Everything here formats in a FIXED locale and timezone, so a given instant
 * renders identically on the server and in the browser — and, more importantly,
 * identically for the owner and the driver looking at the same delivery.
 */

/** The market the app serves. Every displayed time is local to the business. */
export const APP_TIME_ZONE = "Asia/Karachi";

/** Fixed locale so month names and ordering never depend on the runtime. */
const LOCALE = "en-GB";

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Time of day: "6:40 pm".
 * Use inside a timeline where the date is already established by context.
 */
export function formatTime(
  value: string | number | Date | null | undefined,
  fallback = "—",
): string {
  const d = toDate(value);
  if (!d) return fallback;
  return new Intl.DateTimeFormat(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: APP_TIME_ZONE,
  }).format(d);
}

/** Calendar date: "26 Jul 2026". */
export function formatDate(
  value: string | number | Date | null | undefined,
  fallback = "—",
): string {
  const d = toDate(value);
  if (!d) return fallback;
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  }).format(d);
}

/**
 * Full timestamp: "26 Jul 2026, 6:40 pm".
 * The default for anywhere an exact moment matters — audit rows, order details.
 */
export function formatDateTime(
  value: string | number | Date | null | undefined,
  fallback = "—",
): string {
  const d = toDate(value);
  if (!d) return fallback;
  return `${formatDate(d)}, ${formatTime(d)}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Elapsed time in words: "just now", "5 min ago", "2 hours ago", "3 days ago".
 *
 * Deliberately coarse — a dispatcher cares whether an order has been sitting for
 * minutes or hours, not seconds. Past and future are both handled so a clock
 * skew never renders "in -3 minutes".
 *
 * NOTE: the result depends on the current time, so it changes between a server
 * render and hydration. Use it in client components, or alongside
 * {@link formatDateTime}, which is stable.
 */
export function formatRelativeTime(
  value: string | number | Date | null | undefined,
  fallback = "—",
  now: number = Date.now(),
): string {
  const d = toDate(value);
  if (!d) return fallback;

  const diff = now - d.getTime();
  const future = diff < 0;
  const ms = Math.abs(diff);

  const say = (n: number, unit: string) =>
    `${future ? "in " : ""}${n} ${unit}${n === 1 ? "" : "s"}${future ? "" : " ago"}`;

  if (ms < MINUTE) return future ? "in a moment" : "just now";
  if (ms < HOUR) return say(Math.floor(ms / MINUTE), "min");
  if (ms < DAY) return say(Math.floor(ms / HOUR), "hour");
  if (ms < 7 * DAY) return say(Math.floor(ms / DAY), "day");

  // Beyond a week "37 days ago" stops being useful — show the date instead.
  return formatDate(d);
}

/**
 * The standard for timeline / audit rows: the exact moment, plus how long ago
 * it was — "26 Jul 2026, 6:40 pm · 2 hours ago".
 *
 * Both halves earn their place: the absolute time is what you quote to a
 * customer chasing an order, the relative one is what tells you at a glance
 * whether a delivery is stuck.
 */
export function formatTimelineTime(
  value: string | number | Date | null | undefined,
  fallback = "—",
  now: number = Date.now(),
): string {
  const d = toDate(value);
  if (!d) return fallback;
  return `${formatDateTime(d)} · ${formatRelativeTime(d, fallback, now)}`;
}
