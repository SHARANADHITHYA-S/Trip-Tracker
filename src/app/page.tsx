import Link from 'next/link';
import { getActor, getDb } from '../server/runtime.ts';
import { listTrips } from '../server/ops/trips.ts';
import { createTripAction } from './actions.ts';

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const trips = await listTrips(await getDb(), await getActor());
  const key = crypto.randomUUID(); // one key per rendered form: a double click cannot create two trips
  return (
    <>
      <h1>Your trips</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {trips.length === 0 && <p className="card">No trips yet. Create your first trip below.</p>}
      {trips.map(t => (
        <Link key={t.id} href={`/trips/${t.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="card row">
            <div><strong>{t.name}</strong><div className="muted">{t.start_date ?? 'no dates'} to {t.end_date ?? 'no dates'} | {t.base_currency}</div></div>
            <span className="chip">{t.status}</span>
          </div>
        </Link>
      ))}
      <form action={createTripAction} className="card">
        <h2>New trip</h2>
        <input type="hidden" name="key" value={key} />
        <label htmlFor="name">Trip name</label>
        <input id="name" name="name" required maxLength={120} />
        <label htmlFor="currency">Reporting currency</label>
        <select id="currency" name="currency" defaultValue="INR">
          {['INR', 'USD', 'EUR', 'GBP', 'JPY', 'KWD'].map(c => <option key={c}>{c}</option>)}
        </select>
        <label htmlFor="start">Start date (optional)</label>
        <input id="start" name="start" type="date" />
        <label htmlFor="end">End date (optional)</label>
        <input id="end" name="end" type="date" />
        <p><button type="submit">Create trip</button></p>
      </form>
    </>
  );
}
