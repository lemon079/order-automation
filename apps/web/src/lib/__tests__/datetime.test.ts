import { describe, it, expect } from "vitest";
import {
  formatTime,
  formatDate,
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  formatTimelineTime,
} from "@repo/shared/datetime";

// 2026-07-26T13:40:00Z === 26 Jul 2026, 6:40 pm in Asia/Karachi (UTC+5).
const ISO = "2026-07-26T13:40:00.000Z";
const AT = new Date(ISO).getTime();

describe("absolute formatting", () => {
  it("renders the time in the business's timezone, not the runtime's", () => {
    expect(formatTime(ISO)).toBe("6:40 pm");
  });

  it("renders a readable date", () => {
    expect(formatDate(ISO)).toBe("26 Jul 2026");
  });

  it("combines both for an exact moment", () => {
    expect(formatDateTime(ISO)).toBe("26 Jul 2026, 6:40 pm");
  });

  it("is deterministic — the whole point, since toLocaleString differed between server and browser", () => {
    // Same instant expressed three ways must render identically.
    const asDate = new Date(ISO);
    const asMillis = asDate.getTime();
    expect(formatDateTime(asDate)).toBe(formatDateTime(ISO));
    expect(formatDateTime(asMillis)).toBe(formatDateTime(ISO));
  });

  it("falls back rather than printing Invalid Date", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime(undefined)).toBe("—");
    expect(formatDateTime("")).toBe("—");
    expect(formatDateTime("not a date")).toBe("—");
    expect(formatDateTime(null, "Never")).toBe("Never");
  });
});

describe("formatRelativeTime", () => {
  const rel = (msAgo: number) => formatRelativeTime(new Date(AT - msAgo).toISOString(), "—", AT);

  it("collapses the last minute to 'just now'", () => {
    expect(rel(0)).toBe("just now");
    expect(rel(30_000)).toBe("just now");
  });

  it("counts minutes, then hours, then days", () => {
    expect(rel(5 * 60_000)).toBe("5 mins ago");
    expect(rel(60_000)).toBe("1 min ago");
    expect(rel(2 * 3_600_000)).toBe("2 hours ago");
    expect(rel(3_600_000)).toBe("1 hour ago");
    expect(rel(3 * 86_400_000)).toBe("3 days ago");
  });

  it("falls back to a date beyond a week — '37 days ago' helps nobody", () => {
    expect(rel(30 * 86_400_000)).toBe("26 Jun 2026");
  });

  it("handles a future timestamp instead of printing a negative", () => {
    const soon = new Date(AT + 5 * 60_000).toISOString();
    expect(formatRelativeTime(soon, "—", AT)).toBe("in 5 mins");
    expect(formatRelativeTime(new Date(AT + 10_000).toISOString(), "—", AT)).toBe("in a moment");
  });
});

describe("formatDuration", () => {
  it("keeps short spans in seconds — analytics medians are often under a minute", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(14.77)).toBe("15s"); // percentile_cont returns fractions
  });

  it("adds minutes, then hours, then days, dropping units that read as noise", () => {
    expect(formatDuration(150)).toBe("2m 30s");
    expect(formatDuration(120)).toBe("2m");
    expect(formatDuration(4800)).toBe("1h 20m");
    expect(formatDuration(3600)).toBe("1h");
    // Past a day the trailing minutes stop being useful.
    expect(formatDuration(2 * 86400 + 3 * 3600 + 25 * 60)).toBe("2d 3h");
    expect(formatDuration(2 * 86400)).toBe("2d");
  });

  it("falls back instead of rendering a stage that has no samples", () => {
    // stage_stats returns null median/p90 when n = 0.
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
    expect(formatDuration(null, "no data")).toBe("no data");
  });
});

describe("formatTimelineTime", () => {
  it("pairs the exact moment with how long ago it was", () => {
    const twoHoursLater = AT + 2 * 3_600_000;
    expect(formatTimelineTime(ISO, "—", twoHoursLater)).toBe(
      "26 Jul 2026, 6:40 pm · 2 hours ago",
    );
  });

  it("falls back cleanly for a missing timestamp — timeline steps are often null", () => {
    // picked_up_at / delivered_at are null until those steps happen.
    expect(formatTimelineTime(null)).toBe("—");
  });
});
