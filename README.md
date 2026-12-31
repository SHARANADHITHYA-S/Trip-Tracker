# Trip Expense Tracker

A personal, zero-cost web app for tracking shared trip expenses: who paid, who owes whom, and how to settle up. It was built as a practice project with a full SDLC process (requirements, design, build, test) and doubles as a reusable template for future projects.

> This is a learning project. Only synthetic/sample data should be used on shared or company machines.

## Main features
- **Trips and members**: create trips, add people, move a trip through phases (draft, active, settling, reconciling, closed, archived).
- **Expenses**: equal, percentage, exact-amount and itemized splits; several payers per expense; draft, approve, reject and void with an audit trail.
- **Multiple currencies**: exchange rates per trip, converted once and rounded half-up. Money is stored as integers (minor units), never floats.
- **Shared funds (kitty)**: contributions, withdrawals, paying expenses from the fund, returning leftovers.
- **Sponsors and outside parties**: someone outside the group covers part of an expense.
- **Refunds, disputes and vendor bills**: disputed amounts are held out of settlement suggestions.
- **Balances and settlements**: live net position per person (always sums to zero), suggested payments, recorded and reversible settlements.
- **Itemized bills, budgets, payment promises and reminders**: per-category budgets with warnings, due-date promises with overdue reminders.
- **Closing**: reconciliation checks, a final statement, then the trip becomes read-only (owner can reopen).
- **Reports and export**: trip summary and CSV downloads.
- **Safety**: append-only history, idempotent writes, consistency (health) check, maintenance mode, backup scripts.
- Works on a phone browser over home Wi-Fi (responsive layout).

## Tech stack
- **Next.js 16** (App Router, server actions, Turbopack), **React 19**, **TypeScript**
- **PostgreSQL 16** with hand-written SQL migrations (`db/migrations`)
- `pg` driver for real PostgreSQL; **PGlite** (in-process PostgreSQL) for tests and install-free development
- **Node.js 24** (runs TypeScript directly; tests use the built-in `node:test`)
- PowerShell scripts for backup and scheduled restore tests (`scripts/`)

## Architecture in brief
- `src/domain`: pure money logic (split, allocation, FX rounding), no database or framework imports.
- `src/server`: database access, authorization rules, audit log, and operations (`ops/`).
- `src/app`: pages and server actions.
- `db/migrations`: schema, triggers (append-only, no-delete) and constraints.
- Balances, suggestions and reminders are computed from records, never stored; corrections are new rows, never edits.

## How to run
Requirements: Node.js 24 or newer and npm.

```bash
npm install
npm run dev
```
Open http://localhost:3000.

- **Without `DATABASE_URL`**: the app uses a local PGlite database in `.data/pglite`. Nothing to install. Delete the `.data` folder to reset.
- **With real PostgreSQL**: create a database, copy `.env.example` to `.env.local`, set `DATABASE_URL=postgres://user:password@localhost:5432/triptracker`, then run `npm run dev`. Migrations apply automatically on start.
- **Phone on the same Wi-Fi**: see `docs/personal-laptop-setup.md`.

Other commands:
```bash
npm run verify   # run all tests (58)
npm run build    # production build
npm start        # run the production build
```

## Backups (PostgreSQL)
`scripts/backup.ps1` makes a `pg_dump` backup (optionally restore-tests it with `-Verify`), and `scripts/schedule-backup.ps1` schedules it on Windows. Details are in `docs/personal-laptop-setup.md`.

## Documents
- `docs/personal-laptop-setup.md`: PostgreSQL, backups, phone access
- `docs/hosting-plan.md`: what must be built before going online (sign-in, hosting)
- `docs/sdlc-template.md`: reusable process for the next project
- `docs/design-deviations.md`: where the build differs from the approved design, and what is not built yet

## Status
Single-user MVP complete and tested. Not built yet: hosting and sign-in, corrections of approved expenses, PDF statements and notifications (see `docs/design-deviations.md`).
