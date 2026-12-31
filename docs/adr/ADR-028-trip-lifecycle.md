# ADR-028: Trip lifecycle

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: DB s4.2, WF s1

## Decision
States: draft, active, settling, reconciling, closed, archived, cancelled. See State_Machines. End date passing only shows a banner; the Owner moves the trip to settling. Cancelled stops new expenses; obligations continue.

## Rationale
The single "completed" status blurred end date and financial closure.
