/**
 * Phone contact picking: Android Chrome Contact Picker API, with a .vcf (vCard) fallback
 * for desktop browsers and iOS Safari.
 */

export interface PickedContact {
  name: string;
  phones: string[];
  email: string;
  address: string;
}

type ContactsManager = {
  select: (properties: string[], options?: { multiple?: boolean }) => Promise<Array<Record<string, unknown>>>;
  getProperties?: () => Promise<string[]>;
};

function contactsManager(): ContactsManager | null {
  if (typeof navigator === "undefined") return null;
  const c = (navigator as Navigator & { contacts?: ContactsManager }).contacts;
  return c && typeof c.select === "function" ? c : null;
}

export function isContactPickerSupported() {
  return contactsManager() !== null;
}

/** Trim and de-duplicate numbers, treating differently formatted versions of the same number as one. */
export function dedupePhones(numbers: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of numbers) {
    const value = String(raw ?? "").replace(/^tel:/i, "").replace(/\s+/g, " ").trim();
    if (!value) continue;
    const key = value.replace(/\D/g, "").replace(/^0+/, "") || value.toLowerCase();
    // Compare on the last 9 digits so +254 7xx and 07xx count as the same Kenyan number.
    const short = key.length > 9 ? key.slice(-9) : key;
    if (seen.has(short)) continue;
    seen.add(short);
    out.push(value);
  }
  return out;
}

function firstString(value: unknown): string {
  if (Array.isArray(value)) return String(value.find((v) => typeof v === "string" && v.trim()) ?? "").trim();
  return typeof value === "string" ? value.trim() : "";
}

function allStrings(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  return typeof value === "string" ? [value] : [];
}

function formatPickerAddress(value: unknown): string {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const a = list[0] as Record<string, unknown> | undefined;
  if (!a || typeof a !== "object") return "";
  const parts = [
    ...allStrings(a.addressLine),
    firstString(a.city),
    firstString(a.region),
    firstString(a.postalCode),
    firstString(a.country),
  ]
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(", ");
}

/** Opens the native contact picker. Returns null if cancelled or unsupported. */
export async function pickPhoneContact(): Promise<PickedContact | null> {
  const manager = contactsManager();
  if (!manager) return null;
  let props = ["name", "tel", "email", "address"];
  try {
    if (typeof manager.getProperties === "function") {
      const supported = await manager.getProperties();
      props = props.filter((p) => supported.includes(p));
    }
  } catch {
    props = ["name", "tel", "email"];
  }
  if (!props.length) props = ["name", "tel", "email"];
  let results: Array<Record<string, unknown>>;
  try {
    results = await manager.select(props, { multiple: false });
  } catch {
    // Some browsers reject unsupported properties; retry with the safe set.
    results = await manager.select(["name", "tel", "email"], { multiple: false });
  }
  const c = results?.[0];
  if (!c) return null;
  return {
    name: firstString(c.name),
    phones: dedupePhones(allStrings(c.tel)),
    email: firstString(c.email),
    address: formatPickerAddress(c.address),
  };
}

function unescapeVCard(value: string) {
  return value.replace(/\\n/gi, ", ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}

/** Parses the first contact in a vCard (.vcf) file. */
export function parseVCard(text: string): PickedContact | null {
  const unfolded = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const lines = unfolded.split("\n");
  let fn = "";
  let n = "";
  const tels: string[] = [];
  let email = "";
  let address = "";
  let inCard = false;
  let sawCard = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      if (sawCard) break; // only the first card
      inCard = true;
      sawCard = true;
      continue;
    }
    if (/^END:VCARD$/i.test(trimmed)) {
      inCard = false;
      continue;
    }
    if (!inCard) continue;
    const colon = trimmed.indexOf(":");
    if (colon < 0) continue;
    let key = trimmed.slice(0, colon);
    let value = trimmed.slice(colon + 1);
    // Strip group prefix (item1.TEL)
    key = key.replace(/^[^.;]*\./, "");
    const [prop, ...params] = key.split(";");
    const upper = prop.toUpperCase();
    if (params.some((p) => /ENCODING=(QUOTED-PRINTABLE)/i.test(p))) {
      value = value.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
      try {
        value = decodeURIComponent(escape(value));
      } catch {
        /* keep raw */
      }
    }
    if (upper === "FN" && !fn) fn = unescapeVCard(value);
    else if (upper === "N" && !n) {
      const [family = "", given = "", middle = ""] = value.split(";").map(unescapeVCard);
      n = [given, middle, family].filter(Boolean).join(" ");
    } else if (upper === "TEL") tels.push(unescapeVCard(value));
    else if (upper === "EMAIL" && !email) email = unescapeVCard(value);
    else if (upper === "ADR" && !address) {
      address = value
        .split(";")
        .map(unescapeVCard)
        .filter(Boolean)
        .join(", ");
    }
  }
  if (!sawCard) return null;
  return { name: fn || n, phones: dedupePhones(tels), email, address };
}
