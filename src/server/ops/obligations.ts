import type { Db, Tx } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';

/** "Asha will pay Me 500 by 5 Jan": a promise with a due date. Payments recorded against it move it to partly paid / paid. */
export async function createObligation(db: Db, actor: Actor, tripId: string, input: { fromMemberId: string; toMemberId: string; amountMinor: bigint; dueDate?: string; note?: string }) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'manageObligations');
    if (!['active', 'settling', 'reconciling'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open');
    if (input.fromMemberId === input.toMemberId) fail('VALIDATION_ERROR', 'Choose two different people');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if ((await tx.query(`SELECT id FROM trip_members WHERE trip_id=$1 AND status='active' AND id = ANY($2::uuid[])`, [tripId, [input.fromMemberId, input.toMemberId]])).length !== 2) fail('VALIDATION_ERROR', 'Unknown member');
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    const [o] = await tx.query<{ id: string }>(`INSERT INTO payment_obligations (trip_id, kind, from_member_id, to_member_id, amount_minor, currency, due_date, note, created_by) VALUES ($1,'settlement',$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [tripId, input.fromMemberId, input.toMemberId, input.amountMinor, t.base_currency, input.dueDate ?? null, input.note ?? null, actor.profileId]);
    await tx.query(`INSERT INTO obligation_events (trip_id, obligation_id, event_type, new_due_date, actor_id) VALUES ($1,$2,'created',$3,$4)`, [tripId, o.id, input.dueDate ?? null, actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'payment_obligation', entityId: o.id, action: 'create', after: { amount_minor: input.amountMinor, due: input.dueDate } });
    return { obligationId: o.id };
  });
}

/** Re-work an obligation's status from the payments recorded against it (not reversed). */
export async function refreshObligation(tx: Tx, obligationId: string) {
  const [o] = await tx.query<any>('SELECT amount_minor, status FROM payment_obligations WHERE id=$1', [obligationId]);
  if (!o || o.status === 'cancelled') return;
  const [p] = await tx.query<{ s: unknown }>(`SELECT COALESCE(SUM(amount_minor),0) AS s FROM settlement_payments WHERE obligation_id=$1 AND status<>'reversed'`, [obligationId]);
  const paid = big(p.s);
  const status = paid >= big(o.amount_minor) ? 'paid' : paid > 0n ? 'partially_paid' : 'open';
  if (status !== o.status) await tx.query('UPDATE payment_obligations SET status=$2 WHERE id=$1', [obligationId, status]);
}

export async function extendDueDate(db: Db, actor: Actor, tripId: string, obligationId: string, newDate: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageObligations');
    const [o] = await tx.query<any>('SELECT status, due_date::text AS due FROM payment_obligations WHERE id=$1 AND trip_id=$2 FOR UPDATE', [obligationId, tripId]);
    if (!o) fail('NOT_FOUND', 'Not found');
    if (!['open', 'partially_paid'].includes(o.status)) fail('CONFLICT', 'This promise is finished');
    await tx.query('UPDATE payment_obligations SET due_date=$2 WHERE id=$1', [obligationId, newDate]);
    await tx.query(`INSERT INTO obligation_events (trip_id, obligation_id, event_type, old_due_date, new_due_date, reason, actor_id) VALUES ($1,$2,'due_date_extended',$3,$4,$5,$6)`, [tripId, obligationId, o.due, newDate, reason.trim(), actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'payment_obligation', entityId: obligationId, action: 'extend', reason: reason.trim(), before: { due: o.due }, after: { due: newDate } });
    return { obligationId };
  });
}

export async function cancelObligation(db: Db, actor: Actor, tripId: string, obligationId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageObligations');
    const r = await tx.query(`UPDATE payment_obligations SET status='cancelled' WHERE id=$1 AND trip_id=$2 AND status IN ('open','partially_paid') RETURNING id`, [obligationId, tripId]);
    if (!r.length) fail('CONFLICT', 'Only an open promise can be cancelled');
    await tx.query(`INSERT INTO obligation_events (trip_id, obligation_id, event_type, reason, actor_id) VALUES ($1,$2,'cancelled',$3,$4)`, [tripId, obligationId, reason.trim(), actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'payment_obligation', entityId: obligationId, action: 'cancel', reason: reason.trim() });
    return { obligationId };
  });
}

export async function listObligations(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const rows = await tx.query<any>(
      `SELECT o.id, o.from_member_id, o.to_member_id, o.amount_minor, o.currency, o.status, o.due_date::text AS due, o.note, f.display_name AS from_name, t.display_name AS to_name,
              COALESCE((SELECT SUM(amount_minor) FROM settlement_payments s WHERE s.obligation_id=o.id AND s.status<>'reversed'),0) AS paid
         FROM payment_obligations o JOIN trip_members f ON f.id=o.from_member_id JOIN trip_members t ON t.id=o.to_member_id WHERE o.trip_id=$1 ORDER BY o.created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, amount_minor: big(r.amount_minor).toString(), paid: big(r.paid).toString() }));
  });
}

