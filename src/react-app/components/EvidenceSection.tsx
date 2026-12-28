import { useCallback, useEffect, useRef, useState } from "react";
import {
  addNote,
  createRecorder,
  deleteMedia,
  deleteNote,
  fetchMedia,
  fetchNotes,
  mediaUrl,
  optimizeImage,
  uploadMedia,
  type MediaRecord,
  type NoteRecord,
} from "../lib/media";

const fmtTime = (iso: string) => {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
};

const fmtDuration = (ms: number | null) => {
  if (!ms || ms <= 0) return "0:00";
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function EvidenceSection({ jobId }: { jobId: string }) {
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [preview, setPreview] = useState<{ url: string; blob: Blob; mimeType: string; durationMs: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const recorderRef = useRef<Awaited<ReturnType<typeof createRecorder>> | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [items, list] = await Promise.all([fetchMedia(jobId), fetchNotes(jobId)]);
      setMedia(items);
      setNotes(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load this job's evidence.");
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  function setPreviewValue(next: typeof preview) {
    if (previewUrlRef.current && previewUrlRef.current !== next?.url) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = next?.url ?? null;
    setPreview(next);
  }

  async function addImages(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setError(null);
    let done = 0;
    for (const file of files) {
      try {
        setBusy(`Optimising image ${done + 1} of ${files.length}…`);
        const optimized = await optimizeImage(file);
        setBusy(`Uploading image ${done + 1} of ${files.length}…`);
        const saved = await uploadMedia(jobId, optimized.blob, "image", {
          thumbBlob: optimized.thumbBlob,
          width: optimized.width,
          height: optimized.height,
        });
        setMedia((prev) => [saved, ...prev]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That image could not be uploaded.");
      }
      done += 1;
    }
    setBusy(null);
  }

  async function startRecording() {
    setError(null);
    try {
      const recorder = await createRecorder();
      recorderRef.current = recorder;
      await recorder.start();
      setRecording(true);
      setElapsed(0);
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    } catch (e) {
      setError(
        e instanceof Error && e.message === "MICROPHONE_PERMISSION"
          ? "Allow microphone access in the prompt, then tap Record again."
          : e instanceof Error
            ? e.message
            : "Microphone access was denied or is unavailable.",
      );
    }
  }

  async function stopRecording() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setRecording(false);
    if (timerRef.current) window.clearInterval(timerRef.current);
    try {
      const result = await recorder.result;
      setPreviewValue({ url: URL.createObjectURL(result.blob), blob: result.blob, mimeType: result.mimeType, durationMs: result.durationMs });
    } catch {
      setError("Recording failed. Try again.");
    }
  }

  function discardPreview() {
    setPreviewValue(null);
  }

  async function savePreview() {
    if (!preview || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await uploadMedia(jobId, preview.blob, "audio", { durationMs: preview.durationMs });
      setMedia((prev) => [saved, ...prev]);
      setPreviewValue(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The voice note could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function removeMedia(id: string) {
    if (!window.confirm("Delete this item? The file will be removed from storage.")) return;
    setError(null);
    try {
      await deleteMedia(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That item could not be deleted.");
    }
  }

  async function submitNote() {
    const body = noteDraft.trim();
    if (!body) return;
    setError(null);
    try {
      const saved = await addNote(jobId, body);
      setNotes((prev) => [saved, ...prev]);
      setNoteDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The note could not be saved.");
    }
  }

  async function removeNote(id: string) {
    if (!window.confirm("Delete this note?")) return;
    try {
      await deleteNote(id);
      setNotes((prev) => prev.filter((note) => note.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The note could not be deleted.");
    }
  }

  return (
    <section style={{ display: "grid", gap: 12, border: "1px solid var(--border, #e5e7eb)", borderRadius: 12, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Evidence</h2>
        <span style={{ fontSize: 12, opacity: 0.75 }}>
          Photos, voice notes and text notes for this job. Kept on the device first, then uploaded.
        </span>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
          Add photos
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: "none" }}
          onChange={(event) => {
            void addImages(event.target.files);
            event.target.value = "";
          }}
        />
        {recording ? (
          <button className="btn" type="button" onClick={() => void stopRecording()} style={{ background: "#b91c1c", color: "#fff", borderColor: "#b91c1c" }}>
            Stop recording
          </button>
        ) : (
          <button className="btn" type="button" onClick={() => void startRecording()} disabled={Boolean(busy)}>
            Record voice note
          </button>
        )}
        {recording && (
          <span className="mono" style={{ fontSize: 13, color: "#b91c1c" }}>
            ● {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </span>
        )}
      </div>

      {busy && (
        <p style={{ margin: 0, fontSize: 13 }}>
          <span className="mono">{busy}</span>
        </p>
      )}
      {error && (
        <p style={{ margin: 0, fontSize: 13, color: "#b91c1c" }} role="alert">
          {error}
        </p>
      )}

      {preview && (
        <div style={{ display: "grid", gap: 8, border: "1px solid var(--border, #e5e7eb)", borderRadius: 10, padding: 10 }}>
          <audio controls src={preview.url} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="mono" style={{ fontSize: 12 }}>
              {fmtDuration(preview.durationMs)} · {Math.round(preview.blob.size / 1024)} KB
            </span>
            <button className="btn" type="button" disabled={saving} onClick={() => void savePreview()}>
              {saving ? "Saving…" : "Save voice note"}
            </button>
            <button className="btn" type="button" onClick={discardPreview}>
              Discard
            </button>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gap: 14 }}>
        <div>
          <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Photos ({media.filter((item) => item.kind === "image").length})</h3>
          {media.filter((item) => item.kind === "image").length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>No photos yet.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 10 }}>
              {media
                .filter((item) => item.kind === "image")
                .map((item) => (
                  <div key={item.id} style={{ position: "relative" }}>
                    <a href={item.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                      <img
                        src={mediaUrl(item.id, "thumb")}
                        alt={`Job evidence ${item.width ?? ""}x${item.height ?? ""}`}
                        loading="lazy"
                        style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 8, display: "block" }}
                      />
                    </a>
                    <button
                      type="button"
                      aria-label="Delete photo"
                      onClick={() => void removeMedia(item.id)}
                      style={{ position: "absolute", top: 4, right: 4, fontSize: 11, padding: "2px 6px" }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>

        <div>
          <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Voice notes ({media.filter((item) => item.kind === "audio").length})</h3>
          {media.filter((item) => item.kind === "audio").length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>No voice notes yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {media
                .filter((item) => item.kind === "audio")
                .map((item) => (
                  <div key={item.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <audio controls src={item.url} preload="metadata" />
                    <span className="mono" style={{ fontSize: 12 }}>
                      {fmtDuration(item.durationMs)} · {Math.round(item.bytes / 1024)} KB
                    </span>
                    <button type="button" className="btn" onClick={() => void removeMedia(item.id)}>
                      Delete
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>

        <div>
          <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Notes ({notes.length})</h3>
          <div style={{ display: "grid", gap: 8 }}>
            <textarea
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              placeholder="Add a note to this job…"
              rows={2}
              style={{ width: "100%", padding: 8, font: "inherit", border: "1px solid var(--border, #e5e7eb)", borderRadius: 8 }}
            />
            <button className="btn" type="button" disabled={!noteDraft.trim()} onClick={() => void submitNote()}>
              Add note
            </button>
            {notes.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>No notes yet.</p>
            ) : (
              notes.map((note) => (
                <div key={note.id} style={{ border: "1px solid var(--border, #e5e7eb)", borderRadius: 8, padding: 10 }}>
                  <p style={{ margin: "0 0 4px", whiteSpace: "pre-wrap" }}>{note.body}</p>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, opacity: 0.8 }}>
                    <span className="mono">{fmtTime(note.createdAt)}</span>
                    <button type="button" className="btn" onClick={() => void removeNote(note.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
