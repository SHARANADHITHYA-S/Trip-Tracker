# ADR-021: Performance and capacity targets

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: REQ-040/041/066/067

## Decision
p95 API <= 500 ms and balances for 1,000 expenses / 20 members <= 300 ms on the PC; phone first load <= 3 s on home Wi-Fi. Capacity design target: 50 trips, 5,000 expenses per trip, 30 members per trip. Verified with a seed generator.

## Rationale
Review item CR-02: numeric, measurable targets.
