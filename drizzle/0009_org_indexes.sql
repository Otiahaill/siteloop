-- Tenant isolation lookups currently scan media, notes and job_proofs by job_id only.
-- organization_id indexes keep per-workspace reads inside the free D1 daily row-read budget.

CREATE INDEX IF NOT EXISTS media_org ON media (organization_id);
CREATE INDEX IF NOT EXISTS notes_org ON notes (organization_id);
CREATE INDEX IF NOT EXISTS job_proofs_org ON job_proofs (organization_id);

-- Jobs list pagination orders by updated_at within a workspace.
CREATE INDEX IF NOT EXISTS jobs_org_updated ON jobs (organization_id, updated_at);
