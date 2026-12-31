import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';
import { allocate } from '../../domain/allocation.ts';
import { fundBalance } from './fundbalance.ts';

export interface RefundInput {
  key: string; expenseId: string;
  /** Money actually received back, in the expense currency. */
  amountMinor: bigint;
  /** Cancellation fee the vendor kept (information only; the loss stays with the people who were charged). */
  chargeMinor?: bigint;
  refundDate: string; reason?: string;
  receivedByMemberId?: string; receivedByFundId?: string;
}

const half = (n: bigint, d: bigint) => (n * 2n + d) / (d * 2n);

/** Record a refund on an approved expense. The refunded money is credited back to the people who were charged, in proportion to what they were charged. */
export async function recordRefund(db: Db, actor: Actor, tripId: string, input: RefundInput) {
  return db.tx(tx => idempotent(tx, 'recordRefund', actor.profileId, input.key, input, async () => {
    const a = await authorize(tx, actor, tripId, 'recordRefund');
    if (!['active', 'settling', 'reconciling'].includes(a.tripStatus)) fail('CONFLICT', 'Refunds cannot be recorded in this trip state');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if (!!input.receivedByMemberId === !!input.receivedByFundId) fail('VALIDATION_ERROR', 'Say who received the refund: a person or a fund');
    const [e] = await tx.query<any>('SELECT id, status, original_amount_minor, original_currency, base_amount_minor FROM expenses WHERE id=$1 AND trip_id=$2 FOR UPDATE', [input.expenseId, tripId]);
    if (!e) fail('NOT_FOUND', 'Expense not found');
    if (e.status !== 'approved') fail('CONFLICT', 'Only an approved expense can be refunded');
    if ((await tx.query(`SELECT 1 FROM sponsorships WHERE expense_id=$1 AND payment_status<>'cancelled'`, [input.expenseId])).length) fail('CONFLICT', 'Refunds on sponsored expenses are not supported yet. Void and re-enter the expense instead.');
    const orig = big(e.original_amount_minor), baseTotal = big(e.base_amount_minor);
    const [done] = await tx.query<{ amt: unknown; base: unknown }>(
      `SELECT COALESCE(SUM(r.amount_minor),0) AS amt, COALESCE((SELECT SUM(d.amount_minor) FROM refund_distributions d JOIN refunds r2 ON r2.id=d.refund_id WHERE r2.expense_id=$1 AND r2.status<>'cancelled'),0) AS base
         FROM refunds r WHERE r.expense_id=$1 AND r.status<>'cancelled'`, [input.expenseId]);
    const cum = big(done.amt) + input.amountMinor;
    if (cum > orig) fail('VALIDATION_ERROR', 'The refunds would be more than the expense');
    const baseNet = half(baseTotal * cum, orig) - big(done.base); // cumulative rounding: a full refund returns exactly the base total
    if (baseNet <= 0n) fail('VALIDATION_ERROR', 'Refund is too small to record');
    if (input.receivedByMemberId && !(await tx.query(`SELECT 1 FROM trip_members WHERE id=$1 AND trip_id=$2 AND status='active'`, [input.receivedByMemberId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown member');
    let holder = input.receivedByMemberId;
    if (input.receivedByFundId) {
      const [f] = await tx.query<{ holder_member_id: string; status: string }>('SELECT holder_member_id, status FROM shared_funds WHERE id=$1 AND trip_id=$2', [input.receivedByFundId, tripId]);
      if (!f || f.status === 'closed') fail('VALIDATION_ERROR', 'Fund not found or closed');
      holder = f.holder_member_id;
    }
    const al = await tx.query<{ member_id: string; base_amount_minor: unknown; sort_order: number }>(
      `SELECT a.member_id, a.base_amount_minor, m.sort_order FROM expense_allocations a JOIN trip_members m ON m.id=a.member_id WHERE a.expense_id=$1 AND a.member_id IS NOT NULL`, [input.expenseId]);
    const shares = allocate(baseNet, al.map(x => ({ id: x.member_id, sortOrder: x.sort_order, weight: big(x.base_amount_minor) })));
    const [r] = await tx.query<{ id: string }>(
      `INSERT INTO refunds (trip_id, expense_id, amount_minor, currency, cancellation_charge_minor, refund_date, received_by_member_id, received_by_fund_id, status, reason, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'received',$9,$10) RETURNING id`,
      [tripId, input.expenseId, input.amountMinor, e.original_currency, input.chargeMinor ?? 0n, input.refundDate, input.receivedByMemberId ?? null, input.receivedByFundId ?? null, input.reason ?? null, actor.profileId]);
    for (const s of shares) if (s.amount > 0n) await tx.query(`INSERT INTO refund_distributions (trip_id, refund_id, member_id, amount_minor, status) VALUES ($1,$2,$3,$4,'confirmed')`, [tripId, r.id, s.id, s.amount]);
    if (input.receivedByFundId)
      await tx.query(`INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, holder_member_id, occurred_at, recorded_by, note) VALUES ($1,$2,'refund',$3,$4,now(),$5,$6)`, [tripId, input.receivedByFundId, baseNet, holder, actor.profileId, `refund ${r.id}`]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'refund', entityId: r.id, action: 'record', after: { expense: input.expenseId, amount_minor: input.amountMinor, base_minor: baseNet } });
    return { refundId: r.id, baseAmountMinor: baseNet.toString() };
  }));
}

/** Cancel a refund recorded by mistake. Rows stay; balances ignore it. */
export async function cancelRefund(db: Db, actor: Actor, tripId: string, refundId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'recordRefund');
    const [r] = await tx.query<any>('SELECT id, status, received_by_fund_id FROM refunds WHERE id=$1 AND trip_id=$2 FOR UPDATE', [refundId, tripId]);
    if (!r) fail('NOT_FOUND', 'Refund not found');
    if (r.status === 'cancelled') fail('CONFLICT', 'Already cancelled');
    if (r.received_by_fund_id) {
      const [t] = await tx.query<any>(`SELECT id, amount_minor, holder_member_id FROM fund_transactions WHERE shared_fund_id=$1 AND transaction_type='refund' AND note=$2`, [r.received_by_fund_id, `refund ${refundId}`]);
      if (t) {
        if (big(t.amount_minor) > (await fundBalance(tx, tripId, r.received_by_fund_id))) fail('CONFLICT', 'The fund has already spent this refund');
        await tx.query(`INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, holder_member_id, related_transaction_id, occurred_at, recorded_by, note) VALUES ($1,$2,'reversal',$3,$4,$5,now(),$6,$7)`, [tripId, r.received_by_fund_id, t.amount_minor, t.holder_member_id, t.id, actor.profileId, reason.trim()]);
      }
    }
    await tx.query(`UPDATE refunds SET status='cancelled' WHERE id=$1`, [refundId]);
    await tx.query(`UPDATE refund_distributions SET status='cancelled' WHERE refund_id=$1`, [refundId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'refund', entityId: refundId, action: 'cancel', reason: reason.trim() });
    return { refundId, status: 'cancelled' };
  });
}

export async function listRefunds(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const rows = await tx.query<any>(
      `SELECT r.id, r.amount_minor, r.currency, r.status, r.refund_date::text, r.reason, e.description, COALESCE(m.display_name, f.name) AS received_by
         FROM refunds r JOIN expenses e ON e.id=r.expense_id LEFT JOIN trip_members m ON m.id=r.received_by_member_id LEFT JOIN shared_funds f ON f.id=r.received_by_fund_id
        WHERE r.trip_id=$1 ORDER BY r.created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, amount_minor: big(r.amount_minor).toString() }));
  });
}
