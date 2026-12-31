import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, equalShares, sponsorFirst, customAllocations, percentageShares } from '../src/domain/allocation.ts';
import { computePositions, emptyLedger, sumPositions, type Expense, type Positions } from '../src/domain/positions.ts';
import { suggest } from '../src/domain/settlement.ts';
import { convertMinor } from '../src/domain/fx.ts';
import { parseMinor, formatMinor, groupIndian } from '../src/domain/money.ts';
import { applyFundTx, checkAllocationSum, checkZeroSum, type FundTx } from '../src/domain/invariants.ts';

const pos = (p: Positions) => Object.fromEntries([...p].map(([k, v]) => [k, Number(v)]));
const exp = (id: string, funding: [string, bigint][], allocs: { id: string; amount: bigint }[], extra: Partial<Expense> = {}): Expense => ({
  id, status: 'approved', funding: funding.map(([party, amount]) => ({ party, amount })), allocations: allocs.map(a => ({ party: a.id, amount: a.amount })), ...extra,
});

test('V1 simple equal split', () => {
  const al = allocate(300000n, equalShares(['A', 'B', 'C']));
  assert.deepEqual(al.map(a => a.amount), [100000n, 100000n, 100000n]);
  const l = emptyLedger(); l.expenses.push(exp('e1', [['A', 300000n]], al));
  assert.deepEqual(pos(computePositions(l)), { A: 200000, B: -100000, C: -100000 });
});

test('V2 rounding: first in order gets the residual', () => {
  const al = allocate(10000n, equalShares(['A', 'B', 'C']));
  assert.deepEqual(al.map(a => a.amount), [3334n, 3333n, 3333n]);
  assert.equal(al[0].rounding, true);
  const l = emptyLedger(); l.expenses.push(exp('e', [['B', 10000n]], al));
  const p = computePositions(l);
  assert.deepEqual(pos(p), { B: 6667, A: -3334, C: -3333 });
  assert.ok(checkZeroSum(p));
});

test('V3 sponsor pays directly', () => {
  const al = sponsorFirst(1000000n, [{ id: 'X', amount: 400000n }], equalShares(['A', 'B', 'C']));
  assert.ok(checkAllocationSum(1000000n, al));
  const l = emptyLedger(); l.expenses.push(exp('h', [['X', 400000n], ['A', 600000n]], al));
  assert.deepEqual(pos(computePositions(l)), { X: 0, A: 400000, B: -200000, C: -200000 });
});

test('V4 sponsor owes later, then pays', () => {
  const al = sponsorFirst(1000000n, [{ id: 'X', amount: 400000n }], equalShares(['A', 'B', 'C']));
  const l = emptyLedger(); l.expenses.push(exp('h', [['A', 1000000n]], al));
  assert.deepEqual(pos(computePositions(l)), { A: 800000, B: -200000, C: -200000, X: -400000 });
  l.settlements.push({ from: 'X', to: 'A', amount: 400000n });
  assert.deepEqual(pos(computePositions(l)), { A: 400000, B: -200000, C: -200000, X: 0 });
});

test('V5 shared fund contributions, fund-paid expense, distribution', () => {
  const l = emptyLedger();
  for (const m of ['A', 'B', 'C']) l.fundContributions.push({ fund: 'F', party: m, holder: 'A', amount: 300000n });
  l.expenses.push(exp('e', [], allocate(600000n, equalShares(['A', 'B', 'C'])), { fundPaid: [{ fund: 'F', holder: 'A', amount: 600000n }] }));
  assert.deepEqual(pos(computePositions(l)), { A: -200000, B: 100000, C: 100000 });
  for (const m of ['A', 'B', 'C']) l.fundReturns.push({ fund: 'F', party: m, holder: 'A', amount: 100000n });
  const p = computePositions(l);
  assert.ok([...p.values()].every(v => v === 0n));
});

test('V6 partial refund distributed by original shares', () => {
  const al = allocate(1000000n, equalShares(['A', 'B', 'C', 'D']));
  const l = emptyLedger(); l.expenses.push(exp('e', [['A', 1000000n]], al));
  assert.deepEqual(pos(computePositions(l)), { A: 750000, B: -250000, C: -250000, D: -250000 });
  l.refunds.push({ receivedBy: 'A', amount: 200000n, shares: allocate(200000n, equalShares(['A', 'B', 'C', 'D'])).map(a => ({ party: a.id, amount: a.amount })) });
  const p = computePositions(l);
  assert.deepEqual(pos(p), { A: 600000, B: -200000, C: -200000, D: -200000 });
  assert.ok(checkZeroSum(p));
});

