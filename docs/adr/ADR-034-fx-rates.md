# ADR-034: FX rates

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: SRS s5, DB s6.6

## Decision
Rate stored as units of "to" currency per 1 "from". Manual entry with date. An override creates a new rate row (override_of_id) and never edits the old row. The expense stores exchange_rate_id and a snapshot value.

## Rationale
Review gap on override history.
