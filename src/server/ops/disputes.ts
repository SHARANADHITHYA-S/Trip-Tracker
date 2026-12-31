import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';

export interface RaiseDisputeInput { expenseId?: string; settlementPaymentId?: string; vendorBillId?: string; disputedAmountMinor: bigint; reason: string; evidenceLink?: string }

const event = (tx: any, tripId: string, id: string, actor: string, type: string, details?: unknown) =>
  tx.query('INSERT INTO dispute_events (trip_id, dispute_id, actor_id, event_type, details) VALUES ($1,$2,$3,$4,$5::jsonb)', [tripId, id, actor, type, details === undefined ? null : JSON.stringify(details)]);

/** Anyone in the trip can say "this looks wrong". While open, the disputed amount is held out of settlement suggestions. */
export async function raiseDispute(db: Db, actor: Actor, tripId: string, input: RaiseDisputeInput) {
  if (!input.reason?.trim()) fail('VALIDATION_ERROR', 'Say what is wrong');
  if (input.disputedAmountMinor < 0n) fail('VALIDATION_ERROR', 'Amount cannot be negative');
  const targets = [input.expenseId, input.settlementPaymentId, input.vendorBillId].filter(Boolean);
  if (targets.length !== 1) fail('VALIDATION_ERROR', 'Choose exactly one thing to dispute');
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'raiseDispute');
    if (['closed', 'archived', 'cancelled'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is closed');
    let exists: unknown[] = [];
    if (input.expenseId) exists = await tx.query(`SELECT 1 FROM expenses WHERE id=$1 AND trip_id=$2 AND status='approved'`, [input.expenseId, tripId]);
    else if (input.settlementPaymentId) exists = await tx.query(`SELECT 1 FROM settlement_payments WHERE id=$1 AND trip_id=$2 AND status <> 'reversed'`, [input.settlementPaymentId, tripId]);
    else exists = await tx.query('SELECT 1 FROM vendor_bills WHERE id=$1 AND trip_id=$2', [input.vendorBillId, tripId]);
    if (!exists.length) fail('NOT_FOUND', 'Nothing to dispute (an expense must be approved first)');
    const [d] = await tx.query<{ id: string }>(
      `INSERT INTO disputes (trip_id, expense_id, settlement_payment_id, vendor_bill_id, raised_by, disputed_amount_minor, reason, evidence_link) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [tripId, input.expenseId ?? null, input.settlementPaymentId ?? null, input.vendorBillId ?? null, actor.profileId, input.disputedAmountMinor, input.reason.trim(), input.evidenceLink ?? null]);
    if (input.settlementPaymentId) await tx.query(`UPDATE settlement_payments SET status='disputed' WHERE id=$1 AND status IN ('recorded','confirmed')`, [input.settlementPaymentId]);
    await event(tx, tripId, d.id, actor.profileId, 'raised', { reason: input.reason.trim() });
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'dispute', entityId: d.id, action: 'raise', after: { amount_minor: input.disputedAmountMinor, reason: input.reason.trim() } });
    return { disputeId: d.id };
  });
}

/** Owner moves a dispute to review, resolves it, or rejects it. The person who raised it can withdraw it. */
export async function updateDispute(db: Db, actor: Actor, tripId: string, disputeId: string, action: 'review' | 'resolve' | 'reject' | 'withdraw', note?: string) {
  if (['resolve', 'reject'].includes(action) && !note?.trim()) fail('VALIDATION_ERROR', 'A resolution note is required');
  return db.tx(async tx => {
    const [d] = await tx.query<any>('SELECT id, status, raised_by, settlement_payment_id FROM disputes WHERE id=$1 AND trip_id=$2 FOR UPDATE', [disputeId, tripId]);
    if (!d) fail('NOT_FOUND', 'Dispute not found');
    if (action === 'withdraw') { await authorize(tx, actor, tripId, 'raiseDispute'); if (d.raised_by !== actor.profileId) fail('FORBIDDEN', 'Only the person who raised it can withdraw'); }
    else await authorize(tx, actor, tripId, 'resolveDispute');
    if (!['open', 'under_review'].includes(d.status)) fail('CONFLICT', 'This dispute is already finished');
    if (action === 'review' && d.status !== 'open') fail('CONFLICT', 'Already under review');
    const status = { review: 'under_review', resolve: 'resolved', reject: 'rejected', withdraw: 'withdrawn' }[action];
    const done = action !== 'review';
    await tx.query(`UPDATE disputes SET status=$2, reviewer_id=COALESCE(reviewer_id,$3), outcome=CASE WHEN $4 THEN $2 ELSE outcome END, resolution_note=COALESCE($5,resolution_note), resolved_at=CASE WHEN $4 THEN now() ELSE resolved_at END WHERE id=$1`, [disputeId, status, action === 'withdraw' ? null : actor.profileId, done, note?.trim() ?? null]);
    if (done && d.settlement_payment_id) await tx.query(`UPDATE settlement_payments SET status='recorded' WHERE id=$1 AND status='disputed'`, [d.settlement_payment_id]);
    await event(tx, tripId, disputeId, actor.profileId, action, note ? { note: note.trim() } : undefined);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'dispute', entityId: disputeId, action, reason: note?.trim(), before: { status: d.status }, after: { status } });
    return { disputeId, status };
  });
}

export async function listDisputes(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    const rows = await tx.query<any>(
      `SELECT d.id, d.status, d.reason, d.disputed_amount_minor, d.resolution_note, d.raised_by, COALESCE(e.description, vb.description, 'Payment between people') AS about, m.display_name AS raised_by_name
         FROM disputes d LEFT JOIN expenses e ON e.id=d.expense_id LEFT JOIN vendor_bills vb ON vb.id=d.vendor_bill_id
         LEFT JOIN trip_members m ON m.profile_id=d.raised_by AND m.trip_id=d.trip_id
        WHERE d.trip_id=$1 ORDER BY d.created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, disputed_amount_minor: big(r.disputed_amount_minor).toString() }));
  });
}

/** Open disputes on expenses become holds: the raiser's disputed amount toward the payer is left out of settlement suggestions. */
export async function disputeHolds(tx: any, tripId: string): Promise<{ from: string; to: string; amount: bigint }[]> {
  const rows = await tx.query(
    `SELECT m.id AS from_member, (SELECT p.paid_by_member_id FROM expense_payments p WHERE p.expense_id=d.expense_id AND p.status<>'reversed' ORDER BY p.amount_minor DESC, p.created_at LIMIT 1) AS to_member, d.disputed_amount_minor AS amount
       FROM disputes d JOIN trip_members m ON m.profile_id=d.raised_by AND m.trip_id=d.trip_id
      WHERE d.trip_id=$1 AND d.expense_id IS NOT NULL AND d.status IN ('open','under_review') AND d.disputed_amount_minor > 0`, [tripId]);
  return rows.filter((r: any) => r.to_member && r.to_member !== r.from_member).map((r: any) => ({ from: r.from_member, to: r.to_member, amount: big(r.amount) }));
}
