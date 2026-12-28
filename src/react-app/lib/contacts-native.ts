import { Capacitor, registerPlugin } from "@capacitor/core";
import { Contacts } from "@capacitor-community/contacts";
import { dedupePhones, type PickedContact } from "./contact-picker";

const ContactPicker = registerPlugin<{
  pick(): Promise<{ contact?: { name?: string; phones?: string[]; emails?: string[]; address?: string } }>;
}>("ContactPicker");

export type NativePickOutcome =
  | { status: "picked"; contact: PickedContact }
  | { status: "cancelled" }
  | { status: "denied" }
  | { status: "unsupported" };

const first = (value: string | null | undefined): string => (value ?? "").trim();

/** Native Android/iOS contact picker via the community plugin; web falls back to the browser picker. */
export async function pickNativeContact(): Promise<NativePickOutcome> {
  if (!Capacitor.isNativePlatform()) return { status: "unsupported" };
  try {
    // System contact picker via the native plugin (most reliable on Android).
    const result = await ContactPicker.pick();
    const c = result?.contact;
    if (!c) return { status: "cancelled" };
    const name = (c.name ?? "").trim();
    const phones = dedupePhones(c.phones ?? []);
    const emails = (c.emails ?? []).map((e) => e.trim()).filter(Boolean);
    return { status: "picked", contact: { name, phones, email: emails[0] ?? "", address: c.address ?? "" } };
  } catch {
    // fall through to the community plugin
  }
  try {
    const permission = await Contacts.requestPermissions();
    const state = permission?.contacts;
    if (state === "denied") return { status: "denied" };
    const result = await Contacts.pickContact({
      projection: { name: true, organization: true, phones: true, emails: true, postalAddresses: true },
    });
    const contact = result?.contact;
    if (!contact) return { status: "cancelled" };
    const name =
      [first(contact.name?.display), first(contact.name?.given), first(contact.name?.middle), first(contact.name?.family)]
        .filter(Boolean)
        .join(" ") || "";
    const phones = dedupePhones((contact.phones ?? []).map((phone) => phone.number));
    const emails = (contact.emails ?? []).map((email) => first(email.address)).filter(Boolean);
    const address =
      (contact.postalAddresses ?? [])
        .map((item) =>
          [first(item.street), first(item.neighborhood), first(item.city), first(item.region), first(item.postcode), first(item.country)]
            .filter(Boolean)
            .join(", "),
        )[0] ?? "";
    return { status: "picked", contact: { name, phones, email: emails[0] ?? "", address } };
  } catch (error) {
    const message = String((error as { message?: string })?.message ?? "");
    if (/denied|permission/i.test(message)) return { status: "denied" };
    return { status: "cancelled" };
  }
}
