import type { Db, Tx } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';
import { allocate, customAllocations, percentageShares, weightedShares, equalShares, type Share } from '../../domain/allocation.ts';
import { convertMinor } from '../../domain/fx.ts';
import { checkAllocationSum, checkFundingSum } from '../../domain/invariants.ts';
import { fundBalance } from './fundbalance.ts';

export type SplitInput =
  | { method: 'equal'; members: string[] }
  | { method: 'weighted'; members: { memberId: string; weight: string }[] }
  | { method: 'percentage'; members: { memberId: string; pct: string }[] }
  | { method: 'custom'; members: { memberId: string; amountMinor: bigint }[] }
  /** Each item is shared equally between its own people. */
  | { method: 'itemized'; items: { name: string; amountMinor: bigint; members: string[] }[] };

export interface CreateExpenseInput {
  key: string; description: string; amountMinor: bigint; currency: string; expenseDate: string;
  categoryId?: string; notes?: string;
  split: SplitInput;
  /** Who physically paid, in the expense currency. Must total the expense amount. */
  payments: { memberId?: string; fundId?: string; amountMinor: bigint }[];
  /** Required when the expense currency differs from the trip base currency. */
  exchangeRateId?: string;
  /** Outside people covering part of the expense. They are allocated first; the rest is split among the members. */
  sponsors?: { externalPartyId: string; amountMinor: bigint }[];
}

const ids = (s: SplitInput): string[] => (s.method === 'itemized' ? [...new Set(s.items.flatMap(i => i.members))] : s.method === 'equal' ? s.members : s.members.map(m => m.memberId));

function shares(s: SplitInput): { sh: Share[]; custom?: bigint[] } {
  if (s.method === 'equal') return { sh: equalShares(s.members) };
  if (s.method === 'weighted') return { sh: weightedShares(s.members.map(m => ({ id: m.memberId, weight: m.weight }))) };
  if (s.method === 'percentage') return { sh: percentageShares(s.members.map(m => ({ id: m.memberId, pct: m.pct }))) };
  if (s.method === 'itemized') throw new Error('itemized is handled separately');
  return { sh: s.members.map((m, i) => ({ id: m.memberId, sortOrder: i, weight: m.amountMinor })), custom: s.members.map(m => m.amountMinor) };
}

/** API-010 Create expense (+ allocations + payments + funding + version 1 + audit) in one transaction. */
type Plan = { desc: string; baseAmount: bigint; rateId: string | null; orig: { id: string; amount: bigint; rounding: boolean }[]; base: { id: string; amount: bigint; rounding: boolean }[]; tripBase: string; sponsorOrig: { id: string; amount: bigint }[]; sponsorBase: { id: string; amount: bigint }[] };

