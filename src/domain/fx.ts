import { digitsOf } from './money.ts';

const RATE_SCALE = 10n ** 10n; // NUMERIC(20,10)

/** Parse a rate string (target units per 1 source unit) to a scaled bigint. */
export function parseRate(text: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,10}))?$/.exec(text.trim());
  if (!m) throw new Error(`Invalid rate "${text}" (max 10 decimals)`);
  const r = BigInt(m[1]) * RATE_SCALE + BigInt((m[2] ?? '').padEnd(10, '0'));
  if (r <= 0n) throw new Error('Rate must be positive');
  return r;
}

/** Convert minor units between currencies, rounding half-up once (D-06, D-07). */
export function convertMinor(amount: bigint, from: string, to: string, rate: string | bigint): bigint {
  if (amount < 0n) throw new Error('Negative amount');
  const r = typeof rate === 'string' ? parseRate(rate) : rate;
  const shift = digitsOf(to) - digitsOf(from);
  let num = amount * r;
  let den = RATE_SCALE;
  if (shift >= 0) num *= 10n ** BigInt(shift);
  else den *= 10n ** BigInt(-shift);
  return (num * 2n + den) / (den * 2n); // round half up
}
