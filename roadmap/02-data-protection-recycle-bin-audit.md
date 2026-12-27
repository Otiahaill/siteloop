# 02 — Data Protection: Recycle Bin, Audit Log, Import/Export, Backups

**Goal:** No business record is ever lost by accident; every change is attributable to a person; businesses can bring data in from spreadsheets and take a full backup out; a second copy lives in R2.

## 1. Soft-delete + 30-day Recently Deleted

- Migration: add `deleted_at TEXT NULL`, `deleted_by_user_id TEXT NULL` to `clients`, `technicians`, `jobs`, `documents` (and `job_assignments` if needed). Index `(organization_id, deleted_at)`.
- Replace hard deletes in `src/worker/index.ts` (e.g. `DELETE /api/clients/:id`, `DELETE /api/technicians/:id`, jobs, documents) with `UPDATE ... SET deleted_at = now, deleted_by_user_id = session.userId`.
- Every list/detail/dashboard/sync query adds `deleted_at IS NULL`. Deleting a client does not delete its jobs/documents; they keep the reference and show "(deleted client)" until restored.
- **Recently Deleted** page (under More → Recently Deleted): lists soft-deleted records across entities with name, type, "deleted by <user name>", date/time (EAT), days left. **Restore** (1 tap) clears `deleted_at`. **Delete forever** is Owner-only.
- Auto-purge: Cloudflare Cron Trigger (e.g. daily `0 1 * * *`) permanently removes rows with `deleted_at` older than 30 days, writing an audit entry `purged`.
- Restore conflicts: if restoring would clash with a unique key (`jobs_org_code`, `documents_org_number`), restore with a suffix and tell the user.

## 2. Audit log (accountability)

```sql
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  actor_user_id TEXT,            -- NULL for system/cron
  actor_name TEXT NOT NULL,      -- snapshot, survives user removal
  action TEXT NOT NULL,          -- created|edited|deleted|restored|purged|exported|imported|login|conflict_overwritten|...
  entity TEXT NOT NULL,          -- client|technician|job|document|branding|team|backup
  entity_id TEXT,
  entity_label TEXT,             -- e.g. "BuildRight Contractors", "INV-0108"
  changes TEXT,                  -- JSON diff {field: [before, after]} for edits
  created_at TEXT NOT NULL
);
CREATE INDEX audit_logs_org_time ON audit_logs (organization_id, created_at);
```

- Write an audit row in the same request as every create/edit/delete/restore/export/import. Keep a helper `logAudit(env, session, {...})`.
- **Activity** view (Owner/Manager): filter by person, entity, action, date. Record detail pages show a short history ("Edited by Jane · 27 Dec, 2:10 PM").
- Audit rows are append-only from the app; no edit/delete endpoints.

## 3. Export (backup & DPA access)

- `GET /api/export?format=json` — Owner-only: full workspace (organization, branding without secrets, clients, technicians, jobs, assignments, documents incl. line items, audit log) as one downloadable JSON with `exported_at` and schema version.
- `GET /api/export?format=csv&entity=clients|technicians|jobs|documents` — one CSV per entity (UTF-8 with BOM so Excel opens it correctly).
- UI: Settings → Data → **Export backup** (JSON) and **Export CSV**. Log `exported`.
- Also serves Kenya DPA data-access requests (see 05).

## 4. Import (CSV / Excel)

- Settings → Data → **Import**: upload `.csv` or `.xlsx` for Clients, Technicians, Jobs. Parse in the browser (e.g. SheetJS `xlsx`, or CSV only to stay dependency-light).
- Column-mapping step: auto-match headers (e.g. "Company", "Client Name" → `company_name`; "KRA PIN" → `kra_pin`; "Phone" → `phone`), user can adjust.
- Preview with validation (required name, phone format, duplicate detection by name + phone within the org) and per-row skip/update choice.
- `POST /api/import` with mapped rows (max ~1,000 per batch), org-scoped, creates records, writes one `imported` audit entry with counts. Offer a downloadable template CSV per entity.
- **Restore from backup**: upload a SiteLedger JSON export; Owner-only; preview counts; merge by id (skip existing) — never overwrite silently.

## 5. Scheduled R2 backup snapshots

- Cron Trigger weekly (e.g. Sunday 02:00 EAT): for each organization write `backups/<organization_id>/<YYYY-MM-DD>.json` to R2 `UPLOADS`; keep the last 8 weekly snapshots per org.
- Owner can list and download snapshots from Settings → Data → Backups.
- D1 Time Travel (point-in-time restore) remains the platform-level safety net for the whole database.

## Acceptance checks

- Delete a client → disappears from lists, appears in Recently Deleted with the deleting user's name; restore brings it back with jobs/documents intact.
- Non-owner cannot purge or export the full backup.
- Import a 50-row client CSV with duplicates → preview flags duplicates; import counts logged.
- Export JSON → restore into an empty org reproduces the data.
- Weekly cron writes snapshots; audit log records each action.
