/**
 * Vector PDF generation (spec §9.4): the exported PDF is a real PDF with
 * selectable/searchable text, vector lines and tables; only logos, stamps and
 * signatures are embedded as images. No rasterised screenshot.
 *
 * Layout is flow-based: every block draws through `ctx.y` (the current
 * baseline cursor) and calls `ensure()` before it paints, so content that no
 * longer fits on the page automatically starts a continuation page with a
 * compact running header. Nothing is ever drawn below CONTENT_BOTTOM, so text
 * can no longer collide with the footer or run off the sheet.
 */
import jsPDF, { type TextOptionsLight } from "jspdf";
import { businessIdLines, invoiceHeading, invoiceKicker, paymentMethodLines } from "../../shared/locale";
import { formatAmount, formatDate, lineAmountCents } from "../../shared/money";
import { DOCUMENT_TYPE_LABEL } from "../../shared/types";
import type { Branding, DocumentRecord, DocumentTemplate, Job, Technician } from "../../shared/types";
import { apiUrl } from "./api-base";
import { buildDocPalette, type DocPalette } from "./logo-colors";

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

async function fetchImage(url?: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(apiUrl(url), { credentials: "include" });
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

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
/** Content may never extend past this line; the footer band lives below it. */
const CONTENT_BOTTOM = PAGE_H - 25;

interface Frame {
  /** left edge of the content column */
  x: number;
  /** width of the content column */
  w: number;
  /** cursor y where the body starts on page 1 (after the letterhead) */
  top: number;
  /** cursor y where the body resumes on continuation pages */
  contTop: number;
}

/**
 * Content geometry per template. Template D keeps its 70 mm sidebar, so its
 * body column starts at x = 80 and is only 116 mm wide; the other templates
 * use the full 182 mm measure.
 */
const FRAMES: Record<DocumentTemplate, Frame> = {
  A: { x: MARGIN, w: PAGE_W - MARGIN * 2, top: 46, contTop: 22 },
  B: { x: MARGIN, w: PAGE_W - MARGIN * 2, top: 72, contTop: 24 },
  C: { x: MARGIN, w: PAGE_W - MARGIN * 2, top: 54, contTop: 22 },
  D: { x: 80, w: PAGE_W - MARGIN - 80, top: 34, contTop: 24 },
  E: { x: MARGIN, w: PAGE_W - MARGIN * 2, top: 82, contTop: 24 },
};

interface Ctx {
  pdf: jsPDF;
  doc: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians: Technician[];
  palette: DocPalette;
  currency: string;
  images: { logo: string | null; stamp: string | null; signature: string | null };
  tpl: DocumentTemplate;
  frame: Frame;
  /** baseline cursor — the single position every flow block draws from */
  y: number;
}

type Align = "left" | "right" | "center";

// ---------- low-level helpers ----------

/** jsPDF.text rejects non-strings (e.g. numeric qty/unit) — normalise here. */
function txt(pdf: jsPDF, text: unknown, x: number, y: number, options?: TextOptionsLight) {
  return pdf.text(String(text ?? ""), x, y, options);
}

function setFont(pdf: jsPDF, size: number, bold = false, color = "#22262b"): void {
  pdf.setFontSize(size);
  pdf.setFont("helvetica", bold ? "bold" : "normal");
  pdf.setTextColor(...rgb(color));
}

function rule(ctx: Ctx, x: number, y: number, width: number, color: string, thickness = 0.3): void {
  ctx.pdf.setDrawColor(...rgb(color));
  ctx.pdf.setLineWidth(thickness);
  ctx.pdf.line(x, y, x + width, y);
}

/** Shrinks a string with an ellipsis so it never bleeds out of its column. */
function fitText(pdf: jsPDF, text: string, maxW: number): string {
  const value = String(text ?? "");
  if (maxW <= 0) return "";
  if (pdf.getTextWidth(value) <= maxW) return value;
  let lo = 0;
  let hi = value.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (pdf.getTextWidth(`${value.slice(0, mid)}…`) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "" : `${value.slice(0, lo).trimEnd()}…`;
}

// ---------- page flow ----------

function newPage(ctx: Ctx): void {
  ctx.pdf.addPage();
  drawRunningHeader(ctx);
  ctx.y = ctx.frame.contTop;
}

/** Guarantees `h` mm of room below the cursor, starting a new page if needed. */
function ensure(ctx: Ctx, h: number): void {
  if (ctx.y + h > CONTENT_BOTTOM) newPage(ctx);
}

/**
 * Compact header repeated at the top of every continuation page: a slim
 * primary band with the company name on the left and the document reference
 * on the right. Template D also re-paints its full-height sidebar.
 */
function drawRunningHeader(ctx: Ctx): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  pdf.setFillColor(...rgb(palette.primary));
  if (ctx.tpl === "D") {
    // Sidebar: full height tinted column + primary edge strip + accent cap.
    pdf.setFillColor(...rgb("#f4f1ea"));
    pdf.rect(0, 0, 70, PAGE_H, "F");
    pdf.setFillColor(...rgb(palette.primary));
    pdf.rect(0, 0, 2.5, PAGE_H, "F");
    pdf.setFillColor(...rgb(palette.accent));
    pdf.rect(0, 0, 2.5, 10, "F");
    pdf.setFillColor(...rgb(palette.primary));
    pdf.rect(80, 0, ctx.frame.w, 11, "F");
    pdf.setFontSize(8.4);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf, ctx.branding.companyName.toUpperCase(), 84, 7.4);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.4);
    txt(pdf, `${ctx.doc.number} · continued`, 80 + ctx.frame.w - 4, 7.4, { align: "right" });
    return;
  }
  pdf.rect(0, 0, PAGE_W, 12, "F");
  pdf.setFillColor(...rgb(palette.accent));
  pdf.rect(0, 12, PAGE_W, 1.2, "F");
  pdf.setFontSize(9);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#ffffff"));
  txt(pdf, ctx.branding.companyName, MARGIN, 8);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.8);
  txt(pdf, `${headingFor(ctx.doc, ctx.branding)} · ${ctx.doc.number} · continued`, PAGE_W - MARGIN, 8, { align: "right" });
}

