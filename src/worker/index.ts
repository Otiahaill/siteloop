import { and, count, desc, eq, inArray, like, ne, or, sum } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { addDaysIso, amountInWords, computeTotals, todayIso } from "../shared/money";
import { legacyFromLists, normalizeTaxPricing } from "../shared/locale";
import type { DocumentTemplate, DocumentType, LineItem } from "../shared/types";
import { newId } from "./crypto";
import { createAuth, googleConfigured, type AuthEnv } from "./auth";
import { ensureCredentialAccountForUser } from "./auth-accounts";
import { copyAuthCookies, readAppSession } from "./auth-session";
import { brandingPatchFromPayload, defaultDocumentTerms, newWorkspaceBranding, requestCountry } from "./branding-defaults";
import { mapBranding, mapClient, mapDocument, mapJob, mapMedia, mapNote, mapTechnician } from "./db/map";
import {
  branding,
  clients,
  documentApprovals,
  documents,
  jobAssignments,
  jobs,
  media,
  authSessions,
  memberships,
  notes,
  organizations,
  sequences,
  technicians,
  users,
  orgPlatform,
  supportRequests,
} from "./db/schema";
import { hydrateJobById, listJobsPage } from "./jobs-query";
import { technicianAssigned, technicianIdForUser } from "./proof";
import { storageOf, storedObjectResponse, verifySignedStorageRequest } from "./storage";
import { isOffice, isOwner, isTechnician, technicianBlocked } from "./roles";
import { registerTeamProofRoutes } from "./routes";
import { DEMO_EMAIL, DEMO_PASSWORD, ensureHemprodSeed } from "./seed";
import { LEEDS_DEMO_EMAIL, LEEDS_DEMO_PASSWORD, ensureLeedsSeed } from "./seed-leeds";
import { registerAdminRoutes } from "./admin-routes";
import { handlePaddleWebhook, handlePaystackWebhook } from "./billing";
import { checkLimit, ensureOrgPlatform } from "./limits";
import { recordRequestMetric } from "./metrics";
import { runtimePayload } from "./runtime";
import { activeViewAs, isMutating } from "./view-as";

type AppEnv = {
  Bindings: AuthEnv;
  Variables: {
    userId: string;
    organizationId: string;
    role: string;
  };
};

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const started = Date.now();
  await next();
  if (!c.req.path.startsWith("/api/")) return;
  const error = c.res.status >= 500;
  try {
    c.executionCtx.waitUntil(
      recordRequestMetric(dbOf(c.env), { error, latencyMs: Date.now() - started }).catch(() => undefined),
    );
  } catch {
    // Local tooling may not expose waitUntil.
  }
});

const CONTENT_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  webmanifest: "application/manifest+json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
  map: "application/json",
};

// Static assets are served through the Worker so every file carries a correct Content-Type.
async function serveAsset(request: Request, env: Env): Promise<Response> {
  const response = await ((env as unknown as { ASSETS: Fetcher }).ASSETS).fetch(request);
  const url = new URL(request.url);
  const ext = url.pathname.split(".").pop()?.toLowerCase() ?? "";
  const existing = response.headers.get("Content-Type") ?? "";
  // Vite serves CSS imports as JavaScript modules. Do not rewrite a type the asset server already set.
  if (existing && !existing.includes("octet-stream")) return response;
  const isHtml = !url.pathname.slice(1).includes(".");
  const type = CONTENT_TYPES[ext] ?? (isHtml ? CONTENT_TYPES.html : undefined);
  if (!type || response.status === 304) return response;
  const headers = new Headers(response.headers);
  headers.set("Content-Type", type);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function dbOf(env: Env) {
  return drizzle(env.DB);
}

function nowIso() {
  return new Date().toISOString();
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "workspace";
}

const NATIVE_ORIGINS = new Set(["https://localhost", "http://localhost", "capacitor://localhost", "ionic://localhost"]);

async function ensureOwnerWorkspace(env: AuthEnv, userId: string, name: string, email: string, country = "GB") {
  const db = dbOf(env);
  const existing = await db.select().from(memberships).where(eq(memberships.userId, userId)).get();
  if (existing) return existing.organizationId;
  const createdAt = nowIso();
  const organizationId = newId("org");
  const slugBase = slugify(name || "workspace");
  const slug = `${slugBase}-${organizationId.slice(-6)}`;
  await db.insert(organizations).values({
    id: organizationId,
    name: name || "Site Loop workspace",
    slug,
    onboardingCompleted: false,
    plan: "team",
    seatLimit: 5,
    extraSeats: 0,
    createdAt,
  });
  await db.insert(memberships).values({
    id: newId("mem"),
    organizationId,
    userId,
    role: "owner",
    createdAt,
  });
  await db.insert(branding).values(newWorkspaceBranding({ organizationId, companyName: name, email, country }));
  await ensureOrgPlatform(db, organizationId);
  await db.insert(sequences).values([
    { organizationId, kind: "job", nextNumber: 1 },
    { organizationId, kind: "invoice", nextNumber: 1 },
    { organizationId, kind: "quotation", nextNumber: 1 },
    { organizationId, kind: "letterhead", nextNumber: 1 },
    { organizationId, kind: "job_card", nextNumber: 1 },
    { organizationId, kind: "certificate", nextNumber: 1 },
  ]);
  return organizationId;
}

async function authResponse(c: { env: AuthEnv; req: { raw: Request } }, path: string, body: unknown) {
  const auth = createAuth(c.env, c.req.raw);
  const url = new URL(path, c.req.raw.url);
  const headers = new Headers(c.req.raw.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const request = new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return auth.handler(request);
}

async function nextCode(env: Env, organizationId: string, kind: string, prefix: string, width: number) {
  const db = dbOf(env);
  const current = await db
    .select()
    .from(sequences)
    .where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, kind)))
    .get();
  const next = current?.nextNumber ?? 1;
  if (current) {
    await db
      .update(sequences)
      .set({ nextNumber: next + 1 })
      .where(and(eq(sequences.organizationId, organizationId), eq(sequences.kind, kind)));
  } else {
    await db.insert(sequences).values({ organizationId, kind, nextNumber: next + 1 });
  }
  return `${prefix}-${String(next).padStart(width, "0")}`;
}

const PREFIX: Record<DocumentType, { kind: string; prefix: string }> = {
  letterhead: { kind: "letterhead", prefix: "LTR" },
  quotation: { kind: "quotation", prefix: "QUO" },
  invoice: { kind: "invoice", prefix: "INV" },
  job_card: { kind: "job_card", prefix: "JC" },
  certificate: { kind: "certificate", prefix: "CMP" },
};

function allowedOrigin(requestUrl: string, origin: string | undefined) {
  if (!origin) return null;
  if (origin === new URL(requestUrl).origin) return origin;
  if (NATIVE_ORIGINS.has(origin)) return origin;
  return null;
}

app.use("/api/*", async (c, next) => {
  const origin = c.req.header("Origin");
  const allowed = allowedOrigin(c.req.url, origin);
  if (origin && !allowed) return c.json({ error: "Invalid origin" }, 403);
  if (allowed) {
    c.header("Access-Control-Allow-Origin", allowed);
    c.header("Access-Control-Allow-Credentials", "true");
    c.header("Access-Control-Allow-Headers", "Content-Type");
    c.header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    c.header("Vary", "Origin");
  }
  if (c.req.method === "OPTIONS") return c.body(null, 204);
  await next();
});


type BrandingRow = typeof branding.$inferSelect;

function logoResponse(row: BrandingRow | undefined, object: { body: ReadableStream | null; httpEtag?: string; etag?: string | null; writeHttpMetadata: (headers: Headers) => void } | null): Response | null {
  const dataUrl = row?.logoDataUrl;
  if (dataUrl?.startsWith("data:")) {
    const [meta, b64] = dataUrl.split(",");
    const contentType = meta.slice(5).split(";")[0] || "image/png";
    const binary = atob(b64 ?? "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": contentType, "Cache-Control": "private, no-cache" } });
  }
  if (!object) return null;
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.get("Content-Type")) headers.set("Content-Type", "image/png");
  headers.set("Cache-Control", "private, no-cache");
  headers.set("ETag", object.etag || object.httpEtag || "");
  return new Response(object.body, { headers });
}

