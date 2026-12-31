import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { getTrip } from '../../../../server/ops/trips.ts';
import { getStatement, reconciliationChecks } from '../../../../server/ops/closure.ts';
import { AppError } from '../../../../server/errors.ts';
import { archiveTripAction, cancelTripAction, closeTripAction, exceptionAction, reconcileAction, reopenTripAction, statementAction, statementResponseAction } from '../../../actions.ts';
import { money } from '../../../fmt.ts';

const label: Record<string, string> = { confirmed: 'agrees', disagreed: 'disagrees', acknowledged: 'seen', no_response: 'no answer yet' };

export default async function ClosurePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let d;
  try { d = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const { trip, role } = d;
  if (role !== 'owner') notFound();
  const checks = ['settling', 'reconciling'].includes(trip.status) ? await db.tx(tx => reconciliationChecks(tx, id)) : [];
  const exc = await db.query<{ item_ref: string; reason: string }>('SELECT item_ref, reason FROM closure_exceptions WHERE trip_id=$1', [id]);
  const accepted = new Set(exc.map(x => x.item_ref));
  const stmt = await getStatement(db, actor, id);
  const snap = stmt?.snapshot_data as any;
  const cur = trip.base_currency;
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {trip.name}</Link></p>
      <h1>Closing the trip</h1>
      <div className="row"><span>Status</span><span className="chip">{trip.status}</span></div>
      {error && <p className="error" role="alert">{error}</p>}

      {checks.length > 0 && (
        <section className="card" aria-labelledby="chk">
          <h2 id="chk">Final checks</h2>
          <ul className="plain">{checks.map(c => {
            const left = (c.refs ?? []).filter(r => !accepted.has(r));
            const okish = c.ok || (c.refs?.length && left.length === 0);
            return (
              <li key={c.code}>
                <div className="row"><span>{c.message}</span><span className={okish ? 'pos' : 'neg'}>{c.ok ? 'OK' : okish ? 'accepted' : 'needs attention'}</span></div>
                {!c.ok && left.length > 0 && (
                  <form action={exceptionAction}>
                    <input type="hidden" name="tripId" value={id} />
                    <label htmlFor={`x${c.code}`}>Accept this and close anyway (reason, required)</label>
                    <input id={`x${c.code}`} name="reason" required />
                    {left.map(r => <p key={r}><button className="secondary" type="submit" name="ref" value={r}>Accept item {r.split(':')[0]}</button></p>)}
                  </form>
                )}
              </li>
            );
          })}</ul>
          {exc.length > 0 && <p className="muted">Accepted: {exc.map(x => x.reason).join('; ')}</p>}
          <form action={reconcileAction}><input type="hidden" name="tripId" value={id} /><button className="secondary" type="submit">Save a record of these checks</button></form>
        </section>
      )}

      {trip.status === 'reconciling' && (
        <section className="card" aria-labelledby="stmt">
          <h2 id="stmt">Final statement</h2>
          {!stmt && <p className="muted">No statement yet. Issue one when the checks are fine. It freezes everyone&apos;s figures.</p>}
          {stmt && (
            <>
              <p>Version {stmt.version_no}, issued {stmt.data_as_of.slice(0, 16)}. {snap.approvedExpenses} expenses, total {money(snap.approvedTotalMinor, cur)}.</p>
              <ul className="plain">{stmt.confirmations.map((c: any) => (
                <li key={c.member_id}>
                  <div className="row"><span>{c.display_name}</span><span className="chip">{label[c.response]}</span></div>
                  {c.response_note && <p className="muted">{c.response_note}</p>}
                  <form action={statementResponseAction} className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="statementId" value={stmt.id} /><input type="hidden" name="member" value={c.member_id} />
                    <label htmlFor={`n${c.member_id}`} style={{ margin: 0 }}>Note</label><input id={`n${c.member_id}`} name="note" style={{ width: 160 }} />
                    <button className="secondary" type="submit" name="response" value="confirmed">Agrees</button>
                    <button className="danger" type="submit" name="response" value="disagreed">Disagrees</button>
                  </form>
                </li>))}</ul>
            </>
          )}
          <form action={statementAction}><input type="hidden" name="tripId" value={id} /><button className={stmt ? 'secondary' : ''} type="submit">{stmt ? 'Issue a new statement' : 'Issue final statement'}</button></form>
          {stmt && <form action={closeTripAction} style={{ marginTop: 12 }}><input type="hidden" name="tripId" value={id} /><button type="submit">Close the trip</button></form>}
        </section>
      )}

      {stmt && trip.status === 'closed' && (
        <section className="card"><h2>Closed</h2>
          <p>The trip is closed and read-only. Final statement version {stmt.version_no} is confirmed.</p>
          <form action={archiveTripAction}><input type="hidden" name="tripId" value={id} /><button className="secondary" type="submit">Archive trip</button></form>
          <details><summary>Reopen</summary>
            <form action={reopenTripAction}><input type="hidden" name="tripId" value={id} /><label htmlFor="rr">Reason (required)</label><input id="rr" name="reason" required /><p><button className="danger" type="submit">Reopen for corrections</button></p></form>
          </details>
        </section>
      )}

      {['draft', 'active'].includes(trip.status) && (
        <section className="card"><h2>Cancel this trip</h2>
          <p className="muted">Only possible when no money has been recorded.</p>
          <form action={cancelTripAction}><input type="hidden" name="tripId" value={id} /><label htmlFor="cr">Reason (required)</label><input id="cr" name="reason" required /><p><button className="danger" type="submit">Cancel trip</button></p></form>
        </section>
      )}
      {trip.status === 'active' && <p className="muted">To close a trip, first move it to settling on the trip page.</p>}
    </>
  );
}
