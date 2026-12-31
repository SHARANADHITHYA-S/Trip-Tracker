# ADR-042: Base currency lock

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: WF-Q15

## Decision
Trip base currency is editable until the first approved expense exists, then locked. Changing later is a controlled correction (out of MVP).

## Rationale
Avoids re-basing every historical snapshot.
