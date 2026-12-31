-- Trip Expense Tracker schema (generated from docs; PostgreSQL 16)
CREATE TABLE currencies (
  code char(3) NOT NULL PRIMARY KEY,
  name text NOT NULL,
  minor_digits smallint NOT NULL CHECK (minor_digits BETWEEN 0 AND 4),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE profiles (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  email text UNIQUE,
  auth_subject text UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated', 'suspended', 'anonymized')),
  preferences jsonb NOT NULL DEFAULT '{}',
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE trips (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  start_date date,
  end_date date,
  base_currency char(3) NOT NULL REFERENCES currencies (code) DEFAULT 'INR',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'settling', 'reconciling', 'closed', 'archived', 'cancelled')),
  created_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE trip_settings (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id) UNIQUE,
  expense_approval_mode text NOT NULL DEFAULT 'none' CHECK (expense_approval_mode IN ('none', 'owner')),
  self_approval_allowed boolean NOT NULL DEFAULT true,
  settlement_confirmation_mode text NOT NULL DEFAULT 'payer' CHECK (settlement_confirmation_mode IN ('payer', 'receiver', 'dual')),
  allow_member_expense_entry boolean NOT NULL DEFAULT true,
  member_can_create_vendor_bill boolean NOT NULL DEFAULT false,
  member_can_record_fund_contribution boolean NOT NULL DEFAULT true,
  member_export_enabled boolean NOT NULL DEFAULT false,
  member_can_view_audit boolean NOT NULL DEFAULT false,
  new_member_sees_history boolean NOT NULL DEFAULT true,
  member_can_manage_categories boolean NOT NULL DEFAULT false,
  max_members smallint NOT NULL DEFAULT 30 CHECK (max_members BETWEEN 1 AND 30),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id)
);

CREATE TABLE trip_members (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  profile_id uuid REFERENCES profiles (id),
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'left', 'removed', 'suspended')),
  sort_order integer NOT NULL DEFAULT 0,
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  UNIQUE (trip_id, profile_id)
);
CREATE UNIQUE INDEX one_active_owner ON trip_members (trip_id) WHERE role = 'owner' AND status = 'active';

CREATE TABLE membership_events (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  member_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('joined', 'left', 'removed', 'suspended', 'restored', 'rejoined', 'role_changed')),
  reason text,
  actor_id uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id)
);

CREATE TABLE invitations (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  token_hash text NOT NULL UNIQUE,
  invited_label text,
  invited_by uuid NOT NULL REFERENCES profiles (id),
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at timestamptz NOT NULL,
  accepted_by uuid REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id)
);

CREATE TABLE historical_access_grants (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  member_id uuid NOT NULL,
  granted_by uuid NOT NULL REFERENCES profiles (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id)
);

CREATE TABLE expense_categories (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid REFERENCES trips (id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, name)
);

CREATE TABLE trip_budgets (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  category_id uuid REFERENCES expense_categories (id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  UNIQUE (id, trip_id),
  UNIQUE (trip_id, category_id)
);

CREATE TABLE external_parties (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  party_type text NOT NULL CHECK (party_type IN ('individual', 'family', 'company', 'other')),
  email text,
  phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id)
);

CREATE TABLE vendors (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  contact_details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id)
);

CREATE TABLE exchange_rates (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  from_currency char(3) NOT NULL REFERENCES currencies (code),
  to_currency char(3) NOT NULL REFERENCES currencies (code),
  rate numeric(20,10) NOT NULL CHECK (rate > 0),
  rate_date date NOT NULL,
  override_of_id uuid REFERENCES exchange_rates (id),
  source_note text,
  entered_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  CHECK (from_currency <> to_currency)
);

CREATE TABLE expenses (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  category_id uuid REFERENCES expense_categories (id),
  vendor_id uuid,
  description text NOT NULL CHECK (btrim(description) <> ''),
  original_amount_minor bigint NOT NULL CHECK (original_amount_minor > 0),
  original_currency char(3) NOT NULL REFERENCES currencies (code),
  base_amount_minor bigint NOT NULL CHECK (base_amount_minor > 0),
  base_currency char(3) NOT NULL REFERENCES currencies (code),
  exchange_rate_id uuid,
  expense_date date NOT NULL,
  booking_reference text,
  place_text text,
  notes text,
  created_by uuid NOT NULL REFERENCES profiles (id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'voided', 'correction_pending')),
  submitted_at timestamptz,
  approved_by uuid REFERENCES profiles (id),
  approved_at timestamptz,
  rejected_by uuid REFERENCES profiles (id),
  rejected_at timestamptz,
  rejection_reason text,
  voided_at timestamptz,
  void_reason text,
  allocation_locked_at timestamptz,
  allocation_locked_by uuid REFERENCES profiles (id),
  max_per_person_minor bigint CHECK (max_per_person_minor > 0),
  version_no integer NOT NULL DEFAULT 1 CHECK (version_no > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (vendor_id, trip_id) REFERENCES vendors (id, trip_id),
  FOREIGN KEY (exchange_rate_id, trip_id) REFERENCES exchange_rates (id, trip_id),
  CHECK (status <> 'voided' OR void_reason IS NOT NULL),
  CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)
);

