import { eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { platformMetricsDaily } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export async function recordRequestMetric(db: Db, input: { error: boolean; latencyMs: number; d1Reads?: number; d1Writes?: number }) {
  const sample = input.error || Math.random() < 0.1;
  if (!sample) return;
  const day = todayUtc();
  const existing = await db.select().from(platformMetricsDaily).where(eq(platformMetricsDaily.day, day)).get();
  const weight = input.error ? 1 : 10;
  if (!existing) {
    await db.insert(platformMetricsDaily).values({
      day,
      requests: weight,
      errors: input.error ? 1 : 0,
      sampled: 1,
      d1Reads: input.d1Reads ?? 0,
      d1Writes: (input.d1Writes ?? 0) + 1,
      latencyMsSum: input.latencyMs,
      latencyCount: 1,
    });
    return;
  }
  await db
    .update(platformMetricsDaily)
    .set({
      requests: sql`${platformMetricsDaily.requests} + ${weight}`,
      errors: sql`${platformMetricsDaily.errors} + ${input.error ? 1 : 0}`,
      sampled: sql`${platformMetricsDaily.sampled} + 1`,
      d1Reads: sql`${platformMetricsDaily.d1Reads} + ${input.d1Reads ?? 0}`,
      d1Writes: sql`${platformMetricsDaily.d1Writes} + ${(input.d1Writes ?? 0) + 1}`,
      latencyMsSum: sql`${platformMetricsDaily.latencyMsSum} + ${input.latencyMs}`,
      latencyCount: sql`${platformMetricsDaily.latencyCount} + 1`,
    })
    .where(eq(platformMetricsDaily.day, day));
}

export async function readTodayMetrics(db: Db) {
  return db.select().from(platformMetricsDaily).where(eq(platformMetricsDaily.day, todayUtc())).get();
}
