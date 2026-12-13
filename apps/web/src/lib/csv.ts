/**
 * CSV serialisation for the analytics export.
 *
 * Lives here rather than inline in the component so the escaping has tests.
 * Quoting bugs in CSV are silent: an unescaped comma in a delivery address does
 * not throw, it shifts every later column by one and the file still opens.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/** RFC 4180 + formula-injection neutralization: wrap every field, double quotes. */
function escapeField(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const raw = String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Build a CSV document from uniform objects. Column order follows the keys of
 * the first row, so callers control it by shaping the row objects.
 *
 * Returns an empty string for an empty input — the caller decides whether that
 * is an error worth surfacing.
 */
export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  headers?: (keyof T & string)[],
): string {
  if (rows.length === 0) return "";
  const cols = headers ?? (Object.keys(rows[0]) as (keyof T & string)[]);

  // CRLF: Excel treats a bare LF as one long line on some Windows versions.
  return [
    cols.map(escapeField).join(","),
    ...rows.map((row) => cols.map((c) => escapeField(row[c])).join(",")),
  ].join("\r\n");
}

/**
 * Trigger a browser download of `content` as `filename`.
 *
 * The anchor is attached before clicking (Firefox ignores a detached one) and
 * the object URL is revoked on a delay — revoking it synchronously after
 * `click()` races the download and can cancel it outright.
 *
 * The BOM is what makes Excel read the file as UTF-8; without it a customer
 * name with non-ASCII characters is mangled on open.
 */
export function downloadCsv(content: string, filename: string): void {
  const blob = new Blob(["﻿" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
