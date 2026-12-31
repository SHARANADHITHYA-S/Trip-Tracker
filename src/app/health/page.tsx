import Link from 'next/link';
import { getDb, isDemoStore } from '../../server/runtime.ts';
import { healthCheck } from '../../server/health.ts';
import { runCheckAction } from '../actions.ts';

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ error?: string; result?: string }> }) {
  const { error, result } = await searchParams;
  const h = await healthCheck(await getDb());
  const stale = h.backupAgeHours === null || h.backupAgeHours > 48;
  const tile = (title: string, value: string, bad = false) => (
    <div className="card" style={{ flex: '1 1 200px' }}><div className="muted">{title}</div><div style={{ fontWeight: 700 }} className={bad ? 'neg' : ''}>{value}</div></div>
  );
  return (
    <>
      <p><Link href="/">All trips</Link></p>
      <h1>Health and backups</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {h.maintenance && <p className="banner" role="status">Maintenance mode is on: the app is read-only.</p>}
      {result && <p className={result.startsWith('OK') ? 'banner' : 'error'} role="status">{result}</p>}
      <div className="row" style={{ alignItems: 'stretch' }}>
        {tile('Database', h.database === 'ok' ? 'Reachable' : 'Not reachable', h.database !== 'ok')}
        {tile('Store', isDemoStore() ? 'Local test store (synthetic data)' : 'PostgreSQL')}
        {tile('Schema version', h.migration ?? 'unknown')}
      </div>
      <div className="row" style={{ alignItems: 'stretch' }}>
        {tile('Last backup', h.lastBackup ? `${h.lastBackup.at.slice(0, 16)} (${h.backupAgeHours} h ago)` : 'No backup recorded', stale && !isDemoStore())}
        {tile('Restore verified', h.lastBackup?.verifiedAt ? h.lastBackup.verifiedAt.slice(0, 16) : 'Not yet', !h.lastBackup?.verifiedAt && !isDemoStore())}
        {tile('Last consistency check', h.lastInvariantCheck ? `${h.lastInvariantCheck.at.slice(0, 16)} - ${h.lastInvariantCheck.ok ? 'passed' : 'FAILED'}` : 'Not run yet', h.lastInvariantCheck?.ok === false)}
      </div>
      {isDemoStore() && <p className="muted">Backups apply to the real PostgreSQL database on the personal laptop; the local test store is not backed up.</p>}
      <form action={runCheckAction} className="card">
        <p>Checks that every expense adds up and every trip balances to zero.</p>
        <button type="submit" className="secondary">Run consistency check</button>
      </form>
    </>
  );
}
