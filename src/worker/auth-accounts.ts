import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { hashPassword as hashBetterPassword } from "better-auth/crypto";
import { accounts, users } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export async function ensureCredentialAccountForUser(db: Db, user: typeof users.$inferSelect) {
  const now = new Date().toISOString();
  if (!user.updatedAt) {
    await db.update(users).set({ updatedAt: user.createdAt || now, emailVerified: true }).where(eq(users.id, user.id));
  }
  const existing = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
    .get();
  if (existing || !user.passwordHash) return;
  await db.insert(accounts).values({
    id: `acc_${user.id}`,
    accountId: user.id,
    providerId: "credential",
    userId: user.id,
    password: user.passwordHash,
    createdAt: user.createdAt || now,
    updatedAt: now,
  });
}

/** One-shot backfill. Do not call this from /api/health or every sign-in: it scans every user. */
export async function ensureCredentialAccounts(db: Db) {
  const rows = await db.select().from(users);
  for (const user of rows) {
    await ensureCredentialAccountForUser(db, user);
  }
}

export async function rehashLegacyPassword(db: Db, userId: string, password: string) {
  const account = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
    .get();
  if (!account?.password?.startsWith("pbkdf2$")) return;
  const next = await hashBetterPassword(password);
  const stamp = new Date().toISOString();
  await db.update(accounts).set({ password: next, updatedAt: stamp }).where(eq(accounts.id, account.id));
  await db.update(users).set({ passwordHash: next, updatedAt: stamp }).where(eq(users.id, userId));
}
