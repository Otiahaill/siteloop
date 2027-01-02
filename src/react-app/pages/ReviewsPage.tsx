import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api";
import { publicUrl } from "../lib/api-base";
import { useSession } from "../session";

type ReviewItem = {
  id: string;
  jobId: string;
  jobCode: string;
  jobTitle: string;
  rating: number;
  body: string;
  source: string;
  createdAt: string;
  technicians: { id: string; name: string }[];
};

type Reminder = {
  jobId: string;
  code: string;
  title: string;
  clientName: string;
  phone: string;
  email: string;
  reportUrl: string | null;
};

type ReviewsPayload = {
  average: number;
  count: number;
  reviews: ReviewItem[];
  technicians: { id: string; name: string; count: number; average: number }[];
  reminders: Reminder[];
  google: {
    enabled: boolean;
    label: string;
    connected: boolean;
    accountName: string;
    locationName: string;
    locationTitle: string;
  };
};

type GoogleReview = {
  name: string;
  reviewId: string;
  reviewer: string;
  rating: number;
  comment: string;
  reply: string;
  replyState: string;
};

function shareHref(kind: "whatsapp" | "sms" | "email", reminder: Reminder, url: string) {
  const text = `Please review ${reminder.code} ${reminder.title}: ${url}`;
  if (kind === "whatsapp") {
    const phone = reminder.phone.replace(/\D/g, "");
    return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
  }
  if (kind === "sms") return `sms:${reminder.phone}?body=${encodeURIComponent(text)}`;
  return `mailto:${reminder.email}?subject=${encodeURIComponent("Please review our work")}&body=${encodeURIComponent(text)}`;
}