const DEFAULT_MANIFEST = {
  id: "/",
  name: "Site Loop",
  short_name: "Site Loop",
  description: "Field-service CRM and branded PDF documents for technical contractors.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait-primary",
  background_color: "#141619",
  theme_color: "#141619",
  lang: "en",
  categories: ["business", "productivity"],
  icons: [
    { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/brand/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

// The installed app always uses the Site Loop name and logo.
app.get("/manifest.webmanifest", () => {
  return new Response(JSON.stringify(DEFAULT_MANIFEST, null, 2), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "no-cache",
    },
  });
});

function appEnvOf(env: Env) {
  return env.APP_ENV || env.ENVIRONMENT || "production";
}

function publicOriginOf(env: Env, requestUrl: string) {
  return env.BETTER_AUTH_URL || new URL(requestUrl).origin;
}

app.get("/api/config", (c) => {
  const appEnv = appEnvOf(c.env);
  return c.json({
    appEnv,
    publicOrigin: publicOriginOf(c.env, c.req.url),
    testCopy: appEnv === "staging",
  });
});

app.get("/api/health", async (c) => {
  try {
    const result = await c.env.DB.prepare("SELECT 1 AS ok").run();
    const duration = result.meta?.duration ?? null;
    c.header("Server-Timing", `d1;dur=${duration ?? 0}`);
    return c.json({
      ok: true,
      app: "Site Loop",
      environment: appEnvOf(c.env),
      appEnv: appEnvOf(c.env),
      publicOrigin: publicOriginOf(c.env, c.req.url),
      d1: {
        duration,
        rows_read: result.meta?.rows_read ?? null,
        rows_written: result.meta?.rows_written ?? null,
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ message: "health failed", error: error instanceof Error ? error.message : String(error) }));
    return c.json({ ok: false, error: "Database unavailable. Apply D1 migrations first." }, 503);
  }
});

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).optional(),
  companyName: z.string().min(2).optional(),
});

const signinSchema = z.object({
  email: z.string().min(3),
  password: z.string().min(8),
});

app.get("/api/auth/providers", (c) => c.json({ google: googleConfigured(c.env) }));

app.post("/api/auth/signup", async (c) => {
  const parsed = credentialsSchema.safeParse(await c.req.json());
  if (!parsed.success || !parsed.data.name || !parsed.data.companyName) {
    return c.json({ error: "Name, company, email and a password of at least 8 characters are required." }, 400);
  }
  const db = dbOf(c.env);
  const email = parsed.data.email.trim().toLowerCase();
  const existing = await db.select().from(users).where(eq(users.email, email)).get();
  if (existing) return c.json({ error: "An account with that email already exists." }, 409);

  const signed = await authResponse(c, "/api/auth/sign-up/email", {
    name: parsed.data.name.trim(),
    email,
    password: parsed.data.password,
  });
  if (!signed.ok) {
    const payload = (await signed.json().catch(() => ({}))) as { message?: string };
    return c.json({ error: payload.message || "Could not create the account." }, signed.status as 400);
  }
  const created = (await signed.json()) as { user?: { id: string } };
  const userId = created.user?.id;
  if (!userId) return c.json({ error: "Could not create the account." }, 500);
  await ensureOwnerWorkspace(c.env, userId, parsed.data.companyName.trim(), email, requestCountry(c.req.raw));
  const headers = new Headers({ "Content-Type": "application/json" });
  copyAuthCookies(signed, headers);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});

app.post("/api/auth/signin", async (c) => {
  const parsed = signinSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Enter a valid email or phone and password." }, 400);
  const db = dbOf(c.env);
  const identifier = parsed.data.email.trim();
  const email = identifier.toLowerCase();
  if (email === "demo@hemprod.co.ke" || email.endsWith("@hemprod.co.ke")) {
    await ensureHemprodSeed(db).catch(() => undefined);
  }
  if (email === LEEDS_DEMO_EMAIL) {
    await ensureLeedsSeed(db).catch(() => undefined);
  }
  const user =
    (await db.select().from(users).where(eq(users.email, email)).get()) ??
    (await db.select().from(users).where(eq(users.phone, identifier)).get());
  if (!user) return c.json({ error: "Email or password is incorrect." }, 401);
  await ensureCredentialAccountForUser(db, user);
  const signed = await authResponse(c, "/api/auth/sign-in/email", {
    email: user.email,
    password: parsed.data.password,
  });
  if (!signed.ok) return c.json({ error: "Email or password is incorrect." }, 401);
  // Legacy PBKDF2 hashes stay in place. Rehashing to Better Auth scrypt on the same
  // request measured ~120 ms CPU locally, far above the Workers Free 10 ms budget.
  const membership = await db.select().from(memberships).where(eq(memberships.userId, user.id)).get();
  if (!membership) await ensureOwnerWorkspace(c.env, user.id, user.name, user.email, requestCountry(c.req.raw));
  const headers = new Headers({ "Content-Type": "application/json" });
  copyAuthCookies(signed, headers);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});

app.post("/api/auth/demo", async (c) => {
  const db = dbOf(c.env);
  const body = (await c.req.json().catch(() => ({}))) as { workspace?: string };
  const leeds = body.workspace === "leeds" || body.workspace === "uk";
  if (leeds) await ensureLeedsSeed(db);
  else await ensureHemprodSeed(db);
  const email = leeds ? LEEDS_DEMO_EMAIL : DEMO_EMAIL;
  const password = leeds ? LEEDS_DEMO_PASSWORD : DEMO_PASSWORD;
  const user = await db.select().from(users).where(eq(users.email, email)).get();
  if (!user) return c.json({ error: "Demo workspace is unavailable." }, 500);
  await ensureCredentialAccountForUser(db, user);
  const signed = await authResponse(c, "/api/auth/sign-in/email", {
    email,
    password,
  });
  if (!signed.ok) return c.json({ error: "Demo workspace is unavailable." }, 500);
  const headers = new Headers({ "Content-Type": "application/json" });
  copyAuthCookies(signed, headers);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});

app.post("/api/auth/signout", async (c) => {
  const auth = createAuth(c.env, c.req.raw);
  const signed = await auth.handler(
    new Request(new URL("/api/auth/sign-out", c.req.url), {
      method: "POST",
      headers: c.req.raw.headers,
    }),
  );
  const headers = new Headers({ "Content-Type": "application/json" });
  copyAuthCookies(signed, headers);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});

function isPublicApi(path: string) {
  return (
    path.startsWith("/api/auth/") ||
    path === "/api/health" ||
    path === "/api/config" ||
    path === "/api/storage/object" ||
    path.startsWith("/api/public/") ||
    path.startsWith("/api/invites/") ||
    path.startsWith("/api/admin") ||
    path.startsWith("/api/billing/")
  );
}

app.use("/api/*", async (c, next) => {
  if (isPublicApi(c.req.path)) {
    await next();
    return;
  }
  const session = await readAppSession(c.env, c.req.raw);
  if (!session) return c.json({ error: "Sign in required." }, 401);
  const db = dbOf(c.env);
  const actor = await db.select().from(users).where(eq(users.id, session.userId)).get();
  const viewAs = actor?.platformAdmin ? await activeViewAs(db, c.req.raw, session.userId) : null;
  if (viewAs) {
    if (isMutating(c.req.method) && c.req.path !== "/api/auth/signout" && !c.req.path.startsWith("/api/admin/")) {
      return c.json({ error: "View-as is read-only." }, 403);
    }
    c.set("userId", session.userId);
    c.set("organizationId", viewAs.organizationId);
    c.set("role", "owner");
    await next();
    return;
  }
  if (!session.organizationId) {
    const user = actor;
    if (!user) return c.json({ error: "Sign in required." }, 401);
    session.organizationId = await ensureOwnerWorkspace(c.env, user.id, user.name, user.email, requestCountry(c.req.raw));
  }
  c.set("userId", session.userId);
  c.set("organizationId", session.organizationId);
  const platform = await db.select().from(orgPlatform).where(eq(orgPlatform.organizationId, session.organizationId)).get();
  if (platform?.status === "suspended" && !c.req.path.startsWith("/api/support")) {
    return c.json({ error: platform.suspendedReason || "This workspace is suspended. Contact Site Loop support." }, 403);
  }
  const membership = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, session.userId), eq(memberships.organizationId, session.organizationId)))
    .get();
  const role = membership?.role === "member" ? "manager" : (membership?.role ?? "owner");
  c.set("role", role);
  if (isTechnician(role) && technicianBlocked(c.req.path, c.req.method)) {
    return c.json({ error: "Technicians can only open assigned field jobs." }, 403);
  }
  await next();
});

