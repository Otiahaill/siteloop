import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { adminGet, adminSend, bytesLabel, money } from "./api";
import "./admin.css";

type Screen = "signin" | "overview" | "businesses" | "detail" | "retainers" | "health" | "control" | "audit" | "viewas";

const NAV: { id: Screen; label: string; short: string }[] = [
  { id: "overview", label: "Overview", short: "Overview" },
  { id: "businesses", label: "Businesses", short: "Businesses" },
  { id: "retainers", label: "Retainer clients", short: "Retainers" },
  { id: "health", label: "System health", short: "Health" },
  { id: "control", label: "Control", short: "Control" },
  { id: "audit", label: "Audit log", short: "Audit" },
];

function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="sla-logo" width={size} height={size} viewBox="0 0 64 64" aria-label="Site Loop" role="img">
      <rect width="64" height="64" rx="8" fill="#141619" stroke="#1c1f24" />
      <path d="M12 11h13v17h14V11h13v42H39V36H25v17H12V11z" fill="#F6F5F0" />
      <rect x="12" y="28.5" width="40" height="7" fill="#D97706" />
    </svg>
  );
}

function Badge({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "neutral"; children: ReactNode }) {
  return <span className={`sla-badge ${tone}`}>{children}</span>;
}

function Btn({ children, kind, onClick, small, type = "button" }: { children: ReactNode; kind?: "primary" | "danger" | "ghost"; onClick?: () => void; small?: boolean; type?: "button" | "submit" }) {
  return (
    <button type={type} className={`sla-btn${kind ? ` ${kind}` : ""}${small ? " small" : ""}`} onClick={onClick}>
      {children}
    </button>
  );
}

function Card({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="sla-card">
      {title ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <h2>{title}</h2>
          {right}
        </div>
      ) : null}
      {children}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="sla-kpi">
      <div className="label">{label}</div>
      <div className="mono value">{value}</div>
      {sub ? <div className="sub">{sub}</div> : null}
    </div>
  );
}

type Session = {
  signedIn: boolean;
  platformAdmin?: boolean;
  twoFactorEnabled?: boolean;
  user?: { id: string; email: string; name: string };
};

