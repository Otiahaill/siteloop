# Site Loop platform admin

This panel is for Hemprod Enterprises to run Site Loop. Customer businesses never see it.

## Same Worker, admin hostname

Admin is served by the **same Worker** as the customer app, routed by hostname:

- Production app: `https://app.siteloop.site`
- Production admin: `https://admin.siteloop.site`
- Staging app: `https://staging.siteloop.site`
- Staging admin: `https://admin-staging.siteloop.site`

A separate Worker would duplicate D1/R2 bindings and a second deploy on the Free plan. Hostname routing keeps one database, and `/api/admin/*` is rejected on the app hosts. Cloudflare Access sits in front of the admin hostname only.

Local development uses `http://127.0.0.1:5173/admin`.

## Cloudflare Access (free, email OTP)

1. In Cloudflare Zero Trust, create an Access application for `admin.siteloop.site` (and later `admin-staging.siteloop.site`).
2. Policy: allow only Brian’s email. Identity: one-time PIN.
3. Copy the Application Audience (AUD) tag.
4. Set Worker secrets / vars:
   - `CF_ACCESS_AUD` — the AUD tag
   - `CF_ACCESS_TEAM_DOMAIN` — `yourteam.cloudflareaccess.com`
5. The Worker verifies `Cf-Access-Jwt-Assertion` against `https://<team>/cdn-cgi/access/certs`. Missing AUD or team domain fails closed, except localhost with `ADMIN_DEV_BYPASS=1`.

Do not put Access in front of `app.siteloop.site`.

## DNS

Add custom domains on the existing Worker:

- `admin.siteloop.site`
- `admin-staging.siteloop.site` on the staging Worker

## platform_admin seed

The person must already have a Site Loop user (sign up on the app, or use an existing account).

```bash
node scripts/grant-platform-admin.mjs brian@example.com --local
node scripts/grant-platform-admin.mjs brian@example.com --staging
node scripts/grant-platform-admin.mjs brian@example.com --remote
```

Then open `/admin`, sign in, and enrol TOTP. Admin APIs require Access JWT + `platform_admin` + a 2FA-verified session.

## Secrets to provision

| Name | Where | Purpose |
| --- | --- | --- |
| `CF_ACCESS_AUD` | Worker var/secret | Access audience |
| `CF_ACCESS_TEAM_DOMAIN` | Worker var/secret | Access certs host |
| `PADDLE_WEBHOOK_SECRET` | Worker secret | App subscription webhooks. Unset = no-op |
| `PAYSTACK_SECRET_KEY` | Worker secret | Retainer invoice HMAC. Unset = no-op |
| `HEMPROD_ORG_ID` | Worker var | Defaults to `org_hemprod` |
| `BETTER_AUTH_SECRET` | already required | Sessions and 2FA |

Paddle webhook URL: `https://app.siteloop.site/api/billing/paddle`  
Paystack webhook URL: `https://app.siteloop.site/api/billing/paystack`

Until those providers are live, record plan, MRR and retainer invoices manually in admin.

## Migration

`drizzle/0011_platform_admin.sql` is numbered after `#9` (`0009`) and `#10` (`0010_locale_tax.sql`).

```bash
npx wrangler d1 migrations apply siteloop --local
npx wrangler d1 migrations apply siteloop-staging --remote --env staging
```

## What admin can do

Overview, businesses, view-as (read-only, reason, 30 minutes), retainer pipeline and monthly value reports, system health, plan catalog, flags, announcements, support inbox, suspend / plan / limits / force sign-out, append-only audit log.

No money moves between a business and its clients. Billing here is Site Loop subscriptions and Hemprod retainer invoices only.
