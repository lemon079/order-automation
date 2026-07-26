/**
 * Apply one migration file by name.
 *
 *   node scratch/apply-migration.mjs 20260727000000_business_analytics.sql
 *
 * Generalises apply-migration-geolocation.mjs, which had its filename baked in.
 */
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const name = process.argv[2];
if (!name) {
  console.error('Usage: node scratch/apply-migration.mjs <migration-file.sql>');
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL missing from .env.local');
  process.exit(1);
}

const sqlPath = path.resolve(process.cwd(), 'supabase/migrations', name);
if (!fs.existsSync(sqlPath)) {
  console.error(`Not found: ${sqlPath}`);
  process.exit(1);
}

const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await client.query(sql);
  console.log(`applied: ${name}`);
} catch (err) {
  console.error(`FAILED: ${name}\n${err.message}`);
  if (err.position) {
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const upto = sql.slice(0, Number(err.position));
    console.error(`  at line ${upto.split('\n').length}`);
  }
  process.exitCode = 1;
} finally {
  await client.end();
}
