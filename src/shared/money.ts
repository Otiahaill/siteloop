import type { LineItem } from "./types";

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

export function amountInWords(cents: number, currency = "KES"): string {
  const safe = Math.max(0, Math.round(cents));
  const major = Math.floor(safe / 100);
  const minor = safe % 100;
  const unit = currency === "KES" ? "Kenya Shillings" : currency;
  let words = `${integerToWords(major)} ${unit}`;
  if (minor > 0) {
    words += ` and ${integerToWords(minor)} Cents`;
  }
  return `${words} Only`;
}

export function lineAmountCents(item: LineItem): number {
  return Math.round(item.qty * item.rateCents);
}

export function computeTotals(items: LineItem[], vatEnabled: boolean, vatPercent: number, discountCents: number) {
  const subtotalCents = items.reduce((sum, item) => sum + lineAmountCents(item), 0);
  const discount = Math.max(0, Math.min(discountCents, subtotalCents));
  const taxable = subtotalCents - discount;
  const vatCents = vatEnabled ? Math.round(taxable * (vatPercent / 100)) : 0;
  const totalCents = taxable + vatCents;
  return { subtotalCents, discountCents: discount, vatCents, totalCents };
}

export function formatMoney(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, "0");
  const grouped = String(major).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}.${minor}`;
}

export function formatKes(cents: number, currency = "KES"): string {
  return `${currency} ${formatMoney(cents)}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = value.length === 10 ? `${value}T00:00:00Z` : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
