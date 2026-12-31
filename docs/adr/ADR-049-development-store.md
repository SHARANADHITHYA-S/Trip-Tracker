# ADR-049: Development store

- Status: Accepted (30 December 2026)
- Source: Build, 30 Dec 2026
- Replaces / changes: Nothing replaced; adds a safe dev default.

## Decision
For development on a machine with no database, the app uses an in-process PostgreSQL (PGlite) folder when DATABASE_URL is not set; real PostgreSQL when it is set. Synthetic data only on the company laptop.

## Rationale
Lets the app run and be tested here without installing a server, while the code path is identical SQL.
