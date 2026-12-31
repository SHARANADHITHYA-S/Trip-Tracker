import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember, changeTripPhase } from '../src/server/ops/trips.ts';
import { createExpense, submitExpense, rejectExpense, updateDraftExpense, approveExpense } from '../src/server/ops/expenses.ts';
import { recordSettlement, confirmSettlement, reverseSettlement, listSettlements } from '../src/server/ops/settlements.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { updateSettings } from '../src/server/ops/settings.ts';
import { runInvariantCheck } from '../src/server/health.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'R2' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  return { me, tripId, owner: ownerMemberId, asha };
}
const exp = (t: any) => ({ key: crypto.randomUUID(), description: 'Dinner', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02',
  split: { method: 'equal' as const, members: [t.owner, t.asha] }, payments: [{ memberId: t.owner, amountMinor: 10000n }] });
const net = async (t: any) => Object.fromEntries((await getBalances(db, t.me, t.tripId)).positions.map(p => [p.name, p.netMinor]));

test('reject needs a reason, can be fixed and resubmitted', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const c = await createExpense(db, t.me, t.tripId, exp(t));
  await submitExpense(db, t.me, t.tripId, c.expenseId);
  assert.equal(await code(rejectExpense(db, t.me, t.tripId, c.expenseId, ' ')), 'VALIDATION_ERROR');
  await rejectExpense(db, t.me, t.tripId, c.expenseId, 'wrong amount');
  const { version } = await updateDraftExpense(db, t.me, t.tripId, c.expenseId, 3, { ...exp(t), amountMinor: 9000n, payments: [{ memberId: t.owner, amountMinor: 9000n }] });
  assert.equal(version, 4);
  await submitExpense(db, t.me, t.tripId, c.expenseId);
  await approveExpense(db, t.me, t.tripId, c.expenseId);
  assert.deepEqual(await net(t), { Owner: '4500', Asha: '-4500' });
});

test('settlement payment changes positions, confirm, reverse, idempotent', async () => {
  const t = await trip();
  await createExpense(db, t.me, t.tripId, exp(t)); // auto-approved: Owner +5000, Asha -5000
  const s = { key: crypto.randomUUID(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 2000n };
  const r1 = await recordSettlement(db, t.me, t.tripId, s);
  const r2 = await recordSettlement(db, t.me, t.tripId, s);
  assert.equal(r1.settlementId, r2.settlementId); // INV-11
  assert.deepEqual(await net(t), { Owner: '3000', Asha: '-3000' });
  await confirmSettlement(db, t.me, t.tripId, r1.settlementId);
  assert.equal(await code(confirmSettlement(db, t.me, t.tripId, r1.settlementId)), 'CONFLICT');
  assert.equal(await code(reverseSettlement(db, t.me, t.tripId, r1.settlementId, '')), 'VALIDATION_ERROR');
  await reverseSettlement(db, t.me, t.tripId, r1.settlementId, 'entered twice');
  assert.deepEqual(await net(t), { Owner: '5000', Asha: '-5000' });
  assert.equal((await listSettlements(db, t.me, t.tripId))[0].status, 'reversed');
  assert.equal(await code(recordSettlement(db, t.me, t.tripId, { ...s, key: 'k2', toMemberId: t.asha })), 'VALIDATION_ERROR');
  assert.equal(await code(recordSettlement(db, t.me, t.tripId, { ...s, key: 'k3', amountMinor: 0n })), 'VALIDATION_ERROR');
  assert.equal((await runInvariantCheck(db)).ok, true);
});

test('settling phase blocks new expenses and unapproved work; resume works', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const c = await createExpense(db, t.me, t.tripId, exp(t));
  assert.equal(await code(changeTripPhase(db, t.me, t.tripId, 'settling')), 'CONFLICT'); // draft exists
  await submitExpense(db, t.me, t.tripId, c.expenseId);
  await approveExpense(db, t.me, t.tripId, c.expenseId);
  await changeTripPhase(db, t.me, t.tripId, 'settling');
  assert.equal(await code(createExpense(db, t.me, t.tripId, exp(t))), 'CONFLICT');
  await recordSettlement(db, t.me, t.tripId, { key: 'a', fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 5000n });
  assert.deepEqual(await net(t), { Owner: '0', Asha: '0' });
  await changeTripPhase(db, t.me, t.tripId, 'active');
  await createExpense(db, t.me, t.tripId, exp(t));
});
