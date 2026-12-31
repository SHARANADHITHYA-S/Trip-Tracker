import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember, listCategories } from '../src/server/ops/trips.ts';
import { createExpense, submitExpense, approveExpense, voidExpense, listExpenses, type CreateExpenseInput } from '../src/server/ops/expenses.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { respond } from '../src/server/errors.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };

async function trip(names = ['Asha', 'Ben']) {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'Goa' });
  await activateTrip(db, me, tripId);
  const m: Record<string, string> = { Owner: ownerMemberId };
  for (const n of names) m[n] = (await addMember(db, me, tripId, n)).memberId;
  return { me, tripId, m };
}
const exp = (over: Partial<CreateExpenseInput> & Pick<CreateExpenseInput, 'split' | 'payments'>): CreateExpenseInput =>
  ({ key: crypto.randomUUID(), description: 'Dinner', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02', ...over });

test('V2 through the server: equal split with a rounding residual', async () => {
  const { me, tripId, m } = await trip(['Asha', 'Ben']);
  const r = await createExpense(db, me, tripId, exp({ split: { method: 'equal', members: [m.Owner, m.Asha, m.Ben] }, payments: [{ memberId: m.Asha, amountMinor: 10000n }] }));
  assert.equal(r.status, 'approved'); // approval mode none (solo)
  const b = await getBalances(db, me, tripId);
  const net = Object.fromEntries(b.positions.map(p => [p.name, p.netMinor]));
  assert.deepEqual(net, { Owner: '-3334', Asha: '6667', Ben: '-3333' });
  assert.equal(b.suggestions.reduce((a, s) => a + BigInt(s.amountMinor), 0n), 6667n);
  const rows = await db.query('SELECT count(*)::int n FROM expense_versions WHERE expense_id=$1', [r.expenseId]);
  assert.equal(rows[0].n, 1);
});

test('INV-11 idempotency: replay returns the first result, changed payload is CONFLICT', async () => {
  const { me, tripId, m } = await trip();
  const input = exp({ split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] });
  const a = await createExpense(db, me, tripId, input);
  const b = await createExpense(db, me, tripId, input);
  assert.deepEqual(a, b);
  assert.equal((await listExpenses(db, me, tripId)).length, 1);
  assert.equal(await code(createExpense(db, me, tripId, { ...input, description: 'Changed' })), 'CONFLICT');
});

test('INV-02 / validation: payments must total, members must belong to the trip', async () => {
  const { me, tripId, m } = await trip();
  const other = await trip();
  assert.equal(await code(createExpense(db, me, tripId, exp({ split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 9000n }] }))), 'FINANCIAL_INVARIANT_FAILED');
  assert.equal(await code(createExpense(db, me, tripId, exp({ split: { method: 'equal', members: [m.Owner, other.m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }))), 'VALIDATION_ERROR');
  assert.equal(await code(createExpense(db, me, tripId, exp({ amountMinor: 0n, split: { method: 'equal', members: [m.Owner] }, payments: [{ memberId: m.Owner, amountMinor: 0n }] }))), 'VALIDATION_ERROR');
  assert.equal(await code(createExpense(db, me, tripId, exp({ split: { method: 'percentage', members: [{ memberId: m.Owner, pct: '60' }, { memberId: m.Asha, pct: '30' }] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }))), 'VALIDATION_ERROR');
  assert.equal((await listExpenses(db, me, tripId)).length, 0); // nothing leaked from failed attempts
});

test('SEC-02 another trip is NOT_FOUND for a different actor', async () => {
  const a = await trip(); const b = await trip();
  assert.equal(await code(getBalances(db, b.me, a.tripId)), 'NOT_FOUND');
  assert.equal(await code(listExpenses(db, b.me, a.tripId)), 'NOT_FOUND');
});

test('SEC-01 / SEC-03 member permissions and flags', async () => {
  const { me, tripId, m } = await trip(['Asha']);
  const asha = await ensureProfile(db, 'Asha');
  await db.query('UPDATE trip_members SET profile_id=$1 WHERE id=$2', [asha.profileId, m.Asha]);
  const input = exp({ split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Asha, amountMinor: 10000n }] });
  const made = await createExpense(db, asha, tripId, input); // allowed by default flag
  assert.equal(await code(voidExpense(db, asha, tripId, made.expenseId, 'oops')), 'FORBIDDEN');
  assert.equal(await code(addMember(db, asha, tripId, 'Zed')), 'FORBIDDEN');
  await db.query('UPDATE trip_settings SET allow_member_expense_entry=false WHERE trip_id=$1', [tripId]);
  assert.equal(await code(createExpense(db, asha, tripId, { ...input, key: crypto.randomUUID() })), 'FORBIDDEN');
  assert.equal((await getBalances(db, asha, tripId)).positions.length, 2); // members may view balances
});