CREATE TABLE expense_versions (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  version_no integer NOT NULL,
  snapshot jsonb NOT NULL,
  changed_by uuid NOT NULL REFERENCES profiles (id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  UNIQUE (expense_id, version_no)
);

CREATE TABLE expense_items (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  name text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id)
);

CREATE TABLE expense_item_beneficiaries (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  item_id uuid NOT NULL,
  member_id uuid,
  external_party_id uuid,
  UNIQUE (id, trip_id),
  FOREIGN KEY (item_id, trip_id) REFERENCES expense_items (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK (num_nonnulls(member_id, external_party_id) = 1)
);

CREATE TABLE expense_beneficiaries (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  member_id uuid,
  external_party_id uuid,
  benefit_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK (num_nonnulls(member_id, external_party_id) = 1),
  UNIQUE (expense_id, member_id),
  UNIQUE (expense_id, external_party_id)
);

CREATE TABLE expense_allocations (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  member_id uuid,
  external_party_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  base_amount_minor bigint NOT NULL CHECK (base_amount_minor >= 0),
  method text NOT NULL CHECK (method IN ('equal', 'custom', 'percentage', 'weighted', 'itemized')),
  weight numeric(18,6) CHECK (weight > 0),
  percentage numeric(9,6) CHECK (percentage BETWEEN 0 AND 100),
  is_rounding_adjustment boolean NOT NULL DEFAULT false,
  exemption_type text CHECK (exemption_type IN ('full', 'partial')),
  exemption_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK (num_nonnulls(member_id, external_party_id) = 1),
  CHECK (exemption_type IS NULL OR exemption_reason IS NOT NULL)
);

CREATE TABLE expense_payments (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  paid_by_member_id uuid,
  external_payer_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  paid_at timestamptz NOT NULL,
  payment_method text,
  reference_note text,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'confirmed', 'reversed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (paid_by_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_payer_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK (num_nonnulls(paid_by_member_id, external_payer_id) = 1)
);

CREATE TABLE shared_funds (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  currency char(3) NOT NULL REFERENCES currencies (code),
  holder_member_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'closed')),
  created_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  UNIQUE (id, trip_id),
  FOREIGN KEY (holder_member_id, trip_id) REFERENCES trip_members (id, trip_id)
);

CREATE TABLE payment_funding_sources (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_payment_id uuid NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('member_personal', 'member_provided', 'shared_fund', 'external_sponsor', 'external_payer')),
  source_member_id uuid,
  shared_fund_id uuid,
  external_party_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_payment_id, trip_id) REFERENCES expense_payments (id, trip_id),
  FOREIGN KEY (source_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (shared_fund_id, trip_id) REFERENCES shared_funds (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK ((source_type IN ('member_personal','member_provided') AND source_member_id IS NOT NULL AND shared_fund_id IS NULL AND external_party_id IS NULL) OR (source_type = 'shared_fund' AND shared_fund_id IS NOT NULL AND source_member_id IS NULL AND external_party_id IS NULL) OR (source_type IN ('external_sponsor','external_payer') AND external_party_id IS NOT NULL AND source_member_id IS NULL AND shared_fund_id IS NULL))
);

CREATE TABLE sponsorships (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  external_party_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  payment_status text NOT NULL DEFAULT 'expected' CHECK (payment_status IN ('expected', 'partially_received', 'received', 'cancelled')),
  received_at timestamptz,
  received_by_member_id uuid,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  FOREIGN KEY (received_by_member_id, trip_id) REFERENCES trip_members (id, trip_id)
);

CREATE TABLE fund_transactions (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  shared_fund_id uuid NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('contribution', 'transfer_in', 'transfer_out', 'withdrawal', 'expense_payment', 'refund', 'distribution', 'adjustment', 'reversal')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  member_id uuid,
  holder_member_id uuid,
  counter_holder_member_id uuid,
  external_party_id uuid,
  expense_payment_id uuid,
  related_transaction_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (shared_fund_id, trip_id) REFERENCES shared_funds (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (holder_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (counter_holder_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_party_id, trip_id) REFERENCES external_parties (id, trip_id),
  FOREIGN KEY (expense_payment_id, trip_id) REFERENCES expense_payments (id, trip_id),
  FOREIGN KEY (related_transaction_id, trip_id) REFERENCES fund_transactions (id, trip_id)
);

CREATE TABLE fund_distribution_plans (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  shared_fund_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('equal', 'contribution_proportional', 'custom', 'selected')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'completed', 'cancelled')),
  approved_by uuid REFERENCES profiles (id),
  created_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (shared_fund_id, trip_id) REFERENCES shared_funds (id, trip_id)
);

CREATE TABLE fund_distribution_lines (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  plan_id uuid NOT NULL,
  member_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'confirmed', 'cancelled')),
  paid_at timestamptz,
  confirmed_at timestamptz,
  UNIQUE (id, trip_id),
  FOREIGN KEY (plan_id, trip_id) REFERENCES fund_distribution_plans (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id)
);

