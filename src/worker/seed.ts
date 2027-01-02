import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { amountInWords, computeTotals } from "../shared/money";
import type { LineItem } from "../shared/types";
import {
  branding,
  clients,
  documents,
  jobAssignments,
  jobProofs,
  jobReviewComments,
  jobReviews,
  jobTasks,
  jobs,
  media,
  memberships,
  organizations,
  sequences,
  technicians,
  users,
} from "./db/schema";

export const DEMO_EMAIL = "demo@hemprod.co.ke";
export const DEMO_PASSWORD = "HemprodDemo!";
export const DEMO_ORG_ID = "org_hemprod";
export const DEMO_USER_ID = "usr_john_mains";
export const DEMO_MANAGER_EMAIL = "manager@hemprod.co.ke";
export const DEMO_TECH_EMAIL = "david@hemprod.co.ke";
export const DEMO_REPORT_TOKEN = "hemprod-gate-report-demo";
const DEMO_HASH =
  "pbkdf2$100000$c2l0ZWxlZGdlci1oZW1wcm9kLWRlbW8tc2FsdA==$nQuProV57njQpAefUoPr9ar/VQHslni3jAeVS7DlE/s=";

const invoiceItems: LineItem[] = [
  {
    id: "li_1",
    description: "Supply & Install 3-Phase Distribution Panel",
    qty: 1,
    unit: "No.",
    rateCents: 5_850_000,
  },
  {
    id: "li_2",
    description: "Cabling, Terminations & Earthing",
    qty: 1,
    unit: "Lot",
    rateCents: 2_700_000,
  },
  {
    id: "li_3",
    description: "Testing & Commissioning",
    qty: 1,
    unit: "Lot",
    rateCents: 1_500_000,
  },
];

type Db = DrizzleD1Database<Record<string, never>>;

