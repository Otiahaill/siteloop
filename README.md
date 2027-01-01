# Site Loop

Site Loop is a multi-tenant, white-label field-service CRM and branded PDF document suite for technical and engineering contractors. Phase 1 ships a Cloudflare Workers + D1 + R2 app, pre-seeded with the **Hemprod Enterprises** workspace in Nairobi.

The product name is **Site Loop**. Each company that signs up gets an isolated workspace. Hemprod is the first seeded tenant.

## Stack

- React + TypeScript + Vite PWA (installable on Android, Capacitor-ready)
- Hono API on a Cloudflare Worker under `/api/*`
- Cloudflare D1 (SQLite) with Drizzle ORM and SQL migrations in `drizzle/`
- Cloudflare R2 for logos, stamps and signatures, with a data-URL fallback when R2 is unavailable
- Self-hosted email/password auth with PBKDF2 and a signed HTTP-only session cookie
- Light and dark Precision Industrial themes

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # then set SESSION_SECRET
npx wrangler d1 migrations apply siteloop --local
npx wrangler d1 execute siteloop --local --file=./scripts/hemprod-seed.sql
npm run dev
```

The Worker also seeds Hemprod on first `/api/health` or demo sign-in if the workspace is missing.

Newly signed-up workspaces open a 3-step onboarding wizard. The Hemprod demo workspace is marked `onboarding_completed` so it lands on the Dashboard. Replay onboarding or the product tour from Brand Studio or More.

## How people get in

1. **Owner signs up free** on the sign-in page. No card is required. The new workspace opens the onboarding wizard, and that person is the owner.
2. **Owner or manager invites** a technician or manager from **Team**. Site Loop creates a one-time link that expires in 7 days. Copy it, or share it with WhatsApp, SMS or email.
3. **The invited person opens the link**, sets a password, and the account is created in that workspace.
4. **Everyone signs in on the same sign-in page** after that, with email or phone and the password.
   - Owners and managers open the manager workspace.
   - Technicians open the technician workspace and only see jobs assigned to them.
5. Clients do not sign in. After a manager approves job proof, they open the public report link.

Demo logins (password for every Hemprod account: `HemprodDemo!`):

| Role | Email |
|---|---|
| Owner | `demo@hemprod.co.ke` |
| Manager | `manager@hemprod.co.ke` |
| Technician (David Kiprono) | `david@hemprod.co.ke` |
| Technician | `michael@hemprod.co.ke` |
| Technician | `james@hemprod.co.ke` |

- Button: **Sign in as Hemprod Demo** signs in the owner.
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
npx wrangler secret put SESSION_SECRET
npx wrangler d1 migrations apply siteloop --remote
npx wrangler d1 execute siteloop --remote --file=./scripts/hemprod-seed.sql
npm run build
npx wrangler deploy
```

`SESSION_SECRET` must be a long random string. Do not commit it.

The deployed D1 database id in `wrangler.jsonc` is `677b0d5c-f7e8-4e8c-9028-065128f4589e`, matching the live `siteloop` database named in the deploy guide. Local `wrangler d1 ... --local` still uses the database name `siteloop`.

## GitHub Actions deploy

`.github/workflows/deploy-cloudflare.yml` runs on push to `main` and on manual dispatch. It typechecks, builds, applies remote D1 migrations, and deploys the `siteloop` Worker that serves https://app.siteloop.site.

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

`.github/workflows/build-android-apk.yml` builds a debug APK on push to `main`, on this pull request branch, on pull requests, and on manual dispatch. The artifact name is `SiteLoop-Android-APK`. The native app bundles the web UI and calls `https://app.siteloop.site` for API, cookies and files.

## Tenant isolation

Every tenant table includes `organization_id`. Authenticated queries and mutations always filter by the workspace on the signed session. Signing up creates a new organization, owner membership, branding row and document sequences. New organizations start with `onboarding_completed = false`; Hemprod is seeded as complete.

Roles are **owner**, **manager** and **technician**. The API enforces them: technicians only see assigned jobs in the field workspace; managers run jobs, clients and team; the owner also controls branding. Team plan minimum is 5 seats. Invites are one-time links that expire after 7 days.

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
