import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { hashPassword } from "better-auth/crypto";
import { amountInWords, computeTotals } from "../shared/money";
import type { LineItem } from "../shared/types";
import { accounts, branding, clients, documents, jobs, memberships, organizations, sequences, technicians, users } from "./db/schema";

export const LEEDS_DEMO_EMAIL = "demo@northlineclean.co.uk";
export const LEEDS_DEMO_PASSWORD = "LeedsDemo!";
export const LEEDS_ORG_ID = "org_northline";
export const LEEDS_USER_ID = "usr_northline_owner";

type Db = DrizzleD1Database<Record<string, never>>;

const invoiceItems: LineItem[] = [
  { id: "nl_1", description: "Weekly office clean — Wellington Street", qty: 4, unit: "visit", rateCents: 18500, taxPercent: 20, taxKind: "standard", taxLabel: "VAT 20%" },
  { id: "nl_2", description: "Washroom consumables", qty: 1, unit: "lot", rateCents: 6400, taxPercent: 20, taxKind: "standard", taxLabel: "VAT 20%" },
  { id: "nl_3", description: "Window clean, ground floor frontage", qty: 1, unit: "visit", rateCents: 9500, taxPercent: 20, taxKind: "standard", taxLabel: "VAT 20%" },
];

const quoteItems: LineItem[] = [
  { id: "nq_1", description: "Deep clean after fit-out, 3 floors", qty: 1, unit: "lot", rateCents: 240000, taxPercent: 20, taxKind: "standard", taxLabel: "VAT 20%" },
  { id: "nq_2", description: "Carpet extraction, meeting rooms", qty: 6, unit: "room", rateCents: 7500, taxPercent: 20, taxKind: "standard", taxLabel: "VAT 20%" },
];

