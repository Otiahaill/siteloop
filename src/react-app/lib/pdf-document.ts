/**
 * Vector PDF generation (spec §9.4): the exported PDF is a real PDF with
 * selectable/searchable text, vector lines and tables; only logos, stamps and
 * signatures are embedded as images. No rasterised screenshot.
 */
import jsPDF, { type TextOptionsLight } from "jspdf";
import { formatDate, formatMoney, lineAmountCents } from "../../shared/money";
import { DOCUMENT_TYPE_LABEL } from "../../shared/types";
import type { Branding, DocumentRecord, Job, Technician } from "../../shared/types";
import { buildDocPalette } from "./logo-colors";

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

async function fetchImage(url?: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface DocumentPdfInput {
  document: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians?: Technician[];
}

function pdfNew(): jsPDF {
  return new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
}

/** jsPDF.text rejects non-strings (e.g. numeric qty/unit) — normalise here. */
function txt(pdf: jsPDF, text: unknown, x: number, y: number, options?: TextOptionsLight) {
  return pdf.text(String(text ?? ""), x, y, options);
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;

interface Ctx {
  pdf: jsPDF;
  doc: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians: Technician[];
  palette: ReturnType<typeof buildDocPalette>;
  currency: string;
  images: { logo: string | null; stamp: string | null; signature: string | null };
}

function textBlock(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  width: number,
  opts: { size?: number; color?: string; leading?: number; bold?: boolean } = {}
): number {
  const pdf = ctx.pdf;
  const size = opts.size ?? 9;
  pdf.setFontSize(size);
  pdf.setFont("helvetica", opts.bold ? "bold" : "normal");
  pdf.setTextColor(...rgb(opts.color ?? "#22262b"));
  const leading = opts.leading ?? size * 0.42;
  const lines = pdf.splitTextToSize(text, width);
  lines.forEach((line: string, i: number) => txt(pdf,line, x, y + i * leading));
  return y + lines.length * leading + 1.5;
}

function kicker(ctx: Ctx, text: string, x: number, y: number, color: string): number {
  const pdf = ctx.pdf;
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(color));
  txt(pdf,text.toUpperCase(), x, y);
  return y + 4;
}

function rule(ctx: Ctx, x: number, y: number, width: number, color: string, thickness = 0.3): void {
  ctx.pdf.setDrawColor(...rgb(color));
  ctx.pdf.setLineWidth(thickness);
  ctx.pdf.line(x, y, x + width, y);
}

function lineItemsTable(ctx: Ctx, x: number, y: number, width: number, numbered: boolean): number {
  const pdf = ctx.pdf;
  const numericW = 15;
  const unitW = 17;
  const rateW = 24;
  const amountW = 24;
  const descW = width - (numbered ? 8 : 0) - numericW - unitW - rateW - amountW;
  const cols = [...(numbered ? [8] : [] as number[]), descW, numericW, unitW, rateW, amountW];
  const headers = [
    ...(numbered ? ["#"] : [] as string[]),
    "DESCRIPTION",
    "QTY",
    "UNIT",
    `RATE (${ctx.currency})`,
    `AMOUNT (${ctx.currency})`,
  ];
  const xPositions = [x];
  cols.slice(0, -1).forEach((w) => xPositions.push(xPositions[xPositions.length - 1] + w));

  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#ffffff"));
  pdf.setFillColor(...rgb(ctx.palette.primary));
  pdf.rect(x, y, width, 7, "F");
  headers.forEach((label, i) => {
    const px = xPositions[i] + (i >= 2 ? cols[i] - 2 : 2);
    txt(pdf,label, px, y + 4.8, i >= 2 ? { align: "right" } : undefined);
  });

  let yy = y + 7;
  ctx.doc.lineItems.forEach((item, idx) => {
    const desc = item.description || "(item)";
    const lines = pdf.splitTextToSize(desc, descW - 4);
    const rowH = Math.max(7, lines.length * 3.8 + 3);
    pdf.setFontSize(8.6);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    if (idx % 2 === 1) {
      pdf.setFillColor(...rgb("#f4f1ea"));
      pdf.rect(x, yy, width, rowH, "F");
    }
    if (numbered) {
      txt(pdf,String(idx + 1).padStart(2, "0"), xPositions[0] + 2, yy + rowH / 2 + 0.8, { align: "center" });
    }
    lines.forEach((line: string, li: number) => txt(pdf,line, xPositions[1] + 2, yy + 4 + li * 3.8));
    txt(pdf,String(item.qty), xPositions[2] + cols[2] - 2, yy + rowH / 2 + 0.8, { align: "right" });
    txt(pdf,item.unit || "-", xPositions[3] + 2, yy + rowH / 2 + 0.8);
    txt(pdf,formatMoney(item.rateCents), xPositions[4] + cols[4] - 2, yy + rowH / 2 + 0.8, { align: "right" });
    txt(pdf,formatMoney(lineAmountCents(item)), xPositions[cols.length - 1] + cols[cols.length - 1] - 2, yy + rowH / 2 + 0.8, { align: "right" });
    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.2);
    pdf.line(x, yy + rowH, x + width, yy + rowH);
    yy += rowH;
  });
  pdf.setDrawColor(...rgb(ctx.palette.primary));
  pdf.setLineWidth(0.4);
  pdf.line(x, yy - 0.2, x + width, yy - 0.2);
  return yy + 2;
}

