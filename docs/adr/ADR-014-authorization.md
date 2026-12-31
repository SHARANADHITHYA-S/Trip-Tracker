# ADR-014: Authorization

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Permission doc s5, Arch s2

## Decision
One server module authorize(actor, trip, action) driven by the Permission_Map data. Database RLS is deferred to the hosting phase (policies are already designed in the Permission doc). The app connects with a least-privilege DB role (not superuser); audit_events grants are INSERT-only.

## Rationale
In solo mode RLS adds cost without reducing risk. Build the app-layer check now and add RLS when a second login exists.
