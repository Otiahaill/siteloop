import { Link, useNavigate } from "react-router-dom";
import { post } from "../api";
import { useSession } from "../session";
import { useTheme } from "../theme";
import { requestProductTour } from "../tour";

export function MorePage() {
  const { workspaces, organizationId, refresh, signOut, user, setOnboardingCompleted, role } = useSession();
  const { preference, setPreference, resolved, toggle } = useTheme();
  const navigate = useNavigate();

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">More</h1>
          <p className="page-sub">{user?.name}</p>
        </div>
      </div>
      <div className="card stack">
        <Link className="btn" to="/">
          Dashboard
        </Link>
        <Link className="btn" to="/jobs">
          Jobs
        </Link>
        <Link className="btn" to="/documents">
          Documents
        </Link>
        <Link className="btn" to="/clients">
          Clients
        </Link>
        <Link className="btn" to="/crew">
          Technicians
        </Link>
        <Link className="btn" to="/team">
          Team & seats
        </Link>
        <Link className="btn" to="/reviews">
          Reviews
        </Link>
        <Link className="btn" to="/job-proof">
          JobProof
        </Link>
        <Link className="btn" to="/forms">
          Forms
        </Link>
        <Link className="btn" to="/leads">
          Leads
        </Link>
        <Link className="btn" to="/help">
          Help
        </Link>
        {role === "owner" ? (
          <Link className="btn" to="/brand">
            Brand Studio & Settings
          </Link>
        ) : null}
        <button
          className="btn"
          type="button"
          onClick={() => {
            void post("/api/onboarding/replay").then(async () => {
              setOnboardingCompleted(false);
              await refresh();
            });
          }}
        >
          Replay onboarding
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            requestProductTour();
            navigate("/?tour=1");
          }}
        >
          Replay product tour
        </button>
        <button className="btn" type="button" onClick={toggle}>
          Switch to {resolved === "dark" ? "light" : "dark"} mode
        </button>
        <label className="field">
          <span>Theme preference</span>
          <select value={preference} onChange={(event) => setPreference(event.target.value as "light" | "dark" | "system")}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        {workspaces.length > 1 ? (
          <label className="field">
            <span>Workspace</span>
            <select
              value={organizationId ?? ""}
              onChange={(event) => {
                void post("/api/auth/switch", { organizationId: event.target.value }).then(() => refresh());
              }}
            >
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="muted">{workspaces[0]?.name}</p>
        )}
        <button className="btn btn-danger" type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}
