// Money helpers. All amounts are bigint minor units. No floating point.
export const CURRENCY_DIGITS: Record<string, number> = { INR: 2, USD: 2, EUR: 2, GBP: 2, JPY: 0, KWD: 3 };
export const digitsOf = (code: string): number => {
  const d = CURRENCY_DIGITS[code];
  if (d === undefined) throw new Error(`Unknown currency ${code}`);
  return d;
};
/** Parse a decimal string like "1234.50" to minor units. Rejects more fractional digits than the currency allows. */
export function parseMinor(text: string, currency: string): bigint {
  const digits = digitsOf(currency);
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!m) throw new Error(`Invalid amount "${text}"`);
  const frac = m[3] ?? '';
  if (frac.length > digits) throw new Error(`Too many decimals for ${currency}`);
  const v = BigInt(m[2] + frac.padEnd(digits, '0'));
  return m[1] === '-' ? -v : v;
}
/** Format minor units as a plain decimal string (no grouping). */
export function formatMinor(minor: bigint, currency: string): string {
  const digits = digitsOf(currency);
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const s = abs.toString().padStart(digits + 1, '0');
  const body = digits === 0 ? s : `${s.slice(0, -digits)}.${s.slice(-digits)}`;
  return neg ? `-${body}` : body;
}
/** Indian digit grouping (lakh/crore) for display: 1234567.5 -> 12,34,567.50 */
export function groupIndian(decimal: string): string {
  const neg = decimal.startsWith('-');
  const [i, f] = decimal.replace('-', '').split('.');
  const last3 = i.slice(-3);
  const rest = i.slice(0, -3);
  const g = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return (neg ? '-' : '') + g + (f !== undefined ? '.' + f : '');
}
