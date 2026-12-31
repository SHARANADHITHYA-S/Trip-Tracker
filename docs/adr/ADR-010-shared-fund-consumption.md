# ADR-010: Shared fund consumption

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: New (REQ-117/118 had no rule)

## Decision
Member positions with a shared fund come from contributions, returns, cash held by the holder and responsibility; no per-expense consumption attribution is needed. Holder cash is tracked per fund_transactions.holder_member_id. Unused-fund distribution default: contribution-proportional on net contribution.

## Rationale
Simpler than pro-rata consumption and still gives correct credit: contributors whose money paid for someone else’s share are owed by that person (see vector V5).
