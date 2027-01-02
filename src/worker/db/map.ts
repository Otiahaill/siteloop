import {
  businessIdsFromLegacy,
  normalizeTaxPricing,
  parseJsonArray,
  paymentMethodsFromLegacy,
  presetForCountry,
} from "../../shared/locale";
import type {
  Availability,
  Branding,
  BusinessId,
  Client,
  DocumentRecord,
  DocumentStatus,
  DocumentTemplate,
  DocumentType,
  InvoiceKind,
  LetterheadMode,
  Job,
  JobPriority,
  JobStatus,
  LineItem,
  PaymentMethod,
  RateUnit,
  TaxBreakdownRow,
  TaxRate,
  Technician,
} from "../../shared/types";
import type { branding, clients, documents, jobs, technicians } from "./schema";

type BrandingRow = typeof branding.$inferSelect;
type ClientRow = typeof clients.$inferSelect;
type TechnicianRow = typeof technicians.$inferSelect;
type JobRow = typeof jobs.$inferSelect;
type DocumentRow = typeof documents.$inferSelect;

export function fileUrl(organizationId: string, kind: string, key: string | null, dataUrl: string | null): string | null {
  if (dataUrl) return dataUrl;
  if (key) return `/api/files/${organizationId}/${kind}`;
  return null;
}

export function mapBranding(row: BrandingRow): Branding {
  const preset = presetForCountry(row.country || (row.currency === "KES" ? "KE" : "GB"));
  const taxRates = parseJsonArray<TaxRate>(row.taxRatesJson);
  const businessIds = businessIdsFromLegacy(row.kraPin, parseJsonArray<BusinessId>(row.businessIdsJson));
  const paymentMethods = paymentMethodsFromLegacy(
    {
      mpesaPaybill: row.mpesaPaybill,
      mpesaTill: row.mpesaTill,
      bankName: row.bankName,
      bankAccount: row.bankAccount,
      bankBranch: row.bankBranch,
    },
    parseJsonArray<PaymentMethod>(row.paymentMethodsJson),
  );
  return {
    organizationId: row.organizationId,
    companyName: row.companyName,
    tagline: row.tagline,
    address: row.address,
    phone: row.phone,
    email: row.email,
    website: row.website,
    kraPin: row.kraPin,
    vatPercent: row.vatPercent,
    currency: row.currency,
    mpesaPaybill: row.mpesaPaybill,
    mpesaTill: row.mpesaTill,
    bankName: row.bankName,
    bankAccount: row.bankAccount,
    bankBranch: row.bankBranch,
    country: row.country || preset.country,
    locale: row.locale || preset.locale,
    timeZone: row.timeZone || preset.timeZone,
    taxRegistered: Boolean(row.taxRegistered),
    taxPricing: normalizeTaxPricing(row.taxPricing),
    taxLabel: row.taxLabel || preset.taxLabel,
    taxRates: taxRates.length ? taxRates : preset.taxRates,
    businessIds,
    paymentMethods,
    paymentTermsDays: row.paymentTermsDays || preset.paymentTermsDays,
    paymentTerms: row.paymentTerms || preset.paymentTerms,
    latePaymentWording: row.latePaymentWording || "",
    logoUrl: fileUrl(row.organizationId, "logo", row.logoKey, row.logoDataUrl),
    stampUrl: fileUrl(row.organizationId, "stamp", row.stampKey, row.stampDataUrl),
    signatureUrl: fileUrl(row.organizationId, "signature", row.signatureKey, row.signatureDataUrl),
    primaryColor: row.primaryColor,
    accentColor: row.accentColor,
    defaultTemplate: row.defaultTemplate as DocumentTemplate,
    googleReviewUrl: row.googleReviewUrl ?? "",
  };
}

export function mapClient(row: ClientRow): Client {
  return {
    id: row.id,
    organizationId: row.organizationId,
    companyName: row.companyName,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    kraPin: row.kraPin,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapTechnician(row: TechnicianRow): Technician {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    trade: row.trade,
    phone: row.phone,
    rateKes: row.rateKes,
    rateUnit: row.rateUnit as RateUnit,
    availability: row.availability as Availability,
    notes: row.notes,
    email: row.email ?? "",
    userId: row.userId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapJob(row: JobRow, extras?: Partial<Job>): Job {
  return {
    id: row.id,
    organizationId: row.organizationId,
    code: row.code,
    title: row.title,
    clientId: row.clientId,
    status: row.status as JobStatus,
    siteAddress: row.siteAddress,
    siteNotes: row.siteNotes,
    summary: row.summary,
    priority: row.priority as JobPriority,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...extras,
  };
}

export function parseLineItems(raw: string): LineItem[] {
  try {
    const parsed = JSON.parse(raw) as LineItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function mapDocument(row: DocumentRow, extras?: Partial<DocumentRecord>): DocumentRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    number: row.number,
    type: row.type as DocumentType,
    template: row.template as DocumentTemplate,
    status: row.status as DocumentStatus,
    jobId: row.jobId,
    clientId: row.clientId,
    title: row.title,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    validityDate: row.validityDate,
    invoiceKind: (row.invoiceKind as InvoiceKind | null) ?? null,
    letterheadMode: (row.letterheadMode as LetterheadMode) || "letter",
    vatEnabled: Boolean(row.vatEnabled),
    vatPercent: row.vatPercent,
    discountCents: row.discountCents,
    subtotalCents: row.subtotalCents,
    vatCents: row.vatCents,
    totalCents: row.totalCents,
    amountInWords: row.amountInWords,
    notes: row.notes,
    terms: row.terms,
    body: row.body,
    recipientName: row.recipientName,
    recipientAddress: row.recipientAddress,
    reference: row.reference,
    subject: row.subject,
    signatoryName: row.signatoryName,
    signatoryTitle: row.signatoryTitle,
    workCompleted: row.workCompleted,
    technicianLead: row.technicianLead,
    clientRepresentative: row.clientRepresentative,
    lineItems: parseLineItems(row.lineItems),
    publicToken: row.publicToken,
    supplyDate: row.supplyDate ?? null,
    taxPricing: normalizeTaxPricing(row.taxPricing),
    taxBreakdown: parseJsonArray<TaxBreakdownRow>(row.taxBreakdownJson),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...extras,
  };
}

export function mapMedia(row: any) {
  const demo = typeof row.storageKey === "string" && row.storageKey.startsWith("demo/");
  return {
    id: row.id,
    organizationId: row.organizationId,
    jobId: row.jobId,
    kind: row.kind,
    mimeType: row.mimeType,
    bytes: row.bytes,
    thumbBytes: row.thumbBytes ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    durationMs: row.durationMs ?? null,
    taskId: row.taskId ?? null,
    slot: row.slot ?? null,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    url: demo ? `/${row.storageKey}` : `/api/media/${row.id}`,
    thumbUrl: demo ? `/${row.storageKey}` : row.thumbKey ? `/api/media/${row.id}?variant=thumb` : null,
  };
}

export function parseWorkDone(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function mapNote(row: any) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    jobId: row.jobId,
    body: row.body,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}