// ---------- flow blocks ----------

interface ParagraphOpts {
  x?: number;
  w?: number;
  size?: number;
  color?: string;
  leading?: number;
  bold?: boolean;
  align?: Align;
  after?: number;
}

/** Wrapped body copy that breaks across pages line by line. */
function paragraph(ctx: Ctx, text: string, opts: ParagraphOpts = {}): void {
  const pdf = ctx.pdf;
  const size = opts.size ?? 9;
  const leading = opts.leading ?? size * 0.46;
  const x = opts.x ?? ctx.frame.x;
  const w = opts.w ?? ctx.frame.w;
  const align = opts.align ?? "left";
  setFont(pdf, size, opts.bold ?? false, opts.color ?? "#22262b");
  const lines = pdf.splitTextToSize(String(text ?? ""), w) as string[];
  for (const line of lines) {
    ensure(ctx, leading);
    const px = align === "right" ? x + w : align === "center" ? x + w / 2 : x;
    txt(pdf, line, px, ctx.y + size * 0.34, align === "left" ? undefined : { align });
    ctx.y += leading;
  }
  if (opts.after) ctx.y += opts.after;
}

/** Small uppercase section label; advances the cursor (top-based, like all flow blocks). */
function kickerFlow(ctx: Ctx, text: string, x?: number): void {
  ensure(ctx, 4.4);
  const px = x ?? ctx.frame.x;
  ctx.pdf.setFontSize(7.2);
  ctx.pdf.setFont("helvetica", "bold");
  ctx.pdf.setTextColor(...rgb(ctx.palette.primary));
  txt(ctx.pdf, text.toUpperCase(), px, ctx.y + 2.6);
  ctx.y += 4.4;
}

function kicker(ctx: Ctx, text: string, x: number, y: number, color: string): number {
  const pdf = ctx.pdf;
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(color));
  txt(pdf, text.toUpperCase(), x, y);
  return y + 4;
}

// ---------- meta band (bill-to + document references) ----------

function metaBand(ctx: Ctx, leftKicker: string, rows: Array<[string, string]>): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  const gridW = Math.min(90, Math.max(46, w * 0.46));
  const leftW = w - gridW - 5;

  const clientName = ctx.doc.recipientName || ctx.doc.client?.companyName || "Client";
  const address = ctx.doc.recipientAddress || ctx.doc.client?.address || "";
  const pin = ctx.doc.client?.kraPin || "";
  const sellerIds: string[] = [];

  // --- measure both columns so the band never overlaps what follows ---
  setFont(pdf, 9.2, true);
  const nameLines = pdf.splitTextToSize(clientName, leftW) as string[];
  setFont(pdf, 8.4, false);
  const addressLines = address ? (pdf.splitTextToSize(address, leftW) as string[]) : [];
  const leftH = 4.4 + nameLines.length * 4.4 + addressLines.length * 4.4 + (pin ? 4.4 : 0) + sellerIds.length * 4.4;
  const gridH = rows.length * 6.6 + 1;
  const bandH = Math.max(leftH, gridH) + 4;

  ensure(ctx, bandH);
  const top = ctx.y;

  kicker(ctx, leftKicker, x, top + 2.6, ctx.palette.primary);
  let ly = top + 4.4;
  setFont(pdf, 9.2, true, "#22262b");
  for (const line of nameLines) {
    txt(pdf, line, x, ly + 3.1);
    ly += 4.4;
  }
  if (addressLines.length) {
    setFont(pdf, 8.4, false, "#3a3f45");
    for (const line of addressLines) {
      txt(pdf, line, x, ly + 2.9);
      ly += 4.4;
    }
  }
  if (pin) {
    setFont(pdf, 8.4, false, "#3a3f45");
    txt(pdf, pin, x, ly + 2.9);
    ly += 4.4;
  }
  if (sellerIds.length) {
    setFont(pdf, 8.4, false, "#3a3f45");
    for (const line of sellerIds) {
      txt(pdf, line, x, ly + 2.9);
      ly += 4.4;
    }
  }

  let gy = top + 1;
  const gx = x + w - gridW;
  rows.forEach(([label, value]) => {
    setFont(pdf, 7, false, "#5b626b");
    txt(pdf, label.toUpperCase(), gx, gy + 2.6);
    setFont(pdf, 8.6, true, "#22262b");
    txt(pdf, fitText(pdf, value, gridW), x + w, gy + 2.6, { align: "right" });
    gy += 6.6;
  });

  rule(ctx, x, top + bandH, w, "#d8d2c6");
  ctx.y = top + bandH + 3;
}

