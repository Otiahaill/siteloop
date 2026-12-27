-- Hemprod Enterprises demo seed. Safe to re-run.
INSERT OR IGNORE INTO organizations (id, name, slug, onboarding_completed, created_at)
VALUES ('org_hemprod', 'Hemprod Enterprises', 'hemprod', 1, '2025-05-12T08:00:00.000Z');

UPDATE organizations SET onboarding_completed = 1 WHERE id = 'org_hemprod';

INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at)
VALUES (
  'usr_john_mains',
  'demo@hemprod.co.ke',
  'John Mains',
  'pbkdf2$100000$c2l0ZWxlZGdlci1oZW1wcm9kLWRlbW8tc2FsdA==$nQuProV57njQpAefUoPr9ar/VQHslni3jAeVS7DlE/s=',
  '2025-05-12T08:00:00.000Z'
);

INSERT OR IGNORE INTO memberships (id, organization_id, user_id, role, created_at)
VALUES ('mem_hemprod_john', 'org_hemprod', 'usr_john_mains', 'owner', '2025-05-12T08:00:00.000Z');

INSERT OR IGNORE INTO branding (
  organization_id, company_name, tagline, address, phone, email, website, kra_pin,
  vat_percent, currency, mpesa_paybill, mpesa_till, bank_name, bank_account, bank_branch,
  primary_color, accent_color, default_template
) VALUES (
  'org_hemprod', 'Hemprod Engineering Services', 'Field engineering for industrial sites',
  'Nairobi, Kenya', '+254 700 111 222', 'info@hemprod.com', 'www.hemprod.com', 'P051234567X',
  16, 'KES', '522522', '', 'Equity Bank Kenya', '0123456789012', 'Upper Hill',
  '#141619', '#D97706', 'A'
);

INSERT OR IGNORE INTO clients (id, organization_id, company_name, contact_person, phone, email, address, kra_pin, notes, created_at, updated_at) VALUES
('cli_buildright', 'org_hemprod', 'BuildRight Contractors Ltd.', 'Amina Wanjiku', '+254 700 123 456', 'info@buildright.co.ke', 'Nairobi, Kenya', 'KE VAT 123456789', 'Repeat industrial client. Prefers tax invoices with KRA PIN on the face.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z'),
('cli_savannah', 'org_hemprod', 'Savannah Heights Developers Ltd.', 'Peter Kariuki', '+254 722 440 118', 'projects@savannahheights.co.ke', 'Kilimani, Nairobi', 'P051998877A', 'Residential tower plant rooms and riser works.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z'),
('cli_lakeview', 'org_hemprod', 'Lakeview Medical Centre', 'Dr. Faith Njeri', '+254 733 210 908', 'facilities@lakeviewmedical.co.ke', 'Kisumu Road, Nairobi', 'P051112233B', 'Hospital facilities. Requires completion certificates on handover.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z');

INSERT OR IGNORE INTO technicians (id, organization_id, name, trade, phone, rate_kes, rate_unit, availability, notes, created_at, updated_at) VALUES
('tec_david', 'org_hemprod', 'David Kiprono', 'Welder', '+254 711 200 341', 4500, 'daily', 'on_site', 'Structural and pipe welding. Coded 6G.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z'),
('tec_michael', 'org_hemprod', 'Michael Otieno', 'Electrician', '+254 722 881 450', 5000, 'daily', 'on_site', 'LV/MV terminations and distribution boards.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z'),
('tec_james', 'org_hemprod', 'James Mwangi', 'Fabricator', '+254 720 554 219', 4200, 'daily', 'available', 'Workshop fabrication and site fitting.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z'),
('tec_peter', 'org_hemprod', 'Peter Ochieng', 'Plumber', '+254 701 334 672', 3800, 'daily', 'off_duty', 'Process water and medical gas support.', '2025-05-12T08:00:00.000Z', '2025-05-12T08:00:00.000Z');

