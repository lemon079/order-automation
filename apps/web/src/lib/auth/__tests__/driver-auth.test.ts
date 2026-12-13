import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isValidPin,
  isThrottled,
  recordAttempt,
  clearAttempts,
  type ThrottleScope,
} from "../driver-auth";

/** Exhaust a scope's budget for a key. */
function burn(scope: ThrottleScope, id: string, times: number) {
  for (let i = 0; i < times; i++) recordAttempt(scope, id);
}

// Counters are module-level, so each test uses its own key.
let n = 0;
const uniq = () => `+9230000000${n++}`;

describe("isValidPin", () => {
  it("accepts exactly four digits", () => {
    expect(isValidPin("0000")).toBe(true);
    expect(isValidPin("4321")).toBe(true);
  });

  it("rejects the wrong length", () => {
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("12345")).toBe(false);
    expect(isValidPin("")).toBe(false);
  });

  it("rejects non-digits, including a padded or signed number", () => {
    expect(isValidPin("12a4")).toBe(false);
    expect(isValidPin("12 4")).toBe(false);
    expect(isValidPin("+123")).toBe(false);
    expect(isValidPin(" 1234 ")).toBe(false);
  });

  it("rejects non-strings — a JSON body can send anything", () => {
    expect(isValidPin(1234)).toBe(false);
    expect(isValidPin(null)).toBe(false);
    expect(isValidPin(undefined)).toBe(false);
    expect(isValidPin({})).toBe(false);
  });
});

describe("throttle", () => {
  beforeEach(() => { n += 100; });

  it("allows attempts below the limit", () => {
    const id = uniq();
    burn("pin", id, 9);
    expect(isThrottled("pin", id)).toBe(false);
  });

  it("blocks PIN guessing at 10 failures", () => {
    const id = uniq();
    burn("pin", id, 10);
    expect(isThrottled("pin", id)).toBe(true);
  });

  it("caps OTP sends much tighter than PIN attempts — each one costs money", () => {
    const id = uniq();
    burn("otp-send", id, 3);
    expect(isThrottled("otp-send", id)).toBe(true);
  });

  it("caps OTP checks at 6", () => {
    const id = uniq();
    burn("otp-check", id, 6);
    expect(isThrottled("otp-check", id)).toBe(true);
  });

  it("keeps scopes independent — failing a PIN must not burn the OTP budget", () => {
    const id = uniq();
    burn("pin", id, 10);
    expect(isThrottled("pin", id)).toBe(true);
    expect(isThrottled("otp-send", id)).toBe(false);
    expect(isThrottled("otp-check", id)).toBe(false);
  });

  it("keeps phone numbers independent", () => {
    const a = uniq(), b = uniq();
    burn("pin", a, 10);
    expect(isThrottled("pin", a)).toBe(true);
    expect(isThrottled("pin", b)).toBe(false);
  });

  it("clearAttempts unlocks — a completed reset must free a locked-out driver", () => {
    const id = uniq();
    burn("pin", id, 10);
    expect(isThrottled("pin", id)).toBe(true);
    clearAttempts("pin", id);
    expect(isThrottled("pin", id)).toBe(false);
  });

  it("clearing one scope leaves the others alone", () => {
    const id = uniq();
    burn("pin", id, 10);
    burn("otp-check", id, 6);
    clearAttempts("pin", id);
    expect(isThrottled("pin", id)).toBe(false);
    expect(isThrottled("otp-check", id)).toBe(true);
  });

  it("an untouched key is never throttled", () => {
    expect(isThrottled("pin", uniq())).toBe(false);
  });

  it("shares one bucket across formatting variants of the same phone number", () => {
    burn("pin", "0312 9876543", 5);
    burn("pin", "+923129876543", 5);
    expect(isThrottled("pin", "03129876543")).toBe(true);
    expect(isThrottled("pin", "+92 312 9876543")).toBe(true);
    clearAttempts("pin", "+923129876543");
    expect(isThrottled("pin", "0312 9876543")).toBe(false);
  });

  describe("window expiration", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("unblocks after the 15-minute throttle window expires", () => {
      const id = uniq();
      burn("pin", id, 10);
      expect(isThrottled("pin", id)).toBe(true);

      vi.advanceTimersByTime(15 * 60 * 1000 - 1);
      expect(isThrottled("pin", id)).toBe(true);

      vi.advanceTimersByTime(2);
      expect(isThrottled("pin", id)).toBe(false);
    });
  });
});
