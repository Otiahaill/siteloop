# Workers Free plan notes

Site Loop is constrained to the Cloudflare Workers **Free** plan.

| Limit | Free value |
| --- | --- |
| CPU time per request | 10 ms |
| Worker requests | 100,000 / day |
| D1 rows read | 5,000,000 / day |
| D1 rows written | 100,000 / day |
| D1 Time Travel | 7 days |
| R2 storage | 10 GB-month / month |
| R2 Class A / Class B | 1 million / 10 million per month |

D1 free-tier limits have been enforced since 1 September 2026. Exceeding them makes queries fail until midnight UTC.

## Password hashing vs 10 ms CPU

Measured on the Cloud Agent VM with Node `process.cpuUsage()` (CPU time, not wall clock):

| Operation | Median CPU |
| --- | --- |
| Better Auth scrypt hash (sign-up) | **91.8 ms** |
| Better Auth scrypt verify (sign-in) | **87.1 ms** |
| Legacy PBKDF2-SHA256, 100,000 iterations | **20.4 ms** |
| Legacy verify + scrypt rehash on the same request | **121.6 ms** |

All of these exceed the 10 ms Free CPU budget. Cloudflare documents a small isolate burst for infrequent overruns, so a single login may succeed, but repeated sign-in or sign-up can be terminated with a CPU limit error.

This change:

- Stops `/api/health` from seeding and scanning every user.
- Stops scanning every user on each sign-in.
- Stops rehashing legacy PBKDF2 passwords to scrypt on the login request, which would add another ~90 ms.

It does **not** weaken password hashing. Keeping scrypt on Free is still over budget.

Proposed fixes, in order:

1. **Workers Paid** ($5/month) raises CPU to 30 s default. This is the durable fix and keeps scrypt.
2. If the account must stay on Free, switch Better Auth `emailAndPassword.password.hash` to WebCrypto PBKDF2 (the existing legacy hasher). That measured ~20 ms: still over 10 ms, but about 4× cheaper than scrypt and more likely to fit isolate burst. This is a security tradeoff (PBKDF2-100k is below current OWASP guidance) and is **not** applied in this PR.
3. Do not lower iteration counts or move hashing into the browser.

## Other Free risks

- `/api/jobs` previously loaded every job and ran N+1 queries, including `ensureProof` writes. That burned D1 reads/writes and Worker CPU. The list is now batched and paginated at 50.
- Dashboard used to load every job and document. It now uses `COUNT`/`SUM`.
- Load tests can exhaust 100,000 requests/day and D1 reads. Scripts refuse the production hostname and keep ramps short.
- Gradual deployments need both Worker versions to understand the schema. Expand first, contract later.
