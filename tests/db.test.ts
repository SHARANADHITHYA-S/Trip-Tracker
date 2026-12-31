import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember } from '../src/server/ops/trips.ts';

const db = await openPglite();
const applied = await migrate(db);

test('migrations apply in order and are idempotent', async () => {
  assert.deepEqual(applied, ['0001_schema.sql', '0002_indexes_and_guards.sql', '0003_seed_reference.sql', '0005_draft_children_deletable.sql']);
  assert.deepEqual(await migrate(db), []);
  const [t] = await db.query<{ n: number }>(`SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`);
  assert.equal(t.n, 49); // 48 tables + schema_migrations
  const [c] = await db.query<{ n: number }>('SELECT count(*)::int n FROM currencies');
  assert.equal(c.n, 6);
});

async function fixture() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'T' });
  await activateTrip(db, me, tripId);
  const { memberId } = await addMember(db, me, tripId, 'Asha');
  return { me, tripId, ownerMemberId, memberId };
}
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);

test('SEC-07 a second active owner is rejected', async () => {
  const f = await fixture();
  await rejects(db.query(`INSERT INTO trip_members (trip_id, display_name, role, status) VALUES ($1,'X','owner','active')`, [f.tripId]), /one_active_owner|unique/i);
});

test('SEC-05 append-only tables reject UPDATE and DELETE', async () => {
  const f = await fixture();
  await rejects(db.query(`UPDATE audit_events SET action='x' WHERE trip_id=$1`, [f.tripId]), /append-only/);
  await rejects(db.query(`DELETE FROM audit_events WHERE trip_id=$1`, [f.tripId]), /append-only/);
  await rejects(db.query(`DELETE FROM membership_events WHERE trip_id=$1`, [f.tripId]), /append-only/);
});

test('SEC-06 child rows cannot point at a parent from another trip', async () => {
  const a = await fixture(); const b = await fixture();
  const [e] = await db.query<{ id: string }>(
    `INSERT INTO expenses (trip_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, expense_date, created_by)
     VALUES ($1,'e',1000,'INR',1000,'INR','2026-01-01',$2) RETURNING id`, [a.tripId, a.me.profileId]);
  await rejects(db.query(
    `INSERT INTO expense_allocations (trip_id, expense_id, member_id, amount_minor, base_amount_minor, method) VALUES ($1,$2,$3,1000,1000,'equal')`,
    [b.tripId, e.id, b.ownerMemberId]), /foreign key/i);
});

test('money constraints: positive amounts, no deletes of financial rows', async () => {
  const f = await fixture();
  await rejects(db.query(
    `INSERT INTO expenses (trip_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, expense_date, created_by)
     VALUES ($1,'bad',-5,'INR',-5,'INR','2026-01-01',$2)`, [f.tripId, f.me.profileId]), /check/i);
  const [e] = await db.query<{ id: string }>(
    `INSERT INTO expenses (trip_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, expense_date, created_by)
     VALUES ($1,'ok',500,'INR',500,'INR','2026-01-01',$2) RETURNING id`, [f.tripId, f.me.profileId]);
  await rejects(db.query('DELETE FROM expenses WHERE id=$1', [e.id]), /cannot be deleted/);
});

test('D-30 base currency is locked after the first approved expense', async () => {
  const f = await fixture();
  await db.query(`UPDATE trips SET base_currency='USD' WHERE id=$1`, [f.tripId]); // allowed: nothing approved yet
  await db.query(
    `INSERT INTO expenses (trip_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, expense_date, created_by, status)
     VALUES ($1,'ok',500,'USD',500,'USD','2026-01-01',$2,'approved')`, [f.tripId, f.me.profileId]);
  await rejects(db.query(`UPDATE trips SET base_currency='INR' WHERE id=$1`, [f.tripId]), /locked/);
});

test('exactly-one-target checks (allocation owner, payer)', async () => {
  const f = await fixture();
  const [e] = await db.query<{ id: string }>(
    `INSERT INTO expenses (trip_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, expense_date, created_by)
     VALUES ($1,'ok',500,'INR',500,'INR','2026-01-01',$2) RETURNING id`, [f.tripId, f.me.profileId]);
  await rejects(db.query(`INSERT INTO expense_allocations (trip_id, expense_id, amount_minor, base_amount_minor, method) VALUES ($1,$2,500,500,'equal')`, [f.tripId, e.id]), /check/i);
});

