import type {
  Branding,
  BusinessId,
  BusinessIdKind,
  CountryCode,
  PaymentMethod,
  PaymentMethodKind,
  TaxKind,
  TaxPricing,
  TaxRate,
} from "./types";

export const COUNTRY_CODES: CountryCode[] = ["GB", "US", "KE", "AU"];

export const CURRENCIES = ["GBP", "USD", "KES", "AUD", "EUR", "UGX", "TZS"] as const;

export type CountryPreset = {
  country: CountryCode;
  label: string;
  locale: string;
  currency: string;
  timeZone: string;
  taxLabel: string;
  taxRegisteredDefault: boolean;
  defaultTaxPercent: number;
  taxRates: TaxRate[];
  paymentTermsDays: number;
  paymentTerms: string;
  latePaymentWording: string;
  callingCode: string;
  clientTaxIdLabel: string;
};

const UK_LATE_PAYMENT =
  "If this invoice is overdue, we may charge statutory interest and reasonable recovery costs on commercial debts. This wording is a starting point for your business to edit. It is not legal advice.";

export const COUNTRY_PRESETS: Record<CountryCode, CountryPreset> = {
  GB: {
    country: "GB",
    label: "United Kingdom",
    locale: "en-GB",
    currency: "GBP",
    timeZone: "Europe/London",
    taxLabel: "VAT",
    taxRegisteredDefault: false,
    defaultTaxPercent: 20,
    taxRates: [
      { id: "vat-standard", label: "Standard 20%", percent: 20, kind: "standard" },
      { id: "vat-reduced", label: "Reduced 5%", percent: 5, kind: "reduced" },
      { id: "vat-zero", label: "Zero-rated 0%", percent: 0, kind: "zero" },
      { id: "vat-exempt", label: "Exempt", percent: 0, kind: "exempt" },
    ],
    paymentTermsDays: 30,
    paymentTerms: "Payment due within 30 days of the invoice date.",
    latePaymentWording: UK_LATE_PAYMENT,
    callingCode: "44",
    clientTaxIdLabel: "VAT number",
  },
  US: {
    country: "US",
    label: "United States",
    locale: "en-US",
    currency: "USD",
    timeZone: "America/New_York",
    taxLabel: "Sales tax",
    taxRegisteredDefault: false,
    defaultTaxPercent: 0,
    taxRates: [{ id: "sales-tax", label: "Sales tax", percent: 0, kind: "custom" }],
    paymentTermsDays: 30,
    paymentTerms: "Payment due within 30 days of the invoice date.",
    latePaymentWording: "",
    callingCode: "1",
    clientTaxIdLabel: "Tax ID",
  },
  KE: {
    country: "KE",
    label: "Kenya",
    locale: "en-KE",
    currency: "KES",
    timeZone: "Africa/Nairobi",
    taxLabel: "VAT",
    taxRegisteredDefault: true,
    defaultTaxPercent: 16,
    taxRates: [
      { id: "vat-standard", label: "VAT 16%", percent: 16, kind: "standard" },
      { id: "vat-zero", label: "Zero-rated 0%", percent: 0, kind: "zero" },
      { id: "vat-exempt", label: "Exempt", percent: 0, kind: "exempt" },
    ],
    paymentTermsDays: 14,
    paymentTerms: "Payment due within 14 days of the invoice date.",
    latePaymentWording: "",
    callingCode: "254",
    clientTaxIdLabel: "KRA PIN",
  },
  AU: {
    country: "AU",
    label: "Australia",
    locale: "en-AU",
    currency: "AUD",
    timeZone: "Australia/Sydney",
    taxLabel: "GST",
    taxRegisteredDefault: false,
    defaultTaxPercent: 10,
    taxRates: [
      { id: "gst-standard", label: "GST 10%", percent: 10, kind: "standard" },
      { id: "gst-free", label: "GST-free 0%", percent: 0, kind: "zero" },
    ],
    paymentTermsDays: 14,
    paymentTerms: "Payment due within 14 days of the invoice date.",
    latePaymentWording: "",
    callingCode: "61",
    clientTaxIdLabel: "ABN",
  },
};

