import { PGlite } from '@electric-sql/pglite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { norm, type Db, type Tx } from './db.ts';
import { migrate } from './migrate.ts';

export { migrate };

/** In-process PostgreSQL for tests and for development on a machine with no database installed. Pass a folder to keep data on disk. */
export async function openPglite(dataDir?: string): Promise<Db> {
  if (dataDir) mkdirSync(dirname(dataDir), { recursive: true });
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  const wrap = (t: { query: PGlite['query'] }): Tx => ({
    async query(sql, params) {
      const r = await t.query(sql, norm(params));
      return r.rows as any[];
    },
  });
  return {
    ...wrap(pg),
    tx: fn => pg.transaction(async t => fn(wrap(t as any))),
    exec: async s => { await pg.exec(s); },
  };
}
