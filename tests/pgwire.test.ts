import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { openPg } from '../src/server/pgdb.ts';
import { migrate } from '../src/server/migrate.ts';
import { ensureProfile, createTrip, activateTrip, addMember } from '../src/server/ops/trips.ts';
import { createExpense } from '../src/server/ops/expenses.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { runInvariantCheck } from '../src/server/health.ts';

// Runs the REAL `pg` driver adapter (src/server/pgdb.ts) over the PostgreSQL wire protocol,
// against an in-process PostgreSQL (PGlite) exposed on a local TCP port. This proves the
// driver path (BIGINT parsing, parameters, transactions, multi-statement migrations) without installing PostgreSQL.
const lite = new PGlite();
await lite.waitReady;
const server = new PGLiteSocketServer({ db: lite, port: 0, host: '127.0.0.1' });
await server.start();
const addr = (server as any).server?.address?.() ?? null;
const port = addr?.port ?? (server as any).port;
const db = openPg(`postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`);
after(() => { setTimeout(() => process.exit(0), 100).unref(); });

test('real pg driver: migrations apply and a shared expense balances to zero', async () => {
  const applied = await migrate(db);
  assert.ok(applied.length > 0);
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'PG wire' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  await createExpense(db, me, tripId, {
    key: crypto.randomUUID(), description: 'Dinner', amountMinor: 10001n, currency: 'INR', expenseDate: '2026-01-02',
    payments: [{ memberId: ownerMemberId, amountMinor: 10001n }],
    split: { method: 'equal', members: [ownerMemberId, asha] },
  } as any);
  const b = await getBalances(db, me, tripId);
  const total = b.positions.reduce((s, p) => s + BigInt(p.netMinor), 0n);
  assert.equal(total, 0n);
  assert.equal((await runInvariantCheck(db)).ok, true);
});
