import type { Db, Tx } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, stable } from '../audit.ts';
import { fail } from '../errors.ts';
import { computeTripPositions } from './balances.ts';
import { fundBalance } from './fundbalance.ts';
import { checkZeroSum } from '../../domain/invariants.ts';

export interface Check { code: string; ok: boolean; message: string; /** items that the owner may accept with a recorded reason */ refs?: string[] }

/** Everything that must be true before a trip can close. Pure reads. */
export async function reconciliationChecks(tx: Tx, tripId: string): Promise<Check[]> {
  const out: Check[] = [];
  const [u] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM expenses WHERE trip_id=$1 AND status IN ('draft','pending','rejected','correction_pending')`, [tripId]);
  out.push({ code: 'UNAPPROVED', ok: u.n === 0, message: u.n ? `${u.n} expense(s) are not approved yet` : 'All expenses are approved or voided' });
  const [d] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM disputes WHERE trip_id=$1 AND status IN ('open','under_review')`, [tripId]);
  out.push({ code: 'DISPUTES', ok: d.n === 0, message: d.n ? `${d.n} dispute(s) are still open` : 'No open disputes' });
  const sp = await tx.query<{ id: string }>(`SELECT s.id FROM sponsorships s JOIN expenses e ON e.id=s.expense_id AND e.status='approved' WHERE s.trip_id=$1 AND s.payment_status='expected'`, [tripId]);
  out.push({ code: 'SPONSORS', ok: !sp.length, message: sp.length ? `${sp.length} sponsor payment(s) not received` : 'All sponsor payments received', refs: sp.map(x => `sponsor:${x.id}`) });
  const vb = await tx.query<{ id: string }>(`SELECT id FROM vendor_bills WHERE trip_id=$1 AND status IN ('unpaid','partially_paid','disputed')`, [tripId]);
  out.push({ code: 'BILLS', ok: !vb.length, message: vb.length ? `${vb.length} vendor bill(s) not fully paid` : 'All vendor bills paid', refs: vb.map(x => `bill:${x.id}`) });
  const pr = await tx.query<{ id: string }>(`SELECT id FROM payment_obligations WHERE trip_id=$1 AND status IN ('open','partially_paid')`, [tripId]);
  out.push({ code: 'PROMISES', ok: !pr.length, message: pr.length ? `${pr.length} payment promise(s) are still open` : 'No open payment promises', refs: pr.map(x => `promise:${x.id}`) });
  const funds = await tx.query<{ id: string; name: string }>(`SELECT id, name FROM shared_funds WHERE trip_id=$1 AND status<>'closed'`, [tripId]);
  const open: string[] = [];
  for (const f of funds) if ((await fundBalance(tx, tripId, f.id)) !== 0n) open.push(f.name);
  out.push({ code: 'FUNDS', ok: !open.length, message: open.length ? `Fund(s) still hold money: ${open.join(', ')}. Pay it back from the fund first.` : 'No money left in funds' });
  const { members, pos } = await computeTripPositions(tx, tripId);
  out.push({ code: 'ZERO_SUM', ok: checkZeroSum(pos), message: checkZeroSum(pos) ? 'Balances add up to zero' : 'Balances do not add up to zero' });
  const inv = await tx.query<{ id: string }>(
    `SELECT e.id FROM expenses e WHERE e.trip_id=$1 AND e.status='approved' AND (
        e.original_amount_minor <> COALESCE((SELECT SUM(amount_minor) FROM expense_allocations WHERE expense_id=e.id),0)
     OR e.base_amount_minor <> COALESCE((SELECT SUM(base_amount_minor) FROM expense_allocations WHERE expense_id=e.id),0)
     OR e.original_amount_minor <> COALESCE((SELECT SUM(amount_minor) FROM expense_payments WHERE expense_id=e.id AND status<>'reversed'),0))`, [tripId]);
  out.push({ code: 'INVARIANTS', ok: !inv.length, message: inv.length ? `${inv.length} expense(s) do not add up` : 'Every expense adds up' });
  const names = new Map(members.map(m => [m.id, m.display_name]));
  const owing = [...pos].filter(([id, v]) => v !== 0n && names.has(id));
  out.push({ code: 'SETTLED', ok: !owing.length, message: owing.length ? `${owing.length} person(s) are not settled up` : 'Everyone is settled up', refs: owing.map(([id]) => `balance:${id}`) });
  const ext = [...pos].filter(([id, v]) => v !== 0n && !names.has(id));
  out.push({ code: 'OUTSIDE', ok: !ext.length, message: ext.length ? 'An outside person still owes or is owed money' : 'Nothing owed to or by outside people', refs: ext.map(([id]) => `balance:${id}`) });
  return out;
}

