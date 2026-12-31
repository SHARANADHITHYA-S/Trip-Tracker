import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember } from '../src/server/ops/trips.ts';
import { createExpense, voidExpense } from '../src/server/ops/expenses.ts';
import { createFund, contributeToFund, withdrawFromFund, reverseFundTransaction, listFunds } from '../src/server/ops/funds.ts';
import { addExchangeRate, latestRateId, listExchangeRates } from '../src/server/ops/rates.ts';
import { recordRefund, cancelRefund } from '../src/server/ops/refunds.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { runInvariantCheck } from '../src/server/health.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'R3' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  return { me, tripId, owner: ownerMemberId, asha };
}
const net = async (t: any) => Object.fromEntries((await getBalances(db, t.me, t.tripId)).positions.map(p => [p.name, p.netMinor]));
const k = () => crypto.randomUUID();
const split = (t: any) => ({ method: 'equal' as const, members: [t.owner, t.asha] });

test('foreign currency expense converts once and stays zero-sum', async () => {
  const t = await trip();
  assert.equal(await code(createExpense(db, t.me, t.tripId, { key: k(), description: 'Hotel', amountMinor: 1000n, currency: 'USD', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.owner, amountMinor: 1000n }] })), 'VALIDATION_ERROR'); // no rate
  assert.equal(await code(addExchangeRate(db, t.me, t.tripId, { fromCurrency: 'INR', rate: '1', rateDate: '2026-01-01' })), 'VALIDATION_ERROR');
  assert.equal(await code(addExchangeRate(db, t.me, t.tripId, { fromCurrency: 'USD', rate: 'abc', rateDate: '2026-01-01' })), 'VALIDATION_ERROR');
  await addExchangeRate(db, t.me, t.tripId, { fromCurrency: 'USD', rate: '80', rateDate: '2026-01-01' });
  const { rateId } = await addExchangeRate(db, t.me, t.tripId, { fromCurrency: 'USD', rate: '83.5', rateDate: '2026-01-02', note: 'airport' });
  assert.equal(await latestRateId(db, t.tripId, 'USD'), rateId);
  assert.equal((await listExchangeRates(db, t.me, t.tripId)).length, 2);
  const e = await createExpense(db, t.me, t.tripId, { key: k(), description: 'Hotel', amountMinor: 1000n, currency: 'USD', expenseDate: '2026-01-02', exchangeRateId: rateId, split: split(t), payments: [{ memberId: t.owner, amountMinor: 1000n }] });
  assert.equal(e.baseAmountMinor, '83500'); // USD 10.00 -> INR 835.00
  assert.deepEqual(await net(t), { Owner: '41750', Asha: '-41750' });
  assert.equal((await runInvariantCheck(db)).ok, true);
});

test('shared fund: contribute, pay an expense from it, limits, reversal, refund into fund', async () => {
  const t = await trip();
  const { fundId } = await createFund(db, t.me, t.tripId, { key: k(), name: 'Kitty', holderMemberId: t.owner });
  await contributeToFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.asha, amountMinor: 10000n });
  const mine = await contributeToFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.owner, amountMinor: 10000n });
  assert.deepEqual(await net(t), { Owner: '-10000', Asha: '10000' }); // owner holds 20000, owes Asha 10000
  const over = { key: k(), description: 'Big', amountMinor: 25000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ fundId, amountMinor: 25000n }] };
  assert.equal(await code(createExpense(db, t.me, t.tripId, over)), 'VALIDATION_ERROR'); // fund too small
  const ex = await createExpense(db, t.me, t.tripId, { ...over, description: 'Dinner', amountMinor: 8000n, payments: [{ fundId, amountMinor: 8000n }] });
  assert.deepEqual(await net(t), { Owner: '-6000', Asha: '6000' });
  assert.equal((await listFunds(db, t.me, t.tripId))[0].balanceMinor, '12000');
  const r = await recordRefund(db, t.me, t.tripId, { key: k(), expenseId: ex.expenseId, amountMinor: 2000n, refundDate: '2026-01-03', receivedByFundId: fundId });
  assert.equal(r.baseAmountMinor, '2000');
  assert.deepEqual(await net(t), { Owner: '-7000', Asha: '7000' });
  assert.equal((await listFunds(db, t.me, t.tripId))[0].balanceMinor, '14000');
  await cancelRefund(db, t.me, t.tripId, r.refundId, 'wrong');
  assert.deepEqual(await net(t), { Owner: '-6000', Asha: '6000' });
  // owner returns Asha's contribution out of the fund, then the other contribution cannot be reversed (spent)
  await withdrawFromFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.asha, amountMinor: 4000n });
  assert.deepEqual(await net(t), { Owner: '-2000', Asha: '2000' });
  assert.equal(await code(withdrawFromFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.asha, amountMinor: 99999n })), 'VALIDATION_ERROR');
  assert.equal(await code(reverseFundTransaction(db, t.me, t.tripId, mine.transactionId, 'x')), 'CONFLICT'); // would leave the fund negative
  assert.equal((await runInvariantCheck(db)).ok, true);
});

test('refund to a person credits the people charged; cannot exceed the expense; voided fund payment frees cash', async () => {
  const t = await trip();
  const e = await createExpense(db, t.me, t.tripId, { key: k(), description: 'Flight', amountMinor: 30000n, currency: 'INR', expenseDate: '2026-01-02', split: split(t), payments: [{ memberId: t.owner, amountMinor: 30000n }] });
  assert.deepEqual(await net(t), { Owner: '15000', Asha: '-15000' });
  const base = { expenseId: e.expenseId, refundDate: '2026-01-03', receivedByMemberId: t.owner };
  await recordRefund(db, t.me, t.tripId, { key: k(), ...base, amountMinor: 10000n, chargeMinor: 500n });
  assert.deepEqual(await net(t), { Owner: '10000', Asha: '-10000' });
  assert.equal(await code(recordRefund(db, t.me, t.tripId, { key: k(), ...base, amountMinor: 20001n })), 'VALIDATION_ERROR');
  await recordRefund(db, t.me, t.tripId, { key: k(), ...base, amountMinor: 20000n });
  assert.deepEqual(await net(t), { Owner: '0', Asha: '0' });
  assert.equal(await code(recordRefund(db, t.me, t.tripId, { key: k(), ...base, amountMinor: 1n })), 'VALIDATION_ERROR');
  // fund payment then void: money is available again
  const { fundId } = await createFund(db, t.me, t.tripId, { key: k(), name: 'K', holderMemberId: t.asha });
  await contributeToFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.owner, amountMinor: 5000n });
  const fe = await createExpense(db, t.me, t.tripId, { key: k(), description: 'Taxi', amountMinor: 5000n, currency: 'INR', expenseDate: '2026-01-04', split: split(t), payments: [{ fundId, amountMinor: 5000n }] });
  assert.equal((await listFunds(db, t.me, t.tripId))[0].balanceMinor, '0');
  await voidExpense(db, t.me, t.tripId, fe.expenseId, 'duplicate');
  assert.equal((await listFunds(db, t.me, t.tripId))[0].balanceMinor, '5000');
  assert.equal((await runInvariantCheck(db)).ok, true);
});
