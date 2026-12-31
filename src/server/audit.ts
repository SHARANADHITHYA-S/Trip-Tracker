import { createHash } from 'node:crypto';
import type { Tx } from './db.ts';
import { AppError } from './errors.ts';

/** JSON that tolerates bigint (as string) and has stable key order, for hashing and storage. */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

export async function audit(tx: Tx, e: { tripId: string | null; actorId: string | null; entityType: string; entityId: string; action: string; reason?: string; before?: unknown; after?: unknown; requestId?: string; source?: 'ui' | 'system' | 'cli' }) {
  await tx.query(
    `INSERT INTO audit_events (trip_id, actor_id, entity_type, entity_id, action, reason, before_data, after_data, request_id, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)`,
    [e.tripId, e.actorId, e.entityType, e.entityId, e.action, e.reason ?? null,
     e.before === undefined ? null : stable(e.before), e.after === undefined ? null : stable(e.after), e.requestId ?? null, e.source ?? 'ui']);
}

/**
 * Idempotency (INV-11). Same key and payload returns the first result; same key with a different payload is CONFLICT.
 * Runs inside the caller's transaction so a failed operation does not leave a key behind.
 */
export async function idempotent<T>(tx: Tx, operation: string, actorId: string, key: string, payload: unknown, run: () => Promise<T>): Promise<T> {
  const hash = createHash('sha256').update(stable(payload)).digest('hex');
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${operation}:${actorId}:${key}`]);
  const found = await tx.query<{ request_hash: string; result_ref: string | null }>(
    'SELECT request_hash, result_ref FROM idempotency_keys WHERE operation=$1 AND actor_id=$2 AND "key"=$3', [operation, actorId, key]);
  if (found.length) {
    if (found[0].request_hash !== hash) throw new AppError('CONFLICT', 'Idempotency key was already used with a different request');
    return JSON.parse(found[0].result_ref ?? 'null') as T;
  }
  const result = await run();
  await tx.query('INSERT INTO idempotency_keys (operation, actor_id, "key", request_hash, result_ref) VALUES ($1,$2,$3,$4,$5)', [operation, actorId, key, hash, stable(result)]);
  return result;
}
