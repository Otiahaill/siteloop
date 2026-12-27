export type JobStatus = "lead" | "quoted" | "in_progress" | "completed" | "paid";
export type JobPriority = "low" | "normal" | "high";
export type DocumentType = "letterhead" | "quotation" | "invoice" | "job_card" | "certificate";
export type DocumentStatus = "draft" | "sent" | "approved" | "paid" | "overdue";
export type DocumentTemplate = "A" | "B" | "C" | "D" | "E";
export type InvoiceKind = "tax" | "proforma";
export type LetterheadMode = "letter" | "blank";
export type Availability = "available" | "on_site" | "off_duty";
export type RateUnit = "daily" | "job";
export type ThemePreference = "light" | "dark" | "system";

export type LineItem = {
  id: string;
  description: string;
  qty: number;
  unit: string;
  rateCents: number;
};

export type SessionUser = {
  id: string;
  email: string;
  name: string;
};

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  role: string;
  onboardingCompleted: boolean;
};

export type Branding = {
  organizationId: string;
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  kraPin: string;
  vatPercent: number;
  currency: string;
  mpesaPaybill: string;
  mpesaTill: string;
  bankName: string;
  bankAccount: string;
  bankBranch: string;
  logoUrl: string | null;
  stampUrl: string | null;
  signatureUrl: string | null;
  primaryColor: string;
  accentColor: string;
  defaultTemplate: DocumentTemplate;
};

export type Client = {
  id: string;
  organizationId: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  kraPin: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type Technician = {
  id: string;
  organizationId: string;
  name: string;
  trade: string;
  phone: string;
  rateKes: number;
  rateUnit: RateUnit;
  availability: Availability;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type Job = {
  id: string;
  organizationId: string;
  code: string;
  title: string;
  clientId: string | null;
  status: JobStatus;
  siteAddress: string;
  siteNotes: string;
  summary: string;
  priority: JobPriority;
  createdAt: string;
  updatedAt: string;
  client?: Client | null;
  technicians?: Technician[];
  documents?: DocumentRecord[];
};

export type DocumentRecord = {
  id: string;
  organizationId: string;
  number: string;
  type: DocumentType;
  template: DocumentTemplate;
  status: DocumentStatus;
  jobId: string | null;
  clientId: string | null;
  title: string;
  issueDate: string;
  dueDate: string | null;
  validityDate: string | null;
  invoiceKind: InvoiceKind | null;
  letterheadMode: LetterheadMode;
  vatEnabled: boolean;
  vatPercent: number;
  discountCents: number;
  subtotalCents: number;
  vatCents: number;
  totalCents: number;
  amountInWords: string;
  notes: string;
  terms: string;
  body: string;
  recipientName: string;
  recipientAddress: string;
  reference: string;
  subject: string;
  signatoryName: string;
  signatoryTitle: string;
  workCompleted: string;
  technicianLead: string;
  clientRepresentative: string;
  lineItems: LineItem[];
  createdAt: string;
  updatedAt: string;
  client?: Client | null;
  job?: Job | null;
};

export type DashboardPayload = {
  activeJobs: number;
  unpaidInvoicesCents: number;
  pendingQuotations: number;
  recentJobs: Job[];
  recentDocuments: DocumentRecord[];
};

export const JOB_STATUSES: JobStatus[] = ["lead", "quoted", "in_progress", "completed", "paid"];
export const DOCUMENT_TYPES: DocumentType[] = ["letterhead", "quotation", "invoice", "job_card", "certificate"];
export const DOCUMENT_STATUSES: DocumentStatus[] = ["draft", "sent", "approved", "paid", "overdue"];
export const TEMPLATES: DocumentTemplate[] = ["A", "B", "C", "D", "E"];

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  lead: "Lead",
  quoted: "Quoted",
  in_progress: "In Progress",
  completed: "Completed",
  paid: "Paid",
};

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  letterhead: "Official Letterhead",
  quotation: "Quotation / Estimate",
  invoice: "Tax / Proforma Invoice",
  job_card: "Job Card / Work Order",
  certificate: "Completion / Sign-Off Certificate",
};

export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  approved: "Approved",
  paid: "Paid",
  overdue: "Overdue",
};

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  available: "Available",
  on_site: "On Site",
  off_duty: "Off Duty",
};

export const TEMPLATE_LABEL: Record<DocumentTemplate, string> = {
  A: "A · Executive Monograph",
  B: "B · Architectural Blueprint",
  C: "C · Swiss Editorial",
  D: "D · Split Sidebar Ledger",
  E: "E · Classic Formal Crest",
};
