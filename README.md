# Site Loop

Site Loop is a multi-tenant, white-label field-service CRM and branded PDF document suite for technical and engineering contractors. Phase 1 ships a Cloudflare Workers + D1 + R2 app, pre-seeded with the **Hemprod Enterprises** workspace in Nairobi.

The product name is **Site Loop**. Each company that signs up gets an isolated workspace. Hemprod is the first seeded tenant.

## Stack

- React + TypeScript + Vite PWA (installable on Android, Capacitor-ready)
- Hono API on a Cloudflare Worker under `/api/*`
- Cloudflare D1 (SQLite) with Drizzle ORM and SQL migrations in `drizzle/`
- Cloudflare R2 for logos, stamps and signatures, with a data-URL fallback when R2 is unavailable
- Better Auth on Cloudflare Workers with Drizzle and D1: email/password, optional Google sign-in, and organization roles
- Light and dark Precision Industrial themes

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # then set BETTER_AUTH_SECRET (SESSION_SECRET still works as a fallback)
npx wrangler d1 migrations apply siteloop --local
npx wrangler d1 execute siteloop --local --file=./scripts/hemprod-seed.sql
npm run dev
```

The Worker seeds Hemprod and the Leeds UK demo on demo sign-in if those workspaces are missing. `/api/health` only checks D1 with `SELECT 1`.

Newly signed-up workspaces open a 3-step onboarding wizard. The Hemprod demo workspace is marked `onboarding_completed` so it lands on the Dashboard. Replay onboarding or the product tour from Brand Studio or More.

## How people get in

Site Loop uses Better Auth. Sessions are HTTP-only cookies. The API still enforces owner, manager and technician roles on every workspace request.

1. **Owner signs up free** on the sign-in page. No card is required. The new workspace opens the onboarding wizard, and that person is the owner.
2. **Owner or manager invites** a technician or manager from **Team**. Site Loop creates a Better Auth organization invitation that expires in 7 days. Copy the link, or share it with WhatsApp, SMS or email.
3. **The invited person opens the link**, sets a password, and joins that workspace with the invited role.
4. **Everyone signs in on the same sign-in page** after that, with email or phone and the password. Google sign-in appears only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.
   - Owners and managers open the manager workspace.
   - Technicians open the technician workspace and only see jobs assigned to them.
5. Clients do not sign in. After a manager approves job proof, they open the public report link.

Existing accounts keep working. On the first successful sign-in, a legacy PBKDF2 password hash is verified and then replaced with a Better Auth hash. Demo accounts are re-seeded for `demo@`, `manager@` and `david@` with password `HemprodDemo!`. `POST /api/auth/demo` still signs in the Hemprod owner.

Demo logins (password for every Hemprod account: `HemprodDemo!`):

| Role | Email |
|---|---|
| Owner | `demo@hemprod.co.ke` |
| Manager | `manager@hemprod.co.ke` |
| Technician (David Kiprono) | `david@hemprod.co.ke` |
| Technician | `michael@hemprod.co.ke` |
| Technician | `james@hemprod.co.ke` |

- Button: **Sign in as Hemprod Demo** signs in the owner.

UK demo (Leeds commercial cleaning, password `LeedsDemo!`):

| Role | Email |
|---|---|
| Owner | `demo@northlineclean.co.uk` |

- Button: **Sign in as Leeds Demo** opens Northline Commercial Cleaning with GBP, VAT registration, sample clients, jobs, a quotation and a VAT invoice.
- Completed demo job: **JOB-047 Gate repair**. Client report: `/r/hemprod-gate-report-demo`
- Open job for technician proof: **JOB-052 AC unit servicing**

Walk the flow: invite a technician from **Team**, they set a password on the invite link, submit proof on an assigned job, the manager approves on the job detail, the client opens the public report and leaves a review, and the review appears on the job.

## Typecheck and production build

```bash
npm run typecheck
npm run build
```

## Deploy to Cloudflare

Create the D1 database and R2 bucket, then put the real D1 `database_id` into `wrangler.jsonc`.

```bash
npx wrangler login
npx wrangler d1 create siteloop
npx wrangler r2 bucket create siteloop-uploads
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler d1 migrations apply siteloop --remote
npx wrangler d1 execute siteloop --remote --file=./scripts/hemprod-seed.sql
npm run build
npx wrangler deploy
```

`BETTER_AUTH_SECRET` must be a long random string. `SESSION_SECRET` remains a fallback if the Better Auth secret is unset. Do not commit secrets.

Optional Google sign-in needs a Google OAuth web client. Authorized redirect URIs:

- `http://127.0.0.1:5173/api/auth/callback/google` for local development
- `https://app.siteloop.site/api/auth/callback/google` for production

