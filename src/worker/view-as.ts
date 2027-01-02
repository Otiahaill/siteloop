import { and, eq, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { viewAsSessions } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export const VIEW_AS_COOKIE = "sl_view_as";

export function readCookie(request: Request, name: string) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

export function viewAsCookie(id: string, maxAge: number) {
  return `${VIEW_AS_COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearViewAsCookie() {
  return `${VIEW_AS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function activeViewAs(db: Db, request: Request, userId: string) {
  const id = readCookie(request, VIEW_AS_COOKIE);
  if (!id) return null;
  const row = await db
    .select()
    .from(viewAsSessions)
    .where(and(eq(viewAsSessions.id, id), eq(viewAsSessions.actorUserId, userId), isNull(viewAsSessions.endedAt)))
    .get();
  if (!row) return null;
  if (row.endsAt <= new Date().toISOString()) return null;
  return row;
}

export function isMutating(method: string) {
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}
