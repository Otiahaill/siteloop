import { useEffect, useMemo, useState } from "react";
import type { Job, JobTask, Technician } from "../../shared/types";
import { get, patch, post } from "../api";
import { initials } from "../components/ui";
import { apiUrl } from "../lib/api-base";
import { useSession } from "../session";

type View = "home" | "job" | "updates" | "profile";

async function uploadPhoto(jobId: string, taskId: string, slot: "before" | "after", file: File) {
  const form = new FormData();
  form.set("file", file);
  form.set("taskId", taskId);
  form.set("slot", slot);
  const response = await fetch(apiUrl(`/api/field/jobs/${jobId}/photos`), { method: "POST", body: form, credentials: "include" });
  const data = (await response.json()) as { job?: Job; error?: string };
  if (!response.ok) throw new Error(data.error || "Upload failed");
  return data.job!;
}

export function TechnicianApp() {
  const { user, branding, signOut } = useSession();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [view, setView] = useState<View>("home");
  const [tech, setTech] = useState<Technician | null>(null);
  const [error, setError] = useState("");
  const [newTask, setNewTask] = useState("");
  const today = useMemo(
    () => new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).toUpperCase(),
    [],
  );

  async function load() {
    const [list, me] = await Promise.all([get<Job[]>("/api/field/jobs"), get<{ technician: Technician | null }>("/api/field/me")]);
    setJobs(list);
    setTech(me.technician);
  }

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load jobs."));
  }, []);

  async function openJob(id: string) {
    const next = await get<Job>(`/api/field/jobs/${id}`);
    setJob(next);
    setView("job");
  }

  const firstName = (user?.name || "there").split(" ")[0];

  return (
    <div className="tech-app">
      <header className="tech-top">
        <div className="spread">
          <div className="brand">
            SITELOOP <span>FIELD</span>
          </div>
          <div className="avatar">{initials(user?.name || "SL")}</div>
        </div>
        {view === "home" ? (
          <div className="hello">
            <small>{today}</small>
            <h1>Hello, {firstName}.</h1>
            <div className="profileline">
              <span>
                Field technician · {branding?.companyName || "Workspace"}
              </span>
              <span>● On duty</span>
            </div>
          </div>
        ) : null}
      </header>

      {error ? <p className="tech-error">{error}</p> : null}

      {view === "home" ? (
        <main className="tech-content">
          <div className="spread">
            <h2>YOUR DAY</h2>
            <span className="chip">{jobs.length} assigned jobs</span>
          </div>
          {jobs.map((item) => (
            <article className={`tech-job${item.status === "in_progress" ? " active" : ""}`} key={item.id}>
              <div className="spread">
                <strong>{item.title}</strong>
                <span className="chip">{item.proof?.status === "submitted" ? "Awaiting approval" : item.status.replace("_", " ")}</span>
              </div>
              <p>
                {item.code} · {item.client?.companyName || "No client"}
              </p>
              <p>{item.siteAddress}</p>
              <div className="spread">
                <small>
                  {item.tasks?.length ?? 0} task{(item.tasks?.length ?? 0) === 1 ? "" : "s"}
                </small>
                <button className="btn btn-primary" type="button" onClick={() => void openJob(item.id)}>
                  Open job →
                </button>
              </div>
            </article>
          ))}
        </main>
      ) : null}

      {view === "job" && job ? (
        <main className="tech-content">
          <button className="btn" type="button" onClick={() => setView("home")}>
            ← My jobs
          </button>
          <div className="spread" style={{ marginTop: 12 }}>
            <div>
              <small className="muted">
                {job.code} · {job.client?.companyName}
              </small>
              <h2>{job.title}</h2>
            </div>
            <span className="chip">{job.proof?.status === "submitted" ? "Awaiting approval" : job.proof?.status === "approved" ? "Approved" : "In progress"}</span>
          </div>
          <section className="card">
            <div className="spread">
              <h3>JOB PROGRESS</h3>
              <strong>
                {(job.tasks ?? []).filter((task) => task.done).length} of {(job.tasks ?? []).length} tasks
              </strong>
            </div>
            <div className="progress">
              <span
                style={{
                  width: `${(job.tasks ?? []).length ? (((job.tasks ?? []).filter((task) => task.done).length / (job.tasks ?? []).length) * 100) : 0}%`,
                }}
              />
            </div>
            {(job.tasks ?? []).map((task) => (
              <TaskEditor
                key={task.id}
                jobId={job.id}
                task={task}
                locked={job.proof?.status === "approved"}
                onJob={setJob}
              />
            ))}
            {job.proof?.status !== "approved" ? (
              <div className="row" style={{ marginTop: 8 }}>
                <input value={newTask} onChange={(event) => setNewTask(event.target.value)} placeholder="New task" />
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    if (!newTask.trim()) return;
                    void post<Job>(`/api/field/jobs/${job.id}/tasks`, { name: newTask.trim() }).then((next) => {
                      setJob(next);
                      setNewTask("");
                    });
                  }}
                >
                  Add task
                </button>
              </div>
            ) : null}
          </section>
          <section className="card">
            <h3>WORK NOTES</h3>
            <textarea
              defaultValue={job.proof?.workNotes ?? ""}
              placeholder="Add an observation, material used or issue..."
              onBlur={(event) => {
                void patch<Job>(`/api/field/jobs/${job.id}/proof`, { workNotes: event.target.value }).then(setJob);
              }}
            />
          </section>
          <section className="card">
            <h3>SAFETY & COMPLETION</h3>
            <label className="taskrow">
              <input
                type="checkbox"
                checked={Boolean(job.proof?.safetyAreaSafe)}
                onChange={(event) => void patch<Job>(`/api/field/jobs/${job.id}/proof`, { safetyAreaSafe: event.target.checked }).then(setJob)}
              />
              <span>Work area left safe and tidy</span>
            </label>
            <label className="taskrow">
              <input
                type="checkbox"
                checked={Boolean(job.proof?.safetyToolsAccounted)}
                onChange={(event) =>
                  void patch<Job>(`/api/field/jobs/${job.id}/proof`, { safetyToolsAccounted: event.target.checked }).then(setJob)
                }
              />
              <span>Tools and materials accounted for</span>
            </label>
            <button
              className="btn btn-primary"
              type="button"
              style={{ width: "100%", marginTop: 12 }}
              disabled={job.proof?.status === "approved"}
              onClick={() => {
                void post<Job>(`/api/field/jobs/${job.id}/submit`)
                  .then((next) => {
                    setJob(next);
                    setError("");
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not submit."));
              }}
            >
              {job.proof?.status === "submitted" ? "Submitted for approval" : "Submit completion for approval"}
            </button>
            <p className="muted" style={{ fontSize: 12 }}>
              Technicians submit completion evidence. An authorised supervisor approves the customer report.
            </p>
          </section>
        </main>
      ) : null}

      {view === "updates" ? (
        <main className="tech-content">
          <h2>UPDATES</h2>
          {jobs.filter((item) => item.proof?.status === "submitted" || item.status === "in_progress").map((item) => (
            <div className="card" key={item.id}>
              <strong>{item.title}</strong>
              <p className="muted">
                {item.code} · {item.proof?.status === "submitted" ? "Waiting for manager approval" : "Assigned and in progress"}
              </p>
            </div>
          ))}
        </main>
      ) : null}

      {view === "profile" ? (
        <main className="tech-content">
          <section className="card">
            <div className="avatar">{initials(user?.name || "SL")}</div>
            <h2>{user?.name}</h2>
            <p className="muted">
              {tech?.trade || "Technician"} · {branding?.companyName}
            </p>
            <p>Phone: {tech?.phone || user?.phone}</p>
            <button className="btn" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </section>
        </main>
      ) : null}

      <nav className="tech-bottom">
        <button className={view === "home" ? "active" : ""} type="button" onClick={() => setView("home")}>
          Today
        </button>
        <button className={view === "job" ? "active" : ""} type="button" onClick={() => (job ? setView("job") : setView("home"))}>
          My jobs
        </button>
        <button className={view === "updates" ? "active" : ""} type="button" onClick={() => setView("updates")}>
          Updates
        </button>
        <button className={view === "profile" ? "active" : ""} type="button" onClick={() => setView("profile")}>
          Profile
        </button>
      </nav>
    </div>
  );
}