app.get("/api/auth/me", async (c) => {
  const session = await readAppSession(c.env, c.req.raw);
  if (!session) return c.json({ error: "Sign in required." }, 401);
  const db = dbOf(c.env);
  const user = await db.select().from(users).where(eq(users.id, session.userId)).get();
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const viewAs = user.platformAdmin ? await activeViewAs(db, c.req.raw, user.id) : null;
  if (viewAs) session.organizationId = viewAs.organizationId;
  else if (!session.organizationId) {
    session.organizationId = await ensureOwnerWorkspace(c.env, user.id, user.name, user.email, requestCountry(c.req.raw));
  }
  const memberRows = await db.select().from(memberships).where(eq(memberships.userId, user.id));
  const workspaces = [];
  for (const member of memberRows) {
    const org = await db.select().from(organizations).where(eq(organizations.id, member.organizationId)).get();
    if (org) {
      workspaces.push({
        id: org.id,
        name: org.name,
        slug: org.slug,
        role: member.role,
        onboardingCompleted: Boolean(org.onboardingCompleted),
      });
    }
  }
  const currentOrg = await db.select().from(organizations).where(eq(organizations.id, session.organizationId)).get();
  const brand = await db.select().from(branding).where(eq(branding.organizationId, session.organizationId)).get();
  const membership = memberRows.find((row) => row.organizationId === session.organizationId);
  const role = membership?.role === "member" ? "manager" : (membership?.role ?? "owner");
  return c.json({
    user: { id: user.id, email: user.email, name: user.name, phone: user.phone ?? "" },
    organizationId: session.organizationId,
    role,
    technicianId: membership?.technicianId ?? null,
    onboardingCompleted: Boolean(currentOrg?.onboardingCompleted) || role === "technician" || role === "manager",
    workspaces,
    branding: brand ? mapBranding(brand) : null,
  });
});

app.get("/api/onboarding", async (c) => {
  const orgId = c.get("organizationId");
  const db = dbOf(c.env);
  const org = await db.select().from(organizations).where(eq(organizations.id, orgId)).get();
  if (!org) return c.json({ error: "Workspace not found." }, 404);
  const brand = await db.select().from(branding).where(eq(branding.organizationId, orgId)).get();
  return c.json({
    onboardingCompleted: Boolean(org.onboardingCompleted),
    branding: brand ? mapBranding(brand) : null,
  });
});

app.post("/api/onboarding/complete", async (c) => {
  if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can finish onboarding." }, 403);
  const orgId = c.get("organizationId");
  const db = dbOf(c.env);
  const org = await db.select().from(organizations).where(eq(organizations.id, orgId)).get();
  if (!org) return c.json({ error: "Workspace not found." }, 404);
  await db.update(organizations).set({ onboardingCompleted: true }).where(eq(organizations.id, orgId));
  return c.json({ ok: true, onboardingCompleted: true });
});

app.post("/api/onboarding/replay", async (c) => {
  const orgId = c.get("organizationId");
  const db = dbOf(c.env);
  const org = await db.select().from(organizations).where(eq(organizations.id, orgId)).get();
  if (!org) return c.json({ error: "Workspace not found." }, 404);
  await db.update(organizations).set({ onboardingCompleted: false }).where(eq(organizations.id, orgId));
  return c.json({ ok: true, onboardingCompleted: false });
});

app.post("/api/auth/switch", async (c) => {
  const session = await readAppSession(c.env, c.req.raw);
  if (!session) return c.json({ error: "Sign in required." }, 401);
  const body = z.object({ organizationId: z.string() }).safeParse(await c.req.json());
  if (!body.success) return c.json({ error: "Workspace is required." }, 400);
  const membership = await dbOf(c.env)
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, session.userId), eq(memberships.organizationId, body.data.organizationId)))
    .get();
  if (!membership) return c.json({ error: "You do not belong to that workspace." }, 403);
  await dbOf(c.env)
    .update(authSessions)
    .set({ activeOrganizationId: body.data.organizationId })
    .where(eq(authSessions.id, session.id));
  return c.json({ ok: true });
});

app.get("/api/dashboard", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const brand = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  const [activeRow, unpaidRow, pendingRow, recentJobRows, recentDocRows, approvedQuoteRows] = await Promise.all([
    db
      .select({ value: count() })
      .from(jobs)
      .where(and(eq(jobs.organizationId, org), eq(jobs.status, "in_progress")))
      .get(),
    db
      .select({ value: sum(documents.totalCents) })
      .from(documents)
      .where(and(eq(documents.organizationId, org), eq(documents.type, "invoice"), ne(documents.status, "paid")))
      .get(),
    db
      .select({ value: count() })
      .from(documents)
      .where(
        and(
          eq(documents.organizationId, org),
          eq(documents.type, "quotation"),
          ne(documents.status, "approved"),
          ne(documents.status, "paid"),
        ),
      )
      .get(),
    db.select().from(jobs).where(eq(jobs.organizationId, org)).orderBy(desc(jobs.updatedAt)).limit(6),
    db.select().from(documents).where(eq(documents.organizationId, org)).orderBy(desc(documents.updatedAt)).limit(6),
    db
      .select()
      .from(documents)
      .where(and(eq(documents.organizationId, org), eq(documents.type, "quotation"), eq(documents.status, "approved")))
      .orderBy(desc(documents.updatedAt))
      .limit(20),
  ]);
  const approvedJobIds = approvedQuoteRows.map((doc) => doc.jobId).filter((id): id is string => Boolean(id));
  const approvedJobs = approvedJobIds.length
    ? await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.organizationId, org), inArray(jobs.id, approvedJobIds)))
    : [];
  const jobsById = new Map(approvedJobs.map((job) => [job.id, job]));
  const approvedQuotations = approvedQuoteRows.filter((doc) => {
    if (!doc.jobId) return true;
    const job = jobsById.get(doc.jobId);
    return !job || job.status === "lead" || job.status === "quoted";
  });
  return c.json({
    activeJobs: Number(activeRow?.value ?? 0),
    unpaidInvoicesCents: Number(unpaidRow?.value ?? 0),
    currency: brand?.currency || "GBP",
    pendingQuotations: Number(pendingRow?.value ?? 0),
    recentJobs: recentJobRows.map((row) => mapJob(row)),
    recentDocuments: recentDocRows.map((row) => mapDocument(row)),
    approvedQuotations: approvedQuotations.map((row) => mapDocument(row)),
  });
});

app.get("/api/clients", async (c) => {
  const org = c.get("organizationId");
  const q = c.req.query("q")?.trim();
  const db = dbOf(c.env);
  const rows = q
    ? await db
        .select()
        .from(clients)
        .where(
          and(
            eq(clients.organizationId, org),
            or(like(clients.companyName, `%${q}%`), like(clients.contactPerson, `%${q}%`), like(clients.email, `%${q}%`)),
          ),
        )
        .orderBy(clients.companyName)
    : await db.select().from(clients).where(eq(clients.organizationId, org)).orderBy(clients.companyName);
  return c.json(rows.map(mapClient));
});

const clientSchema = z.object({
  companyName: z.string().min(2),
  contactPerson: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  email: z.string().optional().default(""),
  address: z.string().optional().default(""),
  kraPin: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

app.post("/api/clients", async (c) => {
  const parsed = clientSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Company name is required." }, 400);
  const clientLimit = await checkLimit(dbOf(c.env), c.get("organizationId"), "clients");
  if (!clientLimit.ok) return c.json({ error: clientLimit.message, upgrade: true, limit: clientLimit }, 402);
  const stamp = nowIso();
  const row = {
    id: newId("cli"),
    organizationId: c.get("organizationId"),
    ...parsed.data,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await dbOf(c.env).insert(clients).values(row);
  return c.json(mapClient(row), 201);
});

app.get("/api/clients/:id", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const row = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, c.req.param("id")), eq(clients.organizationId, org)))
    .get();
  if (!row) return c.json({ error: "Client not found." }, 404);
  const jobRows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.organizationId, org), eq(jobs.clientId, row.id)))
    .orderBy(desc(jobs.updatedAt));
  const docRows = await db
    .select()
    .from(documents)
    .where(and(eq(documents.organizationId, org), eq(documents.clientId, row.id)));
  const totalBilledCents = docRows.filter((doc) => doc.type === "invoice").reduce((sum, doc) => sum + doc.totalCents, 0);
  return c.json({ client: mapClient(row), jobs: jobRows.map((job) => mapJob(job)), totalBilledCents });
});

