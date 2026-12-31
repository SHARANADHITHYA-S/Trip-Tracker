import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember, changeTripPhase } from '../src/server/ops/trips.ts';
import { createExpense, voidExpense } from '../src/server/ops/expenses.ts';
import { recordSettlement } from '../src/server/ops/settlements.ts';
import { createFund, contributeToFund, distributeFund, listFunds } from '../src/server/ops/funds.ts';
import { raiseDispute, updateDispute } from '../src/server/ops/disputes.ts';
import { runReconciliation, recordClosureException, generateStatement, recordStatementResponse, getStatement, closeTrip, reopenTrip, archiveTrip, cancelTrip } from '../src/server/ops/closure.ts';
import { tripSummary, exportCsv } from '../src/server/ops/reports.ts';
import { getBalances } from '../src/server/ops/balances.ts';
import { addMember as add2 } from '../src/server/ops/trips.ts';
import { updateSettings } from '../src/server/ops/settings.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
const k = () => crypto.randomUUID();
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: k(), name: 'R5' });
  await activateTrip(db, me, tripId);
  const asha = (await addMember(db, me, tripId, 'Asha')).memberId;
  return { me, tripId, owner: ownerMemberId, asha };
}
const exp = (t: any, over: any = {}) => ({ key: k(), description: 'Dinner =cmd', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02',
  split: { method: 'equal' as const, members: [t.owner, t.asha] }, payments: [{ memberId: t.owner, amountMinor: 10000n }], ...over });
const failing = (r: any) => r.checks.filter((c: any) => !c.ok && !c.accepted).map((c: any) => c.code);

test('full lifecycle: settle, reconcile, statement, close, read-only, reopen, archive', async () => {
  const t = await trip();
  await createExpense(db, t.me, t.tripId, exp(t));
  assert.equal(await code(runReconciliation(db, t.me, t.tripId)), 'CONFLICT'); // still active
  await changeTripPhase(db, t.me, t.tripId, 'settling');
  const r1 = await runReconciliation(db, t.me, t.tripId);
  assert.equal(r1.passed, false);
  assert.deepEqual(failing(r1), ['SETTLED']);
  await recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 5000n });
  await changeTripPhase(db, t.me, t.tripId, 'reconciling');
  assert.equal((await runReconciliation(db, t.me, t.tripId)).passed, true);
  assert.equal(await code(closeTrip(db, t.me, t.tripId)), 'CONFLICT'); // no statement yet
  const s = await generateStatement(db, t.me, t.tripId);
  await recordStatementResponse(db, t.me, t.tripId, s.statementId, t.asha, 'disagreed', 'dinner was 4000');
  assert.equal(await code(closeTrip(db, t.me, t.tripId)), 'CONFLICT'); // disagreement
  assert.equal(await code(recordStatementResponse(db, t.me, t.tripId, s.statementId, t.asha, 'disagreed')), 'VALIDATION_ERROR');
  const s2 = await generateStatement(db, t.me, t.tripId);
  assert.equal(s2.version, 2);
  assert.equal(await code(recordStatementResponse(db, t.me, t.tripId, s.statementId, t.asha, 'confirmed')), 'CONFLICT'); // old statement
  await recordStatementResponse(db, t.me, t.tripId, s2.statementId, t.asha, 'confirmed');
  await closeTrip(db, t.me, t.tripId);
  assert.equal((await getStatement(db, t.me, t.tripId))!.status, 'confirmed');
  // closed = read-only
  assert.equal(await code(createExpense(db, t.me, t.tripId, exp(t))), 'CONFLICT');
  assert.equal(await code(recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 1n })), 'CONFLICT');
  assert.equal(await code(updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' })), 'CONFLICT');
  assert.equal(await code(addMember(db, t.me, t.tripId, 'Late')), 'CONFLICT');
  await getBalances(db, t.me, t.tripId); // reading still works
  await reopenTrip(db, t.me, t.tripId, 'forgot a taxi');
  assert.equal((await getStatement(db, t.me, t.tripId)), null);
  assert.equal(await code(closeTrip(db, t.me, t.tripId)), 'CONFLICT'); // needs a new statement
  const s3 = await generateStatement(db, t.me, t.tripId);
  await closeTrip(db, t.me, t.tripId);
  await archiveTrip(db, t.me, t.tripId);
  assert.equal(await code(reopenTrip(db, t.me, t.tripId, 'x')), 'CONFLICT');
  assert.ok(s3.version === 3);
});

