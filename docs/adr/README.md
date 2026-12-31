# Architecture Decision Records

One file per decision. Source of truth for the earlier decisions D-01 to D-48 is the Decisions sheet of the Gap Register and Fix Plan workbook; D-49 onward are made during the build. To change a decision, add a new ADR that supersedes it; do not edit history.

| ADR | Topic | Decision (short) |
|---|---|---|
| [ADR-001](ADR-001-users.md) | Users | Single local user now ("solo mode"). Trip members are named people (contacts) that you enter manually; no logi... |
| [ADR-002](ADR-002-stack.md) | Stack | Next.js + TypeScript, PostgreSQL 16 (native install on the PERSONAL laptop only), Drizzle ORM with hand-writte... |
| [ADR-003](ADR-003-scope.md) | Scope | Keep the full current MVP but build in 5 vertical releases R1-R5 so a usable app exists after R2. |
| [ADR-004](ADR-004-phone-access.md) | Phone access | SUPERSEDED by your answers: no local server and no phone over LAN for now. PWA install is tested after online ... |
| [ADR-005](ADR-005-data-access-and-transactions.md) | Data access and transactions | All writes go through a server-side service layer using a pooled pg connection. Each money operation runs in o... |
| [ADR-006](ADR-006-money-representation.md) | Money representation | Store money as BIGINT minor units plus a currency code. A currencies table holds code and minor_digits (INR 2,... |
| [ADR-007](ADR-007-allocation-invariant-single-formula.md) | Allocation invariant (single formula) | For every approved expense: SUM(all allocation rows) = expense total (in expense currency minor units). Alloca... |
| [ADR-008](ADR-008-sponsorship-representation.md) | Sponsorship representation | External sponsors: one sponsorships row (tracks expected/received status) plus the allocation row for the spon... |
| [ADR-009](ADR-009-net-balance-formula.md) | Net balance formula | Position(member) = DirectFunding + FundContributed - FundReturned - FundCashHeld - Responsibility + RefundShar... |
| [ADR-010](ADR-010-shared-fund-consumption.md) | Shared fund consumption | Member positions with a shared fund come from contributions, returns, cash held by the holder and responsibili... |
| [ADR-011](ADR-011-settlement-model.md) | Settlement model | Balances are always computed from source records. Settlement suggestions are computed on demand and never stor... |
| [ADR-012](ADR-012-owner-model.md) | Owner model | trip_members.role is the single source of truth. Remove trips.owner_id (or make it a generated/derived view). ... |
| [ADR-013](ADR-013-membership-history.md) | Membership history | One trip_members row per person per trip (stable id used by all financial rows). Status changes (join, leave, ... |
| [ADR-014](ADR-014-authorization.md) | Authorization | One server module authorize(actor, trip, action) driven by the Permission_Map data. Database RLS is deferred t... |
| [ADR-015](ADR-015-authentication.md) | Authentication | Solo mode: app passcode (hashed, from env) because the server is reachable on the LAN. Hosting phase: Auth.js ... |
| [ADR-016](ADR-016-invitations-and-email.md) | Invitations and email | No email anywhere. Invitations (hosting phase) are share links/codes (REQ-009 allows this) valid 7 days. Solo ... |
| [ADR-017](ADR-017-reminders.md) | Reminders | No cron service. Reminders are computed at read time (due soon / overdue badges) and in-app notifications are ... |
| [ADR-018](ADR-018-backup-and-rpo.md) | Backup and RPO | Daily pg_dump -Fc via Windows Task Scheduler to a local backup folder plus encrypted copies to your external d... |
| [ADR-019](ADR-019-environments.md) | Environments | On the personal laptop: three databases on the same local Postgres: triptracker_dev, triptracker_test (recreat... |
| [ADR-020](ADR-020-ci.md) | CI | One local command "npm run verify" (lint, typecheck, unit, DB integration, build). Optional GitHub Actions usi... |
| [ADR-021](ADR-021-performance-and-capacity-targets.md) | Performance and capacity targets | p95 API <= 500 ms and balances for 1,000 expenses / 20 members <= 300 ms on the PC; phone first load <= 3 s on... |
| [ADR-022](ADR-022-browser-device-matrix.md) | Browser/device matrix | Desktop: latest 2 versions of Chrome and Edge (primary), Firefox best-effort. Android: Chrome latest 2. iPhone... |
| [ADR-023](ADR-023-accessibility-target.md) | Accessibility target | WCAG 2.1 AA for core flows (sign-in, add expense, balances, record payment) checked with axe-core and manual k... |
| [ADR-024](ADR-024-currencies.md) | Currencies | Seed currencies table with ISO 4217 codes and minor digits. Enabled by default: INR, USD, EUR, GBP, AED, SGD, ... |
| [ADR-025](ADR-025-rounding-rule.md) | Rounding rule | Largest-remainder method on minor units. Ties broken by member sort order (trip_members.created_at, then id). ... |
| [ADR-026](ADR-026-idempotency.md) | Idempotency | One idempotency_keys table (key, operation, actor, request_hash, result_ref, created_at, UNIQUE(operation, act... |
| [ADR-027](ADR-027-retry-wording-one-rule.md) | Retry wording (one rule) | On network failure the UI says "Status unknown. Retry is safe." and Retry re-sends the same idempotency key. N... |
| [ADR-028](ADR-028-trip-lifecycle.md) | Trip lifecycle | States: draft, active, settling, reconciling, closed, archived, cancelled. See State_Machines. End date passin... |
| [ADR-029](ADR-029-defaults-for-solo-mode.md) | Defaults for solo mode | expense_approval_mode = none (submit approves immediately), self_approval_allowed = true, settlement_confirmat... |
| [ADR-030](ADR-030-deactivation-and-anonymization.md) | Deactivation and anonymization | Hosting phase: deactivate disables login; "anonymize" replaces display name with "Former member", clears email... |
| [ADR-031](ADR-031-template-goal.md) | Template goal | Treat this project as the template: same document set, folder structure, gates and checklists for every future... |
| [ADR-032](ADR-032-phase-3-approval.md) | Phase 3 approval | You are the Product Owner. Re-issue SRS v1.2, Register v1.2, Matrix v1.1 and Workflow v1.1 with status "Approv... |
| [ADR-033](ADR-033-document-control.md) | Document control | One docs/ folder in the repo, a document index, an ADR log (one file per decision, numbered) and a change log ... |
| [ADR-034](ADR-034-fx-rates.md) | FX rates | Rate stored as units of "to" currency per 1 "from". Manual entry with date. An override creates a new rate row... |
| [ADR-035](ADR-035-expense-date-and-duplicates.md) | Expense date and duplicates | Expense date outside trip dates: allowed with warning. Possible duplicate (same trip, amount, date, payer): wa... |
| [ADR-036](ADR-036-dispute-hold.md) | Dispute hold | Open dispute with disputed_amount holds that amount: it is shown in a "disputed" bucket and excluded from sett... |
| [ADR-037](ADR-037-dispute-target.md) | Dispute target | Replace polymorphic target_id with nullable FKs (expense_id, allocation_id, settlement_payment_id, vendor_bill... |
| [ADR-038](ADR-038-mobile-navigation.md) | Mobile navigation | Inside a trip: bottom bar Overview, Expenses, Balances, Funds, More. Trips list, notifications and profile are... |
| [ADR-039](ADR-039-logging-health-maintenance.md) | Logging, health, maintenance | Structured logs (pino) to a rotating local file. /health page shows DB status, migration version, last backup ... |
| [ADR-040](ADR-040-api-style.md) | API style | Route handlers for data operations (JSON, Zod validated). Server actions only for simple forms. Response envel... |
| [ADR-041](ADR-041-exports.md) | Exports | PDF via a server-side PDF library, Excel via exceljs, CSV for audit. Maximum 10,000 rows per export. Every exp... |
| [ADR-042](ADR-042-base-currency-lock.md) | Base currency lock | Trip base currency is editable until the first approved expense exists, then locked. Changing later is a contr... |
| [ADR-043](ADR-043-purge-of-data.md) | Purge of data | Owner may permanently purge a whole trip only after typing its name, an automatic backup, and a record in a se... |
| [ADR-044](ADR-044-statement-lifecycle.md) | Statement lifecycle | Statement confirm = Owner only. After confirmation edits are blocked; only controlled reopen (reason) creating... |
| [ADR-045](ADR-045-time-zone-and-locale.md) | Time zone and locale | Default time zone Asia/Kolkata and locale en-IN; stored UTC. Per-trip time zone field. |
| [ADR-046](ADR-046-machine-split.md) | Machine split | Company laptop = build only: source code, documents, pure-logic tests, SQL migrations, synthetic data. No Post... |
| [ADR-047](ADR-047-hosting-later-portability-rules.md) | Hosting later (portability rules) | Stay portable for a later online host: standard PostgreSQL features only, plain SQL migrations, config in envi... |
| [ADR-048](ADR-048-domain-first-build-template-pattern.md) | Domain-first build (template pattern) | Write the money logic as a pure TypeScript library with no database or UI dependency: splitting and rounding, ... |
| [ADR-049](ADR-049-development-store.md) | Development store | For development on a machine with no database, the app uses an in-process PostgreSQL (PGlite) folder when DATA... |
| [ADR-050](ADR-050-positions-in-code-not-sql.md) | Positions in code, not SQL | Net positions and settlement suggestions are computed only in the domain library; no v_member_positions or v_s... |
| [ADR-051](ADR-051-schema-as-single-source.md) | Schema as single source | The data dictionary, ERD source and SQL migration 0001 are generated from one schema definition; tables are em... |
