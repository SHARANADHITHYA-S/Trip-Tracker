import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { computeTripPositions } from './balances.ts';
import { formatMinor } from '../../domain/money.ts';

/** Where the money went: approved spend by category and by person, from source rows. Base currency, minor units as strings. */
export async function tripSummary(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    const [tot] = await tx.query<{ n: number; v: unknown }>(`SELECT count(*)::int n, COALESCE(SUM(base_amount_minor),0) v FROM expenses WHERE trip_id=$1 AND status='approved'`, [tripId]);
    const cats = await tx.query<{ name: string; n: number; v: unknown }>(
      `SELECT COALESCE(c.name,'(no category)') AS name, count(*)::int n, SUM(e.base_amount_minor) v FROM expenses e LEFT JOIN expense_categories c ON c.id=e.category_id
        WHERE e.trip_id=$1 AND e.status='approved' GROUP BY 1 ORDER BY SUM(e.base_amount_minor) DESC`, [tripId]);
    const shares = await tx.query<{ name: string; v: unknown }>(
      `SELECT COALESCE(m.display_name, p.display_name) AS name, SUM(a.base_amount_minor) v FROM expense_allocations a JOIN expenses e ON e.id=a.expense_id AND e.status='approved'
         LEFT JOIN trip_members m ON m.id=a.member_id LEFT JOIN external_parties p ON p.id=a.external_party_id WHERE a.trip_id=$1 GROUP BY 1 ORDER BY 2 DESC`, [tripId]);
    const { members, pos } = await computeTripPositions(tx, tripId);
    return {
      currency: t.base_currency, expenseCount: tot.n, totalMinor: big(tot.v).toString(),
      byCategory: cats.map(c => ({ name: c.name, count: c.n, totalMinor: big(c.v).toString() })),
      byPerson: shares.map(s => ({ name: s.name, shareMinor: big(s.v).toString() })),
      net: members.map(m => ({ name: m.display_name, netMinor: (pos.get(m.id) ?? 0n).toString() })),
    };
  });
}

const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows: unknown[][]) => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';

/** CSV text for spreadsheets. Text cells starting with = + - @ are prefixed so a spreadsheet will not run them as formulas. */
export async function exportCsv(db: Db, actor: Actor, tripId: string, what: 'expenses' | 'settlements') {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'exportData');
    let out: string;
    if (what === 'expenses') {
      const r = await tx.query<any>(
        `SELECT e.expense_date::text d, e.description, COALESCE(c.name,'') cat, e.original_currency oc, e.original_amount_minor om, e.base_currency bc, e.base_amount_minor bm, e.status,
                COALESCE((SELECT string_agg(COALESCE(m.display_name,'fund'), '; ') FROM expense_payments p LEFT JOIN trip_members m ON m.id=p.paid_by_member_id WHERE p.expense_id=e.id),'') paid_by
           FROM expenses e LEFT JOIN expense_categories c ON c.id=e.category_id WHERE e.trip_id=$1 ORDER BY e.expense_date, e.created_at`, [tripId]);
      out = csv([['Date', 'Description', 'Category', 'Currency', 'Amount', 'Trip currency', 'Amount in trip currency', 'Status', 'Paid by'],
        ...r.map((x: any) => [x.d, x.description, x.cat, x.oc, formatMinor(big(x.om), x.oc), x.bc, formatMinor(big(x.bm), x.bc), x.status, x.paid_by])]);
    } else {
      const r = await tx.query<any>(
        `SELECT s.paid_at::date::text d, f.display_name f, t.display_name t, s.currency c, s.amount_minor a, s.status, COALESCE(s.method,'') m
           FROM settlement_payments s JOIN trip_members f ON f.id=s.from_member_id JOIN trip_members t ON t.id=s.to_member_id WHERE s.trip_id=$1 ORDER BY s.paid_at`, [tripId]);
      out = csv([['Date', 'From', 'To', 'Currency', 'Amount', 'Status', 'Method'], ...r.map((x: any) => [x.d, x.f, x.t, x.c, formatMinor(big(x.a), x.c), x.status, x.m])]);
    }
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'export', entityId: tripId, action: `export_${what}` });
    return out;
  });
}
