import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.ts';

/** Apply db/migrations/*.sql in order, skipping *.pg-only.sql. Idempotent. Each file runs in its own transaction. */
export async function migrate(db: Db, dir = join(process.cwd(), 'db', 'migrations')): Promise<string[]> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map(r => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(/*turbopackIgnore: true*/ dir).filter(x => x.endsWith('.sql') && !x.endsWith('.pg-only.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(/*turbopackIgnore: true*/ dir, f), 'utf8');
    await db.exec(`BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES ('${f}');\nCOMMIT;`);
    applied.push(f);
  }
  return applied;
}