function totalsBlock(ctx: Ctx, x: number, y: number, colW: number): number {
  const pdf = ctx.pdf;
  const doc = ctx.doc;
  const row = (label: string, value: string, opts: { bold?: boolean; color?: string; size?: number; bar?: boolean } = {}) => {
    if (opts.bar) {
      pdf.setDrawColor(...rgb(opts.color ?? ctx.palette.primary));
      pdf.setLineWidth(0.5);
      pdf.line(x, y, x + colW, y);
    }
    pdf.setFont("helvetica", opts.bold ? "bold" : "normal");
    pdf.setFontSize(opts.size ?? 9);
    pdf.setTextColor(...rgb(opts.color ?? "#22262b"));
    txt(pdf,label, x, y + 5.2);
    txt(pdf,value, x + colW, y + 5.2, { align: "right" });
    return y + 6.4;
  };
  let yy = y;
  yy = row("Subtotal", formatMoney(doc.subtotalCents));
  if (doc.discountCents > 0) yy = row("Discount", `-${formatMoney(doc.discountCents)}`);
  if (doc.vatEnabled) yy = row(`VAT (${doc.vatPercent}%)`, formatMoney(doc.vatCents));
  yy = row(`Total Due (${ctx.currency})`, formatMoney(doc.totalCents), {
    bold: true,
    size: 11,
    color: ctx.palette.primary,
    bar: true,
  });
  return yy + 1;
}

function paymentDetails(ctx: Ctx, x: number, y: number, width: number): number {
  const branding = ctx.branding;
  if (!branding.mpesaPaybill && !branding.mpesaTill && !branding.bankName) return y;
  let yy = kicker(ctx, "Payment details", x, y, ctx.palette.primary);
  const row = (label: string, value: string) => {
    yy += 4.6;
    ctx.pdf.setFontSize(8.4);
    ctx.pdf.setFont("helvetica", "normal");
    ctx.pdf.setTextColor(...rgb("#22262b"));
    txt(ctx.pdf, label, x, yy);
    txt(ctx.pdf, value, x + width, yy, { align: "right" });
  };
  if (branding.mpesaPaybill) row("M-Pesa Paybill", branding.mpesaPaybill);
  if (branding.mpesaTill) row("M-Pesa Till", branding.mpesaTill);
  if (branding.bankName) row(branding.bankName, `${branding.bankAccount}${branding.bankBranch ? ` · ${branding.bankBranch}` : ""}`);
  return yy + 2;
}

