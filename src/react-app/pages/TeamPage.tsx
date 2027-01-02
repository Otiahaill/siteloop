import { useEffect, useState, type FormEvent } from "react";
import type { SeatUsage, TeamInvite, TeamMember } from "../../shared/types";
import { ROLE_LABEL } from "../../shared/types";
import { del, get, post } from "../api";
import { Modal, initials } from "../components/ui";
import { useSession } from "../session";

type TeamPayload = {
  members: TeamMember[];
  invites: TeamInvite[];
  seats: SeatUsage;
  canInviteManagers: boolean;
};

function shareLinks(url: string, name: string, phone: string, email: string) {
  const text = `Join Site Loop: ${url}`;
  const waPhone = phone.replace(/\D/g, "");
  return {
    whatsapp: waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`,
    sms: phone ? `sms:${phone}?body=${encodeURIComponent(text)}` : `sms:?body=${encodeURIComponent(text)}`,
    email: email ? `mailto:${email}?subject=${encodeURIComponent("Site Loop invite")}&body=${encodeURIComponent(text)}` : `mailto:?subject=${encodeURIComponent("Site Loop invite")}&body=${encodeURIComponent(text)}`,
    name,
  };
}

export function TeamPage() {
  const { role } = useSession();
  const [data, setData] = useState<TeamPayload | null>(null);
  const [open, setOpen] = useState(false);
  const [createdUrl, setCreatedUrl] = useState("");
  const [createdMeta, setCreatedMeta] = useState({ name: "", phone: "", email: "" });
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function load() {
    setData(await get<TeamPayload>("/api/team"));
  }

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load the team."));
  }, []);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const created = await post<TeamInvite & { inviteUrl: string }>("/api/team/invites", {
        role: String(form.get("role") || "technician"),
        name: String(form.get("name") || ""),
        phone: String(form.get("phone") || ""),
        email: String(form.get("email") || ""),
        trade: String(form.get("trade") || ""),
      });
      setCreatedUrl(created.inviteUrl);
      setCreatedMeta({ name: created.name, phone: created.phone, email: created.email });
      setOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the invite.");
    }
  }

  if (!data) return <div className="muted">{error || "Loading team…"}</div>;
  const shares = createdUrl ? shareLinks(createdUrl, createdMeta.name, createdMeta.phone, createdMeta.email) : null;

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Team</h1>
          <p className="page-sub">
            {data.seats.seatsUsed} of {data.seats.seatsTotal} seats used
            {data.seats.pendingInvites ? ` · ${data.seats.pendingInvites} pending invite${data.seats.pendingInvites === 1 ? "" : "s"}` : ""}
            . Team plan minimum is 5 seats.
          </p>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
          Invite teammate
        </button>
      </div>
      {error ? <div className="badge badge-danger">{error}</div> : null}
      {createdUrl && shares ? (
        <section className="card stack">
          <h3>INVITE LINK</h3>
          <p className="muted">This invitation expires in 7 days. Copy it or share it now. Sending from Site Loop comes later.</p>
          <input className="mono" readOnly value={createdUrl} />
          <div className="toolbar">
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(createdUrl).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                });
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a className="btn" href={shares.whatsapp} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            <a className="btn" href={shares.sms}>
              SMS
            </a>
            <a className="btn" href={shares.email}>
              Email
            </a>
          </div>
        </section>
      ) : null}
      <div className="grid-2">
        {data.members.map((member) => (
          <div className="card" key={member.id}>
            <div className="row">
              <div className="avatar">{initials(member.name)}</div>
              <div>
                <strong>{member.name}</strong>
                <div>
                  <span className="badge badge-steel">{ROLE_LABEL[member.role]}</span>
                </div>
                <div className="muted">{member.email}</div>
                <div className="mono">{member.phone}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {data.invites.length ? (
        <section className="card stack">
          <h3>PENDING INVITES</h3>
          {data.invites.map((invite) => (
            <div className="spread" key={invite.id}>
              <div>
                <strong>{invite.name}</strong>
                <div className="muted">
                  {invite.role} · expires {new Date(invite.expiresAt).toLocaleDateString()}
                </div>
              </div>
              <button className="btn" type="button" onClick={() => void del(`/api/team/invites/${invite.id}`).then(load)}>
                Revoke
              </button>
            </div>
          ))}
        </section>
      ) : null}
      {open ? (
        <Modal title="Invite teammate" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={(event) => void invite(event)}>
            <label className="field">
              <span>Name</span>
              <input name="name" required />
            </label>
            <label className="field">
              <span>Role</span>
              <select name="role" defaultValue="technician">
                <option value="technician">Technician</option>
                {role === "owner" ? <option value="manager">Manager</option> : null}
              </select>
            </label>
            <label className="field">
              <span>Phone</span>
              <input name="phone" />
            </label>
            <label className="field">
              <span>Email</span>
              <input name="email" type="email" required />
            </label>
            <label className="field">
              <span>Trade (technicians)</span>
              <input name="trade" placeholder="Welder" />
            </label>
            <button className="btn btn-primary" type="submit">
              Create invite link
            </button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
