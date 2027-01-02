import { and, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { newId } from "./crypto";
import {
  clients,
  googleBusinessConnections,
  jobAssignments,
  jobProofs,
  jobReviews,
  jobs,
  reviewRequests,
  technicians,
} from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export type ReviewsEnv = {
  GOOGLE_BUSINESS_REVIEWS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GBP_TOKEN_SECRET?: string;
  BETTER_AUTH_URL?: string;
};

export function googleBusinessEnabled(env: ReviewsEnv) {
  return env.GOOGLE_BUSINESS_REVIEWS === "true" || env.GOOGLE_BUSINESS_REVIEWS === "1";
}

export function googleBusinessReady(env: ReviewsEnv) {
  return googleBusinessEnabled(env) && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GBP_TOKEN_SECRET);
}

async function cryptoKey(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(secret: string, value: string) {
  if (!value) return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await cryptoKey(secret);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value)));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return btoa(String.fromCharCode(...packed));
}

export async function decryptSecret(secret: string, packed: string) {
  if (!packed) return "";
  const bytes = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0));
  const iv = bytes.slice(0, 12);
  const cipher = bytes.slice(12);
  const key = await cryptoKey(secret);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

export async function listWorkspaceReviews(
  db: Db,
  organizationId: string,
  filters: { rating?: number; technicianId?: string; from?: string; to?: string; source?: string },
) {
  const rows = await db.select().from(jobReviews).where(eq(jobReviews.organizationId, organizationId)).orderBy(desc(jobReviews.createdAt));
  const items = [];
  for (const row of rows) {
    const job = await db.select().from(jobs).where(and(eq(jobs.id, row.jobId), eq(jobs.organizationId, organizationId))).get();
    const assignments = await db
      .select()
      .from(jobAssignments)
      .where(and(eq(jobAssignments.jobId, row.jobId), eq(jobAssignments.organizationId, organizationId)));
    const techs = [];
    for (const assignment of assignments) {
      const tech = await db.select().from(technicians).where(eq(technicians.id, assignment.technicianId)).get();
      if (tech) techs.push({ id: tech.id, name: tech.name });
    }
    const source = row.sentToGoogle ? "google" : "siteloop";
    if (filters.rating && row.rating !== filters.rating) continue;
    if (filters.source && source !== filters.source) continue;
    if (filters.from && row.createdAt < filters.from) continue;
    if (filters.to && row.createdAt > `${filters.to}T23:59:59.999Z`) continue;
    if (filters.technicianId && !techs.some((tech) => tech.id === filters.technicianId)) continue;
    items.push({
      id: row.id,
      jobId: row.jobId,
      jobCode: job?.code ?? "",
      jobTitle: job?.title ?? "",
      rating: row.rating,
      body: row.body,
      source,
      createdAt: row.createdAt,
      technicians: techs,
    });
  }
  const average = items.length ? items.reduce((sum, item) => sum + item.rating, 0) / items.length : 0;
  const byTech = new Map<string, { id: string; name: string; count: number; total: number }>();
  for (const item of items) {
    for (const tech of item.technicians) {
      const current = byTech.get(tech.id) ?? { id: tech.id, name: tech.name, count: 0, total: 0 };
      current.count += 1;
      current.total += item.rating;
      byTech.set(tech.id, current);
    }
  }
  const reviewedJobs = new Set(rows.map((row) => row.jobId));
  const completed = await db.select().from(jobs).where(eq(jobs.organizationId, organizationId));
  const reminders = [];
  for (const job of completed) {
    if (job.status !== "completed" && job.status !== "paid") continue;
    if (reviewedJobs.has(job.id)) continue;
    const proof = await db.select().from(jobProofs).where(eq(jobProofs.jobId, job.id)).get();
    const client = job.clientId ? await db.select().from(clients).where(eq(clients.id, job.clientId)).get() : null;
    reminders.push({
      jobId: job.id,
      code: job.code,
      title: job.title,
      clientName: client?.companyName ?? "",
      phone: client?.phone ?? "",
      email: client?.email ?? "",
      reportUrl: proof?.reportToken ? `/r/${proof.reportToken}` : null,
    });
  }
  return {
    average: Math.round(average * 10) / 10,
    count: items.length,
    reviews: items,
    technicians: [...byTech.values()].map((tech) => ({
      id: tech.id,
      name: tech.name,
      count: tech.count,
      average: Math.round((tech.total / tech.count) * 10) / 10,
    })),
    reminders,
  };
}

export async function recordReviewRequest(db: Db, organizationId: string, jobId: string, channel: string, userId: string) {
  await db.insert(reviewRequests).values({
    id: newId("rrq"),
    organizationId,
    jobId,
    channel,
    createdBy: userId,
    createdAt: new Date().toISOString(),
  });
}

export async function saveGoogleConnection(
  db: Db,
  organizationId: string,
  values: {
    accountName?: string;
    locationName?: string;
    locationTitle?: string;
    accessTokenEnc?: string;
    refreshTokenEnc?: string;
    tokenExpiresAt?: string;
    connectedBy?: string;
  },
) {
  const existing = await db.select().from(googleBusinessConnections).where(eq(googleBusinessConnections.organizationId, organizationId)).get();
  const stamp = new Date().toISOString();
  if (!existing) {
    await db.insert(googleBusinessConnections).values({
      organizationId,
      accountName: values.accountName ?? "",
      locationName: values.locationName ?? "",
      locationTitle: values.locationTitle ?? "",
      accessTokenEnc: values.accessTokenEnc ?? "",
      refreshTokenEnc: values.refreshTokenEnc ?? "",
      tokenExpiresAt: values.tokenExpiresAt ?? "",
      connectedBy: values.connectedBy ?? "",
      updatedAt: stamp,
    });
    return;
  }
  await db
    .update(googleBusinessConnections)
    .set({ ...values, updatedAt: stamp })
    .where(eq(googleBusinessConnections.organizationId, organizationId));
}
