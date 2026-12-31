import type { Db } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';
import { parseRate } from '../../domain/fx.ts';

/** Add an exchange rate: how many units of the trip currency you get for 1 unit of the foreign currency. Old rates are kept; the newest is used. */
export async function addExchangeRate(db: Db, actor: Actor, tripId: string, input: { fromCurrency: string; rate: string; rateDate: string; note?: string }) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'manageRates');
    if (['closed', 'archived', 'cancelled'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open for changes');
    try { parseRate(input.rate); } catch (e) { return fail('VALIDATION_ERROR', (e as Error).message); }
    const [t] = await tx.query<{ base_currency: string }>('SELECT base_currency FROM trips WHERE id=$1', [tripId]);
    if (input.fromCurrency === t.base_currency) fail('VALIDATION_ERROR', 'The foreign currency must differ from the trip currency');
    if (!(await tx.query('SELECT 1 FROM currencies WHERE code=$1 AND enabled', [input.fromCurrency])).length) fail('VALIDATION_ERROR', `Currency ${input.fromCurrency} is not available`);
    const [r] = await tx.query<{ id: string }>(
      `INSERT INTO exchange_rates (trip_id, from_currency, to_currency, rate, rate_date, source_note, entered_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [tripId, input.fromCurrency, t.base_currency, input.rate.trim(), input.rateDate, input.note ?? null, actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'exchange_rate', entityId: r.id, action: 'add', after: { from: input.fromCurrency, to: t.base_currency, rate: input.rate } });
    return { rateId: r.id };
  });
}

export async function listExchangeRates(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    return tx.query<{ id: string; from_currency: string; to_currency: string; rate: string; rate_date: string; source_note: string | null }>(
      `SELECT id, from_currency, to_currency, rate::text, rate_date::text, source_note FROM exchange_rates WHERE trip_id=$1 ORDER BY rate_date DESC, created_at DESC`, [tripId]);
  });
}

/** Newest rate for a currency, used when an expense is entered in that currency. */
export async function latestRateId(db: Db, tripId: string, fromCurrency: string): Promise<string | undefined> {
  const r = await db.query<{ id: string }>('SELECT id FROM exchange_rates WHERE trip_id=$1 AND from_currency=$2 ORDER BY rate_date DESC, created_at DESC LIMIT 1', [tripId, fromCurrency]);
  return r[0]?.id;
}
