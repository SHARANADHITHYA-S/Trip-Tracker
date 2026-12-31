import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../../../server/runtime.ts';
import { getTrip, listCategories } from '../../../../../../server/ops/trips.ts';
import { getExpense } from '../../../../../../server/ops/expenses.ts';
import { listFunds } from '../../../../../../server/ops/funds.ts';
import { listExchangeRates } from '../../../../../../server/ops/rates.ts';
import { money } from '../../../../../fmt.ts';
import { listExternalParties } from '../../../../../../server/ops/sponsors.ts';
import { AppError } from '../../../../../../server/errors.ts';
import { updateExpenseAction } from '../../../../../actions.ts';
import { ExpenseForm } from '../../ExpenseForm.tsx';

export default async function EditExpense({ params, searchParams }: { params: Promise<{ id: string; eid: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id, eid } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let d, e;
  try { d = await getTrip(db, actor, id); e = await getExpense(db, actor, id, eid); } catch (x) { if (x instanceof AppError && x.code === 'NOT_FOUND') notFound(); throw x; }
  const cats = await listCategories(db, actor, id);
  const funds = (await listFunds(db, actor, id)).filter(f => f.status === 'active').map(f => ({ id: f.id, name: f.name, balance: money(f.balanceMinor, f.currency) }));
  const rates = await listExchangeRates(db, actor, id);
  const parties = await listExternalParties(db, actor, id);
  const currencies = [...new Set([d.trip.base_currency, ...rates.map(r => r.from_currency)])];
  const editable = ['draft', 'rejected'].includes(e.status);
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {d.trip.name}</Link></p>
      <h1>Edit expense</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {!editable ? <p className="card">Only draft or rejected expenses can be edited. An approved expense is voided or corrected instead.</p> : (
        <ExpenseForm action={updateExpenseAction} tripId={id} currency={d.trip.base_currency} currencies={[...new Set([...currencies, e.original_currency])]} funds={funds} parties={parties} members={d.members} categories={cats} formKey="edit"
          submitLabel="Save changes" expenseId={eid} version={e.version_no}
          initial={{ items: e.items, sponsor: e.sponsors[0] ? { partyId: e.sponsors[0].externalPartyId, amountMinor: e.sponsors[0].amountMinor } : undefined, currency: e.original_currency, description: e.description, amountMinor: e.original_amount_minor, date: e.expense_date, notes: e.notes, categoryId: e.category_id, payer: e.payments[0]?.fundId ? `fund:${e.payments[0].fundId}` : e.payments[0]?.memberId, method: e.allocations[0]?.method ?? 'equal', allocations: e.allocations }} />
      )}
    </>
  );
}
