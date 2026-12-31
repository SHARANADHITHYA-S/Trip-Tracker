# ADR-024: Currencies

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s3

## Decision
Seed currencies table with ISO 4217 codes and minor digits. Enabled by default: INR, USD, EUR, GBP, AED, SGD, JPY, THB. Owner can enable more.

## Rationale
Defines "supported currencies".
