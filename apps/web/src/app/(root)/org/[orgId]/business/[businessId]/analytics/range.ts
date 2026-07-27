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

/**
 * `to` is exclusive and set to tomorrow midnight, so orders placed today are
 * included rather than dropped for being in the future relative to "now".
 */
export function rangeToDates(key: RangeKey): { from: string; to: string } {
  const to = new Date();
  to.setHours(0, 0, 0, 0);
  to.setDate(to.getDate() + 1);
  const from = new Date(to);
  from.setDate(from.getDate() - Number(key));
  return { from: from.toISOString(), to: to.toISOString() };
}

export const pct = (num: number, den: number) =>
  den === 0 ? 0 : Math.round((num / den) * 100);

export const money = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `Rs ${Number(n).toLocaleString("en-PK")}`;
