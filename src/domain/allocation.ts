export interface Share { id: string; sortOrder: number; weight: bigint }
export interface Alloc { id: string; amount: bigint; rounding: boolean }

/**
 * Largest-remainder allocation (D-08). Sum of results always equals total (INV-01).
 * Ties on remainder are broken by sortOrder, lower first.
 */
export function allocate(total: bigint, shares: Share[]): Alloc[] {
  if (total < 0n) throw new Error('Negative total');
  if (shares.length === 0) throw new Error('No shares');
  if (new Set(shares.map(s => s.id)).size !== shares.length) throw new Error('Duplicate share id');
  if (shares.some(s => s.weight < 0n)) throw new Error('Negative weight');
  const sumW = shares.reduce((a, s) => a + s.weight, 0n);
  if (sumW === 0n) throw new Error('All weights are zero');
  const rows = shares.map(s => {
    const n = total * s.weight;
    return { s, floor: n / sumW, rem: n % sumW };
  });
  let left = total - rows.reduce((a, r) => a + r.floor, 0n);
  const order = [...rows].sort((a, b) => (a.rem === b.rem ? a.s.sortOrder - b.s.sortOrder : a.rem > b.rem ? -1 : 1));
  const extra = new Set<string>();
  for (const r of order) {
    if (left === 0n || r.rem === 0n) break;
    extra.add(r.s.id);
    left -= 1n;
  }
  return rows.map(r => ({ id: r.s.id, amount: r.floor + (extra.has(r.s.id) ? 1n : 0n), rounding: extra.has(r.s.id) }));
}

export const equalShares = (ids: string[]): Share[] => ids.map((id, i) => ({ id, sortOrder: i, weight: 1n }));

/** Weights accepted with up to 6 decimals, scaled to integers. */
export function weightedShares(items: { id: string; weight: string | number }[]): Share[] {
  return items.map((it, i) => {
    const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(it.weight));
    if (!m) throw new Error(`Bad weight ${it.weight}`);
    return { id: it.id, sortOrder: i, weight: BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0')) };
  });
}

/** Percentages (up to 6 decimals) must total exactly 100. */
export function percentageShares(items: { id: string; pct: string }[]): Share[] {
  const s = weightedShares(items.map(i => ({ id: i.id, weight: i.pct })));
  if (s.reduce((a, x) => a + x.weight, 0n) !== 100_000_000n) throw new Error('Percentages must total 100');
  return s;
}

/** Custom amounts must total exactly the expense amount. */
export function customAllocations(total: bigint, items: { id: string; amount: bigint }[]): Alloc[] {
  if (items.reduce((a, x) => a + x.amount, 0n) !== total) throw new Error('Custom amounts must total the expense amount');
  return items.map(i => ({ id: i.id, amount: i.amount, rounding: false }));
}

/** Sponsor-first: sponsors take their rows, the residual is split among members. */
export function sponsorFirst(total: bigint, sponsors: { id: string; amount: bigint }[], members: Share[]): Alloc[] {
  const sp = sponsors.reduce((a, s) => a + s.amount, 0n);
  if (sp > total) throw new Error('Sponsor amount exceeds expense');
  if (!members.length && sp !== total) throw new Error('No members to take the residual');
  const rest = members.length ? allocate(total - sp, members) : [];
  return [...sponsors.map(s => ({ id: s.id, amount: s.amount, rounding: false })), ...rest];
}