// ---------- line items ----------

interface Column {
  w: number;
  align: Align;
  label: string;
}

function lineItemsTable(ctx: Ctx, numbered: boolean): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  const k = w / 182; // scale the numeric columns down for the narrow D column
  const idxW = numbered ? Math.max(6, 9 * k) : 0;
  const qtyW = 14 * k;
  const unitW = 15 * k;
  const rateW = 29 * k;
  const amtW = 29 * k;
  const descW = w - idxW - qtyW - unitW - rateW - amtW;

  const cols: Column[] = [];
  if (numbered) cols.push({ w: idxW, align: "center", label: "#" });
  cols.push({ w: descW, align: "left", label: "DESCRIPTION" });
  cols.push({ w: qtyW, align: "right", label: "QTY" });
  cols.push({ w: unitW, align: "right", label: "UNIT" });
  cols.push({ w: rateW, align: "right", label: rateW >= 19 ? `RATE (${ctx.currency})` : "RATE" });
  cols.push({ w: amtW, align: "right", label: amtW >= 19 ? `AMOUNT (${ctx.currency})` : "AMOUNT" });

  // left edge of each column
  const left: number[] = [];
  let acc = x;
  for (const c of cols) {
    left.push(acc);
    acc += c.w;
  }
  const descIndex = numbered ? 1 : 0;

  const drawHeaderRow = () => {
    ensure(ctx, 7 + 6.5);
    pdf.setFillColor(...rgb(ctx.palette.primary));
    pdf.rect(x, ctx.y, w, 7, "F");
    pdf.setFontSize(7.2);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    cols.forEach((c, i) => {
      const pad = 1.4;
      if (c.align === "right") {
        txt(pdf, fitText(pdf, c.label, c.w - pad * 2), left[i] + c.w - pad, ctx.y + 4.8, { align: "right" });
      } else if (c.align === "center") {
        txt(pdf, c.label, left[i] + c.w / 2, ctx.y + 4.8, { align: "center" });
      } else {
        txt(pdf, fitText(pdf, c.label, c.w - pad * 2), left[i] + pad, ctx.y + 4.8);
      }
    });
    ctx.y += 7;
  };

  drawHeaderRow();

  ctx.doc.lineItems.forEach((item, idx) => {
    const desc = item.description || "(item)";
    pdf.setFontSize(8.6);
    pdf.setFont("helvetica", "normal");
    const lines = pdf.splitTextToSize(desc, descW - 4) as string[];
    const lineH = 3.9;
    const rowH = Math.max(6.6, lines.length * lineH + 2.8);

    if (ctx.y + rowH > CONTENT_BOTTOM) {
      newPage(ctx);
      drawHeaderRow();
    }

    if (idx % 2 === 1) {
      pdf.setFillColor(...rgb("#f4f1ea"));
      pdf.rect(x, ctx.y, w, rowH, "F");
    }

    const mid = ctx.y + rowH / 2 + 1;
    pdf.setFontSize(8.6);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));

    if (numbered) {
      txt(pdf, String(idx + 1).padStart(2, "0"), left[0] + cols[0].w / 2, mid, { align: "center" });
    }

    const firstLine = mid - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, li) => txt(pdf, line, left[descIndex] + 2, firstLine + li * lineH));

    const cell = (ci: number, value: string) => {
      const c = cols[ci];
      pdf.setFontSize(8.6);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(...rgb("#22262b"));
      const text = fitText(pdf, value, c.w - 3);
      if (c.align === "center") txt(pdf, text, left[ci] + c.w / 2, mid, { align: "center" });
      else txt(pdf, text, left[ci] + c.w - 1.6, mid, { align: "right" });
    };

    const base = descIndex + 1;
    cell(base, String(item.qty));
    cell(base + 1, item.unit || "—");
    cell(base + 2, formatAmount(item.rateCents, ctx.branding.locale));
    cell(base + 3, formatAmount(lineAmountCents(item), ctx.branding.locale));

    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.2);
    pdf.line(x, ctx.y + rowH, x + w, ctx.y + rowH);
    ctx.y += rowH;
  });

  rule(ctx, x, ctx.y - 0.2, w, ctx.palette.primary, 0.4);
  ctx.y += 3;
}

// ---------- totals ----------

interface TotalRow {
  label: string;
  value: string;
  bold?: boolean;
  size?: number;
  color?: string;
  bar?: boolean;
}

