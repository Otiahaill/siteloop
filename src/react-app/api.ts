import {
  cacheGetResponse,
  containsUnresolvedTempId,
  enqueueMutation,
  flushOutbox,
  isCacheableGet,
  isNetworkError,
  isSyncing,
  listOutbox,
  makeTempId,
  readCachedGet,
  readIdMap,
  rewriteTempIds,
  type OutboxMethod,
} from "./lib/offline-queue";
import { applyQueuedMutation, classifyPath, mutationLabel } from "./lib/offline-apply";
import { apiUrl } from "./lib/api-base";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parse(response: Response) {
  const text = await response.text();
  const data = text ? (JSON.parse(text) as { error?: string }) : {};
  if (!response.ok) throw new ApiError(response.status, data.error || "Request failed");
  return data;
}

/** Direct network request with no offline handling (used by the sync flusher). */
export async function networkApi<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(apiUrl(path), { ...init, headers, credentials: "include" });
  return (await parse(response)) as T;
}

function parseBody(init?: RequestInit): Record<string, unknown> | null {
  if (typeof init?.body !== "string") return null;
  try {
    const parsed = JSON.parse(init.body) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function queueOffline<T>(method: OutboxMethod, path: string, body: Record<string, unknown> | null): Promise<T> {
  const info = classifyPath(path);
  const creates = method === "POST" && info !== null && (info.id === null || info.action === "duplicate" || info.action === "convert");
  const item = await enqueueMutation({
    method,
    path,
    body,
    entityType: info?.entityType ?? "other",
    tempId: creates ? makeTempId() : null,
    label: mutationLabel(method, path, body),
  });
  const synthetic = applyQueuedMutation(item);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("siteloop:queued"));
  return synthetic as T;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();

  if (method === "GET") {
    const cacheable = isCacheableGet(path);
    if (cacheable && typeof navigator !== "undefined" && navigator.onLine === false) {
      const cached = await readCachedGet<T>(path);
      if (cached !== undefined) return cached;
    }
    try {
      const data = await networkApi<T>(path, init);
      if (cacheable) void cacheGetResponse(path, data);
      return data;
    } catch (error) {
      if (cacheable && isNetworkError(error) && !(error instanceof ApiError && error.status < 500)) {
        const cached = await readCachedGet<T>(path);
        if (cached !== undefined) return cached;
      }
      throw error;
    }
  }

  const info = classifyPath(path);
  if (!info || !(init?.body === undefined || typeof init.body === "string")) {
    return networkApi<T>(path, init);
  }

  // Swap temp ids that have already synced for their real server ids.
  const map = readIdMap();
  let target = rewriteTempIds(path, map);
  const body = rewriteTempIds(parseBody(init), map);
  const nextInit: RequestInit = { ...init, body: body && typeof init?.body === "string" ? JSON.stringify(body) : init?.body };

  const queueable = method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
  if (!queueable) return networkApi<T>(target, nextInit);

  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const pending = await listOutbox();
  if (offline || containsUnresolvedTempId(target, body, map) || (pending.length > 0 && !isSyncing())) {
    return queueOffline<T>(method as OutboxMethod, target, body);
  }
  if (pending.length > 0) {
    // A flush is running; keep order by queueing behind it.
    return queueOffline<T>(method as OutboxMethod, target, body);
  }

  try {
    return await networkApi<T>(target, nextInit);
  } catch (error) {
    if (isNetworkError(error) && !(error instanceof ApiError && error.status < 500)) {
      return queueOffline<T>(method as OutboxMethod, target, body);
    }
    throw error;
  }
}

export function syncNow() {
  return flushOutbox(networkApi);
}

export const get = <T>(path: string) => api<T>(path);
export const post = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });
