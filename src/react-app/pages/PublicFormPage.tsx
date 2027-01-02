import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { apiUrl } from "../lib/api-base";

type FormField = { id: string; label: string; type: string; required?: boolean };
type PublicForm = {
  slug: string;
  title: string;
  headline: string;
  offerText: string;
  heroUrl: string | null;
  fields: FormField[];
  business: string;
  primaryColor: string;
  accentColor: string;
  turnstileSiteKey: string;
};

export function PublicFormPage() {
  const { slug } = useParams();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!slug) return;
    void fetch(apiUrl(`/api/public/forms/${slug}`))
      .then(async (response) => {
        const data = (await response.json()) as PublicForm & { error?: string };
        if (!response.ok) throw new Error(data.error || "Page not found");
        setForm(data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Page not found"));
  }, [slug]);

  useEffect(() => {
    if (!form?.turnstileSiteKey) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    document.body.appendChild(script);
    return () => script.remove();
  }, [form?.turnstileSiteKey]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const data = new FormData(event.currentTarget);
    const values: Record<string, string> = {};
    for (const field of form.fields) values[field.id] = String(data.get(field.id) || "");
    const params = new URLSearchParams(window.location.search);
    const response = await fetch(apiUrl(`/api/public/forms/${form.slug}/submit`), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        values,
        turnstileToken: String(data.get("cf-turnstile-response") || ""),
        utmSource: params.get("utm_source") || "",
        utmMedium: params.get("utm_medium") || "",
        utmCampaign: params.get("utm_campaign") || "",
        referrer: document.referrer,
        pageUrl: window.location.href,
        source: params.get("ref") || params.get("utm_source") || "form",
      }),
    });
    const payload = (await response.json()) as { error?: string };
    setNote(response.ok ? "Thank you. We received your request." : payload.error || "Could not send the form.");
  }

  if (error) return <div className="client-report"><p>{error}</p></div>;
  if (!form) return <div className="client-report"><p className="muted">Loading…</p></div>;

  return (
    <div className="client-report" style={{ ["--amber" as string]: form.accentColor }}>
      <header className="client-bar" style={{ background: form.primaryColor }}>
        <b>{form.business.split(" ")[0]}</b>
        <span>SiteLoop</span>
      </header>
      <main>
        {form.heroUrl ? <img src={apiUrl(form.heroUrl)} alt="" style={{ width: "100%", borderRadius: 14 }} /> : null}
        <section>
          <h1>{form.headline || form.title}</h1>
          <p>{form.offerText}</p>
        </section>
        <form className="stack" onSubmit={(event) => void submit(event)}>
          {form.fields.map((field) => (
            <label className="field" key={field.id}>
              <span>{field.label}</span>
              {field.type === "textarea" ? <textarea name={field.id} required={field.required} /> : <input name={field.id} type={field.type} required={field.required} />}
            </label>
          ))}
          {form.turnstileSiteKey ? <div className="cf-turnstile" data-sitekey={form.turnstileSiteKey} /> : null}
          <button className="btn btn-primary" type="submit">Send request</button>
          {note ? <p role="status">{note}</p> : null}
        </form>
      </main>
    </div>
  );
}
