/**
 * Regenerate packages/shared/src/schemas/database.types.ts from the LIVE schema.
 *
 *   node scratch/generate-db-types.mjs            # write the file
 *   node scratch/generate-db-types.mjs --dry      # print, don't write
 *
 * Why this exists rather than `supabase gen types`: that command needs either a
 * local Docker daemon (`--db-url`) or a SUPABASE_ACCESS_TOKEN (`--project-id`),
 * and neither is available here. Hand-editing the file instead let it drift —
 * restore_stock kept a stale signature through two migrations. This introspects
 * Postgres directly, so it is always in step with the database.
 *
 * Emits the same shape the Supabase generator does: Database.public.{Tables,
 * Views, Functions, Enums, CompositeTypes}. The helper types below the Database
 * interface are boilerplate and are preserved verbatim from the existing file.
 */
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const DRY = process.argv.includes('--dry');
const OUT = 'packages/shared/src/schemas/database.types.ts';

/** Postgres type -> TypeScript type. Enums are resolved separately. */
function tsType(col, enumNames) {
  const t = col.udt_name;
  if (enumNames.has(t)) return `Database["public"]["Enums"]["${t}"]`;
  // int4[] etc. arrive as _int4
  if (t.startsWith('_')) {
    const inner = tsType({ ...col, udt_name: t.slice(1) }, enumNames);
    return `${inner}[]`;
  }
  switch (t) {
    case 'int2': case 'int4': case 'int8':
    case 'float4': case 'float8': case 'numeric':
      return 'number';
    case 'bool': return 'boolean';
    case 'json': case 'jsonb': return 'Json';
    default: return 'string'; // text, uuid, timestamptz, date, vector, …
  }
}

const q = (client, sql, params) => client.query(sql, params).then((r) => r.rows);

