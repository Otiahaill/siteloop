# 01 — Offline Sync Queue

**Goal:** SiteLedger works fully offline on phone, desktop browser and the Capacitor Android app: users can create, edit and delete clients, technicians, jobs and documents with no signal, see a "N changes waiting to sync" pill, and everything syncs to D1 automatically when the connection returns.

**Today:** `public/sw.js` caches the app shell and GET responses, so data can be *viewed* offline (plus `src/react-app/cache.ts` / `cache-context.tsx`), but writes (`POST/PATCH/DELETE` via `src/react-app/api.ts`) fail offline.

## Design

1. **Local store (IndexedDB).** Add `src/react-app/offline/db.ts` (use the tiny `idb` package or raw IndexedDB). Stores, keyed per `organization_id` + entity:
   - `records`: mirror of clients, technicians, jobs, job_assignments, documents, branding. Key `[orgId, entity, id]`.
   - `outbox`: pending mutations. Fields: `opId` (UUID), `orgId`, `entity`, `recordId`, `op` (`create|update|delete`), `payload`, `baseVersion`, `createdAt`, `attempts`, `lastError`, `status` (`pending|syncing|conflict|failed`).
   - `meta`: last pull cursor per entity.
2. **Optimistic writes.** Route every mutation in `api.ts` through `mutate()`: write to `records` immediately, append to `outbox`, update UI from IndexedDB. Reads always come from `records` (stale-while-revalidate from the network when online).
3. **Client-generated IDs.** Records created offline get a `crypto.randomUUID()` id on the device; the server accepts a client-supplied `id` on create (idempotent upsert by `id` + `organization_id`), so retries never duplicate.
4. **Temporary document numbers.** Offline documents show `DRAFT-OFFLINE` (or a local temp number). The server assigns the real sequential number from `sequences` at sync time and returns it; the client replaces the temp number. This keeps numbering gap-free and unique per org (`documents_org_number`).
5. **Sync engine.** `src/react-app/offline/sync.ts`:
   - Triggers: app start, `window` `online` event, Capacitor `Network` status change (optional `@capacitor/network`), Background Sync API where supported, a 30 s timer while pending items exist, and a manual "Sync now" tap.
   - Push: send outbox in creation order in batches to `POST /api/sync/push` as `{ ops: [...] }`. Server applies each op in a transaction, scoped to the session's `organization_id`, and returns per-op results: `ok` (with server record + new `version`), `conflict`, or `error`.
   - Pull: `GET /api/sync/pull?since=<cursor>` returns records changed since the cursor (including soft-deleted ones so deletions propagate), plus the new cursor.
   - Remove acked ops from the outbox; keep conflicts/failures visible.
6. **Conflict resolution (`updated_at` / `version`).** Add integer `version` (starts at 1, +1 per update) to `clients`, `technicians`, `jobs`, `documents`, `branding`. An update carries `baseVersion`; if the server version differs, it is a conflict.
   - Default: **last-write-wins by server receipt**, but never silently drop the losing edit — save it into the audit log (02) as `conflict_overwritten` with the old payload.
   - For documents that are issued (`status` sent/approved/paid), do **not** auto-overwrite: mark the op `conflict` and show "This document was changed on another device" with *Keep mine / Keep theirs / Keep both as copy*.
   - Deletes vs edits: a delete wins only if the edit is older; otherwise flag conflict.
7. **Sync pill UI.** Small pill in `Shell.tsx` header: hidden when online and empty; "Offline" when offline; "3 changes waiting to sync" when queued; "Syncing…" while pushing; "1 conflict" (amber, tappable) when conflicts exist. Tapping opens a Sync panel listing queued/failed/conflict items with retry.
8. **Auth while offline.** Cache the last `/api/auth/me` result in IndexedDB so the app opens offline for the same user. If the session expired while offline, keep queued changes and ask to sign in again when online, then sync. Clear local stores on sign-out **only after** confirming the outbox is empty (warn if not).
9. **Files offline.** Logo/stamp/signature uploads and site photos made offline are stored as blobs in IndexedDB and uploaded to R2 during sync.

## Server changes

- Migration: `version INTEGER NOT NULL DEFAULT 1` on the tables above; optional `sync_ops` table (`op_id` PK, `organization_id`, `applied_at`) so retried ops are idempotent.
- `POST /api/sync/push`, `GET /api/sync/pull` in `src/worker/index.ts`, both behind the session middleware and org-scoped.
- Accept client `id` on existing create endpoints or only via the sync endpoint (preferred, keeps REST simple).

## Acceptance checks

- Airplane mode: create a client, a job and a quotation; edit a client; delete a technician. UI updates instantly; pill shows the count.
- Go online: pill clears, records appear on another device, document gets its real number, no duplicates after repeated syncs.
- Two devices edit the same draft offline: conflict handled per rules, losing version preserved in audit log.
- Second organization never receives or applies another org's ops.
- Works in Chrome desktop, Android Chrome/PWA and the Capacitor WebView.
