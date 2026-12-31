import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';

/** Vendors and their bills are a tracker for money owed to a shop, hotel or agency. They do not change balances by themselves:
 *  the money moves between people when you record the expense that paid the bill. */
export async function createVendor(db: Db, actor: Actor, tripId: string, input: { name: string; contact?: string }) {
  const name = input.name?.trim();
  if (!name) fail('VALIDATION_ERROR', 'Name is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageVendors');
    const [v] = await tx.query<{ id: string }>('INSERT INTO vendors (trip_id, name, contact_details) VALUES ($1,$2,$3) RETURNING id', [tripId, name, input.contact ?? null]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'vendor', entityId: v.id, action: 'create', after: { name } });
    return { vendorId: v.id };
  });
}

export interface BillInput { key: string; vendorId: string; description: string; billReference?: string; dueDate?: string; amountMinor: bigint; responsibilities?: { memberId: string; shareMinor: bigint }[] }

export async function createVendorBill(db: Db, actor: Actor, tripId: string, input: BillInput) {
  return db.tx(tx => idempotent(tx, 'createVendorBill', actor.profileId, input.key, input, async () => {
    const a = await authorize(tx, actor, tripId, 'createVendorBill');
    if (['closed', 'archived', 'cancelled'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is closed');
    if (!input.description?.trim()) fail('VALIDATION_ERROR', 'Description is required');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if (!(await tx.query('SELECT 1 FROM vendors WHERE id=$1 AND trip_id=$2', [input.vendorId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown vendor');
    const resp = input.responsibilities ?? [];
    if (resp.length) {
      if (resp.reduce((s, r) => s + r.shareMinor, 0n) !== input.amountMinor) fail('FINANCIAL_INVARIANT_FAILED', 'Responsibility shares must add up to the bill');
      const ok = await tx.query(`SELECT id FROM trip_members WHERE trip_id=$1 AND status='active' AND id = ANY($2::uuid[])`, [tripId, resp.map(r => r.memberId)]);
      if (ok.length !== resp.length) fail('VALIDATION_ERROR', 'Unknown member in responsibilities');
    }
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    if (input.billReference && (await tx.query('SELECT 1 FROM vendor_bills WHERE vendor_id=$1 AND bill_reference=$2', [input.vendorId, input.billReference])).length) fail('CONFLICT', 'This bill reference was already entered for the vendor');
    const [b] = await tx.query<{ id: string }>(
      `INSERT INTO vendor_bills (trip_id, vendor_id, description, bill_reference, due_date, amount_minor, currency, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [tripId, input.vendorId, input.description.trim(), input.billReference ?? null, input.dueDate ?? null, input.amountMinor, t.base_currency, actor.profileId]);
    for (const r of resp) await tx.query('INSERT INTO vendor_bill_responsibilities (trip_id, bill_id, member_id, share_minor) VALUES ($1,$2,$3,$4)', [tripId, b.id, r.memberId, r.shareMinor]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'vendor_bill', entityId: b.id, action: 'create', after: { amount_minor: input.amountMinor } });
    return { billId: b.id };
  }));
}

/** Record that a member paid (part of) a bill. Overpaying is refused. */
export async function payVendorBill(db: Db, actor: Actor, tripId: string, billId: string, input: { key: string; paidByMemberId: string; amountMinor: bigint }) {
  return db.tx(tx => idempotent(tx, 'payVendorBill', actor.profileId, input.key, { billId, ...input }, async () => {
    await authorize(tx, actor, tripId, 'manageVendors');
    const [b] = await tx.query<any>('SELECT amount_minor, status FROM vendor_bills WHERE id=$1 AND trip_id=$2 FOR UPDATE', [billId, tripId]);
    if (!b) fail('NOT_FOUND', 'Bill not found');
    if (['paid', 'cancelled'].includes(b.status)) fail('CONFLICT', `This bill is already ${b.status}`);
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if (!(await tx.query(`SELECT 1 FROM trip_members WHERE id=$1 AND trip_id=$2 AND status='active'`, [input.paidByMemberId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown member');
    const [p] = await tx.query<{ s: unknown }>(`SELECT COALESCE(SUM(amount_minor),0) AS s FROM vendor_payments WHERE vendor_bill_id=$1 AND status<>'reversed'`, [billId]);
    const paid = big(p.s) + input.amountMinor;
    if (paid > big(b.amount_minor)) fail('VALIDATION_ERROR', 'That is more than the bill still needs');
    const [r] = await tx.query<{ id: string }>(`INSERT INTO vendor_payments (trip_id, vendor_bill_id, amount_minor, paid_at, paid_by_member_id, recorded_by) VALUES ($1,$2,$3,now(),$4,$5) RETURNING id`, [tripId, billId, input.amountMinor, input.paidByMemberId, actor.profileId]);
    await tx.query(`UPDATE vendor_bills SET status=$2 WHERE id=$1 AND status<>'disputed'`, [billId, paid === big(b.amount_minor) ? 'paid' : 'partially_paid']);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'vendor_payment', entityId: r.id, action: 'record', after: { bill: billId, amount_minor: input.amountMinor } });
    return { paymentId: r.id, status: paid === big(b.amount_minor) ? 'paid' : 'partially_paid' };
  }));
}

export async function listVendorBills(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    const rows = await tx.query<any>(
      `SELECT b.id, b.description, b.amount_minor, b.currency, b.status, b.due_date::text, v.name AS vendor,
              COALESCE((SELECT SUM(amount_minor) FROM vendor_payments p WHERE p.vendor_bill_id=b.id AND p.status<>'reversed'),0) AS paid_minor
         FROM vendor_bills b JOIN vendors v ON v.id=b.vendor_id WHERE b.trip_id=$1 ORDER BY b.created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, amount_minor: big(r.amount_minor).toString(), paid_minor: big(r.paid_minor).toString() }));
  });
}

export async function listVendors(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    return tx.query<{ id: string; name: string }>('SELECT id, name FROM vendors WHERE trip_id=$1 ORDER BY name', [tripId]);
  });
}
