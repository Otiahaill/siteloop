import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Branding } from "../../shared/types";
import { patch, post } from "../api";
import { LetterheadPreview } from "../components/LetterheadPreview";
import { AppBrandMark } from "../components/Marks";
import { LogoColorSwatches } from "../components/LogoColorSwatches";
import { TemplatePicker } from "../components/TemplatePicker";
import { apiUrl } from "../lib/api-base";
import { extractLogoColors } from "../lib/logo-colors";
import { useSession } from "../session";
import { useTheme } from "../theme";
import { requestProductTour } from "../tour";

const STEPS = [
  { id: 1, label: "Company identity" },
  { id: 2, label: "Billing & template" },
  { id: 3, label: "Quick start" },
] as const;

const CURRENCIES = ["KES", "USD", "EUR", "GBP", "UGX", "TZS"];

export function OnboardingPage() {
  const { branding, setBranding, refresh, setOnboardingCompleted, user } = useSession();
  const { resolved, toggle } = useTheme();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Branding | null>(branding);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientContact, setClientContact] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [techName, setTechName] = useState("");
  const [techTrade, setTechTrade] = useState("Electrician");
  const [techPhone, setTechPhone] = useState("");
  const [vatInput, setVatInput] = useState(String(branding?.vatPercent ?? 16));
  const [logoSwatches, setLogoSwatches] = useState<string[]>([]);
  const [colorNote, setColorNote] = useState("");
  const loadedOrg = useRef<string | null>(branding?.organizationId ?? null);

  useEffect(() => {
    if (!branding) return;
    if (loadedOrg.current !== branding.organizationId) {
      loadedOrg.current = branding.organizationId;
      setDraft(branding);
      setVatInput(String(branding.vatPercent));
    }
  }, [branding]);

  const preview = useMemo(() => draft, [draft]);

  if (!draft || !preview) return <div className="auth-screen muted">Loading workspace setup…</div>;

  function parsedVat() {
    if (vatInput.trim() === "") return 16;
    const value = Number(vatInput);
    return Number.isFinite(value) ? value : 16;
  }

  async function saveBranding(next: Branding) {
    const vatPercent = parsedVat();
    const updated = await patch<Branding>("/api/branding", {
      companyName: next.companyName,
      tagline: next.tagline,
      address: next.address,
      phone: next.phone,
      email: next.email,
      kraPin: next.kraPin,
      vatPercent,
      currency: next.currency,
      mpesaPaybill: next.mpesaPaybill,
      mpesaTill: next.mpesaTill,
      bankName: next.bankName,
      bankAccount: next.bankAccount,
      bankBranch: next.bankBranch,
      primaryColor: next.primaryColor,
      accentColor: next.accentColor,
      defaultTemplate: next.defaultTemplate,
    });
    setBranding(updated);
    setDraft(updated);
    setVatInput(String(updated.vatPercent));
    return updated;
  }

  async function finish(startTour: boolean) {
    setBusy(true);
    setError("");
    try {
      await saveBranding(draft!);
      if (clientName.trim().length >= 2) {
        await post("/api/clients", {
          companyName: clientName.trim(),
          contactPerson: clientContact.trim(),
          phone: clientPhone.trim(),
        });
      }
      if (techName.trim().length >= 2 && techTrade.trim().length >= 2) {
        await post("/api/technicians", {
          name: techName.trim(),
          trade: techTrade.trim(),
          phone: techPhone.trim(),
        });
      }
      await post("/api/onboarding/complete");
      setOnboardingCompleted(true);
      if (startTour) requestProductTour();
      await refresh();
      navigate(startTour ? "/?tour=1" : "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish setup");
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setBusy(true);
    setError("");
    try {
      if (draft) await saveBranding(draft);
      await post("/api/onboarding/complete");
      setOnboardingCompleted(true);
      await refresh();
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not skip setup");
    } finally {
      setBusy(false);
    }
  }

  async function goNext(event?: FormEvent) {
    event?.preventDefault();
    if (!draft) return;
    if (step === 1 && draft.companyName.trim().length < 2) {
      setError("Business name is required.");
      return;
    }
    if (step === 2 && vatInput.trim() !== "" && !Number.isFinite(Number(vatInput))) {
      setError("Enter a valid VAT percentage.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveBranding(draft);
      setStep((value) => Math.min(3, value + 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this step");
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.set("kind", "logo");
    form.set("file", file);
    const response = await fetch(apiUrl("/api/branding/upload"), { method: "POST", body: form, credentials: "include" });
    const updated = (await response.json()) as Branding & { error?: string };
    if (!response.ok) {
      setError(updated.error || "Logo upload failed");
      return;
    }
    setBranding(updated);
    setDraft((current) => (current ? { ...current, logoUrl: updated.logoUrl } : updated));
    try {
      const extracted = await extractLogoColors(file);
      setLogoSwatches(extracted.swatches);
      setDraft((current) =>
        current
          ? { ...current, logoUrl: updated.logoUrl, primaryColor: extracted.primaryColor, accentColor: extracted.accentColor }
          : updated
      );
      const savedColors = await patch<Branding>("/api/branding", {
        primaryColor: extracted.primaryColor,
        accentColor: extracted.accentColor,
      });
      setBranding(savedColors);
      setColorNote("Document colours matched from your logo automatically.");
    } catch {
      setColorNote("");
    }
  }

  return (
    <div className="onboarding-screen">
      <div className="onboarding-inner">
      <header className="onboarding-top">
        <div className="brand-lockup" style={{ padding: 0, color: "var(--ink)" }}>
          <AppBrandMark logoUrl={branding?.logoUrl} size={40} surface="auto" />
          <div>
            <strong>SITELOOP</strong>
            <span>WORKSPACE SETUP</span>
          </div>
        </div>
        <div className="row">
          <button className="btn" type="button" onClick={toggle}>
            {resolved === "dark" ? "Light" : "Dark"}
          </button>
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void skip()}>
            Skip for now
          </button>
        </div>
      </header>

      <div className="onboarding-progress" aria-label="Onboarding steps">
        {STEPS.map((item) => (
          <div key={item.id} className={`onboarding-step${step === item.id ? " active" : ""}${step > item.id ? " done" : ""}`}>
            <span className="mono">{String(item.id).padStart(2, "0")}</span>
            <strong>{item.label}</strong>
          </div>
        ))}
      </div>

      <p className="page-sub">
        {user?.name ? `${user.name}, set` : "Set"} up this workspace in under two minutes. You can replay this later from Brand Studio.
      </p>

      {step === 1 ? (
        <form className="onboarding-layout" onSubmit={(event) => void goNext(event)}>
          <div className="card stack">
            <h1 className="page-title">Company identity</h1>
            <p className="muted">These details print on every letterhead, quote and invoice.</p>
            <div className="form-grid">
              <label className="field">
                <span>Business name</span>
                <input value={draft.companyName} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} required />
              </label>
              <label className="field">
                <span>Tagline</span>
                <input value={draft.tagline} onChange={(event) => setDraft({ ...draft, tagline: event.target.value })} />
              </label>
              <label className="field">
                <span>Phone</span>
                <input value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
              </label>
              <label className="field">
                <span>Email</span>
                <input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span>Address</span>
                <input value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} />
              </label>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <span>Logo (auto-matches document colours)</span>
                <input type="file" accept="image/*" onChange={(event) => void uploadLogo(event.target.files?.[0])} />
                <LogoColorSwatches
                  swatches={logoSwatches}
                  primaryColor={draft.primaryColor}
                  accentColor={draft.accentColor}
                  onPickPrimary={(primaryColor) => setDraft({ ...draft, primaryColor })}
                  onPickAccent={(accentColor) => setDraft({ ...draft, accentColor })}
                  note={colorNote}
                />
              </div>
              <label className="field">
                <span>Primary colour</span>
                <input type="color" value={draft.primaryColor} onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })} />
              </label>
              <label className="field">
                <span>Accent colour</span>
                <input type="color" value={draft.accentColor} onChange={(event) => setDraft({ ...draft, accentColor: event.target.value })} />
              </label>
            </div>
            {error ? <div className="badge badge-danger">{error}</div> : null}
            <div className="onboarding-actions">
              <button className="btn btn-primary" disabled={busy} type="submit">
                Continue to billing
              </button>
            </div>
          </div>
          <div className="onboarding-preview">
            <div className="preview-toolbar">
              <strong>LIVE LETTERHEAD PREVIEW</strong>
            </div>
            <LetterheadPreview branding={preview} />
          </div>
        </form>
      ) : null}

      {step === 2 ? (
        <form className="stack" onSubmit={(event) => void goNext(event)}>
          <div className="card stack">
            <h1 className="page-title">Billing & template</h1>
            <p className="muted">Currency defaults to KES. KRA PIN, VAT and M-Pesa details stay optional until you invoice.</p>
            <div className="form-grid">
              <label className="field">
                <span>Currency</span>
                <select value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value })}>
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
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
                <span>KRA PIN (optional)</span>
                <input value={draft.kraPin} onChange={(event) => setDraft({ ...draft, kraPin: event.target.value })} />
              </label>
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
            </div>
          </div>
          <div className="card stack">
            <h3>DEFAULT DOCUMENT TEMPLATE</h3>
            <TemplatePicker value={draft.defaultTemplate} onChange={(defaultTemplate) => setDraft({ ...draft, defaultTemplate })} primaryColor={draft.primaryColor} accentColor={draft.accentColor} />
          </div>
          {error ? <div className="badge badge-danger">{error}</div> : null}
          <div className="onboarding-actions">
            <button className="btn" type="button" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn btn-primary" disabled={busy} type="submit">
              Continue to quick start
            </button>
          </div>
        </form>
      ) : null}

      {step === 3 ? (
        <div className="stack">
          <div className="card stack">
            <h1 className="page-title">Quick start</h1>
            <p className="muted">Add a first client and technician now, or jump straight to the Dashboard. Both are optional.</p>
            <div className="grid-2">
              <div className="stack">
                <h3>FIRST CLIENT</h3>
                <label className="field">
                  <span>Company name</span>
                  <input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Optional" />
                </label>
                <label className="field">
                  <span>Contact person</span>
                  <input value={clientContact} onChange={(event) => setClientContact(event.target.value)} />
                </label>
                <label className="field">
                  <span>Phone</span>
                  <input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} />
                </label>
              </div>
              <div className="stack">
                <h3>FIRST TECHNICIAN</h3>
                <label className="field">
                  <span>Name</span>
                  <input value={techName} onChange={(event) => setTechName(event.target.value)} placeholder="Optional" />
                </label>
                <label className="field">
                  <span>Trade</span>
                  <input value={techTrade} onChange={(event) => setTechTrade(event.target.value)} />
                </label>
                <label className="field">
                  <span>Phone</span>
                  <input value={techPhone} onChange={(event) => setTechPhone(event.target.value)} />
                </label>
              </div>
            </div>
          </div>
          {error ? <div className="badge badge-danger">{error}</div> : null}
          <div className="onboarding-actions">
            <button className="btn" type="button" onClick={() => setStep(2)}>
              Back
            </button>
            <button className="btn" disabled={busy} type="button" onClick={() => void finish(true)}>
              Jump to Dashboard
            </button>
            <button className="btn btn-primary" disabled={busy} type="button" onClick={() => void finish(true)}>
              Finish setup
            </button>
          </div>
        </div>
      ) : null}
      </div>
    </div>
  );
}
