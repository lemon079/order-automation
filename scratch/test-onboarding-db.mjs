/**
 * Integration test for the per-business phone-verification schema change.
 *
 *   node scratch/test-onboarding-db.mjs
 *
 * Verifies against the live dev DB (DATABASE_URL from .env.local):
 *   1. businesses.phone_verified exists, is boolean, and defaults to false.
 *   2. A business inserted WITHOUT phone_verified defaults to false (unverified).
 *   3. A business inserted WITH phone_verified = true keeps the E.164 phone.
 *
 * Creates a throwaway org + businesses and deletes them again in `finally`.
 */
import pg from 'pg';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

let passed = 0;
let failed = 0;
function ok(label, cond) {
  if (cond) { passed++; console.log(`✓ ${label}`); }
  else { failed++; console.error(`✗ ${label}`); }
}

const stamp = Date.now().toString(36);
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

let orgId = null;
try {
  await client.connect();

  // 1. Column shape
  const col = await client.query(
    `select data_type, column_default, is_nullable
       from information_schema.columns
      where table_name = 'businesses' and column_name = 'phone_verified'`,
  );
  ok('phone_verified column exists', col.rowCount === 1);
  ok('phone_verified is boolean', col.rows[0]?.data_type === 'boolean');
  ok('phone_verified defaults to false', /false/.test(col.rows[0]?.column_default ?? ''));
  ok('phone_verified is NOT NULL', col.rows[0]?.is_nullable === 'NO');

  // Throwaway org to satisfy the FK.
  const org = await client.query(
    `insert into public.organizations (name, slug) values ($1, $2) returning id`,
    [`__test_${stamp}`, `test-${stamp}`],
  );
  orgId = org.rows[0].id;

  // 2. Insert without phone_verified → defaults false
  const unverified = await client.query(
    `insert into public.businesses (organization_id, name, twilio_number)
     values ($1, $2, $3)
     returning phone_verified`,
    [orgId, 'unverified biz', `whatsapp:+test-unverified-${stamp}`],
  );
  ok('defaults to unverified when omitted', unverified.rows[0].phone_verified === false);

  // 3. Insert a verified business with an E.164 phone
  const verified = await client.query(
    `insert into public.businesses (organization_id, name, twilio_number, phone, phone_verified)
     values ($1, $2, $3, $4, true)
     returning phone, phone_verified`,
    [orgId, 'verified biz', `whatsapp:+test-verified-${stamp}`, '+923001234567'],
  );
  ok('phone_verified persists as true', verified.rows[0].phone_verified === true);
  ok('phone stored in E.164', verified.rows[0].phone === '+923001234567');
} catch (err) {
  failed++;
  console.error('✗ threw:', err.message);
} finally {
  // Cleanup: businesses first (FK), then the org.
  if (orgId) {
    await client.query(`delete from public.businesses where organization_id = $1`, [orgId]);
    await client.query(`delete from public.organizations where id = $1`, [orgId]);
    console.log('🧹 cleaned up test org/businesses');
  }
  await client.end();
}

console.log(`\nonboarding-db: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
