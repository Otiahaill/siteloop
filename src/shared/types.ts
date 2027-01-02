export type JobStatus = "lead" | "quoted" | "in_progress" | "completed" | "paid";
export type JobPriority = "low" | "normal" | "high";
export type DocumentType = "letterhead" | "quotation" | "invoice" | "job_card" | "certificate";
export type DocumentStatus = "draft" | "sent" | "approved" | "declined" | "paid" | "overdue";
export type DocumentTemplate = "A" | "B" | "C" | "D" | "E";
export type InvoiceKind = "tax" | "proforma";
export type LetterheadMode = "letter" | "blank";
export type Availability = "available" | "on_site" | "off_duty";
export type RateUnit = "daily" | "job";
export type ThemePreference = "light" | "dark" | "system";
export type MemberRole = "owner" | "manager" | "technician";
export type ProofStatus = "draft" | "submitted" | "approved";
export type InviteRole = "manager" | "technician";

export type TaxKind = "standard" | "reduced" | "zero" | "exempt" | "custom";
export type TaxPricing = "exclusive" | "inclusive";
export type CountryCode = "KE" | "GB" | "US" | "AU";

export type TaxRate = {
  id: string;
  label: string;
  percent: number;
  kind: TaxKind;
};

export type BusinessIdKind = "company_number" | "vat" | "ein" | "abn" | "kra_pin" | "custom";

export type BusinessId = {
  id: string;
  kind: BusinessIdKind;
  label: string;
  value: string;
};

export type PaymentMethodKind =
  | "uk_bank"
  | "us_bank"
  | "au_bank"
  | "ke_mpesa_paybill"
  | "ke_mpesa_till"
  | "bank"
  | "custom";

export type PaymentMethod = {
  id: string;
  kind: PaymentMethodKind;
  label: string;
  accountName: string;
  bankName: string;
  sortCode: string;
  accountNumber: string;
  routingNumber: string;
  bsb: string;
  paybill: string;
  till: string;
  branch: string;
  details: string;
};

export type TaxBreakdownRow = {
  key: string;
  label: string;
  percent: number;
  kind: TaxKind;
  netCents: number;
  taxCents: number;
};

export type LineItem = {
  id: string;
  description: string;
  qty: number;
  unit: string;
  rateCents: number;
  taxPercent?: number;
  taxKind?: TaxKind;
  taxLabel?: string;
};

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  phone: string;
};

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  role: string;
  onboardingCompleted: boolean;
};

export type SeatUsage = {
  plan: string;
  seatLimit: number;
  extraSeats: number;
  seatsTotal: number;
  seatsUsed: number;
  pendingInvites: number;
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
  country: CountryCode | string;
  locale: string;
  timeZone: string;
  taxRegistered: boolean;
  taxPricing: TaxPricing;
  taxLabel: string;
  taxRates: TaxRate[];
  businessIds: BusinessId[];
  paymentMethods: PaymentMethod[];
  paymentTermsDays: number;
  paymentTerms: string;
  latePaymentWording: string;
  logoUrl: string | null;
  stampUrl: string | null;
  signatureUrl: string | null;
  primaryColor: string;
  accentColor: string;
  defaultTemplate: DocumentTemplate;
  googleReviewUrl: string;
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
  email: string;
  userId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type JobTask = {
  id: string;
  organizationId: string;
  jobId: string;
  name: string;
  done: boolean;
  workDone: string[];
  notes: string;
  sortOrder: number;
  beforeMediaId: string | null;
  afterMediaId: string | null;
  beforeUrl: string | null;
  afterUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type JobProof = {
  jobId: string;
  organizationId: string;
  status: ProofStatus;
  workNotes: string;
  safetyAreaSafe: boolean;
  safetyToolsAccounted: boolean;
  submittedAt: string | null;
  submittedBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  completedOn: string | null;
  reportToken: string | null;
  reportUrl: string | null;
  updatedAt: string;
};

export type JobReviewComment = {
  id: string;
  taskId: string | null;
  taskName: string;
  comment: string;
};

export type JobReview = {
  id: string;
  organizationId: string;
  jobId: string;
  rating: number;
  body: string;
  sentToGoogle: boolean;
  createdAt: string;
  comments: JobReviewComment[];
};

export type TeamMember = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: MemberRole;
  technicianId: string | null;
  createdAt: string;
};

export type TeamInvite = {
  id: string;
  role: InviteRole;
  name: string;
  phone: string;
  email: string;
  trade: string;
  expiresAt: string;
  createdAt: string;
  inviteUrl?: string;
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
  tasks?: JobTask[];
  proof?: JobProof | null;
  reviews?: JobReview[];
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
  supplyDate: string | null;
  taxPricing: TaxPricing;
  taxBreakdown: TaxBreakdownRow[];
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
  publicToken?: string | null;
  createdAt: string;
  updatedAt: string;
  client?: Client | null;
  job?: Job | null;
  approval?: { decision: string; clientName: string; note: string; createdAt: string } | null;
};

export type DashboardPayload = {
  activeJobs: number;
  unpaidInvoicesCents: number;
  pendingQuotations: number;
  recentJobs: Job[];
  recentDocuments: DocumentRecord[];
  approvedQuotations: DocumentRecord[];
};

export const JOB_STATUSES: JobStatus[] = ["lead", "quoted", "in_progress", "completed", "paid"];
export const DOCUMENT_TYPES: DocumentType[] = ["letterhead", "quotation", "invoice", "job_card", "certificate"];
export const DOCUMENT_STATUSES: DocumentStatus[] = ["draft", "sent", "approved", "declined", "paid", "overdue"];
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
  invoice: "Invoice",
  job_card: "Job Card / Work Order",
  certificate: "Completion / Sign-Off Certificate",
};

export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  approved: "Approved",
  declined: "Declined",
  paid: "Paid",
  overdue: "Overdue",
};

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  available: "Available",
  on_site: "On Site",
  off_duty: "Off Duty",
};

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: "Owner",
  manager: "Manager",
  technician: "Technician",
};

export const PROOF_STATUS_LABEL: Record<ProofStatus, string> = {
  draft: "In progress",
  submitted: "Awaiting approval",
  approved: "Approved",
};

export const TEMPLATE_LABEL: Record<DocumentTemplate, string> = {
  A: "A · Executive Monograph",
  B: "B · Architectural Blueprint",
  C: "C · Swiss Editorial",
  D: "D · Split Sidebar Ledger",
  E: "E · Classic Formal Crest",
};