app.patch("/api/clients/:id", async (c) => {
  const org = c.get("organizationId");
  const parsed = clientSchema.partial().safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid client payload." }, 400);
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, c.req.param("id")), eq(clients.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Client not found." }, 404);
  await db
    .update(clients)
    .set({ ...parsed.data, updatedAt: nowIso() })
    .where(and(eq(clients.id, existing.id), eq(clients.organizationId, org)));
  const updated = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, existing.id), eq(clients.organizationId, org)))
    .get();
  return c.json(mapClient(updated!));
});

app.delete("/api/clients/:id", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, c.req.param("id")), eq(clients.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Client not found." }, 404);
  await db.delete(clients).where(and(eq(clients.id, existing.id), eq(clients.organizationId, org)));
  return c.json({ ok: true });
});

app.get("/api/technicians", async (c) => {
  const rows = await dbOf(c.env)
    .select()
    .from(technicians)
    .where(eq(technicians.organizationId, c.get("organizationId")))
    .orderBy(technicians.name);
  return c.json(rows.map(mapTechnician));
});

const technicianSchema = z.object({
  name: z.string().min(2),
  trade: z.string().min(2),
  phone: z.string().optional().default(""),
  rateKes: z.number().int().nonnegative().optional().default(0),
  rateUnit: z.enum(["daily", "job"]).optional().default("daily"),
  availability: z.enum(["available", "on_site", "off_duty"]).optional().default("available"),
  notes: z.string().optional().default(""),
});

app.post("/api/technicians", async (c) => {
  const parsed = technicianSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Name and trade are required." }, 400);
  const stamp = nowIso();
  const row = {
    id: newId("tec"),
    organizationId: c.get("organizationId"),
    ...parsed.data,
    email: "",
    userId: null,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await dbOf(c.env).insert(technicians).values(row);
  return c.json(mapTechnician(row), 201);
});

app.patch("/api/technicians/:id", async (c) => {
  const org = c.get("organizationId");
  const parsed = technicianSchema.partial().safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid technician payload." }, 400);
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.id, c.req.param("id")), eq(technicians.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Technician not found." }, 404);
  await db
    .update(technicians)
    .set({ ...parsed.data, updatedAt: nowIso() })
    .where(and(eq(technicians.id, existing.id), eq(technicians.organizationId, org)));
  const updated = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.id, existing.id), eq(technicians.organizationId, org)))
    .get();
  return c.json(mapTechnician(updated!));
});

app.delete("/api/technicians/:id", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.id, c.req.param("id")), eq(technicians.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Technician not found." }, 404);
  await db.delete(jobAssignments).where(and(eq(jobAssignments.technicianId, existing.id), eq(jobAssignments.organizationId, org)));
  await db.delete(technicians).where(and(eq(technicians.id, existing.id), eq(technicians.organizationId, org)));
  return c.json({ ok: true });
});

async function hydrateJob(env: Env, organizationId: string, jobId: string) {
  return hydrateJobById(dbOf(env), organizationId, jobId);
}

async function assertJobVisible(c: { env: Env; get: (key: "organizationId" | "role" | "userId") => string }, jobId: string) {
  const org = c.get("organizationId");
  const job = await dbOf(c.env).select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.organizationId, org))).get();
  if (!job) return { ok: false as const, error: "Job not found.", status: 404 as const };
  if (isTechnician(c.get("role"))) {
    const techId = await technicianIdForUser(dbOf(c.env), org, c.get("userId"));
    if (!techId || !(await technicianAssigned(dbOf(c.env), org, jobId, techId))) {
      return { ok: false as const, error: "Job not found.", status: 404 as const };
    }
  }
  return { ok: true as const, job };
}

app.get("/api/jobs", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const status = c.req.query("status") || undefined;
  const q = c.req.query("q")?.trim() || undefined;
  const cursor = c.req.query("cursor") || undefined;
  const limitRaw = Number(c.req.query("limit") ?? "50");
  const page = await listJobsPage(dbOf(c.env), org, {
    status,
    q,
    cursor,
    limit: Number.isFinite(limitRaw) ? limitRaw : 50,
  });
  return c.json(page);
});

const jobSchema = z.object({
  title: z.string().min(2),
  clientId: z.string().nullable().optional(),
  status: z.enum(["lead", "quoted", "in_progress", "completed", "paid"]).optional().default("lead"),
  siteAddress: z.string().optional().default(""),
  siteNotes: z.string().optional().default(""),
  summary: z.string().optional().default(""),
  priority: z.enum(["low", "normal", "high"]).optional().default("normal"),
});

app.post("/api/jobs", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const parsed = jobSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Job title is required." }, 400);
  const org = c.get("organizationId");
  const jobLimit = await checkLimit(dbOf(c.env), org, "jobsPerMonth");
  if (!jobLimit.ok) return c.json({ error: jobLimit.message, upgrade: true, limit: jobLimit }, 402);
  if (parsed.data.clientId) {
    const client = await dbOf(c.env)
      .select()
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.organizationId, org)))
      .get();
    if (!client) return c.json({ error: "Client not found in this workspace." }, 400);
  }
  const stamp = nowIso();
  const id = newId("job");
  const code = await nextCode(c.env, org, "job", "JOB", 3);
  await dbOf(c.env).insert(jobs).values({
    id,
    organizationId: org,
    code,
    title: parsed.data.title,
    clientId: parsed.data.clientId ?? null,
    status: parsed.data.status,
    siteAddress: parsed.data.siteAddress,
    siteNotes: parsed.data.siteNotes,
    summary: parsed.data.summary,
    priority: parsed.data.priority,
    createdAt: stamp,
    updatedAt: stamp,
  });
  return c.json(await hydrateJob(c.env, org, id), 201);
});

app.get("/api/jobs/:id", async (c) => {
  const visible = await assertJobVisible(c, c.req.param("id"));
  if (!visible.ok) return c.json({ error: visible.error }, visible.status);
  const job = await hydrateJob(c.env, c.get("organizationId"), c.req.param("id"));
  if (!job) return c.json({ error: "Job not found." }, 404);
  return c.json(job);
});

app.patch("/api/jobs/:id", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const parsed = jobSchema.partial().safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid job payload." }, 400);
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, c.req.param("id")), eq(jobs.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Job not found." }, 404);
  if (parsed.data.clientId) {
    const client = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.organizationId, org)))
      .get();
    if (!client) return c.json({ error: "Client not found in this workspace." }, 400);
  }
  await db
    .update(jobs)
    .set({ ...parsed.data, updatedAt: nowIso() })
    .where(and(eq(jobs.id, existing.id), eq(jobs.organizationId, org)));
  return c.json(await hydrateJob(c.env, org, existing.id));
});

app.delete("/api/jobs/:id", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, c.req.param("id")), eq(jobs.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Job not found." }, 404);
  await db.delete(jobAssignments).where(and(eq(jobAssignments.jobId, existing.id), eq(jobAssignments.organizationId, org)));
  await db.delete(jobs).where(and(eq(jobs.id, existing.id), eq(jobs.organizationId, org)));
  return c.json({ ok: true });
});

app.post("/api/jobs/:id/assign", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const body = z.object({ technicianId: z.string() }).safeParse(await c.req.json());
  if (!body.success) return c.json({ error: "Technician is required." }, 400);
  const db = dbOf(c.env);
  const job = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, c.req.param("id")), eq(jobs.organizationId, org)))
    .get();
  if (!job) return c.json({ error: "Job not found." }, 404);
  const tech = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.id, body.data.technicianId), eq(technicians.organizationId, org)))
    .get();
  if (!tech) return c.json({ error: "Technician not found." }, 404);
  const existing = await db
    .select()
    .from(jobAssignments)
    .where(
      and(
        eq(jobAssignments.jobId, job.id),
        eq(jobAssignments.technicianId, tech.id),
        eq(jobAssignments.organizationId, org),
      ),
    )
    .get();
  if (!existing) {
    await db.insert(jobAssignments).values({
      id: newId("asg"),
      organizationId: org,
      jobId: job.id,
      technicianId: tech.id,
      createdAt: nowIso(),
    });
    await db
      .update(technicians)
      .set({ availability: "on_site", updatedAt: nowIso() })
      .where(and(eq(technicians.id, tech.id), eq(technicians.organizationId, org)));
  }
  return c.json(await hydrateJob(c.env, org, job.id));
});

