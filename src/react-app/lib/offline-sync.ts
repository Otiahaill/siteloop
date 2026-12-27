import { useSyncExternalStore } from "react";
import { networkApi } from "../api";
import {
  flushOutbox,
  getOfflineVersion,
  listOutbox,
  notifyNetworkChange,
  subscribeOffline,
  type OutboxItem,
} from "./offline-queue";
import { persistRemap } from "./offline-apply";

export type SyncSnapshot = {
  online: boolean;
  syncing: boolean;
  pending: OutboxItem[];
  justSynced: boolean;
  version: number;
};

let snapshot: SyncSnapshot = {
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  syncing: false,
  pending: [],
  justSynced: false,
  version: 0,
};
const uiListeners = new Set<() => void>();
let started = false;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  uiListeners.forEach((listener) => listener());
}

function setSnapshot(patch: Partial<SyncSnapshot>) {
  snapshot = { ...snapshot, ...patch, version: snapshot.version + 1 };
  emit();
}

export async function refreshPending() {
  const pending = await listOutbox();
  setSnapshot({ pending, online: navigator.onLine });
}

function notifyCache() {
  window.dispatchEvent(new CustomEvent("siteledger:cache-refresh"));
}

export async function runSync(): Promise<void> {
  if (!navigator.onLine) {
    await refreshPending();
    return;
  }
  const before = (await listOutbox()).length;
  if (before === 0) {
    await refreshPending();
    return;
  }
  setSnapshot({ syncing: true });
  try {
    const result = await flushOutbox(networkApi);
    persistRemap(result.idMap);
    const pending = await listOutbox();
    const done = result.synced > 0 && pending.length === 0;
    setSnapshot({ syncing: false, pending, online: navigator.onLine, justSynced: done });
    if (result.synced > 0) notifyCache();
    if (done) {
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setSnapshot({ justSynced: false }), 2500);
    }
  } catch {
    setSnapshot({ syncing: false });
    await refreshPending();
  }
}

export function startOfflineSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  const refresh = () => {
    void refreshPending();
  };
  subscribeOffline(refresh);
  window.addEventListener("online", () => {
    notifyNetworkChange();
    setSnapshot({ online: true });
    void runSync();
  });
  window.addEventListener("offline", () => {
    notifyNetworkChange();
    setSnapshot({ online: false });
  });
  window.addEventListener("siteledger:queued", () => {
    void refreshPending().then(() => {
      if (navigator.onLine) void runSync();
    });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void runSync();
  });
  void refreshPending().then(() => {
    if (navigator.onLine) void runSync();
  });
  // Periodic retry for transient failures while the app stays open.
  window.setInterval(() => {
    if (navigator.onLine && snapshot.pending.length > 0 && !snapshot.syncing) void runSync();
  }, 60000);
}

function subscribe(listener: () => void) {
  uiListeners.add(listener);
  return () => {
    uiListeners.delete(listener);
  };
}

export function useSyncStatus() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export { getOfflineVersion };
