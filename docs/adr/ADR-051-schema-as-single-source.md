# ADR-051: Schema as single source

- Status: Accepted (30 December 2026)
- Source: Build, 30 Dec 2026
- Replaces / changes: Hand-written dictionary and ERD

## Decision
The data dictionary, ERD source and SQL migration 0001 are generated from one schema definition; tables are emitted in dependency order.

## Rationale
Documents and database cannot disagree; the first generated SQL failed on real PostgreSQL ordering and this was fixed.
