# ADR-036: Dispute hold

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: WF-Q64/65

## Decision
Open dispute with disputed_amount holds that amount: it is shown in a "disputed" bucket and excluded from settlement suggestions. Undisputed remainder proceeds. Resolver is the Owner; if the Owner raised it, the resolution needs a note (solo mode allows self-resolution with note).

## Rationale
Defines "hold" which had no representation.
