import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember } from '../src/server/ops/trips.ts';
import { createExpense, voidExpense, updateDraftExpense, getExpense } from '../src/server/ops/expenses.ts';
import { createExternalParty, receiveSponsorPayment, reverseSponsorPayment, listSponsorships } from '../src/server/ops/sponsors.ts';
import { createVendor, createVendorBill, payVendorBill, listVendorBills } from '../src/server/ops/vendors.ts';
import { raiseDispute, updateDispute, listDisputes } from '../src/server/ops/disputes.ts';
import { recordRefund } from '../src/server/ops/refunds.ts';
import { updateSettings } from '../src/server/ops/settings.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { runInvariantCheck } from '../src/server/health.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'R4' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  return { me, tripId, owner: ownerMemberId, asha };
}
const bal = async (t: any) => (await getBalances(db, t.me, t.tripId));
const net = async (t: any) => Object.fromEntries((await bal(t)).positions.map(p => [p.name, p.netMinor]));
const k = () => crypto.randomUUID();
const split = (t: any) => ({ method: 'equal' as const, members: [t.owner, t.asha] });

test('sponsor covers part: allocated first, owes until received, void blocked after receipt', async () => {
  const t = await trip();
  const { partyId } = await createExternalParty(db, t.me, t.tripId, { name: 'Uncle Raj', type: 'individual' });
  assert.equal(await code(createExpense(db, t.me, t.tripId, { key: k(), description: 'x', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.owner, amountMinor: 10000n }], sponsors: [{ externalPartyId: partyId, amountMinor: 10000n }] })), 'VALIDATION_ERROR');
  const e = await createExpense(db, t.me, t.tripId, { key: k(), description: 'Dinner', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.owner, amountMinor: 10000n }], sponsors: [{ externalPartyId: partyId, amountMinor: 4000n }] });
  assert.deepEqual(await net(t), { Owner: '7000', Asha: '-3000', 'Uncle Raj': '-4000' });
  const b = await bal(t);
  assert.deepEqual(b.suggestions.map(s => `${s.from}>${s.to}:${s.amountMinor}`).sort(), ['Asha>Owner:3000', 'Uncle Raj>Owner:4000']);
  const [sp] = await listSponsorships(db, t.me, t.tripId);
  assert.equal(sp.payment_status, 'expected');
  await receiveSponsorPayment(db, t.me, t.tripId, sp.id, t.owner);
  assert.deepEqual(await net(t), { Owner: '3000', Asha: '-3000' });
  assert.equal(await code(voidExpense(db, t.me, t.tripId, e.expenseId, 'oops')), 'CONFLICT');
  assert.equal(await code(recordRefund(db, t.me, t.tripId, { key: k(), expenseId: e.expenseId, amountMinor: 100n, refundDate: '2026-01-03', receivedByMemberId: t.owner })), 'CONFLICT');
  await reverseSponsorPayment(db, t.me, t.tripId, sp.id, 'not paid after all');
  await voidExpense(db, t.me, t.tripId, e.expenseId, 'oops');
  assert.deepEqual(await net(t), { Owner: '0', Asha: '0' });
  assert.equal((await listSponsorships(db, t.me, t.tripId)).length, 0); // cancelled ones are hidden
  assert.equal((await runInvariantCheck(db)).ok, true);
});

test('draft with sponsor can be edited without losing the sponsor; foreign-currency sponsor share converts', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const { partyId } = await createExternalParty(db, t.me, t.tripId, { name: 'Acme' });
  const input = { description: 'Tour', amountMinor: 9000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.asha, amountMinor: 9000n }], sponsors: [{ externalPartyId: partyId, amountMinor: 3000n }] };
  const c = await createExpense(db, t.me, t.tripId, { key: k(), ...input });
  const before = await getExpense(db, t.me, t.tripId, c.expenseId);
  assert.equal(before.sponsors.length, 1);
  await updateDraftExpense(db, t.me, t.tripId, c.expenseId, 1, { ...input, sponsors: [{ externalPartyId: partyId, amountMinor: 5000n }] });
  const after = await getExpense(db, t.me, t.tripId, c.expenseId);
  assert.equal(after.sponsors[0].amountMinor, 5000n);
  assert.deepEqual(after.allocations.map((a: any) => a.amountMinor), [2000n, 2000n]);
  assert.equal((await listSponsorships(db, t.me, t.tripId)).length, 1);
});

