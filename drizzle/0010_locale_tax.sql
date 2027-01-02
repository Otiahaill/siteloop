-- Expand: organisation locale, tax, business IDs and printable payment methods.
-- Old KRA PIN, M-Pesa and bank columns stay in place so a rolling deploy can still read them.

ALTER TABLE branding ADD COLUMN country TEXT NOT NULL DEFAULT 'GB';
ALTER TABLE branding ADD COLUMN locale TEXT NOT NULL DEFAULT 'en-GB';
ALTER TABLE branding ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'Europe/London';
ALTER TABLE branding ADD COLUMN tax_registered INTEGER NOT NULL DEFAULT 0;
ALTER TABLE branding ADD COLUMN tax_pricing TEXT NOT NULL DEFAULT 'exclusive';
ALTER TABLE branding ADD COLUMN tax_label TEXT NOT NULL DEFAULT 'VAT';
ALTER TABLE branding ADD COLUMN tax_rates_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE branding ADD COLUMN business_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE branding ADD COLUMN payment_methods_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE branding ADD COLUMN payment_terms_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE branding ADD COLUMN payment_terms TEXT NOT NULL DEFAULT '';
ALTER TABLE branding ADD COLUMN late_payment_wording TEXT NOT NULL DEFAULT '';

ALTER TABLE documents ADD COLUMN supply_date TEXT;
ALTER TABLE documents ADD COLUMN tax_pricing TEXT NOT NULL DEFAULT 'exclusive';
ALTER TABLE documents ADD COLUMN tax_breakdown_json TEXT NOT NULL DEFAULT '[]';

-- Existing Kenya workspaces keep Kenya defaults.
UPDATE branding
SET
  country = 'KE',
  locale = 'en-KE',
  time_zone = 'Africa/Nairobi',
  tax_registered = 1,
  tax_label = 'VAT',
  payment_terms_days = 14,
  payment_terms = 'Payment due within 14 days of the invoice date.',
  tax_rates_json = '[{"id":"vat-standard","label":"VAT 16%","percent":16,"kind":"standard"},{"id":"vat-zero","label":"Zero-rated 0%","percent":0,"kind":"zero"},{"id":"vat-exempt","label":"Exempt","percent":0,"kind":"exempt"}]'
WHERE currency = 'KES';

UPDATE branding
SET
  tax_rates_json = '[{"id":"vat-standard","label":"Standard 20%","percent":20,"kind":"standard"},{"id":"vat-reduced","label":"Reduced 5%","percent":5,"kind":"reduced"},{"id":"vat-zero","label":"Zero-rated 0%","percent":0,"kind":"zero"},{"id":"vat-exempt","label":"Exempt","percent":0,"kind":"exempt"}]',
  payment_terms = CASE WHEN payment_terms = '' THEN 'Payment due within 30 days of the invoice date.' ELSE payment_terms END,
  late_payment_wording = CASE
    WHEN late_payment_wording = '' THEN 'If this invoice is overdue, we may charge statutory interest and reasonable recovery costs on commercial debts. This wording is a starting point for your business to edit. It is not legal advice.'
    ELSE late_payment_wording
  END
WHERE currency != 'KES' AND (tax_rates_json = '[]' OR tax_rates_json = '');

-- Business IDs and payment methods are hydrated at read time from kra_pin / M-Pesa / bank
-- columns when the new JSON lists are still empty. That keeps this migration additive.
