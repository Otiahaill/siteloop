import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { normalizeBranding } from "../shared/locale";
import type { Branding, SessionUser, Workspace } from "../shared/types";
import { ApiError, get, post } from "./api";
import { clearAllOrgCaches } from "./cache";

type MeResponse = {
  user: SessionUser;
  organizationId: string;
  role: string;
  technicianId: string | null;
  onboardingCompleted: boolean;
  workspaces: Workspace[];
  branding: Branding | null;
};

type SessionContextValue = {
  loading: boolean;
  user: SessionUser | null;
  organizationId: string | null;
  role: string;
  technicianId: string | null;
  onboardingCompleted: boolean;
  workspaces: Workspace[];
  branding: Branding | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  setBranding: (branding: Branding) => void;
  setOnboardingCompleted: (value: boolean) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);
const SESSION_CACHE_KEY = "siteloop-session";

function readCachedSession(): MeResponse | null {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    return raw ? (JSON.parse(raw) as MeResponse) : null;
  } catch {
    return null;
  }
}

function writeCachedSession(me: MeResponse | null) {
  if (!me) localStorage.removeItem(SESSION_CACHE_KEY);
  else localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(me));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const cached = readCachedSession();
  const [loading, setLoading] = useState(!cached);
  const [user, setUser] = useState<SessionUser | null>(cached?.user ?? null);
  const [organizationId, setOrganizationId] = useState<string | null>(cached?.organizationId ?? null);
  const [role, setRole] = useState(cached?.role ?? "owner");
  const [technicianId, setTechnicianId] = useState<string | null>(cached?.technicianId ?? null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(cached ? Boolean(cached.onboardingCompleted) : true);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(cached?.workspaces ?? []);
  const [branding, setBranding] = useState<Branding | null>(cached?.branding ? normalizeBranding(cached.branding) : null);

  const applyMe = (me: MeResponse) => {
    setUser(me.user);
    setOrganizationId(me.organizationId);
    setRole(me.role || "owner");
    setTechnicianId(me.technicianId ?? null);
    setOnboardingCompleted(Boolean(me.onboardingCompleted));
    setWorkspaces(me.workspaces);
    setBranding(me.branding ? normalizeBranding(me.branding) : null);
    writeCachedSession(me);
  };

  const clearSession = () => {
    setUser(null);
    setOrganizationId(null);
    setRole("owner");
    setTechnicianId(null);
    setOnboardingCompleted(true);
    setWorkspaces([]);
    setBranding(null);
    writeCachedSession(null);
  };

  const refresh = async () => {
    try {
      const me = await get<MeResponse>("/api/auth/me");
      applyMe(me);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
      } else {
        const cached = readCachedSession();
        if (cached) applyMe(cached);
        else clearSession();
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      loading,
      user,
      organizationId,
      role,
      technicianId,
      onboardingCompleted,
      workspaces,
      branding,
      refresh,
      setBranding: (next) => {
        setBranding(next);
        const cached = readCachedSession();
        if (cached) writeCachedSession({ ...cached, branding: next });
      },
      setOnboardingCompleted,
      signOut: async () => {
        try {
          await post("/api/auth/signout");
        } catch {
          // Still clear local state if the network is down.
        }
        clearAllOrgCaches();
        clearSession();
      },
    }),
    [loading, user, organizationId, role, technicianId, onboardingCompleted, workspaces, branding],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("SessionProvider missing");
  return ctx;
}
