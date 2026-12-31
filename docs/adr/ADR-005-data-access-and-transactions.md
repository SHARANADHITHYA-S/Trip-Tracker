# ADR-005: Data access and transactions

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Arch AD-04, API section 5

## Decision
All writes go through a server-side service layer using a pooled pg connection. Each money operation runs in one DB transaction (BEGIN/COMMIT). Complex invariants are also enforced by DB constraints and trigger functions. No Supabase JS client.

## Rationale
Resolves the unspecified transaction mechanism. The Supabase JS client cannot run multi-table transactions.
