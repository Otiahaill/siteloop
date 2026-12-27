import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

export async function downloadA4Pdf(filename: string) {
  const node = document.getElementById("a4-document");
  if (!node) throw new Error("Preview is not ready");
  const previousTransform = node.style.transform;
  node.style.transform = "none";
  const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
  node.style.transform = previousTransform;
  const image = canvas.toDataURL("image/jpeg", 0.92);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  pdf.addImage(image, "JPEG", 0, 0, 210, 297);
  pdf.save(filename);
  return pdf.output("blob");
}

export async function shareDocument(title: string, text: string) {
  const node = document.getElementById("a4-document");
  if (node && navigator.canShare) {
    try {
      const previousTransform = node.style.transform;
      node.style.transform = "none";
      const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      node.style.transform = previousTransform;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) {
        const file = new File([blob], `${title}.png`, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title, text, files: [file] });
          return;
        }
      }
    } catch {
      // Fall through to text share.
    }
  }
  if (navigator.share) {
    await navigator.share({ title, text });
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${title}\n${text}`)}`, "_blank", "noopener,noreferrer");
}
