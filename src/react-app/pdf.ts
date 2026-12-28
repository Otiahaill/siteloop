import { buildDocumentPdfBlob } from "./lib/pdf-document";
import type { Branding, DocumentRecord, Job, Technician } from "../shared/types";

/**
 * Shared PDF generation (both PWA and native shell).
 * The PDF is generated ONCE as a vector document — real text and vector
 * tables; only logos/stamps/signatures are images — and every action reuses
 * that blob. See lib/pdf-document.ts for the layout.
 */
export async function renderA4PdfBlob(
  document: DocumentRecord,
  branding: Branding,
  job?: Job | null,
  technicians: Technician[] = []
): Promise<Blob> {
  return buildDocumentPdfBlob({ document, branding, job, technicians });
}

/** PWA/Chrome: classic blob download via a temporary anchor. */
export function pwaDownloadPdf(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * PWA/Chrome share: the real PDF file via the Web Share API when the browser
 * supports sharing files, falling back to a text share and finally WhatsApp.
 */
export async function pwaSharePdf(
  filename: string,
  blob: Blob,
  title: string,
  text: string
): Promise<"pdf" | "text" | "link"> {
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title, text, files: [file] });
    return "pdf";
  }
  if (navigator.share) {
    await navigator.share({ title, text });
    return "text";
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${title}\n${text}`)}`, "_blank", "noopener,noreferrer");
  return "link";
}

export function pwaPrint(): void {
  window.print();
}