INSERT OR IGNORE INTO jobs (id, organization_id, code, title, client_id, status, site_address, site_notes, summary, priority, created_at, updated_at) VALUES
('job_042', 'org_hemprod', 'JOB-042', 'Installation of Power Distribution Panel', 'cli_buildright', 'in_progress', 'BuildRight Yard, Industrial Area, Nairobi', 'Client to provide safe access and shutdown window.', 'Supply and install 3-phase power distribution panel, cable terminations and earthing. Testing and commissioning included.', 'high', '2025-05-12T08:00:00.000Z', '2025-05-14T08:00:00.000Z'),
('job_038', 'org_hemprod', 'JOB-038', 'Steel Staircase Fabrication & Install', 'cli_savannah', 'quoted', 'Savannah Heights Tower B, Kilimani', 'Night works preferred after 18:00.', 'Fabricate and install galvanised steel escape staircase with landing platforms.', 'normal', '2025-05-04T08:00:00.000Z', '2025-05-08T08:00:00.000Z'),
('job_051', 'org_hemprod', 'JOB-051', 'Theatre Water Booster Replacement', 'cli_lakeview', 'completed', 'Lakeview Medical Centre, plant room 2', 'Infection-control briefing required before entry.', 'Replace failed booster pumps, recommission duty/standby set, and hand over to facilities.', 'high', '2025-04-21T08:00:00.000Z', '2025-05-09T08:00:00.000Z');

INSERT OR IGNORE INTO job_assignments (id, organization_id, job_id, technician_id, created_at) VALUES
('asg_042_david', 'org_hemprod', 'job_042', 'tec_david', '2025-05-12T08:00:00.000Z'),
('asg_042_michael', 'org_hemprod', 'job_042', 'tec_michael', '2025-05-12T08:00:00.000Z'),
('asg_051_peter', 'org_hemprod', 'job_051', 'tec_peter', '2025-04-22T08:00:00.000Z');