function signOff(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  formalDouble: boolean,
  hideStamp: boolean
): number {
  const pdf = ctx.pdf;
  const doc = ctx.doc;
  const branding = ctx.branding;
  if (formalDouble) {
    const half = (width - 6) / 2;
    let yy = kicker(ctx, "Prepared by / Authorised signatory", x, y, ctx.palette.primary);
    if (ctx.images.signature) {
      pdf.addImage(ctx.images.signature, "PNG", x, yy + 1, 45, 18);
      yy += 20;
    } else {
      yy += 16;
    }
    pdf.setFontSize(8.8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,doc.signatoryName || "Authorised signatory", x, yy + 4);
    if (doc.signatoryTitle) txt(pdf,doc.signatoryTitle, x, yy + 7.5);
    const rightX = x + half + 6;
    yy = kicker(ctx, "Client acceptance & official stamp", rightX, y, ctx.palette.primary);
    if (ctx.images.stamp) {
      pdf.addImage(ctx.images.stamp, "PNG", rightX, yy + 1, 45, 18);
      yy += 20;
    } else {
      yy += 16;
    }
    pdf.setFontSize(8.8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,doc.clientRepresentative || "Client Representative", rightX, yy + 4);
    txt(pdf,"Name, Signature & Date", rightX, yy + 7.5);
    return y + 40;
  }

  const leftW = (width - 6) / 2;
  let yy = kicker(ctx, "Authorised signatory", x, y, ctx.palette.primary);
  if (ctx.images.signature) {
    pdf.addImage(ctx.images.signature, "PNG", x, yy + 1, 45, 18);
    yy += 20;
  } else {
    yy += 16;
  }
  pdf.setFontSize(8.8);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,doc.signatoryName || "Authorised signatory", x, yy + 4);
  if (doc.signatoryTitle) txt(pdf,doc.signatoryTitle, x, yy + 7.5);
  yy = Math.max(yy, y + 34);
  if (!hideStamp) {
    const rightX = x + leftW + 6;
    let sy = kicker(ctx, branding.companyName.toUpperCase(), rightX, y, ctx.palette.primary);
    if (ctx.images.stamp) {
      pdf.addImage(ctx.images.stamp, "PNG", rightX, sy + 1, 45, 18);
      sy += 20;
    }
    rule(ctx, rightX, y + 40, leftW, "#d8d2c6");
  }
  return y + 44;
}

function footer(ctx: Ctx, y = PAGE_H - 14): void {
  const pdf = ctx.pdf;
  rule(ctx, MARGIN, y - 8, PAGE_W - MARGIN * 2, "#d8d2c6");
  pdf.setFontSize(7.6);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,ctx.branding.companyName, MARGIN, y);
  const details = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website]
    .filter(Boolean)
    .join("  ·  ");
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#5b626b"));
  txt(pdf,details, MARGIN, y + 3.6);
  pdf.setFontSize(6.8);
  pdf.setTextColor(...rgb("#8a9099"));
  txt(pdf,DOCUMENT_TYPE_LABEL[ctx.doc.type], PAGE_W - MARGIN, y, { align: "right" });
}

function metaBand(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  leftKicker: string,
  rows: Array<[string, string]>
): number {
  let yy = kicker(ctx, leftKicker, x, y, ctx.palette.primary);
  const doc = ctx.doc;
  const clientName = doc.recipientName || doc.client?.companyName || "Client";
  pdfSet(ctx, 9.2, "bold", "#22262b");
  txt(ctx.pdf, clientName, x, yy + 4);
  yy += 6;
  const address = doc.recipientAddress || doc.client?.address || "";
  if (address) {
    pdfSet(ctx, 8.4, "normal", "#22262b");
    txt(ctx.pdf, address, x, yy + 3.4);
    yy += 6;
  }
  if (doc.client?.kraPin) {
    pdfSet(ctx, 8.4, "normal", "#22262b");
    txt(ctx.pdf, `PIN: ${doc.client.kraPin}`, x, yy + 3.4);
    yy += 6;
  }
  const gridW = 90;
  let gy = y + 1;
  rows.forEach(([label, value]) => {
    pdfSet(ctx, 7, "normal", "#5b626b");
    txt(ctx.pdf, label.toUpperCase(), x + width - gridW, gy);
    pdfSet(ctx, 8.6, "bold", "#22262b");
    txt(ctx.pdf, value, x + width, gy, { align: "right" });
    gy += 6.6;
  });
  rule(ctx, x, y + 30, width, "#d8d2c6");
  return y + 33;
}

