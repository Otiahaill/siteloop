import {
  BUSINESS_ID_KINDS,
  defaultBusinessIdKind,
  defaultPaymentMethodKind,
  emptyBusinessId,
  emptyPaymentMethod,
  PAYMENT_METHOD_KINDS,
} from "../../shared/locale";
import type { Branding, BusinessId, PaymentMethod } from "../../shared/types";

export function IdentityPaymentFields({ draft, onChange }: { draft: Branding; onChange: (next: Branding) => void }) {
  function updateId(index: number, patch: Partial<BusinessId>) {
    onChange({
      ...draft,
      businessIds: draft.businessIds.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    });
  }
  function updatePay(index: number, patch: Partial<PaymentMethod>) {
    onChange({
      ...draft,
      paymentMethods: draft.paymentMethods.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    });
  }

  return (
    <>
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <span>Business IDs printed on documents</span>
        {draft.businessIds.map((item, index) => (
          <div className="form-grid" key={item.id}>
            <select
              value={item.kind}
              onChange={(event) => {
                const kind = event.target.value as BusinessId["kind"];
                const label = BUSINESS_ID_KINDS.find((entry) => entry.kind === kind)?.label ?? item.label;
                updateId(index, { kind, label: item.kind === "custom" ? item.label : label });
              }}
            >
              {BUSINESS_ID_KINDS.map((entry) => (
                <option key={entry.kind} value={entry.kind}>
                  {entry.label}
                </option>
              ))}
            </select>
            <input value={item.label} onChange={(event) => updateId(index, { label: event.target.value })} placeholder="Label" />
            <input value={item.value} onChange={(event) => updateId(index, { value: event.target.value })} placeholder="Value" />
            <button
              className="btn"
              type="button"
              onClick={() => onChange({ ...draft, businessIds: draft.businessIds.filter((_, itemIndex) => itemIndex !== index) })}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          className="btn"
          type="button"
          onClick={() => onChange({ ...draft, businessIds: [...draft.businessIds, emptyBusinessId(defaultBusinessIdKind(draft.country))] })}
        >
          Add business ID
        </button>
      </div>
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <span>Payment methods printed on documents</span>
        <p className="muted">These are bank or mobile-money details for the invoice. Site Loop does not collect payment.</p>
        {draft.paymentMethods.map((item, index) => (
          <div className="stack" key={item.id} style={{ marginBottom: 12 }}>
            <div className="form-grid">
              <select
                value={item.kind}
                onChange={(event) => updatePay(index, { kind: event.target.value as PaymentMethod["kind"] })}
              >
                {PAYMENT_METHOD_KINDS.map((entry) => (
                  <option key={entry.kind} value={entry.kind}>
                    {entry.label}
                  </option>
                ))}
              </select>
              <input value={item.label} onChange={(event) => updatePay(index, { label: event.target.value })} placeholder="Label" />
            </div>
            {item.kind === "uk_bank" ? (
              <div className="form-grid">
                <input value={item.accountName} onChange={(event) => updatePay(index, { accountName: event.target.value })} placeholder="Account name" />
                <input value={item.bankName} onChange={(event) => updatePay(index, { bankName: event.target.value })} placeholder="Bank" />
                <input value={item.sortCode} onChange={(event) => updatePay(index, { sortCode: event.target.value })} placeholder="Sort code" />
                <input value={item.accountNumber} onChange={(event) => updatePay(index, { accountNumber: event.target.value })} placeholder="Account number" />
              </div>
            ) : null}
            {item.kind === "us_bank" ? (
              <div className="form-grid">
                <input value={item.accountName} onChange={(event) => updatePay(index, { accountName: event.target.value })} placeholder="Account name" />
                <input value={item.bankName} onChange={(event) => updatePay(index, { bankName: event.target.value })} placeholder="Bank" />
                <input value={item.routingNumber} onChange={(event) => updatePay(index, { routingNumber: event.target.value })} placeholder="Routing number" />
                <input value={item.accountNumber} onChange={(event) => updatePay(index, { accountNumber: event.target.value })} placeholder="Account number" />
              </div>
            ) : null}
            {item.kind === "au_bank" ? (
              <div className="form-grid">
                <input value={item.accountName} onChange={(event) => updatePay(index, { accountName: event.target.value })} placeholder="Account name" />
                <input value={item.bankName} onChange={(event) => updatePay(index, { bankName: event.target.value })} placeholder="Bank" />
                <input value={item.bsb} onChange={(event) => updatePay(index, { bsb: event.target.value })} placeholder="BSB" />
                <input value={item.accountNumber} onChange={(event) => updatePay(index, { accountNumber: event.target.value })} placeholder="Account number" />
              </div>
            ) : null}
            {item.kind === "ke_mpesa_paybill" ? (
              <div className="form-grid">
                <input value={item.paybill} onChange={(event) => updatePay(index, { paybill: event.target.value })} placeholder="Paybill" />
                <input value={item.accountNumber} onChange={(event) => updatePay(index, { accountNumber: event.target.value })} placeholder="Account reference" />
              </div>
            ) : null}
            {item.kind === "ke_mpesa_till" ? (
              <input value={item.till} onChange={(event) => updatePay(index, { till: event.target.value })} placeholder="Till number" />
            ) : null}
            {item.kind === "bank" ? (
              <div className="form-grid">
                <input value={item.bankName} onChange={(event) => updatePay(index, { bankName: event.target.value })} placeholder="Bank name" />
                <input value={item.accountNumber} onChange={(event) => updatePay(index, { accountNumber: event.target.value })} placeholder="Account" />
                <input value={item.branch} onChange={(event) => updatePay(index, { branch: event.target.value })} placeholder="Branch" />
              </div>
            ) : null}
            {item.kind === "custom" ? (
              <input value={item.details} onChange={(event) => updatePay(index, { details: event.target.value })} placeholder="Details to print" />
            ) : null}
            <button
              className="btn"
              type="button"
              onClick={() => onChange({ ...draft, paymentMethods: draft.paymentMethods.filter((_, itemIndex) => itemIndex !== index) })}
            >
              Remove payment method
            </button>
          </div>
        ))}
        <button
          className="btn"
          type="button"
          onClick={() =>
            onChange({
              ...draft,
              paymentMethods: [...draft.paymentMethods, emptyPaymentMethod(defaultPaymentMethodKind(draft.country), draft.country)],
            })
          }
        >
          Add payment method
        </button>
      </div>
    </>
  );
}
