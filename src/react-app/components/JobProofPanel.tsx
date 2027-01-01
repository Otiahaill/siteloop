import { useState } from "react";
import type { Job, JobProof, JobReview, JobTask } from "../../shared/types";
import { PROOF_STATUS_LABEL } from "../../shared/types";
import { patch, post } from "../api";
import { apiUrl } from "../lib/api-base";

export function JobProofPanel({ job, onChange }: { job: Job; onChange: (job: Job) => void }) {
  const proof = job.proof;
  const tasks = job.tasks ?? [];
  const reviews = job.reviews ?? [];
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const reportUrl = proof?.reportUrl ? `${window.location.origin}${proof.reportUrl}` : "";

  async function saveProof(patchBody: Partial<JobProof>) {
    const updated = await patch<Job>(`/api/field/jobs/${job.id}/proof`, patchBody);
    onChange({ ...job, ...updated });
  }

  async function saveTask(task: JobTask, body: Record<string, unknown>) {
    const updated = await patch<Job>(`/api/field/tasks/${task.id}`, body);
    onChange({ ...job, ...updated });
  }

  return (
    <section className="card stack">
      <div className="spread">
        <h3>JOB PROOF</h3>
        {proof ? <span className="badge badge-steel">{PROOF_STATUS_LABEL[proof.status]}</span> : null}
      </div>
      <p className="muted">Technician captures before and after photos per task. Review, amend, then approve the client report.</p>
      {tasks.map((task, index) => (
        <div className="proof-task" key={task.id}>
          <strong>
            {index + 1}. {task.name}
          </strong>
          <div className="two">
            <figure>
              {task.beforeUrl ? <img src={apiUrl(task.beforeUrl)} alt="Before" /> : <div className="no-photo">No before photo</div>}
              <figcaption>Before</figcaption>
            </figure>
            <figure>
              {task.afterUrl ? <img src={apiUrl(task.afterUrl)} alt="After" /> : <div className="no-photo">No after photo</div>}
              <figcaption>After</figcaption>
            </figure>
          </div>
          <label className="field">
            <span>Work done, one per line</span>
            <textarea
              defaultValue={task.workDone.join("\n")}
              onBlur={(event) => {
                const workDone = event.target.value.split("\n").map((line) => line.trim()).filter(Boolean);
                void saveTask(task, { workDone, done: true });
              }}
            />
          </label>
        </div>
      ))}
      <label className="field">
        <span>Work notes</span>
        <textarea
          defaultValue={proof?.workNotes ?? ""}
          onBlur={(event) => void saveProof({ workNotes: event.target.value })}
        />
      </label>
      <label className="taskrow">
        <input
          type="checkbox"
          checked={Boolean(proof?.safetyAreaSafe)}
          onChange={(event) => void saveProof({ safetyAreaSafe: event.target.checked })}
        />
        <span>Work area left safe and tidy</span>
      </label>
      <label className="taskrow">
        <input
          type="checkbox"
          checked={Boolean(proof?.safetyToolsAccounted)}
          onChange={(event) => void saveProof({ safetyToolsAccounted: event.target.checked })}
        />
        <span>Tools and materials accounted for</span>
      </label>
      <div className="toolbar">
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy || proof?.status === "approved"}
          onClick={() => {
            setBusy(true);
            void post<{ reportUrl: string | null }>(`/api/jobs/${job.id}/proof/approve`)
              .then(async () => {
                const refreshed = await fetch(apiUrl(`/api/jobs/${job.id}`), { credentials: "include" }).then((response) => response.json() as Promise<Job>);
                onChange(refreshed);
                setNote("Approved. The client report link is ready.");
              })
              .catch((error) => setNote(error instanceof Error ? error.message : "Could not approve."))
              .finally(() => setBusy(false));
          }}
        >
          {proof?.status === "approved" ? "Client report approved" : "Approve client report"}
        </button>
        {reportUrl ? (
          <>
            <a className="btn" href={proof?.reportUrl || "#"} target="_blank" rel="noreferrer">
              Open client report
            </a>
            <button
              className="btn"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(reportUrl);
                setNote("Client report link copied.");
              }}
            >
              Copy report link
            </button>
          </>
        ) : null}
      </div>
      {note ? <p className="muted">{note}</p> : null}
      <div>
        <h3>REVIEWS</h3>
        {reviews.length ? (
          reviews.map((review: JobReview) => (
            <div key={review.id} className="review-card">
              <strong>
                {"★".repeat(review.rating)}
                {"☆".repeat(5 - review.rating)}
              </strong>
              <p>{review.body || "No written review."}</p>
              {review.comments.map((comment) => (
                <p className="muted" key={comment.id}>
                  {comment.taskName}: {comment.comment}
                </p>
              ))}
              <small className="muted">
                {new Date(review.createdAt).toLocaleString()}
                {review.sentToGoogle ? " · also sent toward Google" : " · Site Loop only"}
              </small>
            </div>
          ))
        ) : (
          <p className="muted">No client review yet.</p>
        )}
      </div>
    </section>
  );
}
