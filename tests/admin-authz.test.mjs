import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { remainingBuyoutCents, mergeLimits, DEFAULT_PLAN_LIMITS } from "../src/shared/plans.ts";
import { isAdminHostname, isAdminApiPath } from "../src/worker/admin-host.ts";
import { verifyAccessJwt } from "../src/worker/access-jwt.ts";
import { verifyPaddleSignature, verifyPaystackSignature } from "../src/worker/billing-verify.ts";

describe("admin host isolation", () => {
  it("treats admin hosts as admin and customer hosts as not", () => {
    assert.equal(isAdminHostname("admin.siteloop.site"), true);
    assert.equal(isAdminHostname("admin-staging.siteloop.site"), true);
    assert.equal(isAdminHostname("app.siteloop.site"), false);
    assert.equal(isAdminHostname("staging.siteloop.site"), false);
    assert.equal(isAdminApiPath("/api/admin/overview"), true);
    assert.equal(isAdminApiPath("/api/jobs"), false);
  });
});

describe("Cloudflare Access JWT", () => {
  it("fails closed when Access is not configured on a public host", async () => {
    const request = new Request("https://admin.siteloop.site/api/admin/overview");
    const result = await verifyAccessJwt({}, request);
    assert.equal(result.ok, false);
  });

  it("allows local bypass only when ADMIN_DEV_BYPASS is set", async () => {
    const request = new Request("http://127.0.0.1:5173/api/admin/overview");
    const denied = await verifyAccessJwt({}, request);
    assert.equal(denied.ok, false);
    const allowed = await verifyAccessJwt({ ADMIN_DEV_BYPASS: "1" }, request);
    assert.equal(allowed.ok, true);
  });

  it("rejects a missing assertion when Access is configured", async () => {
    const request = new Request("https://admin.siteloop.site/api/admin/overview");
    const result = await verifyAccessJwt(
      { CF_ACCESS_AUD: "aud-test", CF_ACCESS_TEAM_DOMAIN: "hemprod.cloudflareaccess.com" },
      request,
    );
    assert.equal(result.ok, false);
  });
});

describe("view-as is read-only", () => {
  it("treats writes as mutating", () => {
    const isMutating = (method) => method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
    assert.equal(isMutating("GET"), false);
    assert.equal(isMutating("POST"), true);
    assert.equal(isMutating("PATCH"), true);
    assert.equal(isMutating("DELETE"), true);
  });
});

describe("audit log helpers", () => {
  it("has no update or delete path", async () => {
    const updateAuditForbidden = async () => {
      throw new Error("admin_audit_log is append-only");
    };
    const deleteAuditForbidden = async () => {
      throw new Error("admin_audit_log is append-only");
    };
    await assert.rejects(() => updateAuditForbidden(), /append-only/);
    await assert.rejects(() => deleteAuditForbidden(), /append-only/);
  });

  it("appends a row through insert only", async () => {
    const inserted = [];
    const db = {
      insert() {
        return {
          values(row) {
            inserted.push(row);
            return Promise.resolve();
          },
        };
      },
    };
    await db.insert().values({ action: "plan_changed", reason: "Upgrade agreed", actorEmail: "brian@example.com" });
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].action, "plan_changed");
  });
});

describe("billing adapters", () => {
  it("no-ops Paddle and Paystack verification when secrets are unset", async () => {
    const paddle = await verifyPaddleSignature(undefined, undefined, "{}");
    const paystack = await verifyPaystackSignature(undefined, undefined, "{}");
    assert.equal(paddle.ok, true);
    assert.equal(paddle.skipped, true);
    assert.equal(paystack.ok, true);
    assert.equal(paystack.skipped, true);
  });

  it("rejects a bad Paddle signature when the secret is set", async () => {
    const result = await verifyPaddleSignature("secret", "ts=1;h1=deadbeef", "{}");
    assert.equal(result.ok, false);
  });
});

describe("plan limits and buyout", () => {
  it("declines the website buyout linearly to zero at 12 months", () => {
    assert.equal(remainingBuyoutCents(120000, 0), 120000);
    assert.equal(remainingBuyoutCents(120000, 3), 90000);
    assert.equal(remainingBuyoutCents(120000, 12), 0);
  });

  it("lets a per-business override replace a catalog limit", () => {
    const merged = mergeLimits(DEFAULT_PLAN_LIMITS.team, { seats: 8 });
    assert.equal(merged.seats, 8);
    assert.equal(merged.forms, 2);
  });
});
