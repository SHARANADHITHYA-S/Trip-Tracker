# ADR-026: Idempotency

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s6.4, 7.4, 8.2, API s6

## Decision
One idempotency_keys table (key, operation, actor, request_hash, result_ref, created_at, UNIQUE(operation, actor, key)). Client creates a UUID per form open and re-sends it on retry. Same key + same payload returns the stored result; same key + different payload returns CONFLICT. UI disables submit while in flight.

## Rationale
The API doc defines the behaviour but the DB had keys on only 3 tables.
