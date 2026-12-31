import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, equalShares, sponsorFirst, type Share } from '../src/domain/allocation.ts';
import { computePositions, emptyLedger, type Ledger } from '../src/domain/positions.ts';
import { suggest } from '../src/domain/settlement.ts';
import { checkAllocationSum, checkZeroSum } from '../src/domain/invariants.ts';

// Seeded generator so every run is repeatable.
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ri = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

test('INV-01 allocation always sums to total, stays within floor/ceil, is deterministic', () => {
  const r = rng(42);
  for (let n = 0; n < 2000; n++) {
    const total = BigInt(ri(r, 1, 50_000_000));
    const k = ri(r, 1, 30);
    const shares: Share[] = Array.from({ length: k }, (_, i) => ({ id: 'm' + i, sortOrder: i, weight: BigInt(ri(r, 1, 1000)) }));
    const a = allocate(total, shares);
    assert.ok(checkAllocationSum(total, a));
    const sumW = shares.reduce((x, s) => x + s.weight, 0n);
    a.forEach((row, i) => {
      const exact = total * shares[i].weight;
      assert.ok(row.amount >= exact / sumW && row.amount <= exact / sumW + 1n);
    });
    assert.deepEqual(a, allocate(total, shares));
  }
});

test('equal split never differs by more than one minor unit', () => {
  const r = rng(7);
  for (let n = 0; n < 500; n++) {
    const total = BigInt(ri(r, 0, 10_000_000));
    const a = allocate(total, equalShares(Array.from({ length: ri(r, 1, 30) }, (_, i) => 'm' + i)));
    const min = a.reduce((x, y) => (y.amount < x ? y.amount : x), a[0].amount);
    const max = a.reduce((x, y) => (y.amount > x ? y.amount : x), a[0].amount);
    assert.ok(max - min <= 1n);
  }
});

test('INV-04 positions are zero-sum and suggestions settle everyone', () => {
  const r = rng(99);
  for (let n = 0; n < 300; n++) {
    const members = Array.from({ length: ri(r, 2, 12) }, (_, i) => 'm' + i);
    const l: Ledger = emptyLedger();
    for (let e = 0; e < ri(r, 1, 40); e++) {
      const total = BigInt(ri(r, 100, 5_000_000));
      const payer = members[ri(r, 0, members.length - 1)];
      const among = members.filter(() => r() < 0.7);
      const who = among.length ? among : [payer];
      let allocs = allocate(total, equalShares(who));
      if (r() < 0.2) allocs = sponsorFirst(total, [{ id: 'X', amount: total / 4n }], equalShares(who));
      l.expenses.push({ id: 'e' + e, status: r() < 0.9 ? 'approved' : 'voided', funding: [{ party: payer, amount: total }], allocations: allocs.map(a => ({ party: a.id, amount: a.amount })) });
    }
    const p = computePositions(l);
    assert.ok(checkZeroSum(p));
    const { transfers } = suggest(p, members);
    assert.ok(transfers.length <= p.size);
    for (const t of transfers) l.settlements.push({ from: t.from, to: t.to, amount: t.amount });
    assert.ok([...computePositions(l).values()].every(v => v === 0n));
  }
});
