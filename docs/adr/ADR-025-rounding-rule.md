# ADR-025: Rounding rule

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: SRS s5, WF-Q38

## Decision
Largest-remainder method on minor units. Ties broken by member sort order (trip_members.created_at, then id). The rounding adjustment is stored on the allocation row flagged is_rounding_adjustment and shown in the UI.

## Rationale
Deterministic and transparent as required by SRS s5.
