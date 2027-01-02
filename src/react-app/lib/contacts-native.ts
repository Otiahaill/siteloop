import { Capacitor } from "@capacitor/core";
import { Contacts, type ContactPayload, type PickContactOptions } from "@capacitor-community/contacts";
import { dedupePhones, type PickedContact } from "./contact-picker";

export type NativePickOutcome =
  | { status: "picked"; contact: PickedContact }
  | { status: "cancelled" }
  | { status: "denied" }
  | { status: "unsupported" };

const first = (value: string | null | undefined): string => (value ?? "").trim();

const PROJECTION: PickContactOptions["projection"] = {
  name: true,
  organization: true,
  phones: true,
  emails: true,
  postalAddresses: true,
};

/**
 * Android's pickContact() never settles its promise when the user backs out of
 * the system picker (the native callback only handles RESULT_OK). To stop the
 * button hanging forever we treat "app came back to the foreground but no
 * result arrived" as a cancel.
 */
async function pickContactOrCancel(): Promise<ContactPayload | null> {
  const { App } = await import("@capacitor/app");
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finish: (contact: ContactPayload | null) => void = () => {};

  const listener = await App.addListener("appStateChange", ({ isActive }) => {
    if (!isActive || settled) return;
    if (timer) clearTimeout(timer);
    // The picker activity just closed; give the native result a moment to arrive.
    timer = setTimeout(() => finish(null), 800);
  });

  try {
    return await new Promise<ContactPayload | null>((resolve, reject) => {
      finish = (contact) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(contact);
      };
      Contacts.pickContact({ projection: PROJECTION })
        .then((result) => finish(result?.contact ?? null))
        .catch(reject);
    });
  } finally {
    await listener.remove();
  }
}

function toPicked(contact: ContactPayload, country = "GB"): PickedContact {
  const name =
    [first(contact.name?.display), first(contact.name?.given), first(contact.name?.middle), first(contact.name?.family)]
      .filter(Boolean)
      .join(" ") || "";
  const phones = dedupePhones((contact.phones ?? []).map((phone) => phone.number), country);
  const emails = (contact.emails ?? []).map((email) => first(email.address)).filter(Boolean);
  const address =
    (contact.postalAddresses ?? [])
      .map((item) =>
        [first(item.street), first(item.neighborhood), first(item.city), first(item.region), first(item.postcode), first(item.country)]
          .filter(Boolean)
          .join(", ")
      )[0] ?? "";
  return { name, phones, email: emails[0] ?? "", address };
}

/** Native Android/iOS contact picker via the community plugin; web falls back to the browser picker. */
export async function pickNativeContact(country = "GB"): Promise<NativePickOutcome> {
  if (!Capacitor.isNativePlatform()) return { status: "unsupported" };
  try {
    const permission = await Contacts.requestPermissions();
    const state = permission?.contacts;
    if (state === "denied") return { status: "denied" };
    const contact = await pickContactOrCancel();
    if (!contact) return { status: "cancelled" };
    return { status: "picked", contact: toPicked(contact, country) };
  } catch (error) {
    const message = String((error as { message?: string })?.message ?? "");
    if (/denied|permission/i.test(message)) return { status: "denied" };
    return { status: "cancelled" };
  }
}
