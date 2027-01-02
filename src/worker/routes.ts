import { and, desc, eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { Hono } from "hono";
import { z } from "zod";
import { newId } from "./crypto";
import { mapClient, mapJob, mapMedia, mapTechnician } from "./db/map";
import {
  branding,
  clients,
  invitations,
  invites,
  jobProofs,
  jobReviewComments,
  jobReviews,
  jobTasks,
  jobs,
  media,
  technicians,
} from "./db/schema";
import { createAuth, type AuthEnv } from "./auth";
import { copyAuthCookies } from "./auth-session";
import {
  approveProof,
  assignedJobIds,
  ensureProof,
  loadReviews,
  loadTasks,
  mapProof,
  publicReportPayload,
  technicianAssigned,
  technicianIdForUser,
} from "./proof";
import { hydrateJobs } from "./jobs-query";
import { isOffice, isOwner } from "./roles";
import { storageOf, storedObjectResponse, type StorageEnv } from "./storage";
import {
  exchangeGoogleCode,
  googleAuthUrl,
  googleBusinessStatus,
  listGoogleAccounts,
  listGoogleLocations,
  listGoogleReviews,
  replyToGoogleReview,
  storeGoogleTokens,
} from "./google-business";
import { googleBusinessConnections } from "./db/schema";
import { googleBusinessReady, listWorkspaceReviews, recordReviewRequest, saveGoogleConnection, type ReviewsEnv } from "./reviews";
import {
  DEFAULT_FIELDS,
  alertOwnerOfLead,
  convertLead,
  parseFields,
  proAlertStub,
  publicFormPayload,
  slugifyForm,
  verifyTurnstile,
  type FormsEnv,
} from "./forms";
import { forms, leads, organizations } from "./db/schema";
import {
  decidePublicDocument,
  ensurePublicToken,
  latestApproval,
  markInvoicePaid,
  publicBrandFile,
  publicDocumentPayload,
  startJobFromQuote,
} from "./document-links";
import { mapDocument } from "./db/map";
import { acceptInvite, createInvite, listInvites, listTeam, readInvite, seatUsage } from "./team";

type Db = DrizzleD1Database<Record<string, never>>;

type AppEnv = {
  Bindings: import("./auth").AuthEnv;
  Variables: {
    userId: string;
    organizationId: string;
    role: string;
  };
};

type Helpers = {
  dbOf: (env: AuthEnv & ReviewsEnv & FormsEnv) => Db;
  nowIso: () => string;
};

async function hydrateAssignedJob(db: Db, organizationId: string, jobId: string) {
  const row = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organizationId)))
    .get();
  if (!row) return null;
  const client = row.clientId
    ? await db
        .select()
        .from(clients)
        .where(and(eq(clients.id, row.clientId), eq(clients.organizationId, organizationId)))
        .get()
    : null;
  const proof = await ensureProof(db, organizationId, jobId);
  const tasks = await loadTasks(db, organizationId, jobId);
  return mapJob(row, {
    client: client ? mapClient(client) : null,
    tasks,
    proof: mapProof(proof),
  });
}

