# ADR-009: Net balance formula

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: New content in SRS s3

## Decision
Position(member) = DirectFunding + FundContributed - FundReturned - FundCashHeld - Responsibility + RefundShare - RefundCashHeld - SponsorCashHeld + SettlementPaid - SettlementReceived. Zero-sum check: all member, external-party and fund-holder positions in a trip sum to 0. See Invariants_and_Tests.

## Rationale
No document defined balances. A single formula with a zero-sum check is the strongest integrity test you can have.
