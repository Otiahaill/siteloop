import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PROOF_STATUS_LABEL } from "../../shared/types";
import { useCache } from "../cache-context";
import { JobBadge } from "../components/ui";

export function JobProofPage() {
  const { cache, revalidateJobs } = useCache();
  const jobs = cache.jobs ?? [];
  const [filter, setFilter] = useState<"all" | "submitted" | "approved" | "draft">("all");
  const navigate = useNavigate();

  useEffect(() => {
    void revalidateJobs({ all: true });
  }, [revalidateJobs]);

  const rows = useMemo(
    () =>
      jobs.filter((job) => {
        const status = job.proof?.status ?? "draft";
        return filter === "all" || status === filter;
      }),
    [jobs, filter],
  );

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">JobProof</h1>
          <p className="page-sub">Completion proof for each job, ready for the client report.</p>
        </div>
      </div>
      <div className="toolbar">
        {(["all", "draft", "submitted", "approved"] as const).map((item) => (
          <button key={item} className={`tab${filter === item ? " active" : ""}`} type="button" onClick={() => setFilter(item)}>
            {item === "all" ? "All" : PROOF_STATUS_LABEL[item]}
          </button>
        ))}
      </div>
      <div className="record-list">
        {rows.map((job) => (
          <button key={job.id} className="record-card" type="button" onClick={() => navigate(`/jobs/${job.id}`)}>
            <div className="record-body">
              <div className="record-top">
                <span className="mono">{job.code}</span>
                <JobBadge status={job.status} />
              </div>
              <strong className="record-title">{job.title}</strong>
              <div className="record-sub">
                {job.client?.companyName ?? "No client"} · {PROOF_STATUS_LABEL[job.proof?.status ?? "draft"]}
              </div>
            </div>
            <span className="chevron" aria-hidden="true">›</span>
          </button>
        ))}
        {cache.jobs && !rows.length ? <div className="empty">No job proof in this view.</div> : null}
      </div>
    </div>
  );
}
