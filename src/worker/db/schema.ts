import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  onboardingCompleted: integer("onboarding_completed", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const memberships = sqliteTable(
  "memberships",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("memberships_org_user").on(table.organizationId, table.userId),
    index("memberships_org").on(table.organizationId),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("sessions_org").on(table.organizationId), index("sessions_user").on(table.userId)],
);

export const branding = sqliteTable("branding", {
  organizationId: text("organization_id").primaryKey(),
  companyName: text("company_name").notNull(),
  tagline: text("tagline").notNull().default(""),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  website: text("website").notNull().default(""),
  kraPin: text("kra_pin").notNull().default(""),
  vatPercent: real("vat_percent").notNull().default(16),
  currency: text("currency").notNull().default("KES"),
  mpesaPaybill: text("mpesa_paybill").notNull().default(""),
  mpesaTill: text("mpesa_till").notNull().default(""),
  bankName: text("bank_name").notNull().default(""),
  bankAccount: text("bank_account").notNull().default(""),
  bankBranch: text("bank_branch").notNull().default(""),
  logoKey: text("logo_key"),
  stampKey: text("stamp_key"),
  signatureKey: text("signature_key"),
  logoDataUrl: text("logo_data_url"),
  stampDataUrl: text("stamp_data_url"),
  signatureDataUrl: text("signature_data_url"),
  primaryColor: text("primary_color").notNull().default("#141619"),
  accentColor: text("accent_color").notNull().default("#D97706"),
  defaultTemplate: text("default_template").notNull().default("A"),
});

export const clients = sqliteTable(
  "clients",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    companyName: text("company_name").notNull(),
    contactPerson: text("contact_person").notNull().default(""),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    address: text("address").notNull().default(""),
    kraPin: text("kra_pin").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("clients_org").on(table.organizationId)],
);

export const technicians = sqliteTable(
  "technicians",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    name: text("name").notNull(),
    trade: text("trade").notNull(),
    phone: text("phone").notNull().default(""),
    rateKes: integer("rate_kes").notNull().default(0),
    rateUnit: text("rate_unit").notNull().default("daily"),
    availability: text("availability").notNull().default("available"),
    notes: text("notes").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("technicians_org").on(table.organizationId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    clientId: text("client_id"),
    status: text("status").notNull().default("lead"),
    siteAddress: text("site_address").notNull().default(""),
    siteNotes: text("site_notes").notNull().default(""),
    summary: text("summary").notNull().default(""),
    priority: text("priority").notNull().default("normal"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("jobs_org_code").on(table.organizationId, table.code),
    index("jobs_org").on(table.organizationId),
    index("jobs_org_status").on(table.organizationId, table.status),
  ],
);

export const jobAssignments = sqliteTable(
  "job_assignments",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    jobId: text("job_id").notNull(),
    technicianId: text("technician_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("job_assignments_unique").on(table.jobId, table.technicianId),
    index("job_assignments_org").on(table.organizationId),
  ],
);

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    number: text("number").notNull(),
    type: text("type").notNull(),
    template: text("template").notNull().default("A"),
    status: text("status").notNull().default("draft"),
    jobId: text("job_id"),
    clientId: text("client_id"),
    title: text("title").notNull().default(""),
    issueDate: text("issue_date").notNull(),
    dueDate: text("due_date"),
    validityDate: text("validity_date"),
    invoiceKind: text("invoice_kind"),
    letterheadMode: text("letterhead_mode").notNull().default("letter"),
    vatEnabled: integer("vat_enabled").notNull().default(1),
    vatPercent: real("vat_percent").notNull().default(16),
    discountCents: integer("discount_cents").notNull().default(0),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    vatCents: integer("vat_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    amountInWords: text("amount_in_words").notNull().default(""),
    notes: text("notes").notNull().default(""),
    terms: text("terms").notNull().default(""),
    body: text("body").notNull().default(""),
    recipientName: text("recipient_name").notNull().default(""),
    recipientAddress: text("recipient_address").notNull().default(""),
    reference: text("reference").notNull().default(""),
    subject: text("subject").notNull().default(""),
    signatoryName: text("signatory_name").notNull().default(""),
    signatoryTitle: text("signatory_title").notNull().default(""),
    workCompleted: text("work_completed").notNull().default(""),
    technicianLead: text("technician_lead").notNull().default(""),
    clientRepresentative: text("client_representative").notNull().default(""),
    lineItems: text("line_items").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("documents_org_number").on(table.organizationId, table.number),
    index("documents_org").on(table.organizationId),
    index("documents_org_type").on(table.organizationId, table.type),
    index("documents_org_status").on(table.organizationId, table.status),
  ],
);

export const sequences = sqliteTable("sequences", {
  organizationId: text("organization_id").notNull(),
  kind: text("kind").notNull(),
  nextNumber: integer("next_number").notNull(),
});

export const media = sqliteTable("media", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  jobId: text("job_id").notNull(),
  kind: text("kind").notNull(),
  storageKey: text("storage_key").notNull(),
  thumbKey: text("thumb_key"),
  mimeType: text("mime_type").notNull(),
  bytes: integer("bytes").notNull(),
  thumbBytes: integer("thumb_bytes"),
  width: integer("width"),
  height: integer("height"),
  durationMs: integer("duration_ms"),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
}, (table) => [
  index("media_job").on(table.jobId),
]);

export const notes = sqliteTable("notes", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  jobId: text("job_id").notNull(),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
}, (table) => [
  index("notes_job").on(table.jobId),
]);
