import { apiUrl } from "../lib/api-base";
import { useTheme } from "../theme";

/**
 * Site Loop pentagon "SL" emblem (Brian's logo), colour-matched to the app palette.
 * - dark surface  -> warm off-white mark (siteloop-mark-dark.png)
 * - light surface -> deep slate mark (siteloop-mark-light.png)
 */
export function SiteLoopMark({ size = 34, surface = "auto" }: { size?: number; surface?: "auto" | "dark" | "light" }) {
  const { resolved } = useTheme();
  const tone = surface === "auto" ? resolved : surface;
  const src = tone === "dark" ? "/brand/siteloop-mark-dark.png" : "/brand/siteloop-mark-light.png";
  return <img className="brand-mark-img" src={src} width={size} height={size} alt="" draggable={false} />;
}

export function HemprodMark({ size = 42 }: { size?: number }) {
  return (
    <svg className="hemprod-mark-svg" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="8" fill="#141619" />
      <path d="M12 11h13v17h14V11h13v42H39V36H25v17H12V11z" fill="#F6F5F0" />
      <rect x="12" y="28.5" width="40" height="7" fill="#D97706" />
    </svg>
  );
}

/** Document/letterhead logo: the uploaded business logo, else the Site Loop emblem (printed on white paper). */
export function BrandLogo({
  logoUrl,
  companyName,
  size = 42,
}: {
  logoUrl?: string | null;
  companyName?: string;
  size?: number;
}) {
  void companyName;
  if (logoUrl) return <img src={apiUrl(logoUrl)} alt="" />;
  return <SiteLoopMark size={size} surface="light" />;
}

/**
 * In-app brand mark (sidebar, mobile header, auth, onboarding).
 * An uploaded business logo becomes the app logo; otherwise the new pentagon SL mark.
 */
export function AppBrandMark({
  logoUrl,
  size = 34,
  surface = "dark",
}: {
  logoUrl?: string | null;
  size?: number;
  surface?: "auto" | "dark" | "light";
}) {
  if (logoUrl) {
    return (
      <img
        className="brand-logo-img"
        src={apiUrl(logoUrl)}
        width={size}
        height={size}
        alt=""
        draggable={false}
        style={{ width: size, height: size }}
      />
    );
  }
  return <SiteLoopMark size={size} surface={surface} />;
}
