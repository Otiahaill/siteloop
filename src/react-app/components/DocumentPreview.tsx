import type { CSSProperties } from "react";
import { businessIdLines, invoiceHeading, invoiceKicker, paymentMethodLines } from "../../shared/locale";
import { formatAmount, formatDate, lineAmountCents } from "../../shared/money";
import type { Branding, DocumentRecord, DocumentTemplate, Job, Technician } from "../../shared/types";
import { DOCUMENT_TYPE_LABEL } from "../../shared/types";
import { apiUrl } from "../lib/api-base";
import { buildDocPalette } from "../lib/logo-colors";
import { BrandLogo } from "./Marks";

type Props = {
  document: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians?: Technician[];
};

function docHeading(document: DocumentRecord, branding: Branding): string {
  switch (document.type) {
    case "invoice":
      return invoiceHeading(document, branding);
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

function docKicker(document: DocumentRecord, branding: Branding): string {
  switch (document.type) {
    case "invoice":
      return invoiceKicker(document, branding);
    case "quotation":
      return "Commercial Estimate";
    case "letterhead":
      return "Official Correspondence";
    case "job_card":
      return "Field Dispatch Order";
    case "certificate":
      return "Handover & Sign-Off";
  }
}

function ContactLines({ branding, inline = false }: { branding: Branding; inline?: boolean }) {
  const parts = [
    branding.address,
    branding.phone,
    branding.email,
    branding.website,
    ...businessIdLines(branding.businessIds ?? []).map((item) => `${item.label} ${item.value}`),
  ].filter(Boolean);

  if (inline) {
    return <div className="doc-contact-inline">{parts.join("  ·  ")}</div>;
  }
  return (
    <div className="doc-contact">
      {branding.address ? <div>{branding.address}</div> : null}
      {branding.phone ? <div className="mono">{branding.phone}</div> : null}
      {branding.email ? <div>{branding.email}</div> : null}
      {branding.website ? <div>{branding.website}</div> : null}
      {businessIdLines(branding.businessIds ?? []).map((item) => (
        <div className="mono" key={`${item.label}-${item.value}`}>
          {item.label} {item.value}
        </div>
      ))}
    </div>
  );
}

function PaymentDetails({ branding, compact = false }: { branding: Branding; compact?: boolean }) {
  const lines = (branding.paymentMethods ?? []).flatMap((method) => paymentMethodLines(method));
  if (!lines.length) return null;
  return (
    <div className={`pay-box${compact ? " compact" : ""}`}>
      <div className="doc-kicker">Payment details</div>
      {lines.map((line) => (
        <div className="pay-row" key={`${line.label}-${line.value}`}>
          <span>{line.label}</span>
          <strong className="mono">{line.value}</strong>
        </div>
      ))}
    </div>
  );
}

function LineItemsTable({
  document,
  currency,
  numbered = false,
}: {
  document: DocumentRecord;
  currency: string;
  numbered?: boolean;
}) {
  return (
    <table className="doc-table">
      <thead>
        <tr>
          {numbered ? <th className="col-idx">#</th> : null}
          <th>Description</th>
          <th className="num">Qty</th>
          <th>Unit</th>
          <th className="num">Rate ({currency})</th>
          <th className="num">Amount ({currency})</th>
        </tr>
      </thead>
      <tbody>
        {document.lineItems.map((item, idx) => (
          <tr key={item.id}>
            {numbered ? <td className="col-idx mono">{String(idx + 1).padStart(2, "0")}</td> : null}
            <td>{item.description}</td>
            <td className="num mono">{item.qty}</td>
            <td>{item.unit}</td>
            <td className="num mono">{formatAmount(item.rateCents)}</td>
            <td className="num mono">{formatAmount(lineAmountCents(item))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TotalsBlock({ document, branding }: { document: DocumentRecord; branding: Branding }) {
  return (
    <div className="doc-totals">
      <div className="tot-row">
        <span>Subtotal</span>
        <span className="mono">{formatAmount(document.subtotalCents, branding.locale)}</span>
      </div>
      {document.discountCents > 0 ? (
        <div className="tot-row">
          <span>Discount</span>
          <span className="mono">-{formatAmount(document.discountCents, branding.locale)}</span>
        </div>
      ) : null}
      {document.vatEnabled
        ? (document.taxBreakdown?.length
            ? document.taxBreakdown.map((row) => ({
                ...row,
                label: /^\d+(\.\d+)?%$/.test(row.label) ? `${branding.taxLabel || "Tax"} ${row.label}` : row.label,
              }))
            : [{ key: "vat", label: `${branding.taxLabel || "Tax"} ${document.vatPercent}%`, taxCents: document.vatCents }]
          ).map((row) => (
            <div className="tot-row" key={row.key}>
              <span>{row.label}</span>
              <span className="mono">{formatAmount(row.taxCents, branding.locale)}</span>
            </div>
          ))
        : null}
      <div className="tot-row grand">
        <strong>Total Due ({branding.currency || "GBP"})</strong>
        <strong className="mono">{formatAmount(document.totalCents, branding.locale)}</strong>
      </div>
    </div>
  );
}

function SignOffBlock({
  branding,
  document,
  formalDouble = false,
  hideStamp = false,
}: {
  branding: Branding;
  document: DocumentRecord;
  formalDouble?: boolean;
  hideStamp?: boolean;
}) {
  if (formalDouble) {
    return (
      <div className="formal-sign-grid">
        <div className="formal-sign-box">
          <div className="doc-kicker">Prepared By / Authorised Signatory</div>
          {branding.signatureUrl ? (
            <img className="sign-img" src={apiUrl(branding.signatureUrl)} alt="Signature" />
          ) : (
            <div className="sign-space" />
          )}
          <div className="sign-line">
            <strong>{document.signatoryName || "Authorised signatory"}</strong>
            {document.signatoryTitle ? <div>{document.signatoryTitle}</div> : null}
          </div>
        </div>
        <div className="formal-sign-box">
          <div className="doc-kicker">Client Acceptance &amp; Official Stamp</div>
          <div className="formal-stamp-row">
            <div className="sign-line" style={{ flex: 1 }}>
              <strong>{document.clientRepresentative || "Client Representative"}</strong>
              <div>Name, Signature &amp; Date</div>
            </div>
            <div className="stamp-box">
              {branding.stampUrl ? (
                <img className="stamp-img" src={apiUrl(branding.stampUrl)} alt="Stamp" />
              ) : (
                <span>{branding.companyName}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="doc-foot">
      <div>
        {branding.signatureUrl ? (
          <img className="sign-img" src={apiUrl(branding.signatureUrl)} alt="Signature" />
        ) : (
          <div className="sign-space" />
        )}
        <div className="sign-line">
          <strong>{document.signatoryName || "Authorised signatory"}</strong>
          {document.signatoryTitle ? <div>{document.signatoryTitle}</div> : null}
        </div>
      </div>
      {!hideStamp ? (
        <div className="stamp-box">
          {branding.stampUrl ? (
            <img className="stamp-img" src={apiUrl(branding.stampUrl)} alt="Stamp" />
          ) : (
            <span>{branding.companyName}</span>
          )}
        </div>
      ) : null}
    </div>
  );
}

function FooterStrip({ branding, centered = false }: { branding: Branding; centered?: boolean }) {
  const details = [
    branding.address,
    branding.phone,
    branding.email,
    branding.website,
    ...businessIdLines(branding.businessIds ?? []).map((item) => `${item.label} ${item.value}`),
  ]
    .filter(Boolean)
    .join("  ·  ");
  return (
    <footer className={`doc-bottom${centered ? " centered" : ""}`}>
      <strong>{branding.companyName}</strong>
      <span>{details}</span>
    </footer>
  );
}

function DocumentBodyContent({
  document,
  branding,
  job,
  technicians,
  template,
  hidePaymentInBody = false,
  hideStampInSignOff = false,
}: {
  document: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians: Technician[];
  template: DocumentTemplate;
  hidePaymentInBody?: boolean;
  hideStampInSignOff?: boolean;
}) {
  const currency = branding.currency || "GBP";
  const numbered = template === "B";
  const formalDouble = template === "E";
  const clientName = document.recipientName || document.client?.companyName || "Client";
  const clientAddress = document.recipientAddress || document.client?.address || "";

  if (document.type === "letterhead") {
    return (
      <div className="doc-section-stack">
        <div className="letter-mast">
          <div>
            <div className="doc-kicker">Reference</div>
            <div className="mono">{document.reference || document.number}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="doc-kicker">Date</div>
            <div className="mono">{formatDate(document.issueDate, branding.locale, branding.timeZone)}</div>
          </div>
        </div>
        <div className="letter-recipient">
          <div className="doc-kicker">To</div>
          <strong>{clientName}</strong>
          {clientAddress ? <div>{clientAddress}</div> : null}
        </div>
        <h2 className="letter-subject">{document.subject || document.title}</h2>
        <div className="letter-body">{document.body}</div>
        <p className="letter-close">Yours faithfully,</p>
        <SignOffBlock branding={branding} document={document} formalDouble={false} hideStamp={hideStampInSignOff} />
      </div>
    );
  }

  if (document.type === "invoice" || document.type === "quotation") {
    const isInvoice = document.type === "invoice";
    return (
      <div className="doc-section-stack">
        <div className="doc-meta-band">
          <div className="meta-party">
            <div className="doc-kicker">{isInvoice ? "Bill To" : "Prepared For"}</div>
            <strong className="party-name">{clientName}</strong>
            {clientAddress ? <div className="party-sub">{clientAddress}</div> : null}
            {document.client?.kraPin ? <div className="party-sub mono">{document.client.kraPin}</div> : null}
          </div>
          <dl className="meta-kv-grid">
            <div>
              <dt>{isInvoice ? "Invoice No." : "Quote No."}</dt>
              <dd className="mono">{document.number}</dd>
            </div>
            <div>
              <dt>Issue Date</dt>
              <dd className="mono">{formatDate(document.issueDate, branding.locale, branding.timeZone)}</dd>
            </div>
            {isInvoice && document.supplyDate ? (
              <div>
                <dt>Supply date</dt>
                <dd className="mono">{formatDate(document.supplyDate, branding.locale, branding.timeZone)}</dd>
              </div>
            ) : null}
            <div>
              <dt>{isInvoice ? "Due Date" : "Valid Until"}</dt>
              <dd className="mono">{formatDate(isInvoice ? document.dueDate : document.validityDate, branding.locale, branding.timeZone)}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd className="mono">{document.reference || job?.code || "—"}</dd>
            </div>
          </dl>
        </div>

        {document.title ? <div className="doc-subject-line">{document.title}</div> : null}

        <LineItemsTable document={document} currency={currency} numbered={numbered} />

        <div className="summary-split">
          <div className="summary-left">
            <div className="amount-words-box">
              <div className="doc-kicker">Amount in words</div>
              <div className="amount-words">{document.amountInWords}</div>
            </div>
            {!hidePaymentInBody ? <PaymentDetails branding={branding} /> : null}
          </div>
          <TotalsBlock document={document} branding={branding} />
        </div>

        {document.notes ? (
          <div className="doc-notes-block">
            <div className="doc-kicker">Notes</div>
            <p className="terms-copy">{document.notes}</p>
          </div>
        ) : null}
        {document.terms ? (
          <div className="doc-notes-block">
            <div className="doc-kicker">Terms &amp; Conditions</div>
            <p className="terms-copy">{document.terms}</p>
          </div>
        ) : null}

        <SignOffBlock
          branding={branding}
          document={document}
          formalDouble={formalDouble}
          hideStamp={hideStampInSignOff}
        />
      </div>
    );
  }

  if (document.type === "job_card") {
    return (
      <div className="doc-section-stack">
        <div className="doc-meta-band">
          <div className="meta-party">
            <div className="doc-kicker">Client &amp; Site</div>
            <strong className="party-name">{clientName}</strong>
            <div className="party-sub">{document.recipientAddress || job?.siteAddress || "—"}</div>
          </div>
          <dl className="meta-kv-grid">
            <div>
              <dt>Work Order</dt>
              <dd className="mono">{document.number}</dd>
            </div>
            <div>
              <dt>Job Ref</dt>
              <dd className="mono">{document.reference || job?.code || "—"}</dd>
            </div>
            <div>
              <dt>Issue Date</dt>
              <dd className="mono">{formatDate(document.issueDate, branding.locale, branding.timeZone)}</dd>
            </div>
            <div>
              <dt>Lead Tech</dt>
              <dd>{document.technicianLead || technicians[0]?.name || "—"}</dd>
            </div>
          </dl>
        </div>

        {document.title ? <div className="doc-subject-line">{document.title}</div> : null}

        {technicians.length > 0 ? (
          <div>
            <h3 className="section-label">Assigned Crew</h3>
            <table className="doc-table">
              <thead>
                <tr>
                  <th>Technician</th>
                  <th>Trade</th>
                  <th>Phone</th>
                </tr>
              </thead>
              <tbody>
                {technicians.map((tech) => (
                  <tr key={tech.id}>
                    <td>{tech.name}</td>
                    <td>{tech.trade}</td>
                    <td className="mono">{tech.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <div>
          <h3 className="section-label">Scope of Works &amp; Materials</h3>
          <LineItemsTable document={document} currency={currency} numbered={numbered} />
        </div>

        {document.notes ? (
          <div className="doc-notes-block">
            <div className="doc-kicker">Site Instructions</div>
            <p className="terms-copy">{document.notes}</p>
          </div>
        ) : null}

        <div className="formal-sign-grid">
          <div className="formal-sign-box">
            <div className="doc-kicker">Technician Sign-Off</div>
            <div className="sign-space" />
            <div className="sign-line">
              <strong>{document.technicianLead || "Lead Technician"}</strong>
              <div>Signature &amp; Date</div>
            </div>
          </div>
          <div className="formal-sign-box">
            <div className="doc-kicker">Supervisor / Client Verification</div>
            <div className="sign-space" />
            <div className="sign-line">
              <strong>{document.clientRepresentative || "Site Supervisor"}</strong>
              <div>Signature &amp; Date</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // certificate
  return (
    <div className="doc-section-stack">
      <div className="cert-lead">
        This certifies that <strong>{branding.companyName}</strong> has duly executed and completed the contracted works
        described below for <strong>{clientName}</strong> in accordance with agreed specifications.
      </div>
      <div className="doc-meta-band">
        <div className="meta-party">
          <div className="doc-kicker">Client &amp; Site Location</div>
          <strong className="party-name">{clientName}</strong>
          <div className="party-sub">{document.recipientAddress || job?.siteAddress || "—"}</div>
        </div>
        <dl className="meta-kv-grid">
          <div>
            <dt>Certificate No.</dt>
            <dd className="mono">{document.number}</dd>
          </div>
          <div>
            <dt>Job Ref</dt>
            <dd className="mono">{document.reference || job?.code || "—"}</dd>
          </div>
          <div>
            <dt>Completion Date</dt>
            <dd className="mono">{formatDate(document.issueDate, branding.locale, branding.timeZone)}</dd>
          </div>
          <div>
            <dt>Lead Technician</dt>
            <dd>{document.technicianLead || "—"}</dd>
          </div>
        </dl>
      </div>
      <div className="cert-works-box">
        <div className="doc-kicker">Summary of Works Completed</div>
        <p className="scope-copy">{document.workCompleted || document.notes || document.title}</p>
      </div>
      <SignOffBlock branding={branding} document={document} formalDouble={true} />
    </div>
  );
}

export function DocumentPreview({ document, branding, job, technicians = [] }: Props) {
  const tpl: DocumentTemplate =
    document.template === "B" ||
    document.template === "C" ||
    document.template === "D" ||
    document.template === "E"
      ? document.template
      : "A";

  const palette = buildDocPalette(branding.primaryColor, branding.accentColor);
  const blankLetter = document.type === "letterhead" && document.letterheadMode === "blank";
  const heading = docHeading(document, branding);
  const kicker = docKicker(document, branding);

  const vars: CSSProperties = {
    ["--doc-primary" as string]: palette.primary,
    ["--doc-accent" as string]: palette.accent,
    ["--doc-on-primary" as string]: palette.onPrimary,
    ["--doc-on-accent" as string]: palette.onAccent,
    ["--doc-primary-tint" as string]: palette.primaryTint,
    ["--doc-primary-soft" as string]: palette.primarySoft,
    ["--doc-primary-border" as string]: palette.primaryBorder,
    ["--doc-primary-deep" as string]: palette.primaryDeep,
    ["--doc-accent-tint" as string]: palette.accentTint,
    ["--doc-accent-border" as string]: palette.accentBorder,
    ["--doc-accent-deep" as string]: palette.accentDeep,
  };

  const articleClass = `a4-page tpl-${tpl.toLowerCase()}${blankLetter ? " blank-letterhead" : ""}`;

  // TEMPLATE A — Executive Monograph (Full-bleed Primary Header Band + Accent Hairline)
  if (tpl === "A") {
    return (
      <article className={articleClass} id="a4-document" style={vars}>
        <header className="tpl-a-band">
          <div className="tpl-a-brand">
            <div className="logo-frame">
              <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={46} />
            </div>
            <div>
              <strong className="tpl-a-company">{branding.companyName}</strong>
              {branding.tagline ? <span className="tpl-a-tagline">{branding.tagline}</span> : null}
            </div>
          </div>
          {blankLetter ? (
            <ContactLines branding={branding} />
          ) : (
            <div className="tpl-a-title-wrap">
              <div className="tpl-a-kicker">{kicker}</div>
              <h1 className="tpl-a-title">{heading}</h1>
              <div className="tpl-a-pill mono">{document.number}</div>
            </div>
          )}
        </header>
        <div className="tpl-a-accent-rule" />

        <div className="tpl-a-body">
          {blankLetter ? (
            <div className="blank-sheet">
              <div className="blank-watermark">{branding.companyName}</div>
            </div>
          ) : (
            <DocumentBodyContent
              document={document}
              branding={branding}
              job={job}
              technicians={technicians}
              template="A"
            />
          )}
        </div>

        <div className="tpl-a-foot-wrap">
          <FooterStrip branding={branding} />
          {!blankLetter ? (
            <div className="doc-type-foot">
              {DOCUMENT_TYPE_LABEL[document.type]} · Executive Monograph
            </div>
          ) : null}
        </div>
      </article>
    );
  }

  // TEMPLATE B — Architectural Blueprint (Full-height Left Primary Rail + Accent Notch + Hairline Grid)
  if (tpl === "B") {
    return (
      <article className={articleClass} id="a4-document" style={vars}>
        <div className="tpl-b-rail" aria-hidden="true">
          <div className="tpl-b-rail-cap" />
        </div>
        <div className="tpl-b-canvas">
          <header className="tpl-b-head">
            <div className="tpl-b-brand">
              <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={46} />
              <div>
                <strong className="tpl-b-company">{branding.companyName}</strong>
                {branding.tagline ? <span className="tpl-b-tagline">{branding.tagline}</span> : null}
              </div>
            </div>
            {blankLetter ? (
              <ContactLines branding={branding} />
            ) : (
              <div className="tpl-b-title-box">
                <div className="tpl-b-code mono">DOC // {document.number}</div>
                <h1 className="tpl-b-title">{heading}</h1>
              </div>
            )}
          </header>
          <div className="tpl-b-datum-rule">
            <span className="tpl-b-datum-sq" />
          </div>

          {blankLetter ? (
            <div className="blank-sheet">
              <div className="tpl-b-grid-mark mono">OFFICIAL STATIONERY · {businessIdLines(branding.businessIds ?? [])[0]?.value || branding.companyName.toUpperCase()}</div>
            </div>
          ) : (
            <DocumentBodyContent
              document={document}
              branding={branding}
              job={job}
              technicians={technicians}
              template="B"
            />
          )}

          <FooterStrip branding={branding} />
          {!blankLetter ? (
            <div className="doc-type-foot mono">
              {DOCUMENT_TYPE_LABEL[document.type]} // Architectural Blueprint
            </div>
          ) : null}
        </div>
      </article>
    );
  }

  // TEMPLATE C — Swiss Editorial (Pure White, Oversized Title Left, Logo Right, Bold Primary + Short Accent Rule)
  if (tpl === "C") {
    return (
      <article className={articleClass} id="a4-document" style={vars}>
        <header className="tpl-c-head">
          {blankLetter ? (
            <div className="tpl-c-brand-left">
              <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={44} />
              <div>
                <strong className="tpl-c-company">{branding.companyName}</strong>
                {branding.tagline ? <span className="tpl-c-tagline">{branding.tagline}</span> : null}
              </div>
            </div>
          ) : (
            <div className="tpl-c-title-left">
              <h1 className="tpl-c-title">{heading}</h1>
              <div className="tpl-c-sub mono">
                {document.number} · {formatDate(document.issueDate, branding.locale, branding.timeZone)}
              </div>
            </div>
          )}
          <div className="tpl-c-right">
            {!blankLetter ? (
              <div className="tpl-c-brand-right">
                <div>
                  <strong className="tpl-c-company">{branding.companyName}</strong>
                  {branding.tagline ? <span className="tpl-c-tagline">{branding.tagline}</span> : null}
                </div>
                <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={40} />
              </div>
            ) : null}
            <ContactLines branding={branding} />
          </div>
        </header>
        <div className="tpl-c-rule">
          <span className="tpl-c-accent-marker" />
        </div>

        {blankLetter ? (
          <div className="blank-sheet" />
        ) : (
          <DocumentBodyContent
            document={document}
            branding={branding}
            job={job}
            technicians={technicians}
            template="C"
          />
        )}

        <FooterStrip branding={branding} />
        {!blankLetter ? (
          <div className="doc-type-foot">
            {DOCUMENT_TYPE_LABEL[document.type]} · Swiss Editorial
          </div>
        ) : null}
      </article>
    );
  }

  // TEMPLATE D — Split Sidebar Ledger (Asymmetric Full-Height Tinted Left Column + Crisp White Main Canvas)
  if (tpl === "D") {
    return (
      <article className={articleClass} id="a4-document" style={vars}>
        <aside className="tpl-d-sidebar">
          <div className="tpl-d-top-cap" />
          <div className="tpl-d-side-inner">
            <div className="tpl-d-brand">
              <div className="logo-frame soft">
                <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={50} />
              </div>
              <strong className="tpl-d-company">{branding.companyName}</strong>
              {branding.tagline ? <span className="tpl-d-tagline">{branding.tagline}</span> : null}
              <div className="tpl-d-accent-dash" />
            </div>

            {!blankLetter && (document.type === "invoice" || document.type === "quotation") ? (
              <PaymentDetails branding={branding} compact />
            ) : null}

            <div className="tpl-d-side-bottom">
              <div className="doc-kicker">Contact</div>
              <div className="tpl-d-contact-list">
                {branding.address ? <div>{branding.address}</div> : null}
                {branding.phone ? <div className="mono">{branding.phone}</div> : null}
                {branding.email ? <div>{branding.email}</div> : null}
                {branding.website ? <div>{branding.website}</div> : null}
                {businessIdLines(branding.businessIds ?? []).map((item) => (
                  <div className="mono" key={`${item.label}-${item.value}`}>
                    {item.label} {item.value}
                  </div>
                ))}
              </div>
              {!blankLetter ? (
                <div className="stamp-box tpl-d-stamp">
                  {branding.stampUrl ? (
                    <img className="stamp-img" src={apiUrl(branding.stampUrl)} alt="Stamp" />
                  ) : (
                    <span>{branding.companyName}</span>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </aside>

        <main className="tpl-d-main">
          {blankLetter ? (
            <div className="blank-sheet" />
          ) : (
            <>
              <header className="tpl-d-main-head">
                <div>
                  <div className="doc-kicker">{kicker}</div>
                  <h1 className="tpl-d-title">{heading}</h1>
                </div>
                <div className="tpl-d-badge mono">{document.number}</div>
              </header>
              <DocumentBodyContent
                document={document}
                branding={branding}
                job={job}
                technicians={technicians}
                template="D"
                hidePaymentInBody={document.type === "invoice" || document.type === "quotation"}
                hideStampInSignOff
              />
              <div className="doc-type-foot" style={{ marginTop: "auto", paddingTop: 10 }}>
                {DOCUMENT_TYPE_LABEL[document.type]} · Split Sidebar Ledger
              </div>
            </>
          )}
        </main>
      </article>
    );
  }

  // TEMPLATE E — Classic Formal Crest (Institutional / University & Tender Ready)
  return (
    <article className={articleClass} id="a4-document" style={vars}>
      {blankLetter ? (
        <>
          <span className="tpl-e-corner tl" aria-hidden="true" />
          <span className="tpl-e-corner tr" aria-hidden="true" />
        </>
      ) : null}
      <header className="tpl-e-crest">
        <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={52} />
        <strong className="tpl-e-company">{branding.companyName}</strong>
        {branding.tagline ? <span className="tpl-e-tagline">{branding.tagline}</span> : null}
        <ContactLines branding={branding} inline />
      </header>
      <div className="tpl-e-double-rule" />

      {blankLetter ? (
        <div className="blank-sheet">
          <div className="blank-watermark">{branding.companyName}</div>
        </div>
      ) : (
        <>
          <div className="tpl-e-banner">
            <div className="tpl-e-banner-title">
              <span>{kicker}</span>
              <h1>{heading}</h1>
            </div>
            <div className="tpl-e-banner-ref mono">
              <div>NO. {document.number}</div>
              <div>DATE {formatDate(document.issueDate, branding.locale, branding.timeZone)}</div>
            </div>
          </div>
          <DocumentBodyContent
            document={document}
            branding={branding}
            job={job}
            technicians={technicians}
            template="E"
          />
        </>
      )}

      <div className="tpl-e-double-rule bottom" />
      <FooterStrip branding={branding} centered />
      {!blankLetter ? (
        <div className="doc-type-foot" style={{ textAlign: "center" }}>
          {DOCUMENT_TYPE_LABEL[document.type]} · Classic Formal Crest
        </div>
      ) : null}
    </article>
  );
}
