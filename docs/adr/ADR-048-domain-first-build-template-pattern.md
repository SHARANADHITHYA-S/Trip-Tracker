# ADR-048: Domain-first build (template pattern)

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: D-05

## Decision
Write the money logic as a pure TypeScript library with no database or UI dependency: splitting and rounding, balances, obligations, state machines, FX conversion. Test it with the worked vectors V1-V12 using node --test (Node 24 runs TypeScript directly, so no install is needed). Database, API and UI are thin layers on top.

## Rationale
Lets you prove the financial rules correct on the company laptop with zero setup, and is a reusable pattern for future projects.
