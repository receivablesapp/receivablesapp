// Reapply the one-line broken practice function and clear practice decisions.
// SAFETY: use only against a disposable DEVELOPMENT Supabase database.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

try {
  const env = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
  for (const line of env.split('\n')) {
    const m = line.match(/^\s*(\w+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
} catch {}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is missing. Configure it in .env.local.');
  process.exit(1);
}
const rl = readline.createInterface({ input, output });
const answer = await rl.question('This clears decisions and reapplies the BROKEN practice function. Type RESET DEV to continue: ');
rl.close();
if (answer !== 'RESET DEV') {
  console.log('Cancelled. No database changes made.');
  process.exit(0);
}

const migration = readFileSync(new URL('./supabase/migrations/202612080001_decision_concurrency.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query('begin');
  await client.query(migration);
  await client.query('delete from public.decisions');
  await client.query('delete from public.decision_audit');
  await client.query('commit');
  console.log('Practice database reset to the controlled broken state.');
} catch (error) {
  await client.query('rollback');
  console.error('Reset failed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