export const BUSINESS_ID_KINDS: Array<{ kind: BusinessIdKind; label: string }> = [
  { kind: "company_number", label: "Company number" },
  { kind: "vat", label: "VAT number" },
  { kind: "ein", label: "EIN" },
  { kind: "abn", label: "ABN" },
  { kind: "kra_pin", label: "KRA PIN" },
  { kind: "custom", label: "Custom" },
];

export const PAYMENT_METHOD_KINDS: Array<{ kind: PaymentMethodKind; label: string }> = [
  { kind: "uk_bank", label: "UK sort code + account" },
  { kind: "us_bank", label: "US routing + account" },
  { kind: "au_bank", label: "AU BSB + account" },
  { kind: "ke_mpesa_paybill", label: "M-Pesa Paybill" },
  { kind: "ke_mpesa_till", label: "M-Pesa Till" },
  { kind: "bank", label: "Bank account" },
  { kind: "custom", label: "Custom" },
];

export function isCountryCode(value: string | null | undefined): value is CountryCode {
  return value === "KE" || value === "GB" || value === "US" || value === "AU";
}

export function normalizeCountry(value: string | null | undefined): CountryCode {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase();
  if (raw === "UK") return "GB";
  if (isCountryCode(raw)) return raw;
  return "GB";
}

export function presetForCountry(value: string | null | undefined): CountryPreset {
  return COUNTRY_PRESETS[normalizeCountry(value)];
}

export function countryFromCloudflare(cfCountry: string | null | undefined): CountryCode {
  return normalizeCountry(cfCountry);
}

export function emptyPaymentMethod(kind: PaymentMethodKind, country?: string): PaymentMethod {
  const preset = presetForCountry(country);
  const labels: Record<PaymentMethodKind, string> = {
    uk_bank: "Bank transfer",
    us_bank: "Bank transfer",
    au_bank: "Bank transfer",
    ke_mpesa_paybill: "M-Pesa Paybill",
    ke_mpesa_till: "M-Pesa Till",
    bank: "Bank account",
    custom: "Payment details",
  };
  return {
    id: `pay_${kind}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    label: labels[kind],
    accountName: "",
    bankName: "",
    sortCode: "",
    accountNumber: "",
    routingNumber: "",
    bsb: "",
    paybill: "",
    till: "",
    branch: "",
    details: preset.country === "GB" && kind === "uk_bank" ? "" : "",
  };
}

export function emptyBusinessId(kind: BusinessIdKind): BusinessId {
  const found = BUSINESS_ID_KINDS.find((item) => item.kind === kind);
  return {
    id: `bid_${kind}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    label: found?.label ?? "Business ID",
    value: "",
  };
}

export function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function businessIdsFromLegacy(kraPin: string, existing: BusinessId[] = []): BusinessId[] {
  if (existing.length) return existing;
  if (!kraPin.trim()) return [];
  return [{ id: "bid_kra_legacy", kind: "kra_pin", label: "KRA PIN", value: kraPin.trim() }];
}

export function paymentMethodsFromLegacy(
  input: {
    mpesaPaybill: string;
    mpesaTill: string;
    bankName: string;
    bankAccount: string;
    bankBranch: string;
  },
  existing: PaymentMethod[] = [],
): PaymentMethod[] {
  if (existing.length) return existing;
  const methods: PaymentMethod[] = [];
  if (input.mpesaPaybill.trim()) {
    methods.push({
      ...emptyPaymentMethod("ke_mpesa_paybill", "KE"),
      id: "pay_mpesa_paybill_legacy",
      paybill: input.mpesaPaybill.trim(),
    });
  }
  if (input.mpesaTill.trim()) {
    methods.push({
      ...emptyPaymentMethod("ke_mpesa_till", "KE"),
      id: "pay_mpesa_till_legacy",
      till: input.mpesaTill.trim(),
    });
  }
  if (input.bankName.trim() || input.bankAccount.trim()) {
    methods.push({
      ...emptyPaymentMethod("bank"),
      id: "pay_bank_legacy",
      bankName: input.bankName.trim(),
      accountNumber: input.bankAccount.trim(),
      branch: input.bankBranch.trim(),
      label: input.bankName.trim() || "Bank account",
    });
  }
  return methods;
}