app.delete("/api/jobs/:id/assign/:technicianId", async (c) => {
  if (!isOffice(c.get("role"))) return c.json({ error: "Office access required." }, 403);
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const job = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, c.req.param("id")), eq(jobs.organizationId, org)))
    .get();
  if (!job) return c.json({ error: "Job not found." }, 404);
  await db
    .delete(jobAssignments)
    .where(
      and(
        eq(jobAssignments.jobId, job.id),
        eq(jobAssignments.technicianId, c.req.param("technicianId")),
        eq(jobAssignments.organizationId, org),
      ),
    );
  return c.json(await hydrateJob(c.env, org, job.id));
});

const lineItemSchema = z.object({
  id: z.string(),
  description: z.string(),
  qty: z.number(),
  unit: z.string(),
  rateCents: z.number().int(),
  taxPercent: z.number().optional(),
  taxKind: z.enum(["standard", "reduced", "zero", "exempt", "custom"]).optional(),
  taxLabel: z.string().optional(),
});

const documentSchema = z.object({
  type: z.enum(["letterhead", "quotation", "invoice", "job_card", "certificate"]),
  template: z.enum(["A", "B", "C", "D", "E"]).optional(),
  status: z.enum(["draft", "sent", "approved", "declined", "paid", "overdue"]).optional(),
  jobId: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  title: z.string().optional(),
  issueDate: z.string().optional(),
  dueDate: z.string().nullable().optional(),
  validityDate: z.string().nullable().optional(),
  invoiceKind: z.enum(["tax", "proforma"]).nullable().optional(),
  letterheadMode: z.enum(["letter", "blank"]).optional(),
  vatEnabled: z.boolean().optional(),
  vatPercent: z.number().optional(),
  discountCents: z.number().int().optional(),
  supplyDate: z.string().nullable().optional(),
  taxPricing: z.enum(["exclusive", "inclusive"]).optional(),
  notes: z.string().optional(),
  terms: z.string().optional(),
  body: z.string().optional(),
  recipientName: z.string().optional(),
  recipientAddress: z.string().optional(),
  reference: z.string().optional(),
  subject: z.string().optional(),
  signatoryName: z.string().optional(),
  signatoryTitle: z.string().optional(),
  workCompleted: z.string().optional(),
  technicianLead: z.string().optional(),
  clientRepresentative: z.string().optional(),
  lineItems: z.array(lineItemSchema).optional(),
});

async function assertOwnedRefs(env: Env, organizationId: string, jobId?: string | null, clientId?: string | null) {
  const db = dbOf(env);
  if (jobId) {
    const job = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organizationId)))
      .get();
    if (!job) return "Job not found in this workspace.";
  }
  if (clientId) {
    const client = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.organizationId, organizationId)))
      .get();
    if (!client) return "Client not found in this workspace.";
  }
  return null;
}

function totalsFrom(
  items: LineItem[],
  vatEnabled: boolean,
  vatPercent: number,
  discountCents: number,
  currency: string,
  taxPricing?: string | null,
  taxLabel = "Tax",
) {
  const totals = computeTotals(items, vatEnabled, vatPercent, discountCents, taxPricing, taxLabel);
  return { ...totals, amountInWords: amountInWords(totals.totalCents, currency) };
}

function orgToday(brand: { timeZone?: string | null } | undefined) {
  return todayIso(brand?.timeZone || "UTC");
}

app.get("/api/documents", async (c) => {
  const org = c.get("organizationId");
  const type = c.req.query("type");
  const status = c.req.query("status");
  const q = c.req.query("q")?.trim().toLowerCase();
  let rows = await dbOf(c.env).select().from(documents).where(eq(documents.organizationId, org)).orderBy(desc(documents.updatedAt));
  if (type) rows = rows.filter((row) => row.type === type);
  if (status) rows = rows.filter((row) => row.status === status);
  if (q) rows = rows.filter((row) => row.number.toLowerCase().includes(q) || row.title.toLowerCase().includes(q));
  return c.json(rows.map((row) => mapDocument(row)));
});

app.post("/api/documents", async (c) => {
  const parsed = documentSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Document type is required." }, 400);
  const org = c.get("organizationId");
  const refError = await assertOwnedRefs(c.env, org, parsed.data.jobId, parsed.data.clientId);
  if (refError) return c.json({ error: refError }, 400);
  if (parsed.data.type === "quotation") {
    const quoteLimit = await checkLimit(dbOf(c.env), org, "quotesPerMonth");
    if (!quoteLimit.ok) return c.json({ error: quoteLimit.message, upgrade: true, limit: quoteLimit }, 402);
  }
  if (parsed.data.type === "invoice") {
    const invoiceLimit = await checkLimit(dbOf(c.env), org, "invoicesPerMonth");
    if (!invoiceLimit.ok) return c.json({ error: invoiceLimit.message, upgrade: true, limit: invoiceLimit }, 402);
  }
  const db = dbOf(c.env);
  const brand = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  const type = parsed.data.type;
  const meta = PREFIX[type];
  const number = await nextCode(c.env, org, meta.kind, meta.prefix, 4);
  const items = parsed.data.lineItems ?? [];
  const taxRegistered = Boolean(brand?.taxRegistered);
  const vatEnabled = parsed.data.vatEnabled ?? ((type === "invoice" || type === "quotation") && taxRegistered);
  const vatPercent = parsed.data.vatPercent ?? brand?.vatPercent ?? 20;
  const discountCents = parsed.data.discountCents ?? 0;
  const taxPricing = normalizeTaxPricing(parsed.data.taxPricing ?? brand?.taxPricing);
  const totals = totalsFrom(items, vatEnabled, vatPercent, discountCents, brand?.currency ?? "GBP", taxPricing, brand?.taxLabel ?? "Tax");
  const stamp = nowIso();
  const issueDate = parsed.data.issueDate ?? orgToday(brand);
  const termsDays = brand?.paymentTermsDays ?? 30;
  const id = newId("doc");
  await db.insert(documents).values({
    id,
    organizationId: org,
    number,
    type,
    template: (parsed.data.template ?? brand?.defaultTemplate ?? "A") as DocumentTemplate,
    status: parsed.data.status ?? "draft",
    jobId: parsed.data.jobId ?? null,
    clientId: parsed.data.clientId ?? null,
    title: parsed.data.title ?? number,
    issueDate,
    dueDate: parsed.data.dueDate ?? (type === "invoice" ? addDaysIso(issueDate, termsDays) : null),
    validityDate: parsed.data.validityDate ?? (type === "quotation" ? addDaysIso(issueDate, 30) : null),
    invoiceKind: parsed.data.invoiceKind ?? (type === "invoice" ? "tax" : null),
    letterheadMode: parsed.data.letterheadMode ?? "letter",
    vatEnabled: vatEnabled ? 1 : 0,
    vatPercent,
    discountCents: totals.discountCents,
    subtotalCents: totals.subtotalCents,
    vatCents: totals.vatCents,
    totalCents: totals.totalCents,
    amountInWords: totals.amountInWords,
    notes: parsed.data.notes ?? "",
    terms: parsed.data.terms ?? (type === "invoice" || type === "quotation" ? defaultDocumentTerms(brand ?? {}) : ""),
    supplyDate: parsed.data.supplyDate ?? (type === "invoice" ? issueDate : null),
    taxPricing,
    taxBreakdownJson: JSON.stringify(totals.taxBreakdown ?? []),
    body: parsed.data.body ?? "",
    recipientName: parsed.data.recipientName ?? "",
    recipientAddress: parsed.data.recipientAddress ?? "",
    reference: parsed.data.reference ?? "",
    subject: parsed.data.subject ?? "",
    signatoryName: parsed.data.signatoryName ?? "",
    signatoryTitle: parsed.data.signatoryTitle ?? "",
    workCompleted: parsed.data.workCompleted ?? "",
    technicianLead: parsed.data.technicianLead ?? "",
    clientRepresentative: parsed.data.clientRepresentative ?? "",
    lineItems: JSON.stringify(items),
    createdAt: stamp,
    updatedAt: stamp,
  });
  const created = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.organizationId, org)))
    .get();
  return c.json(mapDocument(created!), 201);
});

app.get("/api/documents/:id", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const row = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, c.req.param("id")), eq(documents.organizationId, org)))
    .get();
  if (!row) return c.json({ error: "Document not found." }, 404);
  const client = row.clientId
    ? await db
        .select()
        .from(clients)
        .where(and(eq(clients.id, row.clientId), eq(clients.organizationId, org)))
        .get()
    : null;
  const job = row.jobId
    ? await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, row.jobId), eq(jobs.organizationId, org)))
        .get()
    : null;
  const approval = await db
    .select()
    .from(documentApprovals)
    .where(eq(documentApprovals.documentId, row.id))
    .orderBy(desc(documentApprovals.createdAt))
    .get();
  return c.json(
    mapDocument(row, {
      client: client ? mapClient(client) : null,
      job: job ? mapJob(job) : null,
      approval: approval
        ? { decision: approval.decision, clientName: approval.clientName, note: approval.note, createdAt: approval.createdAt }
        : null,
    }),
  );
});

