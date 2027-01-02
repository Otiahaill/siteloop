import { applyCountryPreset, COUNTRY_CODES, COUNTRY_PRESETS, CURRENCIES } from "../../shared/locale";
import type { Branding, TaxRate } from "../../shared/types";

export function RegionalSettingsFields({
  draft,
  onChange,
}: {
  draft: Branding;
  onChange: (next: Branding) => void;
}) {
  function setCountry(country: string) {
    onChange(applyCountryPreset(draft, country, true) as Branding);
  }

  function updateRate(index: number, patch: Partial<TaxRate>) {
    const taxRates = draft.taxRates.map((rate, rateIndex) => (rateIndex === index ? { ...rate, ...patch } : rate));
    onChange({ ...draft, taxRates });
  }

  return (
    <>
      <label className="field">
        <span>Country</span>
        <select value={draft.country} onChange={(event) => setCountry(event.target.value)}>
          {COUNTRY_CODES.map((code) => (
            <option key={code} value={code}>
              {COUNTRY_PRESETS[code].label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Locale</span>
        <input value={draft.locale} onChange={(event) => onChange({ ...draft, locale: event.target.value })} />
      </label>
      <label className="field">
        <span>Currency</span>
        <select value={draft.currency} onChange={(event) => onChange({ ...draft, currency: event.target.value })}>
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Time zone</span>
        <input value={draft.timeZone} onChange={(event) => onChange({ ...draft, timeZone: event.target.value })} />
      </label>
      <label className="field">
        <span>Tax label</span>
        <input value={draft.taxLabel} onChange={(event) => onChange({ ...draft, taxLabel: event.target.value })} />
      </label>
      <label className="field">
        <span>Default tax %</span>
        <input
          inputMode="decimal"
          value={String(draft.vatPercent)}
          onChange={(event) => {
            const vatPercent = Number(event.target.value) || 0;
            const taxRates = draft.taxRates.map((rate, index) =>
              index === 0 ? { ...rate, percent: vatPercent, label: `${draft.taxLabel} ${vatPercent}%` } : rate,
            );
            onChange({ ...draft, vatPercent, taxRates });
          }}
        />
      </label>
      <label className="row" style={{ gridColumn: "1 / -1" }}>
        <input
          type="checkbox"
          checked={draft.taxRegistered}
          onChange={(event) => onChange({ ...draft, taxRegistered: event.target.checked })}
        />
        Registered for tax
      </label>
      <label className="field">
        <span>Prices</span>
        <select
          value={draft.taxPricing}
          onChange={(event) => onChange({ ...draft, taxPricing: event.target.value === "inclusive" ? "inclusive" : "exclusive" })}
        >
          <option value="exclusive">Tax exclusive</option>
          <option value="inclusive">Tax inclusive</option>
        </select>
      </label>
      <label className="field">
        <span>Payment terms (days)</span>
        <input
          type="number"
          value={draft.paymentTermsDays}
          onChange={(event) => onChange({ ...draft, paymentTermsDays: Number(event.target.value) || 0 })}
        />
      </label>
      <label className="field" style={{ gridColumn: "1 / -1" }}>
        <span>Default payment terms</span>
        <textarea value={draft.paymentTerms} onChange={(event) => onChange({ ...draft, paymentTerms: event.target.value })} />
      </label>
      {draft.country === "GB" ? (
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span>UK late-payment wording (editable, not legal advice)</span>
          <textarea
            value={draft.latePaymentWording}
            onChange={(event) => onChange({ ...draft, latePaymentWording: event.target.value })}
          />
        </label>
      ) : null}
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <span>Tax rates (editable defaults, not legal advice)</span>
        {draft.taxRates.map((rate, index) => (
          <div className="form-grid" key={rate.id}>
            <input value={rate.label} onChange={(event) => updateRate(index, { label: event.target.value })} />
            <input
              inputMode="decimal"
              value={String(rate.percent)}
              onChange={(event) => updateRate(index, { percent: Number(event.target.value) || 0 })}
            />
          </div>
        ))}
        <button
          className="btn"
          type="button"
          onClick={() =>
            onChange({
              ...draft,
              taxRates: [...draft.taxRates, { id: `rate_${Date.now()}`, label: "Custom rate", percent: 0, kind: "custom" }],
            })
          }
        >
          Add tax rate
        </button>
      </div>
    </>
  );
}
