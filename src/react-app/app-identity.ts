import { useEffect } from "react";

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

/** App chrome, tab title and install icons stay Site Loop, even when a business logo is uploaded. */
export function useAppIdentity(_branding: { companyName?: string; logoUrl?: string | null } | null, _active: boolean) {
  useEffect(() => {
    document.head
      .querySelectorAll('link[rel="icon"]:not([data-app-icon]), link[rel="apple-touch-icon"]:not([data-app-icon])')
      .forEach((node) => node.remove());
    setLink("icon", DEFAULT_ICON, "image/png");
    setLink("apple-touch-icon", DEFAULT_APPLE);
    document.title = DEFAULT_TITLE;
    const appleTitle = document.head.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.content = DEFAULT_TITLE;
  }, []);
}
