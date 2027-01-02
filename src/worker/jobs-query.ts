import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { Job } from "../shared/types";
import { mapClient, mapDocument, mapJob, mapTechnician, parseWorkDone } from "./db/map";
import {
  clients,
  documents,
  jobAssignments,
  jobProofs,
  jobReviewComments,
  jobReviews,
  jobTasks,
  jobs,
  media,
  technicians,
} from "./db/schema";
import { mapProof, mediaPublicUrl } from "./proof";
import type { JobReview, JobTask } from "../shared/types";

type Db = DrizzleD1Database<Record<string, never>>;

export const JOBS_PAGE_SIZE = 50;

export type JobsPage = {
  items: Job[];
  nextCursor: string | null;
};

type JobRow = typeof jobs.$inferSelect;

function encodeCursor(row: JobRow) {
  return `${row.updatedAt}|${row.id}`;
}

function decodeCursor(cursor: string | undefined) {
  if (!cursor) return null;
  const split = cursor.lastIndexOf("|");
  if (split <= 0) return null;
  const updatedAt = cursor.slice(0, split);
  const id = cursor.slice(split + 1);
  if (!updatedAt || !id) return null;
  return { updatedAt, id };
}

function emptyProof(organizationId: string, jobId: string) {
  return mapProof({
    jobId,
    organizationId,
    status: "draft",
    workNotes: "",
    safetyAreaSafe: false,
    safetyToolsAccounted: false,
    submittedAt: null,
    submittedBy: null,
    approvedAt: null,
    approvedBy: null,
    completedOn: null,
    reportToken: null,
    updatedAt: "",
  });
}

async function loadIn<T>(ids: string[], loader: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  if (!ids.length) return [];
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    rows.push(...(await loader(ids.slice(i, i + 50))));
  }
  return rows;
}

