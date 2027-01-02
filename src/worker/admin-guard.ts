import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { verifyAccessJwt, type AccessEnv } from "./access-jwt";
import { isAdminApiPath, isAdminHostname } from "./admin-host";
import { readAppSession } from "./auth-session";
import type { AuthEnv } from "./auth";
import { users } from "./db/schema";

export type AdminActor = {
  userId: string;
  email: string;
  name: string;
  sessionId: string;
  accessEmail: string;
};

export async function requireAdmin(
  env: AuthEnv & AccessEnv,
  request: Request,
): Promise<{ ok: true; actor: AdminActor } | { ok: false; status: 401 | 403; error: string; enroll?: boolean }> {
  const url = new URL(request.url);
  if (isAdminApiPath(url.pathname) && !isAdminHostname(url.hostname) && !url.pathname.startsWith("/api/admin/session")) {
    // Local Vite serves the admin UI at /admin on localhost, which isAdminHostname already allows.
    // Customer hosts must never expose admin APIs.
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return { ok: false, status: 403, error: "Admin APIs are only available on the admin host." };
    }
  }
  if (!isAdminHostname(url.hostname) && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    return { ok: false, status: 403, error: "Admin APIs are only available on the admin host." };
  }

  const access = await verifyAccessJwt(env, request);
  if (!access.ok) return { ok: false, status: access.status, error: access.error };

  const session = await readAppSession(env, request);
  if (!session) return { ok: false, status: 401, error: "Admin sign-in required." };

  const db = drizzle(env.DB);
  const user = await db.select().from(users).where(eq(users.id, session.userId)).get();
  if (!user?.platformAdmin) return { ok: false, status: 403, error: "Platform admin access required." };
  if (!user.twoFactorEnabled) {
    return { ok: false, status: 403, error: "Enrol an authenticator app before using admin.", enroll: true };
  }

  return {
    ok: true,
    actor: {
      userId: user.id,
      email: user.email,
      name: user.name,
      sessionId: session.id,
      accessEmail: access.identity.email,
    },
  };
}

export function isAdminAuthPath(path: string) {
  return (
    path === "/api/admin/session" ||
    path === "/api/admin/auth/signin" ||
    path === "/api/admin/auth/totp" ||
    path === "/api/admin/auth/enroll" ||
    path === "/api/admin/auth/enroll/verify" ||
    path === "/api/admin/auth/signout"
  );
}
