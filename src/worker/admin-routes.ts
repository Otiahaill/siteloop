import { and, count, desc, eq, gte, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Hono } from "hono";
import { z } from "zod";
import { remainingBuyoutCents } from "../shared/plans";
import { verifyAccessJwt } from "./access-jwt";
import { isAdminAuthPath } from "./admin-guard";
import { requireAdmin } from "./admin-guard";
import { appendAudit, clientIp, listAudit } from "./admin-audit";
import { isAdminHostname } from "./admin-host";
import { createAuth, type AuthEnv } from "./auth";
import { copyAuthCookies, readAppSession } from "./auth-session";
import { applyManualSubscription } from "./billing";
import { newId } from "./crypto";
import {
  adminNotes,
  announcements,
  authSessions,
  branding,
  deployEvents,
  documents,
  featureFlagOverrides,
  featureFlags,
  jobs,
  leads,
  media,
  memberships,
  orgLimitOverrides,
  orgPlatform,
  organizations,
  planCatalog,
  retainerClients,
  retainerDeliverables,
  retainerInvoices,
  supportRequests,
  users,
  viewAsSessions,
  jobReviews,
} from "./db/schema";
import { ensureOrgPlatform, resolvePlanLimits, usageSnapshot } from "./limits";
import { readTodayMetrics } from "./metrics";
import { clearViewAsCookie, viewAsCookie } from "./view-as";

type AppEnv = {
  Bindings: AuthEnv;
  Variables: {
    userId: string;
    organizationId: string;
    role: string;
  };
};

function dbOf(env: AuthEnv) {
  return drizzle(env.DB);
}

function nowIso() {
  return new Date().toISOString();
}

function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

