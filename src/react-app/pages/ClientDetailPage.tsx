import { useEffect, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { presetForCountry } from "../../shared/locale";
import type { Client } from "../../shared/types";
import { useOrgFormat } from "../lib/org-format";
import { useSession } from "../session";
import { del, patch } from "../api";
import { useCache } from "../cache-context";
import { JobBadge } from "../components/ui";
import { ContactPickerButton } from "../components/ContactPickerButton";

export function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { cache, revalidateClient, upsertClient, removeClient } = useCache();
  const { money } = useOrgFormat();
  const { branding } = useSession();
  const taxIdLabel = presetForCountry(branding?.country).clientTaxIdLabel;
  const cachedClient = cache.clients?.find((item) => item.id === id) ?? null;
  const detail =
    (id && cache.clientsById[id]) ||
    (cachedClient
      ? {
          client: cachedClient,
          jobs: (cache.jobs ?? []).filter((job) => job.clientId === cachedClient.id),
          totalBilledCents: (cache.documents ?? [])
            .filter((doc) => doc.clientId === cachedClient.id && doc.type === "invoice")
            .reduce((sum, doc) => sum + doc.totalCents, 0),
        }
      : null);

  useEffect(() => {
    if (id) void revalidateClient(id);
  }, [id, revalidateClient]);

  if (!detail) return <div className="record-list" aria-hidden="true" />;
  const { client } = detail;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const updated = await patch<Client>(`/api/clients/${client.id}`, {
      companyName: String(form.get("companyName") || ""),
      contactPerson: String(form.get("contactPerson") || ""),
      phone: String(form.get("phone") || ""),
      email: String(form.get("email") || ""),
      address: String(form.get("address") || ""),
      kraPin: String(form.get("kraPin") || ""),
      notes: String(form.get("notes") || ""),
    });
    upsertClient(updated);
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Clients</div>
          <h1 className="page-title">{client.companyName}</h1>
          <p className="page-sub">Total billed {money(detail.totalBilledCents)}</p>
        </div>
        <button
          className="btn btn-danger"
          type="button"
          onClick={() => {
            void del(`/api/clients/${client.id}`).then(() => {
              removeClient(client.id);
              navigate("/clients");
            });
          }}
        >
          Delete
        </button>
      </div>
      <form className="card stack" onSubmit={(event) => void save(event)}>
        <ContactPickerButton kind="client" />
        <div className="form-grid">
          <label className="field">
            <span>Company</span>
            <input name="companyName" defaultValue={client.companyName} />
          </label>
          <label className="field">
            <span>Contact</span>
            <input name="contactPerson" defaultValue={client.contactPerson} />
          </label>
          <label className="field">
            <span>Phone</span>
            <input name="phone" defaultValue={client.phone} />
          </label>
          <label className="field">
            <span>Email</span>
            <input name="email" defaultValue={client.email} />
          </label>
          <label className="field">
            <span>Address</span>
            <input name="address" defaultValue={client.address} />
          </label>
          <label className="field">
            <span>{taxIdLabel}</span>
            <input name="kraPin" defaultValue={client.kraPin} />
          </label>
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea name="notes" defaultValue={client.notes} />
        </label>
        <button className="btn btn-primary" type="submit">
          Save changes
        </button>
      </form>
      <div className="card">
        <h3>JOBS</h3>
        <table className="table">
          <tbody>
            {detail.jobs.map((job) => (
              <tr key={job.id} onClick={() => navigate(`/jobs/${job.id}`)}>
                <td className="mono">{job.code}</td>
                <td>{job.title}</td>
                <td>
                  <JobBadge status={job.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
