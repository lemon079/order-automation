/**
 * Phone-number normalization and validation.
 *
 * Two different questions get muddled together as "validate the phone number":
 *
 *   1. Is it well-formed? — a syntax check: the right digits in the right shape.
 *      That is all this module (or any offline check) can answer. It catches
 *      typos like a missing digit, but not a number the user simply mistyped
 *      into another valid number.
 *
 *   2. Does the person actually own it? — only provable by sending a one-time
 *      code to the number and having them read it back. See `docs/onboarding.md`
 *      for the OTP flow; there is no way to prove ownership from the string alone.
 *
 * The forms use react-phone-number-input, which already emits E.164
 * ("+923001234567"). This module is the server-side backstop for the entry
 * points that never touch that component — the WhatsApp agent, CSV import, and
 * the raw API — where the client can't be trusted to have validated anything.
 *
 * Numbers are Pakistan-first (the app's market) but any input that already
 * carries a "+" country code is accepted as-is.
 */

/** E.164: a leading "+" then 7–15 digits, first digit non-zero. */
const E164 = /^\+[1-9]\d{6,14}$/;

/** A Pakistan mobile in national form: 3XX XXXXXXX (10 digits, leading 3). */
const PK_MOBILE_NATIONAL = /^3\d{9}$/;

/**
 * Coerce loosely-typed user input into canonical E.164, or return null if it
 * cannot be a valid number. Handles the common Pakistani spellings:
 *
 *   "0300 1234567"   → "+923001234567"
 *   "0300-1234567"   → "+923001234567"
 *   "3001234567"     → "+923001234567"
 *   "923001234567"   → "+923001234567"
 *   "+92 300 1234567"→ "+923001234567"
 *   "whatsapp:+9230…"→ "+923001234567"  (channel prefix stripped)
 *
 * A number that already has a "+" is trusted as its own country's E.164.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;

  // Drop the Twilio channel prefix and any spaces / dashes / parens.
  const raw = input.trim().replace(/^whatsapp:/i, '').trim();
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;

  let e164: string;
  if (hasPlus) {
    // Caller supplied a country code explicitly — keep it.
    e164 = `+${digits}`;
  } else if (digits.startsWith('92')) {
    e164 = `+${digits}`;
  } else if (digits.startsWith('0')) {
    // National form with the trunk 0: 0300… → +92 300…
    e164 = `+92${digits.slice(1)}`;
  } else if (PK_MOBILE_NATIONAL.test(digits)) {
    // Bare mobile without the trunk 0: 300… → +92 300…
    e164 = `+92${digits}`;
  } else {
    // No "+" and no recognizable Pakistani shape: assume it is already
    // country-coded and let the E.164 check below reject it if it isn't.
    e164 = `+${digits}`;
  }

  return E164.test(e164) ? e164 : null;
}

/** True if the input can be normalized to a well-formed E.164 number. */
export function isValidPhone(input: string | null | undefined): boolean {
  return normalizePhone(input) !== null;
}

/**
 * True only for Pakistan mobile numbers (JazzCash accounts, WhatsApp senders,
 * driver phones all fall in this class). Stricter than {@link isValidPhone}.
 */
export function isValidPkMobile(input: string | null | undefined): boolean {
  const e164 = normalizePhone(input);
  return !!e164 && e164.startsWith('+92') && PK_MOBILE_NATIONAL.test(e164.slice(3));
}

/** Normalize, then wrap as a Twilio WhatsApp address, or null if invalid. */
export function toWhatsAppAddress(input: string | null | undefined): string | null {
  const e164 = normalizePhone(input);
  return e164 ? `whatsapp:${e164}` : null;
}
