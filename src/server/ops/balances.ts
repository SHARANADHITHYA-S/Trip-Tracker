import type { Db, Tx } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { allocate, type Share } from '../../domain/allocation.ts';
import { computePositions, emptyLedger } from '../../domain/positions.ts';
import { suggest } from '../../domain/settlement.ts';
import { checkZeroSum } from '../../domain/invariants.ts';
import { fail } from '../errors.ts';
import { disputeHolds } from './disputes.ts';

/** Load a trip's approved ledger and compute positions (no permission check; callers authorize). Base-currency minor units. */
export async function computeTripPositions(tx: Tx, tripId: string) {
  const members = await tx.query<{ id: string; display_name: string; sort_order: number }>('SELECT id, display_name, sort_order FROM trip_members WHERE trip_id=$1 ORDER BY sort_order', [tripId]);
  const exps = await tx.query<{ id: string; base_amount_minor: unknown }>(`SELECT id, base_amount_minor FROM expenses WHERE trip_id=$1 AND status='approved'`, [tripId]);
  const l = emptyLedger();
  for (const e of exps) {
    const al = await tx.query<{ member_id: string; base_amount_minor: unknown }>('SELECT COALESCE(member_id, external_party_id) AS member_id, base_amount_minor FROM expense_allocations WHERE expense_id=$1', [e.id]);
    // every funding source of every live payment: a person's own money, or a shared fund
    const src = await tx.query<{ source_type: string; source_member_id: string | null; shared_fund_id: string | null; holder: string | null; amount_minor: unknown }>(
      `SELECT f.source_type, f.source_member_id, f.shared_fund_id, sf.holder_member_id AS holder, f.amount_minor
         FROM payment_funding_sources f JOIN expense_payments p ON p.id=f.expense_payment_id LEFT JOIN shared_funds sf ON sf.id=f.shared_fund_id
        WHERE p.expense_id=$1 AND p.status <> 'reversed' ORDER BY f.created_at, f.id`, [e.id]);
    // amounts are in the expense currency; spread the base amount over sources in proportion
    const sh: Share[] = src.map((p, i) => ({ id: String(i), sortOrder: i, weight: big(p.amount_minor) }));
    const baseParts = sh.length ? allocate(big(e.base_amount_minor), sh) : [];
    const funding: { party: string; amount: bigint }[] = [];
    const fundPaid: { fund: string; holder: string; amount: bigint }[] = [];
    for (const part of baseParts) {
      const s = src[Number(part.id)];
      if (s.source_type === 'shared_fund') fundPaid.push({ fund: s.shared_fund_id!, holder: s.holder!, amount: part.amount });
      else if (s.source_member_id) funding.push({ party: s.source_member_id, amount: part.amount });
    }
    l.expenses.push({ id: e.id, status: 'approved', funding, fundPaid, allocations: al.map(a => ({ party: a.member_id, amount: big(a.base_amount_minor) })) });
  }
  // shared fund money in and out (reversed rows and their reversals cancel)
  const ft = await tx.query<{ shared_fund_id: string; transaction_type: string; amount_minor: unknown; member_id: string | null; holder_member_id: string | null }>(
    `SELECT x.shared_fund_id, x.transaction_type, x.amount_minor, x.member_id, x.holder_member_id FROM fund_transactions x
      WHERE x.trip_id=$1 AND x.transaction_type IN ('contribution','withdrawal')
        AND NOT EXISTS (SELECT 1 FROM fund_transactions r WHERE r.related_transaction_id=x.id AND r.transaction_type='reversal')`, [tripId]);
  for (const t of ft) {
    const row = { fund: t.shared_fund_id, party: t.member_id!, holder: t.holder_member_id!, amount: big(t.amount_minor) };
    (t.transaction_type === 'contribution' ? l.fundContributions : l.fundReturns).push(row);
  }
  // refunds: credited to the people who were charged; the receiver (or the fund holder) holds the cash
  const rf = await tx.query<{ id: string; receiver: string }>(
    `SELECT r.id, COALESCE(r.received_by_member_id, sf.holder_member_id) AS receiver FROM refunds r LEFT JOIN shared_funds sf ON sf.id=r.received_by_fund_id WHERE r.trip_id=$1 AND r.status <> 'cancelled'`, [tripId]);
  for (const r of rf) {
    const d = await tx.query<{ member_id: string; amount_minor: unknown }>(`SELECT member_id, amount_minor FROM refund_distributions WHERE refund_id=$1 AND status <> 'cancelled' AND member_id IS NOT NULL`, [r.id]);
    const shares = d.map(x => ({ party: x.member_id, amount: big(x.amount_minor) }));
    l.refunds.push({ receivedBy: r.receiver, amount: shares.reduce((s, x) => s + x.amount, 0n), shares });
  }
  // sponsor money that reached a member: the sponsor's debt clears and that member holds the cash
  const sr = await tx.query<{ sponsor: string; holder: string; amount: unknown }>(
    `SELECT s.external_party_id AS sponsor, s.received_by_member_id AS holder, a.base_amount_minor AS amount
       FROM sponsorships s JOIN expenses e ON e.id=s.expense_id AND e.status='approved'
       JOIN expense_allocations a ON a.expense_id=s.expense_id AND a.external_party_id=s.external_party_id
      WHERE s.trip_id=$1 AND s.payment_status='received'`, [tripId]);
  for (const s of sr) l.sponsorReceipts.push({ sponsor: s.sponsor, holder: s.holder, amount: big(s.amount) });
  const settle = await tx.query<{ from_member_id: string; to_member_id: string; amount_minor: unknown; status: string }>(
    `SELECT from_member_id, to_member_id, amount_minor, status FROM settlement_payments WHERE trip_id=$1`, [tripId]);
  for (const s of settle) l.settlements.push({ from: s.from_member_id, to: s.to_member_id, amount: big(s.amount_minor), reversed: s.status === 'reversed' });
  return { members, pos: computePositions(l) };
}

/** Balances and settlement suggestions, computed on demand from source rows (never stored). Amounts are base-currency minor units as strings. */
export async function getBalances(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const { members, pos } = await computeTripPositions(tx, tripId);
    if (!checkZeroSum(pos)) fail('FINANCIAL_INVARIANT_FAILED', 'Positions do not sum to zero');
    const ext = await tx.query<{ id: string; display_name: string }>('SELECT id, display_name FROM external_parties WHERE trip_id=$1', [tripId]);
    const name = new Map<string, string>([...members.map(m => [m.id, m.display_name] as [string, string]), ...ext.map(x => [x.id, x.display_name] as [string, string])]);
    const holds = await disputeHolds(tx, tripId);
    const { transfers } = suggest(pos, members.map(m => m.id), holds);
    return {
      positions: [
        ...members.map(m => ({ memberId: m.id, name: m.display_name, netMinor: (pos.get(m.id) ?? 0n).toString(), external: false })),
        ...ext.filter(x => (pos.get(x.id) ?? 0n) !== 0n).map(x => ({ memberId: x.id, name: x.display_name, netMinor: (pos.get(x.id) ?? 0n).toString(), external: true })),
      ],
      suggestions: transfers.map(t => ({ from: name.get(t.from), to: name.get(t.to), fromId: t.from, toId: t.to, amountMinor: t.amount.toString() })),
      onHold: holds.map(h => ({ from: name.get(h.from), to: name.get(h.to), amountMinor: h.amount.toString() })),
    };
  });
}
