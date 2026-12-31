import type { Tx } from '../db.ts';
import { big } from '../db.ts';

/** Cash a shared fund holds, in its currency. Reversed transactions and their reversals cancel out. Money committed to unfinished expenses is already held back. */
export async function fundBalance(tx: Tx, tripId: string, fundId: string, excludeExpenseId?: string): Promise<bigint> {
  const [t] = await tx.query<{ v: unknown }>(
    `SELECT COALESCE(SUM(CASE WHEN transaction_type IN ('contribution','refund','transfer_in') THEN amount_minor
                              WHEN transaction_type IN ('withdrawal','distribution','transfer_out') THEN -amount_minor ELSE 0 END),0) AS v
       FROM fund_transactions x
      WHERE x.trip_id=$1 AND x.shared_fund_id=$2 AND x.transaction_type <> 'reversal'
        AND NOT EXISTS (SELECT 1 FROM fund_transactions r WHERE r.related_transaction_id = x.id AND r.transaction_type='reversal')`, [tripId, fundId]);
  const [s] = await tx.query<{ v: unknown }>(
    `SELECT COALESCE(SUM(f.amount_minor),0) AS v
       FROM payment_funding_sources f JOIN expense_payments p ON p.id=f.expense_payment_id JOIN expenses e ON e.id=p.expense_id
      WHERE f.trip_id=$1 AND f.shared_fund_id=$2 AND p.status <> 'reversed'
        AND e.status IN ('draft','pending','approved','correction_pending') AND ($3::uuid IS NULL OR e.id <> $3::uuid)`, [tripId, fundId, excludeExpenseId ?? null]);
  return big(t.v) - big(s.v);
}