test('figures changing after the statement block closing; exceptions allow a small leftover', async () => {
  const t = await trip();
  const e = await createExpense(db, t.me, t.tripId, exp(t));
  await changeTripPhase(db, t.me, t.tripId, 'settling');
  await changeTripPhase(db, t.me, t.tripId, 'reconciling');
  const r = await runReconciliation(db, t.me, t.tripId);
  assert.equal(r.passed, false);
  const ref = r.checks.find(c => c.code === 'SETTLED')!.refs!;
  assert.equal(ref.length, 2);
  assert.equal(await code(recordClosureException(db, t.me, t.tripId, ref[0], '')), 'VALIDATION_ERROR');
  assert.equal(await code(recordClosureException(db, t.me, t.tripId, 'balance:nope', 'x')), 'VALIDATION_ERROR');
  for (const x of ref) await recordClosureException(db, t.me, t.tripId, x, 'Asha will pay in cash later');
  assert.equal((await runReconciliation(db, t.me, t.tripId)).passed, true);
  await generateStatement(db, t.me, t.tripId);
  await voidExpense(db, t.me, t.tripId, e.expenseId, 'duplicate'); // change after the statement
  assert.equal(await code(closeTrip(db, t.me, t.tripId)), 'CONFLICT');
  await generateStatement(db, t.me, t.tripId);
  await closeTrip(db, t.me, t.tripId);
});

test('open dispute and fund money block closing; distributing the fund clears it', async () => {
  const t = await trip();
  const e = await createExpense(db, t.me, t.tripId, exp(t));
  const { fundId } = await createFund(db, t.me, t.tripId, { key: k(), name: 'Kitty', holderMemberId: t.owner });
  await contributeToFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.owner, amountMinor: 3000n });
  await contributeToFund(db, t.me, t.tripId, fundId, { key: k(), memberId: t.asha, amountMinor: 1000n });
  const { disputeId } = await raiseDispute(db, t.me, t.tripId, { expenseId: e.expenseId, disputedAmountMinor: 0n, reason: 'check' });
  await recordSettlement(db, t.me, t.tripId, { key: k(), fromMemberId: t.asha, toMemberId: t.owner, amountMinor: 5000n });
  await changeTripPhase(db, t.me, t.tripId, 'settling');
  await changeTripPhase(db, t.me, t.tripId, 'reconciling');
  let r = await runReconciliation(db, t.me, t.tripId);
  assert.deepEqual(failing(r).sort(), ['DISPUTES', 'FUNDS', 'SETTLED']);
  await updateDispute(db, t.me, t.tripId, disputeId, 'resolve', 'fine');
  await distributeFund(db, t.me, t.tripId, fundId, 'contribution'); // owner gets 3000, Asha 1000 back
  assert.equal((await listFunds(db, t.me, t.tripId))[0].balanceMinor, '0');
  assert.equal(await code(distributeFund(db, t.me, t.tripId, fundId, 'equal')), 'CONFLICT'); // already closed
  r = await runReconciliation(db, t.me, t.tripId);
  assert.equal(r.passed, true); // paid back in full: everyone is settled and the fund is empty
  const pos = Object.fromEntries((await getBalances(db, t.me, t.tripId)).positions.map(p => [p.name, p.netMinor]));
  assert.deepEqual(pos, { Owner: '0', Asha: '0' });
});

test('cancel only when no money is recorded; reports and CSV are safe', async () => {
  const t = await trip();
  assert.equal(await code(cancelTrip(db, t.me, t.tripId, '')), 'VALIDATION_ERROR');
  const c = await createExpense(db, t.me, t.tripId, exp(t, { description: '=cmd' }));
  assert.equal(await code(cancelTrip(db, t.me, t.tripId, 'changed plans')), 'CONFLICT');
  const sum = await tripSummary(db, t.me, t.tripId);
  assert.equal(sum.totalMinor, '10000');
  assert.deepEqual(sum.byPerson.map(p => p.shareMinor), ['5000', '5000']);
  const csv = await exportCsv(db, t.me, t.tripId, 'expenses');
  assert.match(csv, /'=cmd/); // formula text is neutralised
  assert.match(csv, /100\.00/);
  await voidExpense(db, t.me, t.tripId, c.expenseId, 'wrong trip');
  await cancelTrip(db, t.me, t.tripId, 'changed plans');
  assert.equal(await code(createExpense(db, t.me, t.tripId, exp(t))), 'CONFLICT');
});
