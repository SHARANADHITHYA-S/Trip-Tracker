# ADR-050: Positions in code, not SQL

- Status: Accepted (30 December 2026)
- Source: Build, 30 Dec 2026
- Replaces / changes: Database v1.1 view list

## Decision
Net positions and settlement suggestions are computed only in the domain library; no v_member_positions or v_settlement_suggestions SQL views.

## Rationale
One implementation of the money rules is easier to test and cannot drift from a second one in SQL.