export function AdminApp() {
  const [screen, setScreen] = useState<Screen>("signin");
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [bizId, setBizId] = useState("");
  const [viewAs, setViewAs] = useState<{ name: string; startedAt: string } | null>(null);

  async function refreshSession() {
    try {
      const next = await adminGet<Session>("/api/admin/session");
      setSession(next);
      if (next.signedIn && next.platformAdmin && next.twoFactorEnabled) {
        setScreen((current) => (current === "signin" ? "overview" : current));
      } else {
        setScreen("signin");
      }
    } catch (err) {
      setSession({ signedIn: false });
      setScreen("signin");
      setError(err instanceof Error ? err.message : "Could not reach admin.");
    }
  }

  useEffect(() => {
    void refreshSession();
  }, []);

  const go = (next: Screen) => {
    setScreen(next);
    setMore(false);
  };

  if (!session) return <div className="sla" style={{ padding: 24 }}>Loading admin…</div>;

  if (screen === "signin" || !session.signedIn || !session.platformAdmin || !session.twoFactorEnabled) {
    return (
      <div className="sla">
        <div style={{ padding: 18 }}>
          <SignIn
            session={session}
            error={error}
            setError={setError}
            onDone={() => void refreshSession()}
          />
        </div>
      </div>
    );
  }

  if (screen === "viewas") {
    return <ViewAsApp viewAs={viewAs} onEnd={async () => {
      await adminSend("/api/admin/view-as/end");
      setViewAs(null);
      go("detail");
    }} />;
  }

  const activeNav: Screen = screen === "detail" ? "businesses" : screen;
  let body: ReactNode = null;
  if (screen === "overview") body = <Overview go={go} openBiz={(id) => { setBizId(id); go("detail"); }} />;
  else if (screen === "businesses") body = <Businesses open={(id) => { setBizId(id); go("detail"); }} />;
  else if (screen === "detail") body = (
    <Detail
      id={bizId}
      go={go}
      onViewAs={(info) => {
        setViewAs(info);
        go("viewas");
      }}
    />
  );
  else if (screen === "retainers") body = <Retainers />;
  else if (screen === "health") body = <Health />;
  else if (screen === "control") body = <Control openBiz={(id) => { setBizId(id); go("detail"); }} />;
  else body = <Audit />;

  return (
    <div className="sla">
      <div className="sla-desk">
        <aside className="sla-side">
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 6px 14px" }}>
            <Logo />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, letterSpacing: "0.06em" }}>SITELOOP</div>
              <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--sidebar-muted)" }}>PLATFORM ADMIN</div>
            </div>
          </div>
          {NAV.map((item) => (
            <button key={item.id} type="button" className={`sla-navbtn${activeNav === item.id ? " on" : ""}`} onClick={() => go(item.id)}>
              {item.label}
            </button>
          ))}
          <div style={{ marginTop: "auto", padding: "12px 6px 0", display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ width: 32, height: 32, borderRadius: 99, background: "#2a2f38", color: "#f4f2ec", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700 }}>
              {(session.user?.name || "A").slice(0, 2).toUpperCase()}
            </span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{session.user?.name || "Admin"}</div>
              <button
                type="button"
                onClick={() => {
                  void adminSend("/api/admin/auth/signout").then(() => refreshSession());
                }}
                style={{ border: 0, background: "none", padding: 0, fontSize: 11, color: "var(--sidebar-muted)" }}
              >
                Sign out
              </button>
            </div>
          </div>
        </aside>
        <div className="sla-main">
          <div className="sla-top">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Logo size={26} />
              <span style={{ fontWeight: 700, fontSize: 13, letterSpacing: "0.06em" }}>
                SITELOOP <span style={{ color: "var(--muted)", fontWeight: 500 }}>ADMIN</span>
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="mono sla-url" style={{ fontSize: 11, color: "var(--muted)" }}>admin.siteloop.site</span>
              <Badge tone="neutral">Live</Badge>
            </div>
          </div>
          <div className="sla-content">{body}</div>
          <nav className="sla-bnav">
            {[...NAV.slice(0, 4), { id: "more" as Screen, label: "More", short: "More" }].map((item) => {
              const isMore = item.short === "More";
              const on = isMore ? activeNav === "control" || activeNav === "audit" || more : activeNav === item.id;
              return (
                <button
                  key={item.short}
                  type="button"
                  onClick={() => (isMore ? setMore(!more) : go(item.id))}
                  style={{ border: 0, background: "none", color: on ? "var(--amber)" : "var(--muted)", minHeight: 50, display: "grid", justifyItems: "center", gap: 2, fontSize: 11, fontWeight: on ? 700 : 500, padding: 6 }}
                >
                  <span style={{ width: 18, height: 3, borderRadius: 3, background: on ? "var(--amber)" : "transparent" }} />
                  {item.short}
                </button>
              );
            })}
          </nav>
          {more ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "10px 14px", background: "var(--card)", borderTop: "1px solid var(--line)" }}>
              {NAV.slice(4).map((item) => (
                <Btn key={item.id} small onClick={() => go(item.id)}>{item.label}</Btn>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SignIn({ session, error, setError, onDone }: { session: Session; error: string; setError: (value: string) => void; onDone: () => void }) {
  const [email, setEmail] = useState(session.user?.email || "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [totpUri, setTotpUri] = useState("");
  const needsEnroll = Boolean(session.signedIn && session.platformAdmin && !session.twoFactorEnabled);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await adminSend<{ twoFactorRedirect?: boolean }>("/api/admin/auth/signin", { email, password });
      if (result.twoFactorRedirect) setNeedTotp(true);
      else onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    }
  }

  async function verifyTotp(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await adminSend("/api/admin/auth/totp", { code });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid code");
    }
  }

  async function enroll(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await adminSend<{ totpURI?: string }>("/api/admin/auth/enroll", { password });
      setTotpUri(result.totpURI || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start enrolment");
    }
  }

  async function confirmEnroll(event: FormEvent) {
    event.preventDefault();
    try {
      await adminSend("/api/admin/auth/enroll/verify", { code });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid code");
    }
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <div style={{ fontSize: 11, letterSpacing: "0.14em", color: "var(--muted)" }}>PLATFORM ADMIN</div>
        <div style={{ fontSize: 22, fontWeight: 700 }}>Signing in to the admin panel</div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>Cloudflare Access, then the admin password and authenticator code.</div>
      </div>
      <div className="sla-g3">
        <Card>
          <div style={{ fontWeight: 700 }}>01 · Cloudflare Access</div>
          <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>admin.siteloop.site</div>
          <p style={{ color: "var(--muted)", fontSize: 13 }}>Only allow-listed emails get past this gate. Everyone else never sees the admin login.</p>
          <Badge tone="info">Email one-time code</Badge>
        </Card>
        <Card>
          <div style={{ fontWeight: 700 }}>02 · Site Loop admin login</div>
          {needsEnroll ? (
            <form onSubmit={totpUri ? confirmEnroll : enroll} style={{ display: "grid", gap: 10 }}>
              <p style={{ fontSize: 13, color: "var(--muted)" }}>Enrol an authenticator app before the dashboard opens.</p>
              <input className="sla-field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Admin password" />
              {totpUri ? <div className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>{totpUri}</div> : null}
              {totpUri ? <input className="sla-field mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" /> : null}
              <Btn kind="primary" type="submit">{totpUri ? "Confirm authenticator" : "Start 2FA enrolment"}</Btn>
            </form>
          ) : needTotp ? (
            <form onSubmit={verifyTotp} style={{ display: "grid", gap: 10 }}>
              <input className="sla-field mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Authenticator code" />
              <Btn kind="primary" type="submit">Verify code</Btn>
            </form>
          ) : (
            <form onSubmit={signIn} style={{ display: "grid", gap: 10 }}>
              <input className="sla-field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Admin email" />
              <input className="sla-field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
              <Btn kind="primary" type="submit">Sign in to admin</Btn>
              <Badge tone="ok">Requires platform_admin flag</Badge>
            </form>
          )}
          {error ? <div className="sla-error">{error}</div> : null}
        </Card>
        <Card>
          <div style={{ fontWeight: 700 }}>03 · Admin dashboard</div>
          <p style={{ fontSize: 13, color: "var(--muted)" }}>Session ends after 8 hours idle. Every sign-in is written to the audit log.</p>
        </Card>
      </div>
    </div>
  );
}

function Overview({ go, openBiz }: { go: (s: Screen) => void; openBiz: (id: string) => void }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void adminGet("/api/admin/overview").then(setData).catch(() => setData(null));
  }, []);
  if (!data) return <div>Loading overview…</div>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: "0.14em", color: "var(--muted)" }}>PLATFORM</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>Good morning, Brian.</div>
        </div>
        <Badge tone="neutral">Cloudflare free plan</Badge>
      </div>
      <div className="sla-g4">
        <Kpi label="Monthly recurring revenue" value={money(data.mrrCents)} sub={`${data.paying} paying businesses`} />
        <Kpi label="Paying businesses" value={String(data.paying)} sub={`${data.trialing} trialing · ${data.churned} churned`} />
        <Kpi label="Retainer clients" value={`${data.retainersLive} / ${data.retainerGoal}`} sub={`${money(data.retainerMrrCents)} retainer MRR`} />
        <Kpi label="Trials ending this week" value={String(data.trialsEnding.length)} sub={`${data.trialsEnding.filter((row: any) => row.activated).length} sent a first quote`} />
      </div>
      <div className="sla-g4">
        <Kpi label="Signups, 30 days" value={String(data.signups30d)} />
        <Kpi label="Activation rate" value={`${data.activationRate}%`} sub="Sent a first quote" />
        <Kpi label="Businesses" value={String(data.businesses)} />
        <Kpi label="Pipeline" value={String(data.pipeline.lead + data.pipeline.call + data.pipeline.proposal)} sub="Open retainer leads" />
      </div>
      <div className="sla-g2">
        <Card title="Needs you this week">
          <div style={{ display: "grid", gap: 8 }}>
            {data.trialsEnding.map((row: any) => (
              <button key={row.id} type="button" onClick={() => openBiz(row.id)} style={{ textAlign: "left", border: "1px solid var(--line)", borderRadius: 12, padding: "9px 11px", background: "var(--card)" }}>
                <strong>{row.name}</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{row.activated ? `Sent ${row.quotesSent} quotes` : "No quote yet"} · trial ends {row.trialEndsAt?.slice(0, 10)}</div>
              </button>
            ))}
            {!data.trialsEnding.length ? <div style={{ color: "var(--muted)" }}>No trials ending this week.</div> : null}
          </div>
        </Card>
        <Card title="Retainer goal">
          <div className="mono" style={{ fontSize: 26 }}>{data.retainersLive} <span style={{ color: "var(--muted)", fontSize: 16 }}>/ 100 live</span></div>
          <div className="sla-bar" style={{ margin: "8px 0" }}><span style={{ width: `${data.retainersLive}%` }} /></div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{data.pipeline.lead} leads, {data.pipeline.call} calls, {data.pipeline.proposal} proposals.</div>
          <div style={{ marginTop: 10 }}><Btn small onClick={() => go("retainers")}>Open retainer pipeline</Btn></div>
        </Card>
      </div>
    </div>
  );
}

