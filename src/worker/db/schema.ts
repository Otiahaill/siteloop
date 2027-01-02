import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  onboardingCompleted: integer("onboarding_completed", { mode: "boolean" }).notNull().default(false),
  plan: text("plan").notNull().default("team"),
  seatLimit: integer("seat_limit").notNull().default(5),
  extraSeats: integer("extra_seats").notNull().default(0),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull().default(""),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(true),
  image: text("image"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
  platformAdmin: integer("platform_admin", { mode: "boolean" }).notNull().default(false),
  twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).notNull().default(false),
});

export const twoFactor = sqliteTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id").notNull(),
    verified: integer("verified", { mode: "boolean" }).notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: text("locked_until"),
  },
  (table) => [index("two_factor_user").on(table.userId), index("two_factor_secret").on(table.secret)],
);

export const memberships = sqliteTable(
  "memberships",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role").notNull(),
    technicianId: text("technician_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("memberships_org_user").on(table.organizationId, table.userId),
    index("memberships_org").on(table.organizationId),
  ],
);

export const authSessions = sqliteTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    expiresAt: text("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull(),
    activeOrganizationId: text("active_organization_id"),
    activeTeamId: text("active_team_id"),
  },
  (table) => [index("auth_session_user").on(table.userId)],
);

export const accounts = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: text("access_token_expires_at"),
    refreshTokenExpiresAt: text("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("account_user").on(table.userId), uniqueIndex("account_provider").on(table.providerId, table.accountId)],
);

export const verifications = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("verification_identifier").on(table.identifier)],
);

export const invitations = sqliteTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
    inviterId: text("inviter_id").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    trade: text("trade").notNull().default(""),
    technicianId: text("technician_id"),
  },
  (table) => [index("invitation_org").on(table.organizationId), index("invitation_email").on(table.email)],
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
  googleReviewUrl: text("google_review_url").notNull().default(""),
  country: text("country").notNull().default("GB"),
  locale: text("locale").notNull().default("en-GB"),
  timeZone: text("time_zone").notNull().default("Europe/London"),
  taxRegistered: integer("tax_registered", { mode: "boolean" }).notNull().default(false),
  taxPricing: text("tax_pricing").notNull().default("exclusive"),
  taxLabel: text("tax_label").notNull().default("VAT"),
  taxRatesJson: text("tax_rates_json").notNull().default("[]"),
  businessIdsJson: text("business_ids_json").notNull().default("[]"),
  paymentMethodsJson: text("payment_methods_json").notNull().default("[]"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  paymentTerms: text("payment_terms").notNull().default(""),
  latePaymentWording: text("late_payment_wording").notNull().default(""),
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
    email: text("email").notNull().default(""),
    userId: text("user_id"),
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
    index("jobs_org_updated").on(table.organizationId, table.updatedAt),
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
    publicToken: text("public_token"),
    supplyDate: text("supply_date"),
    taxPricing: text("tax_pricing").notNull().default("exclusive"),
    taxBreakdownJson: text("tax_breakdown_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("documents_org_number").on(table.organizationId, table.number),
    index("documents_org").on(table.organizationId),
    index("documents_org_type").on(table.organizationId, table.type),
    index("documents_org_status").on(table.organizationId, table.status),
    uniqueIndex("documents_public_token").on(table.publicToken),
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
  taskId: text("task_id"),
  slot: text("slot"),
  dataUrl: text("data_url"),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
}, (table) => [
  index("media_job").on(table.jobId),
  index("media_org").on(table.organizationId),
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
  index("notes_org").on(table.organizationId),
]);

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    role: text("role").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    trade: text("trade").notNull().default(""),
    technicianId: text("technician_id"),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: text("created_by").notNull(),
    expiresAt: text("expires_at").notNull(),
    acceptedAt: text("accepted_at"),
    acceptedBy: text("accepted_by"),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("invites_org").on(table.organizationId)],
);

