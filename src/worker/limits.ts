import { and, count, eq, gte, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import {
  DEFAULT_PLAN_LIMITS,
  mergeLimits,
  nextPlanId,
  parseLimits,
  upgradeMessage,
  type LimitKey,
  type PlanLimits,
} from "../shared/plans";
import {
  clients,
  documents,
  forms,
  jobs,
  media,
  memberships,
  branding,
  orgLimitOverrides,
  orgPlatform,
  organizations,
  planCatalog,
  reviewRequests,
} from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export type LimitCheck = {
  ok: boolean;
  warning: boolean;
  used: number;
  limit: number | null;
  planId: string;
  planName: string;
  message: string;
};

function monthStartIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export async function ensureOrgPlatform(db: Db, organizationId: string) {
  const brand = await db.select().from(branding).where(eq(branding.organizationId, organizationId)).get();
  const existing = await db.select().from(orgPlatform).where(eq(orgPlatform.organizationId, organizationId)).get();
  const stamp = new Date().toISOString();
  if (existing) {
    const country = existing.country || brand?.country || "";
    const currency = brand?.currency || existing.currency || "GBP";
    if (country !== existing.country || (brand?.currency && brand.currency !== existing.currency && existing.mrrCents === 0)) {
      await db
        .update(orgPlatform)
        .set({ country, currency, updatedAt: stamp })
        .where(eq(orgPlatform.organizationId, organizationId));
      return (await db.select().from(orgPlatform).where(eq(orgPlatform.organizationId, organizationId)).get())!;
    }
    return existing;
  }
  const trialEnds = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.insert(orgPlatform).values({
    organizationId,
    status: "active",
    billingStatus: "trialing",
    billingProvider: "manual",
    trialEndsAt: trialEnds,
    mrrCents: 0,
    currency: brand?.currency || "GBP",
    country: brand?.country || "",
    extraSeats: 0,
    signupSource: "",
    updatedAt: stamp,
  });
  return (await db.select().from(orgPlatform).where(eq(orgPlatform.organizationId, organizationId)).get())!;
}

export async function resolvePlanLimits(db: Db, organizationId: string) {
  const org = await db.select().from(organizations).where(eq(organizations.id, organizationId)).get();
  const planId = org?.plan || "team";
  const catalog = await db.select().from(planCatalog).where(eq(planCatalog.id, planId)).get();
  const fallback = DEFAULT_PLAN_LIMITS[planId] ?? DEFAULT_PLAN_LIMITS.team;
  const base = parseLimits(catalog?.limitsJson, fallback);
  const overrideRow = await db.select().from(orgLimitOverrides).where(eq(orgLimitOverrides.organizationId, organizationId)).get();
  let override: Partial<PlanLimits> | null = null;
  if (overrideRow?.limitsJson) {
    try {
      override = JSON.parse(overrideRow.limitsJson) as Partial<PlanLimits>;
    } catch {
      override = null;
    }
  }
  const platform = await ensureOrgPlatform(db, organizationId);
  const limits = mergeLimits(base, override);
  const extraSeats = platform.extraSeats || org?.extraSeats || 0;
  if (limits.seats != null) limits.seats += extraSeats;
  return {
    planId,
    planName: catalog?.name || planId,
    limits,
    extraSeats,
    status: platform.status,
    billingStatus: platform.billingStatus,
    trialEndsAt: platform.trialEndsAt,
  };
}

async function usageFor(db: Db, organizationId: string, key: LimitKey, jobId?: string) {
  const start = monthStartIso();
  if (key === "seats") {
    const row = await db.select({ value: count() }).from(memberships).where(eq(memberships.organizationId, organizationId)).get();
    return Number(row?.value ?? 0);
  }
  if (key === "jobsPerMonth") {
    const row = await db
      .select({ value: count() })
      .from(jobs)
      .where(and(eq(jobs.organizationId, organizationId), gte(jobs.createdAt, start)))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "clients") {
    const row = await db.select({ value: count() }).from(clients).where(eq(clients.organizationId, organizationId)).get();
    return Number(row?.value ?? 0);
  }
  if (key === "storageBytes") {
    const row = await db
      .select({ value: sql<number>`coalesce(sum(${media.bytes}), 0) + coalesce(sum(${media.thumbBytes}), 0)` })
      .from(media)
      .where(eq(media.organizationId, organizationId))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "photosPerJob" && jobId) {
    const row = await db
      .select({ value: count() })
      .from(media)
      .where(and(eq(media.organizationId, organizationId), eq(media.jobId, jobId), eq(media.kind, "image")))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "quotesPerMonth") {
    const row = await db
      .select({ value: count() })
      .from(documents)
      .where(and(eq(documents.organizationId, organizationId), eq(documents.type, "quotation"), gte(documents.createdAt, start)))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "invoicesPerMonth") {
    const row = await db
      .select({ value: count() })
      .from(documents)
      .where(and(eq(documents.organizationId, organizationId), eq(documents.type, "invoice"), gte(documents.createdAt, start)))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "forms" || key === "landingPages") {
    const row = await db.select({ value: count() }).from(forms).where(eq(forms.organizationId, organizationId)).get();
    return Number(row?.value ?? 0);
  }
  if (key === "reviewRequestsPerMonth") {
    const row = await db
      .select({ value: count() })
      .from(reviewRequests)
      .where(and(eq(reviewRequests.organizationId, organizationId), gte(reviewRequests.createdAt, start)))
      .get();
    return Number(row?.value ?? 0);
  }
  if (key === "proofLinks") {
    const row = await db
      .select({ value: count() })
      .from(documents)
      .where(and(eq(documents.organizationId, organizationId), sql`${documents.publicToken} is not null`))
      .get();
    return Number(row?.value ?? 0);
  }
  return 0;
}

const LABELS: Record<LimitKey, string> = {
  seats: "seats",
  jobsPerMonth: "jobs this month",
  clients: "client records",
  storageBytes: "photo storage",
  photosPerJob: "photos per job",
  quotesPerMonth: "quote documents this month",
  invoicesPerMonth: "invoice documents this month",
  landingPages: "landing pages",
  forms: "lead forms",
  proofLinks: "proof-of-work links",
  reviewRequestsPerMonth: "review requests this month",
};

export async function checkLimit(db: Db, organizationId: string, key: LimitKey, extra = 1, jobId?: string): Promise<LimitCheck> {
  const resolved = await resolvePlanLimits(db, organizationId);
  const limit = resolved.limits[key];
  const used = await usageFor(db, organizationId, key, jobId);
  if (limit == null) {
    return { ok: true, warning: false, used, limit, planId: resolved.planId, planName: resolved.planName, message: "" };
  }
  const next = used + extra;
  const warning = used / limit >= 0.8;
  if (next > limit) {
    const nextPlan = nextPlanId(resolved.planId);
    return {
      ok: false,
      warning: true,
      used,
      limit,
      planId: resolved.planId,
      planName: resolved.planName,
      message: upgradeMessage(resolved.planName, LABELS[key], nextPlan === "business" ? "Business" : nextPlan === "pro" ? "Pro" : "Team"),
    };
  }
  return {
    ok: true,
    warning,
    used,
    limit,
    planId: resolved.planId,
    planName: resolved.planName,
    message: warning ? `${resolved.planName} is at ${Math.round((used / limit) * 100)}% of its ${LABELS[key]} limit.` : "",
  };
}

export async function usageSnapshot(db: Db, organizationId: string) {
  const resolved = await resolvePlanLimits(db, organizationId);
  const keys: LimitKey[] = [
    "seats",
    "jobsPerMonth",
    "clients",
    "storageBytes",
    "photosPerJob",
    "quotesPerMonth",
    "invoicesPerMonth",
    "landingPages",
    "forms",
    "proofLinks",
    "reviewRequestsPerMonth",
  ];
  const usage: Record<string, { used: number; limit: number | null }> = {};
  for (const key of keys) {
    usage[key] = { used: await usageFor(db, organizationId, key), limit: resolved.limits[key] };
  }
  return { ...resolved, usage };
}
