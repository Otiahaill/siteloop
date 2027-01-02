import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useOrgFormat } from "../lib/org-format";
import type { DocumentRecord, DocumentStatus, DocumentType } from "../../shared/types";
import { DOCUMENT_STATUS_LABEL, DOCUMENT_STATUSES, DOCUMENT_TYPE_LABEL, DOCUMENT_TYPES } from "../../shared/types";
import { patch, post } from "../api";
import { useCache } from "../cache-context";
import { PendingSyncTag, isPending } from "../components/SyncStatus";
import { DocBadge } from "../components/ui";

export function DocumentsPage() {
  const { cache, revalidateDocuments, upsertDocument } = useCache();
  const docs = cache.documents ?? [];
  const [type, setType] = useState<DocumentType | "all">("all");
  const [status, setStatus] = useState<DocumentStatus | "all">("all");
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { money, date } = useOrgFormat();

  useEffect(() => {
    void revalidateDocuments();
  }, [revalidateDocuments]);

  const filtered = useMemo(
    () =>
      docs.filter((doc) => {
        const hay = `${doc.number} ${doc.title}`.toLowerCase();
        return (type === "all" || doc.type === type) && (status === "all" || doc.status === status) && hay.includes(query.toLowerCase());
      }),
    [docs, type, status, query],
  );

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Register</div>
          <h1 className="page-title">Documents</h1>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => navigate("/documents/new")}>
          New document
        </button>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Search number or title" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select value={type} onChange={(event) => setType(event.target.value as DocumentType | "all")}>
          <option value="all">All types</option>
          {DOCUMENT_TYPES.map((item) => (
            <option key={item} value={item}>
              {DOCUMENT_TYPE_LABEL[item]}
            </option>
          ))}
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value as DocumentStatus | "all")}>
          <option value="all">All statuses</option>
          {DOCUMENT_STATUSES.map((item) => (
            <option key={item} value={item}>
              {DOCUMENT_STATUS_LABEL[item]}
            </option>
          ))}
        </select>
      </div>
      <div className="record-list mobile-docs">
        {filtered.map((doc) => (
          <button key={doc.id} className="record-card" type="button" onClick={() => navigate(`/documents/${doc.id}`)}>
            <div className="record-body">
              <div className="record-top">
                <span className="mono">{doc.number}</span>
                <DocBadge status={doc.status} />
              </div>
              <strong className="record-title">{doc.title}</strong>
              <PendingSyncTag pending={isPending(doc)} />
              <div className="record-sub">{DOCUMENT_TYPE_LABEL[doc.type]}</div>
              <div className="record-foot">
                <span className="muted">{date(doc.issueDate)}</span>
                <span className="mono">{doc.totalCents ? money(doc.totalCents) : "—"}</span>
              </div>
            </div>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </button>
        ))}
        {!filtered.length ? <div className="empty">No documents in this view.</div> : null}
      </div>
      <div className="card desktop-docs table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Title</th>
              <th>Type</th>
              <th>Status</th>
              <th>Total</th>
              <th>Date</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((doc) => (
              <tr key={doc.id}>
                <td className="mono" onClick={() => navigate(`/documents/${doc.id}`)}>
                  {doc.number}
                </td>
                <td onClick={() => navigate(`/documents/${doc.id}`)}>{doc.title}</td>
                <td><PendingSyncTag pending={isPending(doc)} /></td>
                <td>{DOCUMENT_TYPE_LABEL[doc.type]}</td>
                <td>
                  <select
                    value={doc.status}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      const next = event.target.value as DocumentStatus;
                      upsertDocument({ ...doc, status: next });
                      void patch<DocumentRecord>(`/api/documents/${doc.id}`, { status: next }).then(upsertDocument);
                    }}
                  >
                    {DOCUMENT_STATUSES.map((item) => (
                      <option key={item} value={item}>
                        {DOCUMENT_STATUS_LABEL[item]}
                      </option>
                    ))}
                  </select>
                  <DocBadge status={doc.status} />
                </td>
                <td className="mono">{doc.totalCents ? money(doc.totalCents) : "—"}</td>
                <td>{date(doc.issueDate)}</td>
                <td>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      void post<DocumentRecord>(`/api/documents/${doc.id}/duplicate`).then((copy) => {
                        upsertDocument(copy);
                        navigate(`/documents/${copy.id}`);
                      });
                    }}
                  >
                    Duplicate
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
