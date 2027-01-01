import { Capacitor } from "@capacitor/core";

export const LIVE_API_ORIGIN = "https://app.siteloop.site";

export function isNativeShell() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Bundled Capacitor builds cannot call relative /api paths; send them to the live Worker. */
export function apiUrl(path: string | null | undefined) {
  if (!path) return "";
  if (!path || path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:") || path.startsWith("blob:")) {
    return path;
  }
  if (!isNativeShell()) return path;
  return `${LIVE_API_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}
