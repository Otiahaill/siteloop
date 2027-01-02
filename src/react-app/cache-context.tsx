import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Branding, Client, DashboardPayload, DocumentRecord, Job, Technician } from "../shared/types";
import { jobsFromPayload, type JobsPagePayload } from "../shared/jobs-page";
import { get } from "./api";
import {
  clearAllOrgCaches,
  clearOrgCache,
  emptyCache,
  readOrgCache,
  sameJson,
  writeOrgCache,
  type ClientDetail,
  type OrgCache,
} from "./cache";
import { useSession } from "./session";
import { listOutbox, readIdMap, subscribeOffline, type OutboxItem } from "./lib/offline-queue";
import { overlayOutbox, persistRemap } from "./lib/offline-apply";

type CacheContextValue = {
  cache: OrgCache;
  offline: boolean;
  prefetch: () => Promise<void>;
  revalidateDashboard: () => Promise<DashboardPayload | null>;
  revalidateJobs: (options?: { all?: boolean; status?: string; q?: string }) => Promise<JobsPagePayload | null>;
  loadMoreJobs: (options?: { status?: string; q?: string }) => Promise<JobsPagePayload | null>;
  revalidateClients: () => Promise<Client[] | null>;
  revalidateTechnicians: () => Promise<Technician[] | null>;
  revalidateDocuments: () => Promise<DocumentRecord[] | null>;
  revalidateBranding: () => Promise<Branding | null>;
  revalidateJob: (id: string) => Promise<Job | null>;
  revalidateClient: (id: string) => Promise<ClientDetail | null>;
  revalidateDocument: (id: string) => Promise<DocumentRecord | null>;
  upsertJob: (job: Job) => void;
  upsertClient: (client: Client) => void;
  upsertTechnician: (tech: Technician) => void;
  upsertDocument: (doc: DocumentRecord) => void;
  removeClient: (id: string) => void;
  removeTechnician: (id: string) => void;
  setBrandingCache: (branding: Branding) => void;
};

const CacheContext = createContext<CacheContextValue | null>(null);