test('V7 foreign-currency settlement', () => {
  const usd = parseMinor('100', 'USD');
  assert.equal(convertMinor(usd, 'USD', 'INR', '80.00'), 800000n); // Rs 8,000.00
  const paid = convertMinor(usd, 'USD', 'INR', '79.50');
  assert.equal(paid, 795000n);
  assert.equal(800000n - paid, 5000n); // Rs 50 still outstanding
  assert.equal(convertMinor(1n, 'USD', 'JPY', '150.5'), 2n); // 1 cent -> 1.505 yen -> rounds to 2
  assert.equal(convertMinor(100n, 'INR', 'JPY', '1.5'), 2n); // 1.00 INR at 1.5 JPY -> 1.5 -> half up 2
});

test('V8 itemized', () => {
  const rows = [
    ...allocate(90000n, equalShares(['A', 'B', 'C'])),
    ...allocate(60000n, equalShares(['A', 'B'])),
    ...allocate(50000n, equalShares(['C'])),
  ];
  const by: Record<string, bigint> = {};
  for (const r of rows) by[r.id] = (by[r.id] ?? 0n) + r.amount;
  assert.deepEqual(by, { A: 60000n, B: 60000n, C: 80000n });
  const l = emptyLedger(); l.expenses.push(exp('e', [['C', 200000n]], Object.entries(by).map(([id, amount]) => ({ id, amount }))));
  assert.deepEqual(pos(computePositions(l)), { C: 120000, A: -60000, B: -60000 });
});

test('V9 treat: payer carries the whole allocation, nobody owes', () => {
  const al = customAllocations(120000n, [{ id: 'A', amount: 120000n }, { id: 'B', amount: 0n }, { id: 'C', amount: 0n }]);
  const l = emptyLedger(); l.expenses.push(exp('e', [['A', 120000n]], al));
  assert.ok([...computePositions(l).values()].every(v => v === 0n));
});

test('V10 fund overspend is rejected', () => {
  let tx: FundTx[] = [{ type: 'contribution', amount: 300000n }];
  assert.throws(() => applyFundTx(tx, { type: 'withdrawal', amount: 350000n }), /Insufficient/);
  tx = applyFundTx(tx, { type: 'withdrawal', amount: 200000n });
  assert.throws(() => applyFundTx(tx, { type: 'withdrawal', amount: 200000n }), /Insufficient/); // second of two 2,000 withdrawals
});

test('V11 void returns positions to zero', () => {
  const l = emptyLedger(); const e = exp('e', [['A', 300000n]], allocate(300000n, equalShares(['A', 'B', 'C']))); l.expenses.push(e);
  assert.notEqual(computePositions(l).get('B'), 0n);
  e.status = 'voided';
  assert.ok([...computePositions(l).values()].every(v => v === 0n));
  assert.equal(l.expenses.length, 1); // original row remains
});

test('V12 dispute hold removed from suggestions', () => {
  const p: Positions = new Map([['A', -100000n], ['B', 100000n]]);
  const r = suggest(p, ['A', 'B'], [{ from: 'A', to: 'B', amount: 40000n }]);
  assert.deepEqual(r.transfers, [{ from: 'A', to: 'B', amount: 60000n }]);
  assert.equal(r.disputed[0].amount, 40000n);
});

test('money parsing and display', () => {
  assert.equal(parseMinor('1234.5', 'INR'), 123450n);
  assert.equal(parseMinor('500', 'JPY'), 500n);
  assert.equal(parseMinor('1.234', 'KWD'), 1234n);
  assert.throws(() => parseMinor('1.234', 'INR'));
  assert.equal(formatMinor(-5n, 'INR'), '-0.05');
  assert.equal(groupIndian(formatMinor(123456750n, 'INR')), '12,34,567.50');
});

test('custom and percentage splits validate totals', () => {
  assert.throws(() => customAllocations(100n, [{ id: 'A', amount: 60n }, { id: 'B', amount: 30n }]));
  assert.throws(() => percentageShares([{ id: 'A', pct: '60' }, { id: 'B', pct: '30' }]));
  const al = allocate(10000n, percentageShares([{ id: 'A', pct: '33.333333' }, { id: 'B', pct: '33.333333' }, { id: 'C', pct: '33.333334' }]));
  assert.ok(checkAllocationSum(10000n, al));
});
