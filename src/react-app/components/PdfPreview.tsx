import { useEffect, useRef, useState } from "react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// pdf.js is loaded lazily so the app shell never depends on it at startup.
type Props = { blob: Blob | null; loadingText?: string };

export function PdfPreview({ blob, loadingText = "Generating PDF…" }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<any>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setStatus("loading");
      setPages(0);
      setPage(1);
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setError(null);
    (async () => {
      try {
        const pdfjsLib: typeof import("pdfjs-dist") = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
        const data = new Uint8Array(await blob.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        if (cancelled) return;
        pdfRef.current = pdf;
        setPages(pdf.numPages);
        setPage(1);
        await paint(0, 1);
        if (!cancelled) setStatus("ready");
      } catch (e) {
        if (!cancelled) {
          setStatus("error");
          setError(e instanceof Error ? e.message : "Could not open the generated PDF.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  async function paint(index: number, zoomLevel: number) {
    const root = hostRef.current;
    const pdf = pdfRef.current;
    if (!root || !pdf) return;
    root.innerHTML = "";
    const pdfPage = await pdf.getPage(index + 1);
    const base = pdfPage.getViewport({ scale: 1 });
    const width = root.clientWidth || 800;
    const scale = Math.max(0.3, (width / base.width) * 1.4 * zoomLevel);
    const viewport = pdfPage.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    const ctx = canvas.getContext("2d")!;
    await pdfPage.render({ canvasContext: ctx, viewport }).promise;
    canvas.style.display = "block";
    canvas.style.margin = "16px auto";
    root.appendChild(canvas);
  }

  useEffect(() => {
    if (status === "ready" && pdfRef.current) {
      paint(page - 1, zoom).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, zoom, status]);

  function go(delta: number) {
    const total = pages || pdfRef.current?.numPages || 1;
    const next = Math.max(1, Math.min(total, page + delta));
    setPage(next);
  }

  if (!blob) return <div className="pdp-state">{loadingText}</div>;
  if (status === "error") return <div className="pdp-state pdp-error" role="alert">{error}</div>;

  return (
    <div className="pdp" style={{ position: "relative", height: "min(70vh, 800px)" }}>
      <div className="pdp-toolbar">
        <button type="button" onClick={() => go(-1)} disabled={page <= 1} aria-label="Previous page">‹</button>
        <span className="mono">Page {page} / {pages || "…"}</span>
        <button type="button" onClick={() => go(1)} disabled={pages > 0 && page >= pages} aria-label="Next page">›</button>
        <button type="button" onClick={() => setZoom((z) => Math.min(3, z * 1.25))} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))} aria-label="Zoom out">−</button>
        <button type="button" onClick={() => setZoom(1)} aria-label="Zoom to 100%">100%</button>
        {status === "loading" && <span className="muted">Rendering PDF…</span>}
      </div>
      <div ref={hostRef} className="pdp-canvas" style={{ position: "absolute", inset: 0, overflow: "auto" }} />
      <p className="pdp-hint">Tip: use your browser’s find (Ctrl/Cmd+F) to search the PDF.</p>
    </div>
  );
}