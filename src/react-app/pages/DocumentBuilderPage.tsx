import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { amountInWords, computeTotals, todayIso } from "../../shared/money";
import type { DocumentRecord, DocumentType, LineItem, TaxRate } from "../../shared/types";
import { DOCUMENT_TYPE_LABEL, DOCUMENT_TYPES } from "../../shared/types";
import { patch, post } from "../api";
import { useCache } from "../cache-context";
import { DocumentPreview } from "../components/DocumentPreview";
import { TemplatePicker } from "../components/TemplatePicker";
import { savePdf, sharePdf, printPdf } from "../lib/pdf-actions";
import { PdfToast } from "../components/PdfToast";
import { publicUrl } from "../lib/api-base";
import { useSession } from "../session";

function emptyItem(rate?: TaxRate, fallbackPercent = 0, taxLabel = "Tax"): LineItem {
  const percent = rate?.percent || fallbackPercent;
  return {
    id: crypto.randomUUID(),
    description: "",
    qty: 1,
    unit: "pcs",
    rateCents: 0,
    taxPercent: percent,
    taxKind: rate?.kind ?? (percent ? "standard" : "zero"),
    taxLabel: rate?.label && rate.percent ? rate.label : `${taxLabel} ${percent}%`,
  };
}

export function DocumentBuilderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { branding } = useSession();
  const { cache, revalidateClients, revalidateJobs, revalidateDocument, upsertDocument } = useCache();
  const clients = cache.clients ?? [];
  const jobs = cache.jobs ?? [];
  const navigate = useNavigate();
  const cachedDoc = id ? cache.documentsById[id] ?? cache.documents?.find((item) => item.id === id) ?? null : null;
  const [doc, setDoc] = useState<DocumentRecord | null>(cachedDoc);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [sharePath, setSharePath] = useState("");
  const [shareMode, setShareMode] = useState<"link" | "both" | null>(null);
  const loadedId = useRef<string | null>(id ?? null);
  const draftReady = useRef(Boolean(id && cachedDoc));
  const dirty = useRef(false);

  useEffect(() => {
    void revalidateClients();
    void revalidateJobs({ all: true });
  }, [revalidateClients, revalidateJobs]);

  useEffect(() => {
    if (id) {
      if (loadedId.current !== id) {
        loadedId.current = id;
        draftReady.current = false;
        dirty.current = false;
        if (cachedDoc) {
          setDoc(cachedDoc);
          draftReady.current = true;
        }
      } else if (!draftReady.current && cachedDoc) {
        setDoc(cachedDoc);
        draftReady.current = true;
      }
      void revalidateDocument(id).then((fresh) => {
        if (!fresh || dirty.current) return;
        setDoc(fresh);
        draftReady.current = true;
      });
      return;
    }
    if (draftReady.current && doc?.id === "new") return;
    const type = (params.get("type") as DocumentType) || "invoice";
    const jobId = params.get("jobId");
    const job = jobs.find((item) => item.id === jobId);
    if (jobId && !job && cache.jobs === null) return;
    draftReady.current = true;
    loadedId.current = null;
    setDoc({
      id: "new",
      organizationId: "",
      number: "DRAFT",
      type,
      template: branding?.defaultTemplate ?? "A",
      status: "draft",
      jobId: job?.id ?? null,
      clientId: job?.clientId ?? null,
      title: DOCUMENT_TYPE_LABEL[type],
      issueDate: todayIso(branding?.timeZone),
      dueDate: null,
      validityDate: null,
      invoiceKind: type === "invoice" ? "tax" : null,
      letterheadMode: "letter",
      vatEnabled: (type === "invoice" || type === "quotation") && Boolean(branding?.taxRegistered),
      vatPercent: branding?.vatPercent ?? 20,
      discountCents: 0,
      subtotalCents: 0,
      vatCents: 0,
      totalCents: 0,
      amountInWords: amountInWords(0, branding?.currency ?? "GBP"),
      supplyDate: type === "invoice" ? todayIso(branding?.timeZone) : null,
      taxPricing: branding?.taxPricing ?? "exclusive",
      taxBreakdown: [],
      notes: "",
      terms: branding?.paymentTerms ?? "",
      body: "",
      recipientName: job?.client?.companyName ?? "",
      recipientAddress: job?.client?.address ?? "",
      reference: job ? `${job.code} ${job.title}` : "",
      subject: "",
      signatoryName: "",
      signatoryTitle: "",
      workCompleted: "",
      technicianLead: "",
      clientRepresentative: "",
      lineItems: [emptyItem(branding?.taxRates?.[0], branding?.vatPercent ?? 0, branding?.taxLabel ?? "Tax")],
      createdAt: "",
      updatedAt: "",
    });
  }, [id, params, jobs, branding, cachedDoc, revalidateDocument, cache.jobs, doc?.id]);

  const live = useMemo(() => {
    if (!doc) return null;
    const totals = computeTotals(doc.lineItems, doc.vatEnabled, doc.vatPercent, doc.discountCents, doc.taxPricing ?? branding?.taxPricing, branding?.taxLabel ?? "Tax");
    return {
      ...doc,
      ...totals,
      amountInWords: amountInWords(totals.totalCents, branding?.currency ?? "GBP"),
    };
  }, [doc, branding]);

  if (!live || !branding) return <div className="record-list" aria-hidden="true" />;

  const update = (patchValue: Partial<DocumentRecord>) => {
    dirty.current = true;
    setDoc((current) => (current ? { ...current, ...patchValue } : current));
  };

  async function save() {
    if (!doc) return;
    setSaving(true);
    try {
      const payload = {
        type: doc.type,
        template: doc.template,
        status: doc.status,
        jobId: doc.jobId,
        clientId: doc.clientId,
        title: doc.title,
        issueDate: doc.issueDate,
        dueDate: doc.dueDate,
        validityDate: doc.validityDate,
        invoiceKind: doc.invoiceKind,
        letterheadMode: doc.letterheadMode,
        vatEnabled: doc.vatEnabled,
        vatPercent: doc.vatPercent,
        discountCents: doc.discountCents,
        supplyDate: doc.supplyDate,
        taxPricing: doc.taxPricing,
        notes: doc.notes,
        terms: doc.terms,
        body: doc.body,
        recipientName: doc.recipientName,
        recipientAddress: doc.recipientAddress,
        reference: doc.reference,
        subject: doc.subject,
        signatoryName: doc.signatoryName,
        signatoryTitle: doc.signatoryTitle,
        workCompleted: doc.workCompleted,
        technicianLead: doc.technicianLead,
        clientRepresentative: doc.clientRepresentative,
        lineItems: doc.lineItems,
      };
      const saved = id ? await patch<DocumentRecord>(`/api/documents/${id}`, payload) : await post<DocumentRecord>("/api/documents", payload);
      upsertDocument(saved);
      dirty.current = false;
      setDoc(saved);
      if (!id) navigate(`/documents/${saved.id}`, { replace: true });
    } finally {
      setSaving(false);
    }
  }

  async function ensureShareLink() {
    if (!id) {
      setPdfNote("Save the document before sending a client link.");
      return "";
    }
    const result = await post<{ path: string; document: DocumentRecord }>(`/api/documents/${id}/share-link`);
    upsertDocument(result.document);
    setDoc(result.document);
    setSharePath(result.path);
    return publicUrl(result.path);
  }

  async function shareClient(mode: "link" | "pdf" | "both") {
    if (mode === "pdf") {
      await runPdf("save");
      return;
    }
    const url = await ensureShareLink();
    if (!url) return;
    setShareMode(mode);
    if (mode === "both") await runPdf("save");
  }

  async function runPdf(kind: "save" | "share" | "print") {
    if (!live) {
      setPdfNote("No preview is ready yet.");
      return;
    }
    setPdfBusy(kind);
    setPdfNote(null);
    if (!branding) {
      setPdfNote("Branding is not ready yet — try again in a moment.");
      return;
    }
    try {
      const job = jobs.find((j) => j.id === live.jobId) ?? null;
      const technicians = job?.technicians ?? [];
      const filename = `${live.number}.pdf`;
      const result =
        kind === "save"
          ? await savePdf(filename, live, branding, job, technicians)
          : kind === "share"
            ? await sharePdf(filename, live, branding, job, technicians, live.number, `${live.title} · ${live.amountInWords}`)
            : await printPdf(filename, live, branding, job, technicians);
      setPdfNote(result.message);
    } catch (error) {
      setPdfNote(error instanceof Error ? error.message : "Could not generate the PDF.");
    } finally {
      setPdfBusy(null);
    }
  }

  return (
    <div className="stack">
      <PdfToast message={pdfNote} onClose={() => setPdfNote(null)} />
      <div className="topbar">
        <div>
          <div className="crumbs">Document builder</div>
          <h1 className="page-title mono">{live.number}</h1>
        </div>
        <div className="toolbar">
          <button className="btn btn-primary" type="button" onClick={() => void save()} disabled={saving}>
            Save
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => void runPdf("save")}
            disabled={!!pdfBusy}
          >
            Download PDF
          </button>
          <button className="btn" type="button" onClick={() => void runPdf("print")} disabled={!!pdfBusy}>
            Print
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => void runPdf("share")}
            disabled={!!pdfBusy}
          >
            Share PDF
          </button>
          {live.type === "quotation" || live.type === "invoice" ? (
            <>
              <button className="btn" type="button" onClick={() => void shareClient("link")}>
                Send link
              </button>
              <button className="btn" type="button" onClick={() => void shareClient("both")}>
                Send both
              </button>
            </>
          ) : null}
          {live.type === "quotation" && live.status === "approved" && id && (!live.jobId || ["lead", "quoted"].includes(jobs.find((job) => job.id === live.jobId)?.status ?? "lead")) ? (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                void post<{ jobId: string }>(`/api/documents/${id}/start-job`).then((result) => {
                  navigate(`/jobs/${result.jobId}`);
                });
              }}
            >
              Start job from quote
            </button>
          ) : null}
          {live.type === "invoice" && live.status !== "paid" && id ? (
            <button
              className="btn"
              type="button"
              onClick={() => {
                void post<DocumentRecord>(`/api/documents/${id}/mark-paid`).then((invoice) => {
                  upsertDocument(invoice);
                  setDoc(invoice);
                });
              }}
            >
              Mark paid
            </button>
          ) : null}
          {live.type === "quotation" && id ? (
            <button
              className="btn"
              type="button"
              onClick={() => {
                void post<DocumentRecord>(`/api/documents/${id}/convert`).then((invoice) => {
                  upsertDocument(invoice);
                  navigate(`/documents/${invoice.id}`);
                });
              }}
            >
              Convert Quote → Invoice
            </button>
          ) : null}
        </div>
      </div>
      {live.approval ? (
        <p className="access-note">
          Client {live.approval.decision}
          {live.approval.clientName ? ` · ${live.approval.clientName}` : ""}
          {live.approval.note ? ` · ${live.approval.note}` : ""}
        </p>
      ) : null}
      {shareMode && sharePath ? (
        <div className="card stack share-panel">
          <strong>{shareMode === "both" ? "Send link and PDF" : "Send link"}</strong>
          <p className="muted share-url">{publicUrl(sharePath)}</p>
          <div className="toolbar">
            <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${live.number} ${publicUrl(sharePath)}`)}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            <a className="btn" href={`sms:?body=${encodeURIComponent(`${live.number} ${publicUrl(sharePath)}`)}`}>
              SMS
            </a>
            <a className="btn" href={`mailto:?subject=${encodeURIComponent(live.number)}&body=${encodeURIComponent(`${live.title}\n${publicUrl(sharePath)}`)}`}>
              Email
            </a>
            <button
              className="btn"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(publicUrl(sharePath));
                setPdfNote("Link copied.");
              }}
            >
              Copy link
            </button>
          </div>
        </div>
      ) : null}
      <div className="grid-2">
        <div className="card stack">
          <div className="form-grid">
            <label className="field">
              <span>Type</span>
              <select value={live.type} onChange={(event) => update({ type: event.target.value as DocumentType })}>
                {DOCUMENT_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {DOCUMENT_TYPE_LABEL[item]}
                  </option>
                ))}
              </select>
            </label>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <span>Template</span>
              <TemplatePicker value={live.template} onChange={(template) => update({ template })} primaryColor={branding?.primaryColor} accentColor={branding?.accentColor} />
            </div>
            <label className="field">
              <span>Client</span>
              <select
                value={live.clientId ?? ""}
                onChange={(event) => {
                  const client = clients.find((item) => item.id === event.target.value);
                  update({
                    clientId: client?.id ?? null,
                    recipientName: client?.companyName ?? live.recipientName,
                    recipientAddress: client?.address ?? live.recipientAddress,
                  });
                }}
              >
                <option value="">None</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.companyName}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Job</span>
              <select value={live.jobId ?? ""} onChange={(event) => update({ jobId: event.target.value || null })}>
                <option value="">None</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.code} {job.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Title</span>
            <input value={live.title} onChange={(event) => update({ title: event.target.value })} />
          </label>
          {live.type === "invoice" ? (
            <label className="field">
              <span>Invoice kind</span>
              <select value={live.invoiceKind ?? "tax"} onChange={(event) => update({ invoiceKind: event.target.value as "tax" | "proforma" })}>
                <option value="tax">{branding.taxRegistered ? "Tax invoice" : "Invoice"}</option>
                <option value="proforma">Proforma invoice</option>
              </select>
            </label>
          ) : null}
          <div className="form-grid">
            <label className="field">
              <span>Issue date</span>
              <input type="date" value={live.issueDate} onChange={(event) => update({ issueDate: event.target.value })} />
            </label>
            {live.type === "invoice" ? (
              <label className="field">
                <span>Supply date</span>
                <input type="date" value={live.supplyDate ?? ""} onChange={(event) => update({ supplyDate: event.target.value || null })} />
              </label>
            ) : null}
            <label className="field">
              <span>{live.type === "quotation" ? "Validity date" : "Due date"}</span>
              <input
                type="date"
                value={(live.type === "quotation" ? live.validityDate : live.dueDate) ?? ""}
                onChange={(event) =>
                  update(live.type === "quotation" ? { validityDate: event.target.value } : { dueDate: event.target.value })
                }
              />
            </label>
          </div>
          <label className="field">
            <span>Recipient</span>
            <input value={live.recipientName} onChange={(event) => update({ recipientName: event.target.value })} />
          </label>
          <label className="field">
            <span>Recipient address</span>
            <input value={live.recipientAddress} onChange={(event) => update({ recipientAddress: event.target.value })} />
          </label>
          <label className="field">
            <span>Reference / subject</span>
            <input value={live.reference} onChange={(event) => update({ reference: event.target.value })} />
          </label>
          {live.type === "letterhead" ? (
            <>
              <div className="mode-toggle" role="tablist" aria-label="Letterhead mode">
                <button
                  className={`tab${live.letterheadMode !== "blank" ? " active" : ""}`}
                  type="button"
                  onClick={() => update({ letterheadMode: "letter" })}
                >
                  Write Official Letter
                </button>
                <button
                  className={`tab${live.letterheadMode === "blank" ? " active" : ""}`}
                  type="button"
                  onClick={() => update({ letterheadMode: "blank" })}
                >
                  Blank Printable Letterhead
                </button>
              </div>
              {live.letterheadMode !== "blank" ? (
                <>
                  <label className="field">
                    <span>Subject</span>
                    <input value={live.subject} onChange={(event) => update({ subject: event.target.value })} />
                  </label>
                  <label className="field">
                    <span>Letter body</span>
                    <textarea value={live.body} onChange={(event) => update({ body: event.target.value })} />
                  </label>
                </>
              ) : (
                <p className="muted">Blank stationery prints the branded header, writing area and footer only.</p>
              )}
            </>
          ) : null}
          {live.type === "certificate" ? (
            <>
              <label className="field">
                <span>Work completed</span>
                <textarea value={live.workCompleted} onChange={(event) => update({ workCompleted: event.target.value })} />
              </label>
              <label className="field">
                <span>Technician lead</span>
                <input value={live.technicianLead} onChange={(event) => update({ technicianLead: event.target.value })} />
              </label>
              <label className="field">
                <span>Client representative</span>
                <input value={live.clientRepresentative} onChange={(event) => update({ clientRepresentative: event.target.value })} />
              </label>
            </>
          ) : null}
          {live.type !== "letterhead" && live.type !== "certificate" ? (
            <div className="stack">
              <div className="spread">
                <strong>Line items</strong>
                <button className="btn" type="button" onClick={() => update({ lineItems: [...live.lineItems, emptyItem(branding.taxRates?.[0], branding.vatPercent, branding.taxLabel)] })}>
                  Add line
                </button>
              </div>
              {live.lineItems.map((item, index) => (
                <div className="form-grid" key={item.id}>
                  <input
                    placeholder="Description"
                    value={item.description}
                    onChange={(event) => {
                      const lineItems = live.lineItems.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, description: event.target.value } : row,
                      );
                      update({ lineItems });
                    }}
                  />
                  <input
                    type="number"
                    value={item.qty}
                    onChange={(event) => {
                      const lineItems = live.lineItems.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, qty: Number(event.target.value) } : row,
                      );
                      update({ lineItems });
                    }}
                  />
                  <input
                    value={item.unit}
                    onChange={(event) => {
                      const lineItems = live.lineItems.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, unit: event.target.value } : row,
                      );
                      update({ lineItems });
                    }}
                  />
                  <input
                    type="number"
                    value={item.rateCents / 100}
                    onChange={(event) => {
                      const lineItems = live.lineItems.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, rateCents: Math.round(Number(event.target.value) * 100) } : row,
                      );
                      update({ lineItems });
                    }}
                  />
                  <select
                    value={`${item.taxKind ?? "standard"}:${item.taxPercent ?? live.vatPercent}`}
                    onChange={(event) => {
                      const [kind, percent] = event.target.value.split(":");
                      const rate = branding.taxRates.find((entry) => entry.kind === kind && String(entry.percent) === percent);
                      const lineItems = live.lineItems.map((row, rowIndex) =>
                        rowIndex === index
                          ? { ...row, taxKind: (rate?.kind ?? kind) as LineItem["taxKind"], taxPercent: Number(percent), taxLabel: rate?.label }
                          : row,
                      );
                      update({ lineItems });
                    }}
                  >
                    {(branding.taxRates.length ? branding.taxRates : [{ id: "default", label: `${branding.taxLabel} ${live.vatPercent}%`, percent: live.vatPercent, kind: "standard" as const }]).map((rate) => (
                      <option key={rate.id} value={`${rate.kind}:${rate.percent}`}>
                        {rate.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <label className="row">
                <input type="checkbox" checked={live.vatEnabled} onChange={(event) => update({ vatEnabled: event.target.checked })} />
                Apply {branding.taxLabel || "tax"}
              </label>
              <label className="field">
                <span>Tax pricing</span>
                <select value={live.taxPricing ?? "exclusive"} onChange={(event) => update({ taxPricing: event.target.value === "inclusive" ? "inclusive" : "exclusive" })}>
                  <option value="exclusive">Tax exclusive</option>
                  <option value="inclusive">Tax inclusive</option>
                </select>
              </label>
              <label className="field">
                <span>Discount ({branding.currency})</span>
                <input
                  type="number"
                  value={live.discountCents / 100}
                  onChange={(event) => update({ discountCents: Math.round(Number(event.target.value) * 100) })}
                />
              </label>
              <p className="mono">{live.amountInWords}</p>
            </div>
          ) : null}
          {live.type === "letterhead" && live.letterheadMode === "blank" ? null : (
            <label className="field">
              <span>Notes / terms</span>
              <textarea value={live.notes} onChange={(event) => update({ notes: event.target.value })} />
            </label>
          )}
        </div>
        <div className="preview-shell">
          <div className="preview-toolbar">
            <strong>LIVE A4 PREVIEW</strong>
          </div>
          <div className="a4-scale">
            <div className="a4-clip">
              <DocumentPreview
                document={live}
                branding={branding}
                job={jobs.find((job) => job.id === live.jobId)}
                technicians={jobs.find((job) => job.id === live.jobId)?.technicians}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
