# ADR-011: Settlement model

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s8, API s4.5, Screens PAY-xx

## Decision
Balances are always computed from source records. Settlement suggestions are computed on demand and never stored. A settlement_payments row is created only when a real payment is recorded. Expected transfers with due dates (settlement, reimbursement, fund contribution) live in one table: payment_obligations.

## Rationale
Removes the "persisted suggested settlement" ambiguity and the missing reimbursements table in one move.