function totalsRows(ctx: Ctx): TotalRow[] {
  const doc = ctx.doc;
  const rows: TotalRow[] = [{ label: "Subtotal", value: formatAmount(doc.subtotalCents, ctx.branding.locale) }];
  if (doc.discountCents > 0) rows.push({ label: "Discount", value: `-${formatAmount(doc.discountCents, ctx.branding.locale)}` });
  if (doc.vatEnabled) {
    const breakdown = doc.taxBreakdown?.length
      ? doc.taxBreakdown
      : [{ key: "vat", label: `${ctx.branding.taxLabel || "Tax"} ${doc.vatPercent}%`, taxCents: doc.vatCents }];
    for (const row of breakdown) {
      const label = /^\d+(\.\d+)?%$/.test(row.label) ? `${ctx.branding.taxLabel || "Tax"} ${row.label}` : row.label;
      rows.push({ label, value: formatAmount(row.taxCents, ctx.branding.locale) });
    }
  }
  rows.push({
    label: `Total Due (${ctx.currency})`,
    value: formatAmount(doc.totalCents, ctx.branding.locale),
    bold: true,
    size: 11,
    color: ctx.palette.primary,
    bar: true,
  });
  return rows;
}

const TOTAL_ROW_H = 6.4;

function totalsHeight(rows: TotalRow[]): number {
  return rows.length * TOTAL_ROW_H + 1;
}

function drawTotals(ctx: Ctx, x: number, y: number, colW: number, rows: TotalRow[]): number {
  const pdf = ctx.pdf;
  let yy = y;
  for (const r of rows) {
    if (r.bar) {
      pdf.setDrawColor(...rgb(r.color ?? ctx.palette.primary));
      pdf.setLineWidth(0.5);
      pdf.line(x, yy, x + colW, yy);
      yy += 1;
    }
    pdf.setFont("helvetica", r.bold ? "bold" : "normal");
    pdf.setFontSize(r.size ?? 9);
    pdf.setTextColor(...rgb(r.color ?? "#22262b"));
    txt(pdf, r.label, x, yy + 4.8);
    txt(pdf, r.value, x + colW, yy + 4.8, { align: "right" });
    yy += TOTAL_ROW_H;
  }
  return yy;
}

// ---------- payment details ----------

interface PaymentLine {
  label: string;
  value: string;
}

function paymentLines(branding: Branding): PaymentLine[] {
  return (branding.paymentMethods ?? []).flatMap((method) => paymentMethodLines(method));
}

function brandIdLines(branding: Branding): string[] {
  return businessIdLines(branding.businessIds ?? []).map((item) => `${item.label} ${item.value}`);
}

function docDate(ctx: Ctx, value: string | null | undefined): string {
  return formatDate(value, ctx.branding.locale, ctx.branding.timeZone);
}

/** Payment details block, top-based. Returns the y below the block. */
function paymentDetailsAt(ctx: Ctx, x: number, y: number, width: number): number {
  const lines = paymentLines(ctx.branding);
  if (!lines.length) return y;
  const pdf = ctx.pdf;
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(ctx.palette.primary));
  txt(pdf, "PAYMENT DETAILS", x, y + 2.6);
  let cy = y + 4.4;
  for (const line of lines) {
    setFont(pdf, 8.2, false, "#22262b");
    txt(pdf, fitText(pdf, line.label, width * 0.42), x, cy + 2.9);
    txt(pdf, fitText(pdf, line.value, width * 0.58), x + width, cy + 2.9, { align: "right" });
    cy += 4.6;
  }
  return cy + 1;
}

function paymentFlowHeight(ctx: Ctx): number {
  const lines = paymentLines(ctx.branding);
  if (!lines.length) return 0;
  return 4.4 + lines.length * 4.6 + 1;
}

/** Amount in words + payment details on the left, totals on the right. */
function summaryArea(ctx: Ctx, opts: { hidePayment: boolean }): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  const colW = Math.min(84, Math.max(54, w * 0.46));
  const leftW = w - colW - 8;
  const totalRows = totalsRows(ctx);
  const payH = opts.hidePayment ? 0 : paymentFlowHeight(ctx);

  // --- measure the left column (top-based cursor: kicker 4.4, words 4.2/line) ---
  setFont(pdf, 8.8, false);
  const wordsLines = pdf.splitTextToSize(ctx.doc.amountInWords, leftW) as string[];
  const wordsH = 4.4 + wordsLines.length * 4.2;
  const leftH = wordsH + (payH ? 2 + payH : 0);
  const blockH = Math.max(leftH, totalsHeight(totalRows)) + 3;

  ensure(ctx, blockH);
  const top = ctx.y;

  // left: amount in words
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(ctx.palette.primary));
  txt(pdf, "AMOUNT IN WORDS", x, top + 2.6);
  let ly = top + 4.4;
  setFont(pdf, 8.8, false, "#2a2f35");
  for (const line of wordsLines) {
    txt(pdf, line, x, ly + 3.0);
    ly += 4.2;
  }
  if (!opts.hidePayment) {
    paymentDetailsAt(ctx, x, ly + 2, leftW);
  }

  // right: totals
  drawTotals(ctx, x + w - colW, top, colW, totalRows);

  ctx.y = top + blockH;
}

