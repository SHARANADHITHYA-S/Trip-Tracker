# ADR-012: Owner model

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s4.2, REQ-082

## Decision
trip_members.role is the single source of truth. Remove trips.owner_id (or make it a generated/derived view). Exactly one active owner enforced by a partial unique index. Multiple owners deferred (REQ-082).

## Rationale
Two sources of truth for owner will diverge. Permission doc already says exactly one owner.