function Businesses({ open }: { open: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    void adminGet<{ businesses: any[]; total: number }>(`/api/admin/businesses?q=${encodeURIComponent(q)}&filter=${filter}`).then((data) => {
      setRows(data.businesses);
      setTotal(data.total);
    });
  }, [q, filter]);
  const filters = [
    ["all", "All"],
    ["trialing", "Free month"],
    ["team", "Team"],
    ["pro", "Pro"],
    ["retainer", "Retainer"],
    ["suspended", "Suspended"],
  ];
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <div style={{ fontSize: 22, fontWeight: 700 }}>Businesses</div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>{total} workspaces</div>
      </div>
      <Card>
        <input className="sla-field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search business or town" />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
          {filters.map(([id, label]) => (
            <button key={id} type="button" className={`sla-chip${filter === id ? " on" : ""}`} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        <div className="sla-tablewrap">
          <table className="sla-table">
            <thead>
              <tr>{["Business", "Plan", "Seats", "Jobs", "Storage", "Country", "Status", ""].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><button type="button" onClick={() => open(row.id)} style={{ border: 0, background: "none", fontWeight: 600 }}>{row.name}</button><div style={{ color: "var(--muted)", fontSize: 12 }}>{row.city}</div></td>
                  <td>{row.plan}</td>
                  <td className="mono">{row.seats}</td>
                  <td className="mono">{row.jobs}</td>
                  <td className="mono">{bytesLabel(row.storageBytes)}</td>
                  <td>{row.country || "—"}</td>
                  <td><Badge tone={row.status === "suspended" ? "bad" : row.billingStatus === "trialing" ? "warn" : "ok"}>{row.status === "suspended" ? "Suspended" : row.billingStatus}</Badge></td>
                  <td><Btn small onClick={() => open(row.id)}>Open</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sla-cards">
          {rows.map((row) => (
            <button key={row.id} type="button" onClick={() => open(row.id)} style={{ textAlign: "left", border: "1px solid var(--line)", borderRadius: 14, padding: 12, background: "var(--canvas)" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <strong>{row.name}</strong>
                <Badge tone={row.status === "suspended" ? "bad" : "ok"}>{row.status}</Badge>
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{row.plan} · {row.seats} seats · {row.jobs} jobs</div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Detail({ id, go, onViewAs }: { id: string; go: (s: Screen) => void; onViewAs: (info: { name: string; startedAt: string }) => void }) {
  const [data, setData] = useState<any>(null);
  const [reason, setReason] = useState("");
  const [consent, setConsent] = useState(false);
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  async function load() {
    setData(await adminGet(`/api/admin/businesses/${id}`));
  }
  useEffect(() => {
    if (id) void load();
  }, [id]);
  if (!data) return <div>Loading business…</div>;
  async function act(path: string, body: unknown) {
    setError("");
    try {
      await adminSend(path, body);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <button type="button" onClick={() => go("businesses")} style={{ border: 0, background: "none", color: "var(--muted)", padding: 0, textAlign: "left" }}>← All businesses</button>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{data.business.name}</div>
          <div style={{ color: "var(--muted)", fontSize: 13 }}>{data.business.address || "No address"} · joined {data.business.createdAt.slice(0, 10)}</div>
        </div>
        <Badge tone={data.platform.status === "suspended" ? "bad" : "ok"}>{data.platform.status}</Badge>
      </div>
      {error ? <div className="sla-error">{error}</div> : null}
      <div className="sla-split">
        <div style={{ display: "grid", gap: 10 }}>
          <Card title="Plan and trial">
            <div className="sla-g3">
              <div><div style={{ fontSize: 12, color: "var(--muted)" }}>Plan</div><strong>{data.business.plan}</strong></div>
              <div><div style={{ fontSize: 12, color: "var(--muted)" }}>Billing</div><strong>{data.platform.billingProvider} · {data.platform.billingStatus}</strong></div>
              <div><div style={{ fontSize: 12, color: "var(--muted)" }}>Trial ends</div><strong>{data.platform.trialEndsAt?.slice(0, 10) || "—"}</strong></div>
            </div>
            <input className="sla-field" style={{ marginTop: 10 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason required for every action" />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <Btn small onClick={() => void act(`/api/admin/businesses/${id}/trial`, { days: 7, reason })}>Extend trial</Btn>
              <Btn small onClick={() => void act(`/api/admin/businesses/${id}/plan`, { planId: data.business.plan === "team" ? "pro" : "team", reason })}>Change plan</Btn>
              {data.platform.status === "suspended" ? (
                <Btn small onClick={() => void act(`/api/admin/businesses/${id}/unsuspend`, { reason })}>Unsuspend</Btn>
              ) : (
                <Btn small kind="danger" onClick={() => void act(`/api/admin/businesses/${id}/suspend`, { reason })}>Suspend</Btn>
              )}
              <Btn small onClick={() => void act(`/api/admin/businesses/${id}/force-signout`, { reason })}>Force sign-out</Btn>
            </div>
          </Card>
          <Card title="Team members">
            {data.team.map((member: any) => (
              <div key={member.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                <strong>{member.name}</strong>
                <span style={{ color: "var(--muted)", fontSize: 12 }}>{member.role}</span>
              </div>
            ))}
          </Card>
          <Card title="Internal notes">
            {data.notes.map((item: any) => (
              <div key={item.id} style={{ background: "var(--canvas)", borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}>{item.body}</div>
            ))}
            <div style={{ display: "flex", gap: 8 }}>
              <input className="sla-field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a private note" />
              <Btn small onClick={() => void adminSend(`/api/admin/businesses/${id}/notes`, { body: note }).then(() => { setNote(""); return load(); })}>Save note</Btn>
            </div>
          </Card>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          <Card title="Support access">
            <p style={{ fontSize: 13, color: "var(--muted)" }}>See the app as this business sees it. Read-only, logged, 30 minutes.</p>
            <Btn kind="primary" onClick={() => setAsk(true)}>View as this business</Btn>
            {ask ? (
              <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
                <input className="sla-field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" />
                <label style={{ display: "flex", gap: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  The owner agreed to support access
                </label>
                <Btn small kind="primary" onClick={() => {
                  void adminSend<{ name: string }>(`/api/admin/businesses/${id}/view-as`, { reason, consent }).then((result) => {
                    onViewAs({ name: result.name, startedAt: new Date().toISOString() });
                  }).catch((err) => setError(err instanceof Error ? err.message : "Could not start view-as"));
                }}>Start view-as</Btn>
              </div>
            ) : null}
          </Card>
          <Card title="Usage this month">
            {Object.entries(data.usage.usage as Record<string, { used: number; limit: number | null }>).map(([key, value]) => (
              <div key={key} style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{key}</span><span className="mono">{value.used}{value.limit == null ? "" : ` / ${value.limit}`}</span></div>
                <div className="sla-bar"><span style={{ width: `${value.limit ? Math.min(100, (value.used / value.limit) * 100) : 8}%`, background: "var(--steel)" }} /></div>
              </div>
            ))}
          </Card>
          <Card title="Activation">
            <div>{data.activation.firstQuote ? "Has sent a first quote" : "No quote yet"}</div>
            <div className="mono">{data.activation.quotes} quotes</div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function ViewAsApp({ viewAs, onEnd }: { viewAs: { name: string; startedAt: string } | null; onEnd: () => void }) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [dash, setDash] = useState<any>(null);
  useEffect(() => {
    void fetch("/api/jobs", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setJobs(data.items || data.jobs || (Array.isArray(data) ? data : [])));
    void fetch("/api/dashboard", { credentials: "include" })
      .then((r) => r.json())
      .then(setDash)
      .catch(() => setDash(null));
  }, []);
  return (
    <div className="sla">
      <div className="sla-viewas" style={{ margin: 12 }}>
        <span><strong>Viewing as {viewAs?.name || "this business"}</strong> · read-only · logged</span>
        <Btn small onClick={onEnd}>End session</Btn>
      </div>
      <div className="sla-content">
        {dash ? (
          <div className="sla-g3">
            <Kpi label="Active jobs" value={String(dash.activeJobs ?? 0)} />
            <Kpi label="Pending quotations" value={String(dash.pendingQuotations ?? 0)} />
            <Kpi label="Unpaid invoices" value={money(dash.unpaidInvoicesCents ?? 0, dash.currency || "GBP")} />
          </div>
        ) : null}
        <Card title="Jobs (read-only)">
          {jobs.slice(0, 20).map((job: any) => (
            <div key={job.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>{job.code} · {job.title}</div>
          ))}
          {!jobs.length ? <div style={{ color: "var(--muted)" }}>No jobs in this workspace.</div> : null}
        </Card>
      </div>
    </div>
  );
}

function Retainers() {
  const [data, setData] = useState<any>(null);
  const [sel, setSel] = useState("");
  const [detail, setDetail] = useState<any>(null);
  async function load() {
    const next = await adminGet<any>("/api/admin/retainers");
    setData(next);
    if (!sel && next.retainers[0]) setSel(next.retainers[0].id);
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (sel) void adminGet(`/api/admin/retainers/${sel}`).then(setDetail);
  }, [sel]);
  const stages = ["lead", "call", "proposal", "onboarding", "live"];
  if (!data) return <div>Loading retainers…</div>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>Retainer clients</div>
          <div style={{ color: "var(--muted)", fontSize: 13 }}>Starter £249 · Core £349 · Growth £499 · Paystack or manual invoices</div>
        </div>
        <Btn small kind="primary" onClick={() => void adminSend("/api/admin/retainers/sync-leads").then(load)}>Sync Hemprod leads</Btn>
      </div>
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>Live retainers toward goal</span><span className="mono">{data.live} / 100</span></div>
        <div className="sla-bar" style={{ marginTop: 6 }}><span style={{ width: `${data.live}%` }} /></div>
      </Card>
      <div className="sla-pipe">
        {stages.map((stage) => (
          <div key={stage} className="sla-card">
            <strong style={{ textTransform: "capitalize" }}>{stage}</strong>
            {data.retainers.filter((row: any) => row.pipelineStage === stage).map((row: any) => (
              <button key={row.id} type="button" onClick={() => setSel(row.id)} style={{ display: "block", width: "100%", textAlign: "left", marginTop: 8, border: "1px solid var(--line)", borderRadius: 12, padding: 8, background: "var(--canvas)" }}>
                <div style={{ fontWeight: 600 }}>{row.businessName}</div>
                <div className="mono" style={{ fontSize: 12 }}>{money(row.monthlyGbpCents)} / mo · buyout {money(row.remainingBuyoutCents)}</div>
              </button>
            ))}
          </div>
        ))}
      </div>
      {detail ? (
        <Card title={`Monthly deliverables · ${detail.retainer.businessName}`}>
          {detail.deliverables.map((item: any) => (
            <label key={item.id} style={{ display: "flex", gap: 8, padding: "6px 0" }}>
              <input type="checkbox" checked={item.done} onChange={(e) => void adminSend(`/api/admin/retainers/${detail.retainer.id}/deliverables/${item.id}`, { done: e.target.checked }).then(() => adminGet(`/api/admin/retainers/${sel}`).then(setDetail))} />
              {item.label}
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <Btn small onClick={() => window.open(`/api/admin/retainers/${detail.retainer.id}/report`, "_blank")}>Generate monthly value report</Btn>
            <Btn small onClick={() => void adminSend(`/api/admin/retainers/${detail.retainer.id}/invoice`, { reason: "Monthly retainer invoice" })}>Create invoice</Btn>
            <Btn small onClick={() => void adminSend(`/api/admin/retainers/${detail.retainer.id}/stage`, { stage: "call", reason: "Moved from admin" }).then(load)}>Move to call</Btn>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function Health() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { void adminGet("/api/admin/health").then(setData); }, []);
  if (!data) return <div>Loading health…</div>;
  const gauges = [
    ["Worker requests today (sampled)", data.limits.requests],
    ["D1 reads estimate", data.limits.d1Reads],
    ["D1 writes estimate", data.limits.d1Writes],
    ["D1 size", data.limits.d1Size],
    ["R2 storage estimate", data.limits.r2],
  ] as const;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>System health</div>
      <div className="sla-g4">
        <Kpi label="Error rate" value={`${Math.round(data.errorRate * 1000) / 10}%`} />
        <Kpi label="Requests today" value={String(data.requestsToday)} />
        <Kpi label="D1 size" value={data.d1SizeAvailable ? bytesLabel(data.d1Bytes) : "n/a"} sub={data.d1SizeAvailable ? undefined : "D1 hides file size on this plan"} />
        <Kpi label="R2 storage" value={bytesLabel(data.r2Bytes)} />
      </div>
      <Card title="Free-plan limits">
        {gauges.map(([label, gauge]) => (
          <div key={label} style={{ marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{label}</span><span className="mono">{label === "D1 size" && !data.d1SizeAvailable ? "n/a" : `${gauge.used} / ${gauge.max}`}</span></div>
            <div className="sla-bar"><span style={{ width: `${Math.min(100, (gauge.used / gauge.max) * 100)}%`, background: "var(--emerald)" }} /></div>
          </div>
        ))}
      </Card>
    </div>
  );
}

function Control({ openBiz }: { openBiz: (id: string) => void }) {
  const [flags, setFlags] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [msg, setMsg] = useState("New: add before-and-after photos to every job and send them with your quote.");
  const [aud, setAud] = useState("everyone");
  const [reason, setReason] = useState("Admin control change");
  async function load() {
    setFlags((await adminGet<{ flags: any[] }>("/api/admin/flags")).flags);
    setTickets((await adminGet<{ tickets: any[] }>("/api/admin/support")).tickets);
    setPlans((await adminGet<{ plans: any[] }>("/api/admin/plans")).plans);
  }
  useEffect(() => { void load(); }, []);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>Control</div>
      <input className="sla-field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for audited changes" />
      <div className="sla-g2">
        <Card title="Feature flags">
          {flags.map((flag) => (
            <div key={flag.key} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <div>
                <div style={{ fontWeight: 600 }}>{flag.label}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{flag.description}</div>
              </div>
              <button type="button" className={`sla-toggle${flag.enabled ? " on" : ""}`} aria-label={flag.label} onClick={() => void adminSend(`/api/admin/flags/${flag.key}`, { enabled: !flag.enabled, reason }).then(load)}>
                <span />
              </button>
            </div>
          ))}
        </Card>
        <Card title="In-app announcement">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {["everyone", "trialing", "paying", "retainers"].map((item) => (
              <button key={item} type="button" className={`sla-chip${aud === item ? " on" : ""}`} onClick={() => setAud(item)}>{item}</button>
            ))}
          </div>
          <textarea className="sla-field" rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <div style={{ marginTop: 8 }}><Btn small kind="primary" onClick={() => void adminSend("/api/admin/announcements", { body: msg, audience: aud, reason })}>Publish</Btn></div>
        </Card>
      </div>
      <Card title="Plan catalog">
        {plans.filter((plan) => plan.kind === "app").map((plan) => (
          <div key={plan.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{plan.name}</span>
            <span className="mono">{money(plan.priceGbpCents)} / {money(plan.priceUsdCents, "USD")}</span>
          </div>
        ))}
      </Card>
      <Card title="Support inbox">
        {tickets.map((ticket) => (
          <div key={ticket.id} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 10, marginBottom: 8 }}>
            <strong>{ticket.subject}</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{ticket.body}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <Btn small onClick={() => openBiz(ticket.organizationId)}>Open business</Btn>
              <Btn small onClick={() => void adminSend(`/api/admin/support/${ticket.id}`, { status: "resolved", reason }).then(load)}>Mark resolved</Btn>
            </div>
          </div>
        ))}
        {!tickets.length ? <div style={{ color: "var(--muted)" }}>No support requests yet.</div> : null}
      </Card>
    </div>
  );
}

function Audit() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { void adminGet<{ entries: any[] }>("/api/admin/audit").then((data) => setRows(data.entries)); }, []);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <div style={{ fontSize: 22, fontWeight: 700 }}>Audit log</div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>Every admin action, newest first. Entries can be added but never edited or deleted.</div>
      </div>
      <Card>
        <div className="sla-tablewrap">
          <table className="sla-table">
            <thead><tr>{["Time", "Who", "Action", "Target", "Reason"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="mono">{row.createdAt.replace("T", " ").slice(0, 16)}</td>
                  <td>{row.actorEmail || "Unknown"}</td>
                  <td><Badge tone="info">{row.action}</Badge></td>
                  <td>{row.targetLabel || row.targetId || "—"}</td>
                  <td style={{ color: "var(--muted)" }}>{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sla-cards">
          {rows.map((row) => (
            <div key={row.id} className="sla-card">
              <Badge tone="info">{row.action}</Badge>
              <div style={{ fontWeight: 600 }}>{row.targetLabel || "—"}</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{row.actorEmail} · {row.reason}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

