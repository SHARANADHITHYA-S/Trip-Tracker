# ADR-001: Users

- Status: Accepted (30 December 2026)
- Source: You
- Replaces / changes: Auth/RLS/invitation designs become the hosting phase (R6)

## Decision
Single local user now ("solo mode"). Trip members are named people (contacts) that you enter manually; no login and no friends. The model keeps user_id, roles and ownership so accounts can be added when the app is hosted online (hosting phase, release R6).

## Rationale
Removes auth, invitations, email and RLS from the critical path but avoids a rewrite later. Build the seams now, not the features.
