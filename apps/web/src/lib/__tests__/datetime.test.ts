import { describe, it, expect } from "vitest";
import {
  formatTime,
  formatDate,
  formatDateTime,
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
