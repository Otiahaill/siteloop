import { formatDate, formatMoney, formatNumber, todayIso } from "../../shared/money";
import { formatPhone } from "../../shared/phones";
import { normalizeBranding, presetForCountry } from "../../shared/locale";
import type { Branding } from "../../shared/types";
import { useSession } from "../session";

export function orgLocale(branding: Branding | null | undefined) {
  const brand = branding ? normalizeBranding(branding) : null;
  const preset = presetForCountry(brand?.country);
  return {
    country: brand?.country ?? preset.country,
    locale: brand?.locale ?? preset.locale,
    currency: brand?.currency ?? preset.currency,
    timeZone: brand?.timeZone ?? preset.timeZone,
    taxLabel: brand?.taxLabel ?? preset.taxLabel,
  };
}

export function useOrgFormat() {
  const { branding } = useSession();
  const locale = orgLocale(branding);
  return {
    ...locale,
    branding: branding ? normalizeBranding(branding) : null,
    money: (cents: number) => formatMoney(cents, locale.currency, locale.locale),
    date: (value: string | null | undefined) => formatDate(value, locale.locale, locale.timeZone),
    number: (value: number) => formatNumber(value, locale.locale),
    phone: (value: string | null | undefined) => formatPhone(value, locale.country, locale.locale),
    today: () => todayIso(locale.timeZone),
  };
}
