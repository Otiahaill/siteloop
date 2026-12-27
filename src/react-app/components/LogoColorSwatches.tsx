import { useState } from "react";

export function LogoColorSwatches({
  swatches,
  primaryColor,
  accentColor,
  onPickPrimary,
  onPickAccent,
  note,
}: {
  swatches: string[];
  primaryColor: string;
  accentColor: string;
  onPickPrimary: (hex: string) => void;
  onPickAccent: (hex: string) => void;
  note?: string;
}) {
  const [target, setTarget] = useState<"primary" | "accent">("primary");
  if (!swatches.length) return null;

  return (
    <div className="logo-swatches-panel">
      <div className="logo-swatches-head">
        <span>Detected from your logo</span>
        <div className="swatch-target-toggle" role="group" aria-label="Apply swatch to">
          <button
            type="button"
            className={target === "primary" ? "active" : ""}
            onClick={() => setTarget("primary")}
          >
            Set Primary
          </button>
          <button
            type="button"
            className={target === "accent" ? "active" : ""}
            onClick={() => setTarget("accent")}
          >
            Set Accent
          </button>
        </div>
      </div>
      <div className="logo-swatches-row">
        {swatches.map((hex) => {
          const isPrimary = hex.toLowerCase() === primaryColor.toLowerCase();
          const isAccent = hex.toLowerCase() === accentColor.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              className={`logo-swatch-btn${isPrimary || isAccent ? " selected" : ""}`}
              title={`Apply ${hex} as ${target}`}
              onClick={() => (target === "primary" ? onPickPrimary(hex) : onPickAccent(hex))}
            >
              <span className="logo-swatch-dot" style={{ background: hex }} />
              <span className="mono">{hex.toUpperCase()}</span>
              {isPrimary ? <em className="swatch-tag">P</em> : null}
              {isAccent ? <em className="swatch-tag accent">A</em> : null}
            </button>
          );
        })}
      </div>
      {note ? <div className="muted" style={{ fontSize: 12 }}>{note}</div> : null}
    </div>
  );
}
