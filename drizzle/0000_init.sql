-- SiteLedger Phase 1 schema. Every tenant table carries organization_id.
PRAGMA foreign_keys = ON;

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE memberships (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, user_id)
);
CREATE INDEX memberships_org ON memberships (organization_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_org ON sessions (organization_id);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE branding (
  organization_id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  kra_pin TEXT NOT NULL DEFAULT '',
  vat_percent REAL NOT NULL DEFAULT 16,
  currency TEXT NOT NULL DEFAULT 'KES',
  mpesa_paybill TEXT NOT NULL DEFAULT '',
  mpesa_till TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_branch TEXT NOT NULL DEFAULT '',
  logo_key TEXT,
  stamp_key TEXT,
  signature_key TEXT,
  logo_data_url TEXT,
  stamp_data_url TEXT,
  signature_data_url TEXT,
  primary_color TEXT NOT NULL DEFAULT '#141619',
  accent_color TEXT NOT NULL DEFAULT '#D97706',
  default_template TEXT NOT NULL DEFAULT 'A'
);

CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  company_name TEXT NOT NULL,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  kra_pin TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX clients_org ON clients (organization_id);

CREATE TABLE technicians (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  trade TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  rate_kes INTEGER NOT NULL DEFAULT 0,
  rate_unit TEXT NOT NULL DEFAULT 'daily',
  availability TEXT NOT NULL DEFAULT 'available',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX technicians_org ON technicians (organization_id);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  client_id TEXT,
  status TEXT NOT NULL DEFAULT 'lead',
  site_address TEXT NOT NULL DEFAULT '',
  site_notes TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'normal',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, code)
);
CREATE INDEX jobs_org ON jobs (organization_id);
CREATE INDEX jobs_org_status ON jobs (organization_id, status);

CREATE TABLE job_assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  technician_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (job_id, technician_id)
);
CREATE INDEX job_assignments_org ON job_assignments (organization_id);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  number TEXT NOT NULL,
  type TEXT NOT NULL,
  template TEXT NOT NULL DEFAULT 'A',
  status TEXT NOT NULL DEFAULT 'draft',
  job_id TEXT,
  client_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  issue_date TEXT NOT NULL,
  due_date TEXT,
  validity_date TEXT,
  invoice_kind TEXT,
  vat_enabled INTEGER NOT NULL DEFAULT 1,
  vat_percent REAL NOT NULL DEFAULT 16,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  vat_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  amount_in_words TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  terms TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_address TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  signatory_name TEXT NOT NULL DEFAULT '',
  signatory_title TEXT NOT NULL DEFAULT '',
  work_completed TEXT NOT NULL DEFAULT '',
  technician_lead TEXT NOT NULL DEFAULT '',
  client_representative TEXT NOT NULL DEFAULT '',
  line_items TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, number)
);
CREATE INDEX documents_org ON documents (organization_id);
CREATE INDEX documents_org_type ON documents (organization_id, type);
CREATE INDEX documents_org_status ON documents (organization_id, status);

CREATE TABLE sequences (
  organization_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  next_number INTEGER NOT NULL,
  PRIMARY KEY (organization_id, kind)
);
CREATE INDEX sequences_org ON sequences (organization_id);
