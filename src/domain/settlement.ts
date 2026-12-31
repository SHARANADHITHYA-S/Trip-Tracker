import type { Positions } from './positions.ts';

export interface Transfer { from: string; to: string; amount: bigint }
/** Disputed amount: `from` owes `to`; held out of suggestions (V12). */
export interface Hold { from: string; to: string; amount: bigint }

/** Greedy minimum-transfer suggestions. Suggestions are never stored. */
export function suggest(positions: Positions, order: string[] = [], holds: Hold[] = []): { transfers: Transfer[]; disputed: Hold[] } {
  const adj = new Map(positions);
  for (const h of holds) {
    adj.set(h.from, (adj.get(h.from) ?? 0n) + h.amount);
    adj.set(h.to, (adj.get(h.to) ?? 0n) - h.amount);
  }
  const rank = (id: string) => { const i = order.indexOf(id); return i < 0 ? 1e9 : i; };
  const cmp = (a: [string, bigint], b: [string, bigint]) =>
    a[1] === b[1] ? rank(a[0]) - rank(b[0]) || (a[0] < b[0] ? -1 : 1) : a[1] > b[1] ? -1 : 1;
  const cred = [...adj].filter(([, v]) => v > 0n).sort(cmp);
  const debt = [...adj].filter(([, v]) => v < 0n).map(([k, v]) => [k, -v] as [string, bigint]).sort(cmp);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = debt[i][1] < cred[j][1] ? debt[i][1] : cred[j][1];
    out.push({ from: debt[i][0], to: cred[j][0], amount: amt });
    debt[i][1] -= amt;
    cred[j][1] -= amt;
    if (debt[i][1] === 0n) i++;
    if (cred[j][1] === 0n) j++;
  }
  return { transfers: out, disputed: holds };
}
