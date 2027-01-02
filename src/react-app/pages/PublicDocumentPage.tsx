import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { Branding, DocumentRecord } from "../../shared/types";
import { DocumentPreview } from "../components/DocumentPreview";
import { formatMoney } from "../../shared/money";
import { apiUrl } from "../lib/api-base";
import { savePdf } from "../lib/pdf-actions";
import { PdfToast } from "../components/PdfToast";

type Payload = {
  token: string;
  document: DocumentRecord;
  branding: Branding;
  approval: { decision: string; clientName: string; note: string; createdAt: string } | null;
  canDecide: boolean;
};

export function PublicDocumentPage() {
  const { token } = useParams();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    void fetch(apiUrl(`/api/public/documents/${token}`))
      .then(async (response) => {
        const data = (await response.json()) as Payload & { error?: string };
        if (!response.ok) throw new Error(data.error || "Document not found");
        setPayload(data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Document not found"));
  }, [token]);

  async function download() {
    if (!payload) return;
    setBusy(true);
    try {
      const result = await savePdf(`${payload.document.number}.pdf`, payload.document, payload.branding, payload.document.job ?? null);
      setMessage(result.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not generate the PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: "approved" | "declined") {
    if (!token) return;
    setBusy(true);
    const response = await fetch(apiUrl(`/api/public/documents/${token}/decide`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, clientName: name, note }),
    });
    const data = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setMessage(data.error || "Could not save your decision.");
      return;
    }
    setPayload((current) =>
      current
        ? {
            ...current,
            canDecide: false,
            document: { ...current.document, status: decision },
            approval: { decision, clientName: name, note, createdAt: new Date().toISOString() },
          }
        : current,
    );
    setMessage(decision === "approved" ? "Thank you. The quotation is approved." : "The quotation was declined.");
  }

  if (error) return <div className="client-report"><p className="muted">{error}</p></div>;
  if (!payload) return <div className="client-report"><p className="muted">Loading document…</p></div>;

  const quote = payload.document.type === "quotation";
  const shortName = payload.branding.companyName.split(" ")[0];

  return (
    <div className="client-report public-doc">
      <PdfToast message={message || null} onClose={() => setMessage("")} />
      <header className="client-bar">
        <b>{shortName}</b>
        <span>SiteLoop</span>
      </header>
      <main>
        <section>
          <h1>{quote ? "Quotation" : "Invoice"} {payload.document.number}</h1>
          <p>{payload.document.title}</p>
          <p className="muted">View and download only. Payment is arranged directly with {shortName}.</p>
        </section>
        <section className="public-lines">
          <h2>Items</h2>
          {payload.document.lineItems.map((item) => (
            <div key={item.id} className="public-line">
              <span>{item.description}</span>
              <strong className="mono">{formatMoney(Math.round(item.qty * item.rateCents), payload.branding.currency, payload.branding.locale)}</strong>
            </div>
          ))}
          <div className="public-line">
            <span>Subtotal</span>
            <strong className="mono">{formatMoney(payload.document.subtotalCents, payload.branding.currency, payload.branding.locale)}</strong>
          </div>
          {payload.document.vatEnabled ? (
            <div className="public-line">
              <span>{payload.branding.taxLabel || "Tax"} {payload.document.vatPercent}%</span>
              <strong className="mono">{formatMoney(payload.document.vatCents, payload.branding.currency, payload.branding.locale)}</strong>
            </div>
          ) : null}
          <div className="public-line">
            <span>Total due</span>
            <strong className="mono">{formatMoney(payload.document.totalCents, payload.branding.currency, payload.branding.locale)}</strong>
          </div>
        </section>
        <div className="preview-shell">
          <div className="a4-scale">
            <div className="a4-clip">
              <DocumentPreview document={payload.document} branding={payload.branding} job={payload.document.job} />
            </div>
          </div>
        </div>
        <section>
          <button className="btn-main" type="button" onClick={() => void download()} disabled={busy}>
            Download PDF
          </button>
        </section>
        {quote ? (
          <section>
            <h2>Your decision</h2>
            {payload.approval ? (
              <p>
                {payload.approval.decision === "approved" ? "Approved" : "Declined"}
                {payload.approval.clientName ? ` by ${payload.approval.clientName}` : ""}
                {payload.approval.note ? `. Note: ${payload.approval.note}` : "."}
              </p>
            ) : payload.canDecide ? (
              <>
                <label className="field">
                  <span>Name (optional)</span>
                  <input value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="field">
                  <span>Note (optional)</span>
                  <textarea value={note} onChange={(event) => setNote(event.target.value)} />
                </label>
                <button className="btn-main" type="button" onClick={() => void decide("approved")} disabled={busy}>
                  Approve
                </button>
                <button className="btn-plain" type="button" onClick={() => void decide("declined")} disabled={busy}>
                  Decline
                </button>
              </>
            ) : (
              <p>This quotation is {payload.document.status}.</p>
            )}
          </section>
        ) : (
          <section>
            <h2>Invoice</h2>
            <p>
              This invoice is for viewing and download. The business marks it paid after they receive payment.
              {payload.document.status === "paid" ? " Status: paid." : ""}
            </p>
          </section>
        )}
        {message && !message.startsWith("Download complete") ? <p className="muted">{message}</p> : null}
      </main>
    </div>
  );
}