export function CacheProvider({ children }: { children: ReactNode }) {
  const { user, organizationId, branding, role } = useSession();
  const [cache, setCache] = useState<OrgCache>(() => emptyCache());
  const [offline, setOffline] = useState(false);
  const orgRef = useRef<string | null>(null);
  const outboxRef = useRef<OutboxItem[]>([]);

  const commit = useCallback((orgId: string, updater: (current: OrgCache) => OrgCache) => {
    const updated = updater(readOrgCache(orgId));
    const next = writeOrgCache(orgId, overlayOutbox(updated, outboxRef.current));
    if (orgRef.current === orgId) setCache(next);
    return next;
  }, []);

  const markNetwork = (ok: boolean) => setOffline(!ok);

  const prefetch = useCallback(async () => {
    const orgId = organizationId;
    if (!orgId || !user) return;
    if (role === "technician") return;
    const results = await Promise.allSettled([
      get<DashboardPayload>("/api/dashboard"),
      get<JobsPagePayload>("/api/jobs?limit=50"),
      get<Client[]>("/api/clients"),
      get<Technician[]>("/api/technicians"),
      get<DocumentRecord[]>("/api/documents"),
      get<Branding>("/api/branding"),
    ]);
    const failed = results.some((result) => result.status === "rejected");
    markNetwork(!failed);
    commit(orgId, (current) => {
      const next = { ...current };
      if (results[0].status === "fulfilled" && !sameJson(current.dashboard, results[0].value)) next.dashboard = results[0].value;
      if (results[1].status === "fulfilled") {
        const page = results[1].value;
        const jobs = jobsFromPayload(page);
        if (!sameJson(current.jobs, jobs) || current.jobsNextCursor !== (page.nextCursor ?? null)) {
          next.jobs = jobs;
          next.jobsNextCursor = page.nextCursor ?? null;
          next.jobsById = { ...current.jobsById };
          for (const job of jobs) next.jobsById[job.id] = job;
        }
      }
      if (results[2].status === "fulfilled" && !sameJson(current.clients, results[2].value)) next.clients = results[2].value;
      if (results[3].status === "fulfilled" && !sameJson(current.technicians, results[3].value)) next.technicians = results[3].value;
      if (results[4].status === "fulfilled" && !sameJson(current.documents, results[4].value)) {
        next.documents = results[4].value;
        next.documentsById = { ...current.documentsById };
        for (const doc of results[4].value) next.documentsById[doc.id] = { ...next.documentsById[doc.id], ...doc };
      }
      if (results[5].status === "fulfilled" && !sameJson(current.branding, results[5].value)) next.branding = results[5].value;
      return next;
    });
  }, [commit, organizationId, user, role]);

  useEffect(() => {
    if (!user || !organizationId) {
      orgRef.current = null;
      setCache(emptyCache());
      return;
    }
    if (orgRef.current && orgRef.current !== organizationId) {
      clearOrgCache(orgRef.current);
    }
    orgRef.current = organizationId;
    const stored = overlayOutbox(readOrgCache(organizationId), outboxRef.current);
    setCache(branding && !stored.branding ? { ...stored, branding } : stored);
    void listOutbox().then((items) => {
      outboxRef.current = items;
      if (orgRef.current !== organizationId) return;
      const fresh = overlayOutbox(readOrgCache(organizationId), items);
      setCache(branding && !fresh.branding ? { ...fresh, branding } : fresh);
    });
    void prefetch();
  }, [user, organizationId, prefetch]);

  const revalidate = useCallback(
    async <T,>(loader: () => Promise<T>, apply: (current: OrgCache, value: T) => OrgCache): Promise<T | null> => {
      const orgId = organizationId;
      if (!orgId) return null;
      try {
        const value = await loader();
        markNetwork(true);
        commit(orgId, (current) => apply(current, value));
        return value;
      } catch {
        markNetwork(false);
        return null;
      }
    },
    [commit, organizationId],
  );

  const methods = useMemo(
    () => ({
      prefetch,
      revalidateDashboard: () =>
        revalidate(() => get<DashboardPayload>("/api/dashboard"), (current, dashboard) =>
          sameJson(current.dashboard, dashboard) ? current : { ...current, dashboard },
        ),
      revalidateJobs: (options?: { all?: boolean; status?: string; q?: string }) =>
        revalidate(
          async () => {
            const params = new URLSearchParams({ limit: "50" });
            if (options?.status && options.status !== "all") params.set("status", options.status);
            if (options?.q) params.set("q", options.q);
            const first = await get<JobsPagePayload>(`/api/jobs?${params.toString()}`);
            if (!options?.all) return first;
            const items = [...first.items];
            let cursor = first.nextCursor;
            while (cursor) {
              params.set("cursor", cursor);
              const page = await get<JobsPagePayload>(`/api/jobs?${params.toString()}`);
              items.push(...page.items);
              cursor = page.nextCursor;
            }
            return { items, nextCursor: null };
          },
          (current, page) => {
            const jobs = jobsFromPayload(page);
            if (sameJson(current.jobs, jobs) && current.jobsNextCursor === (page.nextCursor ?? null)) return current;
            const jobsById = { ...current.jobsById };
            for (const job of jobs) jobsById[job.id] = job;
            return { ...current, jobs, jobsById, jobsNextCursor: page.nextCursor ?? null };
          },
        ),
      loadMoreJobs: (options?: { status?: string; q?: string }) =>
        revalidate(
          async () => {
            const orgId = organizationId;
            const cursor = orgId ? readOrgCache(orgId).jobsNextCursor : null;
            if (!cursor) return { items: orgId ? (readOrgCache(orgId).jobs ?? []) : [], nextCursor: null };
            const params = new URLSearchParams({ limit: "50", cursor });
            if (options?.status && options.status !== "all") params.set("status", options.status);
            if (options?.q) params.set("q", options.q);
            const page = await get<JobsPagePayload>(`/api/jobs?${params.toString()}`);
            const existing = orgId ? (readOrgCache(orgId).jobs ?? []) : [];
            const seen = new Set(existing.map((job) => job.id));
            return { items: [...existing, ...page.items.filter((job) => !seen.has(job.id))], nextCursor: page.nextCursor };
          },
          (current, page) => {
            const jobs = jobsFromPayload(page);
            const jobsById = { ...current.jobsById };
            for (const job of jobs) jobsById[job.id] = job;
            return { ...current, jobs, jobsById, jobsNextCursor: page.nextCursor ?? null };
          },
        ),
      revalidateClients: () =>
        revalidate(() => get<Client[]>("/api/clients"), (current, clients) =>
          sameJson(current.clients, clients) ? current : { ...current, clients },
        ),
      revalidateTechnicians: () =>
        revalidate(() => get<Technician[]>("/api/technicians"), (current, technicians) =>
          sameJson(current.technicians, technicians) ? current : { ...current, technicians },
        ),
      revalidateDocuments: () =>
        revalidate(() => get<DocumentRecord[]>("/api/documents"), (current, documents) => {
          if (sameJson(current.documents, documents)) return current;
          const documentsById = { ...current.documentsById };
          for (const doc of documents) documentsById[doc.id] = { ...documentsById[doc.id], ...doc };
          return { ...current, documents, documentsById };
        }),
      revalidateBranding: () =>
        revalidate(() => get<Branding>("/api/branding"), (current, nextBranding) =>
          sameJson(current.branding, nextBranding) ? current : { ...current, branding: nextBranding },
        ),
      revalidateJob: (id: string) =>
        revalidate(() => get<Job>(`/api/jobs/${id}`), (current, job) => ({ ...current, jobsById: { ...current.jobsById, [job.id]: job } })),
      revalidateClient: (id: string) =>
        revalidate(() => get<ClientDetail>(`/api/clients/${id}`), (current, detail) => ({
          ...current,
          clientsById: { ...current.clientsById, [detail.client.id]: detail },
        })),
      revalidateDocument: (id: string) =>
        revalidate(() => get<DocumentRecord>(`/api/documents/${id}`), (current, doc) => ({
          ...current,
          documentsById: { ...current.documentsById, [doc.id]: doc },
        })),
      upsertJob: (job: Job) => {
        if (!organizationId) return;
        commit(organizationId, (current) => {
          const jobs = current.jobs ? [job, ...current.jobs.filter((item) => item.id !== job.id)] : [job];
          return { ...current, jobs, jobsById: { ...current.jobsById, [job.id]: job } };
        });
      },
      upsertClient: (client: Client) => {
        if (!organizationId) return;
        commit(organizationId, (current) => {
          const clients = current.clients
            ? [client, ...current.clients.filter((item) => item.id !== client.id)].sort((a, b) => a.companyName.localeCompare(b.companyName))
            : [client];
          const existing = current.clientsById[client.id];
          return {
            ...current,
            clients,
            clientsById: { ...current.clientsById, [client.id]: existing ? { ...existing, client } : { client, jobs: [], totalBilledCents: 0 } },
          };
        });
      },
      upsertTechnician: (tech: Technician) => {
        if (!organizationId) return;
        commit(organizationId, (current) => {
          const technicians = current.technicians
            ? [...current.technicians.filter((item) => item.id !== tech.id), tech].sort((a, b) => a.name.localeCompare(b.name))
            : [tech];
          return { ...current, technicians };
        });
      },
      upsertDocument: (doc: DocumentRecord) => {
        if (!organizationId) return;
        commit(organizationId, (current) => {
          const documents = current.documents ? [doc, ...current.documents.filter((item) => item.id !== doc.id)] : [doc];
          return { ...current, documents, documentsById: { ...current.documentsById, [doc.id]: doc } };
        });
      },
      removeClient: (id: string) => {
        if (!organizationId) return;
        commit(organizationId, (current) => {
          const clientsById = { ...current.clientsById };
          delete clientsById[id];
          return { ...current, clients: current.clients?.filter((item) => item.id !== id) ?? null, clientsById };
        });
      },
      removeTechnician: (id: string) => {
        if (!organizationId) return;
        commit(organizationId, (current) => ({
          ...current,
          technicians: current.technicians?.filter((item) => item.id !== id) ?? null,
        }));
      },
      setBrandingCache: (nextBranding: Branding) => {
        if (!organizationId) return;
        commit(organizationId, (current) => ({ ...current, branding: nextBranding }));
      },
    }),
    [prefetch, revalidate, organizationId, commit],
  );

  useEffect(() => {
    const reload = () => {
      const orgId = orgRef.current;
      if (!orgId) return;
      void listOutbox().then((items) => {
        outboxRef.current = items;
        persistRemap(readIdMap());
        setCache(overlayOutbox(readOrgCache(orgId), items));
      });
    };
    const unsubscribe = subscribeOffline(reload);
    const onRefresh = () => {
      reload();
      void prefetch();
    };
    window.addEventListener("siteloop:cache-refresh", onRefresh);
    return () => {
      unsubscribe();
      window.removeEventListener("siteloop:cache-refresh", onRefresh);
    };
  }, [prefetch]);

  const value = useMemo<CacheContextValue>(() => ({ cache, offline, ...methods }), [cache, offline, methods]);

  return <CacheContext.Provider value={value}>{children}</CacheContext.Provider>;
}

export function useCache() {
  const ctx = useContext(CacheContext);
  if (!ctx) throw new Error("CacheProvider missing");
  return ctx;
}

export function clearCacheOnLogout() {
  clearAllOrgCaches();
}
