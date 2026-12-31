import { sumPositions, type Positions } from './positions.ts';

const total = (xs: { amount: bigint }[]) => xs.reduce((a, x) => a + x.amount, 0n);
export const checkAllocationSum = (expenseTotal: bigint, allocs: { amount: bigint }[]): boolean => total(allocs) === expenseTotal; // INV-01
export const checkFundingSum = (payment: bigint, sources: { amount: bigint }[]): boolean => total(sources) === payment; // INV-02
export const checkZeroSum = (p: Positions): boolean => sumPositions(p) === 0n; // INV-04

export type FundTxType = 'contribution' | 'transfer_in' | 'transfer_out' | 'withdrawal' | 'expense_payment' | 'refund' | 'distribution' | 'adjustment_in' | 'adjustment_out' | 'reversal_in' | 'reversal_out';
export interface FundTx { type: FundTxType; amount: bigint }
const INFLOW = new Set<FundTxType>(['contribution', 'transfer_in', 'refund', 'adjustment_in', 'reversal_in']);
export const fundBalance = (tx: FundTx[]): bigint => tx.reduce((a, t) => a + (INFLOW.has(t.type) ? t.amount : -t.amount), 0n);

/** INV-05 / V10: a debit that would take the balance below zero is rejected. */
export function applyFundTx(tx: FundTx[], next: FundTx): FundTx[] {
  const after = [...tx, next];
  if (fundBalance(after) < 0n) throw new Error('Insufficient fund balance');
  return after;
}