export function legacyFromLists(businessIds: BusinessId[], paymentMethods: PaymentMethod[]) {
  const kra = businessIds.find((item) => item.kind === "kra_pin" && item.value.trim());
  const paybill = paymentMethods.find((item) => item.kind === "ke_mpesa_paybill");
  const till = paymentMethods.find((item) => item.kind === "ke_mpesa_till");
  const bank = paymentMethods.find((item) => item.kind === "bank" || item.kind === "uk_bank" || item.kind === "us_bank" || item.kind === "au_bank");
  return {
    kraPin: kra?.value.trim() ?? "",
    mpesaPaybill: paybill?.paybill.trim() ?? "",
    mpesaTill: till?.till.trim() ?? "",
    bankName: bank?.bankName.trim() || bank?.label.trim() || "",
    bankAccount: bank?.accountNumber.trim() ?? "",
    bankBranch: bank?.branch.trim() || bank?.sortCode.trim() || bank?.routingNumber.trim() || bank?.bsb.trim() || "",
  };
}

export function paymentMethodLines(method: PaymentMethod): Array<{ label: string; value: string }> {
  const lines: Array<{ label: string; value: string }> = [];
  const title = method.label.trim() || PAYMENT_METHOD_KINDS.find((item) => item.kind === method.kind)?.label || "Payment";
  if (method.kind === "uk_bank") {
    if (method.accountName) lines.push({ label: `${title} · Account name`, value: method.accountName });
    if (method.bankName) lines.push({ label: `${title} · Bank`, value: method.bankName });
    if (method.sortCode) lines.push({ label: `${title} · Sort code`, value: method.sortCode });
    if (method.accountNumber) lines.push({ label: `${title} · Account`, value: method.accountNumber });
  } else if (method.kind === "us_bank") {
    if (method.accountName) lines.push({ label: `${title} · Account name`, value: method.accountName });
    if (method.bankName) lines.push({ label: `${title} · Bank`, value: method.bankName });
    if (method.routingNumber) lines.push({ label: `${title} · Routing`, value: method.routingNumber });
    if (method.accountNumber) lines.push({ label: `${title} · Account`, value: method.accountNumber });
  } else if (method.kind === "au_bank") {
    if (method.accountName) lines.push({ label: `${title} · Account name`, value: method.accountName });
    if (method.bankName) lines.push({ label: `${title} · Bank`, value: method.bankName });
    if (method.bsb) lines.push({ label: `${title} · BSB`, value: method.bsb });
    if (method.accountNumber) lines.push({ label: `${title} · Account`, value: method.accountNumber });
  } else if (method.kind === "ke_mpesa_paybill") {
    if (method.paybill) lines.push({ label: title, value: method.accountNumber ? `${method.paybill} · Acc ${method.accountNumber}` : method.paybill });
  } else if (method.kind === "ke_mpesa_till") {
    if (method.till) lines.push({ label: title, value: method.till });
  } else if (method.kind === "bank") {
    const value = [method.accountNumber, method.branch].filter(Boolean).join(" · ");
    if (method.bankName || value) lines.push({ label: method.bankName || title, value: value || method.accountName });
  } else if (method.details.trim()) {
    lines.push({ label: title, value: method.details.trim() });
  }
  return lines.filter((line) => line.value);
}

export function businessIdLines(ids: BusinessId[]): Array<{ label: string; value: string }> {
  return ids
    .filter((item) => item.value.trim())
    .map((item) => ({ label: item.label.trim() || "Business ID", value: item.value.trim() }));
}

