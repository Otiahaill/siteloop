-- Team roles, invites, seats, job proof, client reports and reviews.

ALTER TABLE organizations ADD COLUMN plan TEXT NOT NULL DEFAULT 'team';
ALTER TABLE organizations ADD COLUMN seat_limit INTEGER NOT NULL DEFAULT 5;
ALTER TABLE organizations ADD COLUMN extra_seats INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';

ALTER TABLE memberships ADD COLUMN technician_id TEXT;

ALTER TABLE branding ADD COLUMN google_review_url TEXT NOT NULL DEFAULT '';

ALTER TABLE technicians ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE technicians ADD COLUMN user_id TEXT;

ALTER TABLE media ADD COLUMN task_id TEXT;
ALTER TABLE media ADD COLUMN slot TEXT;
ALTER TABLE media ADD COLUMN data_url TEXT;

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  trade TEXT NOT NULL DEFAULT '',
  technician_id TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_by TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX invites_org ON invites (organization_id);

CREATE TABLE job_tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  name TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  work_done TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  before_media_id TEXT,
  after_media_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX job_tasks_job ON job_tasks (job_id);
CREATE INDEX job_tasks_org ON job_tasks (organization_id);

CREATE TABLE job_proofs (
  job_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  work_notes TEXT NOT NULL DEFAULT '',
  safety_area_safe INTEGER NOT NULL DEFAULT 0,
  safety_tools_accounted INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,
  submitted_by TEXT,
  approved_at TEXT,
  approved_by TEXT,
  completed_on TEXT,
  report_token TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE job_reviews (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  rating INTEGER NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  sent_to_google INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX job_reviews_job ON job_reviews (job_id);
CREATE INDEX job_reviews_org ON job_reviews (organization_id);

CREATE TABLE job_review_comments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  review_id TEXT NOT NULL,
  task_id TEXT,
  task_name TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT ''
);
CREATE INDEX job_review_comments_review ON job_review_comments (review_id);

UPDATE organizations SET plan = 'team', seat_limit = 8, extra_seats = 0 WHERE id = 'org_hemprod';
