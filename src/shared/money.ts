import { defaultTaxKind, normalizeTaxPricing } from "./locale";
import type { LineItem, TaxBreakdownRow, TaxKind, TaxPricing } from "./types";

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function underThousand(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  if (n < 100) {
    const rest = n % 10;
    return rest ? `${TENS[Math.floor(n / 10)]} ${ONES[rest]}` : TENS[Math.floor(n / 10)];
  }
  const rest = n % 100;
  return rest ? `${ONES[Math.floor(n / 100)]} Hundred ${underThousand(rest)}` : `${ONES[Math.floor(n / 100)]} Hundred`;
}

export function integerToWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  if (billions) parts.push(`${underThousand(billions)} Billion`);
  if (millions) parts.push(`${underThousand(millions)} Million`);
  if (thousands) parts.push(`${underThousand(thousands)} Thousand`);
  if (rest) parts.push(underThousand(rest));
  return parts.join(" ");
}

const CURRENCY_WORDS: Record<string, { major: [string, string]; minor: [string, string] }> = {
  KES: { major: ["Kenya Shilling", "Kenya Shillings"], minor: ["Cent", "Cents"] },
  GBP: { major: ["Pound", "Pounds"], minor: ["Penny", "Pence"] },
  USD: { major: ["US Dollar", "US Dollars"], minor: ["Cent", "Cents"] },
  AUD: { major: ["Australian Dollar", "Australian Dollars"], minor: ["Cent", "Cents"] },
  EUR: { major: ["Euro", "Euros"], minor: ["Cent", "Cents"] },
  UGX: { major: ["Uganda Shilling", "Uganda Shillings"], minor: ["Cent", "Cents"] },
  TZS: { major: ["Tanzania Shilling", "Tanzania Shillings"], minor: ["Cent", "Cents"] },
};

function unitWords(count: number, pair: [string, string]): string {
  return count === 1 ? pair[0] : pair[1];
}

export function amountInWords(cents: number, currency = "GBP"): string {
  const safe = Math.max(0, Math.round(cents));
  const major = Math.floor(safe / 100);
  const minor = safe % 100;
  const names = CURRENCY_WORDS[currency] ?? {
    major: [currency, currency] as [string, string],
    minor: ["Cent", "Cents"] as [string, string],
  };
  let words = `${integerToWords(major)} ${unitWords(major, names.major)}`;
  if (minor > 0) {
    words += ` and ${integerToWords(minor)} ${unitWords(minor, names.minor)}`;
  }
  return `${words} Only`;
}

export function lineAmountCents(item: LineItem): number {
  return Math.round(item.qty * item.rateCents);
}

export type TotalsOptions = {
  taxEnabled: boolean;
  defaultTaxPercent: number;
  discountCents: number;
  taxPricing?: TaxPricing | string | null;
};

function lineTaxMeta(item: LineItem, defaultTaxPercent: number, taxEnabled: boolean, taxLabel = "Tax"): { percent: number; kind: TaxKind; label: string } {
  if (!taxEnabled) return { percent: 0, kind: "zero", label: "No tax" };
  const kind = item.taxKind ?? defaultTaxKind(item.taxPercent ?? defaultTaxPercent);
  const percent = kind === "exempt" ? 0 : (item.taxPercent ?? defaultTaxPercent);
  const label = item.taxLabel || (kind === "exempt" ? "Exempt" : `${taxLabel} ${percent}%`);
  return { percent, kind, label };
}

export function computeTotals(
  items: LineItem[],
  vatEnabled: boolean,
  vatPercent: number,
  discountCents: number,
  taxPricing: TaxPricing | string | null = "exclusive",
  taxLabel = "Tax",
) {
  const pricing = normalizeTaxPricing(taxPricing);
  const prepared = items.map((item) => {
    const amount = lineAmountCents(item);
    const meta = lineTaxMeta(item, vatPercent, vatEnabled, taxLabel);
    if (!vatEnabled || meta.percent <= 0 || pricing === "exclusive") {
      const net = amount;
      const tax = vatEnabled && meta.kind !== "exempt" ? Math.round(net * (meta.percent / 100)) : 0;
      return { item, meta, net, tax, gross: net + tax };
    }
    const gross = amount;
    const net = Math.round(gross / (1 + meta.percent / 100));
    const tax = meta.kind === "exempt" ? 0 : gross - net;
    return { item, meta, net, tax, gross: net + tax };
  });

  const grossSubtotal = prepared.reduce((sum, row) => sum + (pricing === "inclusive" && vatEnabled ? row.gross : row.net), 0);
  const discount = Math.max(0, Math.min(discountCents, pricing === "inclusive" && vatEnabled ? grossSubtotal : prepared.reduce((sum, row) => sum + row.net, 0)));
  const base = pricing === "inclusive" && vatEnabled ? grossSubtotal : prepared.reduce((sum, row) => sum + row.net, 0);
  const factor = base > 0 ? (base - discount) / base : 1;

  const breakdownMap = new Map<string, TaxBreakdownRow>();
  let subtotalCents = 0;
  let vatCents = 0;
  for (const row of prepared) {
    const net = Math.round(row.net * factor);
    const tax = vatEnabled && row.meta.kind !== "exempt" ? Math.round(row.tax * factor) : 0;
    subtotalCents += net;
    vatCents += tax;
    if (!vatEnabled) continue;
    const key = `${row.meta.kind}:${row.meta.percent}:${row.meta.label}`;
    const current = breakdownMap.get(key) ?? {
      key,
      label: row.meta.label,
      percent: row.meta.percent,
      kind: row.meta.kind,
      netCents: 0,
      taxCents: 0,
    };
    current.netCents += net;
    current.taxCents += tax;
    breakdownMap.set(key, current);
  }

  const totalCents = subtotalCents + vatCents;
  return {
    subtotalCents,
    discountCents: discount,
    vatCents,
    totalCents,
    taxBreakdown: Array.from(breakdownMap.values()),
    taxPricing: pricing,
  };
}

export function formatAmount(cents: number, locale = "en-GB"): string {
  const value = Math.round(cents) / 100;
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export function formatMoney(cents: number, currency = "GBP", locale = "en-GB"): string {
  const value = Math.round(cents) / 100;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
  } catch {
    return `${currency} ${formatAmount(cents, locale)}`;
  }
}

/** @deprecated Use formatMoney with the organisation currency. */
export function formatKes(cents: number, currency = "KES", locale = "en-KE"): string {
  return formatMoney(cents, currency, locale);
}

export function formatDate(value: string | null | undefined, locale = "en-GB", timeZone?: string): string {
  if (!value) return "—";
  const dateOnly = value.length === 10;
  const iso = dateOnly ? `${value}T00:00:00Z` : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: dateOnly ? "UTC" : timeZone || "UTC",
  });
}

export function formatDateTime(value: string | null | undefined, locale = "en-GB", timeZone = "UTC"): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(locale, { timeZone, dateStyle: "medium", timeStyle: "short" });
}

export function todayIso(timeZone = "UTC"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatNumber(value: number, locale = "en-GB"): string {
  return new Intl.NumberFormat(locale).format(value);
}
