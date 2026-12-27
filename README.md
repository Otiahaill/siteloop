# SiteLedger

SiteLedger is a multi-tenant, white-label field-service CRM and branded PDF document suite for technical and engineering contractors. Phase 1 ships a Cloudflare Workers + D1 + R2 app, pre-seeded with the **Hemprod Enterprises** workspace in Nairobi.

The product name is **SiteLedger**. Each company that signs up gets an isolated workspace. Hemprod is the first seeded tenant.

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
npx wrangler d1 migrations apply siteledger --local
npx wrangler d1 execute siteledger --local --file=./scripts/hemprod-seed.sql
npm run dev
```

The Worker also seeds Hemprod on first `/api/health` or demo sign-in if the workspace is missing.

Newly signed-up workspaces open a 3-step onboarding wizard. The Hemprod demo workspace is marked `onboarding_completed` so it lands on the Dashboard. Replay onboarding or the product tour from Brand Studio or More.

Demo login:

- Button: **Sign in as Hemprod Demo**
- Email: `demo@hemprod.co.ke`
- Password: `HemprodDemo!`

## Typecheck and production build

```bash
npm run typecheck
npm run build
```

## Deploy to Cloudflare

Create the D1 database and R2 bucket, then put the real D1 `database_id` into `wrangler.jsonc`.

```bash
npx wrangler login
npx wrangler d1 create siteledger
npx wrangler r2 bucket create siteledger-uploads
npx wrangler secret put SESSION_SECRET
npx wrangler d1 migrations apply siteledger --remote
npx wrangler d1 execute siteledger --remote --file=./scripts/hemprod-seed.sql
npm run build
npx wrangler deploy
```

`SESSION_SECRET` must be a long random string. Do not commit it.

After `wrangler d1 create`, copy the printed `database_id` into the `d1_databases` block in `wrangler.jsonc`. The checked-in placeholder ID is only for local development.

## Tenant isolation

Every tenant table includes `organization_id`. Authenticated queries and mutations always filter by the workspace on the signed session. Signing up creates a new organization, owner membership, branding row and document sequences. New organizations start with `onboarding_completed = false`; Hemprod is seeded as complete.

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

`capacitor.config.ts` uses `appId: "com.siteledger.app"`, `appName: "SiteLedger"` and `webDir: "dist/client"`. The web app uses `viewport-fit=cover` and safe-area padding so the layout clears Android status and gesture bars.
