export function isAdminHostname(hostname: string) {
  const host = hostname.toLowerCase();
  return (
    host === "admin.siteloop.site" ||
    host === "admin-staging.siteloop.site" ||
    host.startsWith("admin.") ||
    host === "localhost" ||
    host === "127.0.0.1"
  );
}

export function isAdminApiPath(path: string) {
  return path.startsWith("/api/admin");
}

export function isAdminUiPath(path: string) {
  return path === "/admin" || path.startsWith("/admin/");
}
