# ADR-019: Environments

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Arch AD-12, Deployment s4

## Decision
On the personal laptop: three databases on the same local Postgres: triptracker_dev, triptracker_test (recreated each test run), triptracker (your real data). Separate DB roles and .env files. "Staging" = restore of last prod backup into the test DB to rehearse migrations.

## Rationale
Meets AD-12 (separate data and credentials) without paid projects.
