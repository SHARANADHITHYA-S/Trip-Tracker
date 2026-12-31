import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { getTrip } from '../../../../server/ops/trips.ts';
import { listVendorBills, listVendors } from '../../../../server/ops/vendors.ts';
import { AppError } from '../../../../server/errors.ts';
import { createBillAction, createVendorAction, payBillAction } from '../../../actions.ts';
import { money } from '../../../fmt.ts';

export default async function VendorsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let d;
  try { d = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const vendors = await listVendors(db, actor, id);
  const bills = await listVendorBills(db, actor, id);
  const cur = d.trip.base_currency;
  const owner = d.role === 'owner';
  const closed = ['closed', 'archived', 'cancelled'].includes(d.trip.status);
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {d.trip.name}</Link></p>
      <h1>Vendors and bills</h1>
      <p className="muted">Track what you owe a hotel, agency or shop and who has paid it. This list does not change balances. When someone pays a bill, also add it as an expense so the cost is shared.</p>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="card" aria-labelledby="bills">
        <h2 id="bills">Bills</h2>
        {bills.length === 0 && <p className="muted">No bills yet.</p>}
        <ul className="plain">{bills.map((b: any) => (
          <li key={b.id}>
            <div className="row"><span><strong>{b.vendor}</strong>: {b.description}{b.due_date ? <span className="muted"> (due {b.due_date})</span> : null}</span><span>{money(b.paid_minor, b.currency)} of {money(b.amount_minor, b.currency)} <span className="chip">{b.status}</span></span></div>
            {owner && !['paid', 'cancelled'].includes(b.status) && (
              <details><summary>Record a payment</summary>
                <form action={payBillAction}>
                  <input type="hidden" name="tripId" value={id} /><input type="hidden" name="billId" value={b.id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={b.currency} />
                  <label htmlFor={`pm${b.id}`}>Who paid</label>
                  <select id={`pm${b.id}`} name="member">{d.members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
                  <label htmlFor={`pa${b.id}`}>Amount ({b.currency})</label>
                  <input id={`pa${b.id}`} name="amount" inputMode="decimal" required />
                  <p><button type="submit">Record payment</button></p>
                </form>
              </details>
            )}
          </li>))}</ul>
      </section>

      {owner && !closed && (
        <>
          <form action={createVendorAction} className="card">
            <input type="hidden" name="tripId" value={id} />
            <h2>Add a vendor</h2>
            <label htmlFor="vname">Name</label><input id="vname" name="name" required maxLength={100} />
            <label htmlFor="vcontact">Contact (optional)</label><input id="vcontact" name="contact" maxLength={200} />
            <p><button className="secondary" type="submit">Add vendor</button></p>
          </form>

          {vendors.length > 0 && (
            <form action={createBillAction} className="card">
              <input type="hidden" name="tripId" value={id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={cur} />
              <h2>Add a bill</h2>
              <label htmlFor="bv">Vendor</label>
              <select id="bv" name="vendor">{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
              <label htmlFor="bd">What is it for</label><input id="bd" name="description" required maxLength={200} />
              <label htmlFor="ba">Amount ({cur})</label><input id="ba" name="amount" inputMode="decimal" required />
              <label htmlFor="br">Bill number (optional)</label><input id="br" name="reference" maxLength={60} />
              <label htmlFor="bu">Due date (optional)</label><input id="bu" name="due" type="date" />
              <fieldset style={{ border: 0, padding: 0, margin: '10px 0 0' }}>
                <legend style={{ fontWeight: 600 }}>Who is responsible (shared equally)</legend>
                {d.members.map(m => (
                  <div className="check" key={m.id}><input id={`bw${m.id}`} type="checkbox" name="who" value={m.id} defaultChecked /><label htmlFor={`bw${m.id}`} style={{ margin: 0, fontWeight: 400 }}>{m.display_name}</label></div>
                ))}
              </fieldset>
              <p><button type="submit">Save bill</button></p>
            </form>
          )}
        </>
      )}
    </>
  );
}
