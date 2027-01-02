-- Tokenized public links and quote approval records. No payment fields.

ALTER TABLE documents ADD COLUMN public_token TEXT;
CREATE UNIQUE INDEX documents_public_token ON documents (public_token);

CREATE TABLE document_approvals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  client_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX document_approvals_doc ON document_approvals (document_id);
