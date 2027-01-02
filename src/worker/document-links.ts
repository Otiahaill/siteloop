import { and, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { Branding } from "../shared/types";
import { newId } from "./crypto";
import { mapBranding, mapClient, mapDocument, mapJob } from "./db/map";
import { branding, clients, documentApprovals, documents, jobs, sequences } from "./db/schema";
import { alertOwnerOfLead, type FormsEnv } from "./forms";
import { storageOf, type StorageEnv } from "./storage";

type Db = DrizzleD1Database<Record<string, never>>;

export function newPublicToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function publicDocumentPath(type: string, token: string) {
  return type === "invoice" ? `/i/${token}` : `/q/${token}`;
}

export async function ensurePublicToken(db: Db, organizationId: string, documentId: string) {
  const row = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, organizationId)))
    .get();
  if (!row) return null;
  if (row.type !== "quotation" && row.type !== "invoice") return { error: "Only quotations and invoices get a client link." as const };
  const token = row.publicToken || newPublicToken();
  const stamp = new Date().toISOString();
  if (!row.publicToken || row.status === "draft") {
    await db
      .update(documents)
      .set({
        publicToken: token,
        status: row.status === "draft" ? "sent" : row.status,
        updatedAt: stamp,
      })
      .where(and(eq(documents.id, row.id), eq(documents.organizationId, organizationId)));
  }
  const updated = await db.select().from(documents).where(eq(documents.id, row.id)).get();
  return { document: updated!, token, path: publicDocumentPath(updated!.type, token) };
}

export async function latestApproval(db: Db, documentId: string) {
  return db
    .select()
    .from(documentApprovals)
    .where(eq(documentApprovals.documentId, documentId))
    .orderBy(desc(documentApprovals.createdAt))
    .get();
}

function publicBranding(brand: Branding, token: string): Branding {
  const rewrite = (url: string | null, kind: string) => {
    if (!url) return null;
    if (url.startsWith("data:")) return url;
    return `/api/public/documents/${token}/file/${kind}`;
  };
  return {
    ...brand,
    logoUrl: rewrite(brand.logoUrl, "logo"),
    stampUrl: rewrite(brand.stampUrl, "stamp"),
    signatureUrl: rewrite(brand.signatureUrl, "signature"),
  };
}

export async function publicDocumentPayload(db: Db, token: string) {
  const row = await db.select().from(documents).where(eq(documents.publicToken, token)).get();
  if (!row || (row.type !== "quotation" && row.type !== "invoice")) return null;
  const brand = await db.select().from(branding).where(eq(branding.organizationId, row.organizationId)).get();
  if (!brand) return null;
  const client = row.clientId
    ? await db
        .select()
        .from(clients)
        .where(and(eq(clients.id, row.clientId), eq(clients.organizationId, row.organizationId)))
        .get()
    : null;
  const job = row.jobId
    ? await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, row.jobId), eq(jobs.organizationId, row.organizationId)))
        .get()
    : null;
  const approval = await latestApproval(db, row.id);
  return {
    token,
    document: mapDocument(row, { client: client ? mapClient(client) : null, job: job ? mapJob(job) : null }),
    branding: publicBranding(mapBranding(brand), token),
    approval: approval
      ? { decision: approval.decision, clientName: approval.clientName, note: approval.note, createdAt: approval.createdAt }
      : null,
    canDecide: row.type === "quotation" && row.status !== "approved" && row.status !== "declined",
  };
}

export async function decidePublicDocument(
  db: Db,
  env: FormsEnv,
  token: string,
  decision: "approved" | "declined",
  clientName: string,
  note: string,
) {
  const row = await db.select().from(documents).where(eq(documents.publicToken, token)).get();
  if (!row || row.type !== "quotation") return { error: "This link is not a quotation.", status: 404 as const };
  if (row.status === "approved" || row.status === "declined") {
    return { error: "This quotation already has a decision.", status: 409 as const };
  }
  const stamp = new Date().toISOString();
  await db.insert(documentApprovals).values({
    id: newId("dap"),
    organizationId: row.organizationId,
    documentId: row.id,
    decision,
    clientName: clientName.trim(),
    note: note.trim(),
    createdAt: stamp,
  });
  await db
    .update(documents)
    .set({ status: decision, updatedAt: stamp })
    .where(eq(documents.id, row.id));
  const brand = await db.select().from(branding).where(eq(branding.organizationId, row.organizationId)).get();
  const alert = await alertOwnerOfLead(
    env,
    env.LEAD_ALERT_TO || brand?.email || "",
    `${row.number} ${decision}`,
    `${clientName || "A client"} ${decision} quotation ${row.number}.${note ? `\n${note}` : ""}`,
  );
  return { ok: true as const, decision, emailAlert: alert };
}

