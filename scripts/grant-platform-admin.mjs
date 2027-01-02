#!/usr/bin/env node
/**
 * Grant platform_admin to an existing user. Run manually after the person has signed up.
 *
 *   node scripts/grant-platform-admin.mjs brian@example.com --local
 *   node scripts/grant-platform-admin.mjs brian@example.com --remote
 *   node scripts/grant-platform-admin.mjs brian@example.com --staging
 */
import { spawnSync } from "node:child_process";

const email = process.argv[2];
const mode = process.argv.includes("--remote") ? "remote" : process.argv.includes("--staging") ? "staging" : "local";
if (!email || !email.includes("@")) {
  console.error("Usage: node scripts/grant-platform-admin.mjs <email> [--local|--remote|--staging]");
  process.exit(1);
}

const safe = email.trim().toLowerCase().replace(/'/g, "''");
const sql = `UPDATE users SET platform_admin = 1 WHERE email = '${safe}'; SELECT id, email, platform_admin, two_factor_enabled FROM users WHERE email = '${safe}';`;
const args = ["wrangler", "d1", "execute", mode === "staging" ? "siteloop-staging" : "siteloop", "--command", sql];
if (mode === "local") args.push("--local");
if (mode === "remote") args.push("--remote");
if (mode === "staging") args.push("--remote", "--env", "staging");

const result = spawnSync("npx", args, { stdio: "inherit" });
process.exit(result.status ?? 1);
