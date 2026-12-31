import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember, changeTripPhase, listCategories } from '../src/server/ops/trips.ts';
import { createExpense, updateDraftExpense, getExpense } from '../src/server/ops/expenses.ts';
import { recordSettlement, reverseSettlement } from '../src/server/ops/settlements.ts';
import { setBudget, removeBudget, budgetStatus } from '../src/server/ops/budgets.ts';
import { createObligation, listObligations, extendDueDate, cancelObligation, getReminders } from '../src/server/ops/obligations.ts';
import { createExternalParty } from '../src/server/ops/sponsors.ts';
import { runReconciliation } from '../src/server/ops/closure.ts';
import { updateSettings } from '../src/server/ops/settings.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { runInvariantCheck } from '../src/server/health.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
const k = () => crypto.randomUUID();
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: k(), name: 'R6' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  const ben = (await addMember(db, me, tripId, 'Ben')).memberId;
  return { me, tripId, owner: ownerMemberId, asha, ben };
}
const net = async (t: any) => Object.fromEntries((await getBalances(db, t.me, t.tripId)).positions.map(p => [p.name, p.netMinor]));
const base = (t: any, over: any = {}) => ({ key: k(), description: 'Groceries', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02', payments: [{ memberId: t.owner, amountMinor: 10000n }], ...over });

test('itemized expense: each item shared by its own people, odd cents by largest remainder', async () => {
  const t = await trip();
  const items = [
    { name: 'Wine', amountMinor: 6000n, members: [t.owner, t.asha] },
    { name: 'Juice', amountMinor: 1001n, members: [t.asha, t.ben] },
    { name: 'Bread', amountMinor: 2999n, members: [t.owner, t.asha, t.ben] },
  ];
  const e = await createExpense(db, t.me, t.tripId, base(t, { split: { method: 'itemized', items } }));
  const x = await getExpense(db, t.me, t.tripId, e.expenseId);
  const by = Object.fromEntries(x.allocations.map((a: any) => [a.memberId, a.amountMinor]));
  assert.equal(by[t.owner] + by[t.asha] + by[t.ben], 10000n);
  assert.equal(by[t.owner], 3000n + 1000n); // wine half + bread third (999.67 -> 1000)
  assert.equal(x.items.length, 3);
  assert.equal(x.allocations[0].method, 'itemized');
  const n = await net(t);
  assert.equal(BigInt(n.Owner) + BigInt(n.Asha) + BigInt(n.Ben), 0n);
  // totals must match; names required
  assert.equal(await code(createExpense(db, t.me, t.tripId, base(t, { split: { method: 'itemized', items: [{ name: 'x', amountMinor: 9999n, members: [t.owner] }] } }))), 'FINANCIAL_INVARIANT_FAILED');
  assert.equal(await code(createExpense(db, t.me, t.tripId, base(t, { split: { method: 'itemized', items: [{ name: ' ', amountMinor: 10000n, members: [t.owner] }] } }))), 'VALIDATION_ERROR');
  assert.equal(await code(createExpense(db, t.me, t.tripId, base(t, { split: { method: 'itemized', items: [{ name: 'x', amountMinor: 10000n, members: [] }] } }))), 'VALIDATION_ERROR');
  assert.equal((await runInvariantCheck(db)).ok, true);
});

test('itemized draft can be edited, with a sponsor and in a foreign currency', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const { partyId } = await createExternalParty(db, t.me, t.tripId, { name: 'Acme' });
  const items = [{ name: 'Tickets', amountMinor: 6000n, members: [t.owner, t.asha] }];
  const e = await createExpense(db, t.me, t.tripId, base(t, { amountMinor: 8000n, payments: [{ memberId: t.owner, amountMinor: 8000n }], sponsors: [{ externalPartyId: partyId, amountMinor: 2000n }], split: { method: 'itemized', items } }));
  await updateDraftExpense(db, t.me, t.tripId, e.expenseId, 1, { ...base(t, { amountMinor: 8000n, payments: [{ memberId: t.owner, amountMinor: 8000n }], sponsors: [{ externalPartyId: partyId, amountMinor: 2000n }] }), split: { method: 'itemized', items: [{ name: 'Tickets', amountMinor: 4000n, members: [t.owner] }, { name: 'Snacks', amountMinor: 2000n, members: [t.asha] }] } });
  const x = await getExpense(db, t.me, t.tripId, e.expenseId);
  assert.deepEqual(x.items.map((i: any) => i.name), ['Tickets', 'Snacks']);
  assert.equal(x.allocations.length, 2);
});

test('budgets: whole trip and per category, warning and over levels', async () => {
  const t = await trip();
  const cats = await listCategories(db, t.me, t.tripId);
  const food = cats.find(c => c.name === 'Food')!.id;
  const split = { method: 'equal' as const, members: [t.owner, t.asha] };
  assert.equal(await code(setBudget(db, t.me, t.tripId, { amountMinor: 0n })), 'VALIDATION_ERROR');
  await setBudget(db, t.me, t.tripId, { amountMinor: 20000n });
  await setBudget(db, t.me, t.tripId, { amountMinor: 25000n }); // changes, does not duplicate
  await setBudget(db, t.me, t.tripId, { categoryId: food, amountMinor: 10000n });
  let b = await budgetStatus(db, t.me, t.tripId);
  assert.equal(b.length, 2);
  assert.equal(b[0].budgetMinor, '25000');
  await createExpense(db, t.me, t.tripId, base(t, { split, categoryId: food, amountMinor: 8500n, payments: [{ memberId: t.owner, amountMinor: 8500n }] }));
  b = await budgetStatus(db, t.me, t.tripId);
  assert.deepEqual(b.map(x => [x.name, x.level]), [['Whole trip', 'ok'], ['Food', 'warning']]);
  await createExpense(db, t.me, t.tripId, base(t, { split, categoryId: food, amountMinor: 3000n, payments: [{ memberId: t.owner, amountMinor: 3000n }] }));
  b = await budgetStatus(db, t.me, t.tripId);
  assert.equal(b[1].level, 'over');
  assert.ok((await getReminders(db, t.me, t.tripId)).some(r => /Budget "Food" is over/.test(r.text)));
  await removeBudget(db, t.me, t.tripId, b[1].id);
  assert.equal((await budgetStatus(db, t.me, t.tripId)).length, 1);
});

test('payment promises: partial and full payment, reversal, due dates and reminders', async () => {
  const t = await trip();
  assert.equal(await code(createObligation(db, t.me, t.tripId, { fromMemberId: t.asha, toMemberId: t.asha, amountMinor: 1n })), 'VALIDATION_ERROR');
  const { obligationId } = await createObligation(db, t.me, t.tripId, { fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 5000n, dueDate: '2026-02-01' });
  const rem = async (d: string) => (await getReminders(db, t.me, t.tripId, d)).map(r => `${r.level}:${r.text}`);
  assert.deepEqual(await rem('2026-01-01'), []);
  assert.match((await rem('2026-01-30'))[0], /^soon:.*due to pay/);
  assert.match((await rem('2026-02-05'))[0], /^urgent:.*overdue/);
  assert.equal(await code(recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.ben, toMemberId: t.owner, amountMinor: 1n, obligationId })), 'VALIDATION_ERROR'); // wrong payer
  const p1 = await recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 2000n, obligationId });
  assert.equal((await listObligations(db, t.me, t.tripId))[0].status, 'partially_paid');
  await recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 3000n, obligationId });
  assert.equal((await listObligations(db, t.me, t.tripId))[0].status, 'paid');
  assert.deepEqual(await rem('2026-02-05'), []);
  await reverseSettlement(db, t.me, t.tripId, p1.settlementId, 'typo');
  assert.equal((await listObligations(db, t.me, t.tripId))[0].status, 'partially_paid');
  assert.equal(await code(extendDueDate(db, t.me, t.tripId, obligationId, '2026-03-01', '')), 'VALIDATION_ERROR');
  await extendDueDate(db, t.me, t.tripId, obligationId, '2026-03-01', 'asked for time');
  const [ev] = await db.query("SELECT count(*)::int n FROM obligation_events WHERE obligation_id=$1 AND event_type='due_date_extended'", [obligationId]);
  assert.equal(ev.n, 1);
  // open promise blocks closing unless accepted
  await changeTripPhase(db, t.me, t.tripId, 'settling');
  const r = await runReconciliation(db, t.me, t.tripId);
  assert.ok(r.checks.some(c => c.code === 'PROMISES' && !c.ok));
  await cancelObligation(db, t.me, t.tripId, obligationId, 'forgiven');
  assert.equal((await runReconciliation(db, t.me, t.tripId)).checks.find(c => c.code === 'PROMISES')!.ok, true);
});