export async function ensureLeedsSeed(db: Db): Promise<void> {
  const existing = await db.select().from(organizations).where(eq(organizations.id, LEEDS_ORG_ID)).get();
  if (existing) {
    if (!existing.onboardingCompleted) {
      await db.update(organizations).set({ onboardingCompleted: true }).where(eq(organizations.id, LEEDS_ORG_ID));
    }
    const { ensureOrgPlatform } = await import("./limits");
    await ensureOrgPlatform(db, LEEDS_ORG_ID);
    return;
  }

  const now = "2026-11-03T09:00:00.000Z";
  const passwordHash = await hashPassword(LEEDS_DEMO_PASSWORD);
  const totals = computeTotals(invoiceItems, true, 20, 0, "exclusive");
  const quoteTotals = computeTotals(quoteItems, true, 20, 0, "exclusive");

  await db.insert(organizations).values({
    id: LEEDS_ORG_ID,
    name: "Northline Commercial Cleaning",
    slug: "northline-leeds",
    onboardingCompleted: true,
    plan: "team",
    seatLimit: 8,
    extraSeats: 0,
    createdAt: now,
  });

  await db.insert(users).values({
    id: LEEDS_USER_ID,
    email: LEEDS_DEMO_EMAIL,
    phone: "+44 113 496 0101",
    name: "Hannah Briggs",
    passwordHash,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(accounts).values({
    id: "acc_usr_northline_owner",
    accountId: LEEDS_USER_ID,
    providerId: "credential",
    userId: LEEDS_USER_ID,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(memberships).values({
    id: "mem_northline_hannah",
    organizationId: LEEDS_ORG_ID,
    userId: LEEDS_USER_ID,
    role: "owner",
    createdAt: now,
  });

  await db.insert(branding).values({
    organizationId: LEEDS_ORG_ID,
    companyName: "Northline Commercial Cleaning",
    tagline: "Contract cleaning for Leeds offices and sites",
    address: "Unit 4, Holbeck Works, Leeds LS11 5QH",
    phone: "+44 113 496 0101",
    email: "hello@northlineclean.co.uk",
    website: "www.northlineclean.co.uk",
    kraPin: "",
    vatPercent: 20,
    currency: "GBP",
    mpesaPaybill: "",
    mpesaTill: "",
    bankName: "Yorkshire Bank",
    bankAccount: "12345678",
    bankBranch: "Leeds",
    primaryColor: "#1F3A5F",
    accentColor: "#C45C26",
    defaultTemplate: "A",
    googleReviewUrl: "",
    country: "GB",
    locale: "en-GB",
    timeZone: "Europe/London",
    taxRegistered: true,
    taxPricing: "exclusive",
    taxLabel: "VAT",
    taxRatesJson: JSON.stringify([
      { id: "vat-standard", label: "Standard 20%", percent: 20, kind: "standard" },
      { id: "vat-reduced", label: "Reduced 5%", percent: 5, kind: "reduced" },
      { id: "vat-zero", label: "Zero-rated 0%", percent: 0, kind: "zero" },
      { id: "vat-exempt", label: "Exempt", percent: 0, kind: "exempt" },
    ]),
    businessIdsJson: JSON.stringify([
      { id: "bid_nl_co", kind: "company_number", label: "Company number", value: "12884521" },
      { id: "bid_nl_vat", kind: "vat", label: "VAT number", value: "GB 412 7788 21" },
    ]),
    paymentMethodsJson: JSON.stringify([
      {
        id: "pay_nl_bank",
        kind: "uk_bank",
        label: "Bank transfer",
        accountName: "Northline Commercial Cleaning Ltd",
        bankName: "Yorkshire Bank",
        sortCode: "05-06-08",
        accountNumber: "12345678",
        routingNumber: "",
        bsb: "",
        paybill: "",
        till: "",
        branch: "Leeds",
        details: "",
      },
    ]),
    paymentTermsDays: 30,
    paymentTerms: "Payment due within 30 days of the invoice date.",
    latePaymentWording:
      "If this invoice is overdue, we may charge statutory interest and reasonable recovery costs on commercial debts. This wording is a starting point for your business to edit. It is not legal advice.",
  });

  await db.insert(clients).values([
    {
      id: "cli_wellington",
      organizationId: LEEDS_ORG_ID,
      companyName: "Wellington House Management",
      contactPerson: "Priya Shah",
      phone: "+44 113 496 2200",
      email: "facilities@wellingtonhouse.example",
      address: "Wellington Street, Leeds LS1 4AP",
      kraPin: "GB 221 3344 55",
      notes: "Office block. Prefers VAT invoices with supply date.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "cli_aire",
      organizationId: LEEDS_ORG_ID,
      companyName: "Aire Valley Clinics",
      contactPerson: "Owen Clarke",
      phone: "+44 113 496 3310",
      email: "estates@aireclinics.example",
      address: "Kirkstall Road, Leeds LS4 2AZ",
      kraPin: "",
      notes: "Clinical rooms cleaned out of hours.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "cli_calls",
      organizationId: LEEDS_ORG_ID,
      companyName: "Calls Wharf Studios",
      contactPerson: "Maya Trent",
      phone: "+44 7700 900123",
      email: "maya@callswharf.example",
      address: "The Calls, Leeds LS2 7EY",
      kraPin: "",
      notes: "Studio deep cleans after shoots.",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(technicians).values([
    {
      id: "tec_nl_sam",
      organizationId: LEEDS_ORG_ID,
      name: "Sam Okonkwo",
      trade: "Cleaning supervisor",
      phone: "+44 7700 900201",
      rateKes: 140,
      rateUnit: "daily",
      availability: "on_site",
      notes: "Leads the city-centre office round.",
      email: "",
      userId: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tec_nl_rita",
      organizationId: LEEDS_ORG_ID,
      name: "Rita Coleman",
      trade: "Cleaner",
      phone: "+44 7700 900202",
      rateKes: 120,
      rateUnit: "daily",
      availability: "available",
      notes: "Clinic and washroom specialist.",
      email: "",
      userId: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(jobs).values([
    {
      id: "job_nl_014",
      organizationId: LEEDS_ORG_ID,
      code: "JOB-014",
      title: "Weekly office clean — Wellington House",
      clientId: "cli_wellington",
      status: "in_progress",
      siteAddress: "Wellington Street, Leeds LS1 4AP",
      siteNotes: "Sign in at reception. Store cupboard on floor 2.",
      summary: "Four evening cleans covering desks, kitchens and washrooms.",
      priority: "normal",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "job_nl_018",
      organizationId: LEEDS_ORG_ID,
      code: "JOB-018",
      title: "Post fit-out deep clean",
      clientId: "cli_calls",
      status: "quoted",
      siteAddress: "The Calls, Leeds LS2 7EY",
      siteNotes: "Access after 18:00. Protect the resin floor.",
      summary: "Builders' clean after studio fit-out, including carpet extraction.",
      priority: "high",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  for (const row of [
    {
      id: "doc_nl_inv_0021",
      organizationId: LEEDS_ORG_ID,
      number: "INV-0021",
      type: "invoice",
      template: "A",
      status: "sent",
      jobId: "job_nl_014",
      clientId: "cli_wellington",
      title: "VAT Invoice — Wellington House weekly clean",
      issueDate: "2026-11-14",
      dueDate: "2026-12-14",
      invoiceKind: "tax",
      vatEnabled: 1,
      vatPercent: 20,
      discountCents: 0,
      subtotalCents: totals.subtotalCents,
      vatCents: totals.vatCents,
      totalCents: totals.totalCents,
      amountInWords: amountInWords(totals.totalCents, "GBP"),
      notes: "Thank you for the continued contract.",
      terms:
        "Payment due within 30 days of the invoice date.\n\nIf this invoice is overdue, we may charge statutory interest and reasonable recovery costs on commercial debts. This wording is a starting point for your business to edit. It is not legal advice.",
      recipientName: "Wellington House Management",
      recipientAddress: "Wellington Street, Leeds LS1 4AP",
      reference: "JOB-014",
      subject: "VAT Invoice INV-0021",
      signatoryName: "Hannah Briggs",
      signatoryTitle: "Operations Manager",
      lineItems: JSON.stringify(invoiceItems),
      supplyDate: "2026-11-14",
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(totals.taxBreakdown ?? []),
      createdAt: "2026-11-14T10:00:00.000Z",
      updatedAt: "2026-11-14T10:00:00.000Z",
    },
    {
      id: "doc_nl_quo_0009",
      organizationId: LEEDS_ORG_ID,
      number: "QUO-0009",
      type: "quotation",
      template: "B",
      status: "sent",
      jobId: "job_nl_018",
      clientId: "cli_calls",
      title: "Quotation — Calls Wharf deep clean",
      issueDate: "2026-11-10",
      validityDate: "2026-12-10",
      vatEnabled: 1,
      vatPercent: 20,
      discountCents: 0,
      subtotalCents: quoteTotals.subtotalCents,
      vatCents: quoteTotals.vatCents,
      totalCents: quoteTotals.totalCents,
      amountInWords: amountInWords(quoteTotals.totalCents, "GBP"),
      notes: "Price held for 30 days.",
      terms: "50% to book the crew, balance on completion. Validity 30 days.",
      recipientName: "Calls Wharf Studios",
      recipientAddress: "The Calls, Leeds LS2 7EY",
      reference: "JOB-018",
      subject: "Quotation for post fit-out clean",
      signatoryName: "Hannah Briggs",
      signatoryTitle: "Operations Manager",
      lineItems: JSON.stringify(quoteItems),
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(quoteTotals.taxBreakdown ?? []),
      createdAt: "2026-11-10T10:00:00.000Z",
      updatedAt: "2026-11-10T10:00:00.000Z",
    },
  ]) {
    await db.insert(documents).values(row);
  }

  await db.insert(sequences).values([
    { organizationId: LEEDS_ORG_ID, kind: "job", nextNumber: 19 },
    { organizationId: LEEDS_ORG_ID, kind: "invoice", nextNumber: 22 },
    { organizationId: LEEDS_ORG_ID, kind: "quotation", nextNumber: 10 },
    { organizationId: LEEDS_ORG_ID, kind: "letterhead", nextNumber: 1 },
    { organizationId: LEEDS_ORG_ID, kind: "job_card", nextNumber: 1 },
    { organizationId: LEEDS_ORG_ID, kind: "certificate", nextNumber: 1 },
  ]);
  const { ensureOrgPlatform } = await import("./limits");
  await ensureOrgPlatform(db, LEEDS_ORG_ID);
}
