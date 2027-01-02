import type { Job } from "./types";

export type JobsPagePayload = {
  items: Job[];
  nextCursor: string | null;
};

export function isJobsPagePayload(value: unknown): value is JobsPagePayload {
  return Boolean(value && typeof value === "object" && Array.isArray((value as JobsPagePayload).items));
}

export function jobsFromPayload(value: Job[] | JobsPagePayload): Job[] {
  return Array.isArray(value) ? value : value.items;
}
