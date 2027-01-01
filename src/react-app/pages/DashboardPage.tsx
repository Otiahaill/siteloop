import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { formatKes } from "../../shared/money";
import { useCache } from "../cache-context";
import { DASHBOARD_TOUR_STEPS, SpotlightTour } from "../components/SpotlightTour";
import { DocBadge, JobBadge } from "../components/ui";
import { consumeProductTourRequest, peekProductTourRequest } from "../tour";
import { useSession } from "../session";

export function DashboardPage() {
  const { cache, revalidateDashboard } = useCache();
  const { role } = useSession();
  const data = cache.dashboard;
  const [tourOpen, setTourOpen] = useState(() => peekProductTourRequest());
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    void revalidateDashboard();
  }, [revalidateDashboard]);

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
      <div className="grid-3">
        <div className="card">
          <h3>ACTIVE JOBS ON SITE</h3>
          <div className="kpi">{data.activeJobs}</div>
        </div>
        <div className="card">
          <h3>UNPAID INVOICES</h3>
          <div className="kpi mono">{formatKes(data.unpaidInvoicesCents)}</div>
        </div>
        <div className="card">
          <h3>PENDING QUOTATIONS</h3>
          <div className="kpi">{data.pendingQuotations}</div>
        </div>
      </div>
      <div className="card">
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
          <div className="mobile-record-list">
            {data.recentJobs.map((job) => (
              <button key={job.id} className="record-card" type="button" onClick={() => navigate(`/jobs/${job.id}`)}>
                <div className="record-body">
                  <div className="record-top">
                    <span className="mono">{job.code}</span>
                    <JobBadge status={job.status} />
                  </div>
                  <strong className="record-title">{job.title}</strong>
                </div>
                <span className="chevron" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
          <table className="table desktop-table">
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
          <div className="mobile-record-list">
            {data.recentDocuments.map((doc) => (
              <button key={doc.id} className="record-card" type="button" onClick={() => navigate(`/documents/${doc.id}`)}>
                <div className="record-body">
                  <div className="record-top">
                    <span className="mono">{doc.number}</span>
                    <DocBadge status={doc.status} />
                  </div>
                  <strong className="record-title">{doc.title}</strong>
                </div>
                <span className="chevron" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
          <table className="table desktop-table">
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
