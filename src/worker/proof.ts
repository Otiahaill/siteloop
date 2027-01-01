import { and, asc, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { JobProof, JobReview, JobTask, ProofStatus } from "../shared/types";
import { newId, randomToken } from "./crypto";
import { parseWorkDone } from "./db/map";
import {
  branding,
  jobAssignments,
  jobProofs,
  jobReviewComments,
  jobReviews,
  jobTasks,
  jobs,
  media,
  technicians,
} from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

function nowIso() {
  return new Date().toISOString();
}

export function mediaPublicUrl(row: { id: string; storageKey: string }, reportToken?: string | null) {
  if (row.storageKey.startsWith("demo/")) return `/${row.storageKey}`;
  if (reportToken) return `/api/public/reports/${reportToken}/media/${row.id}`;
  return `/api/media/${row.id}`;
}

export async function ensureProof(db: Db, organizationId: string, jobId: string) {
  const existing = await db
    .select()
    .from(jobProofs)
    .where(and(eq(jobProofs.jobId, jobId), eq(jobProofs.organizationId, organizationId)))
    .get();
  if (existing) return existing;
  const stamp = nowIso();
  await db.insert(jobProofs).values({
    jobId,
    organizationId,
    status: "draft",
    workNotes: "",
    safetyAreaSafe: false,
    safetyToolsAccounted: false,
    updatedAt: stamp,
  });
  return (await db.select().from(jobProofs).where(eq(jobProofs.jobId, jobId)).get())!;
}

export async function loadTasks(db: Db, organizationId: string, jobId: string, reportToken?: string | null): Promise<JobTask[]> {
  const rows = await db
    .select()
    .from(jobTasks)
    .where(and(eq(jobTasks.jobId, jobId), eq(jobTasks.organizationId, organizationId)))
    .orderBy(asc(jobTasks.sortOrder), asc(jobTasks.createdAt));
  const mediaRows = await db
    .select()
    .from(media)
    .where(and(eq(media.jobId, jobId), eq(media.organizationId, organizationId)));
  const byId = new Map(mediaRows.map((row) => [row.id, row]));
  return rows.map((row) => {
    const before = row.beforeMediaId ? byId.get(row.beforeMediaId) : undefined;
    const after = row.afterMediaId ? byId.get(row.afterMediaId) : undefined;
    return {
      id: row.id,
      organizationId: row.organizationId,
      jobId: row.jobId,
      name: row.name,
      done: Boolean(row.done),
      workDone: parseWorkDone(row.workDone),
      notes: row.notes,
      sortOrder: row.sortOrder,
      beforeMediaId: row.beforeMediaId,
      afterMediaId: row.afterMediaId,
      beforeUrl: before ? mediaPublicUrl(before, reportToken) : null,
      afterUrl: after ? mediaPublicUrl(after, reportToken) : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

export function mapProof(row: typeof jobProofs.$inferSelect): JobProof {
  return {
    jobId: row.jobId,
    organizationId: row.organizationId,
    status: row.status as ProofStatus,
    workNotes: row.workNotes,
    safetyAreaSafe: Boolean(row.safetyAreaSafe),
    safetyToolsAccounted: Boolean(row.safetyToolsAccounted),
    submittedAt: row.submittedAt,
    submittedBy: row.submittedBy,
    approvedAt: row.approvedAt,
    approvedBy: row.approvedBy,
    completedOn: row.completedOn,
    reportToken: row.reportToken,
    reportUrl: row.reportToken ? `/r/${row.reportToken}` : null,
    updatedAt: row.updatedAt,
  };
}

export async function loadReviews(db: Db, organizationId: string, jobId: string): Promise<JobReview[]> {
  const rows = await db
    .select()
    .from(jobReviews)
    .where(and(eq(jobReviews.jobId, jobId), eq(jobReviews.organizationId, organizationId)))
    .orderBy(desc(jobReviews.createdAt));
  const reviews: JobReview[] = [];
  for (const row of rows) {
    const comments = await db
      .select()
      .from(jobReviewComments)
      .where(and(eq(jobReviewComments.reviewId, row.id), eq(jobReviewComments.organizationId, organizationId)));
    reviews.push({
      id: row.id,
      organizationId: row.organizationId,
      jobId: row.jobId,
      rating: row.rating,
      body: row.body,
      sentToGoogle: Boolean(row.sentToGoogle),
      createdAt: row.createdAt,
      comments: comments.map((comment) => ({
        id: comment.id,
        taskId: comment.taskId,
        taskName: comment.taskName,
        comment: comment.comment,
      })),
    });
  }
  return reviews;
}

export async function technicianIdForUser(db: Db, organizationId: string, userId: string) {
  const tech = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.organizationId, organizationId), eq(technicians.userId, userId)))
    .get();
  return tech?.id ?? null;
}

export async function technicianAssigned(db: Db, organizationId: string, jobId: string, technicianId: string) {
  const row = await db
    .select()
    .from(jobAssignments)
    .where(
      and(
        eq(jobAssignments.organizationId, organizationId),
        eq(jobAssignments.jobId, jobId),
        eq(jobAssignments.technicianId, technicianId),
      ),
    )
    .get();
  return Boolean(row);
}

export async function assignedJobIds(db: Db, organizationId: string, technicianId: string) {
  const rows = await db
    .select()
    .from(jobAssignments)
    .where(and(eq(jobAssignments.organizationId, organizationId), eq(jobAssignments.technicianId, technicianId)));
  return rows.map((row) => row.jobId);
}

export async function approveProof(db: Db, organizationId: string, jobId: string, userId: string) {
  const proof = await ensureProof(db, organizationId, jobId);
  const stamp = nowIso();
  const token = proof.reportToken || randomToken();
  const completedOn = proof.completedOn || stamp.slice(0, 10);
  await db
    .update(jobProofs)
    .set({
      status: "approved",
      approvedAt: stamp,
      approvedBy: userId,
      completedOn,
      reportToken: token,
      updatedAt: stamp,
    })
    .where(and(eq(jobProofs.jobId, jobId), eq(jobProofs.organizationId, organizationId)));
  await db
    .update(jobs)
    .set({ status: "completed", updatedAt: stamp })
    .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organizationId)));
  return (await db.select().from(jobProofs).where(eq(jobProofs.jobId, jobId)).get())!;
}

export async function publicReportPayload(db: Db, token: string) {
  const proof = await db.select().from(jobProofs).where(eq(jobProofs.reportToken, token)).get();
  if (!proof || proof.status !== "approved") return null;
  const job = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, proof.jobId), eq(jobs.organizationId, proof.organizationId)))
    .get();
  if (!job) return null;
  const brand = await db.select().from(branding).where(eq(branding.organizationId, proof.organizationId)).get();
  const tasks = await loadTasks(db, proof.organizationId, proof.jobId, token);
  const reviews = await loadReviews(db, proof.organizationId, proof.jobId);
  return {
    token,
    business: brand?.companyName || "Site Loop",
    phone: brand?.phone || "",
    googleReviewUrl: brand?.googleReviewUrl || "",
    logoUrl: brand?.logoKey || brand?.logoDataUrl ? `/api/public/reports/${token}/logo` : null,
    title: job.title,
    ref: job.code,
    date: proof.completedOn || proof.approvedAt?.slice(0, 10) || job.updatedAt.slice(0, 10),
    workNotes: proof.workNotes,
    tasks,
    alreadyReviewed: reviews.length > 0,
  };
}

export { newId };
