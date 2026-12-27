import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { removeOutboxItem } from "../lib/offline-queue";
import { refreshPending, runSync, useSyncStatus } from "../lib/offline-sync";

export function SyncStatusPill() {
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const count = status.pending.length;

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  let label: string | null = null;
  let tone: "amber" | "steel" | "emerald" = "amber";
  if (!status.online) {
    label = count > 0 ? `Offline · ${count} pending` : "Offline";
  } else if (status.syncing) {
    label = `Syncing ${count || ""}…`.replace(" …", "…");
    tone = "steel";
  } else if (count > 0) {
    label = `${count} pending · Sync now`;
  } else if (status.justSynced) {
    label = "All synced";
    tone = "emerald";
  }

  if (!label && !open) return null;

  return (
    <div className="sync-wrap" ref={wrapRef}>
      {label ? (
        <button
          type="button"
          className={`sync-pill sync-${tone}`}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={`Sync status: ${label}`}
        >
          <span className="sync-dot" />
          {label}
        </button>
      ) : null}
      {open ? (
        <div className="sync-panel" role="dialog" aria-label="Pending sync">
          <div className="sync-panel-head">
            <strong>Sync</strong>
            <span className="muted">{status.online ? "Online" : "Offline — changes sync automatically when you're back online"}</span>
          </div>
          {count === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No changes waiting to sync.</p>
          ) : (
            <ul className="sync-list">
              {status.pending.map((item) => (
                <li key={item.id}>
                  <div>
                    <div>{item.label}</div>
                    <small className="muted">
                      {new Date(item.createdAt).toLocaleString()}
                      {item.lastError ? ` · ${item.lastError}` : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      void removeOutboxItem(item.id).then(() => {
                        void refreshPending();
                        window.dispatchEvent(new CustomEvent("siteledger:cache-refresh"));
                      });
                    }}
                  >
                    Discard
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="sync-panel-foot">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!status.online || status.syncing || count === 0}
              onClick={() => void runSync()}
            >
              <RefreshCw size={14} /> {status.syncing ? "Syncing…" : "Sync now"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PendingSyncTag({ pending }: { pending?: boolean }) {
  if (!pending) return null;
  return <span className="pending-sync-tag">Pending sync</span>;
}

export function isPending(record: unknown): boolean {
  return Boolean(record && typeof record === "object" && (record as { _pendingSync?: boolean })._pendingSync);
}