INSERT OR IGNORE INTO documents (
  id, organization_id, number, type, template, status, job_id, client_id, title, issue_date, due_date, validity_date,
  invoice_kind, vat_enabled, vat_percent, discount_cents, subtotal_cents, vat_cents, total_cents, amount_in_words,
  notes, terms, body, recipient_name, recipient_address, reference, subject, signatory_name, signatory_title,
  work_completed, technician_lead, client_representative, line_items, created_at, updated_at
) VALUES
(
  'doc_inv_0108', 'org_hemprod', 'INV-0108', 'invoice', 'A', 'sent', 'job_042', 'cli_buildright',
  'Tax Invoice — Power Distribution Panel', '2025-05-14', '2025-05-28', NULL, 'tax', 1, 16, 0, 10050000, 1608000, 11658000,
  'One Hundred Sixteen Thousand Five Hundred Eighty Kenya Shillings Only',
  'Thank you for your continued partnership.',
  'Payment due within 14 days. M-Pesa Paybill 522522, account HEMPROD.',
  '', 'BuildRight Contractors Ltd.', 'Nairobi, Kenya',
  'JOB-042 Installation of Power Distribution Panel', 'Tax Invoice INV-0108',
  'John Mains', 'Field Engineer', '', '', '',
  '[{"id":"li_1","description":"Supply & Install 3-Phase Distribution Panel","qty":1,"unit":"No.","rateCents":5850000},{"id":"li_2","description":"Cabling, Terminations & Earthing","qty":1,"unit":"Lot","rateCents":2700000},{"id":"li_3","description":"Testing & Commissioning","qty":1,"unit":"Lot","rateCents":1500000}]',
  '2025-05-14T09:00:00.000Z', '2025-05-14T09:00:00.000Z'
),
(
  'doc_quo_0044', 'org_hemprod', 'QUO-0044', 'quotation', 'B', 'sent', 'job_038', 'cli_savannah',
  'Quotation — Steel Staircase', '2025-05-08', NULL, '2025-06-07', NULL, 1, 16, 0, 24900000, 3984000, 28884000,
  'Two Hundred Eighty Eight Thousand Eight Hundred Forty Kenya Shillings Only',
  'Price held for 30 days. Galvanising included.',
  '50% mobilisation, 50% on practical completion. Validity 30 days.',
  '', 'Savannah Heights Developers Ltd.', 'Kilimani, Nairobi',
  'JOB-038', 'Quotation for steel escape staircase',
  'John Mains', 'Field Engineer', '', '', '',
  '[{"id":"q1","description":"Fabricate galvanised steel staircase, 3 flights","qty":1,"unit":"Lot","rateCents":18500000},{"id":"q2","description":"Site installation, balustrade and landing plates","qty":1,"unit":"Lot","rateCents":6400000}]',
  '2025-05-08T09:00:00.000Z', '2025-05-08T09:00:00.000Z'
),
(
  'doc_ltr_0003', 'org_hemprod', 'LTR-0003', 'letterhead', 'A', 'sent', 'job_042', 'cli_buildright',
  'Shutdown window confirmation', '2025-05-13', NULL, NULL, NULL, 0, 16, 0, 0, 0, 0, '',
  '', '',
  'We write to confirm the agreed shutdown window for installation of the 3-phase power distribution panel at your Industrial Area yard.

Our crew will isolate the incoming feeder at 07:30, complete terminations and earthing by 15:00, and restore supply after insulation resistance tests. Kindly keep the plant room clear and provide a responsible officer on site.

Please contact the undersigned if the window needs to move.',
  'The Managing Director
BuildRight Contractors Ltd.', 'Nairobi, Kenya',
  'JOB-042 / LTR-0003', 'Confirmation of shutdown window — 15 May 2025',
  'John Mains', 'Field Engineer', '', '', '', '[]',
  '2025-05-13T09:00:00.000Z', '2025-05-13T09:00:00.000Z'
),
(
  'doc_jc_0042', 'org_hemprod', 'JC-0042', 'job_card', 'C', 'approved', 'job_042', 'cli_buildright',
  'Job Card — JOB-042', '2025-05-12', NULL, NULL, NULL, 0, 16, 0, 0, 0, 0, '',
  'Materials: 3-phase panel, 50mm² XLPE, earth bar, glands, lugs.',
  'Technician and supervisor to sign before leaving site.',
  '', 'BuildRight Contractors Ltd.', 'BuildRight Yard, Industrial Area, Nairobi',
  'JOB-042', 'Field dispatch — power distribution panel',
  'John Mains', 'Supervisor', 'Panel set, cables pulled, terminations in progress.', 'Michael Otieno', '',
  '[{"id":"m1","description":"3-phase distribution panel","qty":1,"unit":"No.","rateCents":0},{"id":"m2","description":"XLPE cable 50mm²","qty":40,"unit":"m","rateCents":0},{"id":"m3","description":"Earth bar and bonding kit","qty":1,"unit":"Lot","rateCents":0}]',
  '2025-05-12T09:00:00.000Z', '2025-05-12T09:00:00.000Z'
),
(
  'doc_cmp_0012', 'org_hemprod', 'CMP-0012', 'certificate', 'B', 'approved', 'job_051', 'cli_lakeview',
  'Completion Certificate — JOB-051', '2025-05-09', NULL, NULL, NULL, 0, 16, 0, 0, 0, 0, '',
  'Duty and standby pumps commissioned. Residual defects: none.',
  '', '', 'Lakeview Medical Centre', 'Kisumu Road, Nairobi',
  'JOB-051', 'Handover of theatre water booster replacement',
  'John Mains', 'Field Engineer',
  'Removed failed booster set, installed replacement duty/standby pumps, flushed lines, and commissioned automatic changeover.',
  'Peter Ochieng', 'Dr. Faith Njeri', '[]',
  '2025-05-09T09:00:00.000Z', '2025-05-09T09:00:00.000Z'
);

INSERT OR IGNORE INTO sequences (organization_id, kind, next_number) VALUES
('org_hemprod', 'job', 52),
('org_hemprod', 'invoice', 109),
('org_hemprod', 'quotation', 45),
('org_hemprod', 'letterhead', 4),
('org_hemprod', 'job_card', 43),
('org_hemprod', 'certificate', 13);
