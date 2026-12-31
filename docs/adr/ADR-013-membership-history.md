# ADR-013: Membership history

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s4.3, WF-Q26

## Decision
One trip_members row per person per trip (stable id used by all financial rows). Status changes (join, leave, remove, suspend, rejoin) go to an append-only membership_events table.

## Rationale
Allocations reference member id, so rejoining must reuse the same id.