export function registerTeamProofRoutes(app: Hono<AppEnv>, helpers: Helpers) {
  const { dbOf, nowIso } = helpers;

  app.get("/api/team", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    return c.json({
      members: await listTeam(db, org),
      invites: await listInvites(db, org),
      seats: await seatUsage(db, org),
      canInviteManagers: isOwner(c.get("role")),
    });
  });

  app.post("/api/team/invites", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const parsed = z
      .object({
        role: z.enum(["manager", "technician"]),
        name: z.string().min(2),
        phone: z.string().optional().default(""),
        email: z.string().optional().default(""),
        trade: z.string().optional().default(""),
        technicianId: z.string().nullable().optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Name and role are required." }, 400);
    const created = await createInvite(dbOf(c.env), {
      organizationId: c.get("organizationId"),
      createdBy: c.get("userId"),
      actorRole: c.get("role"),
      role: parsed.data.role,
      name: parsed.data.name.trim(),
      phone: parsed.data.phone.trim(),
      email: parsed.data.email.trim().toLowerCase(),
      trade: parsed.data.trade.trim(),
      technicianId: parsed.data.technicianId,
    });
    if (!created.ok) return c.json({ error: created.error }, created.status);
    const origin = new URL(c.req.url).origin;
    return c.json(
      {
        ...created.invite,
        inviteUrl: `${origin}/join/${created.invite.token}`,
      },
      201,
    );
  });

  app.delete("/api/team/invites/:id", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const db = dbOf(c.env);
    const invitation = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, c.req.param("id")), eq(invitations.organizationId, c.get("organizationId"))))
      .get();
    if (invitation) {
      await db.update(invitations).set({ status: "canceled" }).where(eq(invitations.id, invitation.id));
      return c.json({ ok: true });
    }
    const row = await db
      .select()
      .from(invites)
      .where(and(eq(invites.id, c.req.param("id")), eq(invites.organizationId, c.get("organizationId"))))
      .get();
    if (!row) return c.json({ error: "Invite not found." }, 404);
    await db.update(invites).set({ revokedAt: nowIso() }).where(eq(invites.id, row.id));
    return c.json({ ok: true });
  });

  app.get("/api/invites/:token", async (c) => {
    const found = await readInvite(dbOf(c.env), c.req.param("token"));
    if (!found.ok) return c.json({ error: found.error }, found.status);
    return c.json(found.invite);
  });

  app.post("/api/invites/:token/accept", async (c) => {
    const parsed = z
      .object({
        password: z.string().min(8),
        email: z.string().email().optional(),
        phone: z.string().optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Set a password of at least 8 characters." }, 400);
    const accepted = await acceptInvite(dbOf(c.env), c.req.param("token"), parsed.data);
    if (!accepted.ok) return c.json({ error: accepted.error }, accepted.status);
    const auth = createAuth(c.env, c.req.raw);
    const signed = await auth.handler(
      new Request(new URL("/api/auth/sign-in/email", c.req.url), {
        method: "POST",
        headers: { "content-type": "application/json", origin: new URL(c.req.url).origin },
        body: JSON.stringify({ email: accepted.email, password: accepted.password }),
      }),
    );
    const headers = new Headers({ "Content-Type": "application/json" });
    copyAuthCookies(signed, headers);
    return new Response(JSON.stringify({ ok: true, role: accepted.role }), { status: 200, headers });
  });

  app.get("/api/field/jobs", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    let jobIds: string[] | null = null;
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId) return c.json([]);
      jobIds = await assignedJobIds(db, org, techId);
    }
    const rows = jobIds
      ? jobIds.length
        ? await db
            .select()
            .from(jobs)
            .where(and(eq(jobs.organizationId, org), inArray(jobs.id, jobIds)))
            .orderBy(desc(jobs.updatedAt))
        : []
      : await db.select().from(jobs).where(eq(jobs.organizationId, org)).orderBy(desc(jobs.updatedAt));
    return c.json(await hydrateJobs(db, org, rows));
  });

  app.get("/api/field/jobs/:id", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, jobId, techId))) return c.json({ error: "Job not found." }, 404);
    }
    const job = await hydrateAssignedJob(db, org, jobId);
    if (!job) return c.json({ error: "Job not found." }, 404);
    const notes = await loadReviews(db, org, jobId);
    return c.json({ ...job, reviews: isOffice(c.get("role")) ? notes : [] });
  });

  app.post("/api/field/jobs/:id/tasks", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, jobId, techId))) return c.json({ error: "Job not found." }, 404);
    } else if (!isOffice(c.get("role"))) {
      return c.json({ error: "Not allowed." }, 403);
    }
    const parsed = z.object({ name: z.string().min(1), workDone: z.array(z.string()).optional() }).safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Task name is required." }, 400);
    const existing = await db.select().from(jobTasks).where(and(eq(jobTasks.jobId, jobId), eq(jobTasks.organizationId, org)));
    if (existing.length >= 10) return c.json({ error: "A job can have at most 10 tasks." }, 400);
    const stamp = nowIso();
    const id = newId("tsk");
    await db.insert(jobTasks).values({
      id,
      organizationId: org,
      jobId,
      name: parsed.data.name.trim(),
      done: false,
      workDone: JSON.stringify(parsed.data.workDone ?? []),
      notes: "",
      sortOrder: existing.length,
      createdAt: stamp,
      updatedAt: stamp,
    });
    await ensureProof(db, org, jobId);
    return c.json(await hydrateAssignedJob(db, org, jobId), 201);
  });

  app.patch("/api/field/tasks/:id", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const task = await db
      .select()
      .from(jobTasks)
      .where(and(eq(jobTasks.id, c.req.param("id")), eq(jobTasks.organizationId, org)))
      .get();
    if (!task) return c.json({ error: "Task not found." }, 404);
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, task.jobId, techId))) return c.json({ error: "Task not found." }, 404);
    }
    const parsed = z
      .object({
        name: z.string().min(1).optional(),
        done: z.boolean().optional(),
        workDone: z.array(z.string()).optional(),
        notes: z.string().optional(),
        beforeMediaId: z.string().nullable().optional(),
        afterMediaId: z.string().nullable().optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Invalid task payload." }, 400);
    await db
      .update(jobTasks)
      .set({
        name: parsed.data.name ?? task.name,
        done: parsed.data.done ?? task.done,
        workDone: parsed.data.workDone ? JSON.stringify(parsed.data.workDone) : task.workDone,
        notes: parsed.data.notes ?? task.notes,
        beforeMediaId: parsed.data.beforeMediaId === undefined ? task.beforeMediaId : parsed.data.beforeMediaId,
        afterMediaId: parsed.data.afterMediaId === undefined ? task.afterMediaId : parsed.data.afterMediaId,
        updatedAt: nowIso(),
      })
      .where(eq(jobTasks.id, task.id));
    return c.json(await hydrateAssignedJob(db, org, task.jobId));
  });

  app.delete("/api/field/tasks/:id", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const task = await db
      .select()
      .from(jobTasks)
      .where(and(eq(jobTasks.id, c.req.param("id")), eq(jobTasks.organizationId, org)))
      .get();
    if (!task) return c.json({ error: "Task not found." }, 404);
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, task.jobId, techId))) return c.json({ error: "Task not found." }, 404);
    }
    await db.delete(jobTasks).where(eq(jobTasks.id, task.id));
    return c.json(await hydrateAssignedJob(db, org, task.jobId));
  });

  app.patch("/api/field/jobs/:id/proof", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, jobId, techId))) return c.json({ error: "Job not found." }, 404);
    } else if (!isOffice(c.get("role"))) {
      return c.json({ error: "Not allowed." }, 403);
    }
    const parsed = z
      .object({
        workNotes: z.string().optional(),
        safetyAreaSafe: z.boolean().optional(),
        safetyToolsAccounted: z.boolean().optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Invalid proof payload." }, 400);
    const proof = await ensureProof(db, org, jobId);
    if (proof.status === "approved" && c.get("role") === "technician") {
      return c.json({ error: "This job proof is already approved." }, 409);
    }
    await db
      .update(jobProofs)
      .set({
        workNotes: parsed.data.workNotes ?? proof.workNotes,
        safetyAreaSafe: parsed.data.safetyAreaSafe ?? proof.safetyAreaSafe,
        safetyToolsAccounted: parsed.data.safetyToolsAccounted ?? proof.safetyToolsAccounted,
        updatedAt: nowIso(),
      })
      .where(eq(jobProofs.jobId, jobId));
    return c.json(await hydrateAssignedJob(db, org, jobId));
  });

  app.post("/api/field/jobs/:id/submit", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, jobId, techId))) return c.json({ error: "Job not found." }, 404);
    } else if (!isOffice(c.get("role"))) {
      return c.json({ error: "Not allowed." }, 403);
    }
    const tasks = await loadTasks(db, org, jobId);
    if (!tasks.length) return c.json({ error: "Add at least one task before submitting." }, 400);
    const proof = await ensureProof(db, org, jobId);
    if (!proof.safetyAreaSafe || !proof.safetyToolsAccounted) {
      return c.json({ error: "Complete the safety checklist before submitting." }, 400);
    }
    const stamp = nowIso();
    await db
      .update(jobProofs)
      .set({ status: "submitted", submittedAt: stamp, submittedBy: c.get("userId"), updatedAt: stamp })
      .where(eq(jobProofs.jobId, jobId));
    await db.update(jobs).set({ status: "in_progress", updatedAt: stamp }).where(and(eq(jobs.id, jobId), eq(jobs.organizationId, org)));
    return c.json(await hydrateAssignedJob(db, org, jobId));
  });

  app.post("/api/jobs/:id/proof/approve", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    const job = await db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.organizationId, org))).get();
    if (!job) return c.json({ error: "Job not found." }, 404);
    const proof = await approveProof(db, org, jobId, c.get("userId"));
    return c.json({ proof: mapProof(proof), reportUrl: proof.reportToken ? `/r/${proof.reportToken}` : null });
  });

  app.get("/api/jobs/:id/reviews", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    return c.json(await loadReviews(dbOf(c.env), c.get("organizationId"), c.req.param("id")));
  });

  app.get("/api/public/reports/:token", async (c) => {
    const payload = await publicReportPayload(dbOf(c.env), c.req.param("token"));
    if (!payload) return c.json({ error: "This report is not available." }, 404);
    return c.json(payload);
  });

  app.get("/api/public/reports/:token/logo", async (c) => {
    const db = dbOf(c.env);
    const proof = await db.select().from(jobProofs).where(eq(jobProofs.reportToken, c.req.param("token"))).get();
    if (!proof || proof.status !== "approved") return c.json({ error: "Not found." }, 404);
    const row = await db.select().from(branding).where(eq(branding.organizationId, proof.organizationId)).get();
    if (!row) return c.json({ error: "Not found." }, 404);
    if (row.logoDataUrl?.startsWith("data:")) {
      const [meta, b64] = row.logoDataUrl.split(",");
      const contentType = meta.slice(5).split(";")[0] || "image/png";
      const binary = atob(b64 ?? "");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Response(bytes, { headers: { "Content-Type": contentType } });
    }
    const storage = storageOf(c.env);
    if (row.logoKey && storage) {
      const object = await storage.get(row.logoKey);
      if (object) return storedObjectResponse(object, "image/png", "public, max-age=60");
    }
    return c.json({ error: "Not found." }, 404);
  });

  app.get("/api/public/reports/:token/media/:id", async (c) => {
    const db = dbOf(c.env);
    const proof = await db.select().from(jobProofs).where(eq(jobProofs.reportToken, c.req.param("token"))).get();
    if (!proof || proof.status !== "approved") return c.json({ error: "Not found." }, 404);
    const row = await db.select().from(media).where(eq(media.id, c.req.param("id"))).get();
    if (!row || row.jobId !== proof.jobId || row.organizationId !== proof.organizationId) return c.json({ error: "Not found." }, 404);
    if (row.storageKey.startsWith("demo/")) {
      return (c.env as unknown as { ASSETS: Fetcher }).ASSETS.fetch(new Request(new URL(`/${row.storageKey}`, c.req.url)));
    }
    if (row.dataUrl?.startsWith("data:")) {
      const [meta, b64] = row.dataUrl.split(",");
      const contentType = meta.slice(5).split(";")[0] || row.mimeType;
      const binary = atob(b64 ?? "");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Response(bytes, { headers: { "Content-Type": contentType } });
    }
    const storage = storageOf(c.env);
    if (!storage) return c.json({ error: "Not found." }, 404);
    const object = await storage.get(row.storageKey);
    if (!object) return c.json({ error: "Not found." }, 404);
    return storedObjectResponse(object, row.mimeType, "private, max-age=60");
  });

  app.post("/api/public/reports/:token/review", async (c) => {
    const db = dbOf(c.env);
    const token = c.req.param("token");
    const proof = await db.select().from(jobProofs).where(eq(jobProofs.reportToken, token)).get();
    if (!proof || proof.status !== "approved") return c.json({ error: "This report is not available." }, 404);
    const parsed = z
      .object({
        rating: z.number().int().min(1).max(5),
        review: z.string().max(500).optional().default(""),
        sentToGoogle: z.boolean().optional().default(false),
        tasks: z
          .array(z.object({ taskId: z.string().optional(), name: z.string().optional(), comment: z.string().max(500).optional() }))
          .optional()
          .default([]),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Choose a star rating first." }, 400);
    const stamp = nowIso();
    const reviewId = newId("rev");
    await db.insert(jobReviews).values({
      id: reviewId,
      organizationId: proof.organizationId,
      jobId: proof.jobId,
      rating: parsed.data.rating,
      body: parsed.data.review.trim(),
      sentToGoogle: parsed.data.sentToGoogle,
      createdAt: stamp,
    });
    for (const task of parsed.data.tasks) {
      const comment = (task.comment ?? "").trim();
      if (!comment) continue;
      await db.insert(jobReviewComments).values({
        id: newId("rvc"),
        organizationId: proof.organizationId,
        reviewId,
        taskId: task.taskId ?? null,
        taskName: task.name ?? "",
        comment,
      });
    }
    return c.json({ ok: true });
  });

  app.post("/api/field/jobs/:id/photos", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const jobId = c.req.param("id");
    if (c.get("role") === "technician") {
      const techId = await technicianIdForUser(db, org, c.get("userId"));
      if (!techId || !(await technicianAssigned(db, org, jobId, techId))) return c.json({ error: "Job not found." }, 404);
    }
    const form = await c.req.formData();
    const file = form.get("file");
    const taskId = String(form.get("taskId") ?? "");
    const slot = String(form.get("slot") ?? "");
    if (!(file instanceof File) || !taskId || !["before", "after"].includes(slot)) {
      return c.json({ error: "Choose a task photo." }, 400);
    }
    const task = await db
      .select()
      .from(jobTasks)
      .where(and(eq(jobTasks.id, taskId), eq(jobTasks.jobId, jobId), eq(jobTasks.organizationId, org)))
      .get();
    if (!task) return c.json({ error: "Task not found." }, 404);
    const mime = (file.type || "image/jpeg").split(";")[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = newId("media");
    let storageKey = `${org}/media/${jobId}/${id}.jpg`;
    let dataUrl: string | null = null;
    let stored = false;
    try {
      const storage = storageOf(c.env);
      if (storage) {
        await storage.put(storageKey, bytes, { contentType: mime });
        stored = true;
      }
    } catch {
      stored = false;
    }
    if (!stored) {
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      dataUrl = `data:${mime};base64,${btoa(binary)}`;
      storageKey = `inline/${id}`;
    }
    await db.insert(media).values({
      id,
      organizationId: org,
      jobId,
      kind: "image",
      storageKey,
      mimeType: mime,
      bytes: file.size,
      taskId,
      slot,
      dataUrl,
      createdAt: nowIso(),
      createdBy: c.get("userId"),
    });
    await db
      .update(jobTasks)
      .set(slot === "before" ? { beforeMediaId: id, updatedAt: nowIso() } : { afterMediaId: id, updatedAt: nowIso() })
      .where(eq(jobTasks.id, task.id));
    return c.json({ media: mapMedia({ id, organizationId: org, jobId, kind: "image", storageKey, mimeType: mime, bytes: file.size, createdAt: nowIso(), createdBy: c.get("userId"), taskId, slot }), job: await hydrateAssignedJob(db, org, jobId) });
  });

  app.get("/api/field/me", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const techId = await technicianIdForUser(db, org, c.get("userId"));
    const tech = techId
      ? await db.select().from(technicians).where(and(eq(technicians.id, techId), eq(technicians.organizationId, org))).get()
      : null;
    return c.json({ technician: tech ? mapTechnician(tech) : null });
  });

  app.patch("/api/field/me", async (c) => {
    const db = dbOf(c.env);
    const org = c.get("organizationId");
    const techId = await technicianIdForUser(db, org, c.get("userId"));
    if (!techId) return c.json({ error: "Technician profile not found." }, 404);
    const body = z.object({ phone: z.string().min(9) }).safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "Enter a full phone number." }, 400);
    await db
      .update(technicians)
      .set({ phone: body.data.phone.trim(), updatedAt: nowIso() })
      .where(and(eq(technicians.id, techId), eq(technicians.organizationId, org)));
    const tech = await db.select().from(technicians).where(eq(technicians.id, techId)).get();
    return c.json({ technician: tech ? mapTechnician(tech) : null });
  });

  app.get("/api/reviews", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const url = new URL(c.req.url);
    const rating = Number(url.searchParams.get("rating") || "");
    const payload = await listWorkspaceReviews(dbOf(c.env), c.get("organizationId"), {
      rating: rating >= 1 && rating <= 5 ? rating : undefined,
      technicianId: url.searchParams.get("technicianId") || undefined,
      from: url.searchParams.get("from") || undefined,
      to: url.searchParams.get("to") || undefined,
      source: url.searchParams.get("source") || undefined,
    });
    const connection = await dbOf(c.env)
      .select()
      .from(googleBusinessConnections)
      .where(eq(googleBusinessConnections.organizationId, c.get("organizationId")))
      .get();
    return c.json({
      ...payload,
      google: {
        ...googleBusinessStatus(c.env),
        connected: Boolean(connection?.refreshTokenEnc || connection?.accessTokenEnc),
        accountName: connection?.accountName ?? "",
        locationName: connection?.locationName ?? "",
        locationTitle: connection?.locationTitle ?? "",
      },
    });
  });

  app.post("/api/reviews/requests", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const parsed = z.object({ jobId: z.string(), channel: z.enum(["whatsapp", "sms", "email", "copy"]) }).safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Choose a job and a share channel." }, 400);
    const { checkLimit } = await import("./limits");
    const reviewLimit = await checkLimit(dbOf(c.env), c.get("organizationId"), "reviewRequestsPerMonth");
    if (!reviewLimit.ok) return c.json({ error: reviewLimit.message, upgrade: true, limit: reviewLimit }, 402);
    await recordReviewRequest(dbOf(c.env), c.get("organizationId"), parsed.data.jobId, parsed.data.channel, c.get("userId"));
    return c.json({ ok: true });
  });

  app.get("/api/reviews/google/connect", async (c) => {
    if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can connect Google." }, 403);
    if (!googleBusinessReady(c.env)) return c.json({ error: "Connect Google (coming soon)", enabled: false }, 409);
    const origin = new URL(c.req.url).origin;
    return c.redirect(googleAuthUrl(c.env, origin, c.get("organizationId")));
  });

  app.get("/api/reviews/google/callback", async (c) => {
    if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can connect Google." }, 403);
    if (!googleBusinessReady(c.env)) return c.redirect("/reviews");
    const code = c.req.query("code");
    const state = c.req.query("state");
    if (!code || state !== c.get("organizationId")) return c.redirect("/reviews?google=error");
    try {
      const tokens = await exchangeGoogleCode(c.env, new URL(c.req.url).origin, code);
      await storeGoogleTokens(dbOf(c.env), c.env, c.get("organizationId"), c.get("userId"), tokens);
      return c.redirect("/reviews?google=connected");
    } catch {
      return c.redirect("/reviews?google=error");
    }
  });

  app.get("/api/reviews/google/accounts", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    if (!googleBusinessReady(c.env)) return c.json({ accounts: [], locations: [] });
    const accounts = await listGoogleAccounts(dbOf(c.env), c.env, c.get("organizationId"));
    const account = c.req.query("account") || accounts[0]?.name || "";
    const locations = account ? await listGoogleLocations(dbOf(c.env), c.env, c.get("organizationId"), account) : [];
    return c.json({ accounts, locations });
  });

  app.post("/api/reviews/google/location", async (c) => {
    if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can choose the Google location." }, 403);
    const parsed = z
      .object({ accountName: z.string(), locationName: z.string(), locationTitle: z.string().optional().default("") })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Choose an account and a location." }, 400);
    await saveGoogleConnection(dbOf(c.env), c.get("organizationId"), parsed.data);
    return c.json({ ok: true });
  });

  app.get("/api/reviews/google", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    if (!googleBusinessReady(c.env)) return c.json({ source: "disabled", reviews: [] });
    return c.json(await listGoogleReviews(dbOf(c.env), c.env, c.get("organizationId")));
  });

  app.post("/api/reviews/google/reply", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    if (!googleBusinessReady(c.env)) return c.json({ error: "Connect Google (coming soon)" }, 409);
    const parsed = z.object({ reviewName: z.string(), comment: z.string().min(1).max(4000) }).safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Write a reply first." }, 400);
    try {
      const reply = await replyToGoogleReview(dbOf(c.env), c.env, c.get("organizationId"), parsed.data.reviewName, parsed.data.comment.trim());
      return c.json({ ok: true, reply });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Could not reply." }, 502);
    }
  });

  app.get("/api/forms", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const rows = await dbOf(c.env).select().from(forms).where(eq(forms.organizationId, c.get("organizationId"))).orderBy(desc(forms.updatedAt));
    return c.json(rows.map((row) => ({ ...row, fields: parseFields(row.fieldsJson), heroUrl: row.heroKey || row.heroDataUrl ? `/api/forms/${row.id}/hero` : null })));
  });

  app.post("/api/forms", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const parsed = z
      .object({
        title: z.string().min(2),
        slug: z.string().optional(),
        headline: z.string().optional().default(""),
        offerText: z.string().optional().default(""),
        fields: z.array(z.object({ id: z.string(), label: z.string(), type: z.enum(["text", "tel", "email", "textarea"]), required: z.boolean().optional() })).optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Give the page a title." }, 400);
    const { checkLimit } = await import("./limits");
    const formLimit = await checkLimit(dbOf(c.env), c.get("organizationId"), "forms");
    if (!formLimit.ok) return c.json({ error: formLimit.message, upgrade: true, limit: formLimit }, 402);
    const stamp = nowIso();
    const id = newId("frm");
    const slug = slugifyForm(parsed.data.slug || parsed.data.title);
    const taken = await dbOf(c.env).select().from(forms).where(eq(forms.slug, slug)).get();
    if (taken) return c.json({ error: "That public link is already used." }, 409);
    await dbOf(c.env).insert(forms).values({
      id,
      organizationId: c.get("organizationId"),
      slug,
      title: parsed.data.title.trim(),
      headline: parsed.data.headline.trim(),
      offerText: parsed.data.offerText.trim(),
      fieldsJson: JSON.stringify(parsed.data.fields?.length ? parsed.data.fields : DEFAULT_FIELDS),
      published: true,
      createdAt: stamp,
      updatedAt: stamp,
    });
    return c.json({ id, slug }, 201);
  });

  app.patch("/api/forms/:id", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const row = await dbOf(c.env).select().from(forms).where(and(eq(forms.id, c.req.param("id")), eq(forms.organizationId, c.get("organizationId")))).get();
    if (!row) return c.json({ error: "Form not found." }, 404);
    const parsed = z
      .object({
        title: z.string().min(2).optional(),
        headline: z.string().optional(),
        offerText: z.string().optional(),
        published: z.boolean().optional(),
        fields: z.array(z.object({ id: z.string(), label: z.string(), type: z.enum(["text", "tel", "email", "textarea"]), required: z.boolean().optional() })).optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Could not save the page." }, 400);
    await dbOf(c.env)
      .update(forms)
      .set({
        title: parsed.data.title?.trim() ?? row.title,
        headline: parsed.data.headline ?? row.headline,
        offerText: parsed.data.offerText ?? row.offerText,
        published: parsed.data.published ?? row.published,
        fieldsJson: parsed.data.fields ? JSON.stringify(parsed.data.fields) : row.fieldsJson,
        updatedAt: nowIso(),
      })
      .where(eq(forms.id, row.id));
    return c.json({ ok: true });
  });

  app.post("/api/forms/:id/hero", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const row = await dbOf(c.env).select().from(forms).where(and(eq(forms.id, c.req.param("id")), eq(forms.organizationId, c.get("organizationId")))).get();
    if (!row) return c.json({ error: "Form not found." }, 404);
    const body = await c.req.formData();
    const file = body.get("file");
    if (!(file instanceof File)) return c.json({ error: "Choose a hero image." }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const key = `${row.organizationId}/forms/${row.id}/hero`;
    const storage = storageOf(c.env);
    if (storage) await storage.put(key, bytes, { contentType: file.type || "image/jpeg" });
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const dataUrl = `data:${file.type || "image/jpeg"};base64,${btoa(binary)}`;
    await dbOf(c.env).update(forms).set({ heroKey: storage ? key : null, heroDataUrl: dataUrl, updatedAt: nowIso() }).where(eq(forms.id, row.id));
    return c.json({ ok: true });
  });

  app.get("/api/forms/:id/hero", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const row = await dbOf(c.env).select().from(forms).where(and(eq(forms.id, c.req.param("id")), eq(forms.organizationId, c.get("organizationId")))).get();
    if (!row) return c.json({ error: "Not found." }, 404);
    return heroResponse(c.env, row);
  });

  app.get("/api/leads", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const rows = await dbOf(c.env).select().from(leads).where(eq(leads.organizationId, c.get("organizationId"))).orderBy(desc(leads.createdAt));
    return c.json(rows);
  });

  app.post("/api/leads/:id/convert", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const parsed = z.object({ mode: z.enum(["client", "job"]) }).safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Choose client or job." }, 400);
    const result = await convertLead(dbOf(c.env), c.get("organizationId"), c.req.param("id"), parsed.data.mode);
    if (!result) return c.json({ error: "Lead not found." }, 404);
    return c.json(result);
  });

  app.get("/api/public/forms/:slug", async (c) => {
    const payload = await publicFormPayload(dbOf(c.env), c.req.param("slug"), c.env);
    if (!payload) return c.json({ error: "This page is not available." }, 404);
    return c.json(payload);
  });

  app.get("/api/public/forms/:slug/hero", async (c) => {
    const row = await dbOf(c.env).select().from(forms).where(eq(forms.slug, c.req.param("slug"))).get();
    if (!row || !row.published) return c.json({ error: "Not found." }, 404);
    return heroResponse(c.env, row);
  });

  app.post("/api/public/forms/:slug/submit", async (c) => {
    const db = dbOf(c.env);
    const form = await db.select().from(forms).where(eq(forms.slug, c.req.param("slug"))).get();
    if (!form || !form.published) return c.json({ error: "This page is not available." }, 404);
    const parsed = z
      .object({
        values: z.record(z.string(), z.string()),
        turnstileToken: z.string().optional().default(""),
        utmSource: z.string().optional().default(""),
        utmMedium: z.string().optional().default(""),
        utmCampaign: z.string().optional().default(""),
        referrer: z.string().optional().default(""),
        pageUrl: z.string().optional().default(""),
        source: z.string().optional().default(""),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Check the form and try again." }, 400);
    const ok = await verifyTurnstile(c.env, parsed.data.turnstileToken, c.req.header("CF-Connecting-IP"));
    if (!ok) return c.json({ error: "Please complete the anti-spam check." }, 400);
    const values = parsed.data.values;
    if (!(values.name || "").trim() || !(values.phone || "").trim()) return c.json({ error: "Name and phone are required." }, 400);
    const stamp = nowIso();
    const id = newId("led");
    const custom: Record<string, string> = {};
    for (const field of parseFields(form.fieldsJson)) {
      if (!["name", "phone", "email", "service", "message"].includes(field.id)) custom[field.id] = values[field.id] || "";
    }
    await db.insert(leads).values({
      id,
      organizationId: form.organizationId,
      formId: form.id,
      name: (values.name || "").trim(),
      phone: (values.phone || "").trim(),
      email: (values.email || "").trim(),
      service: (values.service || "").trim(),
      message: (values.message || "").trim(),
      customJson: JSON.stringify(custom),
      source: parsed.data.source || parsed.data.utmSource || "form",
      utmSource: parsed.data.utmSource,
      utmMedium: parsed.data.utmMedium,
      utmCampaign: parsed.data.utmCampaign,
      referrer: parsed.data.referrer,
      pageUrl: parsed.data.pageUrl,
      status: "new",
      createdAt: stamp,
    });
    const org = await db.select().from(organizations).where(eq(organizations.id, form.organizationId)).get();
    const brand = await db.select().from(branding).where(eq(branding.organizationId, form.organizationId)).get();
    const alert = await alertOwnerOfLead(
      c.env,
      c.env.LEAD_ALERT_TO || brand?.email || "",
      `New lead from ${form.title}`,
      `${values.name} · ${values.phone}\n${values.service || ""}\n${values.message || ""}`,
    );
    return c.json({ ok: true, emailAlert: alert, sms: proAlertStub(org?.plan ?? "team", "sms"), whatsapp: proAlertStub(org?.plan ?? "team", "whatsapp") });
  });

  app.post("/api/documents/:id/share-link", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const result = await ensurePublicToken(dbOf(c.env), c.get("organizationId"), c.req.param("id"));
    if (!result) return c.json({ error: "Document not found." }, 404);
    if ("error" in result) return c.json({ error: result.error }, 400);
    return c.json({ token: result.token, path: result.path, document: mapDocument(result.document) });
  });

  app.get("/api/documents/:id/approval", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const approval = await latestApproval(dbOf(c.env), c.req.param("id"));
    return c.json(
      approval
        ? { decision: approval.decision, clientName: approval.clientName, note: approval.note, createdAt: approval.createdAt }
        : null,
    );
  });

  app.post("/api/documents/:id/start-job", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const result = await startJobFromQuote(dbOf(c.env), c.get("organizationId"), c.req.param("id"));
    if ("error" in result) return c.json({ error: result.error }, result.status);
    return c.json(result);
  });

  app.post("/api/documents/:id/mark-paid", async (c) => {
    if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
    const result = await markInvoicePaid(dbOf(c.env), c.get("organizationId"), c.req.param("id"));
    if ("error" in result) return c.json({ error: result.error }, result.status);
    return c.json(mapDocument(result.document));
  });

  app.get("/api/public/documents/:token", async (c) => {
    const payload = await publicDocumentPayload(dbOf(c.env), c.req.param("token"));
    if (!payload) return c.json({ error: "This document link is not available." }, 404);
    return c.json(payload);
  });

  app.get("/api/public/documents/:token/file/:kind", async (c) => {
    const response = await publicBrandFile(dbOf(c.env), c.env, c.req.param("token"), c.req.param("kind"));
    return response ?? c.json({ error: "Not found." }, 404);
  });

  app.post("/api/public/documents/:token/decide", async (c) => {
    const parsed = z
      .object({
        decision: z.enum(["approved", "declined"]),
        clientName: z.string().optional().default(""),
        note: z.string().optional().default(""),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: "Choose approve or decline." }, 400);
    const result = await decidePublicDocument(
      dbOf(c.env),
      c.env,
      c.req.param("token"),
      parsed.data.decision,
      parsed.data.clientName,
      parsed.data.note,
    );
    if ("error" in result) return c.json({ error: result.error }, result.status);
    return c.json(result);
  });
}

async function heroResponse(env: StorageEnv, row: { heroKey: string | null; heroDataUrl: string | null }) {
  const storage = storageOf(env);
  if (row.heroKey && storage) {
    const object = await storage.get(row.heroKey);
    if (object) return storedObjectResponse(object, "image/jpeg", "private, max-age=60");
  }
  if (row.heroDataUrl?.startsWith("data:")) {
    const [meta, b64] = row.heroDataUrl.split(",");
    const contentType = meta.slice(5).split(";")[0] || "image/jpeg";
    const binary = atob(b64 ?? "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": contentType } });
  }
  return new Response("Not found", { status: 404 });
}