CREATE TABLE payment_obligations (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  kind text NOT NULL CHECK (kind IN ('settlement', 'reimbursement', 'fund_contribution')),
  from_member_id uuid NOT NULL,
  to_member_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partially_paid', 'paid', 'cancelled')),
  note text,
  created_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (from_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (to_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  CHECK (from_member_id <> to_member_id)
);

CREATE TABLE obligation_events (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  obligation_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created', 'due_date_extended', 'cancelled', 'note')),
  old_due_date date,
  new_due_date date,
  reason text,
  actor_id uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (obligation_id, trip_id) REFERENCES payment_obligations (id, trip_id)
);

CREATE TABLE settlement_payments (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  from_member_id uuid NOT NULL,
  to_member_id uuid NOT NULL,
  obligation_id uuid,
  kind text NOT NULL DEFAULT 'settlement' CHECK (kind IN ('settlement', 'reimbursement')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  exchange_rate_id uuid,
  rate_snapshot numeric(20,10),
  converted_base_minor bigint,
  paid_at timestamptz NOT NULL,
  method text,
  reference_note text,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  confirmed_by_payer_at timestamptz,
  confirmed_by_receiver_at timestamptz,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'confirmed', 'disputed', 'reversed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (from_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (to_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (obligation_id, trip_id) REFERENCES payment_obligations (id, trip_id),
  FOREIGN KEY (exchange_rate_id, trip_id) REFERENCES exchange_rates (id, trip_id),
  CHECK (from_member_id <> to_member_id)
);

CREATE TABLE refunds (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  cancellation_charge_minor bigint NOT NULL DEFAULT 0 CHECK (cancellation_charge_minor >= 0),
  refund_date date NOT NULL,
  received_by_member_id uuid,
  received_by_fund_id uuid,
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'partially_received', 'received', 'cancelled')),
  reason text,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (received_by_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (received_by_fund_id, trip_id) REFERENCES shared_funds (id, trip_id),
  CHECK (num_nonnulls(received_by_member_id, received_by_fund_id) = 1)
);

CREATE TABLE refund_distributions (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  refund_id uuid NOT NULL,
  member_id uuid,
  shared_fund_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'confirmed', 'cancelled')),
  distributed_at timestamptz,
  UNIQUE (id, trip_id),
  FOREIGN KEY (refund_id, trip_id) REFERENCES refunds (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (shared_fund_id, trip_id) REFERENCES shared_funds (id, trip_id),
  CHECK (num_nonnulls(member_id, shared_fund_id) = 1)
);

CREATE TABLE vendor_bills (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  vendor_id uuid NOT NULL,
  expense_id uuid,
  description text NOT NULL CHECK (btrim(description) <> ''),
  bill_reference text,
  booking_reference text,
  bill_date date,
  due_date date,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'paid', 'disputed', 'cancelled')),
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (vendor_id, trip_id) REFERENCES vendors (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  UNIQUE (vendor_id, bill_reference)
);

CREATE TABLE vendor_bill_responsibilities (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  bill_id uuid NOT NULL,
  member_id uuid NOT NULL,
  share_minor bigint NOT NULL CHECK (share_minor >= 0),
  UNIQUE (id, trip_id),
  FOREIGN KEY (bill_id, trip_id) REFERENCES vendor_bills (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  UNIQUE (bill_id, member_id)
);

CREATE TABLE vendor_payments (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  vendor_bill_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  paid_at timestamptz NOT NULL,
  paid_by_member_id uuid,
  external_payer_id uuid,
  recorded_by uuid NOT NULL REFERENCES profiles (id),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'confirmed', 'reversed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (vendor_bill_id, trip_id) REFERENCES vendor_bills (id, trip_id),
  FOREIGN KEY (paid_by_member_id, trip_id) REFERENCES trip_members (id, trip_id),
  FOREIGN KEY (external_payer_id, trip_id) REFERENCES external_parties (id, trip_id),
  CHECK (num_nonnulls(paid_by_member_id, external_payer_id) = 1)
);

CREATE TABLE advances_deposits (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  kind text NOT NULL CHECK (kind IN ('advance', 'deposit')),
  vendor_id uuid NOT NULL,
  expense_id uuid,
  vendor_bill_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'applied', 'refunded', 'forfeited')),
  created_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (vendor_id, trip_id) REFERENCES vendors (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (vendor_bill_id, trip_id) REFERENCES vendor_bills (id, trip_id)
);

