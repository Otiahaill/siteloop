import { useEffect, useState, type FormEvent } from "react";
import type { Availability, Technician } from "../../shared/types";
import { AVAILABILITY_LABEL } from "../../shared/types";
import { del, patch, post } from "../api";
import { useCache } from "../cache-context";
import { PendingSyncTag, isPending } from "../components/SyncStatus";
import { Modal, initials } from "../components/ui";
import { ContactPickerButton } from "../components/ContactPickerButton";
import { useOrgFormat } from "../lib/org-format";
import { Link } from "react-router-dom";

export function CrewPage() {
  const { cache, revalidateTechnicians, upsertTechnician, removeTechnician } = useCache();
  const crew = cache.technicians ?? [];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Technician | null>(null);
  const { currency, locale, phone } = useOrgFormat();

  useEffect(() => {
    void revalidateTechnicians();
  }, [revalidateTechnicians]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      trade: String(form.get("trade") || ""),
      phone: String(form.get("phone") || ""),
      rateKes: Number(form.get("rateKes") || 0),
      rateUnit: String(form.get("rateUnit") || "daily"),
      availability: String(form.get("availability") || "available"),
      notes: String(form.get("notes") || ""),
    };
    const saved = editing
      ? await patch<Technician>(`/api/technicians/${editing.id}`, payload)
      : await post<Technician>("/api/technicians", payload);
    upsertTechnician(saved);
    setOpen(false);
    setEditing(null);
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Roster</div>
          <h1 className="page-title">Technicians & service providers</h1>
        </div>
        <div className="toolbar">
          <Link className="btn" to="/team">
            Invite to app
          </Link>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            Add crew
          </button>
        </div>
      </div>
      <div className="grid-2">
        {crew.map((tech) => (
          <div className="card" key={tech.id}>
            <div className="row">
              <div className="avatar">{initials(tech.name)}</div>
              <div>
                <strong>{tech.name}</strong> <PendingSyncTag pending={isPending(tech)} /> <PendingSyncTag pending={isPending(tech)} />
                <div>
                  <span className="badge badge-steel">{tech.trade}</span>{" "}
                  <span className="badge badge-emerald">{AVAILABILITY_LABEL[tech.availability]}</span>
                </div>
              </div>
            </div>
            <p className="mono">{tech.phone ? phone(tech.phone) : ""}</p>
            <p>
              Rate: <span className="mono">{currency} {tech.rateKes.toLocaleString(locale)}</span> / {tech.rateUnit}
            </p>
            <p className="muted">{tech.notes}</p>
            <div className="toolbar">
              <select
                value={tech.availability}
                onChange={(event) => {
                  const availability = event.target.value as Availability;
                  upsertTechnician({ ...tech, availability });
                  void patch<Technician>(`/api/technicians/${tech.id}`, { availability }).then(upsertTechnician);
                }}
              >
                <option value="available">Available</option>
                <option value="on_site">On Site</option>
                <option value="off_duty">Off Duty</option>
              </select>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setEditing(tech);
                  setOpen(true);
                }}
              >
                Edit
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  void del(`/api/technicians/${tech.id}`).then(() => removeTechnician(tech.id));
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      {open ? (
        <Modal
          title={editing ? "Edit crew member" : "Add crew member"}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
        >
          <form className="stack" onSubmit={(event) => void save(event)}>
            <ContactPickerButton kind="technician" />
            <label className="field">
              <span>Name</span>
              <input name="name" required defaultValue={editing?.name} />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Trade</span>
                <input name="trade" required defaultValue={editing?.trade} />
              </label>
              <label className="field">
                <span>Phone</span>
                <input name="phone" defaultValue={editing?.phone} />
              </label>
              <label className="field">
                <span>Rate ({currency})</span>
                <input name="rateKes" type="number" defaultValue={editing?.rateKes ?? 0} />
              </label>
              <label className="field">
                <span>Rate unit</span>
                <select name="rateUnit" defaultValue={editing?.rateUnit ?? "daily"}>
                  <option value="daily">Daily</option>
                  <option value="job">Job</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Availability</span>
              <select name="availability" defaultValue={editing?.availability ?? "available"}>
                <option value="available">Available</option>
                <option value="on_site">On Site</option>
                <option value="off_duty">Off Duty</option>
              </select>
            </label>
            <label className="field">
              <span>Notes</span>
              <textarea name="notes" defaultValue={editing?.notes} />
            </label>
            <button className="btn btn-primary" type="submit">
              Save
            </button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
