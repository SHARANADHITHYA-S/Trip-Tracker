import type { Db } from './db.ts';
import { big } from './db.ts';
import { audit } from './audit.ts';
import { computeTripPositions } from './ops/balances.ts';
import { checkZeroSum } from '../domain/invariants.ts';

export interface InvariantResult { ok: boolean; checkedTrips: number; problems: string[] }
const SYSTEM_ID = '00000000-0000-0000-0000-000000000000';

/** SYS-N02 runInvariantCheck: INV-01 allocation sums, INV-02 payment sums, INV-04 zero-sum positions. Read-only except one audit row. */
export async function runInvariantCheck(db: Db): Promise<InvariantResult> {
  return db.tx(async tx => {
    const problems: string[] = [];
    const a = await tx.query<{ id: string; description: string; t: unknown; o: unknown; b: unknown; ob: unknown }>(
      `SELECT e.id, e.description, e.original_amount_minor t, e.base_amount_minor b,
              COALESCE((SELECT SUM(amount_minor) FROM expense_allocations WHERE expense_id=e.id),0) o,
              COALESCE((SELECT SUM(base_amount_minor) FROM expense_allocations WHERE expense_id=e.id),0) ob
         FROM expenses e WHERE e.status <> 'voided' AND e.status <> 'draft'`);
    for (const r of a) {
      if (big(r.o) !== big(r.t)) problems.push(`INV-01 expense "${r.description}" (${r.id}): allocations ${r.o} differ from total ${r.t}`);
      if (big(r.ob) !== big(r.b)) problems.push(`INV-01 expense "${r.description}" (${r.id}): base allocations ${r.ob} differ from base total ${r.b}`);
    }
    const p = await tx.query<{ id: string; description: string; t: unknown; s: unknown }>(
      `SELECT e.id, e.description, e.original_amount_minor t,
              COALESCE((SELECT SUM(amount_minor) FROM expense_payments WHERE expense_id=e.id AND status <> 'reversed'),0) s
         FROM expenses e WHERE e.status <> 'voided' AND e.status <> 'draft'`);
    for (const r of p) if (big(r.s) !== big(r.t)) problems.push(`INV-02 expense "${r.description}" (${r.id}): payments ${r.s} differ from total ${r.t}`);
    const trips = await tx.query<{ id: string; name: string }>('SELECT id, name FROM trips');
    for (const t of trips) {
      const { pos } = await computeTripPositions(tx, t.id);
      if (!checkZeroSum(pos)) problems.push(`INV-04 trip "${t.name}" (${t.id}): positions do not sum to zero`);
    }
    await audit(tx, { tripId: null, actorId: null, entityType: 'system', entityId: SYSTEM_ID, action: problems.length ? 'invariant_check_failed' : 'invariant_check_passed', after: { problems }, source: 'system' });
    return { ok: problems.length === 0, checkedTrips: trips.length, problems };
  });
}

export interface Health {
  database: 'ok' | 'error'; migration: string | null; maintenance: boolean;
  lastBackup: { at: string; status: string; verifiedAt: string | null } | null; backupAgeHours: number | null;
  lastInvariantCheck: { at: string; ok: boolean } | null;
}

/** SYS-N03 healthCheck (used by /health). */
export async function healthCheck(db: Db): Promise<Health> {
  const h: Health = { database: 'error', migration: null, maintenance: process.env.MAINTENANCE === '1', lastBackup: null, backupAgeHours: null, lastInvariantCheck: null };
  try {
    await db.query('SELECT 1');
    h.database = 'ok';
    h.migration = (await db.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1'))[0]?.name ?? null;
    const b = (await db.query<{ finished_at: string | null; started_at: string; status: string; verified_at: string | null; age: number }>(
      `SELECT finished_at::text, started_at::text, status, verified_at::text, EXTRACT(EPOCH FROM (now() - started_at))/3600 AS age FROM backup_log WHERE status='ok' ORDER BY started_at DESC LIMIT 1`))[0];
    if (b) { h.lastBackup = { at: b.started_at, status: b.status, verifiedAt: b.verified_at }; h.backupAgeHours = Math.round(Number(b.age)); }
    const c = (await db.query<{ created_at: string; action: string }>(
      `SELECT created_at::text, action FROM audit_events WHERE entity_type='system' AND action LIKE 'invariant_check%' ORDER BY created_at DESC LIMIT 1`))[0];
    if (c) h.lastInvariantCheck = { at: c.created_at, ok: c.action === 'invariant_check_passed' };
  } catch { h.database = 'error'; }
  return h;
}