Set `BETTER_AUTH_URL` to the public origin (`https://app.siteloop.site` in production). If the Google credentials are unset, the sign-in page hides the Google button and email/password continues to work.

Apply `drizzle/0005_better_auth.sql` before the new Worker starts. It adds Better Auth tables and copies existing password hashes into credential accounts.

The deployed D1 database id in `wrangler.jsonc` is `677b0d5c-f7e8-4e8c-9028-065128f4589e`, matching the live `siteloop` database named in the deploy guide. Local `wrangler d1 ... --local` still uses the database name `siteloop`.

## Staging and production deploys

Pushes to `main` deploy **staging** (`siteloop-staging`, https://staging.siteloop.site) after a D1 Time Travel bookmark and migrations. Production releases are manual (`workflow_dispatch`, target `production`) or tag-based (`v*`). Production uses `wrangler versions upload` and a 10% then 100% rollout.

Staging sets `APP_ENV=staging`. The web app, PWA and any APK pointed at staging then show a sticky **TEST COPY** banner. Production sets `APP_ENV=production` and never shows that banner. Staging public links use `https://staging.siteloop.site`.

See `RELEASE.md`, `FREE-PLAN.md`, `ADMIN.md`, `loadtest/README.md`, and `scripts/provision-staging.sh`.

Platform admin lives at `/admin` locally and at `admin.siteloop.site` after Access is provisioned. Grant the flag with `scripts/grant-platform-admin.mjs`.

Replace the staging D1 placeholder id `00000000-0000-0000-0000-000000000001` in `wrangler.jsonc` after `npx wrangler d1 create siteloop-staging`.

## GitHub Actions deploy

`.github/workflows/deploy-cloudflare.yml` deploys staging on push to `main`. Production is not deployed on every `main` push.

Add these repository secrets before the workflow can deploy:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID` (`de49d67db8a2f5deaaa9b81d3638ec0e`)

The API token needs:

- Account → Workers Scripts → Edit
- Account → D1 → Edit
- Account → Workers R2 Storage → Edit
- Account → Account Settings → Read

Do not commit the token.

## Android APK

`.github/workflows/build-android-apk.yml` builds a debug APK on push to `main`, on this pull request branch, on pull requests, and on manual dispatch. The artifact name is `SiteLoop-Android-APK`. The native app bundles the web UI and calls `https://app.siteloop.site` for API, cookies and files. To point a debug APK at staging, build with `VITE_API_ORIGIN=https://staging.siteloop.site`. That APK then shows the TEST COPY banner and shares staging public links.

## Tenant isolation

Every tenant table includes `organization_id`. Authenticated queries and mutations always filter by the workspace on the signed session. Signing up creates a new organization, owner membership, branding row and document sequences. New organizations start with `onboarding_completed = false`; Hemprod is seeded as complete.

Roles are **owner**, **manager** and **technician**. The API enforces them: technicians only see assigned jobs in the field workspace; managers run jobs, clients and team; the owner also controls branding. Team plan minimum is 5 seats. Invitations expire after 7 days.

## PWA / Android

The app ships `manifest.webmanifest`, icons and a service worker. After deploy, open the site in Chrome on Android and use **Add to Home screen**.

## Capacitor Android APK

The Vite production build writes the frontend to `dist/client`. Capacitor wraps that folder.

```bash
npm install
npm run build
npx cap add android          # first time only
npx cap sync android
npx cap open android
```

Or use the package scripts:

```bash
npm run build
npm run cap:add:android      # first time only
npm run cap:sync
npm run cap:open:android
```

In Android Studio:

1. Wait for Gradle sync.
2. Build > Generate Signed Bundle / APK.
3. Choose APK, create or select a keystore, then build a release `.apk`.

For a debug install on a connected phone:

```bash
npm run build
npm run cap:sync
npx cap run android
```

`capacitor.config.ts` uses `appId: "com.siteloop.app"`, `appName: "Site Loop"` and `webDir: "dist/client"`. The native shell loads the bundled web assets and sends API calls to `https://app.siteloop.site`. The Worker allows the Capacitor origins `https://localhost` and `capacitor://localhost`, and sets a cross-site session cookie for those origins. The web app uses `viewport-fit=cover` and safe-area padding so the layout clears Android status and gesture bars.