export async function ensureHemprodSeed(db: Db): Promise<void> {
  const existing = await db.select().from(organizations).where(eq(organizations.id, DEMO_ORG_ID)).get();
  if (existing) {
    if (!existing.onboardingCompleted) {
      await db.update(organizations).set({ onboardingCompleted: true }).where(eq(organizations.id, DEMO_ORG_ID));
    }
    await ensureHemprodDocuments(db);
    await ensureHemprodTeam(db);
    const { ensureOrgPlatform } = await import("./limits");
    await ensureOrgPlatform(db, DEMO_ORG_ID);
    return;
  }

  const now = "2025-05-12T08:00:00.000Z";
  const totals = computeTotals(invoiceItems, true, 16, 0);

  await db.insert(organizations).values({
    id: DEMO_ORG_ID,
    name: "Hemprod Enterprises",
    slug: "hemprod",
    onboardingCompleted: true,
    plan: "team",
    seatLimit: 8,
    extraSeats: 0,
    createdAt: now,
  });

  await db.insert(users).values({
    id: DEMO_USER_ID,
    email: DEMO_EMAIL,
    phone: "+254 700 111 222",
    name: "John Mains",
    passwordHash: DEMO_HASH,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(memberships).values({
    id: "mem_hemprod_john",
    organizationId: DEMO_ORG_ID,
    userId: DEMO_USER_ID,
    role: "owner",
    createdAt: now,
  });

  await db.insert(branding).values({
    organizationId: DEMO_ORG_ID,
    companyName: "Hemprod Engineering Services",
    tagline: "Field engineering for industrial sites",
    address: "Nairobi, Kenya",
    phone: "+254 700 111 222",
    email: "info@hemprod.com",
    website: "www.hemprod.com",
    kraPin: "P051234567X",
    vatPercent: 16,
    currency: "KES",
    mpesaPaybill: "522522",
    mpesaTill: "",
    bankName: "Equity Bank Kenya",
    bankAccount: "0123456789012",
    bankBranch: "Upper Hill",
    primaryColor: "#141619",
    accentColor: "#D97706",
    defaultTemplate: "A",
    googleReviewUrl: "https://search.google.com/local/writereview?placeid=hemprod-demo",
    country: "KE",
    locale: "en-KE",
    timeZone: "Africa/Nairobi",
    taxRegistered: true,
    taxPricing: "exclusive",
    taxLabel: "VAT",
    taxRatesJson: JSON.stringify([
      { id: "vat-standard", label: "VAT 16%", percent: 16, kind: "standard" },
      { id: "vat-zero", label: "Zero-rated 0%", percent: 0, kind: "zero" },
      { id: "vat-exempt", label: "Exempt", percent: 0, kind: "exempt" },
    ]),
    businessIdsJson: JSON.stringify([{ id: "bid_hemprod_kra", kind: "kra_pin", label: "KRA PIN", value: "P051234567X" }]),
    paymentMethodsJson: JSON.stringify([
      {
        id: "pay_hemprod_mpesa",
        kind: "ke_mpesa_paybill",
        label: "M-Pesa Paybill",
        accountName: "HEMPROD",
        bankName: "",
        sortCode: "",
        accountNumber: "HEMPROD",
        routingNumber: "",
        bsb: "",
        paybill: "522522",
        till: "",
        branch: "",
        details: "",
      },
      {
        id: "pay_hemprod_bank",
        kind: "bank",
        label: "Equity Bank Kenya",
        accountName: "Hemprod Engineering Services",
        bankName: "Equity Bank Kenya",
        sortCode: "",
        accountNumber: "0123456789012",
        routingNumber: "",
        bsb: "",
        paybill: "",
        till: "",
        branch: "Upper Hill",
        details: "",
      },
    ]),
    paymentTermsDays: 14,
    paymentTerms: "Payment due within 14 days of the invoice date.",
    latePaymentWording: "",
  });

  await db.insert(clients).values([
    {
      id: "cli_buildright",
      organizationId: DEMO_ORG_ID,
      companyName: "BuildRight Contractors Ltd.",
      contactPerson: "Amina Wanjiku",
      phone: "+254 700 123 456",
      email: "info@buildright.co.ke",
      address: "Nairobi, Kenya",
      kraPin: "KE VAT 123456789",
      notes: "Repeat industrial client. Prefers tax invoices with KRA PIN on the face.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "cli_savannah",
      organizationId: DEMO_ORG_ID,
      companyName: "Savannah Heights Developers Ltd.",
      contactPerson: "Peter Kariuki",
      phone: "+254 722 440 118",
      email: "projects@savannahheights.co.ke",
      address: "Kilimani, Nairobi",
      kraPin: "P051998877A",
      notes: "Residential tower plant rooms and riser works.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "cli_lakeview",
      organizationId: DEMO_ORG_ID,
      companyName: "Lakeview Medical Centre",
      contactPerson: "Dr. Faith Njeri",
      phone: "+254 733 210 908",
      email: "facilities@lakeviewmedical.co.ke",
      address: "Kisumu Road, Nairobi",
      kraPin: "P051112233B",
      notes: "Hospital facilities. Requires completion certificates on handover.",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(technicians).values([
    {
      id: "tec_david",
      organizationId: DEMO_ORG_ID,
      name: "David Kiprono",
      trade: "Welder",
      phone: "+254 711 200 341",
      rateKes: 4500,
      rateUnit: "daily",
      availability: "on_site",
      notes: "Structural and pipe welding. Coded 6G.",
      email: "david@hemprod.co.ke",
      userId: "usr_david_kiprono",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tec_michael",
      organizationId: DEMO_ORG_ID,
      name: "Michael Otieno",
      trade: "Electrician",
      phone: "+254 722 881 450",
      rateKes: 5000,
      rateUnit: "daily",
      availability: "on_site",
      notes: "LV/MV terminations and distribution boards.",
      email: "michael@hemprod.co.ke",
      userId: "usr_michael_otieno",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tec_james",
      organizationId: DEMO_ORG_ID,
      name: "James Mwangi",
      trade: "Fabricator",
      phone: "+254 720 554 219",
      rateKes: 4200,
      rateUnit: "daily",
      availability: "available",
      notes: "Workshop fabrication and site fitting.",
      email: "james@hemprod.co.ke",
      userId: "usr_james_mwangi",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tec_peter",
      organizationId: DEMO_ORG_ID,
      name: "Peter Ochieng",
      trade: "Plumber",
      phone: "+254 701 334 672",
      rateKes: 3800,
      rateUnit: "daily",
      availability: "off_duty",
      notes: "Process water and medical gas support.",
      email: "",
      userId: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(jobs).values([
    {
      id: "job_042",
      organizationId: DEMO_ORG_ID,
      code: "JOB-042",
      title: "Installation of Power Distribution Panel",
      clientId: "cli_buildright",
      status: "in_progress",
      siteAddress: "BuildRight Yard, Industrial Area, Nairobi",
      siteNotes: "Client to provide safe access and shutdown window.",
      summary:
        "Supply and install 3-phase power distribution panel, cable terminations and earthing. Testing and commissioning included.",
      priority: "high",
      createdAt: "2025-05-12T08:00:00.000Z",
      updatedAt: "2025-05-14T08:00:00.000Z",
    },
    {
      id: "job_038",
      organizationId: DEMO_ORG_ID,
      code: "JOB-038",
      title: "Steel Staircase Fabrication & Install",
      clientId: "cli_savannah",
      status: "quoted",
      siteAddress: "Savannah Heights Tower B, Kilimani",
      siteNotes: "Night works preferred after 18:00.",
      summary: "Fabricate and install galvanised steel escape staircase with landing platforms.",
      priority: "normal",
      createdAt: "2025-05-04T08:00:00.000Z",
      updatedAt: "2025-05-08T08:00:00.000Z",
    },
    {
      id: "job_051",
      organizationId: DEMO_ORG_ID,
      code: "JOB-051",
      title: "Theatre Water Booster Replacement",
      clientId: "cli_lakeview",
      status: "completed",
      siteAddress: "Lakeview Medical Centre, plant room 2",
      siteNotes: "Infection-control briefing required before entry.",
      summary: "Replace failed booster pumps, recommission duty/standby set, and hand over to facilities.",
      priority: "high",
      createdAt: "2025-04-21T08:00:00.000Z",
      updatedAt: "2025-05-09T08:00:00.000Z",
    },
  ]);

  await db.insert(jobAssignments).values([
    {
      id: "asg_042_david",
      organizationId: DEMO_ORG_ID,
      jobId: "job_042",
      technicianId: "tec_david",
      createdAt: now,
    },
    {
      id: "asg_042_michael",
      organizationId: DEMO_ORG_ID,
      jobId: "job_042",
      technicianId: "tec_michael",
      createdAt: now,
    },
    {
      id: "asg_051_peter",
      organizationId: DEMO_ORG_ID,
      jobId: "job_051",
      technicianId: "tec_peter",
      createdAt: "2025-04-22T08:00:00.000Z",
    },
  ]);

  const quoteItems: LineItem[] = [
    {
      id: "q1",
      description: "Fabricate galvanised steel staircase, 3 flights",
      qty: 1,
      unit: "Lot",
      rateCents: 18_500_000,
    },
    {
      id: "q2",
      description: "Site installation, balustrade and landing plates",
      qty: 1,
      unit: "Lot",
      rateCents: 6_400_000,
    },
  ];
  const quoteTotals = computeTotals(quoteItems, true, 16, 0);

  await insertDocuments(db, [
    {
      id: "doc_inv_0108",
      organizationId: DEMO_ORG_ID,
      number: "INV-0108",
      type: "invoice",
      template: "A",
      status: "sent",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Tax Invoice — Power Distribution Panel",
      issueDate: "2025-05-14",
      dueDate: "2025-05-28",
      invoiceKind: "tax",
      vatEnabled: 1,
      vatPercent: 16,
      discountCents: 0,
      subtotalCents: totals.subtotalCents,
      vatCents: totals.vatCents,
      totalCents: totals.totalCents,
      amountInWords: amountInWords(totals.totalCents, "KES"),
      supplyDate: "2025-05-14",
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(totals.taxBreakdown ?? []),
      notes: "Thank you for your continued partnership.",
      terms: "Payment due within 14 days. M-Pesa Paybill 522522, account HEMPROD.",
      recipientName: "BuildRight Contractors Ltd.",
      recipientAddress: "Nairobi, Kenya",
      reference: "JOB-042 Installation of Power Distribution Panel",
      subject: "Tax Invoice INV-0108",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: JSON.stringify(invoiceItems),
      createdAt: "2025-05-14T09:00:00.000Z",
      updatedAt: "2025-05-14T09:00:00.000Z",
    },
    {
      id: "doc_quo_0044",
      organizationId: DEMO_ORG_ID,
      number: "QUO-0044",
      type: "quotation",
      template: "B",
      status: "sent",
      jobId: "job_038",
      clientId: "cli_savannah",
      title: "Quotation — Steel Staircase",
      issueDate: "2025-05-08",
      validityDate: "2025-06-07",
      vatEnabled: 1,
      vatPercent: 16,
      discountCents: 0,
      subtotalCents: quoteTotals.subtotalCents,
      vatCents: quoteTotals.vatCents,
      totalCents: quoteTotals.totalCents,
      amountInWords: amountInWords(quoteTotals.totalCents, "KES"),
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(quoteTotals.taxBreakdown ?? []),
      notes: "Price held for 30 days. Galvanising included.",
      terms: "50% mobilisation, 50% on practical completion. Validity 30 days.",
      recipientName: "Savannah Heights Developers Ltd.",
      recipientAddress: "Kilimani, Nairobi",
      reference: "JOB-038",
      subject: "Quotation for steel escape staircase",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: JSON.stringify(quoteItems),
      createdAt: "2025-05-08T09:00:00.000Z",
      updatedAt: "2025-05-08T09:00:00.000Z",
    },
    {
      id: "doc_ltr_0003",
      organizationId: DEMO_ORG_ID,
      number: "LTR-0003",
      type: "letterhead",
      template: "A",
      status: "sent",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Shutdown window confirmation",
      issueDate: "2025-05-13",
      vatEnabled: 0,
      vatPercent: 16,
      body: "We write to confirm the agreed shutdown window for installation of the 3-phase power distribution panel at your Industrial Area yard.\n\nOur crew will isolate the incoming feeder at 07:30, complete terminations and earthing by 15:00, and restore supply after insulation resistance tests. Kindly keep the plant room clear and provide a responsible officer on site.\n\nPlease contact the undersigned if the window needs to move.",
      recipientName: "The Managing Director\nBuildRight Contractors Ltd.",
      recipientAddress: "Nairobi, Kenya",
      reference: "JOB-042 / LTR-0003",
      subject: "Confirmation of shutdown window — 15 May 2025",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: "[]",
      createdAt: "2025-05-13T09:00:00.000Z",
      updatedAt: "2025-05-13T09:00:00.000Z",
    },
    {
      id: "doc_jc_0042",
      organizationId: DEMO_ORG_ID,
      number: "JC-0042",
      type: "job_card",
      template: "C",
      status: "approved",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Job Card — JOB-042",
      issueDate: "2025-05-12",
      vatEnabled: 0,
      vatPercent: 16,
      notes: "Materials: 3-phase panel, 50mm² XLPE, earth bar, glands, lugs.",
      terms: "Technician and supervisor to sign before leaving site.",
      recipientName: "BuildRight Contractors Ltd.",
      recipientAddress: "BuildRight Yard, Industrial Area, Nairobi",
      reference: "JOB-042",
      subject: "Field dispatch — power distribution panel",
      workCompleted: "Panel set, cables pulled, terminations in progress.",
      technicianLead: "Michael Otieno",
      signatoryName: "John Mains",
      signatoryTitle: "Supervisor",
      lineItems: JSON.stringify([
        { id: "m1", description: "3-phase distribution panel", qty: 1, unit: "No.", rateCents: 0 },
        { id: "m2", description: "XLPE cable 50mm²", qty: 40, unit: "m", rateCents: 0 },
        { id: "m3", description: "Earth bar and bonding kit", qty: 1, unit: "Lot", rateCents: 0 },
      ]),
      createdAt: "2025-05-12T09:00:00.000Z",
      updatedAt: "2025-05-12T09:00:00.000Z",
    },
    {
      id: "doc_cmp_0012",
      organizationId: DEMO_ORG_ID,
      number: "CMP-0012",
      type: "certificate",
      template: "B",
      status: "approved",
      jobId: "job_051",
      clientId: "cli_lakeview",
      title: "Completion Certificate — JOB-051",
      issueDate: "2025-05-09",
      vatEnabled: 0,
      vatPercent: 16,
      notes: "Duty and standby pumps commissioned. Residual defects: none.",
      recipientName: "Lakeview Medical Centre",
      recipientAddress: "Kisumu Road, Nairobi",
      reference: "JOB-051",
      subject: "Handover of theatre water booster replacement",
      workCompleted:
        "Removed failed booster set, installed replacement duty/standby pumps, flushed lines, and commissioned automatic changeover.",
      technicianLead: "Peter Ochieng",
      clientRepresentative: "Dr. Faith Njeri",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: "[]",
      createdAt: "2025-05-09T09:00:00.000Z",
      updatedAt: "2025-05-09T09:00:00.000Z",
    },
  ]);

  await db.insert(sequences).values([
    { organizationId: DEMO_ORG_ID, kind: "job", nextNumber: 52 },
    { organizationId: DEMO_ORG_ID, kind: "invoice", nextNumber: 109 },
    { organizationId: DEMO_ORG_ID, kind: "quotation", nextNumber: 45 },
    { organizationId: DEMO_ORG_ID, kind: "letterhead", nextNumber: 4 },
    { organizationId: DEMO_ORG_ID, kind: "job_card", nextNumber: 43 },
    { organizationId: DEMO_ORG_ID, kind: "certificate", nextNumber: 13 },
  ]);

  await ensureHemprodTeam(db);
  const { ensureOrgPlatform } = await import("./limits");
  await ensureOrgPlatform(db, DEMO_ORG_ID);
}

async function insertDocuments(db: Db, rows: Array<typeof documents.$inferInsert>) {
  for (const row of rows) {
    const existing = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, row.id)).get();
    if (!existing) await db.insert(documents).values(row);
  }
}

async function ensureHemprodDocuments(db: Db) {
  const invoice = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, "doc_cmp_0012")).get();
  if (invoice) return;
  const totals = computeTotals(invoiceItems, true, 16, 0);
  const quoteItems: LineItem[] = [
    { id: "q1", description: "Fabricate galvanised steel staircase, 3 flights", qty: 1, unit: "Lot", rateCents: 18_500_000 },
    { id: "q2", description: "Site installation, balustrade and landing plates", qty: 1, unit: "Lot", rateCents: 6_400_000 },
  ];
  const quoteTotals = computeTotals(quoteItems, true, 16, 0);
  await insertDocuments(db, [
    {
      id: "doc_inv_0108",
      organizationId: DEMO_ORG_ID,
      number: "INV-0108",
      type: "invoice",
      template: "A",
      status: "sent",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Tax Invoice — Power Distribution Panel",
      issueDate: "2025-05-14",
      dueDate: "2025-05-28",
      invoiceKind: "tax",
      vatEnabled: 1,
      vatPercent: 16,
      discountCents: 0,
      subtotalCents: totals.subtotalCents,
      vatCents: totals.vatCents,
      totalCents: totals.totalCents,
      amountInWords: amountInWords(totals.totalCents, "KES"),
      supplyDate: "2025-05-14",
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(totals.taxBreakdown ?? []),
      notes: "Thank you for your continued partnership.",
      terms: "Payment due within 14 days. M-Pesa Paybill 522522, account HEMPROD.",
      recipientName: "BuildRight Contractors Ltd.",
      recipientAddress: "Nairobi, Kenya",
      reference: "JOB-042 Installation of Power Distribution Panel",
      subject: "Tax Invoice INV-0108",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: JSON.stringify(invoiceItems),
      createdAt: "2025-05-14T09:00:00.000Z",
      updatedAt: "2025-05-14T09:00:00.000Z",
    },
    {
      id: "doc_quo_0044",
      organizationId: DEMO_ORG_ID,
      number: "QUO-0044",
      type: "quotation",
      template: "B",
      status: "sent",
      jobId: "job_038",
      clientId: "cli_savannah",
      title: "Quotation — Steel Staircase",
      issueDate: "2025-05-08",
      validityDate: "2025-06-07",
      vatEnabled: 1,
      vatPercent: 16,
      subtotalCents: quoteTotals.subtotalCents,
      vatCents: quoteTotals.vatCents,
      totalCents: quoteTotals.totalCents,
      amountInWords: amountInWords(quoteTotals.totalCents, "KES"),
      taxPricing: "exclusive",
      taxBreakdownJson: JSON.stringify(quoteTotals.taxBreakdown ?? []),
      notes: "Price held for 30 days. Galvanising included.",
      terms: "50% mobilisation, 50% on practical completion. Validity 30 days.",
      recipientName: "Savannah Heights Developers Ltd.",
      recipientAddress: "Kilimani, Nairobi",
      reference: "JOB-038",
      subject: "Quotation for steel escape staircase",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: JSON.stringify(quoteItems),
      createdAt: "2025-05-08T09:00:00.000Z",
      updatedAt: "2025-05-08T09:00:00.000Z",
    },
    {
      id: "doc_ltr_0003",
      organizationId: DEMO_ORG_ID,
      number: "LTR-0003",
      type: "letterhead",
      template: "A",
      status: "sent",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Shutdown window confirmation",
      issueDate: "2025-05-13",
      vatEnabled: 0,
      vatPercent: 16,
      body: "We write to confirm the agreed shutdown window for installation of the 3-phase power distribution panel at your Industrial Area yard.",
      recipientName: "The Managing Director\nBuildRight Contractors Ltd.",
      recipientAddress: "Nairobi, Kenya",
      reference: "JOB-042 / LTR-0003",
      subject: "Confirmation of shutdown window — 15 May 2025",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: "[]",
      createdAt: "2025-05-13T09:00:00.000Z",
      updatedAt: "2025-05-13T09:00:00.000Z",
    },
    {
      id: "doc_jc_0042",
      organizationId: DEMO_ORG_ID,
      number: "JC-0042",
      type: "job_card",
      template: "C",
      status: "approved",
      jobId: "job_042",
      clientId: "cli_buildright",
      title: "Job Card — JOB-042",
      issueDate: "2025-05-12",
      vatEnabled: 0,
      vatPercent: 16,
      notes: "Materials: 3-phase panel, 50mm² XLPE, earth bar, glands, lugs.",
      recipientName: "BuildRight Contractors Ltd.",
      recipientAddress: "BuildRight Yard, Industrial Area, Nairobi",
      reference: "JOB-042",
      technicianLead: "Michael Otieno",
      signatoryName: "John Mains",
      signatoryTitle: "Supervisor",
      lineItems: "[]",
      createdAt: "2025-05-12T09:00:00.000Z",
      updatedAt: "2025-05-12T09:00:00.000Z",
    },
    {
      id: "doc_cmp_0012",
      organizationId: DEMO_ORG_ID,
      number: "CMP-0012",
      type: "certificate",
      template: "B",
      status: "approved",
      jobId: "job_051",
      clientId: "cli_lakeview",
      title: "Completion Certificate — JOB-051",
      issueDate: "2025-05-09",
      vatEnabled: 0,
      vatPercent: 16,
      recipientName: "Lakeview Medical Centre",
      recipientAddress: "Kisumu Road, Nairobi",
      reference: "JOB-051",
      workCompleted: "Removed failed booster set, installed replacement duty/standby pumps, flushed lines, and commissioned automatic changeover.",
      technicianLead: "Peter Ochieng",
      clientRepresentative: "Dr. Faith Njeri",
      signatoryName: "John Mains",
      signatoryTitle: "Field Engineer",
      lineItems: "[]",
      createdAt: "2025-05-09T09:00:00.000Z",
      updatedAt: "2025-05-09T09:00:00.000Z",
    },
  ]);
  const seq = await db.select().from(sequences).where(eq(sequences.organizationId, DEMO_ORG_ID)).get();
  if (!seq) {
    await db.insert(sequences).values([
      { organizationId: DEMO_ORG_ID, kind: "job", nextNumber: 53 },
      { organizationId: DEMO_ORG_ID, kind: "invoice", nextNumber: 109 },
      { organizationId: DEMO_ORG_ID, kind: "quotation", nextNumber: 45 },
      { organizationId: DEMO_ORG_ID, kind: "letterhead", nextNumber: 4 },
      { organizationId: DEMO_ORG_ID, kind: "job_card", nextNumber: 43 },
      { organizationId: DEMO_ORG_ID, kind: "certificate", nextNumber: 13 },
    ]);
  }
}

async function insertIgnoreUser(
  db: Db,
  row: { id: string; email: string; phone: string; name: string; createdAt: string },
) {
  const existing = await db.select().from(users).where(eq(users.id, row.id)).get();
  if (existing) return;
  const emailTaken = await db.select().from(users).where(eq(users.email, row.email)).get();
  if (emailTaken) return;
  await db.insert(users).values({ ...row, passwordHash: DEMO_HASH, emailVerified: true, updatedAt: row.createdAt });
}

export async function ensureHemprodTeam(db: Db): Promise<void> {
  const org = await db.select().from(organizations).where(eq(organizations.id, DEMO_ORG_ID)).get();
  if (!org) return;
  await db
    .update(organizations)
    .set({ plan: "team", seatLimit: Math.max(org.seatLimit ?? 5, 8), onboardingCompleted: true })
    .where(eq(organizations.id, DEMO_ORG_ID));

  const brand = await db.select().from(branding).where(eq(branding.organizationId, DEMO_ORG_ID)).get();
  if (brand && !brand.googleReviewUrl) {
    await db
      .update(branding)
      .set({ googleReviewUrl: "https://search.google.com/local/writereview?placeid=hemprod-demo" })
      .where(eq(branding.organizationId, DEMO_ORG_ID));
  }
  if (brand && (!brand.country || brand.country === "GB") && brand.currency === "KES") {
    await db
      .update(branding)
      .set({
        country: "KE",
        locale: "en-KE",
        timeZone: "Africa/Nairobi",
        taxRegistered: true,
        taxLabel: "VAT",
        paymentTermsDays: 14,
      })
      .where(eq(branding.organizationId, DEMO_ORG_ID));
  }

  const now = "2026-12-20T08:00:00.000Z";
  await insertIgnoreUser(db, {
    id: "usr_grace_wambui",
    email: DEMO_MANAGER_EMAIL,
    phone: "+254 722 100 200",
    name: "Grace Wambui",
    createdAt: now,
  });
  await insertIgnoreUser(db, {
    id: "usr_david_kiprono",
    email: DEMO_TECH_EMAIL,
    phone: "+254 711 200 341",
    name: "David Kiprono",
    createdAt: now,
  });
  await insertIgnoreUser(db, {
    id: "usr_michael_otieno",
    email: "michael@hemprod.co.ke",
    phone: "+254 722 881 450",
    name: "Michael Otieno",
    createdAt: now,
  });
  await insertIgnoreUser(db, {
    id: "usr_james_mwangi",
    email: "james@hemprod.co.ke",
    phone: "+254 720 554 219",
    name: "James Mwangi",
    createdAt: now,
  });

  const memberSeeds = [
    { id: "mem_hemprod_grace", userId: "usr_grace_wambui", role: "manager", technicianId: null as string | null },
    { id: "mem_hemprod_david", userId: "usr_david_kiprono", role: "technician", technicianId: "tec_david" },
    { id: "mem_hemprod_michael", userId: "usr_michael_otieno", role: "technician", technicianId: "tec_michael" },
    { id: "mem_hemprod_james", userId: "usr_james_mwangi", role: "technician", technicianId: "tec_james" },
  ];
  for (const member of memberSeeds) {
    const existing = await db.select().from(memberships).where(eq(memberships.id, member.id)).get();
    if (!existing) {
      await db.insert(memberships).values({
        id: member.id,
        organizationId: DEMO_ORG_ID,
        userId: member.userId,
        role: member.role,
        technicianId: member.technicianId,
        createdAt: now,
      });
    }
  }

  const techLinks = [
    { id: "tec_david", userId: "usr_david_kiprono", email: DEMO_TECH_EMAIL },
    { id: "tec_michael", userId: "usr_michael_otieno", email: "michael@hemprod.co.ke" },
    { id: "tec_james", userId: "usr_james_mwangi", email: "james@hemprod.co.ke" },
  ];
  for (const link of techLinks) {
    await db
      .update(technicians)
      .set({ userId: link.userId, email: link.email })
      .where(eq(technicians.id, link.id));
  }

  const client = await db.select().from(clients).where(eq(clients.id, "cli_greenview")).get();
  if (!client) {
    await db.insert(clients).values({
      id: "cli_greenview",
      organizationId: DEMO_ORG_ID,
      companyName: "Greenview Residence",
      contactPerson: "Hannah Njeri",
      phone: "+254 733 808 120",
      email: "hannah@greenview.example",
      address: "Lavington, Nairobi",
      kraPin: "",
      notes: "Residential gate and perimeter works.",
      createdAt: now,
      updatedAt: now,
    });
  }

  const gateJob = await db.select().from(jobs).where(eq(jobs.id, "job_047")).get();
  if (!gateJob) {
    await db.insert(jobs).values({
      id: "job_047",
      organizationId: DEMO_ORG_ID,
      code: "JOB-047",
      title: "Gate repair",
      clientId: "cli_greenview",
      status: "completed",
      siteAddress: "Lavington, Nairobi",
      siteNotes: "Resident will open the side gate for access.",
      summary: "Repair the entrance gate hinges, reinforce the frame and confirm smooth operation.",
      priority: "normal",
      createdAt: "2026-12-28T08:00:00.000Z",
      updatedAt: "2026-12-31T16:00:00.000Z",
    });
  }

  const assignment = await db.select().from(jobAssignments).where(eq(jobAssignments.id, "asg_047_david")).get();
  if (!assignment) {
    await db.insert(jobAssignments).values({
      id: "asg_047_david",
      organizationId: DEMO_ORG_ID,
      jobId: "job_047",
      technicianId: "tec_david",
      createdAt: now,
    });
  }

  const openJob = await db.select().from(jobs).where(eq(jobs.id, "job_052")).get();
  if (!openJob) {
    await db.insert(jobs).values({
      id: "job_052",
      organizationId: DEMO_ORG_ID,
      code: "JOB-052",
      title: "AC unit servicing",
      clientId: "cli_savannah",
      status: "in_progress",
      siteAddress: "Westlands, Nairobi",
      siteNotes: "Access via the plant room. Notify facilities on arrival.",
      summary: "Service the office AC units, clean filters and confirm cooling.",
      priority: "normal",
      createdAt: "2026-12-30T08:00:00.000Z",
      updatedAt: "2026-12-31T08:00:00.000Z",
    });
    await db.insert(jobAssignments).values({
      id: "asg_052_david",
      organizationId: DEMO_ORG_ID,
      jobId: "job_052",
      technicianId: "tec_david",
      createdAt: now,
    });
    await db.insert(jobTasks).values([
      {
        id: "tsk_052_1",
        organizationId: DEMO_ORG_ID,
        jobId: "job_052",
        name: "Inspect filters and coils",
        done: false,
        workDone: "[]",
        notes: "",
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "tsk_052_2",
        organizationId: DEMO_ORG_ID,
        jobId: "job_052",
        name: "Service outdoor units",
        done: false,
        workDone: "[]",
        notes: "",
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(jobProofs).values({
      jobId: "job_052",
      organizationId: DEMO_ORG_ID,
      status: "draft",
      workNotes: "",
      safetyAreaSafe: false,
      safetyToolsAccounted: false,
      updatedAt: now,
    });
  }

  const before = await db.select().from(media).where(eq(media.id, "media_047_before")).get();
  if (!before) {
    await db.insert(media).values([
      {
        id: "media_047_before",
        organizationId: DEMO_ORG_ID,
        jobId: "job_047",
        kind: "image",
        storageKey: "demo/gate-before.jpg",
        mimeType: "image/jpeg",
        bytes: 44754,
        taskId: "tsk_047_1",
        slot: "before",
        createdAt: "2026-12-31T09:00:00.000Z",
        createdBy: "usr_david_kiprono",
      },
      {
        id: "media_047_after",
        organizationId: DEMO_ORG_ID,
        jobId: "job_047",
        kind: "image",
        storageKey: "demo/gate-after.jpg",
        mimeType: "image/jpeg",
        bytes: 38757,
        taskId: "tsk_047_1",
        slot: "after",
        createdAt: "2026-12-31T15:00:00.000Z",
        createdBy: "usr_david_kiprono",
      },
    ]);
  }

  const task = await db.select().from(jobTasks).where(eq(jobTasks.id, "tsk_047_1")).get();
  if (!task) {
    await db.insert(jobTasks).values({
      id: "tsk_047_1",
      organizationId: DEMO_ORG_ID,
      jobId: "job_047",
      name: "Gate repair and reinforcement",
      done: true,
      workDone: JSON.stringify(["Repaired damaged hinges", "Reinforced the gate frame", "Tested operation"]),
      notes: "",
      sortOrder: 0,
      beforeMediaId: "media_047_before",
      afterMediaId: "media_047_after",
      createdAt: "2026-12-31T09:00:00.000Z",
      updatedAt: "2026-12-31T15:30:00.000Z",
    });
  }

  const proof = await db.select().from(jobProofs).where(eq(jobProofs.jobId, "job_047")).get();
  if (!proof) {
    await db.insert(jobProofs).values({
      jobId: "job_047",
      organizationId: DEMO_ORG_ID,
      status: "approved",
      workNotes: "Hinges replaced, frame reinforced, gate tested and left operating smoothly.",
      safetyAreaSafe: true,
      safetyToolsAccounted: true,
      submittedAt: "2026-12-31T15:40:00.000Z",
      submittedBy: "usr_david_kiprono",
      approvedAt: "2026-12-31T16:00:00.000Z",
      approvedBy: "usr_grace_wambui",
      completedOn: "2026-12-31",
      reportToken: DEMO_REPORT_TOKEN,
      updatedAt: "2026-12-31T16:00:00.000Z",
    });
  }

  const review = await db.select().from(jobReviews).where(eq(jobReviews.id, "rev_047")).get();
  if (!review) {
    await db.insert(jobReviews).values({
      id: "rev_047",
      organizationId: DEMO_ORG_ID,
      jobId: "job_047",
      rating: 5,
      body: "The gate opens smoothly now and the crew left the entrance tidy. Thank you.",
      sentToGoogle: true,
      createdAt: "2026-12-31T18:10:00.000Z",
    });
    await db.insert(jobReviewComments).values({
      id: "rvc_047_1",
      organizationId: DEMO_ORG_ID,
      reviewId: "rev_047",
      taskId: "tsk_047_1",
      taskName: "Gate repair and reinforcement",
      comment: "Hinges look solid and the gate no longer scrapes.",
    });
  }

  const seq = await db
    .select()
    .from(sequences)
    .where(and(eq(sequences.organizationId, DEMO_ORG_ID), eq(sequences.kind, "job")))
    .get();
  if (seq && seq.nextNumber < 53) {
    await db
      .update(sequences)
      .set({ nextNumber: 53 })
      .where(and(eq(sequences.organizationId, DEMO_ORG_ID), eq(sequences.kind, "job")));
  }
}
