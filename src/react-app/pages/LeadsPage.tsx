import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api";

type Lead = {
  id: string;
  name: string;
  phone: string;
  email: string;
  service: string;
  message: string;
  source: string;
  utmSource: string;
  utmCampaign: string;
  referrer: string;
  status: string;
  createdAt: string;
};

export function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [note, setNote] = useState("");

  async function load() {
    setLeads(await get<Lead[]>("/api/leads"));
  }

  useEffect(() => {
    void load().catch((error) => setNote(error instanceof Error ? error.message : "Could not load leads."));
  }, []);

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Leads</h1>
          <p className="page-sub"><Link to="/forms">Back to forms</Link></p>
        </div>
      </div>
      {note ? <p className="muted">{note}</p> : null}
      {leads.length ? leads.map((lead) => (
        <article className="card stack" key={lead.id}>
          <strong>{lead.name || "Unnamed lead"}</strong>
          <p className="muted">{lead.phone} {lead.email}</p>
          <p>{lead.service || "No service named"}</p>
          <p>{lead.message}</p>
          <small className="muted">
            {lead.source || "form"}
            {lead.utmSource ? ` · ${lead.utmSource}` : ""}
            {lead.utmCampaign ? ` · ${lead.utmCampaign}` : ""}
            {lead.referrer ? ` · ${lead.referrer}` : ""}
            {` · ${lead.status}`}
          </small>
          <div className="toolbar">
            <button className="btn" type="button" onClick={() => void post(`/api/leads/${lead.id}/convert`, { mode: "client" }).then(load)}>
              Convert to client
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void post(`/api/leads/${lead.id}/convert`, { mode: "job" }).then(load)}>
              Convert to job
            </button>
          </div>
        </article>
      )) : <div className="card muted">No leads yet.</div>}
    </div>
  );
}