export function defaultPaymentMethodKind(country: string): PaymentMethodKind {
  const code = normalizeCountry(country);
  if (code === "US") return "us_bank";
  if (code === "AU") return "au_bank";
  if (code === "KE") return "ke_mpesa_paybill";
  return "uk_bank";
}

export function defaultBusinessIdKind(country: string): BusinessIdKind {
  const code = normalizeCountry(country);
  if (code === "US") return "ein";
  if (code === "AU") return "abn";
  if (code === "KE") return "kra_pin";
  return "company_number";
}

export function applyCountryPreset<T extends Partial<Branding>>(draft: T, country: string, overwriteTax = true): T {
  const preset = presetForCountry(country);
  return {
    ...draft,
    country: preset.country,
    locale: preset.locale,
    currency: preset.currency,
    timeZone: preset.timeZone,
    taxLabel: preset.taxLabel,
    taxRates: overwriteTax ? preset.taxRates : draft.taxRates ?? preset.taxRates,
    vatPercent: overwriteTax ? preset.defaultTaxPercent : draft.vatPercent ?? preset.defaultTaxPercent,
    taxRegistered: overwriteTax ? preset.taxRegisteredDefault : draft.taxRegistered ?? preset.taxRegisteredDefault,
    paymentTermsDays: preset.paymentTermsDays,
    paymentTerms: preset.paymentTerms,
    latePaymentWording: preset.latePaymentWording,
  };
}

export function taxRateLabel(rate: Pick<TaxRate, "label" | "percent" | "kind">, taxLabel = "Tax"): string {
  if (rate.kind === "exempt") return rate.label || "Exempt";
  if (rate.label) return rate.label;
  return `${taxLabel} ${rate.percent}%`;
}

export function invoiceHeading(document: { type: string; invoiceKind?: string | null }, branding: { taxRegistered?: boolean }): string {
  if (document.type !== "invoice") return "";
  if (document.invoiceKind === "proforma") return "PROFORMA INVOICE";
  return branding.taxRegistered ? "TAX INVOICE" : "INVOICE";
}

export function invoiceKicker(document: { type: string; invoiceKind?: string | null }, branding: { taxRegistered?: boolean }): string {
  if (document.type !== "invoice") return "";
  if (document.invoiceKind === "proforma") return "Commercial Proforma";
  return branding.taxRegistered ? "Tax Billing Statement" : "Invoice";
}

export function defaultTaxKind(percent: number): TaxKind {
  if (percent === 0) return "zero";
  return "standard";
}

export function normalizeTaxPricing(value: string | null | undefined): TaxPricing {
  return value === "inclusive" ? "inclusive" : "exclusive";
}

export function normalizeBranding(branding: Branding): Branding {
  const preset = presetForCountry(branding.country || (branding.currency === "KES" ? "KE" : "GB"));
  return {
    ...branding,
    country: branding.country || preset.country,
    locale: branding.locale || preset.locale,
    timeZone: branding.timeZone || preset.timeZone,
    taxRegistered: Boolean(branding.taxRegistered),
    taxPricing: normalizeTaxPricing(branding.taxPricing),
    taxLabel: branding.taxLabel || preset.taxLabel,
    taxRates: branding.taxRates?.length ? branding.taxRates : preset.taxRates,
    businessIds: businessIdsFromLegacy(branding.kraPin || "", branding.businessIds ?? []),
    paymentMethods: paymentMethodsFromLegacy(
      {
        mpesaPaybill: branding.mpesaPaybill || "",
        mpesaTill: branding.mpesaTill || "",
        bankName: branding.bankName || "",
        bankAccount: branding.bankAccount || "",
        bankBranch: branding.bankBranch || "",
      },
      branding.paymentMethods ?? [],
    ),
    paymentTermsDays: branding.paymentTermsDays || preset.paymentTermsDays,
    paymentTerms: branding.paymentTerms || preset.paymentTerms,
    latePaymentWording: branding.latePaymentWording || "",
  };
}
