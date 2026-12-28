import { pwaDownloadPdf, pwaSharePdf, renderA4PdfBlob } from "../pdf";
import { isNativeApp } from "./capacitor";
import type { Branding, DocumentRecord, Job, Technician } from "../../shared/types";

/**
 * Platform-aware PDF actions (spec §9). One shared generation pipeline
 * (pdf.ts renderA4PdfBlob); the delivery mechanism is selected per platform:
 *  - PWA/Chrome: anchor download, Web Share API, window.print().
 *  - Android (Capacitor): @capacitor/filesystem for a genuine saved .pdf,
 *    @capacitor/share for the Android share sheet, and the PdfOpen native
 *    plugin's print() to launch Android's system print dialog (PrintManager).
 * Never a screenshot or a link.
 */

export type PdfAction = "save" | "share" | "print";

export interface PdfActionResult {
  ok: boolean;
  message: string;
  path?: string;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the PDF data."));
    reader.readAsDataURL(blob);
  });
}

/** Write the PDF into the native filesystem; returns the file:// URI. */
async function writePdfToDevice(blob: Blob, directory: "documents" | "cache", filename: string): Promise<string> {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const result = await Filesystem.writeFile({
    path: filename,
    data: await toBase64(blob),
    directory: directory === "documents" ? Directory.Documents : Directory.Cache,
  });
  return result.uri;
}

/** Download/save a genuine PDF for the current platform. */
export async function savePdf(
  filename: string,
  doc: DocumentRecord,
  branding: Branding,
  job?: Job | null,
  technicians: Technician[] = [],
  pdfBlob?: Blob
): Promise<PdfActionResult> {
  const blob = pdfBlob ?? (await renderA4PdfBlob(doc, branding, job, technicians));
  if (!isNativeApp()) {
    pwaDownloadPdf(filename, blob);
    return { ok: true, message: `Download complete — ${filename}` };
  }
  const uri = await writePdfToDevice(blob, "documents", filename);
  return { ok: true, message: `PDF saved to Documents — ${filename}`, path: uri };
}

/** Share the actual PDF file (Android share sheet / Web Share API). */
export async function sharePdf(
  filename: string,
  doc: DocumentRecord,
  branding: Branding,
  job: Job | null,
  technicians: Technician[],
  title: string,
  text: string,
  pdfBlob?: Blob
): Promise<PdfActionResult> {
  const blob = pdfBlob ?? (await renderA4PdfBlob(doc, branding, job, technicians));
  if (!isNativeApp()) {
    const how = await pwaSharePdf(filename, blob, title, text);
    return {
      ok: true,
      message:
        how === "pdf"
          ? "PDF shared."
          : "This browser cannot share files — shared as text/link instead. Use Chrome for the full PDF.",
    };
  }
  const uri = await writePdfToDevice(blob, "cache", filename);
  const { Share } = await import("@capacitor/share");
  await Share.share({ title, text, files: [uri], dialogTitle: `Share ${filename}` });
  return { ok: true, message: "PDF shared.", path: uri };
}

/**
 * Print: PWA uses the browser print dialog; Android launches the system print
 * dialog (PrintManager) with the generated PDF as the print job.
 */
export async function printPdf(
  filename: string,
  doc: DocumentRecord,
  branding: Branding,
  job?: Job | null,
  technicians: Technician[] = [],
  pdfBlob?: Blob
): Promise<PdfActionResult> {
  const blob = pdfBlob ?? (await renderA4PdfBlob(doc, branding, job, technicians));
  if (!isNativeApp()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { ok: true, message: "PDF opened — use your viewer’s Print button." };
  }
  const uri = await writePdfToDevice(blob, "cache", filename);
  const { registerPlugin } = await import("@capacitor/core");
  const PdfOpen = registerPlugin<{ open(options: { path: string }): Promise<{ ok: boolean }> }>("PdfOpen");
  await PdfOpen.open({ path: uri });
  return { ok: true, message: "Opened in your PDF viewer — use its Print button.", path: uri };
}
