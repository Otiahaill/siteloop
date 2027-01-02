import type { ReactNode } from "react";
import type { DocumentStatus, JobStatus } from "../../shared/types";
import { DOCUMENT_STATUS_LABEL, JOB_STATUS_LABEL } from "../../shared/types";

export function JobBadge({ status }: { status: JobStatus }) {
  const tone =
    status === "in_progress" ? "badge-steel" : status === "completed" || status === "paid" ? "badge-emerald" : status === "quoted" ? "badge-amber" : "badge-muted";
  return <span className={`badge ${tone}`}>{JOB_STATUS_LABEL[status]}</span>;
}

export function DocBadge({ status }: { status: DocumentStatus }) {
  const tone =
    status === "paid" || status === "approved"
      ? "badge-emerald"
      : status === "overdue" || status === "declined"
        ? "badge-danger"
        : status === "sent"
          ? "badge-steel"
          : "badge-muted";
  return <span className={`badge ${tone}`}>{DOCUMENT_STATUS_LABEL[status]}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal" onClick={(event) => event.stopPropagation()}>
        <div className="spread" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, letterSpacing: 0, color: "var(--ink)", fontSize: 18 }}>{title}</h3>
          <button className="btn" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
