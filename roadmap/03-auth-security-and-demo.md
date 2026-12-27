# 03 — Authentication, Security & Sandboxed Demo

Status: **on hold** until 01 and 02 are done, per Brian. All auth stays in Brian's own D1 — no Clerk/Supabase lock-in.

## 1. Replace the Hemprod Demo button with a sandboxed "Try Demo"

- Today `POST /api/auth/demo` calls `ensureHemprodSeed` and signs the visitor into `DEMO_ORG_ID` — the real Hemprod workspace. Anyone can view or change Brian's real data.
- Create a separate **demo organization** (`is_demo = 1` on `organizations`) with fictional sample data (fake clients, jobs, documents). The Try Demo button signs into that org only.
- Show a persistent banner: "Demo workspace — sample data. Changes can be reset at any time." with a **Reset demo** button.
- Reset: cron every night (and on demand) wipes and re-seeds the demo org. Optionally give each demo visitor their own copy (`demo_sessions`) that expires after 24 h.
- Demo restrictions: no export of other orgs, no team invites, no billing, upload size limits.
- Confirm Brian's real Hemprod account is reachable only by signing in with his own credentials.

## 2. Rate limiting

- New table `rate_limits (key TEXT PRIMARY KEY, count INTEGER, window_start TEXT)` or a Durable Object if available. Key = `action:ip` and `action:email`.
- Sign-in: max 5 failed attempts per email per 15 min, 20 per IP per 15 min → HTTP 429 with "Too many attempts, try again in N minutes".
- Password-reset request: max 3 per email per hour; code verification: max 5 attempts per code, then invalidate.
- Signup: max 10 per IP per hour. Use `CF-Connecting-IP`.
- Return generic errors on sign-in ("Email or password is incorrect") to avoid revealing which emails exist.

## 3. Self-service 6-digit password reset

- Tables: `password_resets (id, user_id, code_hash, expires_at, attempts, used_at, created_at)`. Store only a hash of the code (Web Crypto SHA-256 with a pepper).
- Flow: "Forgot password?" → enter email → always respond "If that email exists, we sent a code" → email 6-digit code valid 15 min → enter code + new password → update `password_hash`, mark code used, delete all that user's sessions, audit `password_reset`.
- Email adapter `src/worker/email.ts` with one interface `sendEmail({to, subject, html})` and two providers:
  - **Brevo** (free 300 emails/day): can send to any recipient after verifying a single sender email — **no custom domain needed**. Recommended until Brian owns a domain.
  - **Resend** (free 3,000/month, 100/day): requires a verified custom domain to email other people; without one it only sends to the account owner's address.
  - Resend is only an email sender, not an authenticator; it has no bearing on Google sign-in.
- Secrets via `wrangler secret put BREVO_API_KEY` / `RESEND_API_KEY`; `EMAIL_PROVIDER` var selects the adapter.
- The same code mechanism can later power 6-digit email-code (passwordless) sign-in.

## 4. Passkey / fingerprint / Face ID unlock

- Purpose: quick biometric unlock and sign-in without typing a password; works with the paywall because the plan lives on the organization, not the login method.
- Use WebAuthn (browser API, free). Libraries: `@simplewebauthn/server` (Worker-compatible) and `@simplewebauthn/browser`.
- Table `passkeys (id, user_id, credential_id UNIQUE, public_key, counter, transports, device_name, created_at, last_used_at)`; table `webauthn_challenges (id, user_id, challenge, expires_at)`.
- `rpID` = the app hostname (`siteledger.drianotiato.workers.dev`, later the custom domain). Changing domain invalidates passkeys, so add passkeys after the final domain is chosen, or support both.
- Capacitor Android: WebAuthn works in modern Android WebView with Google Play services; if not, use a native credential plugin or fall back to password. Test on a real device.
- Optional **App lock**: after N minutes in background, require passkey/biometric to reopen (local unlock), useful for sensitive client and invoice data.
- Settings → Security: add / rename / remove passkeys.

## 5. Sign out all devices

- `POST /api/auth/signout-all`: delete all `sessions` for `session.userId` (optionally keep the current one). List active sessions (created date, last seen, user agent) in Settings → Security.

## Acceptance checks

- Try Demo never opens Hemprod data; reset restores sample data.
- 6th wrong password within 15 min is blocked.
- Reset code arrives by email, expires after 15 min, cannot be reused; old sessions are invalidated.
- Passkey registration and login succeed on Android Chrome and desktop; password still works as fallback.
