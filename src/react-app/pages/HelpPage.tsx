import { useState, type FormEvent } from "react";
import { post } from "../api";

export function HelpPage() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await post("/api/support", { subject, body });
      setDone("Thanks. Site Loop support has the request and can see your plan and usage.");
      setSubject("");
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the request.");
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Help</h1>
          <p className="page-sub">Send a support request to Site Loop. No payments are taken here.</p>
        </div>
      </div>
      <form className="card stack" onSubmit={onSubmit}>
        <label className="field">
          <span>Subject</span>
          <input value={subject} onChange={(event) => setSubject(event.target.value)} required minLength={3} />
        </label>
        <label className="field">
          <span>What do you need help with?</span>
          <textarea value={body} onChange={(event) => setBody(event.target.value)} required minLength={3} rows={5} />
        </label>
        {error ? <p className="muted">{error}</p> : null}
        {done ? <p>{done}</p> : null}
        <button className="btn btn-primary" type="submit">Send request</button>
      </form>
    </div>
  );
}