export const jobTasks = sqliteTable(
  "job_tasks",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    jobId: text("job_id").notNull(),
    name: text("name").notNull(),
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    workDone: text("work_done").notNull().default("[]"),
    notes: text("notes").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    beforeMediaId: text("before_media_id"),
    afterMediaId: text("after_media_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("job_tasks_job").on(table.jobId), index("job_tasks_org").on(table.organizationId)],
);

export const jobProofs = sqliteTable(
  "job_proofs",
  {
    jobId: text("job_id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    status: text("status").notNull().default("draft"),
    workNotes: text("work_notes").notNull().default(""),
    safetyAreaSafe: integer("safety_area_safe", { mode: "boolean" }).notNull().default(false),
    safetyToolsAccounted: integer("safety_tools_accounted", { mode: "boolean" }).notNull().default(false),
    submittedAt: text("submitted_at"),
    submittedBy: text("submitted_by"),
    approvedAt: text("approved_at"),
    approvedBy: text("approved_by"),
    completedOn: text("completed_on"),
    reportToken: text("report_token"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("job_proofs_org").on(table.organizationId)],
);

export const jobReviews = sqliteTable(
  "job_reviews",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    jobId: text("job_id").notNull(),
    rating: integer("rating").notNull(),
    body: text("body").notNull().default(""),
    sentToGoogle: integer("sent_to_google", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("job_reviews_job").on(table.jobId), index("job_reviews_org").on(table.organizationId)],
);

export const googleBusinessConnections = sqliteTable("google_business_connections", {
  organizationId: text("organization_id").primaryKey(),
  accountName: text("account_name").notNull().default(""),
  locationName: text("location_name").notNull().default(""),
  locationTitle: text("location_title").notNull().default(""),
  accessTokenEnc: text("access_token_enc").notNull().default(""),
  refreshTokenEnc: text("refresh_token_enc").notNull().default(""),
  tokenExpiresAt: text("token_expires_at").notNull().default(""),
  connectedBy: text("connected_by").notNull().default(""),
  updatedAt: text("updated_at").notNull(),
});

export const reviewRequests = sqliteTable(
  "review_requests",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    jobId: text("job_id").notNull(),
    channel: text("channel").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("review_requests_job").on(table.jobId), index("review_requests_org").on(table.organizationId)],
);

export const documentApprovals = sqliteTable(
  "document_approvals",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    documentId: text("document_id").notNull(),
    decision: text("decision").notNull(),
    clientName: text("client_name").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("document_approvals_doc").on(table.documentId)],
);

export const forms = sqliteTable(
  "forms",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    headline: text("headline").notNull().default(""),
    offerText: text("offer_text").notNull().default(""),
    heroKey: text("hero_key"),
    heroDataUrl: text("hero_data_url"),
    fieldsJson: text("fields_json").notNull().default("[]"),
    published: integer("published", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("forms_org").on(table.organizationId)],
);

export const leads = sqliteTable(
  "leads",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    formId: text("form_id").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    service: text("service").notNull().default(""),
    message: text("message").notNull().default(""),
    customJson: text("custom_json").notNull().default("{}"),
    source: text("source").notNull().default(""),
    utmSource: text("utm_source").notNull().default(""),
    utmMedium: text("utm_medium").notNull().default(""),
    utmCampaign: text("utm_campaign").notNull().default(""),
    referrer: text("referrer").notNull().default(""),
    pageUrl: text("page_url").notNull().default(""),
    status: text("status").notNull().default("new"),
    clientId: text("client_id"),
    jobId: text("job_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("leads_org").on(table.organizationId), index("leads_form").on(table.formId)],
);

export const jobReviewComments = sqliteTable(
  "job_review_comments",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    reviewId: text("review_id").notNull(),
    taskId: text("task_id"),
    taskName: text("task_name").notNull().default(""),
    comment: text("comment").notNull().default(""),
  },
  (table) => [index("job_review_comments_review").on(table.reviewId)],
);

export const adminAuditLog = sqliteTable(
  "admin_audit_log",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id"),
    actorEmail: text("actor_email").notNull().default(""),
    action: text("action").notNull(),
    targetType: text("target_type").notNull().default(""),
    targetId: text("target_id").notNull().default(""),
    targetLabel: text("target_label").notNull().default(""),
    reason: text("reason").notNull().default(""),
    beforeJson: text("before_json").notNull().default(""),
    afterJson: text("after_json").notNull().default(""),
    ip: text("ip").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("admin_audit_created").on(table.createdAt), index("admin_audit_target").on(table.targetType, table.targetId)],
);