app.patch("/api/documents/:id", async (c) => {
  const org = c.get("organizationId");
  const parsed = documentSchema.partial().safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid document payload." }, 400);
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, c.req.param("id")), eq(documents.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Document not found." }, 404);
  const refError = await assertOwnedRefs(c.env, org, parsed.data.jobId, parsed.data.clientId);
  if (refError) return c.json({ error: refError }, 400);
  const brand = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  const items = parsed.data.lineItems ?? (JSON.parse(existing.lineItems) as LineItem[]);
  const vatEnabled = parsed.data.vatEnabled ?? Boolean(existing.vatEnabled);
  const vatPercent = parsed.data.vatPercent ?? existing.vatPercent;
  const discountCents = parsed.data.discountCents ?? existing.discountCents;
  const taxPricing = normalizeTaxPricing(parsed.data.taxPricing ?? existing.taxPricing ?? brand?.taxPricing);
  const totals = totalsFrom(items, vatEnabled, vatPercent, discountCents, brand?.currency ?? "GBP", taxPricing, brand?.taxLabel ?? "Tax");
  await db
    .update(documents)
    .set({
      template: parsed.data.template ?? existing.template,
      status: parsed.data.status ?? existing.status,
      jobId: parsed.data.jobId === undefined ? existing.jobId : parsed.data.jobId,
      clientId: parsed.data.clientId === undefined ? existing.clientId : parsed.data.clientId,
      title: parsed.data.title ?? existing.title,
      issueDate: parsed.data.issueDate ?? existing.issueDate,
      dueDate: parsed.data.dueDate === undefined ? existing.dueDate : parsed.data.dueDate,
      validityDate: parsed.data.validityDate === undefined ? existing.validityDate : parsed.data.validityDate,
      invoiceKind: parsed.data.invoiceKind === undefined ? existing.invoiceKind : parsed.data.invoiceKind,
      letterheadMode: parsed.data.letterheadMode ?? existing.letterheadMode,
      vatEnabled: vatEnabled ? 1 : 0,
      vatPercent,
      discountCents: totals.discountCents,
      subtotalCents: totals.subtotalCents,
      vatCents: totals.vatCents,
      totalCents: totals.totalCents,
      amountInWords: totals.amountInWords,
      supplyDate: parsed.data.supplyDate === undefined ? existing.supplyDate : parsed.data.supplyDate,
      taxPricing,
      taxBreakdownJson: JSON.stringify(totals.taxBreakdown ?? []),
      notes: parsed.data.notes ?? existing.notes,
      terms: parsed.data.terms ?? existing.terms,
      body: parsed.data.body ?? existing.body,
      recipientName: parsed.data.recipientName ?? existing.recipientName,
      recipientAddress: parsed.data.recipientAddress ?? existing.recipientAddress,
      reference: parsed.data.reference ?? existing.reference,
      subject: parsed.data.subject ?? existing.subject,
      signatoryName: parsed.data.signatoryName ?? existing.signatoryName,
      signatoryTitle: parsed.data.signatoryTitle ?? existing.signatoryTitle,
      workCompleted: parsed.data.workCompleted ?? existing.workCompleted,
      technicianLead: parsed.data.technicianLead ?? existing.technicianLead,
      clientRepresentative: parsed.data.clientRepresentative ?? existing.clientRepresentative,
      lineItems: JSON.stringify(items),
      updatedAt: nowIso(),
    })
    .where(and(eq(documents.id, existing.id), eq(documents.organizationId, org)));
  const updated = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, existing.id), eq(documents.organizationId, org)))
    .get();
  return c.json(mapDocument(updated!));
});

app.delete("/api/documents/:id", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, c.req.param("id")), eq(documents.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Document not found." }, 404);
  await db.delete(documents).where(and(eq(documents.id, existing.id), eq(documents.organizationId, org)));
  return c.json({ ok: true });
});

app.post("/api/documents/:id/duplicate", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, c.req.param("id")), eq(documents.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Document not found." }, 404);
  const type = existing.type as DocumentType;
  const meta = PREFIX[type];
  const number = await nextCode(c.env, org, meta.kind, meta.prefix, 4);
  const stamp = nowIso();
  const id = newId("doc");
  await db.insert(documents).values({
    ...existing,
    id,
    number,
    status: "draft",
    publicToken: null,
    title: `${existing.title} (copy)`,
    createdAt: stamp,
    updatedAt: stamp,
  });
  const created = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.organizationId, org)))
    .get();
  return c.json(mapDocument(created!), 201);
});

app.post("/api/documents/:id/convert", async (c) => {
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, c.req.param("id")), eq(documents.organizationId, org)))
    .get();
  if (!existing) return c.json({ error: "Document not found." }, 404);
  if (existing.type !== "quotation") return c.json({ error: "Only quotations can be converted to invoices." }, 400);
  const number = await nextCode(c.env, org, "invoice", "INV", 4);
  const stamp = nowIso();
  const brand = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  const issueDate = orgToday(brand);
  const id = newId("doc");
  await db.insert(documents).values({
    ...existing,
    id,
    number,
    type: "invoice",
    status: "draft",
    publicToken: null,
    invoiceKind: "tax",
    title: existing.title.replace(/quotation/i, "Invoice") || `Invoice ${number}`,
    issueDate,
    dueDate: addDaysIso(issueDate, brand?.paymentTermsDays ?? 30),
    validityDate: null,
    supplyDate: issueDate,
    createdAt: stamp,
    updatedAt: stamp,
  });
  if (existing.jobId) {
    await db
      .update(jobs)
      .set({ status: "in_progress", updatedAt: stamp })
      .where(and(eq(jobs.id, existing.jobId), eq(jobs.organizationId, org)));
  }
  const created = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.organizationId, org)))
    .get();
  return c.json(mapDocument(created!), 201);
});

app.get("/api/branding", async (c) => {
  const row = await dbOf(c.env).select().from(branding).where(eq(branding.organizationId, c.get("organizationId"))).get();
  if (!row) return c.json({ error: "Branding not found." }, 404);
  return c.json(mapBranding(row));
});

const brandingSchema = z.object({
  companyName: z.string().min(2).optional(),
  tagline: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  website: z.string().optional(),
  kraPin: z.string().optional(),
  vatPercent: z.number().optional(),
  currency: z.string().optional(),
  mpesaPaybill: z.string().optional(),
  mpesaTill: z.string().optional(),
  bankName: z.string().optional(),
  bankAccount: z.string().optional(),
  bankBranch: z.string().optional(),
  country: z.string().optional(),
  locale: z.string().optional(),
  timeZone: z.string().optional(),
  taxRegistered: z.boolean().optional(),
  taxPricing: z.enum(["exclusive", "inclusive"]).optional(),
  taxLabel: z.string().optional(),
  taxRates: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        percent: z.number(),
        kind: z.enum(["standard", "reduced", "zero", "exempt", "custom"]),
      }),
    )
    .optional(),
  businessIds: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(["company_number", "vat", "ein", "abn", "kra_pin", "custom"]),
        label: z.string(),
        value: z.string(),
      }),
    )
    .optional(),
  paymentMethods: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(["uk_bank", "us_bank", "au_bank", "ke_mpesa_paybill", "ke_mpesa_till", "bank", "custom"]),
        label: z.string(),
        accountName: z.string(),
        bankName: z.string(),
        sortCode: z.string(),
        accountNumber: z.string(),
        routingNumber: z.string(),
        bsb: z.string(),
        paybill: z.string(),
        till: z.string(),
        branch: z.string(),
        details: z.string(),
      }),
    )
    .optional(),
  paymentTermsDays: z.number().int().optional(),
  paymentTerms: z.string().optional(),
  latePaymentWording: z.string().optional(),
  primaryColor: z.string().optional(),
  accentColor: z.string().optional(),
  defaultTemplate: z.enum(["A", "B", "C", "D", "E"]).optional(),
  googleReviewUrl: z.string().optional(),
  logoDataUrl: z.string().nullable().optional(),
  stampDataUrl: z.string().nullable().optional(),
  signatureDataUrl: z.string().nullable().optional(),
});