/** Validate an expense request and compute all allocations (shared by create and edit). Pure reads plus validation. */
async function plan(tx: Tx, tripId: string, input: Omit<CreateExpenseInput, 'key'>, excludeExpenseId?: string): Promise<Plan> {
  const desc = input.description?.trim();
  if (!desc) fail('VALIDATION_ERROR', 'Description is required');
  if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'Amount must be greater than zero');
  if (!ids(input.split).length) fail('VALIDATION_ERROR', 'Choose at least one person to split between');
  const [trip] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
  const cur = await tx.query('SELECT 1 FROM currencies WHERE code=$1 AND enabled', [input.currency]);
  if (!cur.length) fail('VALIDATION_ERROR', `Currency ${input.currency} is not available`);
  // every person must be an active member of THIS trip
  const split = ids(input.split);
  if (input.split.method !== 'itemized' && new Set(split).size !== split.length) fail('VALIDATION_ERROR', 'A person appears twice in the split');
  const everyone = [...new Set([...split, ...input.payments.filter(p => p.memberId).map(p => p.memberId!)])];
  const found = await tx.query<{ id: string }>(`SELECT id FROM trip_members WHERE trip_id=$1 AND status='active' AND id = ANY($2::uuid[])`, [tripId, everyone]);
  if (found.length !== everyone.length) fail('VALIDATION_ERROR', 'Unknown or inactive member in split or payments');
  // payments from a shared fund: same currency as the fund, and the fund must hold enough cash
  for (const pay of input.payments) {
    if (!!pay.memberId === !!pay.fundId) fail('VALIDATION_ERROR', 'Each payment needs exactly one payer: a person or a fund');
    if (!pay.fundId) continue;
    const [f] = await tx.query<{ currency: string; status: string }>('SELECT currency, status FROM shared_funds WHERE id=$1 AND trip_id=$2', [pay.fundId, tripId]);
    if (!f || f.status !== 'active') fail('VALIDATION_ERROR', 'Fund not found or not active');
    if (f.currency !== input.currency) fail('VALIDATION_ERROR', 'A fund can only pay expenses in its own currency');
    const bal = await fundBalance(tx, tripId, pay.fundId, excludeExpenseId);
    const want = input.payments.filter(x => x.fundId === pay.fundId).reduce((a, x) => a + x.amountMinor, 0n);
    if (want > bal) fail('VALIDATION_ERROR', 'The fund does not have enough money for this payment');
  }
  // INV-02: payments total the expense
  if (!input.payments.length || input.payments.some(p => p.amountMinor <= 0n)) fail('VALIDATION_ERROR', 'Payments are required and must be positive');
  if (!checkFundingSum(input.amountMinor, input.payments.map(p => ({ amount: p.amountMinor })))) fail('FINANCIAL_INVARIANT_FAILED', 'Payments must total the expense amount');
  // currency conversion (snapshot)
  let baseAmount = input.amountMinor;
  let rateId: string | null = null;
  if (input.currency !== trip.base_currency) {
    if (!input.exchangeRateId) fail('VALIDATION_ERROR', 'An exchange rate is required for a foreign-currency expense');
    const [r] = await tx.query<{ rate: string; from_currency: string; to_currency: string }>(
      'SELECT rate::text, from_currency, to_currency FROM exchange_rates WHERE id=$1 AND trip_id=$2', [input.exchangeRateId, tripId]);
    if (!r || r.from_currency !== input.currency || r.to_currency !== trip.base_currency) fail('VALIDATION_ERROR', 'Exchange rate does not match the currencies');
    baseAmount = convertMinor(input.amountMinor, input.currency, trip.base_currency, r.rate);
    rateId = input.exchangeRateId!;
  }
  // allocation (domain library): original currency and base currency
  // sponsors are allocated first (SRS rule); only the rest is split among the chosen members
  const sponsors = input.sponsors ?? [];
  if (new Set(sponsors.map(s => s.externalPartyId)).size !== sponsors.length) fail('VALIDATION_ERROR', 'A sponsor appears twice');
  if (sponsors.some(s => s.amountMinor <= 0n)) fail('VALIDATION_ERROR', 'Sponsor amounts must be positive');
  const sTot = sponsors.reduce((a, s) => a + s.amountMinor, 0n);
  if (sTot >= input.amountMinor && sponsors.length) fail('VALIDATION_ERROR', 'Sponsors must cover less than the whole expense');
  if (sponsors.length) {
    const ok = await tx.query<{ id: string }>('SELECT id FROM external_parties WHERE trip_id=$1 AND id = ANY($2::uuid[])', [tripId, sponsors.map(s => s.externalPartyId)]);
    if (ok.length !== sponsors.length) fail('VALIDATION_ERROR', 'Unknown sponsor');
  }
  const sBaseTot = sponsors.length ? (baseAmount === input.amountMinor ? sTot : (baseAmount * sTot * 2n + input.amountMinor) / (input.amountMinor * 2n)) : 0n;
  const sponsorOrig = sponsors.map(s => ({ id: s.externalPartyId, amount: s.amountMinor }));
  const sponsorBase = sponsors.length ? allocate(sBaseTot, sponsors.map((s, i) => ({ id: s.externalPartyId, sortOrder: i, weight: s.amountMinor }))).map(a => ({ id: a.id, amount: a.amount })) : [];
  const residualOrig = input.amountMinor - sTot, residualBase = baseAmount - sBaseTot;
  let orig, base;
  if (input.split.method === 'itemized') {
    const items = input.split.items;
    if (!items.length) fail('VALIDATION_ERROR', 'Add at least one item');
    if (items.some(i => !i.name?.trim() || i.amountMinor <= 0n || !i.members.length || new Set(i.members).size !== i.members.length)) fail('VALIDATION_ERROR', 'Every item needs a name, a positive amount and at least one different person');
    if (items.reduce((a, i) => a + i.amountMinor, 0n) !== residualOrig) fail('FINANCIAL_INVARIANT_FAILED', 'The items must add up to the expense (less any sponsor share)');
    const tot = new Map<string, bigint>();
    for (const it of items) for (const a of allocate(it.amountMinor, equalShares(it.members))) tot.set(a.id, (tot.get(a.id) ?? 0n) + a.amount);
    const order = [...tot.keys()];
    const orig = order.map(id => ({ id, amount: tot.get(id)!, rounding: false }));
    const base = allocate(residualBase, order.map((id, i) => ({ id, sortOrder: i, weight: tot.get(id)! })));
    return { desc, baseAmount, rateId, orig, base, tripBase: trip.base_currency, sponsorOrig, sponsorBase };
  }
  try {
    const { sh, custom } = shares(input.split);
    if (custom) { orig = customAllocations(residualOrig, input.split.method === 'custom' ? input.split.members.map(m => ({ id: m.memberId, amount: m.amountMinor })) : []); base = allocate(residualBase, sh); }
    else { orig = allocate(residualOrig, sh); base = allocate(residualBase, sh); }
  } catch (e) { return fail('VALIDATION_ERROR', (e as Error).message); }
  if (!checkAllocationSum(residualOrig, orig) || !checkAllocationSum(residualBase, base)) fail('FINANCIAL_INVARIANT_FAILED', 'Allocation does not total the expense');
  return { desc, baseAmount, rateId, orig, base, tripBase: trip.base_currency, sponsorOrig, sponsorBase };
}

