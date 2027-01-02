import type { Client, DocumentRecord, Job, LineItem, Technician } from "../../shared/types";
import { amountInWords, computeTotals } from "../../shared/money";
import { emptyCache, readOrgCache, writeOrgCache, type OrgCache } from "../cache";
import { currentOrgId, isTempId, readIdMap, resolveId, type EntityType, type OutboxItem } from "./offline-queue";

type AnyRecord = Record<string, unknown>;
type Pending = { _pendingSync?: boolean };

const ENTITY_PATH = /^\/api\/(clients|jobs|technicians|documents)(?:\/([^/?]+))?(?:\/(assign|duplicate|convert)(?:\/([^/?]+))?)?\/?$/;

export function classifyPath(path: string): { entityType: EntityType; id: string | null; action: string | null; subId: string | null } | null {
  const clean = path.split("?")[0];
  const match = ENTITY_PATH.exec(clean);
  if (!match) return null;
  const plural = match[1];
  const entityType: EntityType = plural === "clients" ? "client" : plural === "jobs" ? "job" : plural === "technicians" ? "technician" : "document";
  return { entityType, id: match[2] ?? null, action: match[3] ?? null, subId: match[4] ?? null };
}

function orgCacheKey() {
  return currentOrgId();
}

export function readCurrentOrgCache(): OrgCache {
  const orgId = orgCacheKey();
  return orgId ? readOrgCache(orgId) : emptyCache();
}

function writeCurrentOrgCache(cache: OrgCache) {
  const orgId = orgCacheKey();
  if (orgId) writeOrgCache(orgId, cache);
}

function stamp() {
  return new Date().toISOString();
}

