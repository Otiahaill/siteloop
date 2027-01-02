import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { get, patch, post } from "../api";
import { apiUrl, publicOrigin, publicUrl } from "../lib/api-base";

type FormField = { id: string; label: string; type: "text" | "tel" | "email" | "textarea"; required?: boolean };
type FormRecord = {
  id: string;
  slug: string;
  title: string;
  headline: string;
  offerText: string;
  published: boolean;
  fields: FormField[];
  heroUrl: string | null;
};

export function FormsPage() {
  const [forms, setForms] = useState<FormRecord[]>([]);
  const [active, setActive] = useState<FormRecord | null>(null);
  const [note, setNote] = useState("");

  async function load() {
    const rows = await get<FormRecord[]>("/api/forms");
    setForms(rows);
    setActive((current) => rows.find((row) => row.id === current?.id) ?? rows[0] ?? null);
  }

  useEffect(() => {
    void load().catch((error) => setNote(error instanceof Error ? error.message : "Could not load forms."));
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const created = await post<{ slug: string }>("/api/forms", {
      title: String(form.get("title") || ""),
      headline: String(form.get("headline") || ""),
      offerText: String(form.get("offerText") || ""),
    });
    event.currentTarget.reset();
    await load();
    setNote(`Public page: ${publicUrl(`/f/${created.slug}`)}`);
  }

  const pageUrl = active ? publicUrl(`/f/${active.slug}`) : "";
  const embed = active
    ? `<iframe src="${pageUrl}" title="${active.title}" style="width:100%;min-height:720px;border:0"></iframe>\n<script src="${publicOrigin()}/f/${active.slug}?embed=1"></script>`
    : "";

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <div className="crumbs">Workspace</div>
          <h1 className="page-title">Forms</h1>
          <p className="page-sub">Landing pages and lead forms. <Link to="/leads">Open leads</Link></p>
        </div>
      </div>
      {note ? <p className="muted">{note}</p> : null}
      <form className="card stack" onSubmit={(event) => void create(event)}>
        <h3>NEW PAGE</h3>
        <label className="field"><span>Title</span><input name="title" required /></label>
        <label className="field"><span>Headline</span><input name="headline" /></label>
        <label className="field"><span>Offer</span><textarea name="offerText" /></label>
        <button className="btn btn-primary" type="submit">Create page</button>
      </form>
      {forms.map((form) => (
        <button key={form.id} className="btn" type="button" onClick={() => setActive(form)}>
          {form.title} · /f/{form.slug}
        </button>
      ))}
      {active ? (
        <section className="card stack">
          <h3>EDIT PAGE</h3>
          <label className="field"><span>Headline</span><input value={active.headline} onChange={(event) => setActive({ ...active, headline: event.target.value })} /></label>
          <label className="field"><span>Offer</span><textarea value={active.offerText} onChange={(event) => setActive({ ...active, offerText: event.target.value })} /></label>
          <label className="field">
            <span>Hero image</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                const body = new FormData();
                body.set("file", file);
                void fetch(apiUrl(`/api/forms/${active.id}/hero`), { method: "POST", body, credentials: "include" }).then(() => load());
              }}
            />
          </label>
          {active.heroUrl ? <img src={apiUrl(active.heroUrl)} alt="" style={{ width: "100%", borderRadius: 12 }} /> : null}
          <div className="stack">
            {active.fields.map((field, index) => (
              <label className="field" key={field.id}>
                <span>{field.label}</span>
                <input
                  value={field.label}
                  onChange={(event) => {
                    const fields = active.fields.map((item, itemIndex) => (itemIndex === index ? { ...item, label: event.target.value } : item));
                    setActive({ ...active, fields });
                  }}
                />
              </label>
            ))}
            <button
              className="btn"
              type="button"
              onClick={() => setActive({ ...active, fields: [...active.fields, { id: `custom_${active.fields.length + 1}`, label: "Custom field", type: "text" }] })}
            >
              Add custom field
            </button>
          </div>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              void patch(`/api/forms/${active.id}`, { headline: active.headline, offerText: active.offerText, fields: active.fields }).then(() => {
                setNote("Page saved.");
                return load();
              });
            }}
          >
            Save page
          </button>
          <label className="field"><span>Public URL</span><input readOnly value={pageUrl} /></label>
          <label className="field"><span>Embed snippet</span><textarea readOnly value={embed} /></label>
          <a className="btn" href={pageUrl} target="_blank" rel="noreferrer">Open public page</a>
        </section>
      ) : null}
    </div>
  );
}