// ---------- sign-off ----------

function signOff(ctx: Ctx, formalDouble: boolean, hideStamp: boolean): void {
  const pdf = ctx.pdf;
  const doc = ctx.doc;
  const branding = ctx.branding;
  const x = ctx.frame.x;
  const width = ctx.frame.w;
  const blockH = formalDouble ? 50 : 48;
  ensure(ctx, blockH);
  const top = ctx.y;

  const column = (cx: number, colW: number, label: string, image: string | null, name: string, sub: string) => {
    pdf.setFontSize(7.2);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(ctx.palette.primary));
    txt(pdf, label.toUpperCase(), cx, top + 2.6);
    let cy = top + 4.4;
    if (image) {
      pdf.addImage(image, "PNG", cx, cy + 1, 45, 18);
      cy += 20;
    } else {
      cy += 16;
    }
    setFont(pdf, 8.8, true, "#22262b");
    txt(pdf, fitText(pdf, name, colW), cx, cy + 3.4);
    if (sub) txt(pdf, fitText(pdf, sub, colW), cx, cy + 7.2);
    return cy;
  };

  if (formalDouble) {
    const half = (width - 6) / 2;
    column(x, half, "Prepared by / Authorised signatory", ctx.images.signature, doc.signatoryName || "Authorised signatory", doc.signatoryTitle);
    column(
      x + half + 6,
      half,
      "Client acceptance & official stamp",
      ctx.images.stamp,
      doc.clientRepresentative || "Client Representative",
      "Name, Signature & Date"
    );
    ctx.y = top + blockH;
    return;
  }

  const leftW = (width - 6) / 2;
  column(x, leftW, "Authorised signatory", ctx.images.signature, doc.signatoryName || "Authorised signatory", doc.signatoryTitle);

  if (!hideStamp) {
    const rightX = x + leftW + 6;
    pdf.setFontSize(7.2);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(ctx.palette.primary));
    txt(pdf, fitText(pdf, branding.companyName.toUpperCase(), leftW), rightX, top + 2.6);
    if (ctx.images.stamp) pdf.addImage(ctx.images.stamp, "PNG", rightX, top + 5.4, 45, 18);
    rule(ctx, rightX, top + 42, leftW, "#d8d2c6");
  }
  ctx.y = top + blockH;
}

// ---------- crew table (job card) ----------

function crewTable(ctx: Ctx, technicians: Technician[]): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  const wTech = w * 0.42;
  const wTrade = w * 0.31;
  const wPhone = w - wTech - wTrade;
  const xs = [x, x + wTech, x + wTech + wTrade];

  const header = () => {
    ensure(ctx, 7 + 6.4);
    pdf.setFillColor(...rgb(ctx.palette.primary));
    pdf.rect(x, ctx.y, w, 7, "F");
    setFont(pdf, 7.2, true, "#ffffff");
    txt(pdf, "TECHNICIAN", xs[0] + 2, ctx.y + 4.8);
    txt(pdf, "TRADE", xs[1] + 2, ctx.y + 4.8);
    txt(pdf, "PHONE", xs[2] + wPhone - 2, ctx.y + 4.8, { align: "right" });
    ctx.y += 7;
  };
  header();

  technicians.forEach((t, i) => {
    pdf.setFontSize(8.4);
    pdf.setFont("helvetica", "normal");
    const nameLines = pdf.splitTextToSize(t.name || "—", wTech - 4) as string[];
    const rowH = Math.max(6.4, nameLines.length * 3.8 + 2.6);
    if (ctx.y + rowH > CONTENT_BOTTOM) {
      newPage(ctx);
      header();
    }
    if (i % 2 === 1) {
      pdf.setFillColor(...rgb("#f4f1ea"));
      pdf.rect(x, ctx.y, w, rowH, "F");
    }
    setFont(pdf, 8.4, false, "#22262b");
    const mid = ctx.y + rowH / 2 + 1;
    nameLines.forEach((line, li) =>
      txt(pdf, line, xs[0] + 2, mid - ((nameLines.length - 1) * 3.8) / 2 + li * 3.8)
    );
    txt(pdf, fitText(pdf, t.trade || "—", wTrade - 4), xs[1] + 2, mid);
    txt(pdf, fitText(pdf, t.phone || "—", wPhone - 4), xs[2] + wPhone - 2, mid, { align: "right" });
    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.2);
    pdf.line(x, ctx.y + rowH, x + w, ctx.y + rowH);
    ctx.y += rowH;
  });
  ctx.y += 3;
}

// ---------- callout box (certificate works summary) ----------

