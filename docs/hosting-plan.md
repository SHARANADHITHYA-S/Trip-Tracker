# Hosting plan (R6) - what must happen before this goes online

Status: **not built.** The app runs for one person on a laptop. Putting it on the internet is a separate release because the current code trusts whoever reaches it.

## Must-do before any public hosting
1. **Sign-in.** `getActor()` in `src/server/runtime.ts` returns the one local profile. Replace it with the signed-in user (a hosted auth service or a password + session table). Every server operation already takes an `actor`, and `authorize()` already enforces owner/member rules per trip, so this is one function plus a login page.
2. **People become users.** Members are currently names without logins (`trip_members.profile_id` is empty for them). Invitations (`invitations` table exists) link a member to a profile.
3. **Database access.** Run the app with a low-privilege role (`db/migrations/0004_roles.pg-only.sql`). Turn on row-level security as defence in depth (design in Database v1.1); the app-level `authorize()` stays the main control.
4. **Secrets and config.** `DATABASE_URL` and the session secret in the host's secret store, never in Git.
5. **HTTPS, rate limiting on login, backups** running on the hosted database (daily dump plus a tested restore).
6. **Privacy check** for friends' names and money: who can see what is already modelled (member visibility flags); review once with real users.

## Choosing a host (free tier, to be checked at the time)
Needs: Node 24 runtime, PostgreSQL 16, a way to run a scheduled backup. Free tiers change often, so compare current limits (database size, sleep behaviour, region) the week you decide. The app is a standard Next.js server and a standard PostgreSQL database, so moving between hosts is a config change.

## Exit criteria for R6
- Two real people can sign in and see only their own trips.
- A member cannot read or change a trip they are not in (test with two accounts).
- Backup and restore proven on the host.
- `MAINTENANCE=1` tested on the host.