async function writeChildren(tx: Tx, actor: Actor, tripId: string, expenseId: string, input: Omit<CreateExpenseInput, 'key'>, p: Plan) {
  const weightOf = (id: string) => (input.split.method === 'weighted' ? (input.split.members.find(m => m.memberId === id) as any).weight : null);
  const pctOf = (id: string) => (input.split.method === 'percentage' ? (input.split.members.find(m => m.memberId === id) as any).pct : null);
  for (const o of p.orig) {
    const b = p.base.find(x => x.id === o.id)!;
    await tx.query(
      `INSERT INTO expense_allocations (trip_id, expense_id, member_id, amount_minor, base_amount_minor, method, weight, percentage, is_rounding_adjustment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [tripId, expenseId, o.id, o.amount, b.amount, input.split.method, weightOf(o.id), pctOf(o.id), o.rounding || b.rounding]);
    await tx.query('INSERT INTO expense_beneficiaries (trip_id, expense_id, member_id) VALUES ($1,$2,$3)', [tripId, expenseId, o.id]);
  }
  if (input.split.method === 'itemized') {
    let n = 0;
    for (const it of input.split.items) {
      const [row] = await tx.query<{ id: string }>('INSERT INTO expense_items (trip_id, expense_id, name, amount_minor, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id', [tripId, expenseId, it.name.trim(), it.amountMinor, n++]);
      for (const m of it.members) await tx.query('INSERT INTO expense_item_beneficiaries (trip_id, item_id, member_id) VALUES ($1,$2,$3)', [tripId, row.id, m]);
    }
  }
  for (const s of p.sponsorOrig) {
    const b = p.sponsorBase.find(x => x.id === s.id)!;
    await tx.query(`INSERT INTO expense_allocations (trip_id, expense_id, external_party_id, amount_minor, base_amount_minor, method) VALUES ($1,$2,$3,$4,$5,'custom')`, [tripId, expenseId, s.id, s.amount, b.amount]);
    await tx.query(`INSERT INTO sponsorships (trip_id, expense_id, external_party_id, amount_minor, currency, recorded_by) VALUES ($1,$2,$3,$4,$5,$6)`, [tripId, expenseId, s.id, s.amount, input.currency, actor.profileId]);
  }
  for (const pay of input.payments) {
    const holder =pay.fundId ? (await tx.query<{ holder_member_id: string }>('SELECT holder_member_id FROM shared_funds WHERE id=$1', [pay.fundId]))[0].holder_member_id : pay.memberId!;
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO expense_payments (trip_id, expense_id, paid_by_member_id, amount_minor, currency, paid_at, recorded_by) VALUES ($1,$2,$3,$4,$5,now(),$6) RETURNING id`,
      [tripId, expenseId, holder, pay.amountMinor, input.currency, actor.profileId]);
    if (pay.fundId) await tx.query(`INSERT INTO payment_funding_sources (trip_id, expense_payment_id, source_type, shared_fund_id, amount_minor) VALUES ($1,$2,'shared_fund',$3,$4)`, [tripId, row.id, pay.fundId, pay.amountMinor]);
    else await tx.query(`INSERT INTO payment_funding_sources (trip_id, expense_payment_id, source_type, source_member_id, amount_minor) VALUES ($1,$2,'member_personal',$3,$4)`, [tripId, row.id, pay.memberId, pay.amountMinor]);
  }
}
const snap = (input: Omit<CreateExpenseInput, 'key'>, p: Plan, status: string) => ({
  description: p.desc, amount_minor: input.amountMinor, currency: input.currency, base_amount_minor: p.baseAmount, status,
  allocations: p.orig.map(o => ({ member: o.id, amount_minor: o.amount })), sponsors: p.sponsorOrig.map(s => ({ party: s.id, amount_minor: s.amount })), payments: input.payments,
});
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));

