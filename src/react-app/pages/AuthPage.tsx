import { useEffect, useState, type FormEvent } from "react";
import { get, post } from "../api";
import { apiUrl } from "../lib/api-base";
import { SiteLoopMark } from "../components/Marks";
import { useSession } from "../session";
import { useTheme } from "../theme";

export function AuthPage() {
  const { refresh } = useSession();
  const { resolved, toggle } = useTheme();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    void get<{ google: boolean }>("/api/auth/providers")
      .then((providers) => setGoogleEnabled(Boolean(providers.google)))
      .catch(() => setGoogleEnabled(false));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      if (mode === "signup") {
        await post("/api/auth/signup", {
          name: String(form.get("name") || ""),
          companyName: String(form.get("companyName") || ""),
          email: String(form.get("email") || ""),
          password: String(form.get("password") || ""),
        });
      } else {
        await post("/api/auth/signin", {
          email: String(form.get("email") || ""),
          password: String(form.get("password") || ""),
        });
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function demo(workspace?: "leeds") {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/demo", workspace ? { workspace } : {});
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <div className="spread">
          <div className="brand-lockup" style={{ padding: 0, color: "var(--ink)" }}>
            <SiteLoopMark size={40} surface="auto" />
            <div>
              <strong>Site Loop</strong>
              <span>Field service workspace</span>
            </div>
          </div>
          <button className="btn" type="button" onClick={toggle}>
            {resolved === "dark" ? "Light" : "Dark"}
          </button>
        </div>
        <h1>{mode === "signin" ? "Sign in" : "Create workspace"}</h1>
        <p className="muted">
          {mode === "signin"
            ? "Open your contractor workspace, jobs and branded documents."
            : "Sign up is free. No card is required. You become the owner of a new workspace."}
        </p>
        {mode === "signin" ? (
          <p className="access-note">Invited? Open the one-time link first, set a password, then sign in here with the same email or phone.</p>
        ) : null}
        <form className="stack" onSubmit={onSubmit}>
          {mode === "signup" ? (
            <>
              <label className="field">
                <span>Your name</span>
                <input name="name" required />
              </label>
              <label className="field">
                <span>Company name</span>
                <input name="companyName" required />
              </label>
            </>
          ) : null}
          <label className="field">
            <span>{mode === "signin" ? "Email or phone" : "Email"}</span>
            <input name="email" type={mode === "signin" ? "text" : "email"} required defaultValue={mode === "signin" ? "demo@hemprod.co.ke" : ""} />
          </label>
          <label className="field">
            <span>Password</span>
            <input name="password" type="password" required minLength={8} defaultValue={mode === "signin" ? "HemprodDemo!" : ""} />
          </label>
          {error ? <div className="badge badge-danger">{error}</div> : null}
          <div className="auth-actions">
            <button className="btn btn-primary" disabled={busy} type="submit">
              {mode === "signin" ? "Sign in" : "Create isolated workspace"}
            </button>
            {googleEnabled ? (
              <button
                className="btn"
                disabled={busy}
                type="button"
                onClick={() => {
                  void fetch(apiUrl("/api/auth/sign-in/social"), {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ provider: "google", callbackURL: "/" }),
                  })
                    .then(async (response) => {
                      const data = (await response.json()) as { url?: string; message?: string };
                      if (!response.ok || !data.url) throw new Error(data.message || "Google sign-in is unavailable.");
                      window.location.href = data.url;
                    })
                    .catch((err) => setError(err instanceof Error ? err.message : "Google sign-in is unavailable."));
                }}
              >
                Continue with Google
              </button>
            ) : null}
            <button className="btn" disabled={busy} type="button" onClick={() => void demo()}>
              Sign in as Hemprod Demo
            </button>
            <button className="btn" disabled={busy} type="button" onClick={() => void demo("leeds")}>
              Sign in as Leeds Demo
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
              {mode === "signin" ? "Need a new workspace? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
