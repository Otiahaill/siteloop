import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatDate } from "../../shared/money";
import type { Branding, DocumentRecord, Job } from "../../shared/types";
import { AVAILABILITY_LABEL } from "../../shared/types";
import { del, patch, post } from "../api";
import { useCache } from "../cache-context";
import { DocumentPreview } from "../components/DocumentPreview";
import { JobBadge, initials } from "../components/ui";
import { PdfToast } from "../components/PdfToast";
import { JobProofPanel } from "../components/JobProofPanel";
import { savePdf } from "../lib/pdf-actions";
import { useSession } from "../session";

export function JobDetailPage() {
  const { id } = useParams();
  const { branding } = useSession();
  const { cache, revalidateJob, revalidateTechnicians, upsertJob } = useCache();
  const navigate = useNavigate();
  const job = (id && (cache.jobsById[id] || cache.jobs?.find((item) => item.id === id))) || null;
  const roster = cache.technicians ?? [];
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [tab, setTab] = useState<"job" | "proof" | "billing">("job");

  useEffect(() => {
    if (!id) return;
    void revalidateJob(id);
    void revalidateTechnicians();
  }, [id, revalidateJob, revalidateTechnicians]);

  if (!job || !branding) return <div className="record-list" aria-hidden="true" />;

  const invoice = job.documents?.find((doc) => doc.type === "invoice") ?? job.documents?.[0] ?? null;
  const assignedIds = new Set(job.technicians?.map((tech) => tech.id));

  return (
    <div className="stack">
    <PdfToast message={pdfNote} onClose={() => setPdfNote(null)} />
    <div className="topbar">
        <div>
          <div className="crumbs">
            Jobs / <span className="mono">{job.code}</span>
          </div>
          <div className="row">
            <h1 className="page-title mono">{job.code}</h1>
            <JobBadge status={job.status} />
          </div>
          <p className="page-sub">{job.title}</p>
        </div>
        <div className="toolbar desktop-only">
          <button className="btn" type="button" onClick={() => navigate(`/documents/new?type=invoice&jobId=${job.id}`)}>
            New invoice
          </button>
          <select
            value={job.status}
            onChange={(event) => {
              const status = event.target.value as Job["status"];
              upsertJob({ ...job, status });
              void patch<Job>(`/api/jobs/${job.id}`, { status }).then(upsertJob);
            }}
          >
            <option value="lead">Lead</option>
            <option value="quoted">Quoted</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      <div className="status-pills" role="tablist" aria-label="Job status">
        {(["lead", "quoted", "in_progress", "completed", "paid"] as const).map((status) => (
          <button
            key={status}
            className={`btn${job.status === status ? " on" : ""}`}
            type="button"
            onClick={() => {
              upsertJob({ ...job, status });
              void patch<Job>(`/api/jobs/${job.id}`, { status }).then(upsertJob);
            }}
          >
            {status === "in_progress" ? "In Progress" : status[0].toUpperCase() + status.slice(1)}
          </button>
        ))}
      </div>
      <div className="job-tabs" role="tablist" aria-label="Job sections">
        {([
          ["job", "Job"],
          ["proof", "Evidence"],
          ["billing", "Billing"],
        ] as const).map(([id, label]) => (
          <button key={id} className={tab === id ? "on" : ""} type="button" onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className={tab === "proof" ? "stack" : "stack mobile-hide-pane"}>
        <JobProofPanel job={job} onChange={upsertJob} />
      </div>

      <div className={`grid-2${tab === "job" ? "" : " mobile-hide-pane"}`}>
        <div className="stack">
          <section className="card">
            <h3>CLIENT DETAILS</h3>
            {job.client ? (
              <>
                <h2 style={{ letterSpacing: 0, color: "var(--ink)", fontSize: 22 }}>{job.client.companyName}</h2>
                <p className="muted">{job.client.address}</p>
                <p className="mono">VAT: {job.client.kraPin}</p>
                <p>{job.client.email}</p>
                <p className="mono">{job.client.phone}</p>
              </>
            ) : (
              <p className="muted">No client linked.</p>
            )}
          </section>
          <section className="card">
            <h3>ASSIGNED TECHNICIANS</h3>
            <div className="tech-grid">
              {job.technicians?.map((tech) => (
                <div className="tech-card" key={tech.id}>
                  <div className="row">
                    <div className="avatar">{initials(tech.name)}</div>
                    <div>
                      <strong>{tech.name}</strong>
                      <div>
                        <span className="badge badge-steel">{tech.trade}</span>
                      </div>
                      <div className="muted">{AVAILABILITY_LABEL[tech.availability]}</div>
                    </div>
                  </div>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      void del<Job>(`/api/jobs/${job.id}/assign/${tech.id}`).then(upsertJob);
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div className="stack" style={{ marginTop: 12 }}>
              {roster
                .filter((tech) => !assignedIds.has(tech.id))
                .map((tech) => (
                  <button
                    key={tech.id}
                    className="btn"
                    type="button"
                    onClick={() => {
                      void post<Job>(`/api/jobs/${job.id}/assign`, { technicianId: tech.id }).then(upsertJob);
                    }}
                  >
                    Assign {tech.name} · {tech.trade}
                  </button>
                ))}
            </div>
          </section>
          <section className="card">
            <h3>JOB SUMMARY</h3>
            <p>{job.summary}</p>
            <p className="muted">{job.siteNotes}</p>
            <p className="muted">
              Created {formatDate(job.createdAt)} · Priority: {job.priority}
            </p>
            <p>{job.siteAddress}</p>
          </section>
          <section className="card">
            <h3>LINKED DOCUMENTS</h3>
            {job.documents?.map((doc) => (
              <div className="spread" key={doc.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                <Link to={`/documents/${doc.id}`}>
                  <span className="mono">{doc.number}</span> {doc.title}
                </Link>
              </div>
            ))}
          </section>
        </div>
        <div className="stack desktop-only">
          <PreviewPane invoice={invoice} branding={branding} job={job} onPdfDone={(msg) => setPdfNote(msg)} />
        </div>
      </div>
      <div className={tab === "billing" ? "stack job-billing-mobile" : "stack job-billing-mobile mobile-hide-pane"}>
        <PreviewPane invoice={invoice} branding={branding} job={job} onPdfDone={(msg) => setPdfNote(msg)} />
      </div>
      <button
        className="btn btn-primary mobile-generate"
        type="button"
        onClick={() => {
          if (invoice) {
            void savePdf(`${invoice.number}.pdf`, invoice, branding, job, job.technicians ?? [])
              .then((result) => setPdfNote(result.message))
              .catch((error) => setPdfNote(error instanceof Error ? error.message : "Could not generate the PDF."));
          } else navigate(`/documents/new?type=job_card&jobId=${job.id}`);
        }}
      >
        Generate PDF
      </button>
    </div>
  );
}

function PreviewPane({ invoice, branding, job, onPdfDone }: { invoice: DocumentRecord | null; branding: Branding; job: Job; onPdfDone: (message: string) => void }) {
  if (!invoice) {
    return (
      <div className="card">
        <h3>LIVE INVOICE PREVIEW (A4)</h3>
        <p className="muted">No document linked yet.</p>
        <Link className="btn btn-primary" to={`/documents/new?type=invoice&jobId=${job.id}`}>
          Create invoice
        </Link>
      </div>
    );
  }
  return (
    <div className="preview-shell">
      <div className="preview-toolbar">
        <strong>LIVE INVOICE PREVIEW (A4)</strong>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => {
            void savePdf(`${invoice.number}.pdf`, invoice, branding, job, job.technicians ?? [])
              .then((result) => onPdfDone(result.message))
              .catch((error) => onPdfDone(error instanceof Error ? error.message : "Could not generate the PDF."));
          }}
        >
          Generate PDF
        </button>
      </div>
      <div className="a4-scale">
        <div className="a4-clip">
          <DocumentPreview document={invoice} branding={branding} job={job} technicians={job.technicians} />
        </div>
      </div>
    </div>
  );
}
