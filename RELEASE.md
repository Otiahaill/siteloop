# Site Loop release checklist

Stay on the Cloudflare **Workers Free** plan. Do not enable paid-only products (Workers Paid CPU, Queues, paid Logpush, and similar).

## 1. Staging first

1. Confirm `wrangler.jsonc` `env.staging.d1_databases[0].database_id` is the real `siteloop-staging` id, not the placeholder.
2. Push to `main` (or run **Deploy Site Loop to Cloudflare** with target `staging`). That workflow:
   - builds with `CLOUDFLARE_ENV=staging`
   - records a D1 Time Travel bookmark
   - applies migrations to `siteloop-staging`
   - seeds the Hemprod demo workspace on staging D1
   - deploys Worker `siteloop-staging` at https://staging.siteloop.site
3. Check https://staging.siteloop.site/api/health and confirm `APP_ENV`/`appEnv` is `staging`.
4. Confirm the sticky **TEST COPY** banner is visible on sign-in, the workspace, and public `/q` `/i` `/f` `/r` pages. Production must not show it.
5. Sign in with the staging demo logins, open Jobs (Load more), Dashboard, upload a photo, and confirm the service worker refresh banner waits if uploads are queued.
6. Confirm copied public links use `https://staging.siteloop.site`, not `https://app.siteloop.site`.
7. Optional: run the staging load test in `loadtest/README.md`. Do not run it against production.

## 2. Production

1. Production deploys are **manual** (`workflow_dispatch` target `production`) or **tag-based** (`v*`). A push to `main` no longer migrates or deploys production.
2. Read the Time Travel bookmark saved by `scripts/record-d1-bookmark.sh siteloop`.
3. Migrations run before the gradual deploy. Use expand/contract:
   - **Expand:** add nullable columns, new tables, new indexes. Old and new Worker versions must both run.
   - **Deploy:** `wrangler versions upload`, then `wrangler versions deploy` at 10%, then 100%.
   - **Contract:** drop old columns only in a later release, after 100% of traffic is on the new version.
4. Keep the previous build's hashed `/assets/*` files in the new upload (`scripts/merge-previous-assets.mjs`) so browsers on the old HTML do not 404.
5. Watch staging, then the 10% production slice, then 100%.
6. If a migration fails, restore with the recorded bookmark:
   `npx wrangler d1 time-travel restore siteloop --bookmark=<bookmark>`

## Free-plan watchpoints

- Workers Free CPU is **10 ms per request**. Better Auth scrypt sign-in/sign-up measured ~87–92 ms CPU locally; legacy PBKDF2 verify measured ~20 ms. Isolate burst may allow occasional logins; sustained auth traffic can be terminated. See `FREE-PLAN.md`.
- D1 Free: **5,000,000 row reads/day** and **100,000 row writes/day**, reset 00:00 UTC.
- Workers Free: **100,000 requests/day**.
- R2 Free: 10 GB-month, 1 million Class A, 10 million Class B per month.