async function authHandler(env: AuthEnv, request: Request, path: string, body?: unknown) {
  const auth = createAuth(env, request);
  const url = new URL(path, request.url);
  const headers = new Headers(request.headers);
  if (body !== undefined) {
    headers.set("content-type", "application/json");
    headers.delete("content-length");
  }
  return auth.handler(
    new Request(url, {
      method: body === undefined ? request.method : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

async function requireAccessOnly(env: AuthEnv, request: Request) {
  const url = new URL(request.url);
  if (!isAdminHostname(url.hostname)) {
    return { ok: false as const, status: 403 as const, error: "Admin APIs are only available on the admin host." };
  }
  const access = await verifyAccessJwt(env, request);
  if (!access.ok) return { ok: false as const, status: access.status, error: access.error };
  return { ok: true as const, email: access.identity.email };
}

const DEFAULT_DELIVERABLES = [
  "Google Business Profile posts",
  "Review requests sent after every job",
  "Monthly proof-of-work report to their clients",
  "Quote and invoice template check",
  "Lead form checked and tested",
  "Monthly results call",
];

export function registerAdminRoutes(app: Hono<AppEnv>) {
  app.use("/api/admin/*", async (c, next) => {
    const host = new URL(c.req.url).hostname;
    if (!isAdminHostname(host)) return c.json({ error: "Admin APIs are only available on the admin host." }, 403);
    if (isAdminAuthPath(c.req.path) || c.req.path === "/api/admin/session") {
      const access = await requireAccessOnly(c.env, c.req.raw);
      if (!access.ok) return c.json({ error: access.error }, access.status);
      await next();
      return;
    }
    const gate = await requireAdmin(c.env, c.req.raw);
    if (!gate.ok) return c.json({ error: gate.error, enroll: gate.enroll ?? false }, gate.status);
    c.set("userId", gate.actor.userId);
    await next();
  });

  app.get("/api/admin/session", async (c) => {
    const session = await readAppSession(c.env, c.req.raw);
    if (!session) return c.json({ signedIn: false, access: true });
    const user = await dbOf(c.env).select().from(users).where(eq(users.id, session.userId)).get();
    if (!user) return c.json({ signedIn: false, access: true });
    return c.json({
      signedIn: true,
      access: true,
      user: { id: user.id, email: user.email, name: user.name },
      platformAdmin: Boolean(user.platformAdmin),
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
    });
  });

  app.post("/api/admin/auth/signin", async (c) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(8) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Enter the admin email and password." }, 400);
    const db = dbOf(c.env);
    const user = await db.select().from(users).where(eq(users.email, body.data.email.trim().toLowerCase())).get();
    if (!user?.platformAdmin) {
      await appendAudit(db, {
        actorEmail: body.data.email,
        action: "admin_signin_blocked",
        reason: "Account is not a platform admin",
        ip: clientIp(c.req.raw),
        userAgent: c.req.header("User-Agent") || "",
      });
      return c.json({ error: "This account cannot open the admin panel." }, 403);
    }
    const signed = await authHandler(c.env, c.req.raw, "/api/auth/sign-in/email", {
      email: user.email,
      password: body.data.password,
    });
    const payload = (await signed.json().catch(() => ({}))) as { twoFactorRedirect?: boolean; message?: string };
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(signed, headers);
    if (!signed.ok && !payload.twoFactorRedirect) {
      return new Response(JSON.stringify({ error: "Email or password is incorrect." }), { status: 401, headers });
    }
    if (payload.twoFactorRedirect) {
      return new Response(JSON.stringify({ twoFactorRedirect: true }), { status: 200, headers });
    }
    await appendAudit(db, {
      actorUserId: user.id,
      actorEmail: user.email,
      action: "admin_signin",
      reason: user.twoFactorEnabled ? "Password accepted, two-step still required if challenged" : "Password accepted, 2FA enrolment required",
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return new Response(JSON.stringify({ ok: true, twoFactorEnabled: Boolean(user.twoFactorEnabled) }), { status: 200, headers });
  });

  app.post("/api/admin/auth/totp", async (c) => {
    const body = z.object({ code: z.string().min(6) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Enter the 6-digit authenticator code." }, 400);
    const verified = await authHandler(c.env, c.req.raw, "/api/auth/two-factor/verify-totp", { code: body.data.code });
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(verified, headers);
    if (!verified.ok) return new Response(JSON.stringify({ error: "That authenticator code is not valid." }), { status: 401, headers });
    const session = await readAppSession(c.env, new Request(c.req.url, { headers: verified.headers }));
    const db = dbOf(c.env);
    if (session) {
      const user = await db.select().from(users).where(eq(users.id, session.userId)).get();
      await appendAudit(db, {
        actorUserId: user?.id,
        actorEmail: user?.email,
        action: "admin_signin",
        reason: "Cloudflare Access + two-step code",
        ip: clientIp(c.req.raw),
        userAgent: c.req.header("User-Agent") || "",
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  });

  app.post("/api/admin/auth/enroll", async (c) => {
    const session = await readAppSession(c.env, c.req.raw);
    if (!session) return c.json({ error: "Admin sign-in required." }, 401);
    const user = await dbOf(c.env).select().from(users).where(eq(users.id, session.userId)).get();
    if (!user?.platformAdmin) return c.json({ error: "Platform admin access required." }, 403);
    const body = z.object({ password: z.string().min(8) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Confirm the admin password to enrol 2FA." }, 400);
    const enabled = await authHandler(c.env, c.req.raw, "/api/auth/two-factor/enable", {
      password: body.data.password,
      method: "totp",
      issuer: "Site Loop Admin",
    });
    const payload = await enabled.json().catch(() => ({}));
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(enabled, headers);
    return new Response(JSON.stringify(payload), { status: enabled.status, headers });
  });

  app.post("/api/admin/auth/enroll/verify", async (c) => {
    const body = z.object({ code: z.string().min(6) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Enter the 6-digit authenticator code." }, 400);
    const verified = await authHandler(c.env, c.req.raw, "/api/auth/two-factor/verify-totp", { code: body.data.code });
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(verified, headers);
    if (!verified.ok) return new Response(JSON.stringify({ error: "That authenticator code is not valid." }), { status: 401, headers });
    const session = await readAppSession(c.env, c.req.raw);
    if (session) {
      await appendAudit(dbOf(c.env), {
        actorUserId: session.userId,
        action: "admin_2fa_enrolled",
        reason: "Authenticator app enrolled",
        ip: clientIp(c.req.raw),
        userAgent: c.req.header("User-Agent") || "",
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  });

  app.post("/api/admin/auth/signout", async (c) => {
    const signed = await authHandler(c.env, c.req.raw, "/api/auth/sign-out");
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(signed, headers);
    headers.append("Set-Cookie", clearViewAsCookie());
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  });

  app.get("/api/admin/overview", async (c) => {
    const db = dbOf(c.env);
    const orgs = await db.select().from(organizations);
    const platforms = await db.select().from(orgPlatform);
    const platformByOrg = new Map(platforms.map((row) => [row.organizationId, row]));
    const retainers = await db.select().from(retainerClients);
    const liveRetainers = retainers.filter((row) => row.pipelineStage === "live" || row.status === "live");
    const paying = platforms.filter((row) => row.billingStatus === "active");
    const trialing = platforms.filter((row) => row.billingStatus === "trialing");
    const churned = platforms.filter((row) => row.billingStatus === "churned" || row.billingStatus === "canceled");
    const mrr = paying.reduce((sum, row) => sum + row.mrrCents, 0);
    const retainerMrr = liveRetainers.reduce((sum, row) => sum + row.monthlyGbpCents, 0);
    const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const now = nowIso();
    const trials = [];
    for (const org of orgs) {
      const platform = platformByOrg.get(org.id);
      if (!platform?.trialEndsAt || platform.billingStatus !== "trialing") continue;
      if (platform.trialEndsAt < now || platform.trialEndsAt > week) continue;
      const quotes = await db
        .select({ value: count() })
        .from(documents)
        .where(and(eq(documents.organizationId, org.id), eq(documents.type, "quotation")))
        .get();
      const jobCount = await db.select({ value: count() }).from(jobs).where(eq(jobs.organizationId, org.id)).get();
      trials.push({
        id: org.id,
        name: org.name,
        trialEndsAt: platform.trialEndsAt,
        quotesSent: Number(quotes?.value ?? 0),
        jobs: Number(jobCount?.value ?? 0),
        activated: Number(quotes?.value ?? 0) > 0,
      });
    }
    const planCounts: Record<string, number> = {};
    for (const org of orgs) planCounts[org.plan] = (planCounts[org.plan] ?? 0) + 1;
    const thirty = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const signups = orgs.filter((org) => org.createdAt >= thirty).length;
    const quoteOrgs = await db
      .select({ organizationId: documents.organizationId })
      .from(documents)
      .where(eq(documents.type, "quotation"));
    const activated = new Set(quoteOrgs.map((row) => row.organizationId)).size;
    return c.json({
      mrrCents: mrr,
      retainerMrrCents: retainerMrr,
      paying: paying.length,
      trialing: trialing.length,
      churned: churned.length,
      businesses: orgs.length,
      retainersLive: liveRetainers.length,
      retainerGoal: 100,
      pipeline: {
        lead: retainers.filter((row) => row.pipelineStage === "lead").length,
        call: retainers.filter((row) => row.pipelineStage === "call").length,
        proposal: retainers.filter((row) => row.pipelineStage === "proposal").length,
        won: retainers.filter((row) => row.pipelineStage === "won" || row.pipelineStage === "live").length,
        lost: retainers.filter((row) => row.pipelineStage === "lost").length,
      },
      trialsEnding: trials,
      planCounts,
      signups30d: signups,
      activationRate: orgs.length ? Math.round((activated / orgs.length) * 100) : 0,
    });
  });

  app.get("/api/admin/businesses", async (c) => {
    const db = dbOf(c.env);
    const q = (c.req.query("q") || "").trim().toLowerCase();
    const filter = c.req.query("filter") || "all";
    const orgs = await db.select().from(organizations).orderBy(organizations.name);
    const rows = [];
    for (const org of orgs) {
      const platform = await ensureOrgPlatform(db, org.id);
      const brand = await db.select().from(branding).where(eq(branding.organizationId, org.id)).get();
      const seats = await db.select({ value: count() }).from(memberships).where(eq(memberships.organizationId, org.id)).get();
      const jobCount = await db.select({ value: count() }).from(jobs).where(eq(jobs.organizationId, org.id)).get();
      const storage = await db
        .select({ value: sql<number>`coalesce(sum(${media.bytes}), 0)` })
        .from(media)
        .where(eq(media.organizationId, org.id))
        .get();
      const limits = await resolvePlanLimits(db, org.id);
      const retainer = await db.select().from(retainerClients).where(eq(retainerClients.organizationId, org.id)).get();
      const city = (brand?.address || "").split(",")[0] || "";
      const country = platform.country || (brand?.currency === "USD" ? "US" : brand?.currency === "GBP" ? "UK" : brand?.currency === "KES" ? "KE" : "");
      const item = {
        id: org.id,
        name: org.name,
        city,
        country,
        plan: retainer ? `${limits.planName} + retainer` : limits.planName,
        planId: org.plan,
        seats: `${Number(seats?.value ?? 0)} / ${limits.limits.seats ?? "∞"}`,
        jobs: Number(jobCount?.value ?? 0),
        storageBytes: Number(storage?.value ?? 0),
        lastActiveAt: platform.lastActiveAt,
        status: platform.status,
        billingStatus: platform.billingStatus,
        trialEndsAt: platform.trialEndsAt,
        retainer: Boolean(retainer),
      };
      if (q && !`${item.name} ${item.city}`.toLowerCase().includes(q)) continue;
      if (filter === "suspended" && item.status !== "suspended") continue;
      if (filter === "retainer" && !item.retainer) continue;
      if (filter === "trialing" && item.billingStatus !== "trialing") continue;
      if (["free", "team", "pro", "business"].includes(filter) && item.planId !== filter) continue;
      rows.push(item);
    }
    return c.json({ businesses: rows, total: orgs.length });
  });

  app.get("/api/admin/businesses/:id", async (c) => {
    const db = dbOf(c.env);
    const org = await db.select().from(organizations).where(eq(organizations.id, c.req.param("id"))).get();
    if (!org) return c.json({ error: "Business not found." }, 404);
    const platform = await ensureOrgPlatform(db, org.id);
    const brand = await db.select().from(branding).where(eq(branding.organizationId, org.id)).get();
    const members = await db.select().from(memberships).where(eq(memberships.organizationId, org.id));
    const team = [];
    for (const member of members) {
      const user = await db.select().from(users).where(eq(users.id, member.userId)).get();
      if (user) team.push({ id: user.id, name: user.name, email: user.email, role: member.role });
    }
    const notes = await db.select().from(adminNotes).where(eq(adminNotes.organizationId, org.id)).orderBy(desc(adminNotes.createdAt));
    const snapshot = await usageSnapshot(db, org.id);
    const retainer = await db.select().from(retainerClients).where(eq(retainerClients.organizationId, org.id)).get();
    const tickets = await db.select().from(supportRequests).where(eq(supportRequests.organizationId, org.id)).orderBy(desc(supportRequests.createdAt));
    const audit = (await listAudit(db, 40)).filter((row) => row.targetId === org.id);
    const quotes = await db
      .select({ value: count() })
      .from(documents)
      .where(and(eq(documents.organizationId, org.id), eq(documents.type, "quotation")))
      .get();
    return c.json({
      business: {
        id: org.id,
        name: org.name,
        plan: org.plan,
        createdAt: org.createdAt,
        address: brand?.address || "",
        currency: brand?.currency || platform.currency,
        country: platform.country,
      },
      platform,
      team,
      notes,
      usage: snapshot,
      retainer,
      tickets,
      audit,
      activation: {
        firstQuote: Number(quotes?.value ?? 0) > 0,
        quotes: Number(quotes?.value ?? 0),
      },
    });
  });

  app.post("/api/admin/businesses/:id/notes", async (c) => {
    const body = z.object({ body: z.string().min(2) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Write a note." }, 400);
    const db = dbOf(c.env);
    const row = {
      id: newId("note"),
      organizationId: c.req.param("id"),
      body: body.data.body.trim(),
      createdBy: c.get("userId"),
      createdAt: nowIso(),
    };
    await db.insert(adminNotes).values(row);
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "note_added",
      targetType: "organization",
      targetId: row.organizationId,
      reason: "Internal note",
      after: { body: row.body },
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json(row, 201);
  });

  async function mutateBusiness(
    c: { env: AuthEnv; req: { raw: Request; param: (key: string) => string; header: (key: string) => string | undefined }; get: (key: "userId") => string; json: (body: unknown, status?: number) => Response },
    action: string,
    reason: string,
    apply: (db: ReturnType<typeof dbOf>, org: typeof organizations.$inferSelect) => Promise<{ before: unknown; after: unknown }>,
  ) {
    if (!reason.trim()) return c.json({ error: "A reason is required." }, 400);
    const db = dbOf(c.env);
    const org = await db.select().from(organizations).where(eq(organizations.id, c.req.param("id"))).get();
    if (!org) return c.json({ error: "Business not found." }, 404);
    const result = await apply(db, org);
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action,
      targetType: "organization",
      targetId: org.id,
      targetLabel: org.name,
      reason,
      before: result.before,
      after: result.after,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ ok: true });
  }

  app.post("/api/admin/businesses/:id/suspend", async (c) => {
    const body = z.object({ reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    return mutateBusiness(c, "business_suspended", body.data.reason, async (db, org) => {
      const before = await ensureOrgPlatform(db, org.id);
      await db.update(orgPlatform).set({ status: "suspended", suspendedReason: body.data.reason, updatedAt: nowIso() }).where(eq(orgPlatform.organizationId, org.id));
      return { before, after: { status: "suspended", reason: body.data.reason } };
    });
  });

  app.post("/api/admin/businesses/:id/unsuspend", async (c) => {
    const body = z.object({ reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    return mutateBusiness(c, "business_unsuspended", body.data.reason, async (db, org) => {
      const before = await ensureOrgPlatform(db, org.id);
      await db.update(orgPlatform).set({ status: "active", suspendedReason: "", updatedAt: nowIso() }).where(eq(orgPlatform.organizationId, org.id));
      return { before, after: { status: "active" } };
    });
  });

  app.post("/api/admin/businesses/:id/plan", async (c) => {
    const body = z.object({ planId: z.string(), reason: z.string().min(3), extraSeats: z.number().int().nonnegative().optional() }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Plan and reason are required." }, 400);
    return mutateBusiness(c, "plan_changed", body.data.reason, async (db, org) => {
      const catalog = await db.select().from(planCatalog).where(eq(planCatalog.id, body.data.planId)).get();
      if (!catalog || catalog.kind !== "app") throw new Error("Unknown plan");
      const before = { plan: org.plan, extraSeats: org.extraSeats };
      const seats = typeof catalog.limitsJson === "string" ? (JSON.parse(catalog.limitsJson) as { seats?: number }).seats ?? org.seatLimit : org.seatLimit;
      await db.update(organizations).set({ plan: catalog.id, seatLimit: seats, extraSeats: body.data.extraSeats ?? org.extraSeats }).where(eq(organizations.id, org.id));
      await ensureOrgPlatform(db, org.id);
      await db.update(orgPlatform).set({ extraSeats: body.data.extraSeats ?? org.extraSeats, updatedAt: nowIso() }).where(eq(orgPlatform.organizationId, org.id));
      return { before, after: { plan: catalog.id, extraSeats: body.data.extraSeats ?? org.extraSeats } };
    });
  });

  app.post("/api/admin/businesses/:id/trial", async (c) => {
    const body = z.object({ days: z.number().int().min(1).max(90), reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Days and reason are required." }, 400);
    return mutateBusiness(c, "trial_extended", body.data.reason, async (db, org) => {
      const before = await ensureOrgPlatform(db, org.id);
      const base = before.trialEndsAt && before.trialEndsAt > nowIso() ? new Date(before.trialEndsAt) : new Date();
      const trialEndsAt = new Date(base.getTime() + body.data.days * 24 * 60 * 60 * 1000).toISOString();
      await db.update(orgPlatform).set({ trialEndsAt, billingStatus: "trialing", updatedAt: nowIso() }).where(eq(orgPlatform.organizationId, org.id));
      return { before, after: { trialEndsAt } };
    });
  });

  app.post("/api/admin/businesses/:id/limits", async (c) => {
    const body = z.object({ limits: z.record(z.string(), z.union([z.number(), z.null(), z.boolean()])), reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Limits and reason are required." }, 400);
    return mutateBusiness(c, "limit_override", body.data.reason, async (db, org) => {
      const before = await db.select().from(orgLimitOverrides).where(eq(orgLimitOverrides.organizationId, org.id)).get();
      const stamp = nowIso();
      if (before) {
        await db.update(orgLimitOverrides).set({ limitsJson: JSON.stringify(body.data.limits), updatedAt: stamp, updatedBy: c.get("userId") }).where(eq(orgLimitOverrides.organizationId, org.id));
      } else {
        await db.insert(orgLimitOverrides).values({ organizationId: org.id, limitsJson: JSON.stringify(body.data.limits), updatedAt: stamp, updatedBy: c.get("userId") });
      }
      return { before, after: body.data.limits };
    });
  });

  app.post("/api/admin/businesses/:id/billing", async (c) => {
    const body = z
      .object({
        planId: z.string(),
        status: z.string(),
        mrrCents: z.number().int().nonnegative(),
        currency: z.string().default("GBP"),
        trialEndsAt: z.string().nullable().optional(),
        reason: z.string().min(3),
      })
      .safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Billing fields and a reason are required." }, 400);
    return mutateBusiness(c, "billing_manual", body.data.reason, async (db, org) => {
      const before = await ensureOrgPlatform(db, org.id);
      await applyManualSubscription(db, { ...body.data, organizationId: org.id });
      return { before, after: body.data };
    });
  });

  app.post("/api/admin/businesses/:id/force-signout", async (c) => {
    const body = z.object({ reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    return mutateBusiness(c, "force_signout", body.data.reason, async (db, org) => {
      const members = await db.select().from(memberships).where(eq(memberships.organizationId, org.id));
      for (const member of members) {
        await db.delete(authSessions).where(eq(authSessions.userId, member.userId));
      }
      return { before: { members: members.length }, after: { signedOut: members.length } };
    });
  });

  app.post("/api/admin/businesses/:id/view-as", async (c) => {
    const body = z.object({ reason: z.string().min(3), consent: z.boolean() }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    if (!body.data.consent) return c.json({ error: "Confirm the owner agreed to support access." }, 400);
    const db = dbOf(c.env);
    const org = await db.select().from(organizations).where(eq(organizations.id, c.req.param("id"))).get();
    if (!org) return c.json({ error: "Business not found." }, 404);
    const flag = await db.select().from(featureFlags).where(eq(featureFlags.key, "admin_view_as")).get();
    if (flag && !flag.enabled) return c.json({ error: "View-as is turned off." }, 403);
    const id = newId("vas");
    const startedAt = nowIso();
    const endsAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await db.insert(viewAsSessions).values({
      id,
      actorUserId: c.get("userId"),
      organizationId: org.id,
      reason: body.data.reason,
      consent: true,
      startedAt,
      endsAt,
      endedAt: null,
    });
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "view_as_started",
      targetType: "organization",
      targetId: org.id,
      targetLabel: org.name,
      reason: body.data.reason,
      after: { endsAt, readOnly: true },
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    c.header("Set-Cookie", viewAsCookie(id, 30 * 60));
    return c.json({ ok: true, organizationId: org.id, name: org.name, endsAt, readOnly: true });
  });

  app.post("/api/admin/view-as/end", async (c) => {
    const db = dbOf(c.env);
    const open = await db
      .select()
      .from(viewAsSessions)
      .where(and(eq(viewAsSessions.actorUserId, c.get("userId")), sql`${viewAsSessions.endedAt} is null`))
      .get();
    if (open) {
      await db.update(viewAsSessions).set({ endedAt: nowIso() }).where(eq(viewAsSessions.id, open.id));
      const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
      const org = await db.select().from(organizations).where(eq(organizations.id, open.organizationId)).get();
      await appendAudit(db, {
        actorUserId: actor?.id,
        actorEmail: actor?.email,
        action: "view_as_ended",
        targetType: "organization",
        targetId: open.organizationId,
        targetLabel: org?.name || "",
        reason: "Read-only session ended",
        ip: clientIp(c.req.raw),
        userAgent: c.req.header("User-Agent") || "",
      });
    }
    c.header("Set-Cookie", clearViewAsCookie());
    return c.json({ ok: true });
  });

  app.get("/api/admin/view-as", async (c) => {
    const db = dbOf(c.env);
    const open = await db
      .select()
      .from(viewAsSessions)
      .where(and(eq(viewAsSessions.actorUserId, c.get("userId")), sql`${viewAsSessions.endedAt} is null`))
      .get();
    if (!open || open.endsAt <= nowIso()) return c.json({ active: false });
    const org = await db.select().from(organizations).where(eq(organizations.id, open.organizationId)).get();
    return c.json({ active: true, organizationId: open.organizationId, name: org?.name || "", reason: open.reason, startedAt: open.startedAt, endsAt: open.endsAt, readOnly: true });
  });

  app.get("/api/admin/retainers", async (c) => {
    const db = dbOf(c.env);
    const rows = await db.select().from(retainerClients).orderBy(desc(retainerClients.updatedAt));
    const catalog = await db.select().from(planCatalog);
    const items = rows.map((row) => {
      const plan = catalog.find((item) => item.id === `retainer_${row.tier}`);
      const start = plan?.buyoutStartGbpCents ?? 0;
      return {
        ...row,
        remainingBuyoutCents: remainingBuyoutCents(start, row.monthsSubscribed),
        buyoutStartGbpCents: start,
      };
    });
    return c.json({ retainers: items, live: items.filter((row) => row.pipelineStage === "live").length, goal: 100 });
  });

  app.post("/api/admin/retainers", async (c) => {
    const body = z
      .object({
        businessName: z.string().min(2),
        contactName: z.string().optional().default(""),
        email: z.string().optional().default(""),
        phone: z.string().optional().default(""),
        tier: z.enum(["starter", "core", "growth"]).default("starter"),
        foundingRate: z.boolean().optional().default(false),
        source: z.string().optional().default(""),
        organizationId: z.string().nullable().optional(),
        notes: z.string().optional().default(""),
      })
      .safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Business name is required." }, 400);
    const db = dbOf(c.env);
    const plan = await db.select().from(planCatalog).where(eq(planCatalog.id, `retainer_${body.data.tier}`)).get();
    const monthly = body.data.foundingRate && plan?.foundingGbpCents ? plan.foundingGbpCents : plan?.priceGbpCents ?? 0;
    const stamp = nowIso();
    const row = {
      id: newId("ret"),
      organizationId: body.data.organizationId ?? null,
      businessName: body.data.businessName,
      contactName: body.data.contactName,
      email: body.data.email,
      phone: body.data.phone,
      tier: body.data.tier,
      foundingRate: body.data.foundingRate,
      monthsSubscribed: 0,
      startedAt: null,
      status: "lead",
      pipelineStage: "lead",
      source: body.data.source,
      notes: body.data.notes,
      monthlyGbpCents: monthly,
      nextInvoiceAt: null,
      paystackCustomerCode: "",
      createdAt: stamp,
      updatedAt: stamp,
    };
    await db.insert(retainerClients).values(row);
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "retainer_lead_added",
      targetType: "retainer",
      targetId: row.id,
      targetLabel: row.businessName,
      reason: "Pipeline lead",
      after: row,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json(row, 201);
  });

  app.post("/api/admin/retainers/:id/stage", async (c) => {
    const body = z.object({ stage: z.enum(["lead", "call", "proposal", "won", "lost", "onboarding", "live"]), reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Stage and reason are required." }, 400);
    const db = dbOf(c.env);
    const row = await db.select().from(retainerClients).where(eq(retainerClients.id, c.req.param("id"))).get();
    if (!row) return c.json({ error: "Retainer not found." }, 404);
    const startedAt = body.data.stage === "live" && !row.startedAt ? nowIso() : row.startedAt;
    await db
      .update(retainerClients)
      .set({ pipelineStage: body.data.stage, status: body.data.stage, startedAt, updatedAt: nowIso() })
      .where(eq(retainerClients.id, row.id));
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "retainer_stage",
      targetType: "retainer",
      targetId: row.id,
      targetLabel: row.businessName,
      reason: body.data.reason,
      before: { stage: row.pipelineStage },
      after: { stage: body.data.stage },
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ ok: true });
  });

  app.get("/api/admin/retainers/:id", async (c) => {
    const db = dbOf(c.env);
    const row = await db.select().from(retainerClients).where(eq(retainerClients.id, c.req.param("id"))).get();
    if (!row) return c.json({ error: "Retainer not found." }, 404);
    const key = monthKey();
    let deliverables = await db
      .select()
      .from(retainerDeliverables)
      .where(and(eq(retainerDeliverables.retainerId, row.id), eq(retainerDeliverables.monthKey, key)));
    if (!deliverables.length) {
      const stamp = nowIso();
      for (const label of DEFAULT_DELIVERABLES) {
        await db.insert(retainerDeliverables).values({
          id: newId("dlv"),
          retainerId: row.id,
          monthKey: key,
          label,
          done: false,
          updatedAt: stamp,
        });
      }
      deliverables = await db
        .select()
        .from(retainerDeliverables)
        .where(and(eq(retainerDeliverables.retainerId, row.id), eq(retainerDeliverables.monthKey, key)));
    }
    const plan = await db.select().from(planCatalog).where(eq(planCatalog.id, `retainer_${row.tier}`)).get();
    const invoices = await db.select().from(retainerInvoices).where(eq(retainerInvoices.retainerId, row.id)).orderBy(desc(retainerInvoices.issuedAt));
    return c.json({
      retainer: { ...row, remainingBuyoutCents: remainingBuyoutCents(plan?.buyoutStartGbpCents ?? 0, row.monthsSubscribed) },
      deliverables,
      invoices,
    });
  });

  app.post("/api/admin/retainers/:id/deliverables/:deliverableId", async (c) => {
    const body = z.object({ done: z.boolean() }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Invalid deliverable." }, 400);
    await dbOf(c.env)
      .update(retainerDeliverables)
      .set({ done: body.data.done, updatedAt: nowIso() })
      .where(eq(retainerDeliverables.id, c.req.param("deliverableId")));
    return c.json({ ok: true });
  });

  app.post("/api/admin/retainers/:id/invoice", async (c) => {
    const body = z.object({ reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    const db = dbOf(c.env);
    const row = await db.select().from(retainerClients).where(eq(retainerClients.id, c.req.param("id"))).get();
    if (!row) return c.json({ error: "Retainer not found." }, 404);
    const invoice = {
      id: newId("rin"),
      retainerId: row.id,
      amountCents: row.monthlyGbpCents,
      currency: "GBP",
      status: c.env.PAYSTACK_SECRET_KEY ? "pending" : "manual",
      provider: c.env.PAYSTACK_SECRET_KEY ? "paystack" : "manual",
      externalId: "",
      issuedAt: nowIso(),
      paidAt: null,
    };
    await db.insert(retainerInvoices).values(invoice);
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "retainer_invoice",
      targetType: "retainer",
      targetId: row.id,
      targetLabel: row.businessName,
      reason: body.data.reason,
      after: invoice,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ invoice, paystackConfigured: Boolean(c.env.PAYSTACK_SECRET_KEY) });
  });

  app.get("/api/admin/retainers/:id/report", async (c) => {
    const db = dbOf(c.env);
    const row = await db.select().from(retainerClients).where(eq(retainerClients.id, c.req.param("id"))).get();
    if (!row) return c.json({ error: "Retainer not found." }, 404);
    const orgId = row.organizationId;
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    const startIso = start.toISOString();
    let leadCount = 0;
    let quotesApproved = 0;
    let reviews = 0;
    if (orgId) {
      leadCount = Number((await db.select({ value: count() }).from(leads).where(and(eq(leads.organizationId, orgId), gte(leads.createdAt, startIso))).get())?.value ?? 0);
      quotesApproved = Number(
        (
          await db
            .select({ value: count() })
            .from(documents)
            .where(and(eq(documents.organizationId, orgId), eq(documents.type, "quotation"), eq(documents.status, "approved"), gte(documents.updatedAt, startIso)))
            .get()
        )?.value ?? 0,
      );
      reviews = Number((await db.select({ value: count() }).from(jobReviews).where(and(eq(jobReviews.organizationId, orgId), gte(jobReviews.createdAt, startIso))).get())?.value ?? 0);
    }
    const gbpFlag = await db.select().from(featureFlags).where(eq(featureFlags.key, "google_business")).get();
    const googleViews = gbpFlag?.enabled ? "See Google Business" : "n/a";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Monthly value report · ${row.businessName}</title>
      <style>body{font-family:DM Sans,Segoe UI,sans-serif;background:#f6f5f0;color:#1a1c1f;padding:32px} h1{margin:0 0 8px} .card{background:#fff;border:1px solid #e4e0d6;border-radius:16px;padding:16px;margin:12px 0} .mono{font-family:IBM Plex Mono,monospace}</style></head>
      <body><h1>Monthly value report</h1><p>${row.businessName} · ${monthKey()}</p>
      <div class="card"><div>Leads</div><div class="mono">${leadCount}</div></div>
      <div class="card"><div>Quotes approved</div><div class="mono">${quotesApproved}</div></div>
      <div class="card"><div>Reviews</div><div class="mono">${reviews}</div></div>
      <div class="card"><div>Google views</div><div class="mono">${googleViews}</div></div>
      <p>Print this page to save a PDF.</p></body></html>`;
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "retainer_report",
      targetType: "retainer",
      targetId: row.id,
      targetLabel: row.businessName,
      reason: "Monthly value report",
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  });

  app.post("/api/admin/retainers/sync-leads", async (c) => {
    const db = dbOf(c.env);
    const hemprodId = c.env.HEMPROD_ORG_ID || "org_hemprod";
    const hemprodLeads = await db.select().from(leads).where(eq(leads.organizationId, hemprodId));
    let added = 0;
    for (const lead of hemprodLeads) {
      const existing = await db
        .select()
        .from(retainerClients)
        .where(or(eq(retainerClients.email, lead.email || "__none__"), eq(retainerClients.businessName, lead.name || lead.service)))
        .get();
      if (existing) continue;
      const stamp = nowIso();
      await db.insert(retainerClients).values({
        id: newId("ret"),
        organizationId: null,
        businessName: lead.name || lead.service || "Hemprod lead",
        contactName: lead.name,
        email: lead.email,
        phone: lead.phone,
        tier: "starter",
        foundingRate: false,
        monthsSubscribed: 0,
        startedAt: null,
        status: "lead",
        pipelineStage: "lead",
        source: lead.source || lead.utmSource || "hemprod-form",
        notes: lead.message,
        monthlyGbpCents: 24900,
        nextInvoiceAt: null,
        paystackCustomerCode: "",
        createdAt: stamp,
        updatedAt: stamp,
      });
      added += 1;
    }
    return c.json({ ok: true, added, scanned: hemprodLeads.length });
  });

  app.get("/api/admin/health", async (c) => {
    const db = dbOf(c.env);
    const metrics = await readTodayMetrics(db);
    const storage = await db.select({ value: sql<number>`coalesce(sum(${media.bytes}), 0) + coalesce(sum(${media.thumbBytes}), 0)` }).from(media).get();
    let d1Bytes = 0;
    let d1SizeAvailable = false;
    try {
      const page = await c.env.DB.prepare("PRAGMA page_count").first<Record<string, number>>();
      const size = await c.env.DB.prepare("PRAGMA page_size").first<Record<string, number>>();
      const pages = Number(page?.page_count ?? page?.pageCount ?? Object.values(page ?? {})[0] ?? 0);
      const pageSize = Number(size?.page_size ?? size?.pageSize ?? Object.values(size ?? {})[0] ?? 0);
      d1Bytes = pages * pageSize;
      d1SizeAvailable = d1Bytes > 0;
    } catch {
      d1Bytes = 0;
    }
    const deploys = await db.select().from(deployEvents).orderBy(desc(deployEvents.notedAt)).limit(8);
    const requests = metrics?.requests ?? 0;
    const errors = metrics?.errors ?? 0;
    return c.json({
      errorRate: requests ? errors / requests : 0,
      requestsToday: requests,
      errorsToday: errors,
      medianHintMs: metrics?.latencyCount ? Math.round(metrics.latencyMsSum / metrics.latencyCount) : 0,
      d1Bytes,
      d1SizeAvailable,
      r2Bytes: Number(storage?.value ?? 0),
      d1ReadsEstimate: metrics?.d1Reads ?? 0,
      d1WritesEstimate: metrics?.d1Writes ?? 0,
      limits: {
        requests: { used: requests, max: 100_000 },
        d1Reads: { used: metrics?.d1Reads ?? 0, max: 5_000_000 },
        d1Writes: { used: metrics?.d1Writes ?? 0, max: 100_000 },
        d1Size: { used: d1Bytes, max: 500 * 1024 * 1024 },
        r2: { used: Number(storage?.value ?? 0), max: 10 * 1024 * 1024 * 1024 },
      },
      deploys,
      environment: c.env.APP_ENV || c.env.ENVIRONMENT || "production",
    });
  });

  app.get("/api/admin/plans", async (c) => {
    const rows = await dbOf(c.env).select().from(planCatalog).orderBy(planCatalog.sortOrder);
    return c.json({ plans: rows.map((row) => ({ ...row, limits: JSON.parse(row.limitsJson || "{}") })) });
  });

  app.post("/api/admin/plans/:id", async (c) => {
    const body = z
      .object({
        name: z.string().optional(),
        priceGbpCents: z.number().int().optional(),
        priceUsdCents: z.number().int().optional(),
        extraSeatGbpCents: z.number().int().optional(),
        extraSeatUsdCents: z.number().int().optional(),
        foundingGbpCents: z.number().int().nullable().optional(),
        buyoutStartGbpCents: z.number().int().nullable().optional(),
        limits: z.record(z.string(), z.union([z.number(), z.null(), z.boolean()])).optional(),
        active: z.boolean().optional(),
        reason: z.string().min(3),
      })
      .safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    const db = dbOf(c.env);
    const plan = await db.select().from(planCatalog).where(eq(planCatalog.id, c.req.param("id"))).get();
    if (!plan) return c.json({ error: "Plan not found." }, 404);
    const next = {
      name: body.data.name ?? plan.name,
      priceGbpCents: body.data.priceGbpCents ?? plan.priceGbpCents,
      priceUsdCents: body.data.priceUsdCents ?? plan.priceUsdCents,
      extraSeatGbpCents: body.data.extraSeatGbpCents ?? plan.extraSeatGbpCents,
      extraSeatUsdCents: body.data.extraSeatUsdCents ?? plan.extraSeatUsdCents,
      foundingGbpCents: body.data.foundingGbpCents === undefined ? plan.foundingGbpCents : body.data.foundingGbpCents,
      buyoutStartGbpCents: body.data.buyoutStartGbpCents === undefined ? plan.buyoutStartGbpCents : body.data.buyoutStartGbpCents,
      limitsJson: body.data.limits ? JSON.stringify({ ...JSON.parse(plan.limitsJson || "{}"), ...body.data.limits }) : plan.limitsJson,
      active: body.data.active ?? plan.active,
      updatedAt: nowIso(),
    };
    await db.update(planCatalog).set(next).where(eq(planCatalog.id, plan.id));
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "plan_catalog_updated",
      targetType: "plan",
      targetId: plan.id,
      targetLabel: plan.name,
      reason: body.data.reason,
      before: plan,
      after: next,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ ok: true });
  });

  app.get("/api/admin/flags", async (c) => {
    return c.json({ flags: await dbOf(c.env).select().from(featureFlags) });
  });

  app.post("/api/admin/flags/:key", async (c) => {
    const body = z.object({ enabled: z.boolean(), rolloutPercent: z.number().int().min(0).max(100).optional(), organizationId: z.string().optional(), reason: z.string().min(3) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "A reason is required." }, 400);
    const db = dbOf(c.env);
    const flag = await db.select().from(featureFlags).where(eq(featureFlags.key, c.req.param("key"))).get();
    if (!flag) return c.json({ error: "Flag not found." }, 404);
    if (body.data.organizationId) {
      const existing = await db
        .select()
        .from(featureFlagOverrides)
        .where(and(eq(featureFlagOverrides.flagKey, flag.key), eq(featureFlagOverrides.organizationId, body.data.organizationId)))
        .get();
      if (existing) {
        await db
          .update(featureFlagOverrides)
          .set({ enabled: body.data.enabled, updatedAt: nowIso() })
          .where(and(eq(featureFlagOverrides.flagKey, flag.key), eq(featureFlagOverrides.organizationId, body.data.organizationId)));
      } else {
        await db.insert(featureFlagOverrides).values({
          flagKey: flag.key,
          organizationId: body.data.organizationId,
          enabled: body.data.enabled,
          updatedAt: nowIso(),
        });
      }
    } else {
      await db
        .update(featureFlags)
        .set({ enabled: body.data.enabled, rolloutPercent: body.data.rolloutPercent ?? flag.rolloutPercent, updatedAt: nowIso() })
        .where(eq(featureFlags.key, flag.key));
    }
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: body.data.enabled ? "feature_flag_on" : "feature_flag_off",
      targetType: "flag",
      targetId: flag.key,
      targetLabel: flag.label,
      reason: body.data.reason,
      before: flag,
      after: body.data,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ ok: true });
  });

  app.get("/api/admin/announcements", async (c) => {
    return c.json({ announcements: await dbOf(c.env).select().from(announcements).orderBy(desc(announcements.createdAt)) });
  });

  app.post("/api/admin/announcements", async (c) => {
    const body = z
      .object({
        body: z.string().min(3),
        audience: z.string().default("everyone"),
        planIds: z.array(z.string()).optional().default([]),
        countries: z.array(z.string()).optional().default([]),
        reason: z.string().min(3),
      })
      .safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Announcement text and a reason are required." }, 400);
    const db = dbOf(c.env);
    const row = {
      id: newId("ann"),
      body: body.data.body,
      audience: body.data.audience,
      planIdsJson: JSON.stringify(body.data.planIds),
      countriesJson: JSON.stringify(body.data.countries),
      active: true,
      startsAt: nowIso(),
      endsAt: null,
      createdAt: nowIso(),
      createdBy: c.get("userId"),
    };
    await db.insert(announcements).values(row);
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "announcement_published",
      targetType: "announcement",
      targetId: row.id,
      reason: body.data.reason,
      after: row,
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json(row, 201);
  });

  app.get("/api/admin/support", async (c) => {
    const rows = await dbOf(c.env).select().from(supportRequests).orderBy(desc(supportRequests.createdAt));
    return c.json({ tickets: rows });
  });

  app.post("/api/admin/support/:id", async (c) => {
    const body = z.object({ status: z.enum(["open", "waiting", "resolved"]), reason: z.string().optional().default("Support update") }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Invalid status." }, 400);
    const db = dbOf(c.env);
    const ticket = await db.select().from(supportRequests).where(eq(supportRequests.id, c.req.param("id"))).get();
    if (!ticket) return c.json({ error: "Ticket not found." }, 404);
    await db.update(supportRequests).set({ status: body.data.status, updatedAt: nowIso() }).where(eq(supportRequests.id, ticket.id));
    const actor = await db.select().from(users).where(eq(users.id, c.get("userId"))).get();
    await appendAudit(db, {
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      action: "support_updated",
      targetType: "support",
      targetId: ticket.id,
      targetLabel: ticket.subject,
      reason: body.data.reason,
      before: { status: ticket.status },
      after: { status: body.data.status },
      ip: clientIp(c.req.raw),
      userAgent: c.req.header("User-Agent") || "",
    });
    return c.json({ ok: true });
  });

  app.get("/api/admin/audit", async (c) => {
    const rows = await listAudit(dbOf(c.env), 200);
    return c.json({ entries: rows });
  });

  app.post("/api/admin/deploys", async (c) => {
    const body = z.object({ version: z.string().optional().default("") }).safeParse(await c.req.json().catch(() => ({})));
    await dbOf(c.env).insert(deployEvents).values({
      id: newId("dep"),
      environment: c.env.APP_ENV || "production",
      version: body.success ? body.data.version : "",
      notedAt: nowIso(),
    });
    return c.json({ ok: true });
  });
}
