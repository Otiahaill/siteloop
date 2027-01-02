import { Capacitor } from "@capacitor/core";

const DEFAULT_API_ORIGIN = "https://app.siteloop.site";

/** Native builds call this origin. Production APKs keep the default; staging APKs set VITE_API_ORIGIN. */
export const LIVE_API_ORIGIN = (import.meta.env.VITE_API_ORIGIN as string | undefined)?.replace(/\/$/, "") || DEFAULT_API_ORIGIN;

export function isNativeShell() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Origin for links a client opens. The Capacitor shell is served from https://localhost. */
export function publicOrigin() {
  if (isNativeShell()) return LIVE_API_ORIGIN;
  return window.location.origin;
}

export function publicUrl(path: string | null | undefined) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${publicOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Bundled Capacitor builds cannot call relative /api paths; send them to the configured Worker origin. */
export function apiUrl(path: string | null | undefined) {
  if (!path) return "";
  if (!path || path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:") || path.startsWith("blob:")) {
    return path;
  }
  if (!isNativeShell()) return path;
  return `${LIVE_API_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}
