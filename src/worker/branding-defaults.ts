import { countryFromCloudflare, presetForCountry } from "../shared/locale";
import type { Branding } from "../shared/types";

export function requestCountry(request: Request): string {
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  return countryFromCloudflare(cf?.country);
}

export function newWorkspaceBranding(input: {
  organizationId: string;
  companyName: string;
  email: string;
  country: string;
}) {
  const preset = presetForCountry(input.country);
  return {
    organizationId: input.organizationId,
    companyName: input.companyName || "Site Loop workspace",
    tagline: "Field service workspace",
    address: "",
    phone: "",
    email: input.email,
    website: "",
    kraPin: "",
    vatPercent: preset.defaultTaxPercent,
    currency: preset.currency,
    mpesaPaybill: "",
    mpesaTill: "",
    bankName: "",
    bankAccount: "",
    bankBranch: "",
    primaryColor: "#141619",
    accentColor: "#D97706",
    defaultTemplate: "A" as const,
    googleReviewUrl: "",
    country: preset.country,
    locale: preset.locale,
    timeZone: preset.timeZone,
    taxRegistered: preset.taxRegisteredDefault,
    taxPricing: "exclusive",
    taxLabel: preset.taxLabel,
    taxRatesJson: JSON.stringify(preset.taxRates),
    businessIdsJson: "[]",
    paymentMethodsJson: "[]",
    paymentTermsDays: preset.paymentTermsDays,
    paymentTerms: preset.paymentTerms,
    latePaymentWording: preset.latePaymentWording,
  };
}

export function brandingPatchFromPayload(data: Record<string, unknown>) {
  const patch: Record<string, unknown> = { ...data };
  if (Array.isArray(data.taxRates)) {
    patch.taxRatesJson = JSON.stringify(data.taxRates);
    delete patch.taxRates;
  }
  if (Array.isArray(data.businessIds)) {
    patch.businessIdsJson = JSON.stringify(data.businessIds);
    delete patch.businessIds;
  }
  if (Array.isArray(data.paymentMethods)) {
    patch.paymentMethodsJson = JSON.stringify(data.paymentMethods);
    delete patch.paymentMethods;
  }
  if (typeof data.taxRegistered === "boolean") patch.taxRegistered = data.taxRegistered;
  return patch;
}

export function defaultDocumentTerms(brand: { paymentTerms?: string | null; latePaymentWording?: string | null; country?: string | null }) {
  const preset = presetForCountry(brand.country);
  const terms = (brand.paymentTerms || preset.paymentTerms).trim();
  const late = (brand.latePaymentWording || "").trim();
  return [terms, late].filter(Boolean).join("\n\n");
}

export type BrandingLike = Pick<Branding, "currency" | "locale" | "timeZone" | "taxRegistered" | "taxPricing" | "vatPercent" | "paymentTermsDays">;
