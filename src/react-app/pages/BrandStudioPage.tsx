import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Branding } from "../../shared/types";
import { del, patch, post } from "../api";
import { useCache } from "../cache-context";
import { DocumentPreview } from "../components/DocumentPreview";
import { LogoColorSwatches } from "../components/LogoColorSwatches";
import { TemplatePicker } from "../components/TemplatePicker";
import { apiUrl } from "../lib/api-base";
import { extractLogoColors } from "../lib/logo-colors";
import { useSession } from "../session";
import { useTheme } from "../theme";
import { requestProductTour } from "../tour";

export function BrandStudioPage() {
  const { branding, setBranding, refresh, setOnboardingCompleted } = useSession();
  const { preference, setPreference } = useTheme();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Branding | null>(branding);
  const [vatInput, setVatInput] = useState(String(branding?.vatPercent ?? 16));
  const { cache, revalidateDocuments, setBrandingCache } = useCache();
  const sample = cache.documents?.find((row) => row.type === "invoice") ?? cache.documents?.[0] ?? null;
  const [setupBusy, setSetupBusy] = useState(false);
  const [logoSwatches, setLogoSwatches] = useState<string[]>([]);
  const [colorBusy, setColorBusy] = useState(false);
  const [colorNote, setColorNote] = useState("");
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    setDraft(branding);
    if (branding) setVatInput(String(branding.vatPercent));
  }, [branding]);

  useEffect(() => {
    void revalidateDocuments();
  }, [revalidateDocuments]);

  if (!draft) return <div className="muted">Loading brand studio…</div>;

  async function persistColors(primaryColor: string, accentColor: string) {
    const updated = await patch<Branding>("/api/branding", { primaryColor, accentColor });
    setBranding(updated);
    setBrandingCache(updated);
    setDraft(updated);
    return updated;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const updated = await patch<Branding>("/api/branding", {
      companyName: draft.companyName,
      tagline: draft.tagline,
      address: draft.address,
      phone: draft.phone,
      email: draft.email,
      website: draft.website,
      kraPin: draft.kraPin,
      vatPercent: vatInput.trim() !== "" && Number.isFinite(Number(vatInput)) ? Number(vatInput) : 16,
      currency: draft.currency,
      mpesaPaybill: draft.mpesaPaybill,
      mpesaTill: draft.mpesaTill,
      bankName: draft.bankName,
      bankAccount: draft.bankAccount,
      bankBranch: draft.bankBranch,
      primaryColor: draft.primaryColor,
      accentColor: draft.accentColor,
      defaultTemplate: draft.defaultTemplate,
      googleReviewUrl: draft.googleReviewUrl,
    });
    setBranding(updated);
    setBrandingCache(updated);
    setDraft(updated);
    setSavedNotice("Branding saved.");
    window.setTimeout(() => setSavedNotice(""), 2400);
  }

  async function upload(kind: "logo" | "stamp" | "signature", file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", file);
    const response = await fetch(apiUrl("/api/branding/upload"), { method: "POST", body: form, credentials: "include" });
    const updated = (await response.json()) as Branding;
    setBranding(updated);
    setBrandingCache(updated);
    setDraft(updated);

    if (kind === "logo") {
      setColorBusy(true);
      try {
        const extracted = await extractLogoColors(file);
        setLogoSwatches(extracted.swatches);
        await persistColors(extracted.primaryColor, extracted.accentColor);
        setColorNote("Matched document colours automatically from your uploaded logo.");
      } catch {
        setColorNote("Logo uploaded. You can fine-tune document colours below.");
      } finally {
        setColorBusy(false);
      }
    }
  }

  async function matchExistingLogo() {
    if (!draft?.logoUrl) return;
    setColorBusy(true);
    setColorNote("");
    try {
      const extracted = await extractLogoColors(draft.logoUrl);
      setLogoSwatches(extracted.swatches);
      await persistColors(extracted.primaryColor, extracted.accentColor);
      setColorNote("Matched document colours from your current logo.");
    } catch {
      setColorNote("Could not read pixels from this logo. Try re-uploading it.");
    } finally {
      setColorBusy(false);
    }
  }

  async function clearLogo() {
    const updated = await del<Branding>("/api/branding/logo");
    setBranding(updated);
    setBrandingCache(updated);
    setDraft(updated);
    setLogoSwatches([]);
    setColorNote("");
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Settings</div>
          <h1 className="page-title">Brand Studio</h1>
          <p className="page-sub">White-label this workspace. Documents pick up your logo colours and template immediately.</p>
        </div>
      </div>
      <div className="brand-studio-layout">
        <form className="card stack" onSubmit={(event) => void save(event)}>
          <div className="form-grid">
            <label className="field">
              <span>Company name</span>
              <input value={draft.companyName} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} />
            </label>
            <label className="field">
              <span>Tagline</span>
              <input value={draft.tagline} onChange={(event) => setDraft({ ...draft, tagline: event.target.value })} />
            </label>
            <label className="field">
              <span>Address</span>
              <input value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} />
            </label>
            <label className="field">
              <span>Phone</span>
              <input value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
            </label>
            <label className="field">
              <span>Email</span>
              <input value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
            </label>
            <label className="field">
              <span>Website</span>
              <input value={draft.website} onChange={(event) => setDraft({ ...draft, website: event.target.value })} />
            </label>
            <label className="field google-review-field" style={{ gridColumn: "1 / -1" }}>
              <span>Google review link</span>
              <input
                value={draft.googleReviewUrl ?? ""}
                onChange={(event) => setDraft({ ...draft, googleReviewUrl: event.target.value })}
                placeholder="https://search.google.com/local/writereview?placeid=..."
              />
            </label>
            <label className="field">
              <span>KRA PIN</span>
              <input value={draft.kraPin} onChange={(event) => setDraft({ ...draft, kraPin: event.target.value })} />
            </label>
            <label className="field">
              <span>Default VAT %</span>
              <input
                inputMode="decimal"
                value={vatInput}
                onChange={(event) => setVatInput(event.target.value)}
                placeholder="16"
              />
            </label>
            <label className="field">
              <span>Currency</span>
              <input value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value })} />
            </label>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <span>Default document template</span>
              <TemplatePicker
                value={draft.defaultTemplate}
                onChange={(defaultTemplate) => setDraft({ ...draft, defaultTemplate })}
                primaryColor={draft.primaryColor}
                accentColor={draft.accentColor}
              />
            </div>
            <label className="field">
              <span>M-Pesa Paybill</span>
              <input value={draft.mpesaPaybill} onChange={(event) => setDraft({ ...draft, mpesaPaybill: event.target.value })} />
            </label>
            <label className="field">
              <span>M-Pesa Till</span>
              <input value={draft.mpesaTill} onChange={(event) => setDraft({ ...draft, mpesaTill: event.target.value })} />
            </label>
            <label className="field">
              <span>Bank name</span>
              <input value={draft.bankName} onChange={(event) => setDraft({ ...draft, bankName: event.target.value })} />
            </label>
            <label className="field">
              <span>Bank account</span>
              <input value={draft.bankAccount} onChange={(event) => setDraft({ ...draft, bankAccount: event.target.value })} />
            </label>
            <label className="field">
              <span>Bank branch</span>
              <input value={draft.bankBranch} onChange={(event) => setDraft({ ...draft, bankBranch: event.target.value })} />
            </label>
            <label className="field">
              <span>Primary colour</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={draft.primaryColor}
                  onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })}
                />
                <input
                  className="mono"
                  value={draft.primaryColor}
                  onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })}
                  aria-label="Primary colour hex"
                />
              </div>
            </label>
            <label className="field">
              <span>Accent colour</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(event) => setDraft({ ...draft, accentColor: event.target.value })}
                />
                <input
                  className="mono"
                  value={draft.accentColor}
                  onChange={(event) => setDraft({ ...draft, accentColor: event.target.value })}
                  aria-label="Accent colour hex"
                />
              </div>
            </label>
            <label className="field">
              <span>Appearance</span>
              <select value={preference} onChange={(event) => setPreference(event.target.value as "light" | "dark" | "system")}>
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <span>Business logo &amp; automatic document colours</span>
              <input type="file" accept="image/*" onChange={(event) => void upload("logo", event.target.files?.[0])} />
              {draft.logoUrl ? (
                <div className="row" style={{ alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
                  <img className="brand-logo-img" src={apiUrl(draft.logoUrl)} alt="Business logo" width={40} height={40} style={{ width: 40, height: 40 }} />
                  <span className="muted" style={{ fontSize: 12 }}>Your logo is also the app logo, tab icon and install icon.</span>
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={colorBusy}
                    onClick={() => void matchExistingLogo()}
                  >
                    {colorBusy ? "Matching…" : "Match colours from logo"}
                  </button>
                  <button className="btn" type="button" onClick={() => void clearLogo()}>
                    Remove logo
                  </button>
                </div>
              ) : (
                <span className="muted" style={{ fontSize: 12 }}>
                  Upload a logo and Site Loop will automatically detect its colours for all 5 document templates.
                </span>
              )}
              <LogoColorSwatches
                swatches={logoSwatches}
                primaryColor={draft.primaryColor}
                accentColor={draft.accentColor}
                onPickPrimary={(primaryColor) => setDraft({ ...draft, primaryColor })}
                onPickAccent={(accentColor) => setDraft({ ...draft, accentColor })}
                note={colorNote}
              />
              {!logoSwatches.length && colorNote ? (
                <span className="muted" style={{ fontSize: 12 }}>{colorNote}</span>
              ) : null}
            </div>
            <label className="field">
              <span>Rubber stamp</span>
              <input type="file" accept="image/*" onChange={(event) => void upload("stamp", event.target.files?.[0])} />
            </label>
            <label className="field">
              <span>Signature</span>
              <input type="file" accept="image/*" onChange={(event) => void upload("signature", event.target.files?.[0])} />
            </label>
          </div>
          <div className="row" style={{ alignItems: "center", gap: 12 }}>
            <button className="btn btn-primary" type="submit">
              Save branding
            </button>
            {savedNotice ? <span className="muted" style={{ fontSize: 13 }}>{savedNotice}</span> : null}
          </div>
        </form>
        <div className="card stack">
          <h3>ONBOARDING &amp; PRODUCT TOUR</h3>
          <p className="muted">Replay workspace setup or the Dashboard spotlight tour whenever you need a refresher.</p>
          <div className="toolbar">
            <button
              className="btn"
              type="button"
              disabled={setupBusy}
              onClick={() => {
                setSetupBusy(true);
                void post("/api/onboarding/replay")
                  .then(async () => {
                    setOnboardingCompleted(false);
                    await refresh();
                  })
                  .finally(() => setSetupBusy(false));
              }}
            >
              Replay onboarding
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => {
                requestProductTour();
                navigate("/?tour=1");
              }}
            >
              Replay product tour
            </button>
          </div>
        </div>
        <div className="preview-shell">
          <div className="preview-toolbar">
            <strong>LIVE DOCUMENT PREVIEW</strong>
          </div>
          {sample ? (
            <div className="a4-scale">
              <div className="a4-clip">
                <DocumentPreview document={{ ...sample, template: draft.defaultTemplate }} branding={draft} />
              </div>
            </div>
          ) : (
            <p className="muted">Create a document to preview branding.</p>
          )}
        </div>
      </div>
    </div>
  );
}
