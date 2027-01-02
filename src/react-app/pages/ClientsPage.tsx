import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { presetForCountry } from "../../shared/locale";
import type { Client } from "../../shared/types";
import { useOrgFormat } from "../lib/org-format";
import { useSession } from "../session";
import { post } from "../api";
import { useCache } from "../cache-context";
import { PendingSyncTag, isPending } from "../components/SyncStatus";
import { Modal } from "../components/ui";
import { ContactPickerButton } from "../components/ContactPickerButton";

export function ClientsPage() {
  const { cache, revalidateClients, revalidateJobs, revalidateDocuments, upsertClient } = useCache();
  const clients = cache.clients ?? [];
  const clientsReady = cache.clients !== null;
  const jobs = cache.jobs ?? [];
  const documents = cache.documents ?? [];
  const [query, setQuery] = useState("");
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get("new") === "1");
  const navigate = useNavigate();
  const { money, phone } = useOrgFormat();
  const { branding } = useSession();
  const taxIdLabel = presetForCountry(branding?.country).clientTaxIdLabel;

  useEffect(() => {
    void revalidateClients();
    void revalidateJobs({ all: true });
    void revalidateDocuments();
  }, [revalidateClients, revalidateJobs, revalidateDocuments]);

  async function createClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const created = await post<Client>("/api/clients", {
      companyName: String(form.get("companyName") || ""),
      contactPerson: String(form.get("contactPerson") || ""),
      phone: String(form.get("phone") || ""),
      email: String(form.get("email") || ""),
      address: String(form.get("address") || ""),
      kraPin: String(form.get("kraPin") || ""),
      notes: String(form.get("notes") || ""),
    });
    upsertClient(created);
    setOpen(false);
    setParams({});
    navigate(`/clients/${created.id}`);
  }

  const filtered = useMemo(
    () => clients.filter((client) => `${client.companyName} ${client.contactPerson} ${client.phone}`.toLowerCase().includes(query.toLowerCase())),
    [clients, query],
  );

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Directory</div>
          <h1 className="page-title">Clients</h1>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
          New client
        </button>
      </div>
      <input className="search" placeholder="Search clients" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="record-list">
        {filtered.map((client) => {
          const jobCount = jobs.filter((job) => job.clientId === client.id).length;
          const billed = documents
            .filter((doc) => doc.clientId === client.id && doc.type === "invoice")
            .reduce((sum, doc) => sum + doc.totalCents, 0);
          return (
            <button key={client.id} className="record-card" type="button" onClick={() => navigate(`/clients/${client.id}`)}>
              <div className="record-body">
                <div className="record-top">
                  <strong className="record-title">{client.companyName}</strong>
                  <PendingSyncTag pending={isPending(client)} />
                  <PendingSyncTag pending={isPending(client)} />
                </div>
                <div className="record-sub">
                  {client.contactPerson || "No contact"} · <span className="mono">{client.phone ? phone(client.phone) : "No phone"}</span>
                </div>
                <div className="record-foot">
                  <div className="record-meta">
                    <span>{jobCount} {jobCount === 1 ? "job" : "jobs"}</span>
                    <span className="mono">{money(billed)}</span>
                  </div>
                  {client.kraPin ? <span className="badge badge-steel mono">{client.kraPin}</span> : <span />}
                </div>
              </div>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </button>
          );
        })}
        {clientsReady && !filtered.length ? <div className="empty">No clients in this view.</div> : null}
      </div>
      {open ? (
        <Modal title="New client" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={(event) => void createClient(event)}>
            <ContactPickerButton kind="client" />
            <label className="field">
              <span>Company name</span>
              <input name="companyName" required />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Contact person</span>
                <input name="contactPerson" />
              </label>
              <label className="field">
                <span>Phone</span>
                <input name="phone" />
              </label>
              <label className="field">
                <span>Email</span>
                <input name="email" />
              </label>
              <label className="field">
                <span>{taxIdLabel}</span>
                <input name="kraPin" />
              </label>
            </div>
            <label className="field">
              <span>Address</span>
              <input name="address" />
            </label>
            <label className="field">
              <span>Notes</span>
              <textarea name="notes" />
            </label>
            <button className="btn btn-primary" type="submit">
              Save client
            </button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
