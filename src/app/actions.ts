'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { assertWritable, getActor, getDb } from '../server/runtime.ts';
import { AppError } from '../server/errors.ts';
import { activateTrip, addMember, changeTripPhase, createTrip, getTrip } from '../server/ops/trips.ts';
import { contributeToFund, createFund, distributeFund, reverseFundTransaction, withdrawFromFund } from '../server/ops/funds.ts';
import { archiveTrip, cancelTrip, closeTrip, generateStatement, recordClosureException, recordStatementResponse, reopenTrip, runReconciliation } from '../server/ops/closure.ts';
import { addExchangeRate, latestRateId } from '../server/ops/rates.ts';
import { cancelRefund, recordRefund } from '../server/ops/refunds.ts';
import { createExternalParty, receiveSponsorPayment, reverseSponsorPayment } from '../server/ops/sponsors.ts';
import { setBudget, removeBudget } from '../server/ops/budgets.ts';
import { cancelObligation, createObligation, extendDueDate } from '../server/ops/obligations.ts';
import { raiseDispute, updateDispute } from '../server/ops/disputes.ts';
import { createVendor, createVendorBill, payVendorBill } from '../server/ops/vendors.ts';
import { approveExpense, createExpense, rejectExpense, submitExpense, updateDraftExpense, voidExpense, type SplitInput } from '../server/ops/expenses.ts';
import { confirmSettlement, recordSettlement, reverseSettlement } from '../server/ops/settlements.ts';
import { updateSettings } from '../server/ops/settings.ts';
import { runInvariantCheck } from '../server/health.ts';
import { digitsOf, parseMinor } from '../domain/money.ts';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const msg = (e: unknown) => (e instanceof AppError ? e.message : e instanceof Error && /Invalid amount|Too many decimals/.test(e.message) ? e.message : 'Something went wrong. Nothing was saved.');
const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);

export async function createTripAction(f: FormData) {
  let id: string;
  try {
    assertWritable();
    const db = await getDb();
    const r = await createTrip(db, await getActor(), { key: str(f, 'key'), name: str(f, 'name'), baseCurrency: str(f, 'currency') || 'INR', startDate: str(f, 'start') || undefined, endDate: str(f, 'end') || undefined });
    id = r.tripId;
  } catch (e) { return back('/', msg(e)); }
  redirect(`/trips/${id}`);
}

