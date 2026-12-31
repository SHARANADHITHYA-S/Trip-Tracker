# ADR-027: Retry wording (one rule)

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Arch s8, Screens s7

## Decision
On network failure the UI says "Status unknown. Retry is safe." and Retry re-sends the same idempotency key. No "verify first" step and no offline queue.

## Rationale
Architecture, API and Screens worded this differently (review CR-07).
