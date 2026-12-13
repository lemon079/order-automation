/**
 * The reporting range, derived from the URL rather than component state.
 *
 * This is the pivot the whole refactor turns on. When the range lived in
 * `useState`, only the browser knew it, so only the browser could fetch — which
 * forced the page to be a client component and the data to arrive through an
 * effect. Putting it in the query string means the *server* knows the range on
 * the first request and can await the query directly.
 *
 * It also makes a range shareable and bookmarkable, and gives the back button
 * something sensible to do. Both are free consequences of the same change.
 *
 * No "use client" here on purpose: this module is imported by the server
 * component that fetches and by the client toolbar that changes the range.
 */

import { APP_TIME_ZONE } from "@repo/shared";

export const RANGES = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
] as const;

export type RangeKey = (typeof RANGES)[number]["key"];

export const DEFAULT_RANGE: RangeKey = "30";

/** Narrow an untrusted `?range=` value to one we actually offer. */
export function parseRange(value: string | string[] | undefined): RangeKey {
  const raw = Array.isArray(value) ? value[0] : value;
  return RANGES.some((r) => r.key === raw) ? (raw as RangeKey) : DEFAULT_RANGE;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const karachiDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * `to` is exclusive and set to tomorrow midnight in Asia/Karachi (+05:00),
 * so orders placed today are included consistently regardless of runtime timezone.
 */
export function rangeToDates(key: RangeKey): { from: string; to: string } {
  const todayPkt = karachiDateFormatter.format(new Date());
  const todayMidnightMs = new Date(`${todayPkt}T00:00:00+05:00`).getTime();
  const toMs = todayMidnightMs + DAY_MS;
  const fromMs = toMs - Number(key) * DAY_MS;
  return { from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString() };
}

export const pct = (num: number, den: number) =>
  den === 0 ? 0 : Math.round((num / den) * 100);

export const money = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `Rs ${Number(n).toLocaleString("en-PK")}`;
