import pg from 'pg'; import path from 'path'; import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const { rows } = await c.query(`
  select c.relname as tbl,
         has_table_privilege('authenticated', c.oid, 'SELECT') as can_select,
         c.relrowsecurity as rls_on,
         (select count(*) from pg_policies p
           where p.tablename = c.relname and p.schemaname='public'
             and (p.cmd='SELECT' or p.cmd='ALL')) as select_policies
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r'
    and c.relname in ('orders','order_offers','assignments','drivers')
  order by c.relname`);
console.table(rows);
const bad = rows.filter(r => !r.can_select || (r.rls_on && Number(r.select_policies)===0));
console.log(bad.length ? '\n❌ ' + bad.map(b=>b.tbl).join(', ') + ' unreadable by authenticated' : '\n✅ all four readable by authenticated');
await c.end();
