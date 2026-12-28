CREATE TABLE media (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  thumb_key TEXT,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  thumb_bytes INTEGER,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);

CREATE INDEX media_job ON media(job_id);

CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);

CREATE INDEX notes_job ON notes(job_id);
