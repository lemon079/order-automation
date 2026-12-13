import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/csv";

describe("toCsv", () => {
  it("writes a header row from the first object's keys", () => {
    const csv = toCsv([{ a: 1, b: 2 }]);
    expect(csv.split("\r\n")[0]).toBe('"a","b"');
  });

  it("keeps a comma inside a field from shifting later columns", () => {
    // The bug this guards: a delivery address is almost always "House 5,
    // Gulberg" and an unquoted join silently moves every column after it.
    const csv = toCsv([{ addr: "House 5, Gulberg", city: "Lahore" }]);
    expect(csv.split("\r\n")[1]).toBe('"House 5, Gulberg","Lahore"');
  });

  it("doubles embedded quotes rather than terminating the field", () => {
    const csv = toCsv([{ note: 'call the "back" gate' }]);
    expect(csv.split("\r\n")[1]).toBe('"call the ""back"" gate"');
  });

  it("survives a newline inside a field", () => {
    // special_instructions is free text from the customer.
    const csv = toCsv([{ note: "line one\nline two" }]);
    expect(csv).toContain('"line one\nline two"');
  });

  it("renders null and undefined as empty fields, not the strings", () => {
    const csv = toCsv([{ a: null, b: undefined, c: 0 }]);
    expect(csv.split("\r\n")[1]).toBe('"","","0"');
  });

  it("uses CRLF — a bare LF reads as one long line in Excel", () => {
    const csv = toCsv([{ a: 1 }, { a: 2 }]);
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("respects an explicit column order", () => {
    const csv = toCsv([{ a: 1, b: 2 }], ["b", "a"]);
    expect(csv.split("\r\n")[0]).toBe('"b","a"');
    expect(csv.split("\r\n")[1]).toBe('"2","1"');
  });

  it("returns empty for no rows so the caller can decide what that means", () => {
    expect(toCsv([])).toBe("");
  });

  it("neutralizes spreadsheet formula injection prefixes", () => {
    const csv = toCsv([
      {
        eq: "=CMD|' /C calc'!A0",
        plus: "+1+1",
        minus: "-2+3",
        at: "@SUM(A1:A2)",
        tab: "\t=1+1",
        cr: "\r=1+1",
      },
    ]);
    const row = csv.split("\r\n")[1];
    expect(row).toBe(
      `"'=CMD|' /C calc'!A0","'+1+1","'-2+3","'@SUM(A1:A2)","'\t=1+1","'\r=1+1"`,
    );
  });
});
