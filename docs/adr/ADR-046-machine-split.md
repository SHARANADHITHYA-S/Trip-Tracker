# ADR-046: Machine split

- Status: Accepted (30 December 2026)
- Source: You
- Replaces / changes: D-02, D-19

## Decision
Company laptop = build only: source code, documents, pure-logic tests, SQL migrations, synthetic data. No PostgreSQL, no real trip data, no server. Personal laptop = PostgreSQL, the running app, real trip data, backups. Code moves between them with Git (check company policy first).

## Rationale
Keeps personal financial data off the company device and respects that you cannot install a database there.
