import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { Job, JobStatus } from "../../shared/types";
import { useOrgFormat } from "../lib/org-format";
import { JOB_STATUS_LABEL, JOB_STATUSES } from "../../shared/types";
import { post } from "../api";
import { useCache } from "../cache-context";
import { PendingSyncTag, isPending } from "../components/SyncStatus";
import { JobBadge, Modal, initials } from "../components/ui";

export function JobsPage() {
  const { cache, revalidateJobs, loadMoreJobs, revalidateClients, upsertJob } = useCache();
  const jobs = cache.jobs ?? [];
  const jobsReady = cache.jobs !== null;
  const clients = cache.clients ?? [];
  const [status, setStatus] = useState<JobStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get("new") === "1");
  const navigate = useNavigate();
  const { money } = useOrgFormat();

  useEffect(() => {
    void revalidateJobs({ status, q: query.trim() || undefined });
    void revalidateClients();
  }, [revalidateJobs, revalidateClients, status, query]);

  const filtered = useMemo(
    () =>
      jobs.filter((job) => {
        const matchesStatus = status === "all" || job.status === status;
        const hay = `${job.code} ${job.title} ${job.client?.companyName ?? ""} ${job.siteAddress}`.toLowerCase();
        return matchesStatus && hay.includes(query.toLowerCase());
      }),
    [jobs, status, query],
  );

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const created = await post<Job>("/api/jobs", {
      title: String(form.get("title") || ""),
      clientId: String(form.get("clientId") || "") || null,
      status: String(form.get("status") || "lead"),
      siteAddress: String(form.get("siteAddress") || ""),
      summary: String(form.get("summary") || ""),
      priority: String(form.get("priority") || "normal"),
    });
    upsertJob(created);
    setOpen(false);
    setParams({});
    navigate(`/jobs/${created.id}`);
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Pipeline</div>
          <h1 className="page-title">Jobs</h1>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
          New job
        </button>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Search jobs" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="tabs">
          <button className={`tab${status === "all" ? " active" : ""}`} type="button" onClick={() => setStatus("all")}>
            All
          </button>
          {JOB_STATUSES.map((item) => (
            <button key={item} className={`tab${status === item ? " active" : ""}`} type="button" onClick={() => setStatus(item)}>
              {JOB_STATUS_LABEL[item]}
            </button>
          ))}
        </div>
      </div>
      <div className="record-list">
        {filtered.map((job) => {
          const techs = job.technicians ?? [];
          const docs = job.documents ?? [];
          const billed = docs.filter((doc) => doc.type === "invoice").reduce((sum, doc) => sum + doc.totalCents, 0);
          return (
            <button key={job.id} className="record-card" type="button" onClick={() => navigate(`/jobs/${job.id}`)}>
              <div className="record-body">
                <div className="record-top">
                  <span className="mono">{job.code}</span>
                  <JobBadge status={job.status} />
                </div>
                <strong className="record-title">{job.title}</strong>
                <PendingSyncTag pending={isPending(job)} />
                <PendingSyncTag pending={isPending(job)} />
                <div className="record-sub">
                  {job.client?.companyName ?? "No client"} · {job.siteAddress || "Site TBC"}
                </div>
                <div className="record-foot">
                  <div className="avatar-stack">
                    {techs.slice(0, 3).map((tech) => (
                      <span key={tech.id} className="avatar" title={tech.name}>
                        {initials(tech.name)}
                      </span>
                    ))}
                    <span className="muted">{techs.length} crew</span>
                  </div>
                  <div className="record-meta">
                    <span>{docs.length} {docs.length === 1 ? "doc" : "docs"}</span>
                    <span className="mono">{billed ? money(billed) : "—"}</span>
                  </div>
                </div>
              </div>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </button>
          );
        })}
        {jobsReady && !filtered.length ? <div className="empty">No jobs in this view.</div> : null}
      </div>
      {cache.jobsNextCursor ? (
        <button
          className="btn"
          type="button"
          disabled={loadingMore}
          onClick={() => {
            setLoadingMore(true);
            void loadMoreJobs({ status, q: query.trim() || undefined }).finally(() => setLoadingMore(false));
          }}
        >
          {loadingMore ? "Loading…" : "Load more jobs"}
        </button>
      ) : null}
      {open ? (
        <Modal
          title="Create job"
          onClose={() => {
            setOpen(false);
            setParams({});
          }}
        >
          <form className="stack" onSubmit={(event) => void createJob(event)}>
            <label className="field">
              <span>Title</span>
              <input name="title" required />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Client</span>
                <select name="clientId">
                  <option value="">Unassigned</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.companyName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Status</span>
                <select name="status" defaultValue="lead">
                  {JOB_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {JOB_STATUS_LABEL[item]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span>Site address</span>
              <input name="siteAddress" />
            </label>
            <label className="field">
              <span>Summary</span>
              <textarea name="summary" />
            </label>
            <label className="field">
              <span>Priority</span>
              <select name="priority" defaultValue="normal">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </label>
            <button className="btn btn-primary" type="submit">
              Create job
            </button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
