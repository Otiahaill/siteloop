import type { Branding } from "../../shared/types";
import { buildDocPalette } from "../lib/logo-colors";
import { BrandLogo } from "./Marks";

export function LetterheadPreview({ branding }: { branding: Branding }) {
  const contact = [branding.phone, branding.email, branding.address].filter(Boolean);
  const palette = buildDocPalette(branding.primaryColor, branding.accentColor);
  return (
    <article
      className="letterhead-mini"
      style={{
        ["--letter-accent" as string]: palette.accent,
        ["--letter-primary" as string]: palette.primary,
      }}
    >
      <div className="letterhead-mini-bar" />
      <div className="letterhead-mini-head">
        <div className="letterhead-mini-brand">
          <BrandLogo logoUrl={branding.logoUrl} companyName={branding.companyName} size={42} />
          <div>
            <strong>{branding.companyName || "Your company"}</strong>
            <span>{branding.tagline || "Field service workspace"}</span>
          </div>
        </div>
        <div className="letterhead-mini-contact">
          {contact.length ? contact.map((line) => <div key={line}>{line}</div>) : <div>Add phone, email and address</div>}
        </div>
      </div>
      <div className="letterhead-mini-rule" />
      <div className="letterhead-mini-meta">
        <span className="mono">LTR-0001</span>
        <span>Official letterhead</span>
      </div>
      <p className="letterhead-mini-body">
        This preview updates as you type. Quotations, invoices and site documents will pick up your logo colours automatically.
      </p>
      <div className="letterhead-mini-sign">
        <span>Authorised signatory</span>
        <span>Company stamp</span>
      </div>
    </article>
  );
}