function calloutBox(ctx: Ctx, title: string, text: string): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  setFont(pdf, 9, false);
  const lines = pdf.splitTextToSize(text, w - 8) as string[];
  const lineH = 4.4;
  const boxH = 7.8 + lines.length * lineH;
  const pageCapacity = CONTENT_BOTTOM - ctx.frame.contTop;

  if (boxH > pageCapacity) {
    // pathological: huge summary — fall back to flowing copy across pages
    kickerFlow(ctx, title);
    paragraph(ctx, text, { size: 9, leading: lineH, color: "#2a2f35" });
    ctx.y += 4;
    return;
  }

  ensure(ctx, boxH + 6);
  const top = ctx.y;
  rule(ctx, x, top, w, ctx.palette.primary, 0.4);
  pdf.setFillColor(...rgb("#f4f1ea"));
  pdf.rect(x, top + 1.5, w, boxH, "F");
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(ctx.palette.primary));
  txt(pdf, title.toUpperCase(), x + 4, top + 1.5 + 3.4);
  setFont(pdf, 9, false, "#2a2f35");
  lines.forEach((line, i) => txt(pdf, line, x + 4, top + 1.5 + 7.8 + i * lineH));
  rule(ctx, x, top + 1.5 + boxH, w, "#d8d2c6");
  ctx.y = top + boxH + 7.5;
}

// ---------- headings ----------

function headingFor(doc: DocumentRecord, branding: Branding): string {
  switch (doc.type) {
    case "invoice":
      return invoiceHeading(doc, branding);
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

function kickerFor(doc: DocumentRecord, branding: Branding): string {
  switch (doc.type) {
    case "invoice":
      return invoiceKicker(doc, branding).toUpperCase();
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

// ---------- page-1 letterheads (unchanged artwork) ----------

function drawHeaderA(ctx: Ctx, blankLetter: boolean): void {
  const pdf = ctx.pdf;
  const palette = ctx.palette;
  pdf.setFillColor(...rgb(palette.primary));
  pdf.rect(0, 0, PAGE_W, 34, "F");
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", MARGIN, 8, 16, 16);
  pdf.setFontSize(14);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#ffffff"));
  txt(pdf, ctx.branding.companyName, MARGIN + 20, 14);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#e8e4dc"));
    txt(pdf, ctx.branding.tagline, MARGIN + 20, 19);
  }
  if (!blankLetter) {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf, kickerFor(ctx.doc, ctx.branding), MARGIN, 24.6);
    pdf.setFontSize(18);
    txt(pdf, headingFor(ctx.doc, ctx.branding), MARGIN, 32.4);
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#e8e4dc"));
    txt(pdf, ctx.doc.number, PAGE_W - MARGIN, 14, { align: "right" });
    pdf.setFontSize(7.5);
    txt(pdf, docDate(ctx, ctx.doc.issueDate), PAGE_W - MARGIN, 19, { align: "right" });
  } else {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf, "OFFICIAL STATIONERY", MARGIN, 26);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    txt(
      pdf,
      [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website, ...brandIdLines(ctx.branding)]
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
  txt(pdf, ctx.branding.companyName, x, 16);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, ctx.branding.tagline, x, 20);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", x, 24, 14, 14);
  pdf.setDrawColor(...rgb(palette.accent));
  pdf.setLineWidth(0.6);
  pdf.line(x, 44, x + bodyW, 44);
  if (!blankLetter) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf, `DOC // ${ctx.doc.number}`, x, 52);
    pdf.setFontSize(15);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf, headingFor(ctx.doc, ctx.branding), x, 59);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, docDate(ctx, ctx.doc.issueDate), x, 64);
  } else {
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf, "OFFICIAL STATIONERY", x, 52);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf, [ctx.branding.address, ctx.branding.phone, ctx.branding.email].filter(Boolean).join("  ·  "), x, 57);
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
    txt(pdf, headingFor(ctx.doc, ctx.branding), x, 20);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, `${ctx.doc.number} · ${docDate(ctx, ctx.doc.issueDate)}`, x, 25);
  }
  const rx = PAGE_W - MARGIN - 60;
  pdf.setFontSize(9.5);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb("#22262b"));
  txt(pdf, ctx.branding.companyName, rx, 14);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, ctx.branding.tagline, rx, 18);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", rx, 21, 24, 12);
  const contactLines = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website].filter(Boolean);
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#5b626b"));
  contactLines.forEach((line, i) => {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, fitText(pdf, line, 60), rx, 38 + i * 4);
  });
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
  txt(pdf, ctx.branding.companyName, sx, 20);
  if (ctx.branding.tagline) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, ctx.branding.tagline, sx, 24);
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", sx, 28, 24, 12);
  let sy = 50;
  if (!blankLetter && (ctx.doc.type === "invoice" || ctx.doc.type === "quotation")) {
    sy = paymentDetailsAt(ctx, sx, sy, sideW - 8) + 3;
  }
  pdf.setFontSize(7.2);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(...rgb(palette.primary));
  txt(pdf, "CONTACT", sx, sy + 2.6);
  sy += 4.4;
  const lines = [
    ctx.branding.address,
    ctx.branding.phone,
    ctx.branding.email,
    ctx.branding.website,
    ...brandIdLines(ctx.branding),
  ].filter(Boolean);
  lines.forEach((line, i) => {
    setFont(pdf, 7.8, false, "#3a3f45");
    txt(pdf, fitText(pdf, line, sideW - 20), sx, sy + 3 + i * 4);
  });
  sy += lines.length * 4 + 4;
  if (!blankLetter) {
    if (ctx.images.stamp) pdf.addImage(ctx.images.stamp, "PNG", sx, sy, 40, 16);
    else {
      setFont(pdf, 9, true, palette.primary);
      txt(pdf, ctx.branding.companyName, sx, sy + 8);
    }
  }
  // main column head
  const mx = ctx.frame.x;
  const maw = ctx.frame.w;
  if (!blankLetter) {
    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb(palette.primary));
    txt(pdf, kickerFor(ctx.doc, ctx.branding), mx, 9.5);
    pdf.setFontSize(15);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf, headingFor(ctx.doc, ctx.branding), mx, 16.5);
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, ctx.doc.number, mx + maw, 16.5, { align: "right" });
    pdf.setDrawColor(...rgb("#d8d2c6"));
    pdf.setLineWidth(0.3);
    pdf.line(mx, 20.5, mx + maw, 20.5);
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
  txt(pdf, ctx.branding.companyName, PAGE_W / 2, 20, { align: "center" });
  if (ctx.branding.tagline) {
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#5b626b"));
    txt(pdf, ctx.branding.tagline, PAGE_W / 2, 24, { align: "center" });
  }
  if (ctx.images.logo) pdf.addImage(ctx.images.logo, "PNG", PAGE_W / 2 - 10, 26, 20, 12);
  const contacts = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website]
    .filter(Boolean)
    .join("  ·  ");
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...rgb("#5b626b"));
  txt(pdf, fitText(pdf, contacts, PAGE_W - MARGIN * 2), PAGE_W / 2, 46, { align: "center" });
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
    txt(pdf, kickerFor(ctx.doc, ctx.branding), MARGIN + 4, 64);
    pdf.setFontSize(13);
    txt(pdf, headingFor(ctx.doc, ctx.branding), MARGIN + 4, 72);
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#ffffff"));
    txt(pdf, `NO. ${ctx.doc.number}   DATE ${docDate(ctx, ctx.doc.issueDate)}`, PAGE_W - MARGIN - 4, 64, { align: "right" });
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
  } else {
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#22262b"));
    txt(pdf, ctx.branding.companyName.toUpperCase(), PAGE_W / 2, 150, { align: "center" });
  }
}

