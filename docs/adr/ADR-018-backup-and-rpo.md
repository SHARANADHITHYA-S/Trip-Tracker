# ADR-018: Backup and RPO

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: Deployment s8-s10

## Decision
Daily pg_dump -Fc via Windows Task Scheduler to a local backup folder plus encrypted copies to your external drive and your personal Google Drive. Applies to the personal laptop, where real data lives. Keep 14 daily and 3 monthly. Pre-migration dump script. Weekly scripted restore into the test database with invariant checks. RPO target 24h, RTO target same day.

## Rationale
Fixes the weekly-vs-24h RPO conflict (CR-01 in the review) with free, scriptable tools.
