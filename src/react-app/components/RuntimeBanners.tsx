import { useEffect, useState } from "react";
import { get } from "../api";
import { useSession } from "../session";

type Runtime = {
  announcement: { id: string; body: string } | null;
  suspended: boolean;
  suspendedReason: string;
};

type ViewAs = {
  active: boolean;
  name?: string;
  startedAt?: string;
};

export function RuntimeBanners() {
  const { user } = useSession();
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [viewAs, setViewAs] = useState<ViewAs | null>(null);

  useEffect(() => {
    if (!user) return;
    void get<Runtime>("/api/runtime").then(setRuntime).catch(() => setRuntime(null));
    void get<ViewAs>("/api/view-as").then(setViewAs).catch(() => setViewAs(null));
  }, [user]);

  if (!user) return null;
  return (
    <>
      {viewAs?.active ? (
        <div style={{ background: "rgba(217,119,6,0.16)", borderBottom: "1px solid #d97706", padding: "10px 14px", fontSize: 13 }}>
          <strong>Viewing as {viewAs.name}</strong> · read-only · logged
        </div>
      ) : null}
      {runtime?.suspended ? (
        <div style={{ background: "var(--danger-bg)", color: "var(--danger)", padding: "10px 14px", fontSize: 13 }}>
          This workspace is suspended. {runtime.suspendedReason}
        </div>
      ) : null}
      {runtime?.announcement ? (
        <div style={{ background: "#141619", color: "#eceae3", padding: "10px 14px", fontSize: 13 }}>
          <span style={{ color: "#d97706" }}>● </span>
          {runtime.announcement.body}
        </div>
      ) : null}
    </>
  );
}
