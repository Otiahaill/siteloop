import type { CSSProperties } from "react";
import type { DocumentTemplate } from "../../shared/types";
import { TEMPLATES } from "../../shared/types";
import { buildDocPalette } from "../lib/logo-colors";

const META: Record<DocumentTemplate, { name: string; blurb: string }> = {
  A: { name: "Executive Monograph", blurb: "Full-bleed header, accent bar" },
  B: { name: "Architectural Blueprint", blurb: "Left accent rail, hairline grid" },
  C: { name: "Swiss Editorial", blurb: "Pure white, oversized title" },
  D: { name: "Split Sidebar Ledger", blurb: "Tinted left column, studio card" },
  E: { name: "Classic Formal Crest", blurb: "Centred masthead, tender-ready" },
};

function MiniThumb({ template }: { template: DocumentTemplate }) {
  if (template === "A") {
    return (
      <div className="tp-thumb tp-a" aria-hidden="true">
        <div className="tp-a-band">
          <span className="tp-logo-dot" />
          <span className="tp-pill" />
        </div>
        <div className="tp-a-accent" />
        <div className="tp-pad">
          <div className="tp-meta-box" />
          <div className="tp-rows">
            <span />
            <span />
            <span />
          </div>
          <div className="tp-total-solid" />
        </div>
      </div>
    );
  }
  if (template === "B") {
    return (
      <div className="tp-thumb tp-b" aria-hidden="true">
        <div className="tp-b-rail">
          <span className="tp-b-cap" />
        </div>
        <div className="tp-b-body">
          <div className="tp-b-head">
            <span className="tp-logo-sq" />
            <span className="tp-b-box" />
          </div>
          <div className="tp-b-rule" />
          <div className="tp-b-grid" />
          <div className="tp-rows">
            <span />
            <span />
          </div>
        </div>
      </div>
    );
  }
  if (template === "C") {
    return (
      <div className="tp-thumb tp-c" aria-hidden="true">
        <div className="tp-c-head">
          <span className="tp-c-big" />
          <span className="tp-logo-sq" />
        </div>
        <div className="tp-c-rule">
          <span />
        </div>
        <div className="tp-rows light">
          <span />
          <span />
          <span />
        </div>
        <div className="tp-c-total" />
      </div>
    );
  }
  if (template === "D") {
    return (
      <div className="tp-thumb tp-d" aria-hidden="true">
        <div className="tp-d-side">
          <span className="tp-d-cap" />
          <span className="tp-logo-sq" />
          <span className="tp-d-dash" />
          <span className="tp-d-mini" />
        </div>
        <div className="tp-d-main">
          <div className="tp-d-top">
            <span className="tp-d-title" />
            <span className="tp-d-pill" />
          </div>
          <div className="tp-rows">
            <span />
            <span />
            <span />
          </div>
          <div className="tp-d-total" />
        </div>
      </div>
    );
  }
  return (
    <div className="tp-thumb tp-e" aria-hidden="true">
      <div className="tp-e-crest">
        <span className="tp-logo-sq" />
        <span className="tp-e-name" />
      </div>
      <div className="tp-e-double" />
      <div className="tp-e-banner" />
      <div className="tp-e-table" />
      <div className="tp-e-sigs">
        <span />
        <span />
      </div>
    </div>
  );
}

export function TemplatePicker({
  value,
  onChange,
  primaryColor = "#1b2a41",
  accentColor = "#c87a19",
}: {
  value: DocumentTemplate;
  onChange: (template: DocumentTemplate) => void;
  primaryColor?: string;
  accentColor?: string;
}) {
  const palette = buildDocPalette(primaryColor, accentColor);
  const style: CSSProperties = {
    ["--tp-primary" as string]: palette.primary,
    ["--tp-accent" as string]: palette.accent,
    ["--tp-tint" as string]: palette.primaryTint,
    ["--tp-soft" as string]: palette.primarySoft,
    ["--tp-border" as string]: palette.primaryBorder,
  };

  return (
    <div className="template-picker" style={style}>
      {TEMPLATES.map((item) => (
        <button
          key={item}
          type="button"
          className={`template-card template-card-${item}${value === item ? " active" : ""}`}
          onClick={() => onChange(item)}
        >
          <MiniThumb template={item} />
          <div className="template-card-meta">
            <strong>
              <span className="mono">{item}</span> · {META[item].name}
            </strong>
            <span>{META[item].blurb}</span>
          </div>
        </button>
      ))}
    </div>
  );
}
