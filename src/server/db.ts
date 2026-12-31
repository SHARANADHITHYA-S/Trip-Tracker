// Minimal database interface so the server code does not depend on one driver.
// Tests and no-install development use PGlite (in-process PostgreSQL); the personal laptop uses the `pg` adapter.
export interface Tx {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Tx {
  tx<R>(fn: (t: Tx) => Promise<R>): Promise<R>;
  /** Run a multi-statement script (migrations). */
  exec(sql: string): Promise<void>;
}
/** Drivers do not all accept bigint parameters; send them as text and let PostgreSQL cast. */
export const norm = (params: unknown[] = []): unknown[] => params.map(p => (typeof p === 'bigint' ? p.toString() : p));
export const big = (v: unknown): bigint => (typeof v === 'bigint' ? v : BigInt(v as string | number));
