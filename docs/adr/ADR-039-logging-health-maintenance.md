# ADR-039: Logging, health, maintenance

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: REQ-071/096, Deployment s11-13

## Decision
Structured logs (pino) to a rotating local file. /health page shows DB status, migration version, last backup age (red if over 36h) and invariant self-check result. MAINTENANCE=1 env flag makes the app read-only with a banner.

## Rationale
Supports monitoring and the recovery procedure that references maintenance mode.