function TaskEditor({
  jobId,
  task,
  locked,
  onJob,
}: {
  jobId: string;
  task: JobTask;
  locked: boolean;
  onJob: (job: Job) => void;
}) {
  return (
    <div className="proof-task">
      <label className="taskrow">
        <input
          type="checkbox"
          checked={task.done}
          disabled={locked}
          onChange={(event) => void patch<Job>(`/api/field/tasks/${task.id}`, { done: event.target.checked }).then(onJob)}
        />
        <input
          defaultValue={task.name}
          disabled={locked}
          onBlur={(event) => void patch<Job>(`/api/field/tasks/${task.id}`, { name: event.target.value }).then(onJob)}
        />
      </label>
      <div className="two">
        <label className="photo-slot">
          {task.beforeUrl ? <img src={apiUrl(task.beforeUrl)} alt="Before" /> : <span>Tap to add before photo</span>}
          <input
            type="file"
            accept="image/*"
            disabled={locked}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadPhoto(jobId, task.id, "before", file).then(onJob);
            }}
          />
        </label>
        <label className="photo-slot">
          {task.afterUrl ? <img src={apiUrl(task.afterUrl)} alt="After" /> : <span>Tap to add after photo</span>}
          <input
            type="file"
            accept="image/*"
            disabled={locked}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadPhoto(jobId, task.id, "after", file).then(onJob);
            }}
          />
        </label>
      </div>
      <textarea
        placeholder="Work done, one per line"
        defaultValue={task.workDone.join("\n")}
        disabled={locked}
        onBlur={(event) =>
          void patch<Job>(`/api/field/tasks/${task.id}`, {
            workDone: event.target.value.split("\n").map((line) => line.trim()).filter(Boolean),
          }).then(onJob)
        }
      />
    </div>
  );
}
