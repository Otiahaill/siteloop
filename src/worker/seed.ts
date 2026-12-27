import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { amountInWords, computeTotals } from "../shared/money";
import type { LineItem } from "../shared/types";
import {
  branding,
  clients,
  documents,
  jobAssignments,
  jobs,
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
    return;
  }

  const now = "2025-05-12T08:00:00.000Z";
  const totals = computeTotals(invoiceItems, true, 16, 0);

  await db.insert(organizations).values({
    id: DEMO_ORG_ID,
    name: "Hemprod Enterprises",
    slug: "hemprod",
    onboardingCompleted: true,
    createdAt: now,
  });

  await db.insert(users).values({
    id: DEMO_USER_ID,
    email: DEMO_EMAIL,
    name: "John Mains",
    passwordHash: DEMO_HASH,
    createdAt: now,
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

  await db.insert(documents).values([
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
      amountInWords: amountInWords(totals.totalCents),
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
      amountInWords: amountInWords(quoteTotals.totalCents),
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
}
