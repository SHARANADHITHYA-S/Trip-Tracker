# ADR-020: CI

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Arch s9, Deployment s5

## Decision
One local command "npm run verify" (lint, typecheck, unit, DB integration, build). Optional GitHub Actions using the same command (free for private repos within quota). Git hooks run it before push.

## Rationale
Same quality gate with no hosting.
