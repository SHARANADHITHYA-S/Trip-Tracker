import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../../server/runtime.ts';
import { getTrip, listCategories } from '../../../../../server/ops/trips.ts';
import { listFunds } from '../../../../../server/ops/funds.ts';
import { listExchangeRates } from '../../../../../server/ops/rates.ts';
import { money } from '../../../../fmt.ts';
import { listExternalParties } from '../../../../../server/ops/sponsors.ts';
import { AppError } from '../../../../../server/errors.ts';
import { createExpenseAction } from '../../../../actions.ts';
import { ExpenseForm } from '../ExpenseForm.tsx';

export default async function NewExpense({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let d;
  try { d = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const cats = await listCategories(db, actor, id);
  const funds = (await listFunds(db, actor, id)).filter(f => f.status === 'active').map(f => ({ id: f.id, name: f.name, balance: money(f.balanceMinor, f.currency) }));
  const rates = await listExchangeRates(db, actor, id);
  const parties = await listExternalParties(db, actor, id);
  const currencies = [...new Set([d.trip.base_currency, ...rates.map(r => r.from_currency)])];
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {d.trip.name}</Link></p>
      <h1>Add expense</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {d.trip.status !== 'active' ? <p className="card">Start the trip before adding expenses.</p> : (
        <ExpenseForm action={createExpenseAction} tripId={id} currency={d.trip.base_currency} currencies={currencies} funds={funds} parties={parties} members={d.members} categories={cats} formKey={crypto.randomUUID()} submitLabel="Save expense" />
      )}
    </>
  );
}
