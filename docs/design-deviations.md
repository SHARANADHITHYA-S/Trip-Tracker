# Deviations from the approved Phase 4 design (30 Dec 2026)

Record of places where the build differs from Database v1.1 / API v1.1. Raise at the next document revision.

1. **No SQL views for positions and settlement suggestions.** `v_member_positions` and `v_settlement_suggestions` are not created. Positions and suggestions are computed only in `src/domain` so the money rules exist in one language (invariant INV-04 is checked in code on every balance read). Views created: `v_expense_official`, `v_fund_balance`, `v_obligation_status`.
2. **Schema generator ordering.** `schema.sql` shipped in Documents/v1.2 on 30 Dec had tables in an order that fails on real PostgreSQL (a table referencing a later one). Fixed: tables are now emitted in dependency order. The copy in Documents/v1.2 was regenerated. The Consistency Review check C-15 only counted parentheses and did not catch this; the real check is now `tests/db.test.ts`, which loads the schema into PostgreSQL (PGlite).
3. **Extra guards beyond the design:** triggers `tt_append_only`, `tt_no_delete` (financial rows, with a purge bypass setting) and `tt_base_currency_lock` (D-30). Roles are in `0004_roles.pg-only.sql`, run only on the personal laptop.
4. **Release placement.** All tables are created in migration 0001 (R1) so later releases need no schema change for the tables themselves; features still ship by release.

## R1 additions (31 Dec 2026)
- Migration 0005: allocations and payments of a draft or rejected expense can be deleted (needed to edit a draft); approved data stays append-only.
- updateDraftExpense: edits allowed only on draft expenses, with version check; members can edit only their own drafts.
- Health page runs an invariant check (INV-01, INV-02, INV-04) and records the result.
- Backup scripts and phone-layout check are still open for R1.

## R2 to R5 (31 Dec 2026)
Built as designed unless listed here. Each item is a known gap, not a hidden one.
- Funds use the trip currency only; a fund pays only expenses in that currency. Fund holder transfer (transfer_in/out) is not built; the holder is fixed when the fund is created.
- Funds: money paid out of a fund is held back from the balance as soon as the expense is saved (draft, pending or approved) so one fund cannot be overspent. Voiding returns it.
- Refunds: the amount recorded is the money actually received; the cancellation fee is information only. Refunds on sponsored expenses are refused (void and re-enter instead). Refund shares follow what each person was charged.
- Sponsors: a sponsor's share is allocated first as an allocation row; it stays owed ("waiting for payment") until a member records receiving it. Whole-amount receipt only (no partial). Voiding is refused while a sponsor payment is recorded as received.
- Vendor bills and advances are a tracker: they do not change balances. The money moves when the matching expense is recorded. The advances_deposits table is not used yet.
- Disputes: an open dispute on an expense holds the disputed amount (raiser to payer) out of settlement suggestions (V12). Balances themselves do not change.
- Closing: statement answers are entered by the owner for each person (people have no logins yet). Closure exceptions can accept leftover balances, unpaid sponsors and unpaid bills, not open disputes, unapproved expenses or money still in funds.
- A closed, archived or cancelled trip is read-only in `authorize()`; only the owner can reopen (closed) or archive.
- Not built: itemized expenses, allocation locking and exemptions, payment obligations and reminders, budgets, notifications, corrections of approved expenses (void and re-enter instead), purge, PDF statements. These were in the full design and are candidates for a later release once real use shows which matter.
- Hosting (R6): not built. See docs/hosting-plan.md.

## Itemized, budgets, promises and reminders (31 Dec 2026)
- Now built: itemized expenses (each item shared equally by its own people, up to 6 items on the form), budgets (whole trip or per category; warning from 80 percent, over above 100), payment promises (obligations) with due dates and partial payment, and reminders.
- Reminders are worked out when the trip page opens (overdue or soon-due promises and bills, approvals waiting, open disputes, sponsor money not received, budgets). Nothing is stored, so the `notifications` and `notification_preferences` tables are unused until there are other users to notify.
- Open promises appear as a closing check and can be accepted with a reason like other leftovers.
- Still not built: allocation locking and exemptions, corrections of approved expenses (void and re-enter), purge, PDF statements, fund holder transfer, refunds on sponsored expenses, advances and deposits, notifications to other people.
