/**
 * Unit tests for apps/web/src/lib/phone.ts (the server-side phone validator).
 *
 * Runs against the REAL source via Node's type-stripping (Node >= 22.6):
 *
 *   node --experimental-strip-types scratch/test-phone.mjs
 *
 * (On Node >= 23.6 the flag is unnecessary.) Exits non-zero if any case fails.
 */
import {
  normalizePhone,
  isValidPhone,
  isValidPkMobile,
  toWhatsAppAddress,
} from '../apps/web/src/lib/phone.ts';

let passed = 0;
let failed = 0;

function eq(label, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failed++;
    console.error(`✗ ${label}\n    expected ${e}\n    got      ${a}`);
  }
}

// ── normalizePhone: accepted Pakistani spellings all collapse to one E.164 ──
eq('local trunk 0 + spaces', normalizePhone('0300 1234567'), '+923001234567');
eq('local trunk 0 + dashes', normalizePhone('0300-1234567'), '+923001234567');
eq('bare mobile no trunk 0', normalizePhone('3001234567'), '+923001234567');
eq('country code no plus', normalizePhone('923001234567'), '+923001234567');
eq('full E.164 with spaces', normalizePhone('+92 300 1234567'), '+923001234567');
eq('whatsapp: channel prefix', normalizePhone('whatsapp:+923001234567'), '+923001234567');
eq('parentheses/dots', normalizePhone('+92 (300) 123.4567'), '+923001234567');

// ── normalizePhone: foreign numbers with an explicit + are kept as-is ──
eq('US sandbox number', normalizePhone('+14155238886'), '+14155238886');
eq('whatsapp: US number', normalizePhone('whatsapp:+14155238886'), '+14155238886');

// ── normalizePhone: junk is rejected ──
eq('empty string', normalizePhone(''), null);
eq('null input', normalizePhone(null), null);
eq('undefined input', normalizePhone(undefined), null);
eq('too short', normalizePhone('12'), null);
eq('letters only', normalizePhone('abcdef'), null);

// ── isValidPhone ──
eq('isValidPhone good', isValidPhone('0300 1234567'), true);
eq('isValidPhone bad', isValidPhone('12'), false);

// ── isValidPkMobile: strict — only +92 3XXXXXXXXX ──
eq('pk mobile true', isValidPkMobile('0300 1234567'), true);
eq('pk mobile true (E.164)', isValidPkMobile('+923451234567'), true);
eq('US number is not pk mobile', isValidPkMobile('+14155238886'), false);
eq('pk landline-ish rejected', isValidPkMobile('+92211234567'), false); // does not start with 3
eq('short pk rejected', isValidPkMobile('0300123'), false);

// ── toWhatsAppAddress ──
eq('whatsapp addr from local', toWhatsAppAddress('0300 1234567'), 'whatsapp:+923001234567');
eq('whatsapp addr from E.164', toWhatsAppAddress('+14155238886'), 'whatsapp:+14155238886');
eq('whatsapp addr invalid', toWhatsAppAddress('12'), null);

console.log(`\nphone.ts: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