app.patch("/api/branding", async (c) => {
  if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can change branding." }, 403);
  const org = c.get("organizationId");
  const parsed = brandingSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid branding payload." }, 400);
  const db = dbOf(c.env);
  const existing = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  if (!existing) return c.json({ error: "Branding not found." }, 404);
  const patch = brandingPatchFromPayload(parsed.data as Record<string, unknown>);
  if (Array.isArray(parsed.data.businessIds) || Array.isArray(parsed.data.paymentMethods)) {
    const mapped = mapBranding({
      ...existing,
      ...patch,
      businessIdsJson: typeof patch.businessIdsJson === "string" ? patch.businessIdsJson : existing.businessIdsJson,
      paymentMethodsJson: typeof patch.paymentMethodsJson === "string" ? patch.paymentMethodsJson : existing.paymentMethodsJson,
    } as typeof existing);
    Object.assign(patch, legacyFromLists(mapped.businessIds, mapped.paymentMethods));
  }
  await db.update(branding).set(patch).where(eq(branding.organizationId, org));
  if (parsed.data.companyName) {
    await db.update(organizations).set({ name: parsed.data.companyName }).where(eq(organizations.id, org));
  }
  const updated = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  return c.json(mapBranding(updated!));
});

app.post("/api/branding/upload", async (c) => {
  if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can change branding." }, 403);
  const org = c.get("organizationId");
  const form = await c.req.formData();
  const kind = String(form.get("kind") ?? "");
  const file = form.get("file");
  if (!["logo", "stamp", "signature"].includes(kind) || !(file instanceof File)) {
    return c.json({ error: "Upload a logo, stamp or signature image." }, 400);
  }
  if (file.size > 1_500_000) return c.json({ error: "Image must be under 1.5 MB." }, 400);
  const db = dbOf(c.env);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const key = `${org}/${kind}`;
  let storedInR2 = false;
  try {
    const storage = storageOf(c.env);
    if (storage) {
      await storage.put(key, bytes, { contentType: file.type || "image/png" });
      storedInR2 = true;
    }
  } catch (error) {
    console.error(JSON.stringify({ message: "storage upload failed, falling back to data URL", error: String(error) }));
  }

  const patch: Record<string, string | null> = {};
  if (storedInR2) {
    if (kind === "logo") {
      patch.logoKey = key;
      patch.logoDataUrl = null;
    } else if (kind === "stamp") {
      patch.stampKey = key;
      patch.stampDataUrl = null;
    } else {
      patch.signatureKey = key;
      patch.signatureDataUrl = null;
    }
  } else {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const dataUrl = `data:${file.type || "image/png"};base64,${btoa(binary)}`;
    if (kind === "logo") patch.logoDataUrl = dataUrl;
    else if (kind === "stamp") patch.stampDataUrl = dataUrl;
    else patch.signatureDataUrl = dataUrl;
  }
  await db.update(branding).set(patch).where(eq(branding.organizationId, org));
  const updated = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  return c.json(mapBranding(updated!));
});

app.get("/api/files/:organizationId/:kind", async (c) => {
  const org = c.get("organizationId");
  if (c.req.param("organizationId") !== org) return c.json({ error: "Not found." }, 404);
  const kind = c.req.param("kind");
  if (!["logo", "stamp", "signature"].includes(kind)) return c.json({ error: "Not found." }, 404);
  const row = await dbOf(c.env).select().from(branding).where(eq(branding.organizationId, org)).get();
  if (!row) return c.json({ error: "Not found." }, 404);
  const dataUrl = kind === "logo" ? row.logoDataUrl : kind === "stamp" ? row.stampDataUrl : row.signatureDataUrl;
  if (dataUrl?.startsWith("data:")) {
    const [meta, b64] = dataUrl.split(",");
    const contentType = meta.slice(5).split(";")[0] || "image/png";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=60" } });
  }
  const key = kind === "logo" ? row.logoKey : kind === "stamp" ? row.stampKey : row.signatureKey;
  const storage = storageOf(c.env);
  if (!key || !storage) return c.json({ error: "Not found." }, 404);
  const object = await storage.get(key);
  if (!object) return c.json({ error: "Not found." }, 404);
  return storedObjectResponse(object, "image/png", "private, max-age=60");
});


// The signed-in organisation's uploaded logo (used by the dynamic manifest and app icon).
app.get("/api/organization/logo", async (c) => {
  const org = c.get("organizationId");
  const row = await dbOf(c.env).select().from(branding).where(eq(branding.organizationId, org)).get();
  if (!row) return c.json({ error: "Not found." }, 404);
  let object: Awaited<ReturnType<NonNullable<ReturnType<typeof storageOf>>["get"]>> = null;
  const storage = storageOf(c.env);
  if (!row.logoDataUrl && row.logoKey && storage) object = await storage.get(row.logoKey);
  const response = logoResponse(row, object);
  return response ?? c.json({ error: "Not found." }, 404);
});

// Remove the uploaded logo so the app falls back to the Site Loop mark.
app.delete("/api/branding/logo", async (c) => {
  if (!isOwner(c.get("role"))) return c.json({ error: "Only the owner can change branding." }, 403);
  const org = c.get("organizationId");
  const db = dbOf(c.env);
  const row = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  if (!row) return c.json({ error: "Branding not found." }, 404);
  const storage = storageOf(c.env);
  if (row.logoKey && storage) {
    try {
      await storage.delete(row.logoKey);
    } catch (error) {
      console.error(JSON.stringify({ message: "logo delete failed", error: String(error) }));
    }
  }
  await db.update(branding).set({ logoKey: null, logoDataUrl: null }).where(eq(branding.organizationId, org));
  const updated = await db.select().from(branding).where(eq(branding.organizationId, org)).get();
  return c.json(mapBranding(updated!));
});

// ---------- job evidence: images, voice notes and text notes ----------

app.get("/api/jobs/:id/media", async (c) => {
  const visible = await assertJobVisible(c, c.req.param("id"));
  if (!visible.ok) return c.json({ error: visible.error }, visible.status);
  const jobId = c.req.param("id");
  const rows = await dbOf(c.env)
    .select()
    .from(media)
    .where(and(eq(media.jobId, jobId), eq(media.organizationId, c.get("organizationId"))))
    .orderBy(desc(media.createdAt));
  return c.json(rows.map(mapMedia));
});

app.post("/api/jobs/:id/media", async (c) => {
  const visible = await assertJobVisible(c, c.req.param("id"));
  if (!visible.ok) return c.json({ error: visible.error }, visible.status);
  const org = c.get("organizationId");
  const jobId = c.req.param("id");
  const storage = storageOf(c.env);
  if (!storage) return c.json({ error: "Storage is not configured." }, 500);
  const form = await c.req.formData();
  const file = form.get("file");
  const kind = String(form.get("kind") ?? "");
  const isImage = kind === "image";
  const isAudio = kind === "audio";
  if (!(file instanceof File) || (!isImage && !isAudio)) return c.json({ error: "A file and a kind are required." }, 400);
  const maxBytes = isImage ? 20_000_000 : 30_000_000;
  if (file.size > maxBytes) return c.json({ error: isImage ? "Image must be under 20 MB." : "Audio must be under 30 MB." }, 413);
  const storageLimit = await checkLimit(dbOf(c.env), org, "storageBytes", file.size);
  if (!storageLimit.ok) return c.json({ error: storageLimit.message, upgrade: true, limit: storageLimit }, 402);
  if (isImage) {
    const photoLimit = await checkLimit(dbOf(c.env), org, "photosPerJob", 1, jobId);
    if (!photoLimit.ok) return c.json({ error: photoLimit.message, upgrade: true, limit: photoLimit }, 402);
  }
  const rawMime = (file.type || "").split(";")[0].trim().toLowerCase();
  const mime = rawMime === "audio/x-m4a" ? "audio/mp4" : rawMime === "audio/x-wav" ? "audio/wav" : rawMime;
  const allowed = isImage
    ? ["image/jpeg", "image/png", "image/webp", "image/avif"]
    : ["audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/opus", "audio/wav", "audio/x-wav", "audio/aac", "audio/3gpp"];
  if (!allowed.includes(mime))
    return c.json({ error: isAudio ? "That audio format isn't supported. Try recording again." : "Unsupported file type." }, 415);
  const id = newId("media");
  const extension = (mime.split("/")[1] || "bin").replace("quicktime", "mov");
  const key = `${org}/media/${jobId}/${id}.${extension}`;
  const thumb = form.get("thumb");
  const thumbBlob =
    thumb && typeof (thumb as File).arrayBuffer === "function" ? (thumb as File) : null;
  try {
    await storage.put(key, new Uint8Array(await file.arrayBuffer()), { contentType: mime });
    let thumbKey: string | null = null;
    let thumbBytes: number | null = null;
    if (isImage && thumbBlob && thumbBlob.size > 0) {
      thumbKey = `${key}.thumb`;
      thumbBytes = thumbBlob.size;
      await storage.put(thumbKey, new Uint8Array(await thumbBlob.arrayBuffer()), {
        contentType: thumbBlob.type || "image/webp",
      });
    }
    const row = (
      await dbOf(c.env)
        .insert(media)
        .values({
          id,
          organizationId: org,
          jobId,
          kind,
          storageKey: key,
          thumbKey,
          mimeType: mime,
          bytes: file.size,
          thumbBytes,
          width: form.get("width") ? Number(form.get("width")) : null,
          height: form.get("height") ? Number(form.get("height")) : null,
          durationMs: form.get("durationMs") ? Number(form.get("durationMs")) : null,
          taskId: form.get("taskId") ? String(form.get("taskId")) : null,
          slot: form.get("slot") ? String(form.get("slot")) : null,
          createdAt: new Date().toISOString(),
          createdBy: c.get("userId"),
        })
        .returning()
    )[0];
    return c.json(mapMedia(row));
  } catch (error) {
    console.error(JSON.stringify({ message: "media upload failed", error: String(error) }));
    return c.json({ error: "Upload failed." }, 500);
  }
});