const EXCEPTIONAL = new Set(['SPONSORS', 'BILLS', 'SETTLED', 'OUTSIDE', 'PROMISES']);

/** Checks with exceptions applied: a failed check passes if every item was accepted with a reason. */
async function evaluate(tx: Tx, tripId: string) {
  const checks = await reconciliationChecks(tx, tripId);
  const ex = new Set((await tx.query<{ item_ref: string }>('SELECT item_ref FROM closure_exceptions WHERE trip_id=$1', [tripId])).map(x => x.item_ref));
  return checks.map(c => {
    if (c.ok || !EXCEPTIONAL.has(c.code) || !c.refs?.length) return { ...c, accepted: false };
    const left = c.refs.filter(r => !ex.has(r));
    return { ...c, accepted: left.length === 0, remaining: left };
  });
}

/** Run the checks and keep the result (append-only). Passing is needed to close. */
export async function runReconciliation(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'reconcile');
    if (!['settling', 'reconciling'].includes(a.tripStatus)) fail('CONFLICT', 'Start settling up first');
    const res = await evaluate(tx, tripId);
    const blocked = res.some(c => !c.ok && !c.accepted);
    const [r] = await tx.query<{ id: string }>(`INSERT INTO reconciliation_runs (trip_id, run_by, status, result) VALUES ($1,$2,$3,$4::jsonb) RETURNING id`, [tripId, actor.profileId, blocked ? 'blocked' : 'passed', stable(res)]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'reconciliation', entityId: r.id, action: 'run', after: { status: blocked ? 'blocked' : 'passed' } });
    return { runId: r.id, passed: !blocked, checks: res };
  });
}

/** Accept an outstanding item (a small balance, an unpaid bill) so the trip can close anyway. The reason is kept. */
export async function recordClosureException(db: Db, actor: Actor, tripId: string, itemRef: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  if (!/^(balance|bill|sponsor|promise):[0-9a-f-]{36}$/.test(itemRef)) fail('VALIDATION_ERROR', 'Unknown item');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'closeTrip');
    const [e] = await tx.query<{ id: string }>('INSERT INTO closure_exceptions (trip_id, item_ref, reason, authorized_by) VALUES ($1,$2,$3,$4) RETURNING id', [tripId, itemRef, reason.trim(), actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'closure_exception', entityId: e.id, action: 'accept', reason: reason.trim(), after: { item: itemRef } });
    return { exceptionId: e.id };
  });
}