function str(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function findClient(cache: OrgCache, id: string | null | undefined): Client | null {
  if (!id) return null;
  return cache.clients?.find((client) => client.id === id) ?? cache.clientsById[id]?.client ?? null;
}

function findJob(cache: OrgCache, id: string | null | undefined): Job | null {
  if (!id) return null;
  return cache.jobsById[id] ?? cache.jobs?.find((job) => job.id === id) ?? null;
}

function findTech(cache: OrgCache, id: string | null | undefined): Technician | null {
  if (!id) return null;
  return cache.technicians?.find((tech) => tech.id === id) ?? null;
}

function findDoc(cache: OrgCache, id: string | null | undefined): DocumentRecord | null {
  if (!id) return null;
  return cache.documentsById[id] ?? cache.documents?.find((doc) => doc.id === id) ?? null;
}

function putClient(cache: OrgCache, client: Client): OrgCache {
  const clients = [client, ...(cache.clients ?? []).filter((item) => item.id !== client.id)].sort((a, b) =>
    a.companyName.localeCompare(b.companyName),
  );
  const existing = cache.clientsById[client.id];
  return {
    ...cache,
    clients,
    clientsById: { ...cache.clientsById, [client.id]: existing ? { ...existing, client } : { client, jobs: [], totalBilledCents: 0 } },
  };
}

function putJob(cache: OrgCache, job: Job): OrgCache {
  const jobs = [job, ...(cache.jobs ?? []).filter((item) => item.id !== job.id)];
  return { ...cache, jobs, jobsById: { ...cache.jobsById, [job.id]: job } };
}

function putTech(cache: OrgCache, tech: Technician): OrgCache {
  const technicians = [...(cache.technicians ?? []).filter((item) => item.id !== tech.id), tech].sort((a, b) => a.name.localeCompare(b.name));
  return { ...cache, technicians };
}

function putDoc(cache: OrgCache, doc: DocumentRecord): OrgCache {
  const documents = [doc, ...(cache.documents ?? []).filter((item) => item.id !== doc.id)];
  return { ...cache, documents, documentsById: { ...cache.documentsById, [doc.id]: doc } };
}

function docTotals(doc: DocumentRecord, cache: OrgCache): DocumentRecord {
  const items = (doc.lineItems ?? []) as LineItem[];
  const totals = computeTotals(items, Boolean(doc.vatEnabled), Number(doc.vatPercent) || 0, Number(doc.discountCents) || 0, doc.taxPricing ?? cache.branding?.taxPricing, cache.branding?.taxLabel ?? "Tax");
  return { ...doc, ...totals, amountInWords: amountInWords(totals.totalCents, cache.branding?.currency ?? "GBP") };
}

function pending<T>(record: T): T & Pending {
  return { ...record, _pendingSync: true };
}

/** Apply one queued mutation to a cache snapshot and return the synthetic API response. */
export function applyMutation(cache: OrgCache, item: OutboxItem): { cache: OrgCache; response: unknown } {
  const info = classifyPath(item.path);
  const body = (item.body ?? {}) as AnyRecord;
  const orgId = item.orgId ?? cache.branding?.organizationId ?? "";
  const now = stamp();
  if (!info) return { cache, response: { ok: true } };
  const { entityType, id, action, subId } = info;

  if (entityType === "client") {
    if (item.method === "POST") {
      const client = pending({
        id: item.tempId ?? item.id,
        organizationId: orgId,
        companyName: str(body.companyName, "New client"),
        contactPerson: str(body.contactPerson),
        phone: str(body.phone),
        email: str(body.email),
        address: str(body.address),
        kraPin: str(body.kraPin),
        notes: str(body.notes),
        createdAt: now,
        updatedAt: now,
      } as Client);
      return { cache: putClient(cache, client), response: client };
    }
    if (!id) return { cache, response: { ok: true } };
    if (item.method === "DELETE") {
      const clientsById = { ...cache.clientsById };
      delete clientsById[id];
      return {
        cache: { ...cache, clients: cache.clients?.filter((client) => client.id !== id) ?? null, clientsById },
        response: { ok: true },
      };
    }
    const existing = findClient(cache, id);
    if (!existing) return { cache, response: { id, ...body } };
    const updated = pending({ ...existing, ...body, id, updatedAt: now } as Client);
    return { cache: putClient(cache, updated), response: updated };
  }

  if (entityType === "technician") {
    if (item.method === "POST") {
      const tech = pending({
        id: item.tempId ?? item.id,
        organizationId: orgId,
        name: str(body.name, "New technician"),
        trade: str(body.trade),
        phone: str(body.phone),
        rateKes: typeof body.rateKes === "number" ? body.rateKes : 0,
        rateUnit: (body.rateUnit as Technician["rateUnit"]) ?? "daily",
        availability: (body.availability as Technician["availability"]) ?? "available",
        notes: str(body.notes),
        email: str(body.email),
        userId: null,
        createdAt: now,
        updatedAt: now,
      } as Technician);
      return { cache: putTech(cache, tech), response: tech };
    }
    if (!id) return { cache, response: { ok: true } };
    if (item.method === "DELETE") {
      const strip = (job: Job): Job =>
        job.technicians?.some((tech) => tech.id === id) ? { ...job, technicians: job.technicians.filter((tech) => tech.id !== id) } : job;
      const jobsById: Record<string, Job> = {};
      for (const [key, job] of Object.entries(cache.jobsById)) jobsById[key] = strip(job);
      return {
        cache: {
          ...cache,
          technicians: cache.technicians?.filter((tech) => tech.id !== id) ?? null,
          jobs: cache.jobs?.map(strip) ?? null,
          jobsById,
        },
        response: { ok: true },
      };
    }
    const existing = findTech(cache, id);
    if (!existing) return { cache, response: { id, ...body } };
    const updated = pending({ ...existing, ...body, id, updatedAt: now } as Technician);
    let next = putTech(cache, updated);
    const refresh = (job: Job): Job =>
      job.technicians?.some((tech) => tech.id === id)
        ? { ...job, technicians: job.technicians.map((tech) => (tech.id === id ? { ...tech, ...updated } : tech)) }
        : job;
    const jobsById: Record<string, Job> = {};
    for (const [key, job] of Object.entries(next.jobsById)) jobsById[key] = refresh(job);
    next = { ...next, jobs: next.jobs?.map(refresh) ?? null, jobsById };
    return { cache: next, response: updated };
  }

  if (entityType === "job") {
    if (item.method === "POST" && !id) {
      const clientId = typeof body.clientId === "string" ? body.clientId : null;
      const job = pending({
        id: item.tempId ?? item.id,
        organizationId: orgId,
        code: "Pending",
        title: str(body.title, "New job"),
        clientId,
        status: (body.status as Job["status"]) ?? "lead",
        siteAddress: str(body.siteAddress),
        siteNotes: str(body.siteNotes),
        summary: str(body.summary),
        priority: (body.priority as Job["priority"]) ?? "normal",
        createdAt: now,
        updatedAt: now,
        client: findClient(cache, clientId),
        technicians: [],
        documents: [],
      } as Job);
      return { cache: putJob(cache, job), response: job };
    }
    if (!id) return { cache, response: { ok: true } };
    const existing = findJob(cache, id);
    if (item.method === "DELETE" && !action) {
      const jobsById = { ...cache.jobsById };
      delete jobsById[id];
      return { cache: { ...cache, jobs: cache.jobs?.filter((job) => job.id !== id) ?? null, jobsById }, response: { ok: true } };
    }
    if (!existing) return { cache, response: { id, ...body } };
    let updated: Job;
    if (action === "assign" && item.method === "POST") {
      const tech = findTech(cache, str(body.technicianId));
      const list = existing.technicians ?? [];
      updated = { ...existing, technicians: tech && !list.some((item2) => item2.id === tech.id) ? [...list, tech] : list };
    } else if (action === "assign" && item.method === "DELETE") {
      updated = { ...existing, technicians: (existing.technicians ?? []).filter((tech) => tech.id !== subId) };
    } else {
      const clientId = body.clientId === undefined ? existing.clientId : (body.clientId as string | null);
      updated = { ...existing, ...body, id, clientId, client: findClient(cache, clientId), updatedAt: now } as Job;
    }
    const marked = pending(updated);
    return { cache: putJob(cache, marked), response: marked };
  }

  // documents
  if (item.method === "POST" && !id) {
    const type = (body.type as DocumentRecord["type"]) ?? "invoice";
    const brand = cache.branding;
    const vatEnabled = typeof body.vatEnabled === "boolean" ? body.vatEnabled : type === "invoice" || type === "quotation";
    const base = {
      id: item.tempId ?? item.id,
      organizationId: orgId,
      number: "Pending",
      type,
      template: (body.template as DocumentRecord["template"]) ?? brand?.defaultTemplate ?? "A",
      status: (body.status as DocumentRecord["status"]) ?? "draft",
      jobId: typeof body.jobId === "string" ? body.jobId : null,
      clientId: typeof body.clientId === "string" ? body.clientId : null,
      title: str(body.title) || "Pending sync",
      issueDate: str(body.issueDate) || now.slice(0, 10),
      dueDate: (body.dueDate as string | null) ?? null,
      validityDate: (body.validityDate as string | null) ?? null,
      invoiceKind: (body.invoiceKind as DocumentRecord["invoiceKind"]) ?? (type === "invoice" ? "tax" : null),
      letterheadMode: (body.letterheadMode as DocumentRecord["letterheadMode"]) ?? "letter",
      vatEnabled,
      vatPercent: typeof body.vatPercent === "number" ? body.vatPercent : (brand?.vatPercent ?? 20),
      supplyDate: typeof body.supplyDate === "string" ? body.supplyDate : null,
      taxPricing: (body.taxPricing as DocumentRecord["taxPricing"]) ?? brand?.taxPricing ?? "exclusive",
      taxBreakdown: [],
      subtotalCents: 0,
      vatCents: 0,
      totalCents: 0,
      amountInWords: "",
      discountCents: typeof body.discountCents === "number" ? body.discountCents : 0,
      notes: str(body.notes),
      terms: str(body.terms),
      body: str(body.body),
      recipientName: str(body.recipientName),
      recipientAddress: str(body.recipientAddress),
      reference: str(body.reference),
      subject: str(body.subject),
      signatoryName: str(body.signatoryName),
      signatoryTitle: str(body.signatoryTitle),
      workCompleted: str(body.workCompleted),
      technicianLead: str(body.technicianLead),
      clientRepresentative: str(body.clientRepresentative),
      lineItems: Array.isArray(body.lineItems) ? (body.lineItems as LineItem[]) : [],
      createdAt: now,
      updatedAt: now,
    } as DocumentRecord;
    const doc = pending(docTotals(base, cache));
    return { cache: putDoc(cache, doc), response: doc };
  }
  if (!id) return { cache, response: { ok: true } };
  const existing = findDoc(cache, id);
  if (item.method === "DELETE") {
    const documentsById = { ...cache.documentsById };
    delete documentsById[id];
    return { cache: { ...cache, documents: cache.documents?.filter((doc) => doc.id !== id) ?? null, documentsById }, response: { ok: true } };
  }
  if (action === "duplicate" || action === "convert") {
    if (!existing) return { cache, response: { id: item.tempId ?? item.id } };
    const type: DocumentRecord["type"] = action === "convert" ? "invoice" : existing.type;
    const copy = pending(
      docTotals(
        {
          ...existing,
          id: item.tempId ?? item.id,
          number: "Pending",
          type,
          status: "draft",
          title: action === "duplicate" ? `${existing.title} (copy)` : existing.title,
          invoiceKind: type === "invoice" ? (existing.invoiceKind ?? "tax") : existing.invoiceKind,
          client: undefined,
          job: undefined,
          createdAt: now,
          updatedAt: now,
        },
        cache,
      ),
    );
    return { cache: putDoc(cache, copy), response: copy };
  }
  if (!existing) return { cache, response: { id, ...body } };
  const merged = { ...existing, ...body, id, updatedAt: now } as DocumentRecord;
  const updated = pending(docTotals(merged, cache));
  return { cache: putDoc(cache, updated), response: updated };
}

export function mutationLabel(method: string, path: string, body: Record<string, unknown> | null): string {
  const info = classifyPath(path);
  if (!info) return `${method} ${path}`;
  const cache = readCurrentOrgCache();
  const noun = info.entityType === "technician" ? "technician" : info.entityType;
  const nameOf = (): string => {
    if (body) {
      const candidate = body.companyName ?? body.title ?? body.name;
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    if (!info.id) return "";
    if (info.entityType === "client") return findClient(cache, info.id)?.companyName ?? "";
    if (info.entityType === "job") return findJob(cache, info.id)?.title ?? "";
    if (info.entityType === "technician") return findTech(cache, info.id)?.name ?? "";
    const doc = findDoc(cache, info.id);
    return doc ? doc.title || doc.number : "";
  };
  const name = nameOf();
  const suffix = name ? `: ${name}` : "";
  if (info.action === "assign") return method === "DELETE" ? `Unassign technician` : `Assign technician`;
  if (info.action === "duplicate") return `Duplicate document${suffix}`;
  if (info.action === "convert") return `Convert quote to invoice${suffix}`;
  if (method === "POST") return `New ${noun}${suffix}`;
  if (method === "DELETE") return `Delete ${noun}${suffix}`;
  return `Edit ${noun}${suffix}`;
}

/** Optimistically apply a new queued mutation to the stored org cache and return the synthetic response. */
export function applyQueuedMutation(item: OutboxItem): unknown {
  const cache = readCurrentOrgCache();
  const result = applyMutation(cache, item);
  writeCurrentOrgCache(result.cache);
  return result.response;
}

function mapRecordIds<T extends { id: string }>(record: T, map: Record<string, string>): T {
  const next: AnyRecord = { ...record, id: resolveId(record.id, map) };
  for (const key of ["clientId", "jobId"]) {
    const value = next[key];
    if (typeof value === "string" && map[value]) next[key] = resolveId(value, map);
  }
  const client = next.client as Client | null | undefined;
  if (client && map[client.id]) next.client = { ...client, id: resolveId(client.id, map) };
  const job = next.job as Job | null | undefined;
  if (job && map[job.id]) next.job = { ...job, id: resolveId(job.id, map) };
  const techs = next.technicians as Technician[] | undefined;
  if (Array.isArray(techs)) next.technicians = techs.map((tech) => (map[tech.id] ? { ...tech, id: resolveId(tech.id, map) } : tech));
  return next as unknown as T;
}

/** Replace synced temp ids with real server ids, keeping temp-id aliases for open detail pages. */
export function remapCacheIds(cache: OrgCache, map: Record<string, string>): OrgCache {
  if (Object.keys(map).length === 0) return cache;
  const clients = cache.clients?.map((client) => mapRecordIds(client, map)) ?? null;
  const jobs = cache.jobs?.map((job) => mapRecordIds(job, map)) ?? null;
  const technicians = cache.technicians?.map((tech) => mapRecordIds(tech, map)) ?? null;
  const documents = cache.documents?.map((doc) => mapRecordIds(doc, map)) ?? null;
  const jobsById: Record<string, Job> = {};
  for (const [key, job] of Object.entries(cache.jobsById)) {
    const mapped = mapRecordIds(job, map);
    jobsById[resolveId(key, map)] = mapped;
    if (isTempId(key)) jobsById[key] = mapped;
  }
  const documentsById: Record<string, DocumentRecord> = {};
  for (const [key, doc] of Object.entries(cache.documentsById)) {
    const mapped = mapRecordIds(doc, map);
    documentsById[resolveId(key, map)] = mapped;
    if (isTempId(key)) documentsById[key] = mapped;
  }
  const clientsById: OrgCache["clientsById"] = {};
  for (const [key, detail] of Object.entries(cache.clientsById)) {
    const mapped = { ...detail, client: mapRecordIds(detail.client, map), jobs: detail.jobs.map((job) => mapRecordIds(job, map)) };
    clientsById[resolveId(key, map)] = mapped;
    if (isTempId(key)) clientsById[key] = mapped;
  }
  const dashboard = cache.dashboard
    ? {
        ...cache.dashboard,
        recentJobs: cache.dashboard.recentJobs.map((job) => mapRecordIds(job, map)),
        recentDocuments: cache.dashboard.recentDocuments.map((doc) => mapRecordIds(doc, map)),
      }
    : null;
  return { ...cache, clients, jobs, technicians, documents, jobsById, documentsById, clientsById, dashboard };
}

/** Overlay queued (not yet synced) mutations on top of server/cached data, marking them pending. */
export function overlayOutbox(cache: OrgCache, items: OutboxItem[]): OrgCache {
  const map = readIdMap();
  let next = remapCacheIds(cache, map);
  // Drop stale pending flags left in storage by earlier overlays; queued items re-mark theirs below.
  const clear = <T,>(record: T): T => {
    if (record && typeof record === "object" && (record as { _pendingSync?: boolean })._pendingSync) {
      const copy = { ...record } as T & { _pendingSync?: boolean };
      delete copy._pendingSync;
      return copy;
    }
    return record;
  };
  const clearJob = (job: Job): Job => {
    const base = clear(job);
    return base.technicians ? { ...base, technicians: base.technicians.map(clear) } : base;
  };
  const jobsById: Record<string, Job> = {};
  for (const [key, job] of Object.entries(next.jobsById)) jobsById[key] = clearJob(job);
  const documentsById: Record<string, DocumentRecord> = {};
  for (const [key, doc] of Object.entries(next.documentsById)) documentsById[key] = clear(doc);
  const clientsById: OrgCache["clientsById"] = {};
  for (const [key, detail] of Object.entries(next.clientsById)) clientsById[key] = { ...detail, client: clear(detail.client) };
  next = {
    ...next,
    clients: next.clients?.map(clear) ?? null,
    jobs: next.jobs?.map(clearJob) ?? null,
    technicians: next.technicians?.map(clear) ?? null,
    documents: next.documents?.map(clear) ?? null,
    jobsById,
    documentsById,
    clientsById,
  };
  for (const item of items) {
    const path = item.path.replace(/offline_\d+_[a-z0-9]+/g, (match) => (map[match] ? resolveId(match, map) : match));
    const body = item.body ? (JSON.parse(JSON.stringify(item.body).replace(/offline_\d+_[a-z0-9]+/g, (match) => (map[match] ? resolveId(match, map) : match))) as Record<string, unknown>) : null;
    next = applyMutation(next, { ...item, path, body }).cache;
  }
  return next;
}

export function persistRemap(map: Record<string, string>) {
  const orgId = orgCacheKey();
  if (!orgId) return;
  writeOrgCache(orgId, remapCacheIds(readOrgCache(orgId), map));
}
