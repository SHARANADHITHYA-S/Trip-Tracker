import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';

/** Set (or change) a budget for one category, or for the whole trip when categoryId is omitted. In the trip currency. */
export async function setBudget(db: Db, actor: Actor, tripId: string, input: { categoryId?: string; amountMinor: bigint }) {
  if (input.amountMinor <= 0n) fail('VALIDATION_ERROR', 'The budget must be more than zero');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageBudgets');
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    if (input.categoryId && !(await tx.query('SELECT 1 FROM expense_categories WHERE id=$1 AND (trip_id IS NULL OR trip_id=$2)', [input.categoryId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown category');
    const upd = await tx.query<{ id: string }>('UPDATE trip_budgets SET amount_minor=$3 WHERE trip_id=$1 AND category_id IS NOT DISTINCT FROM $2::uuid RETURNING id', [tripId, input.categoryId ?? null, input.amountMinor]);
    const id = upd[0]?.id ?? (await tx.query<{ id: string }>('INSERT INTO trip_budgets (trip_id, category_id, amount_minor, currency) VALUES ($1,$2,$3,$4) RETURNING id', [tripId, input.categoryId ?? null, input.amountMinor, t.base_currency]))[0].id;
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip_budget', entityId: id, action: 'set', after: { category: input.categoryId ?? 'whole trip', amount_minor: input.amountMinor } });
    return { budgetId: id };
  });
}

export async function removeBudget(db: Db, actor: Actor, tripId: string, budgetId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageBudgets');
    const r = await tx.query('DELETE FROM trip_budgets WHERE id=$1 AND trip_id=$2 RETURNING id', [budgetId, tripId]);
    if (!r.length) fail('NOT_FOUND', 'Budget not found');
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip_budget', entityId: budgetId, action: 'remove' });
    return { budgetId };
  });
}

export interface BudgetLine { id: string; name: string; budgetMinor: string; spentMinor: string; pendingMinor: string; percent: number; level: 'ok' | 'warning' | 'over' }

/** Budgets against what was spent (approved) and what is waiting for approval. Warning from 80 percent, over above 100. */
export async function budgetStatus(db: Db, actor: Actor, tripId: string): Promise<BudgetLine[]> {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    const rows = await tx.query<any>(
      `SELECT b.id, b.amount_minor, b.category_id, COALESCE(c.name, 'Whole trip') AS name,
              (SELECT COALESCE(SUM(e.base_amount_minor),0) FROM expenses e WHERE e.trip_id=b.trip_id AND e.status='approved' AND (b.category_id IS NULL OR e.category_id=b.category_id)) AS spent,
              (SELECT COALESCE(SUM(e.base_amount_minor),0) FROM expenses e WHERE e.trip_id=b.trip_id AND e.status IN ('draft','pending') AND (b.category_id IS NULL OR e.category_id=b.category_id)) AS pending
         FROM trip_budgets b LEFT JOIN expense_categories c ON c.id=b.category_id WHERE b.trip_id=$1 ORDER BY (b.category_id IS NOT NULL), c.name`, [tripId]);
    return rows.map((r: any) => {
      const budget = big(r.amount_minor), spent = big(r.spent);
      const percent = Number((spent * 1000n) / budget) / 10;
      return { id: r.id, name: r.name, budgetMinor: budget.toString(), spentMinor: spent.toString(), pendingMinor: big(r.pending).toString(), percent, level: percent > 100 ? 'over' : percent >= 80 ? 'warning' : 'ok' } as BudgetLine;
    });
  });
}
