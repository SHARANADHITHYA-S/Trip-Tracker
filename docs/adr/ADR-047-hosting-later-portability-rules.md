# ADR-047: Hosting later (portability rules)

- Status: Accepted (30 December 2026)
- Source: You + Architect
- Replaces / changes: D-14, D-15

## Decision
Stay portable for a later online host: standard PostgreSQL features only, plain SQL migrations, config in environment variables, no vendor SDK in the domain code, stateless server. Hosting phase (R6) adds real authentication (even for one user, because a public site needs a login), HTTPS from the host, optional row-level security and a backup plan on the host. Provider chosen at R6 after checking current free-tier terms.

## Rationale
Avoids rework when you host. A solo passcode is not enough once the app is on the internet.