// ---------- document bodies ----------

function drawLetterBody(ctx: Ctx): void {
  const doc = ctx.doc;
  kickerFlow(ctx, "To");
  paragraph(ctx, doc.recipientName || doc.client?.companyName || "Client", { size: 10, bold: true, leading: 4.8 });
  const address = doc.recipientAddress || doc.client?.address || "";
  if (address) paragraph(ctx, address, { size: 9, color: "#3a3f45", leading: 4.4 });
  ctx.y += 3;
  const subject = doc.subject || doc.title;
  if (subject) paragraph(ctx, subject, { size: 12, bold: true, color: ctx.palette.primary, leading: 5.4, after: 2 });
  if (doc.body) paragraph(ctx, doc.body, { size: 9.4, leading: 4.8, color: "#2a2f35", after: 2 });
  paragraph(ctx, "Yours faithfully,", { size: 9.4, leading: 4.8, after: 4 });
  signOff(ctx, false, false);
}

function drawInvoiceBody(ctx: Ctx, numbered: boolean, formalDouble: boolean, hidePayment: boolean, hideStamp: boolean): void {
  const doc = ctx.doc;
  metaBand(ctx, doc.type === "invoice" ? "Bill To" : "Prepared For", [
    [doc.type === "invoice" ? "Invoice No." : "Quote No.", doc.number],
    ["Issue Date", docDate(ctx, doc.issueDate)],
    ...(doc.type === "invoice" && doc.supplyDate ? [["Supply date", docDate(ctx, doc.supplyDate)] as [string, string]] : []),
    [doc.type === "invoice" ? "Due Date" : "Valid Until", docDate(ctx, doc.type === "invoice" ? doc.dueDate : doc.validityDate)],
    ["Reference", doc.reference || ctx.job?.code || "—"],
  ]);
  if (doc.title) paragraph(ctx, doc.title, { size: 11, bold: true, leading: 5.2, after: 1.5 });
  lineItemsTable(ctx, numbered);
  summaryArea(ctx, { hidePayment });
  if (doc.notes) paragraph(ctx, doc.notes, { size: 8.4, color: "#3a3f45", leading: 4, after: 1.5 });
  if (doc.terms) paragraph(ctx, doc.terms, { size: 8.4, color: "#3a3f45", leading: 4, after: 1.5 });
  ctx.y += 2;
  signOff(ctx, formalDouble, hideStamp);
}

