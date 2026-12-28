import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Shared PDF generation (both PWA and native shell).
 * The on-screen A4 preview (#a4-document) is rasterised once into a single
 * multi-use PDF blob; save / share / print on every platform reuse that blob.
 */
export async function renderA4PdfBlob(): Promise<Blob> {
  const node = document.getElementById("a4-document");
  if (!node) throw new Error("Preview is not ready");
  const previousTransform = node.style.transform;
  node.style.transform = "none";
  const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
  node.style.transform = previousTransform;
  const image = canvas.toDataURL("image/jpeg", 0.92);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  pdf.addImage(image, "JPEG", 0, 0, 210, 297);
  return pdf.output("blob");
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
  text: string,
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
