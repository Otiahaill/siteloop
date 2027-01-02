import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { JobTask } from "../../shared/types";
import { apiUrl } from "../lib/api-base";

type ReportPayload = {
  token: string;
  business: string;
  phone: string;
  googleReviewUrl: string;
  logoUrl: string | null;
  title: string;
  ref: string;
  date: string;
  workNotes: string;
  tasks: JobTask[];
  alreadyReviewed: boolean;
};

function formatDay(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function ClientReportPage() {
  const { token } = useParams();
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [error, setError] = useState("");
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    void fetch(apiUrl(`/api/public/reports/${token}`))
      .then(async (response) => {
        const data = (await response.json()) as ReportPayload & { error?: string };
        if (!response.ok) throw new Error(data.error || "Report not found");
        setReport(data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Report not found"));
  }, [token]);

  async function send(toGoogle: boolean) {
    if (!token || !report) return;
    if (!rating) {
      setNote("Please tap a star rating first.");
      return;
    }
    let extra = "";
    if (toGoogle) {
      if (report.googleReviewUrl) {
        void navigator.clipboard.writeText(review).catch(() => undefined);
        window.open(report.googleReviewUrl, "_blank");
        extra = " On Google, paste your comment, choose your stars and post.";
      } else {
        extra = " The Google link is not set up yet.";
      }
    }
    const response = await fetch(apiUrl(`/api/public/reports/${token}/review`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rating,
        review,
        sentToGoogle: toGoogle,
        tasks: report.tasks.map((task) => ({ taskId: task.id, name: task.name, comment: comments[task.id] || "" })),
      }),
    });
    setNote((response.ok ? "Thank you. Site Loop received your review." : "Your review has not reached Site Loop. Please try again.") + extra);
  }

  if (error) return <div className="client-report"><p className="muted">{error}</p></div>;
  if (!report) return <div className="client-report"><p className="muted">Loading report…</p></div>;

  const wa = report.phone.replace(/\D/g, "");
  const smsBody = encodeURIComponent(`Hi ${report.business}, about job ${report.ref}.`);

  return (
    <div className="client-report">
      <header className="client-bar">
        <b>{report.business.split(" ")[0]}</b>
        <span>
          {report.logoUrl ? <img src={apiUrl(report.logoUrl)} alt="" width={28} height={28} /> : null}
          SiteLoop
        </span>
      </header>
      <main>
        <section className="done">
          <h1>✓ Your job is complete</h1>
          <p>Thank you for choosing {report.business.split(" ")[0]}.</p>
        </section>
        <section>
          <h2>{report.title}</h2>
          <p>
            Reference {report.ref}
            <br />
            Completed {formatDay(report.date)}
            <br />
            {report.tasks.length} task{report.tasks.length === 1 ? "" : "s"}
          </p>
        </section>
        {report.tasks.map((task, index) => (
          <section key={task.id}>
            <h2>
              {index + 1}. {task.name}
            </h2>
            <div className="two">
              <figure>
                {task.beforeUrl ? (
                  <button type="button" onClick={() => setPreview(task.beforeUrl)}>
                    <img src={apiUrl(task.beforeUrl)} alt={`${task.name}, Before`} />
                  </button>
                ) : (
                  <div className="no-photo">No photo</div>
                )}
                <figcaption>Before</figcaption>
              </figure>
              <figure>
                {task.afterUrl ? (
                  <button type="button" onClick={() => setPreview(task.afterUrl)}>
                    <img src={apiUrl(task.afterUrl)} alt={`${task.name}, After`} />
                  </button>
                ) : (
                  <div className="no-photo">No photo</div>
                )}
                <figcaption>After</figcaption>
              </figure>
            </div>
            <ul>
              {task.workDone.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <textarea
              maxLength={500}
              placeholder="Comment on this task (optional)"
              value={comments[task.id] || ""}
              onChange={(event) => setComments((current) => ({ ...current, [task.id]: event.target.value }))}
            />
          </section>
        ))}
        <section>
          <h2>Leave a review</h2>
          <div className="stars">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" className="star" aria-label={`${value} stars`} onClick={() => setRating(value)}>
                {value <= rating ? "★" : "☆"}
              </button>
            ))}
          </div>
          <textarea maxLength={500} placeholder="Tell us how it went" value={review} onChange={(event) => setReview(event.target.value)} />
          <button className="btn-main" type="button" onClick={() => void send(true)}>
            Send to SiteLoop and Google
          </button>
          <button className="btn-plain" type="button" onClick={() => void send(false)}>
            Send to SiteLoop only
          </button>
          {note ? <p role="status">{note}</p> : null}
          <div className="two">
            <a className="btn-plain contact wa" href={`https://wa.me/${wa}?text=${smsBody}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${report.business}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2">
                <path d="M3 21l1.7-4.9A9 9 0 1 1 8 19.4z" />
                <path fill="#fff" stroke="none" d="M8.5 7.5h1.8l.9 2.3-1 1.1c.8 1.5 1.9 2.6 3.5 3.4l1-1.1 2.2 1v1.4c-.5 1-1.5 1.4-2.6 1.2-3.4-.7-5.9-3.3-6.5-6.5-.1-1.2.1-2.1.7-2.8z" />
              </svg>
              WhatsApp {report.business.split(" ")[0]}
            </a>
            <a className="btn-plain contact" href={`sms:${report.phone}?body=${smsBody}`} aria-label={`SMS ${report.business}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                <path d="M3 4h18v13H8l-5 4z" />
                <path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" strokeLinecap="round" strokeWidth="3" />
              </svg>
              SMS {report.business.split(" ")[0]}
            </a>
          </div>
        </section>
      </main>
      {preview ? (
        <dialog open className="photo-dialog" onClick={() => setPreview(null)}>
          <img src={apiUrl(preview)} alt="" />
        </dialog>
      ) : null}
    </div>
  );
}
