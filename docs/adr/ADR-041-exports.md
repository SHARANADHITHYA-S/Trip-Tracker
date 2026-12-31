# ADR-041: Exports

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: API s11

## Decision
PDF via a server-side PDF library, Excel via exceljs, CSV for audit. Maximum 10,000 rows per export. Every export writes an audit event.

## Rationale
Closes the open export decision.
