-- Editing a draft or rejected expense replaces its allocations and payments. Allow deleting those child rows only while the parent is a draft/rejected.
CREATE OR REPLACE FUNCTION tt_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_status text;
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME IN ('expense_allocations', 'expense_payments') THEN
    SELECT status INTO parent_status FROM expenses WHERE id = OLD.expense_id;
    IF parent_status IN ('draft', 'rejected') THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION 'rows of % cannot be deleted; use a status change', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END $$;
