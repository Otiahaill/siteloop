import type { Branding, Client, DashboardPayload, DocumentRecord, Job, Technician } from "../shared/types";

export type ClientDetail = { client: Client; jobs: Job[]; totalBilledCents: number };

export type OrgCache = {
  dashboard: DashboardPayload | null;
  jobs: Job[] | null;
  jobsNextCursor: string | null;
  clients: Client[] | null;
  technicians: Technician[] | null;
  documents: DocumentRecord[] | null;
  branding: Branding | null;
  jobsById: Record<string, Job>;
  clientsById: Record<string, ClientDetail>;
  documentsById: Record<string, DocumentRecord>;
  savedAt: number;
};

const memory = new Map<string, OrgCache>();

function storageKey(orgId: string) {
  return `siteloop-cache:${orgId}`;
}

export function emptyCache(): OrgCache {
  return {
    dashboard: null,
    jobs: null,
    jobsNextCursor: null,
    clients: null,
    technicians: null,
    documents: null,
    branding: null,
    jobsById: {},
    clientsById: {},
    documentsById: {},
    savedAt: 0,
  };
}

export function readOrgCache(orgId: string): OrgCache {
  const hit = memory.get(orgId);
  if (hit) return hit;
  try {
    const raw = localStorage.getItem(storageKey(orgId));
    if (raw) {
      const parsed = JSON.parse(raw) as OrgCache;
      const next = { ...emptyCache(), ...parsed };
      memory.set(orgId, next);
      return next;
    }
  } catch {
    // Ignore corrupt cache and start clean.
  }
  const fresh = emptyCache();
  memory.set(orgId, fresh);
  return fresh;
}

export function writeOrgCache(orgId: string, cache: OrgCache) {
  const next = { ...cache, savedAt: Date.now() };
  memory.set(orgId, next);
  try {
    localStorage.setItem(storageKey(orgId), JSON.stringify(next));
  } catch {
    // Quota or private mode should not break the UI.
  }
  return next;
}

export function clearOrgCache(orgId: string | null) {
  if (!orgId) return;
  memory.delete(orgId);
  localStorage.removeItem(storageKey(orgId));
}

export function clearAllOrgCaches() {
  memory.clear();
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith("siteloop-cache:")) keys.push(key);
  }
  keys.forEach((key) => localStorage.removeItem(key));
}

export function sameJson(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