export function ReviewsPage() {
  const { role } = useSession();
  const [data, setData] = useState<ReviewsPayload | null>(null);
  const [googleReviews, setGoogleReviews] = useState<GoogleReview[]>([]);
  const [rating, setRating] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [accounts, setAccounts] = useState<{ name: string; title: string }[]>([]);
  const [locations, setLocations] = useState<{ name: string; title: string }[]>([]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (rating) params.set("rating", rating);
    if (technicianId) params.set("technicianId", technicianId);
    if (source) params.set("source", source);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const text = params.toString();
    return text ? `/api/reviews?${text}` : "/api/reviews";
  }, [rating, technicianId, source, from, to]);

  async function load() {
    const payload = await get<ReviewsPayload>(query);
    setData(payload);
    if (payload.google.enabled && payload.google.connected && payload.google.locationName) {
      const google = await get<{ reviews: GoogleReview[] }>("/api/reviews/google");
      setGoogleReviews(google.reviews ?? []);
    }
    if (payload.google.enabled && payload.google.connected) {
      const listed = await get<{ accounts: { name: string; title: string }[]; locations: { name: string; title: string }[] }>(
        "/api/reviews/google/accounts",
      );
      setAccounts(listed.accounts ?? []);
      setLocations(listed.locations ?? []);
    }
  }

  useEffect(() => {
    void load().catch((error) => setNote(error instanceof Error ? error.message : "Could not load reviews."));
  }, [query]);

  if (!data) return <div className="muted">{note || "Loading reviews…"}</div>;

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Reviews</h1>
          <p className="page-sub">
            {data.count} review{data.count === 1 ? "" : "s"} · average {data.average || "—"}
          </p>
        </div>
      </div>
      {note ? <p className="muted">{note}</p> : null}
      <section className="card stack">
        <h3>FILTERS</h3>
        <div className="form-grid">
          <label className="field">
            <span>Rating</span>
            <select value={rating} onChange={(event) => setRating(event.target.value)}>
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((value) => (
                <option key={value} value={value}>
                  {value} stars
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Technician</span>
            <select value={technicianId} onChange={(event) => setTechnicianId(event.target.value)}>
              <option value="">All technicians</option>
              {data.technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Source</span>
            <select value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="">All sources</option>
              <option value="siteloop">Site Loop</option>
              <option value="google">Sent toward Google</option>
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
      </section>
      <section className="card">
        <h3>PER TECHNICIAN</h3>
        {data.technicians.length ? (
          data.technicians.map((tech) => (
            <div className="dash-row" key={tech.id}>
              <span>{tech.name}</span>
              <strong>
                {tech.average} · {tech.count}
              </strong>
            </div>
          ))
        ) : (
          <p className="muted">No technician ratings yet.</p>
        )}
      </section>
      <section className="card stack">
        <h3>ALL REVIEWS</h3>
        {data.reviews.length ? (
          data.reviews.map((review) => (
            <article className="review-card" key={review.id}>
              <strong>
                {"★".repeat(review.rating)}
                {"☆".repeat(5 - review.rating)}
              </strong>
              <p>{review.body || "No written review."}</p>
              <small className="muted">
                <Link to={`/jobs/${review.jobId}`}>{review.jobCode}</Link> · {review.jobTitle} ·{" "}
                {review.source === "google" ? "Google handoff" : "Site Loop"} · {new Date(review.createdAt).toLocaleDateString()}
                {review.technicians.length ? ` · ${review.technicians.map((tech) => tech.name).join(", ")}` : ""}
              </small>
            </article>
          ))
        ) : (
          <p className="muted">No reviews match these filters.</p>
        )}
      </section>
      <section className="card stack">
        <h3>REQUEST A REVIEW</h3>
        {data.reminders.length ? (
          data.reminders.map((reminder) => {
            const url = publicUrl(reminder.reportUrl);
            return (
              <div className="stack" key={reminder.jobId}>
                <strong>
                  {reminder.code} · {reminder.title}
                </strong>
                <p className="muted">{reminder.clientName || "No client linked"} · completed, no review yet</p>
                {url ? (
                  <div className="toolbar">
                    {(["whatsapp", "sms", "email"] as const).map((channel) => (
                      <a
                        key={channel}
                        className="btn"
                        href={shareHref(channel, reminder, url)}
                        onClick={() => void post("/api/reviews/requests", { jobId: reminder.jobId, channel })}
                      >
                        {channel === "whatsapp" ? "WhatsApp" : channel === "sms" ? "SMS" : "Email"}
                      </a>
                    ))}
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(url);
                        void post("/api/reviews/requests", { jobId: reminder.jobId, channel: "copy" });
                        setNote("Review link copied.");
                      }}
                    >
                      Copy link
                    </button>
                  </div>
                ) : (
                  <p className="muted">Approve the client report before requesting a review.</p>
                )}
              </div>
            );
          })
        ) : (
          <p className="muted">Every completed job already has a review.</p>
        )}
      </section>
      <section className="card stack">
        <h3>GOOGLE BUSINESS PROFILE</h3>
        {!data.google.enabled ? (
          <button className="btn" type="button" disabled>
            Connect Google (coming soon)
          </button>
        ) : role === "owner" && !data.google.connected ? (
          <a className="btn btn-primary" href="/api/reviews/google/connect">
            Connect Google
          </a>
        ) : (
          <p className="muted">{data.google.connected ? `Connected${data.google.locationTitle ? ` · ${data.google.locationTitle}` : ""}` : "Ask the owner to connect Google."}</p>
        )}
        {data.google.enabled && data.google.connected && role === "owner" ? (
          <div className="form-grid">
            <label className="field">
              <span>Account</span>
              <select
                value={data.google.accountName}
                onChange={(event) => {
                  void get<{ locations: { name: string; title: string }[] }>(`/api/reviews/google/accounts?account=${encodeURIComponent(event.target.value)}`).then(
                    (listed) => setLocations(listed.locations ?? []),
                  );
                }}
              >
                <option value="">Choose account</option>
                {accounts.map((account) => (
                  <option key={account.name} value={account.name}>
                    {account.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Location</span>
              <select
                defaultValue={data.google.locationName}
                onChange={(event) => {
                  const location = locations.find((item) => item.name === event.target.value);
                  if (!location) return;
                  void post("/api/reviews/google/location", {
                    accountName: data.google.accountName || accounts[0]?.name || "",
                    locationName: location.name,
                    locationTitle: location.title,
                  }).then(() => load());
                }}
              >
                <option value="">Choose location</option>
                {locations.map((location) => (
                  <option key={location.name} value={location.name}>
                    {location.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        {googleReviews.map((review) => (
          <article className="review-card" key={review.name || review.reviewId}>
            <strong>
              {review.reviewer} · {review.rating} stars
            </strong>
            <p>{review.comment || "No written review."}</p>
            {review.reply ? (
              <p className="muted">
                Reply · {review.replyState || "PENDING"} · {review.reply}
              </p>
            ) : null}
            <textarea
              value={replyDrafts[review.name] ?? review.reply}
              onChange={(event) => setReplyDrafts((current) => ({ ...current, [review.name]: event.target.value }))}
              placeholder="Reply to this Google review"
            />
            <button
              className="btn"
              type="button"
              onClick={() => {
                void post("/api/reviews/google/reply", { reviewName: review.name, comment: replyDrafts[review.name] || "" })
                  .then(() => load())
                  .catch((error) => setNote(error instanceof Error ? error.message : "Could not reply."));
              }}
            >
              Send reply
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}