/** API-010 Create expense (+ allocations + payments + funding + version 1 + audit) in one transaction. */
export async function createExpense(db: Db, actor: Actor, tripId: string, input: CreateExpenseInput) {
  return db.tx(tx => idempotent(tx, 'createExpense', actor.profileId, input.key, input, async () => {
    const a = await authorize(tx, actor, tripId, 'createExpense');
    if (a.tripStatus !== 'active') fail('CONFLICT', 'Expenses can only be added to an active trip');
    const p = await plan(tx, tripId, input);
    const autoApprove = a.settings.expense_approval_mode === 'none';
    const status = autoApprove ? 'approved' : 'draft';
    const [e] = await tx.query<{ id: string }>(
      `INSERT INTO expenses (trip_id, category_id, description, original_amount_minor, original_currency, base_amount_minor, base_currency, exchange_rate_id,
         expense_date, notes, created_by, status, approved_by, approved_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [tripId, input.categoryId ?? null, p.desc, input.amountMinor, input.currency, p.baseAmount, p.tripBase, p.rateId, input.expenseDate, input.notes ?? null,
       actor.profileId, status, autoApprove ? actor.profileId : null, autoApprove ? new Date().toISOString() : null]);
    await writeChildren(tx, actor, tripId, e.id, input, p);
    const s = snap(input, p, status);
    await tx.query(`INSERT INTO expense_versions (trip_id, expense_id, version_no, snapshot, changed_by) VALUES ($1,$2,1,$3::jsonb,$4)`, [tripId, e.id, json(s), actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: e.id, action: 'create', after: s });
    return { expenseId: e.id, status, baseAmountMinor: p.baseAmount.toString() };
  }));
}

/** API-013 Update draft or rejected expense: full replacement, creator or owner, optimistic version check. */
export async function updateDraftExpense(db: Db, actor: Actor, tripId: string, expenseId: string, expectedVersion: number, input: Omit<CreateExpenseInput, 'key'>) {
  return db.tx(async tx => {
    const [cur] = await tx.query<{ id: string; status: string; created_by: string; version_no: number }>('SELECT id, status, created_by, version_no FROM expenses WHERE id=$1 AND trip_id=$2 FOR UPDATE', [expenseId, tripId]);
    if (!cur) fail('NOT_FOUND', 'Expense not found');
    await authorize(tx, actor, tripId, 'editOwnDraft', { createdBy: cur.created_by });
    if (!['draft', 'rejected'].includes(cur.status)) fail('CONFLICT', 'Only a draft or rejected expense can be edited. Approved expenses are corrected, not edited.');
    if (cur.version_no !== expectedVersion) fail('CONFLICT', 'This expense was changed by someone else. Reload and try again.');
    const p = await plan(tx, tripId, input, expenseId);
    await tx.query('DELETE FROM payment_funding_sources WHERE trip_id=$1 AND expense_payment_id IN (SELECT id FROM expense_payments WHERE expense_id=$2)', [tripId, expenseId]);
    await tx.query('DELETE FROM expense_payments WHERE expense_id=$1', [expenseId]);
    await tx.query('DELETE FROM expense_item_beneficiaries WHERE item_id IN (SELECT id FROM expense_items WHERE expense_id=$1)', [expenseId]);
    await tx.query('DELETE FROM expense_items WHERE expense_id=$1', [expenseId]);
    await tx.query('DELETE FROM sponsorships WHERE expense_id=$1', [expenseId]);
    await tx.query('DELETE FROM expense_beneficiaries WHERE expense_id=$1', [expenseId]);
    await tx.query('DELETE FROM expense_allocations WHERE expense_id=$1', [expenseId]);
    await tx.query(
      `UPDATE expenses SET category_id=$2, description=$3, original_amount_minor=$4, original_currency=$5, base_amount_minor=$6, base_currency=$7, exchange_rate_id=$8,
         expense_date=$9, notes=$10, status='draft', version_no=version_no+1, updated_at=now() WHERE id=$1`,
      [expenseId, input.categoryId ?? null, p.desc, input.amountMinor, input.currency, p.baseAmount, p.tripBase, p.rateId, input.expenseDate, input.notes ?? null]);
    await writeChildren(tx, actor, tripId, expenseId, input, p);
    const s = snap(input, p, 'draft');
    await tx.query(`INSERT INTO expense_versions (trip_id, expense_id, version_no, snapshot, changed_by) VALUES ($1,$2,$3,$4::jsonb,$5)`, [tripId, expenseId, cur.version_no + 1, json(s), actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: expenseId, action: 'update', before: { version: cur.version_no }, after: s });
    return { expenseId, version: cur.version_no + 1 };
  });
}

/** One expense with its split and payments, for the edit screen. */
export async function getExpense(db: Db, actor: Actor, tripId: string, expenseId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    const [e] = await tx.query<any>('SELECT id, description, original_amount_minor, original_currency, expense_date::text, notes, category_id, status, version_no, created_by FROM expenses WHERE id=$1 AND trip_id=$2', [expenseId, tripId]);
    if (!e) return fail('NOT_FOUND', 'Expense not found');
    const al = await tx.query<any>('SELECT member_id, amount_minor, method FROM expense_allocations WHERE expense_id=$1 AND member_id IS NOT NULL', [expenseId]);
    const sp = await tx.query<any>('SELECT external_party_id, amount_minor FROM expense_allocations WHERE expense_id=$1 AND external_party_id IS NOT NULL', [expenseId]);
    const its = await tx.query<any>('SELECT i.id, i.name, i.amount_minor, i.sort_order FROM expense_items i WHERE i.expense_id=$1 ORDER BY i.sort_order', [expenseId]);
    const itm = await tx.query<any>('SELECT b.item_id, b.member_id FROM expense_item_beneficiaries b JOIN expense_items i ON i.id=b.item_id WHERE i.expense_id=$1', [expenseId]);
    const pay = await tx.query<any>('SELECT p.paid_by_member_id, p.amount_minor, f.shared_fund_id FROM expense_payments p LEFT JOIN payment_funding_sources f ON f.expense_payment_id=p.id WHERE p.expense_id=$1', [expenseId]);
    return { ...e, items: its.map((i: any) => ({ name: i.name, amountMinor: big(i.amount_minor), members: itm.filter((b: any) => b.item_id === i.id).map((b: any) => b.member_id) })), original_amount_minor: big(e.original_amount_minor), sponsors: sp.map((s: any) => ({ externalPartyId: s.external_party_id, amountMinor: big(s.amount_minor) })), allocations: al.map((a: any) => ({ memberId: a.member_id, amountMinor: big(a.amount_minor), method: a.method })), payments: pay.map((p: any) => ({ memberId: p.paid_by_member_id, fundId: p.shared_fund_id ?? undefined, amountMinor: big(p.amount_minor) })) };
  });
}

async function loadExpense(tx: any, tripId: string, id: string) {
  const [e] = await tx.query('SELECT id, status, created_by, version_no FROM expenses WHERE id=$1 AND trip_id=$2', [id, tripId]);
  if (!e) fail('NOT_FOUND', 'Expense not found');
  return e as { id: string; status: string; created_by: string; version_no: number };
}
const bump = async (tx: any, tripId: string, id: string, v: number, snap: unknown, by: string, reason?: string) =>
  tx.query(`INSERT INTO expense_versions (trip_id, expense_id, version_no, snapshot, changed_by, reason) VALUES ($1,$2,$3,$4::jsonb,$5,$6)`, [tripId, id, v, JSON.stringify(snap), by, reason ?? null]);

/** draft -> pending (only when approval is required). */
export async function submitExpense(db: Db, actor: Actor, tripId: string, expenseId: string) {
  return db.tx(async tx => {
    const e = await loadExpense(tx, tripId, expenseId);
    await authorize(tx, actor, tripId, 'submitExpense', { createdBy: e.created_by });
    if (!['draft', 'rejected'].includes(e.status)) fail('CONFLICT', 'Only a draft or rejected expense can be submitted');
    await tx.query(`UPDATE expenses SET status='pending', submitted_at=now(), version_no=version_no+1, updated_at=now() WHERE id=$1`, [expenseId]);
    await bump(tx, tripId, expenseId, e.version_no + 1, { status: 'pending' }, actor.profileId);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: expenseId, action: 'submit', before: { status: e.status }, after: { status: 'pending' } });
    return { expenseId, status: 'pending' };
  });
}

/** pending -> approved. Self-approval only when the trip allows it. */
export async function approveExpense(db: Db, actor: Actor, tripId: string, expenseId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'approveExpense');
    const e = await loadExpense(tx, tripId, expenseId);
    if (e.status !== 'pending') fail('CONFLICT', 'Only a pending expense can be approved');
    if (e.created_by === actor.profileId && a.settings.self_approval_allowed !== true) fail('FORBIDDEN', 'Self-approval is not allowed in this trip');
    await tx.query(`UPDATE expenses SET status='approved', approved_by=$2, approved_at=now(), version_no=version_no+1, updated_at=now() WHERE id=$1`, [expenseId, actor.profileId]);
    await bump(tx, tripId, expenseId, e.version_no + 1, { status: 'approved' }, actor.profileId);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: expenseId, action: 'approve', before: { status: 'pending' }, after: { status: 'approved' } });
    return { expenseId, status: 'approved' };
  });
}

/** pending -> rejected, with a reason. The creator can edit and resubmit. */
export async function rejectExpense(db: Db, actor: Actor, tripId: string, expenseId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'rejectExpense');
    const e = await loadExpense(tx, tripId, expenseId);
    if (e.status !== 'pending') fail('CONFLICT', 'Only a pending expense can be rejected');
    await tx.query(`UPDATE expenses SET status='rejected', rejected_by=$2, rejected_at=now(), rejection_reason=$3, version_no=version_no+1, updated_at=now() WHERE id=$1`, [expenseId, actor.profileId, reason.trim()]);
    await bump(tx, tripId, expenseId, e.version_no + 1, { status: 'rejected' }, actor.profileId, reason.trim());
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: expenseId, action: 'reject', reason: reason.trim(), before: { status: 'pending' }, after: { status: 'rejected' } });
    return { expenseId, status: 'rejected' };
  });
}

/** approved -> voided. Original rows stay; positions drop the expense (V11). */
export async function voidExpense(db: Db, actor: Actor, tripId: string, expenseId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'voidExpense');
    const e = await loadExpense(tx, tripId, expenseId);
    if (!['approved', 'pending', 'draft'].includes(e.status)) fail('CONFLICT', 'This expense cannot be voided');
    if ((await tx.query(`SELECT 1 FROM sponsorships WHERE expense_id=$1 AND payment_status IN ('received','partially_received')`, [expenseId])).length) fail('CONFLICT', 'A sponsor has already paid for this expense. Reverse the sponsor payment first.');
    await tx.query(`UPDATE sponsorships SET payment_status='cancelled' WHERE expense_id=$1`, [expenseId]);
    await tx.query(`UPDATE expenses SET status='voided', voided_at=now(), void_reason=$2, version_no=version_no+1, updated_at=now() WHERE id=$1`, [expenseId, reason.trim()]);
    await bump(tx, tripId, expenseId, e.version_no + 1, { status: 'voided' }, actor.profileId, reason.trim());
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'expense', entityId: expenseId, action: 'void', reason: reason.trim(), before: { status: e.status }, after: { status: 'voided' } });
    return { expenseId, status: 'voided' };
  });
}

export async function listExpenses(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    const rows = await tx.query(`SELECT id, description, original_amount_minor, original_currency, base_amount_minor, expense_date::text, status FROM expenses WHERE trip_id=$1 ORDER BY expense_date DESC, created_at DESC`, [tripId]);
    return rows.map((r: any) => ({ ...r, original_amount_minor: big(r.original_amount_minor).toString(), base_amount_minor: big(r.base_amount_minor).toString() }));
  });
}
