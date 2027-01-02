#!/usr/bin/env node
/**
 * Generate SQL for the staging load-test dataset:
 * 1,000 businesses, 5 users each, ~300 jobs.
 *
 * Usage:
 *   node scripts/seed-staging-loadtest.mjs > /tmp/siteloop-staging-seed.sql
 *   npx wrangler d1 execute siteloop-staging --remote --env staging --file=/tmp/siteloop-staging-seed.sql
 *
 * Free D1 write budget is 100,000 rows/day. This seed writes roughly:
 *   1,000 orgs + 1,000 branding + 5,000 users + 5,000 accounts + 5,000 memberships
 *   + 6,000 sequences + 300 clients + 300 jobs ≈ 23,600 rows, plus index writes.
 * Do not run it twice on the same day without deleting the previous seed.
 */
import { webcrypto } from "node:crypto";

const ORGS = 1000;
const USERS_PER_ORG = 5;
const JOBS = 300;
const PASSWORD = "LoadTest!234";
const NOW = "2027-01-02T00:00:00.000Z";

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function pbkdf2Hash(password) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, key, 256);
  const b64 = (bytes) => Buffer.from(bytes).toString("base64");
  return `pbkdf2$100000$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

const hash = await pbkdf2Hash(PASSWORD);
const lines = [];
lines.push("-- Site Loop staging load-test seed. Staging D1 only.");
lines.push("PRAGMA foreign_keys = OFF;");
lines.push("DELETE FROM jobs WHERE id LIKE 'job_lt_%';");
lines.push("DELETE FROM clients WHERE id LIKE 'cli_lt_%';");
lines.push("DELETE FROM memberships WHERE id LIKE 'mem_usr_lt_%';");
lines.push("DELETE FROM account WHERE id LIKE 'acc_usr_lt_%';");
lines.push("DELETE FROM users WHERE id LIKE 'usr_lt_%';");
lines.push("DELETE FROM sequences WHERE organization_id LIKE 'org_lt_%';");
lines.push("DELETE FROM branding WHERE organization_id LIKE 'org_lt_%';");
lines.push("DELETE FROM organizations WHERE id LIKE 'org_lt_%';");

for (let i = 1; i <= ORGS; i += 1) {
  const n = String(i).padStart(4, "0");
  const orgId = `org_lt_${n}`;
  lines.push(
    `INSERT OR IGNORE INTO organizations (id, name, slug, onboarding_completed, plan, seat_limit, extra_seats, created_at) VALUES (${sqlString(orgId)}, ${sqlString(`Load Test Co ${n}`)}, ${sqlString(`load-test-${n}`)}, 1, 'team', 5, 0, ${sqlString(NOW)});`,
  );
  lines.push(
    `INSERT OR IGNORE INTO branding (organization_id, company_name, tagline, address, phone, email, website, kra_pin, vat_percent, currency, mpesa_paybill, mpesa_till, bank_name, bank_account, bank_branch, primary_color, accent_color, default_template, google_review_url) VALUES (${sqlString(orgId)}, ${sqlString(`Load Test Co ${n}`)}, 'Staging seed', '', '', ${sqlString(`owner-${n}@staging.siteloop.test`)}, '', '', 16, 'KES', '', '', '', '', '', '#141619', '#D97706', 'A', '');`,
  );
  for (const kind of ["job", "invoice", "quotation", "letterhead", "job_card", "certificate"]) {
    lines.push(`INSERT INTO sequences (organization_id, kind, next_number) VALUES (${sqlString(orgId)}, ${sqlString(kind)}, 2);`);
  }
  for (let u = 1; u <= USERS_PER_ORG; u += 1) {
    const userId = `usr_lt_${n}_${u}`;
    const role = u === 1 ? "owner" : u === 2 ? "manager" : "technician";
    const email = u === 1 ? `owner-${n}@staging.siteloop.test` : `user-${n}-${u}@staging.siteloop.test`;
    lines.push(
      `INSERT OR IGNORE INTO users (id, email, phone, name, password_hash, email_verified, created_at, updated_at) VALUES (${sqlString(userId)}, ${sqlString(email)}, '', ${sqlString(`Load User ${n}-${u}`)}, ${sqlString(hash)}, 1, ${sqlString(NOW)}, ${sqlString(NOW)});`,
    );
    lines.push(
      `INSERT OR IGNORE INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (${sqlString(`acc_${userId}`)}, ${sqlString(userId)}, 'credential', ${sqlString(userId)}, ${sqlString(hash)}, ${sqlString(NOW)}, ${sqlString(NOW)});`,
    );
    lines.push(
      `INSERT OR IGNORE INTO memberships (id, organization_id, user_id, role, created_at) VALUES (${sqlString(`mem_${userId}`)}, ${sqlString(orgId)}, ${sqlString(userId)}, ${sqlString(role)}, ${sqlString(NOW)});`,
    );
  }
}

for (let j = 1; j <= JOBS; j += 1) {
  const orgN = String(((j - 1) % ORGS) + 1).padStart(4, "0");
  const orgId = `org_lt_${orgN}`;
  const clientId = `cli_lt_${String(j).padStart(4, "0")}`;
  const jobId = `job_lt_${String(j).padStart(4, "0")}`;
  lines.push(
    `INSERT OR IGNORE INTO clients (id, organization_id, company_name, contact_person, phone, email, address, kra_pin, notes, created_at, updated_at) VALUES (${sqlString(clientId)}, ${sqlString(orgId)}, ${sqlString(`Client ${j}`)}, 'Site contact', '', '', 'Nairobi', '', '', ${sqlString(NOW)}, ${sqlString(NOW)});`,
  );
  lines.push(
    `INSERT OR IGNORE INTO jobs (id, organization_id, code, title, client_id, status, site_address, site_notes, summary, priority, created_at, updated_at) VALUES (${sqlString(jobId)}, ${sqlString(orgId)}, ${sqlString(`JOB-${String(j).padStart(3, "0")}`)}, ${sqlString(`Load test job ${j}`)}, ${sqlString(clientId)}, 'in_progress', 'Nairobi', '', '', 'normal', ${sqlString(NOW)}, ${sqlString(NOW)});`,
  );
}

lines.push(`-- Login for k6: owner-0001@staging.siteloop.test / ${PASSWORD}`);
process.stdout.write(lines.join("\n") + "\n");
