# ADR-037: Dispute target

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s10.1

## Decision
Replace polymorphic target_id with nullable FKs (expense_id, allocation_id, settlement_payment_id, vendor_bill_id) and a CHECK that exactly one is set.

## Rationale
Real foreign keys instead of "validated by trusted code".