export async function hydrateJobs(db: Db, organizationId: string, rows: JobRow[]): Promise<Job[]> {
  if (!rows.length) return [];
  const jobIds = rows.map((row) => row.id);
  const clientIds = [...new Set(rows.map((row) => row.clientId).filter((id): id is string => Boolean(id)))];

  const [clientRows, assignmentRows, docRows, proofRows, taskRows, reviewRows, mediaRows] = await Promise.all([
    loadIn(clientIds, (chunk) =>
      db
        .select()
        .from(clients)
        .where(and(eq(clients.organizationId, organizationId), inArray(clients.id, chunk))),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(jobAssignments)
        .where(and(eq(jobAssignments.organizationId, organizationId), inArray(jobAssignments.jobId, chunk))),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(documents)
        .where(and(eq(documents.organizationId, organizationId), inArray(documents.jobId, chunk)))
        .orderBy(desc(documents.updatedAt)),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(jobProofs)
        .where(and(eq(jobProofs.organizationId, organizationId), inArray(jobProofs.jobId, chunk))),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(jobTasks)
        .where(and(eq(jobTasks.organizationId, organizationId), inArray(jobTasks.jobId, chunk))),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(jobReviews)
        .where(and(eq(jobReviews.organizationId, organizationId), inArray(jobReviews.jobId, chunk)))
        .orderBy(desc(jobReviews.createdAt)),
    ),
    loadIn(jobIds, (chunk) =>
      db
        .select()
        .from(media)
        .where(and(eq(media.organizationId, organizationId), inArray(media.jobId, chunk))),
    ),
  ]);

  const techIds = [...new Set(assignmentRows.map((row) => row.technicianId))];
  const reviewIds = reviewRows.map((row) => row.id);
  const [techRows, commentRows] = await Promise.all([
    loadIn(techIds, (chunk) =>
      db
        .select()
        .from(technicians)
        .where(and(eq(technicians.organizationId, organizationId), inArray(technicians.id, chunk))),
    ),
    loadIn(reviewIds, (chunk) =>
      db
        .select()
        .from(jobReviewComments)
        .where(and(eq(jobReviewComments.organizationId, organizationId), inArray(jobReviewComments.reviewId, chunk))),
    ),
  ]);

  const clientsById = new Map(clientRows.map((row) => [row.id, mapClient(row)]));
  const techsById = new Map(techRows.map((row) => [row.id, mapTechnician(row)]));
  const assignmentsByJob = new Map<string, typeof assignmentRows>();
  for (const row of assignmentRows) {
    const list = assignmentsByJob.get(row.jobId) ?? [];
    list.push(row);
    assignmentsByJob.set(row.jobId, list);
  }
  const docsByJob = new Map<string, typeof docRows>();
  for (const row of docRows) {
    if (!row.jobId) continue;
    const list = docsByJob.get(row.jobId) ?? [];
    list.push(row);
    docsByJob.set(row.jobId, list);
  }
  const proofByJob = new Map(proofRows.map((row) => [row.jobId, row]));
  const mediaById = new Map(mediaRows.map((row) => [row.id, row]));
  const tasksByJob = new Map<string, JobTask[]>();
  const sortedTasks = [...taskRows].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  for (const row of sortedTasks) {
    const before = row.beforeMediaId ? mediaById.get(row.beforeMediaId) : undefined;
    const after = row.afterMediaId ? mediaById.get(row.afterMediaId) : undefined;
    const task: JobTask = {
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
      beforeUrl: before ? mediaPublicUrl(before) : null,
      afterUrl: after ? mediaPublicUrl(after) : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    const list = tasksByJob.get(row.jobId) ?? [];
    list.push(task);
    tasksByJob.set(row.jobId, list);
  }
  const commentsByReview = new Map<string, typeof commentRows>();
  for (const row of commentRows) {
    const list = commentsByReview.get(row.reviewId) ?? [];
    list.push(row);
    commentsByReview.set(row.reviewId, list);
  }
  const reviewsByJob = new Map<string, JobReview[]>();
  for (const row of reviewRows) {
    const review: JobReview = {
      id: row.id,
      organizationId: row.organizationId,
      jobId: row.jobId,
      rating: row.rating,
      body: row.body,
      sentToGoogle: Boolean(row.sentToGoogle),
      createdAt: row.createdAt,
      comments: (commentsByReview.get(row.id) ?? []).map((comment) => ({
        id: comment.id,
        taskId: comment.taskId,
        taskName: comment.taskName,
        comment: comment.comment,
      })),
    };
    const list = reviewsByJob.get(row.jobId) ?? [];
    list.push(review);
    reviewsByJob.set(row.jobId, list);
  }

  return rows.map((row) => {
    const client = row.clientId ? (clientsById.get(row.clientId) ?? null) : null;
    const techList = (assignmentsByJob.get(row.id) ?? [])
      .map((assignment) => techsById.get(assignment.technicianId))
      .filter((tech): tech is NonNullable<typeof tech> => Boolean(tech));
    const proof = proofByJob.get(row.id);
    return mapJob(row, {
      client,
      technicians: techList,
      documents: (docsByJob.get(row.id) ?? []).map((doc) => mapDocument(doc)),
      tasks: tasksByJob.get(row.id) ?? [],
      proof: proof ? mapProof(proof) : emptyProof(organizationId, row.id),
      reviews: reviewsByJob.get(row.id) ?? [],
    });
  });
}

export async function listJobsPage(
  db: Db,
  organizationId: string,
  options: { status?: string; q?: string; cursor?: string; limit?: number; jobIds?: string[] },
): Promise<JobsPage> {
  const limit = Math.min(Math.max(options.limit ?? JOBS_PAGE_SIZE, 1), JOBS_PAGE_SIZE);
  const cursor = decodeCursor(options.cursor);
  const filters = [eq(jobs.organizationId, organizationId)];
  if (options.status) filters.push(eq(jobs.status, options.status));
  if (options.q) {
    const needle = `%${options.q}%`;
    filters.push(or(like(jobs.code, needle), like(jobs.title, needle), like(jobs.siteAddress, needle))!);
  }
  if (options.jobIds) {
    if (!options.jobIds.length) return { items: [], nextCursor: null };
    filters.push(inArray(jobs.id, options.jobIds));
  }
  if (cursor) {
    filters.push(
      sql`(${jobs.updatedAt} < ${cursor.updatedAt} OR (${jobs.updatedAt} = ${cursor.updatedAt} AND ${jobs.id} < ${cursor.id}))`,
    );
  }
  const rows = await db
    .select()
    .from(jobs)
    .where(and(...filters))
    .orderBy(desc(jobs.updatedAt), desc(jobs.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const items = await hydrateJobs(db, organizationId, page);
  const nextCursor = rows.length > limit ? encodeCursor(page[page.length - 1]!) : null;
  return { items, nextCursor };
}

export async function hydrateJobById(db: Db, organizationId: string, jobId: string) {
  const row = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organizationId)))
    .get();
  if (!row) return null;
  const [job] = await hydrateJobs(db, organizationId, [row]);
  return job ?? null;
}
