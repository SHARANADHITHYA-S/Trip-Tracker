-- Indexes (Database v1.1 section 6)
CREATE INDEX ix_trip_members_status ON trip_members (trip_id, status);
CREATE INDEX ix_expenses_date ON expenses (trip_id, expense_date);
CREATE INDEX ix_expenses_status ON expenses (trip_id, status);
CREATE INDEX ix_expenses_creator ON expenses (trip_id, created_by);
CREATE INDEX ix_alloc_expense ON expense_allocations (expense_id);
CREATE INDEX ix_alloc_member ON expense_allocations (trip_id, member_id);
CREATE INDEX ix_benef_expense ON expense_beneficiaries (expense_id);
CREATE INDEX ix_payments_expense ON expense_payments (expense_id, paid_at);
CREATE INDEX ix_pfs_payment ON payment_funding_sources (expense_payment_id);
CREATE INDEX ix_pfs_fund ON payment_funding_sources (shared_fund_id) WHERE shared_fund_id IS NOT NULL;
CREATE INDEX ix_fundtx_fund ON fund_transactions (shared_fund_id, occurred_at);
CREATE INDEX ix_fundtx_holder ON fund_transactions (holder_member_id);
CREATE INDEX ix_oblig_status ON payment_obligations (trip_id, status, due_date);
CREATE INDEX ix_oblig_from ON payment_obligations (from_member_id);
CREATE INDEX ix_oblig_to ON payment_obligations (to_member_id);
CREATE INDEX ix_settle_status ON settlement_payments (trip_id, status);
CREATE INDEX ix_settle_oblig ON settlement_payments (obligation_id);
CREATE INDEX ix_bills_status ON vendor_bills (trip_id, status, due_date);
CREATE INDEX ix_disputes_status ON disputes (trip_id, status);
CREATE INDEX ix_audit_trip ON audit_events (trip_id, created_at);
CREATE INDEX ix_audit_entity ON audit_events (entity_type, entity_id, created_at);
CREATE INDEX ix_notif_user ON notifications (user_id, is_read, created_at);

-- Append-only guard (defence in depth; the application role also has INSERT/SELECT only).
-- A whole-trip purge sets app.allow_purge = 'on' inside its transaction.
CREATE FUNCTION tt_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' AND TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER tg_audit_events_ao BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_fund_transactions_ao BEFORE UPDATE OR DELETE ON fund_transactions FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_membership_events_ao BEFORE UPDATE OR DELETE ON membership_events FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_obligation_events_ao BEFORE UPDATE OR DELETE ON obligation_events FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_expense_versions_ao BEFORE UPDATE OR DELETE ON expense_versions FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_dispute_events_ao BEFORE UPDATE OR DELETE ON dispute_events FOR EACH ROW EXECUTE FUNCTION tt_append_only();
CREATE TRIGGER tg_reconciliation_runs_ao BEFORE UPDATE OR DELETE ON reconciliation_runs FOR EACH ROW EXECUTE FUNCTION tt_append_only();

-- Financial rows are never deleted (void/reverse/cancel instead), except during a purge.
CREATE FUNCTION tt_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'rows of % cannot be deleted; use a status change', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END $$;
CREATE TRIGGER tg_expenses_nd BEFORE DELETE ON expenses FOR EACH ROW EXECUTE FUNCTION tt_no_delete();
CREATE TRIGGER tg_expense_alloc_nd BEFORE DELETE ON expense_allocations FOR EACH ROW EXECUTE FUNCTION tt_no_delete();
CREATE TRIGGER tg_expense_payments_nd BEFORE DELETE ON expense_payments FOR EACH ROW EXECUTE FUNCTION tt_no_delete();
CREATE TRIGGER tg_settlement_payments_nd BEFORE DELETE ON settlement_payments FOR EACH ROW EXECUTE FUNCTION tt_no_delete();
CREATE TRIGGER tg_refunds_nd BEFORE DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION tt_no_delete();

-- Base currency lock (D-30): cannot change once an approved expense exists.
CREATE FUNCTION tt_base_currency_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base_currency <> OLD.base_currency AND EXISTS (SELECT 1 FROM expenses WHERE trip_id = OLD.id AND status = 'approved') THEN
    RAISE EXCEPTION 'base currency is locked after the first approved expense';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_trips_base_lock BEFORE UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION tt_base_currency_lock();

-- Views
CREATE VIEW v_expense_official AS SELECT * FROM expenses WHERE status = 'approved';

CREATE VIEW v_fund_balance AS
SELECT shared_fund_id, trip_id,
  SUM(CASE WHEN transaction_type IN ('contribution','transfer_in','refund') THEN amount_minor
           WHEN transaction_type IN ('transfer_out','withdrawal','expense_payment','distribution') THEN -amount_minor
           ELSE 0 END) AS balance_minor
FROM fund_transactions GROUP BY shared_fund_id, trip_id;

CREATE VIEW v_obligation_status AS
SELECT o.*, COALESCE(p.paid_minor, 0) AS paid_minor, o.amount_minor - COALESCE(p.paid_minor, 0) AS outstanding_minor,
  (o.status IN ('open','partially_paid') AND o.due_date IS NOT NULL AND o.due_date < CURRENT_DATE) AS is_overdue
FROM payment_obligations o
LEFT JOIN (SELECT obligation_id, SUM(amount_minor) AS paid_minor FROM settlement_payments
           WHERE status IN ('recorded','confirmed') GROUP BY obligation_id) p ON p.obligation_id = o.id;
