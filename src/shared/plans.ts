export type PlanLimits = {
  seats: number | null;
  jobsPerMonth: number | null;
  clients: number | null;
  storageBytes: number | null;
  photosPerJob: number | null;
  quotesPerMonth: number | null;
  invoicesPerMonth: number | null;
  landingPages: number | null;
  forms: number | null;
  proofLinks: number | null;
  reviewRequestsPerMonth: number | null;
  brandingRemoved: boolean;
};

export const LIMIT_KEYS = [
  "seats",
  "jobsPerMonth",
  "clients",
  "storageBytes",
  "photosPerJob",
  "quotesPerMonth",
  "invoicesPerMonth",
  "landingPages",
  "forms",
  "proofLinks",
  "reviewRequestsPerMonth",
] as const;

export type LimitKey = (typeof LIMIT_KEYS)[number];

export const DEFAULT_PLAN_LIMITS: Record<string, PlanLimits> = {
  free: {
    seats: 2,
    jobsPerMonth: 10,
    clients: 25,
    storageBytes: 1_073_741_824,
    photosPerJob: 6,
    quotesPerMonth: 10,
    invoicesPerMonth: 10,
    landingPages: 0,
    forms: 1,
    proofLinks: 0,
    reviewRequestsPerMonth: 10,
    brandingRemoved: false,
  },
  team: {
    seats: 5,
    jobsPerMonth: 150,
    clients: 500,
    storageBytes: 10_737_418_240,
    photosPerJob: 12,
    quotesPerMonth: null,
    invoicesPerMonth: null,
    landingPages: 0,
    forms: 2,
    proofLinks: 3,
    reviewRequestsPerMonth: 100,
    brandingRemoved: false,
  },
  pro: {
    seats: 10,
    jobsPerMonth: null,
    clients: null,
    storageBytes: 26_843_545_600,
    photosPerJob: 20,
    quotesPerMonth: null,
    invoicesPerMonth: null,
    landingPages: 1,
    forms: 5,
    proofLinks: null,
    reviewRequestsPerMonth: 300,
    brandingRemoved: true,
  },
  business: {
    seats: 20,
    jobsPerMonth: null,
    clients: null,
    storageBytes: 80_530_636_800,
    photosPerJob: 30,
    quotesPerMonth: null,
    invoicesPerMonth: null,
    landingPages: 3,
    forms: 10,
    proofLinks: null,
    reviewRequestsPerMonth: null,
    brandingRemoved: true,
  },
};

export function parseLimits(raw: string | null | undefined, fallback: PlanLimits): PlanLimits {
  if (!raw) return { ...fallback };
  try {
    const parsed = JSON.parse(raw) as Partial<PlanLimits>;
    return { ...fallback, ...parsed };
  } catch {
    return { ...fallback };
  }
}

export function mergeLimits(base: PlanLimits, override: Partial<PlanLimits> | null | undefined): PlanLimits {
  if (!override) return { ...base };
  return { ...base, ...override };
}

export function remainingBuyoutCents(startCents: number, monthsSubscribed: number) {
  const months = Math.max(0, Math.min(12, Math.floor(monthsSubscribed)));
  return Math.max(0, Math.round(startCents * (1 - months / 12)));
}

export function formatLimit(value: number | null) {
  return value == null ? "Unlimited" : String(value);
}

export function upgradeMessage(planName: string, limitLabel: string, nextPlan: string) {
  return `${planName} includes a limit on ${limitLabel}. Upgrade to ${nextPlan} to keep going. Existing records stay readable.`;
}

export function nextPlanId(planId: string) {
  if (planId === "free") return "team";
  if (planId === "team") return "pro";
  if (planId === "pro") return "business";
  return "business";
}