app.get("/api/media/:id", async (c) => {
  const org = c.get("organizationId");
  const row = await dbOf(c.env).select().from(media).where(eq(media.id, c.req.param("id"))).get();
  if (!row || row.organizationId !== org) return c.json({ error: "Not found." }, 404);
  if (isTechnician(c.get("role"))) {
    const visible = await assertJobVisible(c, row.jobId);
    if (!visible.ok) return c.json({ error: "Not found." }, 404);
  }
  if (row.storageKey.startsWith("demo/")) {
    const asset = await (c.env as unknown as { ASSETS: Fetcher }).ASSETS.fetch(new Request(new URL(`/${row.storageKey}`, c.req.url)));
    return asset;
  }
  if (row.dataUrl?.startsWith("data:")) {
    const [meta, b64] = row.dataUrl.split(",");
    const contentType = meta.slice(5).split(";")[0] || row.mimeType;
    const binary = atob(b64 ?? "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=60" } });
  }
  const key = c.req.query("variant") === "thumb" ? row.thumbKey || row.storageKey : row.storageKey;
  if (!key) return c.json({ error: "Not found." }, 404);
  const storage = storageOf(c.env);
  if (!storage) return c.json({ error: "File missing." }, 404);
  const object = await storage.get(key);
  if (!object) return c.json({ error: "File missing." }, 404);
  return storedObjectResponse(object, row.mimeType, "private, max-age=86400");
});

app.delete("/api/media/:id", async (c) => {
  const org = c.get("organizationId");
  const id = c.req.param("id");
  const row = await dbOf(c.env).select().from(media).where(eq(media.id, id)).get();
  if (!row || row.organizationId !== org) return c.json({ error: "Not found." }, 404);
  try {
    const storage = storageOf(c.env);
    if (storage && row.storageKey) await storage.delete(row.storageKey);
    if (storage && row.thumbKey) await storage.delete(row.thumbKey);
  } catch (error) {
    console.error(JSON.stringify({ message: "media delete failed", error: String(error) }));
  }
  await dbOf(c.env).delete(media).where(eq(media.id, id));
  return c.json({ ok: true });
});

app.get("/api/jobs/:id/notes", async (c) => {
  const visible = await assertJobVisible(c, c.req.param("id"));
  if (!visible.ok) return c.json({ error: visible.error }, visible.status);
  const jobId = c.req.param("id");
  const rows = await dbOf(c.env)
    .select()
    .from(notes)
    .where(and(eq(notes.jobId, jobId), eq(notes.organizationId, c.get("organizationId"))))
    .orderBy(desc(notes.createdAt));
  return c.json(rows.map(mapNote));
});

app.post("/api/jobs/:id/notes", async (c) => {
  const visible = await assertJobVisible(c, c.req.param("id"));
  if (!visible.ok) return c.json({ error: visible.error }, visible.status);
  const org = c.get("organizationId");
  const jobId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const text = typeof (body as any)?.body === "string" ? (body as any).body.trim() : "";
  if (!text) return c.json({ error: "Note text is required." }, 400);
  if (text.length > 10000) return c.json({ error: "Note is too long (max 10000 characters)." }, 413);
  const row = (
    await dbOf(c.env)
      .insert(notes)
      .values({
        id: newId("note"),
        organizationId: org,
        jobId,
        body: text,
        createdAt: new Date().toISOString(),
        createdBy: c.get("userId"),
      })
      .returning()
  )[0];
  return c.json(mapNote(row));
});

app.delete("/api/notes/:id", async (c) => {
  const org = c.get("organizationId");
  const id = c.req.param("id");
  const row = await dbOf(c.env).select().from(notes).where(eq(notes.id, id)).get();
  if (!row || row.organizationId !== org) return c.json({ error: "Not found." }, 404);
  await dbOf(c.env).delete(notes).where(eq(notes.id, id));
  return c.json({ ok: true });
});

app.get("/api/storage/object", async (c) => {
  const key = await verifySignedStorageRequest(c.env, new URL(c.req.url));
  if (!key) return c.json({ error: "Not found." }, 404);
  const storage = storageOf(c.env);
  if (!storage) return c.json({ error: "Not found." }, 404);
  const object = await storage.get(key);
  if (!object) return c.json({ error: "Not found." }, 404);
  return storedObjectResponse(object, "application/octet-stream", "private, max-age=60");
});

registerTeamProofRoutes(app, {
  dbOf,
  nowIso,
});

registerAdminRoutes(app);

app.post("/api/billing/paddle", async (c) => {
  const raw = await c.req.text();
  const result = await handlePaddleWebhook(dbOf(c.env), c.env, raw, c.req.header("Paddle-Signature"));
  return c.json(result.body, result.status);
});

app.post("/api/billing/paystack", async (c) => {
  const raw = await c.req.text();
  const result = await handlePaystackWebhook(dbOf(c.env), c.env, raw, c.req.header("x-paystack-signature"));
  return c.json(result.body, result.status);
});

app.get("/api/runtime", async (c) => {
  const payload = await runtimePayload(dbOf(c.env), c.get("organizationId"));
  c.header("Cache-Control", "private, max-age=30");
  return c.json(payload);
});

app.get("/api/view-as", async (c) => {
  const session = await readAppSession(c.env, c.req.raw);
  if (!session) return c.json({ active: false });
  const viewAs = await activeViewAs(dbOf(c.env), c.req.raw, session.userId);
  if (!viewAs) return c.json({ active: false });
  const org = await dbOf(c.env).select().from(organizations).where(eq(organizations.id, viewAs.organizationId)).get();
  return c.json({
    active: true,
    readOnly: true,
    organizationId: viewAs.organizationId,
    name: org?.name || "",
    reason: viewAs.reason,
    startedAt: viewAs.startedAt,
    endsAt: viewAs.endsAt,
  });
});

app.post("/api/support", async (c) => {
  const parsed = z.object({ subject: z.string().min(3), body: z.string().min(3) }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Add a subject and a short description." }, 400);
  const stamp = nowIso();
  const row = {
    id: newId("sup"),
    organizationId: c.get("organizationId"),
    userId: c.get("userId"),
    subject: parsed.data.subject.trim(),
    body: parsed.data.body.trim(),
    status: "open",
    createdAt: stamp,
    updatedAt: stamp,
  };
  await dbOf(c.env).insert(supportRequests).values(row);
  return c.json(row, 201);
});

app.all("/api/auth/*", async (c) => {
  const auth = createAuth(c.env, c.req.raw);
  return auth.handler(c.req.raw);
});

app.notFound(async (c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "Not found." }, 404);
  if ((c.env as unknown as { ASSETS?: Fetcher }).ASSETS && (c.req.method === "GET" || c.req.method === "HEAD")) return serveAsset(c.req.raw, c.env);
  return c.text("Not found", 404);
});

app.onError((error, c) => {
  console.error(JSON.stringify({ message: "unhandled error", error: error.message }));
  return c.json({ error: "Unexpected server error." }, 500);
});

export default app;
