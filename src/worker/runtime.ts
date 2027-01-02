import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { announcements, branding, featureFlagOverrides, featureFlags, orgPlatform, organizations } from "./db/schema";
import { usageSnapshot } from "./limits";

type Db = DrizzleD1Database<Record<string, never>>;

function hashPercent(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash % 100;
}

export async function runtimePayload(db: Db, organizationId: string) {
  const org = await db.select().from(organizations).where(eq(organizations.id, organizationId)).get();
  const platform = await db.select().from(orgPlatform).where(eq(orgPlatform.organizationId, organizationId)).get();
  const flags = await db.select().from(featureFlags);
  const overrides = await db.select().from(featureFlagOverrides).where(eq(featureFlagOverrides.organizationId, organizationId));
  const overrideMap = new Map(overrides.map((row) => [row.flagKey, row.enabled]));
  const resolved: Record<string, boolean> = {};
  for (const flag of flags) {
    if (overrideMap.has(flag.key)) {
      resolved[flag.key] = Boolean(overrideMap.get(flag.key));
      continue;
    }
    if (!flag.enabled) {
      resolved[flag.key] = false;
      continue;
    }
    resolved[flag.key] = hashPercent(`${flag.key}:${organizationId}`) < flag.rolloutPercent;
  }

  const now = new Date().toISOString();
  const rows = await db.select().from(announcements).where(eq(announcements.active, true));
  const planId = org?.plan || "team";
  const brand = await db.select().from(branding).where(eq(branding.organizationId, organizationId)).get();
  const country = brand?.country || platform?.country || "";
  const billing = platform?.billingStatus || "";
  const announcement = rows.find((row) => {
    if (row.startsAt && row.startsAt > now) return false;
    if (row.endsAt && row.endsAt < now) return false;
    let plans: string[] = [];
    let countries: string[] = [];
    try {
      plans = JSON.parse(row.planIdsJson) as string[];
    } catch {
      plans = [];
    }
    try {
      countries = JSON.parse(row.countriesJson) as string[];
    } catch {
      countries = [];
    }
    if (countries.length && country && !countries.includes(country)) return false;
    if (row.audience === "everyone") return true;
    if (row.audience === "trialing") return billing === "trialing";
    if (row.audience === "paying") return billing === "active";
    if (row.audience === "retainers") return false;
    if (plans.length) return plans.includes(planId);
    return row.audience === planId;
  });

  const snapshot = await usageSnapshot(db, organizationId);
  return {
    flags: resolved,
    announcement: announcement ? { id: announcement.id, body: announcement.body } : null,
    plan: { id: snapshot.planId, name: snapshot.planName, limits: snapshot.limits, usage: snapshot.usage },
    suspended: platform?.status === "suspended",
    suspendedReason: platform?.suspendedReason || "",
  };
}

export async function flagEnabled(db: Db, organizationId: string, key: string) {
  const payload = await runtimePayload(db, organizationId);
  return Boolean(payload.flags[key]);
}

export { and };
