# ADR-006: Money representation

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB section 3 (NUMERIC(18,4))

## Decision
Store money as BIGINT minor units plus a currency code. A currencies table holds code and minor_digits (INR 2, JPY 0, KWD 3). FX rate NUMERIC(20,10). Conversion rounding: half-up to minor units.

## Rationale
Removes float risk, matches the API catalogue, and makes per-currency precision explicit.
