-- Real PostgreSQL only (personal laptop). Not run in the in-process test database.
-- Run as a superuser once. Replace the passwords before running; never commit real passwords.
-- CREATE ROLE tt_migrate LOGIN PASSWORD '<set-me>';
-- CREATE ROLE tt_app LOGIN PASSWORD '<set-me>';
-- CREATE ROLE tt_backup LOGIN PASSWORD '<set-me>';
-- CREATE ROLE tt_readonly LOGIN PASSWORD '<set-me>';

GRANT USAGE ON SCHEMA public TO tt_app, tt_backup, tt_readonly;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO tt_app;
-- Append-only tables: INSERT and SELECT only
REVOKE UPDATE, DELETE ON audit_events, fund_transactions, membership_events, obligation_events,
  expense_versions, dispute_events, reconciliation_runs FROM tt_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO tt_backup;
GRANT SELECT ON v_expense_official, v_fund_balance, v_obligation_status TO tt_readonly;
