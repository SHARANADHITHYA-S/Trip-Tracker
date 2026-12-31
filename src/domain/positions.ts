// Net position per party (member, external party, fund holder). Positive = is owed, negative = owes.
// Position = DirectFunding + FundContributed - FundReturned - FundCashHeld - Responsibility
//          + RefundShare - RefundCashHeld - SponsorCashHeld + SettlementPaid - SettlementReceived
export type Status = 'draft' | 'pending' | 'approved' | 'rejected' | 'voided' | 'correction_pending';

export interface Expense {
  id: string;
  status: Status;
  allocations: { party: string; amount: bigint }[];
  /** Direct funding by a party (member money or external payer/sponsor). Fund-paid amounts are NOT direct funding. */
  funding: { party: string; amount: bigint }[];
  /** Amount paid from a shared fund (reduces cash held by the fund holder). */
  fundPaid?: { fund: string; holder: string; amount: bigint }[];
}
export interface Ledger {
  expenses: Expense[];
  fundContributions: { fund: string; party: string; holder: string; amount: bigint }[];
  /** Holder pays party back out of fund cash. */
  fundReturns: { fund: string; party: string; holder: string; amount: bigint }[];
  refunds: { receivedBy: string; amount: bigint; shares: { party: string; amount: bigint }[] }[];
  sponsorReceipts: { sponsor: string; holder: string; amount: bigint }[];
  settlements: { from: string; to: string; amount: bigint; reversed?: boolean }[];
}
export const emptyLedger = (): Ledger => ({ expenses: [], fundContributions: [], fundReturns: [], refunds: [], sponsorReceipts: [], settlements: [] });
export type Positions = Map<string, bigint>;

const add = (m: Positions, k: string, v: bigint) => m.set(k, (m.get(k) ?? 0n) + v);

export function computePositions(l: Ledger): Positions {
  const p: Positions = new Map();
  const official = l.expenses.filter(e => e.status === 'approved'); // only approved, non-voided expenses count
  for (const e of official) {
    for (const f of e.funding) add(p, f.party, f.amount);
    for (const a of e.allocations) add(p, a.party, -a.amount);
  }
  // Fund cash held per holder: contributions in, minus returns out, minus fund-paid expenses.
  const held: Positions = new Map();
  for (const c of l.fundContributions) { add(p, c.party, c.amount); add(held, c.holder, c.amount); }
  for (const r of l.fundReturns) { add(p, r.party, -r.amount); add(held, r.holder, -r.amount); }
  for (const e of official) for (const fp of e.fundPaid ?? []) add(held, fp.holder, -fp.amount);
  for (const [h, v] of held) add(p, h, -v);
  for (const r of l.refunds) {
    for (const s of r.shares) add(p, s.party, s.amount);
    add(p, r.receivedBy, -r.amount);
  }
  for (const s of l.sponsorReceipts) { add(p, s.sponsor, s.amount); add(p, s.holder, -s.amount); }
  for (const s of l.settlements) { if (!s.reversed) { add(p, s.from, s.amount); add(p, s.to, -s.amount); } }
  return p;
}
export const sumPositions = (p: Positions): bigint => [...p.values()].reduce((a, b) => a + b, 0n);