function pdfSet(ctx: Ctx, size: number, style: "normal" | "bold", color: string): void {
  ctx.pdf.setFontSize(size);
  ctx.pdf.setFont("helvetica", style);
  ctx.pdf.setTextColor(...rgb(color));
}

function lineItemsSection(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  numbered: boolean,
  title?: string
): number {
  let yy = y;
  if (title) yy = kicker(ctx, title, x, yy, ctx.palette.primary);
  return lineItemsTable(ctx, x, yy + 3, width, numbered);
}

function pdfTable(ctx: Ctx, x: number, y: number, width: number, headers: string[], rows: string[][]): number {
  const pdf = ctx.pdf;
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#ffffff"));
  pdf.setFillColor(...rgb(ctx.palette.primary));
  pdf.rect(x, y, width, 7, "F");
  headers.forEach((h, i) => {
    txt(pdf,h, i === 0 ? x + 2 : x + width - 2, y + 4.8, i === 0 ? undefined : { align: "right" });
  });
  let yy = y + 7;
  rows.forEach((row, r) => {
    if (r % 2 === 1) {
      pdf.setFillColor(...rgb("#f4f1ea"));
      pdf.rect(x, yy, width, 6.4, "F");
    }
    pdf.setFontSize(8.4);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    row.forEach((cell, i) => {
      txt(pdf,cell, i === 0 ? x + 2 : x + width - 2, yy + 4.4, i === 0 ? undefined : { align: "right" });
    });
    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.2);
    pdf.line(x, yy + 6.4, x + width, yy + 6.4);
    yy += 6.4;
  });
  return yy + 2;
}

function drawLetterBody(ctx: Ctx, y: number): number {
  const doc = ctx.doc;
  const width = PAGE_W - MARGIN * 2;
  let yy = y;
  const clientName = doc.recipientName || doc.client?.companyName || "Client";
  const clientAddress = doc.recipientAddress || doc.client?.address || "";
  yy = kicker(ctx, "To", MARGIN, yy + 2, ctx.palette.primary);
  yy = textBlock(ctx, clientName, MARGIN, yy, width, { size: 10, bold: true, color: "#22262b" });
  if (clientAddress) yy = textBlock(ctx, clientAddress, MARGIN, yy, width, { size: 9, color: "#3a3f45" });
  yy += 2;
  const subject = doc.subject || doc.title;
  if (subject) yy = textBlock(ctx, subject, MARGIN, yy, width, { size: 12, bold: true, color: ctx.palette.primary });
  if (doc.body) yy = textBlock(ctx, doc.body, MARGIN, yy, width, { size: 9.4, leading: 4.8, color: "#2a2f35" });
  yy = textBlock(ctx, "Yours faithfully,", MARGIN, yy + 2, width, { size: 9.4 });
  return signOff(ctx, MARGIN, yy + 2, width, false, false);
}

