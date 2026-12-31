# ADR-007: Allocation invariant (single formula)

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: SRS s3, Arch s6, API s5.1, DB s11

## Decision
For every approved expense: SUM(all allocation rows) = expense total (in expense currency minor units). Allocation rows may target a member or an external party. Sponsor-first: sponsor amounts are allocated first as rows for the sponsor; only the residual is split among members.

## Rationale
The documents stated three different formulas. This one is simple to test and needs no special case in balance maths.