CREATE TABLE disputes (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  expense_id uuid,
  allocation_id uuid,
  settlement_payment_id uuid,
  vendor_bill_id uuid,
  raised_by uuid NOT NULL REFERENCES profiles (id),
  disputed_amount_minor bigint NOT NULL CHECK (disputed_amount_minor >= 0),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  evidence_link text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'rejected', 'withdrawn')),
  reviewer_id uuid REFERENCES profiles (id),
  outcome text,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id),
  FOREIGN KEY (allocation_id, trip_id) REFERENCES expense_allocations (id, trip_id),
  FOREIGN KEY (settlement_payment_id, trip_id) REFERENCES settlement_payments (id, trip_id),
  FOREIGN KEY (vendor_bill_id, trip_id) REFERENCES vendor_bills (id, trip_id),
  CHECK (num_nonnulls(expense_id, allocation_id, settlement_payment_id, vendor_bill_id) = 1)
);

CREATE TABLE dispute_events (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  dispute_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES profiles (id),
  event_type text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (dispute_id, trip_id) REFERENCES disputes (id, trip_id)
);

CREATE TABLE reconciliation_runs (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  run_by uuid NOT NULL REFERENCES profiles (id),
  run_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('passed', 'blocked')),
  result jsonb NOT NULL,
  UNIQUE (id, trip_id)
);

CREATE TABLE reconciliation_adjustments (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  run_id uuid NOT NULL,
  reason text NOT NULL,
  impact jsonb NOT NULL,
  actor_id uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (run_id, trip_id) REFERENCES reconciliation_runs (id, trip_id)
);

CREATE TABLE final_statements (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  version_no integer NOT NULL CHECK (version_no > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'confirmed', 'superseded')),
  data_as_of timestamptz NOT NULL,
  snapshot_data jsonb NOT NULL,
  generated_by uuid NOT NULL REFERENCES profiles (id),
  generated_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid REFERENCES profiles (id),
  confirmed_at timestamptz,
  reopened_by uuid REFERENCES profiles (id),
  reopen_reason text,
  UNIQUE (id, trip_id),
  UNIQUE (trip_id, version_no)
);

CREATE TABLE statement_confirmations (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  final_statement_id uuid NOT NULL,
  member_id uuid NOT NULL,
  response text NOT NULL CHECK (response IN ('confirmed', 'disagreed', 'acknowledged', 'no_response')),
  response_note text,
  responded_at timestamptz,
  UNIQUE (id, trip_id),
  FOREIGN KEY (final_statement_id, trip_id) REFERENCES final_statements (id, trip_id),
  FOREIGN KEY (member_id, trip_id) REFERENCES trip_members (id, trip_id),
  UNIQUE (final_statement_id, member_id)
);

CREATE TABLE closure_exceptions (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id),
  final_statement_id uuid,
  item_ref text NOT NULL,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  authorized_by uuid NOT NULL REFERENCES profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (final_statement_id, trip_id) REFERENCES final_statements (id, trip_id)
);

CREATE TABLE notifications (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles (id),
  trip_id uuid REFERENCES trips (id),
  notification_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  related_entity_type text,
  related_entity_id uuid,
  dedupe_key text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);

CREATE TABLE notification_preferences (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles (id),
  trip_id uuid NOT NULL REFERENCES trips (id),
  muted boolean NOT NULL DEFAULT false,
  UNIQUE (id, trip_id),
  UNIQUE (user_id, trip_id)
);

CREATE TABLE idempotency_keys (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  operation text NOT NULL,
  actor_id uuid NOT NULL REFERENCES profiles (id),
  "key" text NOT NULL,
  request_hash text NOT NULL,
  result_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (operation, actor_id, key)
);

CREATE TABLE audit_events (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid REFERENCES trips (id),
  actor_id uuid REFERENCES profiles (id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  reason text,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  source text NOT NULL DEFAULT 'ui' CHECK (source IN ('ui', 'system', 'cli')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purge_log (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_name text NOT NULL,
  purged_by uuid NOT NULL REFERENCES profiles (id),
  purged_at timestamptz NOT NULL DEFAULT now(),
  backup_ref text NOT NULL
);

CREATE TABLE backup_log (
  id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  file_name text,
  size_bytes bigint,
  status text NOT NULL CHECK (status IN ('ok', 'failed')),
  verified_at timestamptz
);