function drawInvoiceBody(
  ctx: Ctx,
  y: number,
  numbered: boolean,
  formalDouble: boolean,
  hidePayment: boolean,
  hideStamp: boolean
): number {
  const doc = ctx.doc;
  const width = PAGE_W - MARGIN * 2;
  let yy = metaBand(
    ctx,
    MARGIN,
    y,
    width,
    doc.type === "invoice" ? "Bill To" : "Prepared For",
    [
      [doc.type === "invoice" ? "Invoice No." : "Quote No.", doc.number],
      ["Issue Date", formatDate(doc.issueDate)],
      [doc.type === "invoice" ? "Due Date" : "Valid Until", formatDate(doc.type === "invoice" ? doc.dueDate : doc.validityDate)],
      ["Reference", doc.reference || ctx.job?.code || "—"],
    ]
  );
  if (doc.title) yy = textBlock(ctx, doc.title, MARGIN, yy + 2, width, { size: 11, bold: true, color: "#22262b" });
  yy = lineItemsSection(ctx, MARGIN, yy + 2, width, numbered);
  const summaryW = width - 8 - 84;
  let leftY = kicker(ctx, "Amount in words", MARGIN, yy, ctx.palette.primary);
  leftY = textBlock(ctx, doc.amountInWords, MARGIN, leftY + 1, summaryW, { size: 8.8, color: "#2a2f35", leading: 4.2 });
  if (!hidePayment) leftY = paymentDetails(ctx, MARGIN, leftY + 2, summaryW);
  totalsBlock(ctx, MARGIN + summaryW + 8, yy, 84);
  if (doc.notes) yy = textBlock(ctx, doc.notes, MARGIN, Math.max(leftY, yy + 20) + 4, width, { size: 8.4, color: "#3a3f45" });
  if (doc.terms) yy = textBlock(ctx, doc.terms, MARGIN, yy + 2, width, { size: 8.4, color: "#3a3f45" });
  return signOff(ctx, MARGIN, yy + 6, width, formalDouble, hideStamp);
}

function drawJobCardBody(ctx: Ctx, y: number, numbered: boolean): number {
  const doc = ctx.doc;
  const width = PAGE_W - MARGIN * 2;
  let yy = metaBand(
    ctx,
    MARGIN,
    y,
    width,
    "Client & Site",
    [
      ["Work Order", doc.number],
      ["Job Ref", doc.reference || ctx.job?.code || "—"],
      ["Issue Date", formatDate(doc.issueDate)],
      ["Lead Tech", doc.technicianLead || ctx.technicians[0]?.name || "—"],
    ]
  );
  if (doc.title) yy = textBlock(ctx, doc.title, MARGIN, yy + 2, width, { size: 11, bold: true, color: "#22262b" });
  if (ctx.technicians.length > 0) {
    yy = kicker(ctx, "Assigned Crew", MARGIN, yy + 4, ctx.palette.primary) + 2;
    yy = pdfTable(
      ctx,
      MARGIN,
      yy,
      width,
      ["TECHNICIAN", "TRADE", "PHONE"],
      ctx.technicians.map((t) => [t.name, t.trade, t.phone])
    );
  }
  yy = lineItemsSection(ctx, MARGIN, yy + 2, width, numbered, "Scope of Works & Materials");
  if (doc.notes) yy = textBlock(ctx, doc.notes, MARGIN, yy + 2, width, { size: 8.4, color: "#3a3f45" });
  const signY = yy + 8;
  const half = (width - 6) / 2;
  const pairs: Array<[string, string]> = [
    ["Technician Sign-Off", doc.technicianLead || "Lead Technician"],
    ["Supervisor / Client Verification", doc.clientRepresentative || "Site Supervisor"],
  ];
  pairs.forEach(([label, name], i) => {
    const x = MARGIN + i * (half + 6);
    kicker(ctx, label, x, signY, ctx.palette.primary);
    rule(ctx, x, signY + 24, half, "#22262b");
    textBlock(ctx, name, x, signY + 27, half, { size: 8.6, bold: true, color: "#22262b" });
    textBlock(ctx, "Signature & Date", x, signY + 31, half, { size: 8, color: "#5b626b" });
  });
  return signY + 44;
}

