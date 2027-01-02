import { useEffect, useState } from "react";
import { listOutbox } from "../lib/offline-queue";
import { pendingUploadCount } from "../lib/pending-uploads";

async function unsyncedWorkQueued() {
  const outbox = await listOutbox();
  return outbox.length > 0 || pendingUploadCount() > 0;
}

export function UpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || window.location.protocol.startsWith("capacitor")) return;

    const watch = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting) setWaiting(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            setWaiting(registration.waiting ?? worker);
          }
        });
      });
    };

    void navigator.serviceWorker.getRegistration().then((registration) => {
      if (registration) watch(registration);
    });

    const onControllerChange = () => {
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  if (!waiting) return null;

  return (
    <div className="update-banner" role="status">
      <span>A new version of Site Loop is available — Refresh</span>
      <button
        className="btn btn-primary"
        type="button"
        onClick={() => {
          void unsyncedWorkQueued().then((queued) => {
            if (queued) {
              setBlocked(true);
              return;
            }
            waiting.postMessage({ type: "SKIP_WAITING" });
          });
        }}
      >
        Refresh
      </button>
      {blocked ? <small>Finish syncing queued uploads before refreshing.</small> : null}
    </div>
  );
}
