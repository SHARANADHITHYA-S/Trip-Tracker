import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';
import { fundBalance } from './fundbalance.ts';
import { allocate } from '../../domain/allocation.ts';

const OPEN = ['active', 'settling', 'reconciling'];

/** A shared fund (kitty): members put money in, the holder keeps the cash, expenses can be paid from it. Fund currency = trip base currency. */
export async function createFund(db: Db, actor: Actor, tripId: string, input: { key: string; name: string; holderMemberId: string }) {
  return db.tx(tx => idempotent(tx, 'createFund', actor.profileId, input.key, input, async () => {
    const a = await authorize(tx, actor, tripId, 'manageFunds');
    if (a.tripStatus !== 'active') fail('CONFLICT', 'Funds can only be created while the trip is active');
    if (!input.name?.trim()) fail('VALIDATION_ERROR', 'Name is required');
    const h = await tx.query(`SELECT 1 FROM trip_members WHERE id=$1 AND trip_id=$2 AND status='active'`, [input.holderMemberId, tripId]);
    if (!h.length) fail('VALIDATION_ERROR', 'The holder must be an active member');
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    const [f] = await tx.query<{ id: string }>('INSERT INTO shared_funds (trip_id, name, currency, holder_member_id, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id', [tripId, input.name.trim(), t.base_currency, input.holderMemberId, actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'shared_fund', entityId: f.id, action: 'create', after: { name: input.name.trim(), holder: input.holderMemberId } });
    return { fundId: f.id };
  }));
}

async function loadFund(tx: any, tripId: string, fundId: string) {
  const [f] = await tx.query('SELECT id, holder_member_id, status, currency FROM shared_funds WHERE id=$1 AND trip_id=$2 FOR UPDATE', [fundId, tripId]);
  if (!f) fail('NOT_FOUND', 'Fund not found');
  return f as { id: string; holder_member_id: string; status: string; currency: string };
}

