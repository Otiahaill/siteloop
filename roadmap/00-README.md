# SiteLedger — Next-Run Roadmap (Master Index)

Prepared 27 Dec 2026 for the next build run (Grok Bot or the Android coding harness).
Live app: https://siteledger.drianotiato.workers.dev · Stack: Cloudflare Workers + Hono (`src/worker/index.ts`), D1 + Drizzle ORM (`src/worker/db/schema.ts`, migrations in `drizzle/`), R2 (`UPLOADS` binding, bucket `siteledger-uploads`), React + Vite (`src/react-app/`), service worker `public/sw.js` (cache `siteledger-shell-v4`), Capacitor Android (`android/`, `src/react-app/lib/capacitor.ts`).

## Files in this folder

| File | Scope | Priority |
|---|---|---|
| `01-offline-sync-queue.md` | IndexedDB outbox, optimistic writes, sync pill, conflict handling | **1 — build first** |
| `02-data-protection-recycle-bin-audit.md` | Soft-delete, Recently Deleted, audit log, CSV/Excel import, export, R2 snapshots | **2 — build first** |
| `03-auth-security-and-demo.md` | Sandboxed demo, rate limiting, 6-digit reset, passkeys, sign out all devices | 3 — on hold per Brian, do after 1–2 |
| `04-multi-team-seats-and-paywall.md` | Roles, invites, seats, M-Pesa billing, payments/receipts, photos, signatures, WhatsApp | 4 |
| `05-kenya-dpa-and-kra-etims-oscu.md` | Kenya DPA compliance + KRA eTIMS / OSCU 3-stage plan | 3 — Stage 1 eTIMS fields are cheap; do alongside 2 |

Brian's stated order: **offline sync queue, recycle bin, audit log, export/import first**; authentication/security can wait. KRA eTIMS Stage 1 (fields only) is small and can ride along with 02.

## Execution order

1. **02 — schema foundations**: add `deleted_at` / `deleted_by_user_id` / `version` to business tables, create `audit_logs`. Everything else (sync conflicts, accountability, DPA erasure) depends on these columns.
2. **01 — offline sync queue**: uses `version`/`updated_at` from step 1 and must respect soft-deletes.
3. **02 — UI & tools**: Recently Deleted, Activity/Audit view, export, import, R2 snapshots.
4. **05 — DPA pages + eTIMS Stage 1 fields** (Buyer KRA PIN, CUIN, QR).
5. **03 — auth & security pass** (demo sandbox, rate limits, reset codes, passkeys).
6. **04 — teams, seats, paywall, payments & field features**.
7. **05 — eTIMS Stage 2/3** when customers ask for automatic signing.

## Architecture guardrails (apply to every change)

- **Zero vendor lock-in.** D1 is the source of truth for users, sessions, codes, passkeys, plans. Third parties (Brevo/Resend, IntaSend/Paystack, DigiTax) are swappable adapters behind one small interface each.
- **Strict tenant isolation.** Every query on business data filters by `organization_id` taken from the server session (`c.get("organizationId")`), never from the client. Sync, import, export, restore and audit endpoints included.
- **KES 0 where possible.** Prefer Cloudflare free-tier features (D1, R2, Cron Triggers, Web Crypto) and browser APIs (IndexedDB, WebAuthn, canvas) over paid services.
- **Never hard-delete business data** from user actions once 02 lands; soft-delete only. Permanent purge is Owner-only.
- **Migrations are additive.** New file `drizzle/000N_*.sql`; never edit applied migrations. Apply local first (`npm run db:migrate:local`), then remote.
- **Bump the service worker cache name** (`siteledger-shell-vN`) on every deploy so phones pick up the new shell.
- **Keep the native shell locks** (no zoom, pull-to-refresh, swipe-back) and the 5 templates A–E with logo colour extraction intact.
- Run `npm run build` before `npx wrangler deploy`; verify live with a phone-width check.

## Current data model (for reference)

`organizations`, `users`, `memberships` (role `owner`/`member`), `sessions`, `branding` (includes `kra_pin`, `vat_percent`, M-Pesa/bank details, logo/stamp/signature, `primary_color`, `accent_color`, `default_template`), `clients` (includes `kra_pin`), `technicians`, `jobs` (status `lead|quoted|in_progress|completed|paid`), `job_assignments`, `documents` (type `letterhead|quotation|invoice|job_card|certificate`, status `draft|sent|approved|paid|overdue`, template `A–E`), `sequences`.

Existing routes of note: `POST /api/auth/signup|signin|demo|signout`, `GET /api/auth/me`, CRUD under `/api/clients`, `/api/technicians`, `/api/jobs`, `/api/documents`, `GET /api/dashboard`. Deletes are currently **hard deletes** (`db.delete(...)`).

## Copy-paste kickoff prompt for the next run

```
Open /workspace/siteledger-deploy (SiteLedger: Cloudflare Workers + Hono, D1 + Drizzle, R2, React + Vite, Capacitor).
Read roadmap/00-README.md, then roadmap/02-data-protection-recycle-bin-audit.md and roadmap/01-offline-sync-queue.md.
Implement in this order: 02 schema foundations (soft-delete columns, version, audit_logs) -> 01 offline sync queue -> 02 Recently Deleted, audit view, export, import, R2 snapshots -> 05 DPA pages and eTIMS Stage 1 fields.
Follow the guardrails in 00-README.md: organization_id isolation on every query, additive migrations, no hard deletes, bump sw.js cache version, npm run build before deploy.
Authentication/security (03) and teams/paywall (04) are later phases unless Brian says otherwise.
After deploying, report what changed, what was verified live, and anything left.
```
