# ADR-004: Phone access

- Status: Accepted (30 December 2026)
- Source: You + Architect
- Replaces / changes: Arch section 8 PWA; Deployment doc

## Decision
SUPERSEDED by your answers: no local server and no phone over LAN for now. PWA install is tested after online hosting (R6) where the host provides HTTPS. Until then, test the responsive layout with browser device emulation on the personal laptop.

## Rationale
Plain http://192.168.x.x does not allow PWA install or service workers on phones. Without HTTPS the app still works as a normal web page.