async function nextJobCode(db: Db, organizationId: string) {
  const current = await db
    .select()
    .from(sequences)
    .where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, "job")))
    .get();
  const next = current?.nextNumber ?? 1;
  if (current) {
    await db
      .update(sequences)
      .set({ nextNumber: next + 1 })
      .where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, "job")));
  } else {
    await db.insert(sequences).values({ organizationId, kind: "job", nextNumber: next + 1 });
  }
  return `JOB-${String(next).padStart(3, "0")}`;
}

export async function startJobFromQuote(db: Db, organizationId: string, documentId: string) {
  const row = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, organizationId)))
    .get();
  if (!row) return { error: "Document not found.", status: 404 as const };
  if (row.type !== "quotation") return { error: "Only quotations can start a job.", status: 400 as const };
  if (row.status !== "approved") return { error: "The client has not approved this quotation yet.", status: 400 as const };
  const stamp = new Date().toISOString();
  if (row.jobId) {
    const job = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, row.jobId), eq(jobs.organizationId, organizationId)))
      .get();
    if (job && job.status !== "completed" && job.status !== "paid") {
      await db.update(jobs).set({ status: "in_progress", updatedAt: stamp }).where(eq(jobs.id, job.id));
    }
    return { jobId: row.jobId };
  }
  const client = row.clientId
    ? await db
        .select()
        .from(clients)
        .where(and(eq(clients.id, row.clientId), eq(clients.organizationId, organizationId)))
        .get()
    : null;
  const jobId = newId("job");
  await db.insert(jobs).values({
    id: jobId,
    organizationId,
    code: await nextJobCode(db, organizationId),
    title: row.title || row.number,
    clientId: row.clientId,
    status: "in_progress",
    siteAddress: client?.address ?? "",
    siteNotes: "",
    summary: row.notes,
    priority: "normal",
    createdAt: stamp,
    updatedAt: stamp,
  });
  await db.update(documents).set({ jobId, updatedAt: stamp }).where(eq(documents.id, row.id));
  return { jobId };
}

export async function markInvoicePaid(db: Db, organizationId: string, documentId: string) {
  const row = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, organizationId)))
    .get();
  if (!row) return { error: "Document not found.", status: 404 as const };
  if (row.type !== "invoice") return { error: "Only invoices can be marked paid.", status: 400 as const };
  const stamp = new Date().toISOString();
  await db.update(documents).set({ status: "paid", updatedAt: stamp }).where(eq(documents.id, row.id));
  if (row.jobId) {
    await db
      .update(jobs)
      .set({ status: "paid", updatedAt: stamp })
      .where(and(eq(jobs.id, row.jobId), eq(jobs.organizationId, organizationId)));
  }
  const updated = await db.select().from(documents).where(eq(documents.id, row.id)).get();
  return { document: updated! };
}

export async function publicBrandFile(db: Db, env: StorageEnv, token: string, kind: string) {
  if (!["logo", "stamp", "signature"].includes(kind)) return null;
  const row = await db.select().from(documents).where(eq(documents.publicToken, token)).get();
  if (!row) return null;
  const brand = await db.select().from(branding).where(eq(branding.organizationId, row.organizationId)).get();
  if (!brand) return null;
  const dataUrl = kind === "logo" ? brand.logoDataUrl : kind === "stamp" ? brand.stampDataUrl : brand.signatureDataUrl;
  if (dataUrl?.startsWith("data:")) {
    const [meta, b64] = dataUrl.split(",");
    const contentType = meta.slice(5).split(";")[0] || "image/png";
    const binary = atob(b64 ?? "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=60" } });
  }
  const key = kind === "logo" ? brand.logoKey : kind === "stamp" ? brand.stampKey : brand.signatureKey;
  const storage = storageOf(env);
  if (!key || !storage) return null;
  const object = await storage.get(key);
  if (!object) return null;
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control", "public, max-age=60");
  return new Response(object.body, { headers });
}
