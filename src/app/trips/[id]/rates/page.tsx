import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { getTrip } from '../../../../server/ops/trips.ts';
import { listExchangeRates } from '../../../../server/ops/rates.ts';
import { AppError } from '../../../../server/errors.ts';
import { addRateAction } from '../../../actions.ts';

export default async function RatesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let d;
  try { d = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const rates = await listExchangeRates(db, actor, id);
  const base = d.trip.base_currency;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {d.trip.name}</Link></p>
      <h1>Exchange rates</h1>
      <p className="muted">How many {base} you get for 1 unit of the other currency. The newest rate is used when you add an expense in that currency. Old expenses keep the rate they were saved with.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="card" aria-labelledby="list">
        <h2 id="list">Rates</h2>
        {rates.length === 0 && <p className="muted">No rates yet.</p>}
        <ul className="plain">{rates.map(r => <li key={r.id} className="row"><span>1 {r.from_currency} = {r.rate} {r.to_currency}</span><span className="muted">{r.rate_date}{r.source_note ? ` - ${r.source_note}` : ''}</span></li>)}</ul>
      </section>
      {d.role === 'owner' && !['closed', 'archived', 'cancelled'].includes(d.trip.status) && (
        <form action={addRateAction} className="card">
          <input type="hidden" name="tripId" value={id} />
          <label htmlFor="from">Foreign currency code</label>
          <input id="from" name="from" required maxLength={3} minLength={3} placeholder="USD" style={{ textTransform: 'uppercase' }} />
          <label htmlFor="rate">Rate (1 unit = how many {base})</label>
          <input id="rate" name="rate" inputMode="decimal" required placeholder="83.50" />
          <label htmlFor="date">Rate date</label>
          <input id="date" name="date" type="date" defaultValue={today} required />
          <label htmlFor="note">Where the rate came from (optional)</label>
          <input id="note" name="note" maxLength={200} placeholder="Airport counter, card statement" />
          <p><button type="submit">Add rate</button></p>
        </form>
      )}
    </>
  );
}