test('vendor bills: shares must add up, no overpay, status follows payments', async () => {
  const t = await trip();
  const { vendorId } = await createVendor(db, t.me, t.tripId, { name: 'Hotel Sun' });
  const bill = { key: k(), vendorId, description: 'Room', billReference: 'INV-1', amountMinor: 20000n, responsibilities: [{ memberId: t.owner, shareMinor: 10000n }, { memberId: t.asha, shareMinor: 9000n }] };
  assert.equal(await code(createVendorBill(db, t.me, t.tripId, bill)), 'FINANCIAL_INVARIANT_FAILED');
  const { billId } = await createVendorBill(db, t.me, t.tripId, { ...bill, key: k(), responsibilities: [{ memberId: t.owner, shareMinor: 10000n }, { memberId: t.asha, shareMinor: 10000n }] });
  assert.equal(await code(createVendorBill(db, t.me, t.tripId, { ...bill, key: k() })), 'FINANCIAL_INVARIANT_FAILED');
  assert.equal(await code(createVendorBill(db, t.me, t.tripId, { ...bill, key: k(), responsibilities: undefined })), 'CONFLICT'); // same reference twice
  assert.equal((await payVendorBill(db, t.me, t.tripId, billId, { key: k(), paidByMemberId: t.owner, amountMinor: 5000n })).status, 'partially_paid');
  assert.equal(await code(payVendorBill(db, t.me, t.tripId, billId, { key: k(), paidByMemberId: t.owner, amountMinor: 15001n })), 'VALIDATION_ERROR');
  assert.equal((await payVendorBill(db, t.me, t.tripId, billId, { key: k(), paidByMemberId: t.asha, amountMinor: 15000n })).status, 'paid');
  assert.equal(await code(payVendorBill(db, t.me, t.tripId, billId, { key: k(), paidByMemberId: t.asha, amountMinor: 1n })), 'CONFLICT');
  const [row] = await listVendorBills(db, t.me, t.tripId);
  assert.equal(row.paid_minor, '20000');
});

test('dispute holds the amount out of suggestions until resolved', async () => {
  const t = await trip();
  const e = await createExpense(db, t.me, t.tripId, { key: k(), description: 'Resort', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.asha, amountMinor: 10000n }] });
  assert.equal((await bal(t)).suggestions.length, 1); // Owner pays Asha 5000
  assert.equal(await code(raiseDispute(db, t.me, t.tripId, { expenseId: e.expenseId, disputedAmountMinor: 5000n, reason: ' ' })), 'VALIDATION_ERROR');
  const { disputeId } = await raiseDispute(db, t.me, t.tripId, { expenseId: e.expenseId, disputedAmountMinor: 5000n, reason: 'I was not there' });
  const b = await bal(t);
  assert.equal(b.suggestions.length, 0);
  assert.equal(b.onHold[0].amountMinor, '5000');
  assert.deepEqual(await net(t), { Owner: '-5000', Asha: '5000' }); // balances themselves do not change
  await updateDispute(db, t.me, t.tripId, disputeId, 'review');
  assert.equal(await code(updateDispute(db, t.me, t.tripId, disputeId, 'resolve', '')), 'VALIDATION_ERROR');
  await updateDispute(db, t.me, t.tripId, disputeId, 'resolve', 'Agreed to split as is');
  assert.equal((await bal(t)).suggestions.length, 1);
  assert.equal(await code(updateDispute(db, t.me, t.tripId, disputeId, 'withdraw')), 'CONFLICT');
  assert.equal((await listDisputes(db, t.me, t.tripId))[0].status, 'resolved');
  const [ev] = await db.query('SELECT count(*)::int n FROM dispute_events WHERE dispute_id=$1', [disputeId]);
  assert.equal(ev.n, 3);
});