async function main() {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  // ── enums ──
  const enumRows = await q(client, `
    select t.typname, e.enumlabel
      from pg_type t
      join pg_enum e on e.enumtypid = t.oid
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
     order by t.typname, e.enumsortorder`);
  const enums = new Map();
  for (const r of enumRows) {
    enums.set(r.typname, [...(enums.get(r.typname) ?? []), r.enumlabel]);
  }
  const enumNames = new Set(enums.keys());

  // ── tables + columns ──
  const tables = await q(client, `
    select tablename from pg_tables
     where schemaname = 'public'
       and tablename not like 'checkpoint%'   -- LangGraph's own bookkeeping
     order by tablename`);

  const columns = await q(client, `
    select table_name, column_name, is_nullable, column_default, udt_name,
           is_generated, identity_generation
      from information_schema.columns
     where table_schema = 'public'
     order by table_name, ordinal_position`);

  // ── foreign keys, for the Relationships blocks ──
  const fks = await q(client, `
    select tc.table_name, tc.constraint_name, kcu.column_name,
           ccu.table_name as foreign_table, ccu.column_name as foreign_column
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu
        on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
     where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'
     order by tc.table_name, tc.constraint_name`);

  // ── functions (RPCs) ──
  const funcs = await q(client, `
    select p.proname,
           pg_get_function_arguments(p.oid) as args,
           pg_get_function_result(p.oid)    as result
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and not exists (                       -- skip trigger functions
         select 1 from pg_type t where t.oid = p.prorettype and t.typname = 'trigger'
       )
       and not exists (                       -- skip functions installed by an
         select 1 from pg_depend d            -- extension (pgvector, pg_trgm…)
          where d.objid = p.oid and d.deptype = 'e'
       )
     order by p.proname`);

  // ── build the Tables block ──
  let out = '';
  out += '    Tables: {\n';
  for (const { tablename } of tables) {
    const cols = columns.filter((c) => c.table_name === tablename);
    if (cols.length === 0) continue;

    const row = cols.map((c) => {
      const nullable = c.is_nullable === 'YES';
      return `          ${c.column_name}: ${tsType(c, enumNames)}${nullable ? ' | null' : ''}`;
    });

    // Insert: optional when nullable, defaulted, generated or identity.
    const ins = cols.map((c) => {
      const nullable = c.is_nullable === 'YES';
      const optional = nullable || c.column_default !== null
        || c.is_generated === 'ALWAYS' || c.identity_generation !== null;
      return `          ${c.column_name}${optional ? '?' : ''}: ${tsType(c, enumNames)}${nullable ? ' | null' : ''}`;
    });

    // Update: everything optional.
    const upd = cols.map((c) => {
      const nullable = c.is_nullable === 'YES';
      return `          ${c.column_name}?: ${tsType(c, enumNames)}${nullable ? ' | null' : ''}`;
    });

    const rels = fks.filter((f) => f.table_name === tablename);
    const relBlock = rels.length === 0 ? '[]' : '[\n' + rels.map((f) =>
      `          {\n` +
      `            foreignKeyName: "${f.constraint_name}"\n` +
      `            columns: ["${f.column_name}"]\n` +
      `            isOneToOne: false\n` +
      `            referencedRelation: "${f.foreign_table}"\n` +
      `            referencedColumns: ["${f.foreign_column}"]\n` +
      `          }`).join(',\n') + '\n        ]';

    out += `      ${tablename}: {\n`;
    out += `        Row: {\n${row.join('\n')}\n        }\n`;
    out += `        Insert: {\n${ins.join('\n')}\n        }\n`;
    out += `        Update: {\n${upd.join('\n')}\n        }\n`;
    out += `        Relationships: ${relBlock}\n`;
    out += `      }\n`;
  }
  out += '    }\n';

  out += '    Views: {\n      [_ in never]: never\n    }\n';

  // ── Functions ──
  out += '    Functions: {\n';
  for (const f of funcs) {
    const args = (f.args || '').trim();
    let argType = 'Record<PropertyKey, never>';
    if (args) {
      const parts = args.split(',').map((a) => a.trim()).filter(Boolean);
      const fields = parts.map((a) => {
        // e.g. "p_business_id uuid" / "p_match_count integer DEFAULT 4"
        const m = a.match(/^(\w+)\s+(.+?)(\s+DEFAULT\s+.+)?$/i);
        if (!m) return null;
        const [, name, rawType, def] = m;
        const udt = rawType.trim().toLowerCase();
        const mapped =
          enumNames.has(udt) ? `Database["public"]["Enums"]["${udt}"]` :
          /^(jsonb?|json)$/.test(udt) ? 'Json' :
          /int|numeric|double|real|float/.test(udt) ? 'number' :
          /bool/.test(udt) ? 'boolean' : 'string';
        return `          ${name}${def ? '?' : ''}: ${mapped}`;
      }).filter(Boolean);
      if (fields.length) argType = `{\n${fields.join('\n')}\n        }`;
    }

    const res = (f.result || '').trim().toLowerCase();
    const ret =
      res === 'void' ? 'undefined' :
      /^jsonb?$/.test(res) ? 'Json' :
      /^(setof |table)/.test(res) ? 'Json' :
      /int|numeric|double|real|float/.test(res) ? 'number' :
      /bool/.test(res) ? 'boolean' :
      enumNames.has(res) ? `Database["public"]["Enums"]["${res}"]` : 'string';

    out += `      ${f.proname}: {\n        Args: ${argType}\n        Returns: ${ret}\n      }\n`;
  }
  out += '    }\n';

  // ── Enums ──
  out += '    Enums: {\n';
  if (enums.size === 0) {
    out += '      [_ in never]: never\n';
  } else {
    for (const [name, values] of enums) {
      out += `      ${name}: ${values.map((v) => `"${v}"`).join(' | ')}\n`;
    }
  }
  out += '    }\n';
  out += '    CompositeTypes: {\n      [_ in never]: never\n    }\n';
  out += '  }'; // closes `public: {` — the preserved footer resumes at Database's own brace

  // ── splice into the existing file, preserving the helper-type boilerplate ──
  const existingRaw = fs.readFileSync(OUT, 'utf8');
  // The checked-in file uses CRLF; normalise for splicing and restore on write
  // so regenerating does not reformat every line.
  const crlf = existingRaw.includes('\r\n');
  const existing = crlf ? existingRaw.replace(/\r\n/g, '\n') : existingRaw;
  const startMarker = '  public: {\n';
  const start = existing.indexOf(startMarker);
  // The Database interface ends at the first line that is exactly "}" at col 0.
  const endIdx = existing.indexOf('\n}\n', start);
  if (start === -1 || endIdx === -1) throw new Error('could not locate the Database interface body');

  const header = existing.slice(0, start + startMarker.length);
  const footer = existing.slice(endIdx); // starts with "\n}\n…"

  // Constant enum map at the bottom of the generated file.
  let tail = footer;
  const constEnums = enums.size === 0
    ? '    Enums: {},'
    : '    Enums: {\n' + [...enums.entries()]
        .map(([n, v]) => `      ${n}: [${v.map((x) => `"${x}"`).join(', ')}],`)
        .join('\n') + '\n    },';
  tail = tail.replace(/    Enums: \{[\s\S]*?\},/, constEnums);

  const result = header + out + tail;

  if (DRY) {
    console.log(result.slice(0, 3000));
    console.log(`\n… (${result.split('\n').length} lines total)`);
  } else {
    fs.writeFileSync(OUT, crlf ? result.replace(/\n/g, '\r\n') : result);
    console.log(`✅ wrote ${OUT}`);
    console.log(`   ${tables.length} tables, ${enums.size} enums, ${funcs.length} functions`);
  }

  await client.end();
}

main().catch((e) => { console.error('❌', e); process.exit(1); });