function drawJobCardBody(ctx: Ctx, numbered: boolean): void {
  const doc = ctx.doc;
  metaBand(ctx, "Client & Site", [
    ["Work Order", doc.number],
    ["Job Ref", doc.reference || ctx.job?.code || "—"],
    ["Issue Date", docDate(ctx, doc.issueDate)],
    ["Lead Tech", doc.technicianLead || ctx.technicians[0]?.name || "—"],
  ]);
  if (doc.title) paragraph(ctx, doc.title, { size: 11, bold: true, leading: 5.2, after: 1.5 });
  if (ctx.technicians.length > 0) {
    kickerFlow(ctx, "Assigned Crew");
    crewTable(ctx, ctx.technicians);
  }
  kickerFlow(ctx, "Scope of Works & Materials");
  lineItemsTable(ctx, numbered);
  if (doc.notes) paragraph(ctx, doc.notes, { size: 8.4, color: "#3a3f45", leading: 4, after: 1.5 });
  ctx.y += 4;
  signOff(ctx, false, true);
}

function drawCertificateBody(ctx: Ctx): void {
  const doc = ctx.doc;
  const clientName = doc.recipientName || doc.client?.companyName || "Client";
  paragraph(
    ctx,
    `This certifies that ${ctx.branding.companyName} has duly executed and completed the contracted works described below for ${clientName} in accordance with agreed specifications.`,
    { size: 9.4, leading: 4.8, color: "#2a2f35", after: 4 }
  );
  metaBand(ctx, "Client & Site Location", [
    ["Certificate No.", doc.number],
    ["Job Ref", doc.reference || ctx.job?.code || "—"],
    ["Completion Date", docDate(ctx, doc.issueDate)],
    ["Lead Technician", doc.technicianLead || "—"],
  ]);
  ctx.y += 2;
  calloutBox(ctx, "Summary of Works Completed", doc.workCompleted || doc.notes || doc.title);
  signOff(ctx, true, false);
}

// ---------- footers ----------

function footer(ctx: Ctx, page: number, total: number): void {
  const pdf = ctx.pdf;
  const x = ctx.frame.x;
  const w = ctx.frame.w;
  const y = PAGE_H - 14;
  rule(ctx, x, y - 8, w, "#d8d2c6");

  const label = total > 1 ? `${DOCUMENT_TYPE_LABEL[ctx.doc.type]} · Page ${page} of ${total}` : DOCUMENT_TYPE_LABEL[ctx.doc.type];
  setFont(pdf, 6.9, false, "#8a9099");
  const labelW = pdf.getTextWidth(label);
  txt(pdf, label, x + w, y, { align: "right" });

  setFont(pdf, 7.6, true, "#22262b");
  txt(pdf, fitText(pdf, ctx.branding.companyName, w - labelW - 4), x, y);

  const contact = [ctx.branding.address, ctx.branding.phone, ctx.branding.email, ctx.branding.website].filter(Boolean).join("  ·  ");
  const ids = brandIdLines(ctx.branding).join("  ·  ");
  setFont(pdf, 7.6, false, "#5b626b");
  txt(pdf, fitText(pdf, contact, w), x, y + 3.6);
  if (ids) txt(pdf, fitText(pdf, ids, w), x, y + 7.2);
}

function stampFooters(ctx: Ctx): void {
  const pdf = ctx.pdf;
  const total = pdf.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    pdf.setPage(page);
    footer(ctx, page, total);
  }
  pdf.setPage(total);
}

// ---------- entry point ----------

export async function buildDocumentPdfBlob(input: DocumentPdfInput): Promise<Blob> {
  const { document: doc, branding, job, technicians = [] } = input;
  const palette = buildDocPalette(branding.primaryColor, branding.accentColor);
  const pdf = pdfNew();
  const images = {
    logo: await fetchImage(branding.logoUrl),
    stamp: await fetchImage(branding.stampUrl),
    signature: await fetchImage(branding.signatureUrl),
  };
  const tpl: DocumentTemplate =
    doc.template === "B" || doc.template === "C" || doc.template === "D" || doc.template === "E" ? doc.template : "A";
  const frame = FRAMES[tpl];
  const ctx: Ctx = {
    pdf,
    doc,
    branding,
    job,
    technicians,
    palette,
    currency: branding.currency || "GBP",
    images,
    tpl,
    frame,
    y: frame.top,
  };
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
    txt(pdf, branding.companyName.toUpperCase(), PAGE_W / 2, PAGE_H / 2 - 8, { align: "center" });
    pdf.setFontSize(11);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...rgb("#b8b2a6"));
    txt(pdf, branding.tagline || "", PAGE_W / 2, PAGE_H / 2 + 2, { align: "center" });
  } else if (doc.type === "letterhead") {
    drawLetterBody(ctx);
  } else if (doc.type === "job_card") {
    drawJobCardBody(ctx, tpl === "B");
  } else if (doc.type === "certificate") {
    drawCertificateBody(ctx);
  } else {
    drawInvoiceBody(ctx, tpl === "B", tpl === "E", tpl === "D", tpl === "D");
  }

  stampFooters(ctx);
  return pdf.output("blob");
}
