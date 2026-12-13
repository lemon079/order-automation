/**
 * Phone-number E.164 normalization, validation, and display formatting.
 * Storage uses canonical E.164 (`+923001234567`); display uses
 * {@link formatPhoneForDisplay} (never pass display output to `tel:` or APIs).
 */

/** E.164: leading "+" followed by 7–15 digits, first digit non-zero. */
const E164 = /^\+[1-9]\d{6,14}$/;

/** Pakistan mobile in national form: 3XX XXXXXXX (10 digits, leading 3). */
const PK_MOBILE_NATIONAL = /^3\d{9}$/;

/** Pakistan's country calling code without "+". */
const PK_CC = "92";

/** ITU-T E.164 1-digit country calling codes. */
const ONE_DIGIT_CCS = new Set(["1", "7"]);

/** ITU-T E.164 2-digit country calling codes. */
const TWO_DIGIT_CCS = new Set([
  "20", "27",
  "30", "31", "32", "33", "34", "36", "39",
  "40", "41", "43", "44", "45", "46", "47", "48", "49",
  "51", "52", "53", "54", "55", "56", "57", "58",
  "60", "61", "62", "63", "64", "65", "66",
  "81", "82", "84", "86",
  "90", "91", "92", "93", "94", "95", "98",
]);

function splitCountryCode(digits: string): { cc: string; subscriber: string } {
  if (ONE_DIGIT_CCS.has(digits.slice(0, 1))) {
    return { cc: digits.slice(0, 1), subscriber: digits.slice(1) };
  }
  if (TWO_DIGIT_CCS.has(digits.slice(0, 2))) {
    return { cc: digits.slice(0, 2), subscriber: digits.slice(2) };
  }
  return { cc: digits.slice(0, 3), subscriber: digits.slice(3) };
}

function groupSubscriberDigits(subscriber: string): string {
  const groups: string[] = [];
  let rest = subscriber;
  while (rest.length > 4) {
    groups.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  if (rest) groups.push(rest);
  return groups.join(" ");
}

/**
 * Coerce user input into canonical E.164, or return `null` if invalid.
 * Supports Pakistani national/international forms, `00` IDD prefixes,
 * `whatsapp:` channel prefixes, and explicit `+` country codes.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;

  const raw = input.trim().replace(/^whatsapp:/i, "").trim();
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  let e164: string;
  if (hasPlus) {
    e164 = `+${digits}`;
  } else if (digits.startsWith("00")) {
    e164 = `+${digits.slice(2)}`;
  } else if (digits.startsWith(PK_CC)) {
    e164 = `+${digits}`;
  } else if (digits.startsWith("0")) {
    e164 = `+${PK_CC}${digits.slice(1)}`;
  } else if (PK_MOBILE_NATIONAL.test(digits)) {
    e164 = `+${PK_CC}${digits}`;
  } else {
    e164 = `+${digits}`;
  }

  // Strip an illegal Pakistani trunk zero after +92 (e.g. "+92 0300 1234567").
  e164 = e164.replace(/^\+920([1-9])/, "+92$1");

  if (!E164.test(e164)) return null;

  // Reject all-zero subscriber numbers (e.g. "+92000000000", "+10000000000").
  const { subscriber } = splitCountryCode(e164.slice(1));
  if (!subscriber || /^0+$/.test(subscriber)) return null;

  return e164;
}

/** True if the input normalizes to a well-formed E.164 number. */
export function isValidPhone(input: string | null | undefined): boolean {
  return normalizePhone(input) !== null;
}

/** True only for Pakistani mobile numbers (`+92 3XX XXXXXXX`). */
export function isValidPkMobile(input: string | null | undefined): boolean {
  const e164 = normalizePhone(input);
  return !!e164 && e164.startsWith(`+${PK_CC}`) && PK_MOBILE_NATIONAL.test(e164.slice(3));
}

/** Normalize and wrap as a Twilio WhatsApp address, or `null` if invalid. */
export function toWhatsAppAddress(input: string | null | undefined): string | null {
  const e164 = normalizePhone(input);
  return e164 ? `whatsapp:${e164}` : null;
}

/**
 * Format a phone number for display only (never for `tel:`, Twilio, or DB).
 * Pakistani numbers render in local trunk-`0` form (`0300 1234567`);
 * non-Pakistani numbers stay international (`+1 555 123 4567`).
 *
 * @param fallback Returned when input is missing or unparseable. Defaults to
 *   the trimmed raw input (without `whatsapp:`).
 */
export function formatPhoneForDisplay(
  input: string | null | undefined,
  fallback?: string,
): string {
  const e164 = normalizePhone(input);

  if (!e164) {
    if (fallback !== undefined) return fallback;
    return (input ?? "").trim().replace(/^whatsapp:/i, "").trim();
  }

  const digits = e164.slice(1);

  if (digits.startsWith(PK_CC)) {
    const national = digits.slice(PK_CC.length);
    if (PK_MOBILE_NATIONAL.test(national)) {
      return `0${national.slice(0, 3)} ${national.slice(3)}`;
    }
    return `0${national}`;
  }

  const { cc, subscriber } = splitCountryCode(digits);
  return `+${cc} ${groupSubscriberDigits(subscriber)}`;
}
