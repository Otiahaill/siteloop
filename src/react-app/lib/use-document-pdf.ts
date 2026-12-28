import { useEffect, useRef, useState } from "react";
import { renderA4PdfBlob } from "../pdf";
import type { Branding, DocumentRecord, Job, Technician } from "../../shared/types";

/**
 * Generates the single PDF blob for a document, debounced against edits.
 * The preview, download, share and print all consume this same blob so they
 * can never diverge.
 */
export function useDocumentPdf(
  document: DocumentRecord,
  branding: Branding,
  job?: Job | null,
  technicians: Technician[] = []
) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef({ document, branding, job, technicians });
  inputs.current = { document, branding, job, technicians };

  const key = [
    document.id,
    document.updatedAt ?? document.number,
    branding?.primaryColor ?? "",
    branding?.logoUrl ?? "",
    job?.id ?? "",
    document.template,
  ].join("|");

  useEffect(() => {
    if (!branding) return;
    let cancelled = false;
    setGenerating(true);
    const timer = setTimeout(() => {
      const { document: doc, branding: b, job: j, technicians: t } = inputs.current;
      renderA4PdfBlob(doc, b, j, t)
        .then((next: Blob) => {
          if (cancelled) return;
          setBlob(next);
          setError(null);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : "PDF generation failed");
        })
        .finally(() => {
          if (!cancelled) setGenerating(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { blob, generating, error };
}