import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Briefcase,
  Building2,
  FileText,
  LayoutDashboard,
  MoreHorizontal,
  Palette,
  Star,
  UserPlus,
  Wrench,
} from "lucide-react";
import { post } from "../api";
import { AppBrandMark } from "../components/Marks";
import { initials } from "../components/ui";
import { useSession } from "../session";
import { SyncStatusPill } from "../components/SyncStatus";
import { useTheme } from "../theme";

const desktopLinks = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/jobs", label: "Jobs", icon: Briefcase },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/clients", label: "Clients", icon: Building2 },
  { to: "/crew", label: "Technicians", icon: Wrench },
  { to: "/team", label: "Team", icon: UserPlus },
  { to: "/reviews", label: "Reviews", icon: Star },
  { to: "/forms", label: "Forms", icon: FileText },
  { to: "/job-proof", label: "JobProof", icon: Briefcase },
  { to: "/brand", label: "Brand Studio", icon: Palette },
];

const DETAIL = [/^\/jobs\/[^/]+/, /^\/clients\/[^/]+/, /^\/documents\//, /^\/brand$/];

export function Shell() {
  const { user, branding, workspaces, organizationId, refresh, signOut, role } = useSession();
  const links = desktopLinks.filter((link) => role === "owner" || link.to !== "/brand");
  const { resolved, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const showBack = DETAIL.some((pattern) => pattern.test(location.pathname));

  useEffect(() => {
    const onNavigate = (event: Event) => {
      const to = (event as CustomEvent<string>).detail;
      if (to) navigate(to);
    };
    window.addEventListener("siteloop:navigate", onNavigate);
    return () => window.removeEventListener("siteloop:navigate", onNavigate);
  }, [navigate]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className={`app-shell${menuOpen ? " menu-open" : ""}`}>
      <aside className="sidebar">
        <div className="brand-lockup">
          <AppBrandMark logoUrl={branding?.logoUrl} size={36} surface="dark" />
          <div>
            <strong>{(branding?.companyName || "SITELOOP").split(" ")[0].toUpperCase()}</strong>
            <span>WORKSPACE</span>
          </div>
        </div>
        <nav className="nav-list">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === "/"}
              data-tour={link.to === "/jobs" ? "nav-jobs" : link.to === "/brand" ? "brand-studio" : undefined}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            >
              <link.icon size={18} />
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          {workspaces.length > 1 ? (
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
          ) : (
            <div className="muted" style={{ color: "var(--sidebar-muted)", padding: "0 8px", fontSize: 12 }}>
              {workspaces[0]?.name}
            </div>
          )}
          <button className="btn" type="button" onClick={toggle}>
            {resolved === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <div className="user-chip">
            <div className="avatar">{initials(user?.name || "SL")}</div>
            <div>
              <strong>{user?.name}</strong>
              <small>{role === "manager" ? "Manager" : "Owner"}</small>
            </div>
          </div>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              void signOut().then(() => navigate("/"));
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      {menuOpen ? <button className="menu-scrim" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} /> : null}
      <main className="main">
        <div className="mobile-header">
          <button className="btn menu" type="button" aria-label="Menu" onClick={() => setMenuOpen(true)}>
            ☰
          </button>
          <div className="brand-lockup">
            <AppBrandMark logoUrl={branding?.logoUrl} size={34} surface="dark" />
            <div>
              <strong>{(branding?.companyName || "SITELOOP").split(" ")[0].toUpperCase()}</strong>
              <span>WORKSPACE</span>
            </div>
          </div>
          <button className="btn" type="button" onClick={toggle}>
            {resolved === "dark" ? "Light" : "Dark"}
          </button>
        </div>
        {showBack ? (
          <button className="btn back" type="button" onClick={() => navigate(-1)}>
            ‹ Back
          </button>
        ) : null}
        <SyncStatusPill />
        <Outlet />
      </main>
      <nav className="bottom-nav" hidden>
        <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
          <LayoutDashboard size={18} />
          Home
        </NavLink>
        <NavLink to="/jobs" data-tour="nav-jobs" className={({ isActive }) => (isActive ? "active" : "")}>
          <Briefcase size={18} />
          Jobs
        </NavLink>
        <NavLink to="/documents" className={({ isActive }) => (isActive ? "active" : "")}>
          <FileText size={18} />
          Docs
        </NavLink>
        <NavLink to="/clients" className={({ isActive }) => (isActive ? "active" : "")}>
          <Building2 size={18} />
          Clients
        </NavLink>
        <NavLink to="/more" data-tour="nav-more" className={({ isActive }) => (isActive ? "active" : "")}>
          <MoreHorizontal size={18} />
          More
        </NavLink>
      </nav>
    </div>
  );
}