/** A member hands cash to the fund holder. */
export async function contributeToFund(db: Db, actor: Actor, tripId: string, fundId: string, input: { key: string; memberId: string; amountMinor: bigint; note?: string }) {
  return db.tx(tx => idempotent(tx, 'contributeToFund', actor.profileId, input.key, { fundId, ...input }, async () => {
    const a = await authorize(tx, actor, tripId, 'recordFundContribution');
    if (!OPEN.includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open');
    const f = await loadFund(tx, tripId, fundId);
    if (f.status !== 'active') fail('CONFLICT', 'The fund is not active');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if (a.role !== 'owner' && input.memberId !== a.memberId) fail('FORBIDDEN', 'You can only record your own contribution');
    if (!(await tx.query(`SELECT 1 FROM trip_members WHERE id=$1 AND trip_id=$2 AND status='active'`, [input.memberId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown member');
    const [r] = await tx.query<{ id: string }>(
      `INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, member_id, holder_member_id, occurred_at, recorded_by, note) VALUES ($1,$2,'contribution',$3,$4,$5,now(),$6,$7) RETURNING id`,
      [tripId, fundId, input.amountMinor, input.memberId, f.holder_member_id, actor.profileId, input.note ?? null]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'fund_transaction', entityId: r.id, action: 'contribute', after: { fund: fundId, member: input.memberId, amount_minor: input.amountMinor } });
    return { transactionId: r.id };
  }));
}

/** The holder pays a member back out of the fund. */
export async function withdrawFromFund(db: Db, actor: Actor, tripId: string, fundId: string, input: { key: string; memberId: string; amountMinor: bigint; note?: string }) {
  return db.tx(tx => idempotent(tx, 'withdrawFromFund', actor.profileId, input.key, { fundId, ...input }, async () => {
    const a = await authorize(tx, actor, tripId, 'manageFunds');
    if (!OPEN.includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open');
    const f = await loadFund(tx, tripId, fundId);
    if (f.status === 'closed') fail('CONFLICT', 'The fund is closed');
    if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
    if (input.amountMinor > (await fundBalance(tx, tripId, fundId))) fail('VALIDATION_ERROR', 'The fund does not hold that much');
    const [r] = await tx.query<{ id: string }>(
      `INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, member_id, holder_member_id, occurred_at, recorded_by, note) VALUES ($1,$2,'withdrawal',$3,$4,$5,now(),$6,$7) RETURNING id`,
      [tripId, fundId, input.amountMinor, input.memberId, f.holder_member_id, actor.profileId, input.note ?? null]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'fund_transaction', entityId: r.id, action: 'withdraw', after: { fund: fundId, member: input.memberId, amount_minor: input.amountMinor } });
    return { transactionId: r.id };
  }));
}

/** Hand out whatever is left in the fund and close it. 'equal' splits between everyone who put money in; 'contribution' in proportion to what each put in (net of what they got back). */
export async function distributeFund(db: Db, actor: Actor, tripId: string, fundId: string, method: 'equal' | 'contribution') {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageFunds');
    const f = await loadFund(tx, tripId, fundId);
    if (f.status === 'closed') fail('CONFLICT', 'The fund is already closed');
    const left = await fundBalance(tx, tripId, fundId);
    if (left > 0n) {
      const net = await tx.query<{ member_id: string; n: unknown; ord: number }>(
        `SELECT x.member_id, SUM(CASE WHEN x.transaction_type='contribution' THEN x.amount_minor ELSE -x.amount_minor END) AS n, MIN(m.sort_order) AS ord
           FROM fund_transactions x JOIN trip_members m ON m.id=x.member_id
          WHERE x.shared_fund_id=$1 AND x.transaction_type IN ('contribution','withdrawal') AND x.member_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM fund_transactions r WHERE r.related_transaction_id=x.id AND r.transaction_type='reversal') GROUP BY x.member_id`, [fundId]);
      const who = net.filter(r => big(r.n) > 0n);
      if (!who.length) fail('CONFLICT', 'Nobody has money in this fund to hand back (the balance came from refunds). Pay it out with "Pay someone back".');
      const parts = allocate(left, who.map(r => ({ id: r.member_id, sortOrder: r.ord, weight: method === 'equal' ? 1n : big(r.n) })));
      const [plan] = await tx.query<{ id: string }>(`INSERT INTO fund_distribution_plans (trip_id, shared_fund_id, method, status, approved_by, created_by) VALUES ($1,$2,$3,'completed',$4,$4) RETURNING id`, [tripId, fundId, method === 'equal' ? 'equal' : 'contribution_proportional', actor.profileId]);
      for (const p of parts) {
        if (p.amount <= 0n) continue;
        await tx.query(`INSERT INTO fund_distribution_lines (trip_id, plan_id, member_id, amount_minor, status, paid_at, confirmed_at) VALUES ($1,$2,$3,$4,'confirmed',now(),now())`, [tripId, plan.id, p.id, p.amount]);
        await tx.query(`INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, member_id, holder_member_id, occurred_at, recorded_by, note) VALUES ($1,$2,'withdrawal',$3,$4,$5,now(),$6,'final distribution')`, [tripId, fundId, p.amount, p.id, f.holder_member_id, actor.profileId]);
      }
    }
    await tx.query(`UPDATE shared_funds SET status='closed', closed_at=now() WHERE id=$1`, [fundId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'shared_fund', entityId: fundId, action: 'distribute_close', after: { method, distributed_minor: left } });
    return { fundId, distributedMinor: left.toString() };
  });
}

/** Undo a fund transaction recorded by mistake: adds a reversal row (nothing is edited). */
export async function reverseFundTransaction(db: Db, actor: Actor, tripId: string, transactionId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageFunds');
    const [x] = await tx.query<any>('SELECT * FROM fund_transactions WHERE id=$1 AND trip_id=$2', [transactionId, tripId]);
    if (!x || x.transaction_type === 'reversal') fail('NOT_FOUND', 'Transaction not found');
    if ((await tx.query(`SELECT 1 FROM fund_transactions WHERE related_transaction_id=$1 AND transaction_type='reversal'`, [transactionId])).length) fail('CONFLICT', 'Already reversed');
    if (x.transaction_type === 'refund') fail('CONFLICT', 'Cancel the refund instead');
    if (['contribution', 'transfer_in'].includes(x.transaction_type)) {
      const bal = await fundBalance(tx, tripId, x.shared_fund_id);
      if (big(x.amount_minor) > bal) fail('CONFLICT', 'The fund has already spent this money');
    }
    const [r] = await tx.query<{ id: string }>(
      `INSERT INTO fund_transactions (trip_id, shared_fund_id, transaction_type, amount_minor, member_id, holder_member_id, related_transaction_id, occurred_at, recorded_by, note) VALUES ($1,$2,'reversal',$3,$4,$5,$6,now(),$7,$8) RETURNING id`,
      [tripId, x.shared_fund_id, x.amount_minor, x.member_id, x.holder_member_id, transactionId, actor.profileId, reason.trim()]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'fund_transaction', entityId: r.id, action: 'reverse', reason: reason.trim() });
    return { transactionId: r.id };
  });
}

export async function listFunds(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const funds = await tx.query<any>(`SELECT f.id, f.name, f.currency, f.status, m.display_name AS holder FROM shared_funds f JOIN trip_members m ON m.id=f.holder_member_id WHERE f.trip_id=$1 ORDER BY f.created_at`, [tripId]);
    const out = [];
    for (const f of funds) {
      const txs = await tx.query<any>(
        `SELECT x.id, x.transaction_type, x.amount_minor, m.display_name AS member,
                EXISTS (SELECT 1 FROM fund_transactions r WHERE r.related_transaction_id=x.id AND r.transaction_type='reversal') AS reversed
           FROM fund_transactions x LEFT JOIN trip_members m ON m.id=x.member_id WHERE x.shared_fund_id=$1 AND x.transaction_type <> 'reversal' ORDER BY x.created_at`, [f.id]);
      out.push({ ...f, balanceMinor: (await fundBalance(tx, tripId, f.id)).toString(), transactions: txs.map((t: any) => ({ ...t, amount_minor: big(t.amount_minor).toString() })) });
    }
    return out;
  });
}