/** The figures a final statement freezes. */
async function snapshot(tx: Tx, tripId: string) {
  const { members, pos } = await computeTripPositions(tx, tripId);
  const [t] = await tx.query<{ name: string; base_currency: string }>('SELECT name, base_currency FROM trips WHERE id=$1', [tripId]);
  const share = await tx.query<{ m: string; v: unknown }>(`SELECT COALESCE(a.member_id, a.external_party_id) AS m, SUM(a.base_amount_minor) v FROM expense_allocations a JOIN expenses e ON e.id=a.expense_id AND e.status='approved' WHERE a.trip_id=$1 GROUP BY 1`, [tripId]);
  const [tot] = await tx.query<{ n: number; v: unknown }>(`SELECT count(*)::int n, COALESCE(SUM(base_amount_minor),0) v FROM expenses WHERE trip_id=$1 AND status='approved'`, [tripId]);
  const [st] = await tx.query<{ n: number; v: unknown }>(`SELECT count(*)::int n, COALESCE(SUM(amount_minor),0) v FROM settlement_payments WHERE trip_id=$1 AND status<>'reversed'`, [tripId]);
  const s = new Map(share.map(x => [x.m, big(x.v)]));
  return {
    trip: t.name, currency: t.base_currency,
    approvedExpenses: tot.n, approvedTotalMinor: big(tot.v), settlementPayments: st.n, settledMinor: big(st.v),
    members: members.map(m => ({ id: m.id, name: m.display_name, shareMinor: s.get(m.id) ?? 0n, netMinor: pos.get(m.id) ?? 0n })),
  };
}

/** Freeze the figures as a numbered final statement. A new one supersedes the previous. */
export async function generateStatement(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'reconcile');
    if (a.tripStatus !== 'reconciling') fail('CONFLICT', 'Move the trip to reconciling first');
    const snap = await snapshot(tx, tripId);
    const [v] = await tx.query<{ n: number }>('SELECT COALESCE(MAX(version_no),0)+1 AS n FROM final_statements WHERE trip_id=$1', [tripId]);
    await tx.query(`UPDATE final_statements SET status='superseded' WHERE trip_id=$1 AND status IN ('draft','issued')`, [tripId]);
    const [s] = await tx.query<{ id: string }>(`INSERT INTO final_statements (trip_id, version_no, status, data_as_of, snapshot_data, generated_by) VALUES ($1,$2,'issued',now(),$3::jsonb,$4) RETURNING id`, [tripId, v.n, stable(snap), actor.profileId]);
    for (const m of snap.members) await tx.query(`INSERT INTO statement_confirmations (trip_id, final_statement_id, member_id, response) VALUES ($1,$2,$3,'no_response')`, [tripId, s.id, m.id]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'final_statement', entityId: s.id, action: 'issue', after: { version: v.n } });
    return { statementId: s.id, version: v.n };
  });
}

/** The owner records what each person said about the statement (people have no logins yet, so the owner enters it). */
export async function recordStatementResponse(db: Db, actor: Actor, tripId: string, statementId: string, memberId: string, response: 'confirmed' | 'disagreed' | 'acknowledged', note?: string) {
  if (response === 'disagreed' && !note?.trim()) fail('VALIDATION_ERROR', 'Say what they disagree with');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'reconcile');
    const [s] = await tx.query<{ status: string }>('SELECT status FROM final_statements WHERE id=$1 AND trip_id=$2', [statementId, tripId]);
    if (!s || s.status !== 'issued') fail('CONFLICT', 'Only the current statement can be answered');
    const r = await tx.query(`UPDATE statement_confirmations SET response=$3, response_note=$4, responded_at=now() WHERE final_statement_id=$1 AND member_id=$2 RETURNING id`, [statementId, memberId, response, note ?? null]);
    if (!r.length) fail('NOT_FOUND', 'That person is not on this statement');
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'final_statement', entityId: statementId, action: `response_${response}`, after: { member: memberId, note } });
    return { ok: true };
  });
}

export async function getStatement(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const [s] = await tx.query<any>(`SELECT id, version_no, status, data_as_of::text, snapshot_data FROM final_statements WHERE trip_id=$1 AND status IN ('issued','confirmed') ORDER BY version_no DESC LIMIT 1`, [tripId]);
    if (!s) return null;
    const conf = await tx.query<any>(`SELECT c.member_id, m.display_name, c.response, c.response_note FROM statement_confirmations c JOIN trip_members m ON m.id=c.member_id WHERE c.final_statement_id=$1 ORDER BY m.sort_order`, [s.id]);
    return { ...s, confirmations: conf };
  });
}

