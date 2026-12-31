import { formatMinor, groupIndian } from '../domain/money.ts';

/** Display money: INR gets lakh grouping, other currencies standard grouping. Input is minor units as bigint or string. */
export function money(minor: bigint | string, currency: string): string {
  const v = typeof minor === 'bigint' ? minor : BigInt(minor);
  const plain = formatMinor(v, currency);
  if (currency === 'INR') return `${currency} ${groupIndian(plain)}`;
  const neg = plain.startsWith('-');
  const [i, f] = plain.replace('-', '').split('.');
  return `${currency} ${neg ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${f !== undefined ? '.' + f : ''}`;
}
