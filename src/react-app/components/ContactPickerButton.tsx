import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import { isContactPickerSupported, parseVCard, pickPhoneContact, type PickedContact } from "../lib/contact-picker";
import { pickNativeContact } from "../lib/contacts-native";
import { useSession } from "../session";

type FieldName = "name" | "contactPerson" | "companyName" | "email" | "address" | "phone" | "notes";

function field(form: HTMLFormElement, name: FieldName) {
  return form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
  if (!el || !value) return;
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const ALT_LINE = /^Alt phone: .*$/m;

/**
 * "Pick from contacts" button for the Client and Technician forms.
 * Fills the surrounding <form>: name, email, address, phone; extra numbers go to notes.
 */
export function ContactPickerButton({ kind }: { kind: "client" | "technician" }) {
  const anchor = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [numbers, setNumbers] = useState<string[]>([]);
  const [primary, setPrimary] = useState("");
  const [chipHost, setChipHost] = useState<HTMLElement | null>(null);
  const [message, setMessage] = useState("");
  const { branding } = useSession();
  const country = branding?.country || "GB";
  const isNative = Capacitor.isNativePlatform();
  const webPicker = !isNative && isContactPickerSupported();

  const form = () => anchor.current?.closest("form") ?? null;

  // Place the number chips directly under the Phone field.
  useEffect(() => {
    const f = form();
    const phone = f ? field(f, "phone") : null;
    const label = phone?.closest("label") ?? phone?.parentElement ?? null;
    if (!label || !label.parentElement) return;
    const host = document.createElement("div");
    host.className = "contact-chip-host";
    label.insertAdjacentElement("afterend", host);
    setChipHost(host);
    return () => host.remove();
  }, []);

  function syncAltNotes(f: HTMLFormElement, list: string[], chosen: string) {
    const notes = field(f, "notes");
    if (!notes) return;
    const extras = list.filter((n) => n !== chosen);
    const kept = notes.value
      .split("\n")
      .filter((line) => !ALT_LINE.test(line.trim()))
      .join("\n")
      .replace(/\n+$/, "");
    notes.value = extras.length ? [kept, `Alt phone: ${extras.join(", ")}`].filter(Boolean).join("\n") : kept;
  }

  function apply(contact: PickedContact) {
    const f = form();
    if (!f) return;
    if (kind === "client") {
      setValue(field(f, "contactPerson"), contact.name);
      const company = field(f, "companyName");
      if (company && !company.value.trim()) setValue(company, contact.name);
      setValue(field(f, "address"), contact.address);
    } else {
      setValue(field(f, "name"), contact.name);
    }
    if (kind === "client") setValue(field(f, "email"), contact.email);
    const phones = contact.phones;
    if (phones.length) {
      setValue(field(f, "phone"), phones[0]);
      syncAltNotes(f, phones, phones[0]);
    }
    setNumbers(phones.length > 1 ? phones : []);
    setPrimary(phones[0] ?? "");
    setMessage(phones.length || contact.name ? "" : "That contact had no name or phone number.");
  }

  function choosePrimary(number: string) {
    const f = form();
    if (!f) return;
    setValue(field(f, "phone"), number);
    syncAltNotes(f, numbers, number);
    setPrimary(number);
  }

  async function onPick() {
    setMessage("");
    if (isNative) {
      const outcome = await pickNativeContact(country);
      if (outcome.status === "picked" && outcome.contact) apply(outcome.contact);
      else if (outcome.status === "denied")
        setMessage("Contacts permission is denied. Allow contacts in Settings, or type the details.");
      else if (outcome.status === "unsupported") fileInput.current?.click();
      return;
    }
    if (webPicker) {
      try {
        const contact = await pickPhoneContact(country);
        if (contact) apply(contact);
      } catch {
        setMessage("Couldn't open contacts. You can still type the details.");
      }
      return;
    }
    fileInput.current?.click();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const contact = parseVCard(await file.text(), country);
      if (contact) apply(contact);
      else setMessage("That file isn't a contact card (.vcf).");
    } catch {
      setMessage("Couldn't read that contact file.");
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  const chips =
    chipHost && numbers.length > 1 ? (
      <PhoneChips numbers={numbers} primary={primary} onChoose={choosePrimary} host={chipHost} />
    ) : null;

  return (
    <div className="contact-pick" ref={anchor}>
      <button className="btn contact-pick-btn" type="button" onClick={() => void onPick()}>
        <span aria-hidden="true">👤</span> Pick from contacts
      </button>
      {!isNative && !webPicker ? <span className="muted contact-pick-hint">Opens a saved contact card (.vcf)</span> : null}
      {message ? <span className="muted contact-pick-hint">{message}</span> : null}
      <input
        ref={fileInput}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        hidden
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      {chips}
    </div>
  );
}

function PhoneChips({ numbers, primary, onChoose, host }: { numbers: string[]; primary: string; onChoose: (n: string) => void; host: HTMLElement }) {
  return createPortal(
    <div className="contact-chips" role="group" aria-label="Phone numbers from contact">
      <span className="muted contact-chips-label">Found {numbers.length} numbers — tap to set primary</span>
      <div className="contact-chips-row">
        {numbers.map((n) => (
          <button
            key={n}
            type="button"
            className={`contact-chip${n === primary ? " active" : ""}`}
            aria-pressed={n === primary}
            onClick={() => onChoose(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <span className="muted contact-chips-label">Other numbers are saved in Notes.</span>
    </div>,
    host,
  );
}
