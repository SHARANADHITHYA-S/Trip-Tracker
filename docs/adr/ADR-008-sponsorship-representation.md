# ADR-008: Sponsorship representation

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s7.2 and s14

## Decision
External sponsors: one sponsorships row (tracks expected/received status) plus the allocation row for the sponsor. Member "treats" are NOT sponsorships: the treating member simply carries the allocation. Never record the same money in both sponsorships and payment_funding_sources.

## Rationale
DB doc left this open and warned of double counting.
