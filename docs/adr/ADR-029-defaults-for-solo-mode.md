# ADR-029: Defaults for solo mode

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: WF-Q46/47/59

## Decision
expense_approval_mode = none (submit approves immediately), self_approval_allowed = true, settlement_confirmation_mode = payer. For hosting phase the defaults become owner approval and dual confirmation.

## Rationale
Approval workflows are meaningless when you are the only user.