function drawCertificateBody(ctx: Ctx, y: number): number {
  const doc = ctx.doc;
  const width = PAGE_W - MARGIN * 2;
  let yy = y;
  const clientName = doc.recipientName || doc.client?.companyName || "Client";
  const certText = `This certifies that ${ctx.branding.companyName} has duly executed and completed the contracted works described below for ${clientName} in accordance with agreed specifications.`;
  yy = textBlock(ctx, certText, MARGIN, yy, width, { size: 9.4, leading: 4.8, color: "#2a2f35" });
  yy += 4;
  yy = metaBand(
    ctx,
    MARGIN,
    yy,
    width,
    "Client & Site Location",
    [
      ["Certificate No.", doc.number],
      ["Job Ref", doc.reference || ctx.job?.code || "—"],
      ["Completion Date", formatDate(doc.issueDate)],
      ["Lead Technician", doc.technicianLead || "—"],
    ]
  );
  const worksBoxY = yy + 4;
  rule(ctx, MARGIN, worksBoxY, width, ctx.palette.primary, 0.4);
  ctx.pdf.setFillColor(...rgb("#f4f1ea"));
  ctx.pdf.rect(MARGIN, worksBoxY + 2, width, 22, "F");
  let by = kicker(ctx, "Summary of Works Completed", MARGIN + 4, worksBoxY + 7, ctx.palette.primary);
  by = textBlock(ctx, doc.workCompleted || doc.notes || doc.title, MARGIN + 4, by + 1, width - 8, {
    size: 9,
    color: "#2a2f35",
    leading: 4.4,
  });
  rule(ctx, MARGIN, worksBoxY + 26, width, "#d8d2c6");
  return signOff(ctx, MARGIN, worksBoxY + 34, width, true, false);
}

function headingFor(doc: DocumentRecord): string {
  switch (doc.type) {
    case "invoice":
      return doc.invoiceKind === "proforma" ? "PROFORMA INVOICE" : "TAX INVOICE";
    case "quotation":
      return "QUOTATION";
    case "letterhead":
      return "OFFICIAL LETTER";
    case "job_card":
      return "JOB CARD / WORK ORDER";
    case "certificate":
      return "COMPLETION CERTIFICATE";
  }
}

function kickerFor(doc: DocumentRecord): string {
  switch (doc.type) {
    case "invoice":
      return doc.invoiceKind === "proforma" ? "COMMERCIAL PROFORMA" : "TAX BILLING STATEMENT";
    case "quotation":
      return "COMMERCIAL ESTIMATE";
    case "letterhead":
      return "OFFICIAL CORRESPONDENCE";
    case "job_card":
      return "FIELD DISPATCH ORDER";
    case "certificate":
      return "HANDOVER & SIGN-OFF";
  }
}

function drawHeaderA(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  pdf.setFillColor(...rgb(palette.primary));
  pdf.rect(0, 0, PAGE_W, 34, "F");
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", MARGIN, 8, 16, 16);
  pdf.setFontSize(14);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#ffffff"));
  txt(pdf,ctx.branding.companyName, MARGIN + 20, 14);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#e8e4dc"));
    txt(pdf,ctx.branding.tagline, MARGIN + 20, 19);
  }
  if (!blankLetter) {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf,kickerFor(ctx.doc), MARGIN, 26);
    pdf.setFontSize(18);
    txt(pdf,headingFor(ctx.doc), MARGIN, 31.5);
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#e8e4dc"));
    txt(pdf,ctx.doc.number, PAGE_W - MARGIN, 14, { align: "right" });
    pdf.setFontSize(7.5);
    txt(pdf,formatDate(ctx.doc.issueDate), PAGE_W - MARGIN, 19, { align: "right" });
  } else {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf,"OFFICIAL STATIONERY", MARGIN, 26);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    txt(pdf,
      [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website, ctx.branding.kraPin ? `KRA PIN ${ctx.branding.kraPin}` : ""]
        .filter(Boolean)
        .join("  ·  "),
      MARGIN,
      31
    );
  }
  pdf.setFillColor(...rgb(palette.accent));
  pdf.rect(0, 34, PAGE_W, 1.6, "F");
}

