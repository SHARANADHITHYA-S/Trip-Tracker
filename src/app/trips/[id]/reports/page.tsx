import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { getTrip } from '../../../../server/ops/trips.ts';
import { tripSummary } from '../../../../server/ops/reports.ts';
import { AppError } from '../../../../server/errors.ts';
import { budgetStatus } from '../../../../server/ops/budgets.ts';
import { listCategories } from '../../../../server/ops/trips.ts';
import { removeBudgetAction, setBudgetAction } from '../../../actions.ts';
import { money } from '../../../fmt.ts';

export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const actor = await getActor();
  let d;
  try { d = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const s = await tripSummary(db, actor, id);
  const budgets = await budgetStatus(db, actor, id);
  const cats = await listCategories(db, actor, id);
  const canExport = d.role === 'owner' || false;
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {d.trip.name}</Link></p>
      <h1>Reports</h1>
      <section className="card" aria-labelledby="tot">
        <h2 id="tot">Total spent</h2>
        <p style={{ fontSize: 22, margin: 0 }}>{money(s.totalMinor, s.currency)}</p>
        <p className="muted">{s.expenseCount} approved expense(s). Voided and unapproved ones are not counted.</p>
      </section>
      <section className="card" aria-labelledby="cat">
        <h2 id="cat">By category</h2>
        {s.byCategory.length === 0 && <p className="muted">Nothing yet.</p>}
        <ul className="plain">{s.byCategory.map(c => <li key={c.name} className="row"><span>{c.name} <span className="muted">({c.count})</span></span><span>{money(c.totalMinor, s.currency)}</span></li>)}</ul>
      </section>
      <section className="card" aria-labelledby="ppl">
        <h2 id="ppl">Each person&apos;s share of the cost</h2>
        <ul className="plain">{s.byPerson.map(c => <li key={c.name} className="row"><span>{c.name}</span><span>{money(c.shareMinor, s.currency)}</span></li>)}</ul>
      </section>
      <section className="card" aria-labelledby="bud">
        <h2 id="bud">Budgets</h2>
        {budgets.length === 0 && <p className="muted">No budgets set.</p>}
        <ul className="plain">{budgets.map(b => (
          <li key={b.id}>
            <div className="row"><span>{b.name}</span><span className={b.level === 'over' ? 'neg' : ''}>{money(b.spentMinor, s.currency)} of {money(b.budgetMinor, s.currency)} ({b.percent}%) {b.level !== 'ok' && <span className="chip">{b.level === 'over' ? 'over budget' : 'nearly used'}</span>}</span></div>
            {b.pendingMinor !== '0' && <p className="muted">Plus {money(b.pendingMinor, s.currency)} not approved yet.</p>}
            {d.role === 'owner' && <form action={removeBudgetAction}><input type="hidden" name="tripId" value={id} /><input type="hidden" name="budgetId" value={b.id} /><button className="secondary" type="submit">Remove</button></form>}
          </li>))}</ul>
        {d.role === 'owner' && (
          <form action={setBudgetAction}>
            <input type="hidden" name="tripId" value={id} /><input type="hidden" name="currency" value={s.currency} />
            <label htmlFor="bcat">For</label>
            <select id="bcat" name="category"><option value="">Whole trip</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <label htmlFor="bamt">Budget ({s.currency})</label><input id="bamt" name="amount" inputMode="decimal" required />
            <p><button className="secondary" type="submit">Save budget</button></p>
          </form>
        )}
      </section>
      {canExport && (
        <section className="card" aria-labelledby="exp">
          <h2 id="exp">Download</h2>
          <p><a className="btn" href={`/trips/${id}/export/expenses`}>Expenses (CSV)</a> <a className="btn" href={`/trips/${id}/export/settlements`}>Payments (CSV)</a></p>
        </section>
      )}
    </>
  );
}
