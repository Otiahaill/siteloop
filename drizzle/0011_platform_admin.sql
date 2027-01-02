-- Platform admin panel. Numbered 0011 so PR #10 can keep drizzle/0010_locale_tax.sql.
-- Additive only. Does not alter branding or documents columns used by localization.

ALTER TABLE users ADD COLUMN platform_admin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0;

CREATE TABLE two_factor (
  id TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  backup_codes TEXT NOT NULL,
  user_id TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 1,
  failed_verification_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);
CREATE INDEX two_factor_user ON two_factor (user_id);
CREATE INDEX two_factor_secret ON two_factor (secret);

CREATE TABLE admin_audit_log (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  target_label TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  before_json TEXT NOT NULL DEFAULT '',
  after_json TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX admin_audit_created ON admin_audit_log (created_at);
CREATE INDEX admin_audit_target ON admin_audit_log (target_type, target_id);

CREATE TRIGGER admin_audit_log_no_update
BEFORE UPDATE ON admin_audit_log
BEGIN
  SELECT RAISE(ABORT, 'admin_audit_log is append-only');
END;

CREATE TRIGGER admin_audit_log_no_delete
BEFORE DELETE ON admin_audit_log
BEGIN
  SELECT RAISE(ABORT, 'admin_audit_log is append-only');
END;

CREATE TABLE plan_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'app',
  sort_order INTEGER NOT NULL DEFAULT 0,
  price_gbp_cents INTEGER NOT NULL DEFAULT 0,
  price_usd_cents INTEGER NOT NULL DEFAULT 0,
  extra_seat_gbp_cents INTEGER NOT NULL DEFAULT 0,
  extra_seat_usd_cents INTEGER NOT NULL DEFAULT 0,
  founding_gbp_cents INTEGER,
  founding_usd_cents INTEGER,
  buyout_start_gbp_cents INTEGER,
  included_plan_id TEXT,
  limits_json TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE org_platform (
  organization_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'active',
  suspended_reason TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  billing_status TEXT NOT NULL DEFAULT 'trialing',
  billing_provider TEXT NOT NULL DEFAULT 'manual',
  trial_ends_at TEXT,
  current_period_end TEXT,
  mrr_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GBP',
  paddle_subscription_id TEXT,
  extra_seats INTEGER NOT NULL DEFAULT 0,
  signup_source TEXT NOT NULL DEFAULT '',
  last_active_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX org_platform_status ON org_platform (status);
CREATE INDEX org_platform_billing ON org_platform (billing_status);

CREATE TABLE org_limit_overrides (
  organization_id TEXT PRIMARY KEY,
  limits_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE billing_subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  plan_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'trialing',
  mrr_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GBP',
  trial_ends_at TEXT,
  current_period_end TEXT,
  raw_json TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX billing_subscriptions_org ON billing_subscriptions (organization_id);
CREATE UNIQUE INDEX billing_subscriptions_ext ON billing_subscriptions (provider, external_id);

CREATE TABLE billing_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '',
  processed_at TEXT NOT NULL
);
CREATE UNIQUE INDEX billing_events_provider_event ON billing_events (provider, event_id);

CREATE TABLE retainer_clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  business_name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL DEFAULT 'starter',
  founding_rate INTEGER NOT NULL DEFAULT 0,
  months_subscribed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  status TEXT NOT NULL DEFAULT 'lead',
  pipeline_stage TEXT NOT NULL DEFAULT 'lead',
  source TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  monthly_gbp_cents INTEGER NOT NULL DEFAULT 0,
  next_invoice_at TEXT,
  paystack_customer_code TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX retainer_clients_stage ON retainer_clients (pipeline_stage);
CREATE INDEX retainer_clients_org ON retainer_clients (organization_id);

CREATE TABLE retainer_deliverables (
  id TEXT PRIMARY KEY,
  retainer_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  label TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX retainer_deliverables_retainer ON retainer_deliverables (retainer_id, month_key);

CREATE TABLE retainer_invoices (
  id TEXT PRIMARY KEY,
  retainer_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GBP',
  status TEXT NOT NULL DEFAULT 'draft',
  provider TEXT NOT NULL DEFAULT 'manual',
  external_id TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX retainer_invoices_retainer ON retainer_invoices (retainer_id);

CREATE TABLE support_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX support_requests_org ON support_requests (organization_id);
CREATE INDEX support_requests_status ON support_requests (status);

CREATE TABLE feature_flags (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0,
  rollout_percent INTEGER NOT NULL DEFAULT 100,
  updated_at TEXT NOT NULL
);

CREATE TABLE feature_flag_overrides (
  flag_key TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (flag_key, organization_id)
);

CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'everyone',
  plan_ids_json TEXT NOT NULL DEFAULT '[]',
  countries_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  starts_at TEXT,
  ends_at TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE view_as_sessions (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  consent INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE INDEX view_as_sessions_actor ON view_as_sessions (actor_user_id);

CREATE TABLE admin_notes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX admin_notes_org ON admin_notes (organization_id);

CREATE TABLE platform_metrics_daily (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  sampled INTEGER NOT NULL DEFAULT 0,
  d1_reads INTEGER NOT NULL DEFAULT 0,
  d1_writes INTEGER NOT NULL DEFAULT 0,
  latency_ms_sum INTEGER NOT NULL DEFAULT 0,
  latency_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE deploy_events (
  id TEXT PRIMARY KEY,
  environment TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  noted_at TEXT NOT NULL
);

INSERT INTO plan_catalog (id, name, kind, sort_order, price_gbp_cents, price_usd_cents, extra_seat_gbp_cents, extra_seat_usd_cents, founding_gbp_cents, founding_usd_cents, buyout_start_gbp_cents, included_plan_id, limits_json, active, updated_at) VALUES
('free', 'Free', 'app', 0, 0, 0, 0, 0, NULL, NULL, NULL, NULL, '{"seats":2,"jobsPerMonth":10,"clients":25,"storageBytes":1073741824,"photosPerJob":6,"quotesPerMonth":10,"invoicesPerMonth":10,"landingPages":0,"forms":1,"proofLinks":0,"reviewRequestsPerMonth":10,"brandingRemoved":false}', 1, '2027-01-02T00:00:00.000Z'),
('team', 'Team', 'app', 1, 3900, 4900, 600, 800, NULL, NULL, NULL, NULL, '{"seats":5,"jobsPerMonth":150,"clients":500,"storageBytes":10737418240,"photosPerJob":12,"quotesPerMonth":null,"invoicesPerMonth":null,"landingPages":0,"forms":2,"proofLinks":3,"reviewRequestsPerMonth":100,"brandingRemoved":false}', 1, '2027-01-02T00:00:00.000Z'),
('pro', 'Pro', 'app', 2, 7900, 9900, 600, 800, NULL, NULL, NULL, NULL, '{"seats":10,"jobsPerMonth":null,"clients":null,"storageBytes":26843545600,"photosPerJob":20,"quotesPerMonth":null,"invoicesPerMonth":null,"landingPages":1,"forms":5,"proofLinks":null,"reviewRequestsPerMonth":300,"brandingRemoved":true}', 1, '2027-01-02T00:00:00.000Z'),
('business', 'Business', 'app', 3, 12900, 16400, 600, 800, NULL, NULL, NULL, NULL, '{"seats":20,"jobsPerMonth":null,"clients":null,"storageBytes":80530636800,"photosPerJob":30,"quotesPerMonth":null,"invoicesPerMonth":null,"landingPages":3,"forms":10,"proofLinks":null,"reviewRequestsPerMonth":null,"brandingRemoved":true}', 1, '2027-01-02T00:00:00.000Z'),
('retainer_starter', 'Starter retainer', 'retainer', 10, 24900, 31600, 600, 800, 19900, 25300, 60000, 'team', '{}', 1, '2027-01-02T00:00:00.000Z'),
('retainer_core', 'Core retainer', 'retainer', 11, 34900, 44300, 600, 800, 29900, 38000, 120000, 'pro', '{}', 1, '2027-01-02T00:00:00.000Z'),
('retainer_growth', 'Growth retainer', 'retainer', 12, 49900, 63400, 600, 800, NULL, NULL, 180000, 'pro', '{}', 0, '2027-01-02T00:00:00.000Z');

INSERT INTO feature_flags (key, label, description, enabled, rollout_percent, updated_at) VALUES
('uk_localisation', 'UK localisation', 'Pounds, VAT and UK bank fields for UK businesses', 0, 100, '2027-01-02T00:00:00.000Z'),
('quote_approval_link', 'Public quote approval link', 'Clients approve a quote from a link', 1, 100, '2027-01-02T00:00:00.000Z'),
('proof_portfolio', 'Proof-of-work portfolio', 'Share past jobs with consent controls', 0, 100, '2027-01-02T00:00:00.000Z'),
('customer_import', 'Customer list import', 'Upload an existing customer CSV', 0, 100, '2027-01-02T00:00:00.000Z'),
('version_prompt', 'New version prompt', 'Show a refresh prompt after updates', 1, 100, '2027-01-02T00:00:00.000Z'),
('admin_view_as', 'Admin view-as', 'Support access to a business, logged and read-only', 1, 100, '2027-01-02T00:00:00.000Z'),
('google_business', 'Google Business Profile', 'GBP connection and profile views', 0, 100, '2027-01-02T00:00:00.000Z');

INSERT INTO org_platform (organization_id, status, billing_status, billing_provider, trial_ends_at, mrr_cents, currency, country, extra_seats, signup_source, updated_at)
SELECT o.id, 'active', CASE WHEN o.plan = 'free' THEN 'free' ELSE 'trialing' END, 'manual', NULL, 0, COALESCE(b.currency, 'GBP'), COALESCE(b.country, ''), o.extra_seats, '', o.created_at
FROM organizations o
LEFT JOIN branding b ON b.organization_id = o.id;