export const planCatalog = sqliteTable("plan_catalog", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("app"),
  sortOrder: integer("sort_order").notNull().default(0),
  priceGbpCents: integer("price_gbp_cents").notNull().default(0),
  priceUsdCents: integer("price_usd_cents").notNull().default(0),
  extraSeatGbpCents: integer("extra_seat_gbp_cents").notNull().default(0),
  extraSeatUsdCents: integer("extra_seat_usd_cents").notNull().default(0),
  foundingGbpCents: integer("founding_gbp_cents"),
  foundingUsdCents: integer("founding_usd_cents"),
  buyoutStartGbpCents: integer("buyout_start_gbp_cents"),
  includedPlanId: text("included_plan_id"),
  limitsJson: text("limits_json").notNull().default("{}"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  updatedAt: text("updated_at").notNull(),
});

export const orgPlatform = sqliteTable(
  "org_platform",
  {
    organizationId: text("organization_id").primaryKey(),
    status: text("status").notNull().default("active"),
    suspendedReason: text("suspended_reason").notNull().default(""),
    country: text("country").notNull().default(""),
    billingStatus: text("billing_status").notNull().default("trialing"),
    billingProvider: text("billing_provider").notNull().default("manual"),
    trialEndsAt: text("trial_ends_at"),
    currentPeriodEnd: text("current_period_end"),
    mrrCents: integer("mrr_cents").notNull().default(0),
    currency: text("currency").notNull().default("GBP"),
    paddleSubscriptionId: text("paddle_subscription_id"),
    extraSeats: integer("extra_seats").notNull().default(0),
    signupSource: text("signup_source").notNull().default(""),
    lastActiveAt: text("last_active_at"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("org_platform_status").on(table.status), index("org_platform_billing").on(table.billingStatus)],
);

export const orgLimitOverrides = sqliteTable("org_limit_overrides", {
  organizationId: text("organization_id").primaryKey(),
  limitsJson: text("limits_json").notNull().default("{}"),
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by").notNull().default(""),
});

export const billingSubscriptions = sqliteTable(
  "billing_subscriptions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull().default(""),
    planId: text("plan_id").notNull().default(""),
    status: text("status").notNull().default("trialing"),
    mrrCents: integer("mrr_cents").notNull().default(0),
    currency: text("currency").notNull().default("GBP"),
    trialEndsAt: text("trial_ends_at"),
    currentPeriodEnd: text("current_period_end"),
    rawJson: text("raw_json").notNull().default(""),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("billing_subscriptions_org").on(table.organizationId),
    uniqueIndex("billing_subscriptions_ext").on(table.provider, table.externalId),
  ],
);

export const billingEvents = sqliteTable(
  "billing_events",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull().default(""),
    payloadJson: text("payload_json").notNull().default(""),
    processedAt: text("processed_at").notNull(),
  },
  (table) => [uniqueIndex("billing_events_provider_event").on(table.provider, table.eventId)],
);

