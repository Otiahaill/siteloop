import { and, eq, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { InviteRole, MemberRole, SeatUsage, TeamInvite, TeamMember } from "../shared/types";
import { hashPassword, newId, randomToken, sha256Hex } from "./crypto";
import { invites, memberships, organizations, technicians, users } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

const INVITE_DAYS = 7;

function nowIso() {
  return new Date().toISOString();
}

export async function seatUsage(db: Db, organizationId: string): Promise<SeatUsage> {
  const org = await db.select().from(organizations).where(eq(organizations.id, organizationId)).get();
  const members = await db.select().from(memberships).where(eq(memberships.organizationId, organizationId));
  const pending = await db
    .select()
    .from(invites)
    .where(and(eq(invites.organizationId, organizationId), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
  const livePending = pending.filter((row) => row.expiresAt >= nowIso());
  const seatLimit = org?.seatLimit ?? 5;
  const extraSeats = org?.extraSeats ?? 0;
  return {
    plan: org?.plan ?? "team",
    seatLimit,
    extraSeats,
    seatsTotal: Math.max(5, seatLimit + extraSeats),
    seatsUsed: members.length,
    pendingInvites: livePending.length,
  };
}

export async function listTeam(db: Db, organizationId: string): Promise<TeamMember[]> {
  const rows = await db.select().from(memberships).where(eq(memberships.organizationId, organizationId));
  const members: TeamMember[] = [];
  for (const row of rows) {
    const user = await db.select().from(users).where(eq(users.id, row.userId)).get();
    if (!user) continue;
    members.push({
      id: row.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: (row.role === "member" ? "manager" : row.role) as MemberRole,
      technicianId: row.technicianId,
      createdAt: row.createdAt,
    });
  }
  const order = { owner: 0, manager: 1, technician: 2 };
  return members.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.name.localeCompare(b.name));
}

export async function listInvites(db: Db, organizationId: string): Promise<TeamInvite[]> {
  const rows = await db
    .select()
    .from(invites)
    .where(and(eq(invites.organizationId, organizationId), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
  return rows
    .filter((row) => row.expiresAt >= nowIso())
    .map((row) => ({
      id: row.id,
      role: row.role as InviteRole,
      name: row.name,
      phone: row.phone,
      email: row.email,
      trade: row.trade,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
    }));
}

export async function createInvite(
  db: Db,
  input: {
    organizationId: string;
    createdBy: string;
    actorRole: string;
    role: InviteRole;
    name: string;
    phone: string;
    email: string;
    trade: string;
    technicianId?: string | null;
  },
) {
  if (input.role === "manager" && input.actorRole !== "owner") {
    return { ok: false as const, error: "Only the owner can invite a manager.", status: 403 as const };
  }
  if (!input.phone && !input.email) {
    return { ok: false as const, error: "Add a phone number or an email address.", status: 400 as const };
  }
  const usage = await seatUsage(db, input.organizationId);
  if (usage.seatsUsed + usage.pendingInvites >= usage.seatsTotal) {
    return { ok: false as const, error: `This workspace is using all ${usage.seatsTotal} seats.`, status: 409 as const };
  }

  let technicianId = input.technicianId ?? null;
  if (input.role === "technician") {
    if (technicianId) {
      const existing = await db
        .select()
        .from(technicians)
        .where(and(eq(technicians.id, technicianId), eq(technicians.organizationId, input.organizationId)))
        .get();
      if (!existing) return { ok: false as const, error: "Technician not found.", status: 404 as const };
    } else {
      const stamp = nowIso();
      technicianId = newId("tec");
      await db.insert(technicians).values({
        id: technicianId,
        organizationId: input.organizationId,
        name: input.name,
        trade: input.trade || "Technician",
        phone: input.phone,
        email: input.email,
        rateKes: 0,
        rateUnit: "daily",
        availability: "available",
        notes: "",
        createdAt: stamp,
        updatedAt: stamp,
      });
    }
  }

  const token = randomToken();
  const stamp = nowIso();
  const expires = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const id = newId("inv");
  await db.insert(invites).values({
    id,
    organizationId: input.organizationId,
    role: input.role,
    name: input.name,
    phone: input.phone,
    email: input.email,
    trade: input.trade,
    technicianId,
    tokenHash: await sha256Hex(token),
    createdBy: input.createdBy,
    expiresAt: expires,
    createdAt: stamp,
  });
  return {
    ok: true as const,
    invite: {
      id,
      role: input.role,
      name: input.name,
      phone: input.phone,
      email: input.email,
      trade: input.trade,
      expiresAt: expires,
      createdAt: stamp,
      token,
    },
  };
}

export async function readInvite(db: Db, token: string) {
  const tokenHash = await sha256Hex(token);
  const invite = await db.select().from(invites).where(eq(invites.tokenHash, tokenHash)).get();
  if (!invite) return { ok: false as const, error: "This invite link is not valid.", status: 404 as const };
  if (invite.revokedAt) return { ok: false as const, error: "This invite was revoked.", status: 410 as const };
  if (invite.acceptedAt) return { ok: false as const, error: "This invite has already been used.", status: 410 as const };
  if (invite.expiresAt < nowIso()) return { ok: false as const, error: "This invite has expired.", status: 410 as const };
  const org = await db.select().from(organizations).where(eq(organizations.id, invite.organizationId)).get();
  return {
    ok: true as const,
    invite: {
      name: invite.name,
      role: invite.role,
      phone: invite.phone,
      email: invite.email,
      organizationName: org?.name ?? "Site Loop",
      expiresAt: invite.expiresAt,
    },
    row: invite,
  };
}

export async function acceptInvite(
  db: Db,
  token: string,
  input: { password: string; email?: string; phone?: string },
) {
  const found = await readInvite(db, token);
  if (!found.ok) return found;
  const invite = found.row;
  const email = (input.email || invite.email).trim().toLowerCase();
  const phone = (input.phone || invite.phone).trim();
  if (!email) return { ok: false as const, error: "Enter an email address to finish creating your account.", status: 400 as const };
  if (input.password.length < 8) return { ok: false as const, error: "Password must be at least 8 characters.", status: 400 as const };

  const usage = await seatUsage(db, invite.organizationId);
  if (usage.seatsUsed >= usage.seatsTotal) {
    return { ok: false as const, error: "This workspace has no seats left.", status: 409 as const };
  }

  const existingEmail = await db.select().from(users).where(eq(users.email, email)).get();
  if (existingEmail) return { ok: false as const, error: "An account with that email already exists. Sign in instead.", status: 409 as const };

  const stamp = nowIso();
  const userId = newId("usr");
  await db.insert(users).values({
    id: userId,
    email,
    phone,
    name: invite.name,
    passwordHash: await hashPassword(input.password),
    createdAt: stamp,
  });
  await db.insert(memberships).values({
    id: newId("mem"),
    organizationId: invite.organizationId,
    userId,
    role: invite.role,
    technicianId: invite.technicianId,
    createdAt: stamp,
  });
  if (invite.technicianId) {
    await db
      .update(technicians)
      .set({ userId, email, phone, updatedAt: stamp })
      .where(and(eq(technicians.id, invite.technicianId), eq(technicians.organizationId, invite.organizationId)));
  }
  await db
    .update(invites)
    .set({ acceptedAt: stamp, acceptedBy: userId })
    .where(eq(invites.id, invite.id));
  return { ok: true as const, userId, organizationId: invite.organizationId, role: invite.role };
}
