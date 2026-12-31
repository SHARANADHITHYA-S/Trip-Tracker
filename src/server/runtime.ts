import { join } from 'node:path';
import type { Db } from './db.ts';
import type { Actor } from './authorize.ts';
import { openPglite } from './pglite.ts';
import { openPg } from './pgdb.ts';
import { migrate } from './migrate.ts';
import { AppError } from './errors.ts';

// One database per server process. DATABASE_URL set -> real PostgreSQL. Otherwise a local PGlite folder (.data/pglite),
// which needs no installation (use it with synthetic data only on the company laptop).
const g = globalThis as unknown as { __tt?: Promise<Db> };

export function getDb(): Promise<Db> {
  g.__tt ??= (async () => {
    const url = process.env.DATABASE_URL;
    const db = url ? openPg(url) : await openPglite(process.env.PGLITE_DIR ?? join(process.cwd(), '.data', 'pglite'));
    await migrate(db);
    return db;
  })().catch(e => { g.__tt = undefined; throw e; }); // do not cache a failed start
  return g.__tt;
}

/** Single local profile (hosting phase replaces this with the signed-in user). */
export async function getActor(): Promise<Actor> {
  const db = await getDb();
  const rows = await db.query<{ id: string }>(`SELECT id FROM profiles WHERE status='active' ORDER BY created_at LIMIT 1`);
  if (rows.length) return { profileId: rows[0].id };
  const [p] = await db.query<{ id: string }>(`INSERT INTO profiles (display_name) VALUES ($1) RETURNING id`, [process.env.OWNER_NAME ?? 'Me']);
  return { profileId: p.id };
}

export const isDemoStore = () => !process.env.DATABASE_URL;

/** MAINTENANCE=1 makes every write fail with a clear message (restore, migration or backup work). Reads still work. */
export function assertWritable() {
  if (process.env.MAINTENANCE === '1') throw new AppError('MAINTENANCE', 'The app is in maintenance mode (read-only). Try again later.');
}