test('V11 void: positions return to zero, row and history remain', async () => {
  const { me, tripId, m } = await trip();
  const r = await createExpense(db, me, tripId, exp({ split: { method: 'equal', members: [m.Owner, m.Asha, m.Ben] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }));
  assert.equal(await code(voidExpense(db, me, tripId, r.expenseId, '  ')), 'VALIDATION_ERROR');
  await voidExpense(db, me, tripId, r.expenseId, 'entered twice');
  const b = await getBalances(db, me, tripId);
  assert.ok(b.positions.every(p => p.netMinor === '0'));
  const [v] = await db.query('SELECT count(*)::int n FROM expense_versions WHERE expense_id=$1', [r.expenseId]);
  assert.equal(v.n, 2);
  const [au] = await db.query(`SELECT count(*)::int n FROM audit_events WHERE entity_id=$1 AND action='void' AND reason='entered twice'`, [r.expenseId]);
  assert.equal(au.n, 1);
  assert.equal(await code(voidExpense(db, me, tripId, r.expenseId, 'again')), 'CONFLICT');
});

test('approval flow: pending until approved; self-approval follows the flag', async () => {
  const { me, tripId, m } = await trip();
  await db.query(`UPDATE trip_settings SET expense_approval_mode='owner', self_approval_allowed=false WHERE trip_id=$1`, [tripId]);
  const r = await createExpense(db, me, tripId, exp({ split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }));
  assert.equal(r.status, 'draft');
  assert.ok((await getBalances(db, me, tripId)).positions.every(p => p.netMinor === '0')); // drafts do not count
  await submitExpense(db, me, tripId, r.expenseId);
  assert.equal(await code(approveExpense(db, me, tripId, r.expenseId)), 'FORBIDDEN');
  await db.query('UPDATE trip_settings SET self_approval_allowed=true WHERE trip_id=$1', [tripId]);
  await approveExpense(db, me, tripId, r.expenseId);
  assert.equal((await getBalances(db, me, tripId)).positions.find(p => p.name === 'Owner')!.netMinor, '5000');
});

test('foreign currency uses a stored rate snapshot (V7 style)', async () => {
  const { me, tripId, m } = await trip();
  assert.equal(await code(createExpense(db, me, tripId, exp({ currency: 'USD', split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }))), 'VALIDATION_ERROR');
  const [rate] = await db.query<{ id: string }>(`INSERT INTO exchange_rates (trip_id, from_currency, to_currency, rate, rate_date, entered_by) VALUES ($1,'USD','INR',80,'2026-01-02',$2) RETURNING id`, [tripId, me.profileId]);
  const r = await createExpense(db, me, tripId, exp({ currency: 'USD', exchangeRateId: rate.id, split: { method: 'equal', members: [m.Owner, m.Asha] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }));
  assert.equal(r.baseAmountMinor, '800000');
  const b = await getBalances(db, me, tripId);
  assert.equal(b.positions.find(p => p.name === 'Owner')!.netMinor, '400000');
});

test('custom split, categories and response envelope', async () => {
  const { me, tripId, m } = await trip();
  const cats = await listCategories(db, me, tripId);
  assert.ok(cats.some(c => c.name === 'Food'));
  const r = await createExpense(db, me, tripId, exp({ split: { method: 'custom', members: [{ memberId: m.Owner, amountMinor: 7000n }, { memberId: m.Asha, amountMinor: 3000n }] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] }));
  assert.ok(r.expenseId);
  const bad = await respond(() => createExpense(db, me, tripId, exp({ split: { method: 'custom', members: [{ memberId: m.Owner, amountMinor: 7000n }, { memberId: m.Asha, amountMinor: 2000n }] }, payments: [{ memberId: m.Owner, amountMinor: 10000n }] })));
  assert.equal(bad.success, false);
  if (!bad.success) assert.equal(bad.error.code, 'VALIDATION_ERROR');
});
