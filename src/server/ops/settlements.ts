import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';
import { refreshObligation } from './obligations.ts';

export interface SettlementInput { key: string; fromMemberId: string; toMemberId: string; amountMinor: bigint; method?: string; note?: string; paidAt?: string; obligationId?: string }

/** Record that one member paid another (base currency). Counts in balances immediately; the receiver can confirm. */
export async function recordSettlement(db: Db, actor: Actor, tripId: string, input: SettlementInput) {
  return db.tx(tx => idempotent(tx, 'recordSettlement', actor.profileId, input.key, input, async () => {
    const a = await authorize(tx, actor, tripId, 'recordSettlement');
    if (!['active', 'settling', 'reconciling'].includes(a.tripStatus)) fail('CONFLICT', 'Payments cannot be recorded in this trip state');
    if (input.fromMemberId === input.toMemberId) fail('VALIDATION_ERROR', 'Payer and receiver must be different people');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    const m = await tx.query<{ id: string }>(`SELECT id FROM trip_members WHERE trip_id=$1 AND status='active' AND id = ANY($2::uuid[])`, [tripId, [input.fromMemberId, input.toMemberId]]);
    if (m.length !== 2) fail('VALIDATION_ERROR', 'Unknown or inactive member');
    if (a.role !== 'owner' && ![input.fromMemberId, input.toMemberId].includes(a.memberId)) fail('FORBIDDEN', 'You can only record payments you made or received');
    if (input.obligationId) {
      const [o] = await tx.query<any>('SELECT from_member_id, to_member_id, status FROM payment_obligations WHERE id=$1 AND trip_id=$2', [input.obligationId, tripId]);
      if (!o || !['open', 'partially_paid'].includes(o.status)) fail('VALIDATION_ERROR', 'That promise is not open');
      if (o.from_member_id !== input.fromMemberId || o.to_member_id !== input.toMemberId) fail('VALIDATION_ERROR', 'The payment is between different people than the promise');
    }
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    const [s] = await tx.query<{ id: string }>(
      `INSERT INTO settlement_payments (trip_id, obligation_id, from_member_id, to_member_id, amount_minor, currency, converted_base_minor, paid_at, method, reference_note, recorded_by, status)
       VALUES ($1,$10,$2,$3,$4,$5,$4,$6,$7,$8,$9,'recorded') RETURNING id`,
      [tripId, input.fromMemberId, input.toMemberId, input.amountMinor, t.base_currency, input.paidAt ?? new Date().toISOString(), input.method ?? null, input.note ?? null, actor.profileId, input.obligationId ?? null]);
    if (input.obligationId) await refreshObligation(tx, input.obligationId);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'settlement_payment', entityId: s.id, action: 'record', after: { from: input.fromMemberId, to: input.toMemberId, amount_minor: input.amountMinor } });
    return { settlementId: s.id };
  }));
}

/** Receiver (or owner) confirms the money arrived. */
export async function confirmSettlement(db: Db, actor: Actor, tripId: string, settlementId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'recordSettlement');
    const [s] = await tx.query<{ to_member_id: string; status: string }>('SELECT to_member_id, status FROM settlement_payments WHERE id=$1 AND trip_id=$2 FOR UPDATE', [settlementId, tripId]);
    if (!s) fail('NOT_FOUND', 'Payment not found');
    if (a.role !== 'owner' && s.to_member_id !== a.memberId) fail('FORBIDDEN', 'Only the receiver can confirm');
    if (s.status !== 'recorded') fail('CONFLICT', 'Only a recorded payment can be confirmed');
    await tx.query(`UPDATE settlement_payments SET status='confirmed', confirmed_by_receiver_at=now() WHERE id=$1`, [settlementId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'settlement_payment', entityId: settlementId, action: 'confirm', before: { status: 'recorded' }, after: { status: 'confirmed' } });
    return { settlementId, status: 'confirmed' };
  });
}

/** Owner reverses a payment recorded by mistake. The row stays; balances ignore it. */
export async function reverseSettlement(db: Db, actor: Actor, tripId: string, settlementId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'reverseSettlement');
    const [s] = await tx.query<{ status: string; obligation_id: string | null }>('SELECT status, obligation_id FROM settlement_payments WHERE id=$1 AND trip_id=$2 FOR UPDATE', [settlementId, tripId]);
    if (!s) fail('NOT_FOUND', 'Payment not found');
    if (s.status === 'reversed') fail('CONFLICT', 'Already reversed');
    await tx.query(`UPDATE settlement_payments SET status='reversed' WHERE id=$1`, [settlementId]);
    if (s.obligation_id) await refreshObligation(tx, s.obligation_id);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'settlement_payment', entityId: settlementId, action: 'reverse', reason: reason.trim(), before: { status: s.status }, after: { status: 'reversed' } });
    return { settlementId, status: 'reversed' };
  });
}

export async function listSettlements(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const rows = await tx.query<any>(
      `SELECT s.id, s.amount_minor, s.currency, s.status, s.method, s.reference_note, s.paid_at::text, f.display_name AS from_name, t.display_name AS to_name
         FROM settlement_payments s JOIN trip_members f ON f.id=s.from_member_id JOIN trip_members t ON t.id=s.to_member_id
        WHERE s.trip_id=$1 ORDER BY s.created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, amount_minor: big(r.amount_minor).toString() }));
  });
}
