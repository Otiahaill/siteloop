export type Role = "owner" | "manager" | "technician" | string;

export function isOffice(role: string) {
  return role === "owner" || role === "manager";
}

export function isOwner(role: string) {
  return role === "owner";
}

export function isTechnician(role: string) {
  return role === "technician";
}

export const OFFICE_PREFIXES = [
  "/api/dashboard",
  "/api/clients",
  "/api/technicians",
  "/api/documents",
  "/api/branding",
  "/api/onboarding",
  "/api/team",
  "/api/organization",
  "/api/reviews",
  "/api/forms",
  "/api/leads",
];

export function technicianBlocked(path: string, method: string) {
  if (path.startsWith("/api/field")) return false;
  if (path.startsWith("/api/auth/")) return false;
  if (path === "/api/health") return false;
  if (path.startsWith("/api/media/")) return false;
  if (path.startsWith("/api/jobs")) {
    // Technicians may read assigned jobs and upload proof media/notes through dedicated field routes.
    if (method === "GET" && /^\/api\/jobs\/[^/]+$/.test(path)) return false;
    if (method === "GET" && /^\/api\/jobs\/[^/]+\/(media|notes)$/.test(path)) return false;
    return true;
  }
  return OFFICE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(prefix));
}
