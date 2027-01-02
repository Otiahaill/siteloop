import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useCache } from "../cache-context";
import { useOrgFormat } from "../lib/org-format";
import { DASHBOARD_TOUR_STEPS, SpotlightTour } from "../components/SpotlightTour";
import { DocBadge, JobBadge } from "../components/ui";
import { consumeProductTourRequest, peekProductTourRequest } from "../tour";
import { useSession } from "../session";

export function DashboardPage() {
  const { cache, revalidateDashboard, revalidateDocuments, revalidateJobs } = useCache();
  const { role } = useSession();
  const { money } = useOrgFormat();
  const data = cache.dashboard;
  const [tourOpen, setTourOpen] = useState(() => peekProductTourRequest());
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    void revalidateDashboard();
    void revalidateDocuments();
    void revalidateJobs();
  }, [revalidateDashboard, revalidateDocuments, revalidateJobs]);

  useEffect(() => {
    if (params.get("tour") === "1" || peekProductTourRequest()) {
      setTourOpen(true);
      if (params.get("tour") === "1") {
        const next = new URLSearchParams(params);
        next.delete("tour");
        setParams(next, { replace: true });
      }
    }
  }, [params, setParams]);

  if (!data) return <div className="record-list" aria-hidden="true" />;

  return (
    <div className="stack">
      {tourOpen ? (
        <SpotlightTour
          steps={DASHBOARD_TOUR_STEPS}
          onClose={() => {
            consumeProductTourRequest();
            setTourOpen(false);
          }}
        />
      ) : null}
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">Active site work, unpaid invoices and documents waiting on a client.</p>
        </div>
      </div>
      <div className="card dash-summary">
        <div className="dash-row">
          <span>Active jobs on site</span>
          <strong>{data.activeJobs}</strong>
        </div>
        <div className="dash-row">
          <span>Unpaid invoices</span>
          <strong className="mono">{money(data.unpaidInvoicesCents)}</strong>
        </div>
        <div className="dash-row">
          <span>Pending quotations</span>
          <strong>{data.pendingQuotations}</strong>
        </div>
      </div>
      <div className="grid-3 dash-kpis">
        <div className="card">
          <h3>ACTIVE JOBS ON SITE</h3>
          <div className="kpi">{data.activeJobs}</div>
        </div>
        <div className="card">
          <h3>UNPAID INVOICES</h3>
          <div className="kpi mono">{money(data.unpaidInvoicesCents)}</div>
        </div>
        <div className="card">
          <h3>PENDING QUOTATIONS</h3>
          <div className="kpi">{data.pendingQuotations}</div>
        </div>
      </div>
      {(cache.documents ?? []).some((doc) => {
        if (doc.type !== "quotation" || doc.status !== "approved") return false;
        const job = (cache.jobs ?? []).find((item) => item.id === doc.jobId);
        return !doc.jobId || !job || job.status === "lead" || job.status === "quoted";
      }) ? (
        <div className="card stack">
          <h3>APPROVED QUOTATIONS</h3>
          {(cache.documents ?? [])
            .filter((doc) => {
              if (doc.type !== "quotation" || doc.status !== "approved") return false;
              const job = (cache.jobs ?? []).find((item) => item.id === doc.jobId);
              return !doc.jobId || !job || job.status === "lead" || job.status === "quoted";
            })
            .map((doc) => (
              <button key={doc.id} className="btn" type="button" onClick={() => navigate(`/documents/${doc.id}`)}>
                {doc.number} · Start job from quote
              </button>
            ))}
        </div>
      ) : null}
      <div className="card dash-actions">
        <h3>QUICK ACTIONS</h3>
        <div className="toolbar">
          <button className="btn btn-primary" type="button" data-tour="create-job" onClick={() => navigate("/jobs?new=1")}>
            New job
          </button>
          <button className="btn" type="button" data-tour="assign-techs" onClick={() => navigate("/jobs")}>
            Assign technicians
          </button>
          <button className="btn" type="button" onClick={() => navigate("/documents/new?type=quotation")}>
            New quotation
          </button>
          <button className="btn" type="button" data-tour="build-pdf" onClick={() => navigate("/documents/new?type=invoice")}>
            New invoice
          </button>
          <button className="btn" type="button" onClick={() => navigate("/clients?new=1")}>
            New client
          </button>
          {role === "owner" ? (
            <button className="btn" type="button" data-tour="brand-studio" onClick={() => navigate("/brand")}>
              Brand Studio
            </button>
          ) : null}
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h3>RECENT JOBS</h3>
          <table className="table">
            <tbody>
              {data.recentJobs.map((job) => (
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
        <div className="card">
          <h3>RECENT DOCUMENTS</h3>
          <table className="table">
            <tbody>
              {data.recentDocuments.map((doc) => (
                <tr key={doc.id} onClick={() => navigate(`/documents/${doc.id}`)}>
                  <td className="mono">{doc.number}</td>
                  <td>{doc.title}</td>
                  <td>
                    <DocBadge status={doc.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link className="inline-link" to="/documents">Open register</Link>
        </div>
      </div>
    </div>
  );
}
