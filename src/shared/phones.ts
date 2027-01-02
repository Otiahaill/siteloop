import { presetForCountry } from "./locale";

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Canonical digit key for matching, using the organisation country calling code. */
export function phoneMatchKey(raw: string, country = "GB"): string {
  const preset = presetForCountry(country);
  let digits = digitsOnly(raw.replace(/^tel:/i, ""));
  if (!digits) return raw.trim().toLowerCase();
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith(preset.callingCode)) return digits;
  if (digits.startsWith("0")) return `${preset.callingCode}${digits.replace(/^0+/, "")}`;
  if (digits.length <= 10) return `${preset.callingCode}${digits}`;
  return digits;
}

export function formatPhone(raw: string | null | undefined, country = "GB", locale = "en-GB"): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  const key = phoneMatchKey(value, country);
  const preset = presetForCountry(country);
  if (!key.startsWith(preset.callingCode)) return value;
  const national = key.slice(preset.callingCode.length);
  if (preset.country === "GB" && national.length === 10) {
    return `+44 ${national.slice(0, 4)} ${national.slice(4)}`;
  }
  if (preset.country === "US" && national.length === 10) {
    return `+1 (${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
  }
  if (preset.country === "KE" && national.length === 9) {
    return `+254 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  }
  if (preset.country === "AU" && national.length === 9) {
    return `+61 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  }
  void locale;
  return `+${preset.callingCode} ${national}`;
}
