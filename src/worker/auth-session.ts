import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth, type AuthEnv } from "./auth";
import { authSessions, memberships } from "./db/schema";

export type AppSession = {
  id: string;
  userId: string;
  organizationId: string;
};

export async function readAppSession(env: AuthEnv, request: Request): Promise<AppSession | null> {
  const auth = createAuth(env, request);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id || !session.session?.id) return null;
  const db = drizzle(env.DB);
  const membershipRows = await db.select().from(memberships).where(eq(memberships.userId, session.user.id));
  if (!membershipRows.length) {
    return {
      id: session.session.id,
      userId: session.user.id,
      organizationId: "",
    };
  }
  const active = session.session.activeOrganizationId;
  const membership =
    membershipRows.find((row) => row.organizationId === active) ??
    membershipRows[0];
  if (!membership) return null;
  if (active !== membership.organizationId) {
    await db
      .update(authSessions)
      .set({ activeOrganizationId: membership.organizationId })
      .where(eq(authSessions.id, session.session.id));
  }
  return {
    id: session.session.id,
    userId: session.user.id,
    organizationId: membership.organizationId,
  };
}

export async function membershipFor(env: AuthEnv, userId: string, organizationId: string) {
  const db = drizzle(env.DB);
  return db
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)))
    .get();
}

export function copyAuthCookies(from: Response, to: Headers) {
  const cookies = typeof from.headers.getSetCookie === "function" ? from.headers.getSetCookie() : [];
  for (const cookie of cookies) to.append("Set-Cookie", cookie);
  if (!cookies.length) {
    const single = from.headers.get("set-cookie");
    if (single) to.append("Set-Cookie", single);
  }
}