function drawHeaderB(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  pdf.setFillColor(...rgb(palette.primary));
  pdf.rect(0, 0, 12, PAGE_H, "F");
  pdf.setFillColor(...rgb(palette.accent));
  pdf.rect(0, 0, 12, 10, "F");
  const x = 20;
  const bodyW = PAGE_W - MARGIN - x;
  pdf.setFontSize(11);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,ctx.branding.companyName, x, 16);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,ctx.branding.tagline, x, 20);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", x, 24, 14, 14);
  pdf.setDrawColor(...rgb(palette.accent));
  pdf.setLineWidth(0.6);
  pdf.line(x, 44, x + bodyW, 44);
  if (!blankLetter) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf,`DOC // ${ctx.doc.number}`, x, 52);
    pdf.setFontSize(15);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,headingFor(ctx.doc), x, 59);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,formatDate(ctx.doc.issueDate), x, 64);
  } else {
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf,"OFFICIAL STATIONERY", x, 52);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,[ctx.branding.address, ctx.branding.phone, ctx.branding.email].filter(Boolean).join("  ·  "), x, 57);
  }
}

function drawHeaderC(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const x = MARGIN;
  const bodyW = PAGE_W - MARGIN * 2;
  if (!blankLetter) {
    pdf.setFontSize(17);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,headingFor(ctx.doc), x, 20);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,`${ctx.doc.number} · ${formatDate(ctx.doc.issueDate)}`, x, 25);
  }
  const rx = PAGE_W - MARGIN - 60;
  pdf.setFontSize(9.5);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,ctx.branding.companyName, rx, 14);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,ctx.branding.tagline, rx, 18);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", rx, 21, 24, 12);
  const contactLines = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website].filter(Boolean);
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#5b626b"));
  contactLines.forEach((line, i) => txt(pdf,line, rx, 38 + i * 4));
  pdf.setDrawColor(...rgb(ctx.palette.accent));
  pdf.setLineWidth(1.4);
  pdf.line(x, 46, x + 30, 46);
  pdf.setDrawColor(...rgb("#d8d2c6"));
  pdf.setLineWidth(0.3);
  pdf.line(x, 47, x + bodyW, 47);
  pdf.setFontSize(9);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#22262b"));
}

function drawHeaderD(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  const sideW = 70;
  pdf.setFillColor(...rgb("#f4f1ea"));
  pdf.rect(0, 0, sideW, PAGE_H, "F");
  pdf.setFillColor(...rgb(palette.primary));
  pdf.rect(0, 0, 2.5, PAGE_H, "F");
  const sx = 14;
  pdf.setFontSize(11);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,ctx.branding.companyName, sx, 20);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,ctx.branding.tagline, sx, 24);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", sx, 28, 24, 12);
  let sy = 50;
  if (!blankLetter && (ctx.doc.type === "invoice" || ctx.doc.type === "quotation")) {
    sy = paymentDetails(ctx, sx, sy, sideW - 8);
  }
  sy = kicker(ctx, "Contact", sx, sy, palette.primary) + 1;
  const lines = [
    ctx.branding.address,
    ctx.branding.phone,
    ctx.branding.email,
    ctx.branding.website,
    ctx.branding.kraPin ? `KRA PIN ${ctx.branding.kraPin}` : "",
  ].filter(Boolean);
  pdf.setFontSize(7.8);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#3a3f45"));
  lines.forEach((line, i) => txt(pdf,line, sx, sy + 1 + i * 4));
  sy += lines.length * 4 + 6;
  if (!blankLetter) {
    if (ctx.images.stamp) pdf.addImage(ctx.images.stamp, "PNG", sx, sy, 40, 16);
    else {
      pdf.setFontSize(9);
      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(...rgb(palette.primary));
      txt(pdf,ctx.branding.companyName, sx, sy + 8);
    }
  }
  // main column
  const mx = sideW + 10;
  const maw = PAGE_W - MARGIN - mx;
  if (!blankLetter) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf,kickerFor(ctx.doc), mx, 16);
    pdf.setFontSize(15);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,headingFor(ctx.doc), mx, 23);
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,ctx.doc.number, mx + maw, 23, { align: "right" });
    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.3);
    pdf.line(mx, 27, mx + maw, 27);
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
  }
}

