# 04 — Multi-Team, Seats, Paywall & Business Workflows

## Current state

- Multi-tenant schema exists: `organizations`, `users`, `memberships` (role `owner` or `member`); every signup creates a new organization with the user as owner.
- Missing: invites into an existing organization, granular roles, plans/seat limits, billing.

## 1. Roles & permissions

| Capability | Owner | Manager (office) | Field staff |
|---|---|---|---|
| View assigned jobs, add site notes, update status | yes | yes | assigned only |
| Create/edit clients, jobs, quotes, invoices | yes | yes | job cards / certificates only |
| Delete (to Recently Deleted) | yes | yes | no |
| Restore / purge | yes | restore only | no |
| View revenue, payments, exports | yes | yes | no |
| Branding, team, billing, audit log | yes | audit view optional | no |

- Extend `memberships.role` to `owner|manager|field_staff`; add `requireRole(...)` middleware in the Worker. Enforce on the server, hide controls in the UI.
- Link a `field_staff` user to a `technicians` row (`technicians.user_id`) so "assigned jobs" can be resolved via `job_assignments`.

## 2. Invite links

- Table `invites (id, organization_id, role, token_hash, email NULL, created_by, expires_at, accepted_at, accepted_by)`.
- Owner taps **Invite team member**, picks role → gets a link `/join/<token>` to share via WhatsApp/SMS. Token single-use (or limited uses), expires in 7 days, stored hashed.
- Joining: existing user signs in, or new user signs up, then a membership is created in the inviting org (no new org). Check seat limit before accepting.
- Team page: list members, change role, remove member (their sessions for that org end), pending invites with revoke.

## 3. Plans & seats

| Plan | Price | Seats included | Extra seat |
|---|---|---|---|
| Solo / Fundi Starter | KES 1,500 / month | 1 (Owner) | — |
| Contractor Team | KES 3,000 / month | 5 | KES 500 / seat / month |
| White-Label / Agency | KES 5,500–7,500 / month | 15 | KES 400 / seat / month |

- Add to `organizations`: `plan` (`trial|solo|team|whitelabel`), `plan_status` (`trialing|active|past_due|cancelled`), `seat_limit`, `extra_seats`, `current_period_end`, `trial_ends_at`.
- Table `subscriptions` / `payments` for billing history and webhook idempotency (`provider_ref` unique).
- Enforcement: block invites beyond seat limit; on downgrade, keep data but make extra members read-only. When `past_due` beyond grace (e.g. 7 days), read-only mode with export still allowed — never lock users out of their data.
- Trial: e.g. 14 days of Team features.

## 4. M-Pesa billing via IntaSend or Paystack

- Adapter `src/worker/billing.ts` with `startCheckout(org, plan, seats, phone)` and `verifyWebhook(request)`.
- **IntaSend**: STK Push API; webhook secured with a challenge/secret. **Paystack**: M-Pesa mobile money + cards; webhook signed with HMAC SHA-512 of the raw body using the secret key.
- Flow: Owner picks plan → enters M-Pesa phone → STK prompt → webhook `POST /api/billing/webhook/<provider>` verifies signature, is idempotent, sets plan active and extends `current_period_end` by 30 days.
- Daily cron: mark expired subscriptions `past_due`, send reminder emails (via 03 email adapter).
- Never trust client-side "payment success"; only webhooks (or server-side status check) change plans.

## 5. Payments, receipts & document workflow

- Invoices: track **amount paid**; statuses Draft → Sent → Partially paid → Paid / Overdue. Table `payments_received (id, organization_id, document_id, amount_cents, method mpesa|cash|bank, reference, paid_at, recorded_by)`.
- Auto-generate a **Receipt** document (new `DocumentType` `receipt`) for each payment, numbered from `sequences`, rendered with templates A–E.
- Dashboard: Unpaid / Overdue totals and list.
- **1-tap Quote → Invoice**: copies client, line items, VAT into a new invoice linked by `source_document_id`.
- **Locked numbering & issued documents**: once an invoice is sent, lock number and amounts; corrections via a **Credit Note** (new type) referencing the invoice.

## 6. Field features

- **Site photos**: before/after photos on jobs, uploaded to R2 `jobs/<org>/<job>/...`, compressed client-side, queued offline (01). Show on Job Cards / Completion Certificates.
- **On-screen client signature**: canvas signature pad on Job Card / Certificate; save PNG to R2; store signer name and time.
- **WhatsApp PDF share**: generate the PDF (`src/react-app/pdf.ts`), use Web Share API with files on mobile (`navigator.share({ files })`), fallback to download + `https://wa.me/<phone>?text=` with a message. Capacitor: `@capacitor/share` + `@capacitor/filesystem`.

## Acceptance checks

- Invite link adds a staff member to the same org with the chosen role; seat limit blocks extra invites.
- Field staff cannot delete clients or see revenue (server returns 403).
- Webhook replay does not double-extend a subscription; forged webhook is rejected.
- Partial payment creates a receipt and updates invoice status.
