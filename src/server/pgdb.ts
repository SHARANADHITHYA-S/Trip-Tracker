import pg from 'pg';
import { norm, type Db, type Tx } from './db.ts';

/** Adapter for a real PostgreSQL server (personal laptop, later the host). Connection string comes from DATABASE_URL. */
export function openPg(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 5 });
  // bigint columns arrive as bigint, not string
  pg.types.setTypeParser(20, v => BigInt(v));
  const wrap = (c: { query: (s: string, p?: unknown[]) => Promise<{ rows: any[] }> }): Tx => ({
    async query(sql, params) { return (await c.query(sql, norm(params))).rows; },
  });
  return {
    ...wrap(pool),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const r = await fn(wrap(c));
        await c.query('COMMIT');
        return r;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    exec: async s => { await pool.query(s); },
  };
}
