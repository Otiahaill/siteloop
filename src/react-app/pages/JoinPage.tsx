import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { get, post } from "../api";
import { AppBrandMark } from "../components/Marks";
import { useSession } from "../session";

type InvitePreview = {
  name: string;
  role: string;
  phone: string;
  email: string;
  organizationName: string;
  expiresAt: string;
};

export function JoinPage() {
  const { token } = useParams();
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    void get<InvitePreview>(`/api/invites/${token}`)
      .then(setInvite)
      .catch((err) => setError(err instanceof Error ? err.message : "This invite is not valid."));
  }, [token]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      await post(`/api/invites/${token}/accept`, {
        password: String(form.get("password") || ""),
        email: String(form.get("email") || "") || undefined,
        phone: String(form.get("phone") || "") || undefined,
      });
      await refresh();
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept this invite.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <div className="brand-lockup" style={{ padding: 0, color: "var(--ink)" }}>
          <AppBrandMark size={40} surface="auto" />
          <div>
            <strong>Site Loop</strong>
            <span>TEAM INVITE</span>
          </div>
        </div>
        <h1>Join {invite?.organizationName || "the workspace"}</h1>
        {invite ? (
          <p className="muted">
            {invite.name}, you have been invited as a {invite.role}. Set a password now. After that, sign in on the main Site Loop page with this email or phone.
            {invite.role === "technician" ? " You will open the technician workspace." : " You will open the manager workspace."}
          </p>
        ) : (
          <p className="muted">{error || "Checking this invite…"}</p>
        )}
        {invite ? (
          <form className="stack" onSubmit={(event) => void onSubmit(event)}>
            <label className="field">
              <span>Email</span>
              <input name="email" type="email" required={!invite.email} defaultValue={invite.email} />
            </label>
            <label className="field">
              <span>Phone</span>
              <input name="phone" defaultValue={invite.phone} />
            </label>
            <label className="field">
              <span>Password</span>
              <input name="password" type="password" required minLength={8} />
            </label>
            {error ? <div className="badge badge-danger">{error}</div> : null}
            <button className="btn btn-primary" disabled={busy} type="submit">
              Create account
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
