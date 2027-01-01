import { useEffect } from "react";
import { apiUrl } from "./lib/api-base";

const DEFAULT_TITLE = "Site Loop";
const DEFAULT_ICON = "/favicon.png";
const DEFAULT_APPLE = "/brand/apple-touch-icon.png";

function setLink(rel: string, href: string, type?: string) {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-app-icon]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    link.dataset.appIcon = "true";
    document.head.appendChild(link);
  }
  if (type) link.type = type;
  else link.removeAttribute("type");
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);
}

/**
 * Makes the uploaded business logo the browser-tab icon and the business name the tab title.
 * Falls back to the Site Loop favicon and title when no logo is uploaded or the user signs out.
 */
export function useAppIdentity(branding: { companyName?: string; logoUrl?: string | null } | null, active: boolean) {
  const logoUrl = active ? branding?.logoUrl ?? null : null;
  const companyName = active ? branding?.companyName?.trim() ?? "" : "";
  useEffect(() => {
    // Drop the static default icon links so only one icon is advertised.
    document.head
      .querySelectorAll('link[rel="icon"]:not([data-app-icon]), link[rel="apple-touch-icon"]:not([data-app-icon])')
      .forEach((node) => node.remove());
    if (logoUrl) {
      const resolved = apiUrl(logoUrl);
      const bust = resolved.startsWith("data:") ? resolved : `${resolved}${resolved.includes("?") ? "&" : "?"}v=${encodeURIComponent(resolved).length}-${Date.now()}`;
      setLink("icon", bust);
      setLink("apple-touch-icon", bust);
      document.title = companyName || DEFAULT_TITLE;
    } else {
      setLink("icon", DEFAULT_ICON, "image/png");
      setLink("apple-touch-icon", DEFAULT_APPLE);
      document.title = DEFAULT_TITLE;
    }
    const appleTitle = document.head.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.content = logoUrl && companyName ? companyName : DEFAULT_TITLE;
  }, [logoUrl, companyName]);
}
