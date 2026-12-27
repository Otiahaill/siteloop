// Offline outbox + read-through GET cache for SiteLedger.
// IndexedDB ("siteledger-offline-db") with a localStorage fallback.

export type OutboxMethod = "POST" | "PUT" | "PATCH" | "DELETE";
export type EntityType = "client" | "job" | "technician" | "document" | "other";

export type OutboxItem = {
  id: string;
  createdAt: number;
  method: OutboxMethod;
  path: string;
  body: Record<string, unknown> | null;
  entityType: EntityType;
  tempId: string | null;
  label: string;
  retries: number;
  lastError: string | null;
  orgId: string | null;
};

export type ApiFetch = <T>(path: string, init?: RequestInit) => Promise<T>;

const DB_NAME = "siteledger-offline-db";
const OUTBOX = "outbox";
const KV = "kv";
const LS_OUTBOX = "siteledger-outbox";
const LS_KV_PREFIX = "siteledger-offline-kv:";
const LS_IDMAP = "siteledger-offline-idmap";

type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;

export function subscribeOffline(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOfflineVersion() {
  return version;
}

function notify() {
  version += 1;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Listener errors must not break the queue.
    }
  });
}

export function notifyNetworkChange() {
  notify();
}

function uuid() {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function makeTempId() {
  return `offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isTempId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("offline_");
}

// ---------- storage ----------

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: "id" });
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbRequest<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(store, mode);
      const request = run(tx.objectStore(store));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    } catch (error) {
      reject(error);
    }
  });
}

function lsRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function lsWrite(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota/private mode.
  }
}

async function outboxAll(): Promise<OutboxItem[]> {
  const db = await openDb();
  let items: OutboxItem[];
  if (db) {
    try {
      items = await idbRequest<OutboxItem[]>(db, OUTBOX, "readonly", (store) => store.getAll());
    } catch {
      items = lsRead<OutboxItem[]>(LS_OUTBOX, []);
    }
  } else {
    items = lsRead<OutboxItem[]>(LS_OUTBOX, []);
  }
  return items.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

async function outboxPut(item: OutboxItem) {
  const db = await openDb();
  if (db) {
    try {
      await idbRequest(db, OUTBOX, "readwrite", (store) => store.put(item));
      return;
    } catch {
      // fall back
    }
  }
  const items = lsRead<OutboxItem[]>(LS_OUTBOX, []).filter((existing) => existing.id !== item.id);
  items.push(item);
  lsWrite(LS_OUTBOX, items);
}

async function outboxDelete(id: string) {
  const db = await openDb();
  if (db) {
    try {
      await idbRequest(db, OUTBOX, "readwrite", (store) => store.delete(id));
      return;
    } catch {
      // fall back
    }
  }
  lsWrite(
    LS_OUTBOX,
    lsRead<OutboxItem[]>(LS_OUTBOX, []).filter((existing) => existing.id !== id),
  );
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (db) {
    try {
      const value = await idbRequest<T | undefined>(db, KV, "readonly", (store) => store.get(key));
      if (value !== undefined) return value;
    } catch {
      // fall back
    }
  }
  return lsRead<T | undefined>(LS_KV_PREFIX + key, undefined);
}

async function kvSet(key: string, value: unknown) {
  const db = await openDb();
  if (db) {
    try {
      await idbRequest(db, KV, "readwrite", (store) => store.put(value, key));
      return;
    } catch {
      // fall back
    }
  }
  lsWrite(LS_KV_PREFIX + key, value);
}

// ---------- org + id map ----------

export function currentOrgId(): string | null {
  try {
    const raw = localStorage.getItem("siteledger-session");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { organizationId?: string };
    return parsed.organizationId ?? null;
  } catch {
    return null;
  }
}

export type IdMap = Record<string, string>;

export function readIdMap(): IdMap {
  return lsRead<IdMap>(LS_IDMAP, {});
}

function writeIdMap(map: IdMap) {
  lsWrite(LS_IDMAP, map);
}

export function resolveId(id: string, map: IdMap = readIdMap()): string {
  let current = id;
  for (let i = 0; i < 5 && map[current]; i += 1) current = map[current];
  return current;
}

function rewriteString(value: string, map: IdMap) {
  if (!value.includes("offline_")) return value;
  return value.replace(/offline_\d+_[a-z0-9]+/g, (match) => (map[match] ? resolveId(match, map) : match));
}

export function rewriteTempIds<T>(value: T, map: IdMap = readIdMap()): T {
  if (typeof value === "string") return rewriteString(value, map) as unknown as T;
  if (Array.isArray(value)) return value.map((entry) => rewriteTempIds(entry, map)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) out[key] = rewriteTempIds(entry, map);
    return out as T;
  }
  return value;
}

export function containsUnresolvedTempId(path: string, body: unknown, map: IdMap = readIdMap()) {
  const text = path + " " + (body ? JSON.stringify(body) : "");
  const matches = text.match(/offline_\d+_[a-z0-9]+/g) ?? [];
  return matches.some((match) => !map[match]);
}

// ---------- outbox API ----------

export async function listOutbox(): Promise<OutboxItem[]> {
  const orgId = currentOrgId();
  const items = await outboxAll();
  return orgId ? items.filter((item) => !item.orgId || item.orgId === orgId) : items;
}

export async function enqueueMutation(input: {
  method: OutboxMethod;
  path: string;
  body: Record<string, unknown> | null;
  entityType: EntityType;
  tempId?: string | null;
  label: string;
}): Promise<OutboxItem> {
  const item: OutboxItem = {
    id: uuid(),
    createdAt: Date.now() + Math.random() / 1000,
    method: input.method,
    path: input.path,
    body: input.body,
    entityType: input.entityType,
    tempId: input.tempId ?? null,
    label: input.label,
    retries: 0,
    lastError: null,
    orgId: currentOrgId(),
  };
  await outboxPut(item);
  notify();
  return item;
}

export async function removeOutboxItem(id: string) {
  await outboxDelete(id);
  notify();
}

export async function updateOutboxItem(id: string, patch: Partial<OutboxItem>) {
  const items = await outboxAll();
  const existing = items.find((item) => item.id === id);
  if (!existing) return;
  await outboxPut({ ...existing, ...patch, id });
  notify();
}

export type FlushResult = { synced: number; remaining: number; failed: number; idMap: IdMap };

let flushing: Promise<FlushResult> | null = null;
let syncing = false;
export function isSyncing() {
  return syncing;
}

function statusOf(error: unknown): number | null {
  if (error && typeof error === "object" && "status" in error && typeof (error as { status: unknown }).status === "number") {
    return (error as { status: number }).status;
  }
  return null;
}

export function isNetworkError(error: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (error instanceof TypeError) return true;
  if (error instanceof DOMException && error.name === "AbortError") return true;
  const status = statusOf(error);
  // Gateway/proxy failures while offline or during an outage.
  return status === 502 || status === 503 || status === 504 || status === 0;
}

export function flushOutbox(apiFetch: ApiFetch): Promise<FlushResult> {
  if (flushing) return flushing;
  flushing = doFlush(apiFetch).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function doFlush(apiFetch: ApiFetch): Promise<FlushResult> {
  const idMap = readIdMap();
  let synced = 0;
  let failed = 0;
  const orgId = currentOrgId();
  const items = (await outboxAll()).filter((item) => !orgId || !item.orgId || item.orgId === orgId);
  if (items.length === 0) return { synced, remaining: 0, failed, idMap };
  syncing = true;
  notify();
  try {
    for (const original of items) {
      const path = rewriteString(original.path, idMap);
      const body = original.body ? rewriteTempIds(original.body, idMap) : null;
      if (containsUnresolvedTempId(path, body, idMap)) {
        // Depends on a create that has not synced (e.g. it failed). Keep it queued.
        failed += 1;
        continue;
      }
      try {
        const result = await apiFetch<Record<string, unknown> | null>(path, {
          method: original.method,
          body: body && original.method !== "DELETE" ? JSON.stringify(body) : undefined,
        });
        if (original.tempId && result && typeof result.id === "string") {
          idMap[original.tempId] = result.id;
          writeIdMap(idMap);
        }
        await outboxDelete(original.id);
        synced += 1;
        notify();
      } catch (error) {
        const status = statusOf(error);
        if (original.method === "DELETE" && status === 404) {
          await outboxDelete(original.id);
          synced += 1;
          continue;
        }
        if (isNetworkError(error) || status === 401 || status === 403) {
          // Stop: keep FIFO order, retry later (or after signing in again).
          await outboxPut({
            ...original,
            path,
            body,
            retries: original.retries + 1,
            lastError: status === 401 ? "Sign in again to sync" : "Network unavailable",
          });
          break;
        }
        // Server rejected it (validation / missing record). Keep it visible with the error, continue with others.
        failed += 1;
        await outboxPut({
          ...original,
          path,
          body,
          retries: original.retries + 1,
          lastError: error instanceof Error ? error.message : "Sync failed",
        });
      }
    }
  } finally {
    syncing = false;
    notify();
  }
  const remaining = (await listOutbox()).length;
  return { synced, remaining, failed, idMap };
}

// ---------- read-through GET cache ----------

const CACHEABLE_GET = [/^\/api\/(clients|jobs|technicians|documents)(\/[^/?]+)?$/, /^\/api\/dashboard$/, /^\/api\/branding$/, /^\/api\/auth\/me$/];

export function isCacheableGet(path: string) {
  const clean = path.split("?")[0];
  return CACHEABLE_GET.some((pattern) => pattern.test(clean));
}

export async function cacheGetResponse(path: string, data: unknown) {
  const orgId = currentOrgId() ?? "anon";
  await kvSet(`${orgId}:${path}`, data);
  if (path === "/api/auth/me") await kvSet("me", data);
}

export async function readCachedGet<T>(path: string): Promise<T | undefined> {
  if (path === "/api/auth/me") {
    const me = await kvGet<T>("me");
    if (me !== undefined) return me;
  }
  const orgId = currentOrgId() ?? "anon";
  return kvGet<T>(`${orgId}:${path}`);
}
