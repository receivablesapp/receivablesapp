// run-sql.mjs  -  run a .sql file (or an inline query) against the database.
// Reads DATABASE_URL from .env.local. Supabase is just the database it connects to.
//
//   node run-sql.mjs diagnose.sql
//   node run-sql.mjs fix-migration.sql
//   node run-sql.mjs -c "select * from decision_audit order by changed_at desc limit 10;"
//
// One-time setup (off camera):  npm install pg
// and put DATABASE_URL="postgresql://..."  (Supabase > Settings > Database,
// the Session pooler URI) in .env.local

import { readFileSync } from 'node:fs';
import pg from 'pg';

// load DATABASE_URL from .env.local if it is not already in the shell
try {
  const env = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
  for (const line of env.split('\n')) {
    const m = line.match(/^\s*(\w+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
} catch { /* no .env.local, rely on the shell */ }

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Add DATABASE_URL="postgresql://..." to .env.local (Supabase > Settings > Database, Session pooler).');
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) { console.error('Usage: node run-sql.mjs <file.sql> | -c "<query>"'); process.exit(1); }
const sql = args[0] === '-c' ? args.slice(1).join(' ') : readFileSync(args[0], 'utf8');

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const res = await client.query(sql);          // simple query: multi-statement files return an array
  for (const r of (Array.isArray(res) ? res : [res])) {
    if (r.rows && r.rows.length) console.table(r.rows);
    else console.log((r.command || 'OK') + (r.rowCount != null ? ' ' + r.rowCount : ''));
  }
} catch (e) {
  console.error('SQL error:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