export async function activateTripAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await activateTrip(await getDb(), await getActor(), id); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function addMemberAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await addMember(await getDb(), await getActor(), id, str(f, 'name')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

async function expenseFromForm(f: FormData) {
  const cur = str(f, 'currency');
  const base = (await getTrip(await getDb(), await getActor(), str(f, 'tripId'))).trip.base_currency;
  const exchangeRateId = cur !== base ? await latestRateId(await getDb(), str(f, 'tripId'), cur) : undefined;
  if (cur !== base && !exchangeRateId) throw new AppError('VALIDATION_ERROR', `Add an exchange rate for ${cur} first (Exchange rates page).`);
  const payer = str(f, 'payer');
  digitsOf(cur);
  const who = f.getAll('who').map(String);
  const items = [0, 1, 2, 3, 4, 5].map(i => ({ name: str(f, `item_name_${i}`), amt: str(f, `item_amt_${i}`), who: f.getAll(`item_who_${i}`).map(String) })).filter(i => i.name || i.amt);
  const split: SplitInput = str(f, 'method') === 'itemized'
    ? { method: 'itemized', items: items.map(i => ({ name: i.name, amountMinor: parseMinor(i.amt || '0', cur), members: i.who })) }
    : str(f, 'method') === 'custom'
    ? { method: 'custom', members: who.map(m => ({ memberId: m, amountMinor: parseMinor(str(f, `amt_${m}`) || '0', cur) })) }
    : { method: 'equal', members: who };
  const paid = parseMinor(str(f, 'amount'), cur);
  return {
    description: str(f, 'description'), amountMinor: paid, currency: cur, expenseDate: str(f, 'date'),
    categoryId: str(f, 'category') || undefined, notes: str(f, 'notes') || undefined, split,
    exchangeRateId,
    sponsors: str(f, 'sponsor') && str(f, 'sponsorAmount') ? [{ externalPartyId: str(f, 'sponsor'), amountMinor: parseMinor(str(f, 'sponsorAmount'), cur) }] : undefined,
    payments: [payer.startsWith('fund:') ? { fundId: payer.slice(5), amountMinor: paid } : { memberId: payer, amountMinor: paid }],
  };
}

export async function createExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await createExpense(await getDb(), await getActor(), id, { key: str(f, 'key'), ...(await expenseFromForm(f)) }); }
  catch (e) { return back(`/trips/${id}/expenses/new`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function updateExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  const eid = str(f, 'expenseId');
  try { assertWritable(); await updateDraftExpense(await getDb(), await getActor(), id, eid, Number(str(f, 'version')), await expenseFromForm(f)); }
  catch (e) { return back(`/trips/${id}/expenses/${eid}/edit`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function submitExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await submitExpense(await getDb(), await getActor(), id, str(f, 'expenseId')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function approveExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await approveExpense(await getDb(), await getActor(), id, str(f, 'expenseId')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function voidExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await voidExpense(await getDb(), await getActor(), id, str(f, 'expenseId'), str(f, 'reason')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

/** Small helper for the simple "do it, then return to the trip" actions. */
async function simple(f: FormData, run: (db: Awaited<ReturnType<typeof getDb>>, actor: Awaited<ReturnType<typeof getActor>>, id: string) => Promise<unknown>, backTo?: (id: string) => string) {
  const id = str(f, 'tripId');
  const here = backTo ? backTo(id) : `/trips/${id}`;
  try { assertWritable(); await run(await getDb(), await getActor(), id); } catch (e) { return back(here, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(here);
}
const cur = (f: FormData) => str(f, 'currency');

export async function createFundAction(f: FormData) { return simple(f, (db, a, id) => createFund(db, a, id, { key: str(f, 'key'), name: str(f, 'name'), holderMemberId: str(f, 'holder') })); }
export async function contributeAction(f: FormData) { return simple(f, (db, a, id) => contributeToFund(db, a, id, str(f, 'fundId'), { key: str(f, 'key'), memberId: str(f, 'member'), amountMinor: parseMinor(str(f, 'amount'), cur(f)) })); }
export async function withdrawAction(f: FormData) { return simple(f, (db, a, id) => withdrawFromFund(db, a, id, str(f, 'fundId'), { key: str(f, 'key'), memberId: str(f, 'member'), amountMinor: parseMinor(str(f, 'amount'), cur(f)) })); }
export async function reverseFundTxAction(f: FormData) { return simple(f, (db, a, id) => reverseFundTransaction(db, a, id, str(f, 'transactionId'), str(f, 'reason'))); }
export async function addRateAction(f: FormData) { return simple(f, (db, a, id) => addExchangeRate(db, a, id, { fromCurrency: str(f, 'from').toUpperCase(), rate: str(f, 'rate'), rateDate: str(f, 'date'), note: str(f, 'note') || undefined }), id => `/trips/${id}/rates`); }
export async function recordRefundAction(f: FormData) {
  return simple(f, (db, a, id) => {
    const to = str(f, 'receiver');
    return recordRefund(db, a, id, {
      key: str(f, 'key'), expenseId: str(f, 'expenseId'), amountMinor: parseMinor(str(f, 'amount'), cur(f)), chargeMinor: str(f, 'charge') ? parseMinor(str(f, 'charge'), cur(f)) : undefined,
      refundDate: str(f, 'date'), reason: str(f, 'reason') || undefined,
      receivedByFundId: to.startsWith('fund:') ? to.slice(5) : undefined, receivedByMemberId: to.startsWith('fund:') ? undefined : to,
    });
  });
}
export async function cancelRefundAction(f: FormData) { return simple(f, (db, a, id) => cancelRefund(db, a, id, str(f, 'refundId'), str(f, 'reason'))); }

export async function setBudgetAction(f: FormData) { return simple(f, (db, a, id) => setBudget(db, a, id, { categoryId: str(f, 'category') || undefined, amountMinor: parseMinor(str(f, 'amount'), str(f, 'currency')) }), id => `/trips/${id}/reports`); }
export async function removeBudgetAction(f: FormData) { return simple(f, (db, a, id) => removeBudget(db, a, id, str(f, 'budgetId')), id => `/trips/${id}/reports`); }
export async function createObligationAction(f: FormData) { return simple(f, (db, a, id) => createObligation(db, a, id, { fromMemberId: str(f, 'from'), toMemberId: str(f, 'to'), amountMinor: parseMinor(str(f, 'amount'), str(f, 'currency')), dueDate: str(f, 'due') || undefined, note: str(f, 'note') || undefined })); }
export async function extendObligationAction(f: FormData) { return simple(f, (db, a, id) => extendDueDate(db, a, id, str(f, 'obligationId'), str(f, 'due'), str(f, 'reason'))); }
export async function cancelObligationAction(f: FormData) { return simple(f, (db, a, id) => cancelObligation(db, a, id, str(f, 'obligationId'), str(f, 'reason'))); }
export async function createPartyAction(f: FormData) { return simple(f, (db, a, id) => createExternalParty(db, a, id, { name: str(f, 'name'), type: str(f, 'type') || undefined })); }
export async function receiveSponsorAction(f: FormData) { return simple(f, (db, a, id) => receiveSponsorPayment(db, a, id, str(f, 'sponsorshipId'), str(f, 'member'))); }
export async function reverseSponsorAction(f: FormData) { return simple(f, (db, a, id) => reverseSponsorPayment(db, a, id, str(f, 'sponsorshipId'), str(f, 'reason'))); }
export async function raiseDisputeAction(f: FormData) {
  return simple(f, (db, a, id) => raiseDispute(db, a, id, {
    expenseId: str(f, 'expenseId') || undefined, settlementPaymentId: str(f, 'settlementId') || undefined, vendorBillId: str(f, 'billId') || undefined,
    disputedAmountMinor: parseMinor(str(f, 'amount') || '0', str(f, 'currency')), reason: str(f, 'reason'),
  }));
}
export async function updateDisputeAction(f: FormData) {
  const act = str(f, 'act');
  return simple(f, (db, a, id) => updateDispute(db, a, id, str(f, 'disputeId'), (['review', 'resolve', 'reject', 'withdraw'].includes(act) ? act : 'review') as 'review', str(f, 'note') || undefined));
}
export async function createVendorAction(f: FormData) { return simple(f, (db, a, id) => createVendor(db, a, id, { name: str(f, 'name'), contact: str(f, 'contact') || undefined }), id => `/trips/${id}/vendors`); }
export async function createBillAction(f: FormData) {
  return simple(f, (db, a, id) => {
    const total = parseMinor(str(f, 'amount'), str(f, 'currency'));
    const who = f.getAll('who').map(String);
    // equal split of the bill between the chosen people (largest remainder, first person gets the extra)
    const per = who.length ? total / BigInt(who.length) : 0n;
    let extra = who.length ? total - per * BigInt(who.length) : 0n;
    const responsibilities = who.map(m => { const s = per + (extra > 0n ? 1n : 0n); if (extra > 0n) extra -= 1n; return { memberId: m, shareMinor: s }; });
    return createVendorBill(db, a, id, { key: str(f, 'key'), vendorId: str(f, 'vendor'), description: str(f, 'description'), billReference: str(f, 'reference') || undefined, dueDate: str(f, 'due') || undefined, amountMinor: total, responsibilities });
  }, id => `/trips/${id}/vendors`);
}
export async function payBillAction(f: FormData) { return simple(f, (db, a, id) => payVendorBill(db, a, id, str(f, 'billId'), { key: str(f, 'key'), paidByMemberId: str(f, 'member'), amountMinor: parseMinor(str(f, 'amount'), str(f, 'currency')) }), id => `/trips/${id}/vendors`); }

const closurePage = (id: string) => `/trips/${id}/closure`;
export async function reconcileAction(f: FormData) { return simple(f, (db, a, id) => runReconciliation(db, a, id), closurePage); }
export async function exceptionAction(f: FormData) { return simple(f, (db, a, id) => recordClosureException(db, a, id, str(f, 'ref'), str(f, 'reason')), closurePage); }
export async function statementAction(f: FormData) { return simple(f, (db, a, id) => generateStatement(db, a, id), closurePage); }
export async function statementResponseAction(f: FormData) {
  const r = str(f, 'response');
  return simple(f, (db, a, id) => recordStatementResponse(db, a, id, str(f, 'statementId'), str(f, 'member'), (['confirmed', 'disagreed', 'acknowledged'].includes(r) ? r : 'acknowledged') as 'confirmed', str(f, 'note') || undefined), closurePage);
}
export async function closeTripAction(f: FormData) { return simple(f, (db, a, id) => closeTrip(db, a, id), closurePage); }
export async function reopenTripAction(f: FormData) { return simple(f, (db, a, id) => reopenTrip(db, a, id, str(f, 'reason')), closurePage); }
export async function archiveTripAction(f: FormData) { return simple(f, (db, a, id) => archiveTrip(db, a, id), closurePage); }
export async function cancelTripAction(f: FormData) { return simple(f, (db, a, id) => cancelTrip(db, a, id, str(f, 'reason')), closurePage); }
export async function distributeFundAction(f: FormData) { return simple(f, (db, a, id) => distributeFund(db, a, id, str(f, 'fundId'), str(f, 'method') === 'equal' ? 'equal' : 'contribution')); }

export async function rejectExpenseAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await rejectExpense(await getDb(), await getActor(), id, str(f, 'expenseId'), str(f, 'reason')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function changePhaseAction(f: FormData) {
  const id = str(f, 'tripId');
  const to = (['settling', 'reconciling'].includes(str(f, 'to')) ? str(f, 'to') : 'active') as 'settling' | 'reconciling' | 'active';
  try { assertWritable(); await changeTripPhase(await getDb(), await getActor(), id, to, str(f, 'from') === 'reconciling' ? 'reconciling' : undefined); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function recordSettlementAction(f: FormData) {
  const id = str(f, 'tripId');
  try {
    assertWritable();
    await recordSettlement(await getDb(), await getActor(), id, {
      key: str(f, 'key'), fromMemberId: str(f, 'from'), toMemberId: str(f, 'to'),
      amountMinor: parseMinor(str(f, 'amount'), str(f, 'currency')), method: str(f, 'method') || undefined, note: str(f, 'note') || undefined, obligationId: str(f, 'obligationId') || undefined,
    });
  } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function confirmSettlementAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await confirmSettlement(await getDb(), await getActor(), id, str(f, 'settlementId')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function reverseSettlementAction(f: FormData) {
  const id = str(f, 'tripId');
  try { assertWritable(); await reverseSettlement(await getDb(), await getActor(), id, str(f, 'settlementId'), str(f, 'reason')); } catch (e) { return back(`/trips/${id}`, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`/trips/${id}`);
}

export async function updateSettingsAction(f: FormData) {
  const id = str(f, 'tripId');
  const here = `/trips/${id}/settings`;
  try {
    assertWritable();
    const on = (k: string) => f.get(k) === 'on';
    const max = Number(str(f, 'maxMembers'));
    await updateSettings(await getDb(), await getActor(), id, {
      name: str(f, 'name'), startDate: str(f, 'start') || null, endDate: str(f, 'end') || null,
      baseCurrency: f.get('currency') ? str(f, 'currency') : undefined,
      expenseApprovalMode: str(f, 'expenseApprovalMode') === 'owner' ? 'owner' : 'none',
      settlementConfirmationMode: (['payer', 'receiver', 'dual'].includes(str(f, 'settlementConfirmationMode')) ? str(f, 'settlementConfirmationMode') : 'payer') as 'payer' | 'receiver' | 'dual',
      maxMembers: Number.isFinite(max) && max > 0 ? max : undefined,
      allowMemberExpenseEntry: on('allowMemberExpenseEntry'), memberCanManageCategories: on('memberCanManageCategories'), memberCanCreateVendorBill: on('memberCanCreateVendorBill'),
      memberCanRecordFundContribution: on('memberCanRecordFundContribution'), memberExportEnabled: on('memberExportEnabled'), memberCanViewAudit: on('memberCanViewAudit'),
      newMemberSeesHistory: on('newMemberSeesHistory'), selfApprovalAllowed: on('selfApprovalAllowed'),
    });
  } catch (e) { return back(here, msg(e)); }
  revalidatePath(`/trips/${id}`);
  redirect(`${here}?saved=1`);
}

export async function runCheckAction() {
  let result: string;
  try {
    assertWritable(); // the check writes one history row
    const r = await runInvariantCheck(await getDb());
    result = r.ok ? `OK: ${r.checkedTrips} trip(s) checked, everything adds up.` : `PROBLEMS FOUND: ${r.problems.slice(0, 5).join(' | ')}`;
  } catch (e) { return back('/health', msg(e)); }
  revalidatePath('/health');
  redirect(`/health?result=${encodeURIComponent(result)}`);
}
