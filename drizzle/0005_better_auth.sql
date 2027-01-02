-- Better Auth tables and columns. Existing users keep their ids and password hashes.

ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN image TEXT;
ALTER TABLE users ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

UPDATE users SET updated_at = created_at WHERE updated_at = '';

ALTER TABLE organizations ADD COLUMN logo TEXT;
ALTER TABLE organizations ADD COLUMN metadata TEXT;

CREATE TABLE auth_session (
  id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL,
  active_organization_id TEXT,
  active_team_id TEXT
);
CREATE INDEX auth_session_user ON auth_session (user_id);

CREATE TABLE account (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at TEXT,
  refresh_token_expires_at TEXT,
  scope TEXT,
  password TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX account_user ON account (user_id);
CREATE UNIQUE INDEX account_provider ON account (provider_id, account_id);

CREATE TABLE verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX verification_identifier ON verification (identifier);

CREATE TABLE invitation (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT,
  status TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  inviter_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  trade TEXT NOT NULL DEFAULT '',
  technician_id TEXT
);
CREATE INDEX invitation_org ON invitation (organization_id);
CREATE INDEX invitation_email ON invitation (email);

INSERT OR IGNORE INTO account (
  id, account_id, provider_id, user_id, password, created_at, updated_at
)
SELECT
  'acc_' || id,
  id,
  'credential',
  id,
  password_hash,
  created_at,
  CASE WHEN updated_at = '' THEN created_at ELSE updated_at END
FROM users
WHERE password_hash IS NOT NULL AND password_hash != '';