/** reconciling -> closed. Needs passing checks and a current final statement that nobody disagrees with. */
export async function closeTrip(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'closeTrip');
    if (a.tripStatus !== 'reconciling') fail('CONFLICT', 'The trip must be reconciling to close');
    const res = await evaluate(tx, tripId);
    const bad = res.filter(c => !c.ok && !c.accepted);
    if (bad.length) fail('CONFLICT', `Cannot close yet: ${bad.map(b => b.message).join('; ')}`);
    const [s] = await tx.query<any>(`SELECT id, snapshot_data FROM final_statements WHERE trip_id=$1 AND status='issued' ORDER BY version_no DESC LIMIT 1`, [tripId]);
    if (!s) fail('CONFLICT', 'Issue a final statement first');
    const now = stable(await snapshot(tx, tripId));
    if (now !== stable(s.snapshot_data)) fail('CONFLICT', 'The figures changed after the statement was issued. Issue a new statement.');
    const [dis] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM statement_confirmations WHERE final_statement_id=$1 AND response='disagreed'`, [s.id]);
    if (dis.n) fail('CONFLICT', 'Someone disagrees with the statement. Resolve that first.');
    await tx.query(`UPDATE final_statements SET status='confirmed', confirmed_by=$2, confirmed_at=now() WHERE id=$1`, [s.id, actor.profileId]);
    await tx.query(`UPDATE shared_funds SET status='closed', closed_at=now() WHERE trip_id=$1 AND status<>'closed'`, [tripId]);
    await tx.query(`UPDATE trips SET status='closed', updated_at=now() WHERE id=$1`, [tripId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'close', before: { status: 'reconciling' }, after: { status: 'closed' } });
    return { tripId, status: 'closed' };
  });
}

/** closed -> reconciling, with a reason. The confirmed statement is superseded. */
export async function reopenTrip(db: Db, actor: Actor, tripId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'reopenTrip');
    const r = await tx.query(`UPDATE trips SET status='reconciling', updated_at=now() WHERE id=$1 AND status='closed' RETURNING id`, [tripId]);
    if (!r.length) fail('CONFLICT', 'Only a closed trip can be reopened');
    await tx.query(`UPDATE final_statements SET status='superseded', reopened_by=$2, reopen_reason=$3 WHERE trip_id=$1 AND status='confirmed'`, [tripId, actor.profileId, reason.trim()]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'reopen', reason: reason.trim(), before: { status: 'closed' }, after: { status: 'reconciling' } });
    return { tripId, status: 'reconciling' };
  });
}

/** closed -> archived. Final. */
export async function archiveTrip(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'archiveTrip');
    const r = await tx.query(`UPDATE trips SET status='archived', updated_at=now() WHERE id=$1 AND status='closed' RETURNING id`, [tripId]);
    if (!r.length) fail('CONFLICT', 'Only a closed trip can be archived');
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'archive', before: { status: 'closed' }, after: { status: 'archived' } });
    return { tripId, status: 'archived' };
  });
}

/** draft or active trip with no money recorded -> cancelled. */
export async function cancelTrip(db: Db, actor: Actor, tripId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'closeTrip');
    if (!['draft', 'active'].includes(a.tripStatus)) fail('CONFLICT', 'Only a draft or active trip can be cancelled');
    const [n] = await tx.query<{ n: number }>(`SELECT (SELECT count(*) FROM expenses WHERE trip_id=$1 AND status='approved') + (SELECT count(*) FROM settlement_payments WHERE trip_id=$1 AND status<>'reversed') AS n`, [tripId]);
    if (Number(n.n) > 0) fail('CONFLICT', 'This trip has recorded money. Void the expenses and reverse the payments first, or settle and close it.');
    await tx.query(`UPDATE trips SET status='cancelled', updated_at=now() WHERE id=$1`, [tripId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'cancel', reason: reason.trim(), before: { status: a.tripStatus }, after: { status: 'cancelled' } });
    return { tripId, status: 'cancelled' };
  });
}
