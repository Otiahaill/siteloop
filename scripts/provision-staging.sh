#!/usr/bin/env bash
# Print the Cloudflare commands needed to provision staging. Does not run them.
set -euo pipefail

cat <<'EOF'
Site Loop staging provisioning (run these yourself; this script does not call Cloudflare)

1. Create the staging D1 database and copy the id into wrangler.jsonc env.staging:
   npx wrangler d1 create siteloop-staging

2. Create the staging R2 bucket:
   npx wrangler r2 bucket create siteloop-staging-uploads

3. Put the real database_id in wrangler.jsonc:
   env.staging.d1_databases[0].database_id = "<id from step 1>"
   The placeholder is 00000000-0000-0000-0000-000000000001

4. Attach staging.siteloop.site (zone siteloop.site must be on the same account).
   The first staging deploy with the custom_domain route creates DNS + TLS:
   CLOUDFLARE_ENV=staging npm run build
   npx wrangler deploy --env staging

5. Set staging secrets (separate Worker: siteloop-staging):
   npx wrangler secret put BETTER_AUTH_SECRET --env staging
   npx wrangler secret put SESSION_SECRET --env staging
   Optional:
   npx wrangler secret put GOOGLE_CLIENT_ID --env staging
   npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
   npx wrangler secret put RESEND_API_KEY --env staging
   npx wrangler secret put TURNSTILE_SITE_KEY --env staging
   npx wrangler secret put TURNSTILE_SECRET_KEY --env staging

6. Apply migrations after recording a Time Travel bookmark, then seed the staging demo workspace:
   bash scripts/record-d1-bookmark.sh siteloop-staging staging
   npx wrangler d1 migrations apply siteloop-staging --remote --env staging
   npx wrangler d1 execute siteloop-staging --remote --env staging --file=./scripts/hemprod-seed.sql
   Demo logins are the same as production (demo@, manager@, david@ / HemprodDemo!).

7. GitHub repository secrets already used for production are reused:
   CLOUDFLARE_API_TOKEN
   CLOUDFLARE_ACCOUNT_ID
   The token needs Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Account Settings Read.
   Add Zone DNS Edit if custom domains are managed by Wrangler.

Free plan notes:
- D1 allows 10 databases; staging adds one.
- Staging is a second Worker (siteloop-staging).
- Stay on the Workers Free plan: 10 ms CPU/request, 100,000 requests/day,
  D1 5,000,000 row reads/day and 100,000 row writes/day, R2 10 GB-month.
EOF
