# 05 — Kenya Data Protection Act & KRA eTIMS / OSCU

> Not legal advice. Confirm fees, thresholds and technical specs on the official ODPC and KRA sites before acting.

## Part A — Kenya Data Protection Act, 2019 (ODPC)

### Roles
- **Data Controller** for its own users' account data (names, emails, login records): SiteLedger / Hemprod Enterprises decides why and how it is processed.
- **Data Processor** for the business data each customer company stores (their clients, jobs, invoices, contacts): SiteLedger processes it on that company's instructions. The customer company is the Controller of that data.
- ODPC registers controllers and processors; a business acting as both registers for both roles.

### Registration
- Exempt from mandatory registration only if annual turnover/revenue is **below KES 5 million AND** the business has **fewer than 10 employees**, unless it operates in a sector ODPC lists as requiring registration regardless.
- Otherwise register: Micro and Small entities **KES 4,000**, renewal **KES 2,000 every 2 years** (larger categories pay more). Corporate and university clients may ask for the ODPC certificate.

### Cross-border transfers (ss. 48–50)
- Data is hosted on Cloudflare's global infrastructure (D1, R2, Workers). Allowed with appropriate safeguards:
  1. **Privacy Policy** states that data is stored on Cloudflare's encrypted infrastructure, which may be outside Kenya, and names the safeguards (Cloudflare DPA, encryption in transit and at rest).
  2. Each subscribing business accepts a short **Data Processing Agreement** at signup (click-to-accept, record timestamp + version).

### Data subject rights
- Access request: respond within **7 days**. Correction/deletion: within **14 days**.
- Build: **Export my data** (02 export) and **Delete account / Erase client** (soft-delete, then purge) in Settings. Customer companies can export or erase their own clients' data themselves; SiteLedger supports them as processor.

### Breach notification (s. 43)
- Controller notifies ODPC within **72 hours** of becoming aware of a breach; a processor notifies the controller within **48 hours**.
- Penalties: up to **KES 5 million or 1% of annual turnover**, whichever is lower.
- Preparedness: audit log (02), "Sign out all devices" (03), incident log template, contact email for privacy requests.

### Build checklist
- [ ] Public **Privacy Policy**, **Terms of Service**, **DPA** pages linked on the sign-in screen and in Settings.
- [ ] Click-to-accept Terms + DPA at signup, stored with version and timestamp.
- [ ] Export My Data and Delete Account buttons.
- [ ] Retention: Recently Deleted purges after 30 days; deleted accounts purged after a stated period.
- [ ] Privacy contact email; breach response checklist.
- [ ] Decide on ODPC registration once thresholds are crossed or clients require it.

## Part B — KRA eTIMS and direct OSCU, in plain English

### What eTIMS is
The **electronic Tax Invoice Management System** is KRA's system for recording sales invoices. A compliant tax invoice carries a KRA-issued control number and a QR code that anyone can scan to verify it on KRA. Buyers increasingly need eTIMS invoices to claim business expenses.

### OSCU vs VSCU
- **OSCU — Online Sales Control Unit**: KRA's cloud API for software that is **always online**, such as web apps and cloud POS. The app sends each invoice to KRA over the internet and gets the control number and QR data back. **This is the route for SiteLedger.**
- **VSCU — Virtual Sales Control Unit**: a software module installed locally (on a PC/server) that signs invoices even when offline and syncs later. Suited to desktop/offline tills, heavier to operate.

### Fields a compliant eTIMS tax invoice needs
- Seller name and **Seller KRA PIN** (already in `branding.kra_pin`).
- **Buyer KRA PIN** (for B2B; `clients.kra_pin` exists) and buyer name.
- Sequential **invoice number**, date and time.
- Line items: description, **item code / classification**, quantity, unit price, discount.
- Tax: VAT rate per item (16%, 8%, zero-rated, exempt), taxable amount, VAT amount, totals.
- **CUIN** — Control Unit Invoice Number (KRA control number), plus receipt signature / internal data.
- **Scannable QR code** linking to KRA's verification page.
- SCU ID / control unit serial where applicable.

### Stage 1 — KES 0, immediate (fields only)
- Add to `documents`: `buyer_kra_pin` (default from client), `etims_cuin`, `etims_qr_url` (or QR payload), `etims_signed_at`.
- Invoice and Receipt templates A–E: show Buyer KRA PIN, CUIN and a generated QR code (client-side QR library) when provided.
- Document builder: optional "eTIMS details" section where the user pastes the CUIN / QR link from eTIMS Lite (`*222*5#`) or the eTIMS portal.
- Works offline; no KRA integration needed.

### Stage 2 — fastest automatic signing via a KRA-approved integrator
- Connect to a certified third-party REST API integrator (e.g. **DigiTax**; others exist). Each customer business onboards its PIN with the integrator.
- Flow: user taps **Issue Tax Invoice** → Worker sends line items to the integrator → KRA signs (~1 second) → store CUIN, signature and QR data on the document → PDF prints them.
- Keep integrator keys as Worker secrets; put the integrator behind an adapter so it can be swapped for direct OSCU later. Check integrator pricing per invoice/month before committing.
- Offline: queue "issue" requests (01) and sign when back online; show "Pending KRA signature".

### Stage 3 — direct KRA OSCU integrator (no middleman fees)
1. Read KRA's **OSCU specification (v2.0)** from the eTIMS System-to-System Integration page: https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/etims-system-to-system-integration
2. Apply/register as a third-party integrator / OSCU user with KRA and get **sandbox** credentials.
3. Build the OSCU client in the Worker: device initialization, code lists, item registration, sales invoice submission, credit notes; store the communication keys securely.
4. Test all scenarios in the sandbox (invoices, credit notes, VAT categories, failures/retries, idempotency).
5. Submit for **vetting** on `etims.kra.go.ke`; fix findings.
6. Receive certification/approval, switch to production, onboard each customer PIN.
7. Result: SiteLedger signs invoices directly with KRA, no per-invoice middleman fees.

### GavaConnect
- KRA's GavaConnect APIs offer lookups such as **PIN validation** and **Tax Compliance Certificate (TCC) validation**. Use them to verify a client's KRA PIN when added and optionally show TCC status — useful for tender/university clients.

## Suggested order
1. Stage 1 fields + DPA/Privacy/Terms pages (small, alongside 02).
2. Stage 2 integrator when paying customers need automatic signing.
3. Stage 3 direct OSCU once volume justifies certification effort.
