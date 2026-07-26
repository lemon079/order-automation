import pg from 'pg'; import path from 'path'; import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const { rows: [b] } = await c.query(`select id, name from businesses order by created_at limit 1`);
console.log('business:', b.name, b.id);
const { rows: [r] } = await c.query(
  `select get_business_analytics($1, now() - interval '90 days', now() + interval '1 day') as a`, [b.id]);
const a = r.a;
console.log('\nFUNNEL  ', JSON.stringify(a.funnel));
console.log('\nDISPATCH', JSON.stringify(a.dispatch));
console.log('\nTIMINGS ', JSON.stringify(a.timings, null, 1));
console.log('\nVOLUME  ', JSON.stringify({...a.volume, daily: `[${a.volume.daily.length} days]`}));
await c.end();
