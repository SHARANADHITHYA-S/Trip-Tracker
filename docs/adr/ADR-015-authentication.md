# ADR-015: Authentication

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: REQ-031, AUTH-01..03

## Decision
Solo mode: app passcode (hashed, from env) because the server is reachable on the LAN. Hosting phase: Auth.js with username + password (no email dependency), password reset by owner or CLI script.

## Rationale
Supabase Auth password recovery needs email. Username/password avoids any email service.
