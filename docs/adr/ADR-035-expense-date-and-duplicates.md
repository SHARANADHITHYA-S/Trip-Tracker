# ADR-035: Expense date and duplicates

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: WF-Q44/45

## Decision
Expense date outside trip dates: allowed with warning. Possible duplicate (same trip, amount, date, payer): warning with override note, audited.

## Rationale
WF-Q44/45 left rules "configurable"; fixed defaults are enough.
