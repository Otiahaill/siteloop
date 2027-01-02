# Site Loop staging load test

These k6 scripts target **staging only**. `loadtest/guard.js` refuses `app.siteloop.site` and the production `workers.dev` host.

## Free-tier budget

Workers Free allows **100,000 requests/day**. D1 Free allows **5,000,000 row reads/day** and **100,000 row writes/day**. Limits reset at midnight UTC.

The seed writes about 24,000 rows (plus index writes). The default ramps are short on purpose:

| Script | What it does | Rough request count |
| --- | --- | --- |
| `smoke.js` | 5 iterations, health + jobs + dashboard | ~20 |
| `ramp-100.js` | arrival rate to ~34 iterations/s × 3 requests ≈ 100 req/s, ~80 s | ~5,000–8,000 |
| `ramp-300.js` | arrival rate to ~100 iterations/s × 3 requests ≈ 300 req/s, ~60 s | ~10,000–15,000 |

Do not lengthen the 300 req/s hold. A 10 minute run at 300 req/s is 180,000 requests and will blow the daily Worker cap. A jobs page can read hundreds of D1 rows; keep jobs traffic modest.

Sign-in uses scrypt/PBKDF2 and is **not** load-tested at 100–300 req/s. Setup logs in once and reuses the session cookie.

## Prerequisites

1. Staging Worker, D1 `siteloop-staging`, and R2 `siteloop-staging-uploads` are provisioned (`scripts/provision-staging.sh`).
2. Placeholder D1 id in `wrangler.jsonc` has been replaced.
3. Migrations applied to staging.
4. [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) installed.

## Seed staging D1

```bash
node scripts/seed-staging-loadtest.mjs > /tmp/siteloop-staging-seed.sql
npx wrangler d1 execute siteloop-staging --remote --env staging --file=/tmp/siteloop-staging-seed.sql
```

This creates 1,000 businesses, 5 users each, and ~300 jobs. Login:

- email: `owner-0001@staging.siteloop.test`
- password: `LoadTest!234`

The seed deletes previous `*_lt_*` rows first. Do not point this file at production D1 `siteloop`.

## Run

```bash
export BASE_URL=https://staging.siteloop.site

k6 run loadtest/smoke.js
k6 run loadtest/ramp-100.js
k6 run loadtest/ramp-300.js
```

Each script prints **p95 latency**, **error rate**, and **D1 query time** from `/api/health` (`d1.duration` / `Server-Timing`).

To confirm the production guard:

```bash
BASE_URL=https://app.siteloop.site k6 run loadtest/smoke.js
# exits with: Refusing to load-test production host
```
