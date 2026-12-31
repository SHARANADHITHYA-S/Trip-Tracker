import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { listAudit } from '../../../../server/ops/settings.ts';
import { getTrip } from '../../../../server/ops/trips.ts';
import { AppError } from '../../../../server/errors.ts';

export default async function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const actor = await getActor();
  let trip, rows;
  try { trip = (await getTrip(db, actor, id)).trip; rows = await listAudit(db, actor, id, 200); }
  catch (e) { if (e instanceof AppError && (e.code === 'NOT_FOUND')) notFound(); if (e instanceof AppError && e.code === 'FORBIDDEN') return <p className="card">You do not have access to the history of this trip.</p>; throw e; }
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {trip.name}</Link></p>
      <h1>History</h1>
      <p className="muted">Every change is recorded and cannot be edited. Newest first.</p>
      <div className="card">
        {rows.length === 0 && <p className="muted">Nothing recorded yet.</p>}
        <ul className="plain">
          {rows.map(r => (
            <li key={r.id}>
              <div className="row"><strong>{r.entity_type.replace('_', ' ')} {r.action.replace('_', ' ')}</strong><span className="muted">{r.created_at.slice(0, 19)}</span></div>
              <div className="muted">by {r.actor_name ?? 'system'}{r.reason ? ` | reason: ${r.reason}` : ''}</div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
