import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { newId } from "./crypto";
import { branding, clients, forms, jobs, leads, organizations, sequences } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export type FormsEnv = {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  LEAD_ALERT_FROM?: string;
  LEAD_ALERT_TO?: string;
};

export type FormField = {
  id: string;
  label: string;
  type: "text" | "tel" | "email" | "textarea";
  required?: boolean;
};

export const DEFAULT_FIELDS: FormField[] = [
  { id: "name", label: "Name", type: "text", required: true },
  { id: "phone", label: "Phone", type: "tel", required: true },
  { id: "email", label: "Email", type: "email" },
  { id: "service", label: "Service", type: "text" },
  { id: "message", label: "Message", type: "textarea" },
];

export function slugifyForm(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "form";
}

export function parseFields(raw: string): FormField[] {
  try {
    const parsed = JSON.parse(raw) as FormField[];
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_FIELDS;
  } catch {
    return DEFAULT_FIELDS;
  }
}

export async function verifyTurnstile(env: FormsEnv, token: string, ip: string | undefined) {
  if (!env.TURNSTILE_SECRET_KEY) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const data = (await response.json().catch(() => ({ success: false }))) as { success?: boolean };
  return Boolean(data.success);
}

export async function alertOwnerOfLead(env: FormsEnv, to: string, subject: string, text: string) {
  if (!env.RESEND_API_KEY || !to) return { sent: false, reason: "Email alerts are not configured." };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.LEAD_ALERT_FROM || "Site Loop <alerts@siteloop.site>",
      to: [to],
      subject,
      text,
    }),
  });
  return { sent: response.ok, reason: response.ok ? "" : "Email provider rejected the alert." };
}

export function proAlertStub(plan: string, channel: "sms" | "whatsapp") {
  if (plan !== "pro") return { available: false, reason: "SMS and WhatsApp lead alerts are a Pro feature." };
  return { available: false, reason: `${channel} lead alerts are not connected yet.` };
}

export async function nextJobCode(db: Db, organizationId: string) {
  const current = await db
    .select()
    .from(sequences)
    .where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, "job")))
    .get();
  const next = current?.nextNumber ?? 1;
  if (current) {
    await db.update(sequences).set({ nextNumber: next + 1 }).where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, "job")));
  } else {
    await db.insert(sequences).values({ organizationId, kind: "job", nextNumber: next + 1 });
  }
  return `JOB-${String(next).padStart(3, "0")}`;
}

export async function convertLead(db: Db, organizationId: string, leadId: string, mode: "client" | "job") {
  const lead = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.organizationId, organizationId))).get();
  if (!lead) return null;
  const stamp = new Date().toISOString();
  let clientId = lead.clientId;
  if (!clientId) {
    clientId = newId("cli");
    await db.insert(clients).values({
      id: clientId,
      organizationId,
      companyName: lead.name || "New lead",
      contactPerson: lead.name,
      phone: lead.phone,
      email: lead.email,
      address: "",
      kraPin: "",
      notes: lead.message,
      createdAt: stamp,
      updatedAt: stamp,
    });
  }
  let jobId = lead.jobId;
  if (mode === "job" && !jobId) {
    jobId = newId("job");
    await db.insert(jobs).values({
      id: jobId,
      organizationId,
      code: await nextJobCode(db, organizationId),
      title: lead.service || `Lead from ${lead.name || "website"}`,
      clientId,
      status: "lead",
      siteAddress: "",
      siteNotes: "",
      summary: lead.message,
      priority: "normal",
      createdAt: stamp,
      updatedAt: stamp,
    });
  }
  await db
    .update(leads)
    .set({ status: mode === "job" ? "converted" : "client", clientId, jobId: jobId ?? null })
    .where(eq(leads.id, lead.id));
  return { clientId, jobId };
}

export async function publicFormPayload(db: Db, slug: string, env: FormsEnv) {
  const form = await db.select().from(forms).where(eq(forms.slug, slug)).get();
  if (!form || !form.published) return null;
  const brand = await db.select().from(branding).where(eq(branding.organizationId, form.organizationId)).get();
  return {
    slug: form.slug,
    title: form.title,
    headline: form.headline,
    offerText: form.offerText,
    heroUrl: form.heroKey || form.heroDataUrl ? `/api/public/forms/${form.slug}/hero` : null,
    fields: parseFields(form.fieldsJson),
    business: brand?.companyName ?? "Site Loop",
    primaryColor: brand?.primaryColor ?? "#141619",
    accentColor: brand?.accentColor ?? "#D97706",
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
  };
}

export { branding, clients, forms, jobs, leads, organizations };