export interface Reminder { level: 'urgent' | 'soon' | 'info'; text: string }

/** Things that need attention, worked out on demand (nothing is stored, so nothing goes stale). */
export async function getReminders(db: Db, actor: Actor, tripId: string, today = new Date().toISOString().slice(0, 10)): Promise<Reminder[]> {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'viewTrip');
    const out: Reminder[] = [];
    if (['closed', 'archived', 'cancelled'].includes(a.tripStatus)) return out;
    const soon = new Date(Date.parse(today) + 3 * 864e5).toISOString().slice(0, 10);
    const ob = await tx.query<any>(`SELECT o.due_date::text AS due, f.display_name AS f, t.display_name AS t, o.amount_minor FROM payment_obligations o JOIN trip_members f ON f.id=o.from_member_id JOIN trip_members t ON t.id=o.to_member_id
        WHERE o.trip_id=$1 AND o.status IN ('open','partially_paid') AND o.due_date IS NOT NULL AND o.due_date <= $2 ORDER BY o.due_date`, [tripId, soon]);
    for (const o of ob) out.push(o.due < today ? { level: 'urgent', text: `${o.f} was due to pay ${o.t} on ${o.due} (overdue)` } : { level: 'soon', text: `${o.f} is due to pay ${o.t} by ${o.due}` });
    const bills = await tx.query<any>(`SELECT b.description, b.due_date::text AS due FROM vendor_bills b WHERE b.trip_id=$1 AND b.status IN ('unpaid','partially_paid') AND b.due_date IS NOT NULL AND b.due_date <= $2 ORDER BY b.due_date`, [tripId, soon]);
    for (const b of bills) out.push(b.due < today ? { level: 'urgent', text: `Bill "${b.description}" was due ${b.due} (overdue)` } : { level: 'soon', text: `Bill "${b.description}" is due ${b.due}` });
    if (a.role === 'owner') {
      const [p] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM expenses WHERE trip_id=$1 AND status='pending'`, [tripId]);
      if (p.n) out.push({ level: 'soon', text: `${p.n} expense(s) are waiting for your approval` });
      const [d] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM disputes WHERE trip_id=$1 AND status IN ('open','under_review')`, [tripId]);
      if (d.n) out.push({ level: 'soon', text: `${d.n} dispute(s) are open` });
      const [s] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM sponsorships s JOIN expenses e ON e.id=s.expense_id AND e.status='approved' WHERE s.trip_id=$1 AND s.payment_status='expected'`, [tripId]);
      if (s.n) out.push({ level: 'info', text: `${s.n} sponsor payment(s) not received yet` });
      const bud = await tx.query<any>(
        `SELECT COALESCE(c.name,'Whole trip') AS name, b.amount_minor,
                (SELECT COALESCE(SUM(e.base_amount_minor),0) FROM expenses e WHERE e.trip_id=b.trip_id AND e.status='approved' AND (b.category_id IS NULL OR e.category_id=b.category_id)) AS spent
           FROM trip_budgets b LEFT JOIN expense_categories c ON c.id=b.category_id WHERE b.trip_id=$1`, [tripId]);
      for (const b of bud) { const pct = Number((big(b.spent) * 100n) / big(b.amount_minor)); if (pct > 100) out.push({ level: 'urgent', text: `Budget "${b.name}" is over (${pct}%)` }); else if (pct >= 80) out.push({ level: 'soon', text: `Budget "${b.name}" is at ${pct}%` }); }
    }
    return out;
  });
}
