import { pwaDownloadPdf, pwaSharePdf, renderA4PdfBlob } from "../pdf";
import { isNativeApp } from "./capacitor";

/**
 * Platform-aware PDF actions (spec §9). One shared generation pipeline
 * (pdf.ts renderA4PdfBlob); the delivery mechanism is selected per platform:
 *  - PWA/Chrome: anchor download, Web Share API, window.print().
 *  - Android (Capacitor): @capacitor/filesystem for a genuine saved .pdf,
 *    @capacitor/share for the Android share sheet, and the PdfOpen native
 *    plugin to hand the file to the user's PDF viewer (which exposes Android's
 *    print service). Never a screenshot or a link.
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
export async function savePdf(filename: string): Promise<PdfActionResult> {
  const blob = await renderA4PdfBlob();
  if (!isNativeApp()) {
    pwaDownloadPdf(filename, blob);
    return { ok: true, message: "PDF downloaded." };
  }
  const uri = await writePdfToDevice(blob, "documents", filename);
  return { ok: true, message: `Saved ${filename} to the app Documents folder.`, path: uri };
}

/** Share the actual PDF file (Android share sheet / Web Share API). */
export async function sharePdf(filename: string, title: string, text: string): Promise<PdfActionResult> {
  const blob = await renderA4PdfBlob();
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
 * Open/print: on Android the generated PDF is handed to the user's PDF viewer
 * (which offers Android's print service). In the browser, the classic print
 * dialog prints the on-screen document.
 */
export async function openPdf(filename: string): Promise<PdfActionResult> {
  const blob = await renderA4PdfBlob();
  if (!isNativeApp()) {
    window.print();
    return { ok: true, message: "Print dialog opened." };
  }
  const uri = await writePdfToDevice(blob, "cache", filename);
  const { registerPlugin } = await import("@capacitor/core");
  const PdfOpen = registerPlugin<{ open(options: { path: string }): Promise<{ ok: boolean }> }>("PdfOpen");
  await PdfOpen.open({ path: uri });
  return { ok: true, message: "PDF opened — use the viewer's Print option to print.", path: uri };
}