function drawHeaderE(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  pdf.setFontSize(16);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf,ctx.branding.companyName, PAGE_W / 2, 20, { align: "center" });
  if (ctx.branding.tagline) {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf,ctx.branding.tagline, PAGE_W / 2, 24, { align: "center" });
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", PAGE_W / 2 - 10, 26, 20, 12);
  const contacts = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website]
    .filter(Boolean)
    .join("  ·  ");
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#5b626b"));
  txt(pdf,contacts, PAGE_W / 2, 46, { align: "center" });
  pdf.setDrawColor(...rgb("#22262b"));
  pdf.setLineWidth(0.6);
  pdf.line(MARGIN, 50, PAGE_W - MARGIN, 50);
  pdf.setLineWidth(0.2);
  pdf.line(MARGIN, 52, PAGE_W - MARGIN, 52);
  if (!blankLetter) {
    pdf.setFillColor(...rgb(palette.primary));
    pdf.rect(MARGIN, 58, PAGE_W - MARGIN * 2, 16, "F");
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf,kickerFor(ctx.doc), MARGIN + 4, 64);
    pdf.setFontSize(13);
    txt(pdf,headingFor(ctx.doc), MARGIN + 4, 72);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf,`NO. ${ctx.doc.number}   DATE ${formatDate(ctx.doc.issueDate)}`, PAGE_W - MARGIN - 4, 64, { align: "right" });
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
  } else {
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf,ctx.branding.companyName.toUpperCase(), PAGE_W / 2, 150, { align: "center" });
  }
}

export async function buildDocumentPdfBlob(input: DocumentPdfInput): Promise<Blob> {
  const { document: doc, branding, job, technicians = [] } = input;
  const palette = buildDocPalette(branding.primaryColor, branding.accentColor);
  const pdf = pdfNew();
  const images = {
    logo: await fetchImage(branding.logoUrl),
    stamp: await fetchImage(branding.stampUrl),
    signature: await fetchImage(branding.signatureUrl),
  };
  const ctx: Ctx = {
    pdf,
    doc,
    branding,
    job,
    technicians,
    palette,
    currency: branding.currency || "KES",
    images,
  };
  const tpl =
    doc.template === "B" || doc.template === "C" || doc.template === "D" || doc.template === "E"
      ? doc.template
      : "A";
  const blankLetter = doc.type === "letterhead" && doc.letterheadMode === "blank";

  if (tpl === "A") drawHeaderA(ctx, blankLetter);
  else if (tpl === "B") drawHeaderB(ctx, blankLetter);
  else if (tpl === "C") drawHeaderC(ctx, blankLetter);
  else if (tpl === "D") drawHeaderD(ctx, blankLetter);
  else drawHeaderE(ctx, blankLetter);

  if (blankLetter) {
    // Blank stationery: watermark + footer only.
    pdf.setFontSize(34);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#e6e1d6"));
    txt(pdf,branding.companyName.toUpperCase(), PAGE_W / 2, PAGE_H / 2 - 8, { align: "center" });
    pdf.setFontSize(11);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#b8b2a6"));
    txt(pdf,branding.tagline || "", PAGE_W / 2, PAGE_H / 2 + 2, { align: "center" });
  } else if (doc.type === "letterhead") {
    drawLetterBody(ctx, tpl === "D" ? 60 : tpl === "E" ? 82 : 58);
  } else if (doc.type === "job_card") {
    drawJobCardBody(ctx, tpl === "D" ? 60 : tpl === "E" ? 82 : 58, tpl === "B");
  } else if (doc.type === "certificate") {
    drawCertificateBody(ctx, tpl === "D" ? 60 : tpl === "E" ? 82 : 58);
  } else {
    drawInvoiceBody(ctx, tpl === "D" ? 60 : tpl === "E" ? 82 : 58, tpl === "B", false, false, false);
  }

  footer(ctx);
  return pdf.output("blob");
}
