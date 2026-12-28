import * as esbuild from "esbuild";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
const res = await esbuild.build({
  entryPoints: ["/tmp/entry.ts"], bundle: true, format: "esm", outfile: "/tmp/gen_out.mjs",
  loader: { ".ts": "ts", ".tsx": "tsx" }, external: [], logLevel: "error",
});
const mod = await import("/tmp/gen_out.mjs");
const doc = {
  id: "t1", type: "invoice", number: "INV-2026-001", title: "Test Invoice",
  client: { name: "Acme Ltd", address: "1 Main St, Nairobi", email: "ap@acme.co.ke" },
  items: [{ description: "Consultancy services", quantity: 2, unitPrice: 1000, amount: 2000 },
          { description: "Site visit", quantity: 1, unitPrice: 500, amount: 500 }],
  totals: { subtotal: 2500, tax: 250, total: 2750 },
  template: "A", status: "draft", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), jobId: "job_042",
};
const branding = { companyName: "Test Co", primaryColor: "#1f4e79", accentColor: "#c9a227", logoUrl: "", stampUrl: "", signatureUrl: "", currency: "KES", address: "Nairobi", phone: "0700000000", email: "a@b.c" };
const blob = await mod.buildDocumentPdfBlob({ document: doc, branding, job: null, technicians: [] });
const bytes = new Uint8Array(await blob.arrayBuffer());
const pdf = await pdfjs.getDocument({ data: bytes }).promise;
const page = await pdf.getPage(1);
const vp = page.getViewport({ scale: 1 });
const content = await page.getTextContent();
console.log("pages:", pdf.numPages, "size:", vp.width.toFixed(1), "x", vp.height.toFixed(1));
const text = content.items.map(i => i.str).join(" | ");
console.log("TEXT:", text.slice(0, 600));
// detect overlapping text spans and off-page items
const boxes = content.items.filter(i => i.str.trim()).map(i => { const t = i.transform; return { x: t[4], y: t[5], w: i.width, h: i.height, str: i.str.slice(0, 20) }; });
let overlap = 0, outside = 0;
for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
  const a = boxes[i], b = boxes[j];
  if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++;
}
for (const b of boxes) if (b.x < -1 || b.y < -1 || b.x + b.w > vp.width + 1 || b.y + b.h > vp.height + 1) outside++;
console.log("overlapping pairs:", overlap, "off-page items:", outside);
console.log("images:", (await page.getImages()).length);