export const retainerClients = sqliteTable(
  "retainer_clients",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id"),
    businessName: text("business_name").notNull(),
    contactName: text("contact_name").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    tier: text("tier").notNull().default("starter"),
    foundingRate: integer("founding_rate", { mode: "boolean" }).notNull().default(false),
    monthsSubscribed: integer("months_subscribed").notNull().default(0),
    startedAt: text("started_at"),
    status: text("status").notNull().default("lead"),
    pipelineStage: text("pipeline_stage").notNull().default("lead"),
    source: text("source").notNull().default(""),
    notes: text("notes").notNull().default(""),
    monthlyGbpCents: integer("monthly_gbp_cents").notNull().default(0),
    nextInvoiceAt: text("next_invoice_at"),
    paystackCustomerCode: text("paystack_customer_code").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("retainer_clients_stage").on(table.pipelineStage), index("retainer_clients_org").on(table.organizationId)],
);

export const retainerDeliverables = sqliteTable(
  "retainer_deliverables",
  {
    id: text("id").primaryKey(),
    retainerId: text("retainer_id").notNull(),
    monthKey: text("month_key").notNull(),
    label: text("label").notNull(),
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("retainer_deliverables_retainer").on(table.retainerId, table.monthKey)],
);

export const retainerInvoices = sqliteTable(
  "retainer_invoices",
  {
    id: text("id").primaryKey(),
    retainerId: text("retainer_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("GBP"),
    status: text("status").notNull().default("draft"),
    provider: text("provider").notNull().default("manual"),
    externalId: text("external_id").notNull().default(""),
    issuedAt: text("issued_at").notNull(),
    paidAt: text("paid_at"),
  },
  (table) => [index("retainer_invoices_retainer").on(table.retainerId)],
);

export const supportRequests = sqliteTable(
  "support_requests",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    userId: text("user_id").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("support_requests_org").on(table.organizationId), index("support_requests_status").on(table.status)],
);

export const featureFlags = sqliteTable("feature_flags", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  description: text("description").notNull().default(""),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  rolloutPercent: integer("rollout_percent").notNull().default(100),
  updatedAt: text("updated_at").notNull(),
});

export const featureFlagOverrides = sqliteTable(
  "feature_flag_overrides",
  {
    flagKey: text("flag_key").notNull(),
    organizationId: text("organization_id").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("feature_flag_overrides_pk").on(table.flagKey, table.organizationId)],
);

export const announcements = sqliteTable("announcements", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
  audience: text("audience").notNull().default("everyone"),
  planIdsJson: text("plan_ids_json").notNull().default("[]"),
  countriesJson: text("countries_json").notNull().default("[]"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  startsAt: text("starts_at"),
  endsAt: text("ends_at"),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull().default(""),
});

export const viewAsSessions = sqliteTable(
  "view_as_sessions",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").notNull(),
    organizationId: text("organization_id").notNull(),
    reason: text("reason").notNull(),
    consent: integer("consent", { mode: "boolean" }).notNull().default(false),
    startedAt: text("started_at").notNull(),
    endsAt: text("ends_at").notNull(),
    endedAt: text("ended_at"),
  },
  (table) => [index("view_as_sessions_actor").on(table.actorUserId)],
);

export const adminNotes = sqliteTable(
  "admin_notes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    body: text("body").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("admin_notes_org").on(table.organizationId)],
);

export const platformMetricsDaily = sqliteTable("platform_metrics_daily", {
  day: text("day").primaryKey(),
  requests: integer("requests").notNull().default(0),
  errors: integer("errors").notNull().default(0),
  sampled: integer("sampled").notNull().default(0),
  d1Reads: integer("d1_reads").notNull().default(0),
  d1Writes: integer("d1_writes").notNull().default(0),
  latencyMsSum: integer("latency_ms_sum").notNull().default(0),
  latencyCount: integer("latency_count").notNull().default(0),
});

export const deployEvents = sqliteTable("deploy_events", {
  id: text("id").primaryKey(),
  environment: text("environment").notNull(),
  version: text("version").notNull().default(""),
  notedAt: text("noted_at").notNull(),
});

