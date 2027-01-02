import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { newId } from "./crypto";
import { billingEvents, billingSubscriptions, orgPlatform, organizations, retainerInvoices } from "./db/schema";
import { ensureOrgPlatform } from "./limits";
import { verifyPaddleSignature, verifyPaystackSignature } from "./billing-verify";

export { verifyPaddleSignature, verifyPaystackSignature };

type Db = DrizzleD1Database<Record<string, never>>;

export type BillingEnv = {
  PADDLE_WEBHOOK_SECRET?: string;
  PAYSTACK_SECRET_KEY?: string;
};

async function rememberEvent(db: Db, provider: string, eventId: string, eventType: string, payload: string) {
  const existing = await db
    .select()
    .from(billingEvents)
    .where(eq(billingEvents.eventId, eventId))
    .get();
  if (existing && existing.provider === provider) return false;
  await db.insert(billingEvents).values({
    id: newId("bev"),
    provider,
    eventId,
    eventType,
    payloadJson: payload.slice(0, 8000),
    processedAt: new Date().toISOString(),
  });
  return true;
}

export async function applyManualSubscription(
  db: Db,
  input: {
    organizationId: string;
    planId: string;
    status: string;
    mrrCents: number;
    currency: string;
    trialEndsAt?: string | null;
    currentPeriodEnd?: string | null;
  },
) {
  const stamp = new Date().toISOString();
  await ensureOrgPlatform(db, input.organizationId);
  await db
    .update(organizations)
    .set({ plan: input.planId })
    .where(eq(organizations.id, input.organizationId));
  await db
    .update(orgPlatform)
    .set({
      billingStatus: input.status,
      billingProvider: "manual",
      mrrCents: input.mrrCents,
      currency: input.currency,
      trialEndsAt: input.trialEndsAt ?? null,
      currentPeriodEnd: input.currentPeriodEnd ?? null,
      updatedAt: stamp,
    })
    .where(eq(orgPlatform.organizationId, input.organizationId));
  const existing = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.organizationId, input.organizationId))
    .get();
  if (existing) {
    await db
      .update(billingSubscriptions)
      .set({
        provider: "manual",
        planId: input.planId,
        status: input.status,
        mrrCents: input.mrrCents,
        currency: input.currency,
        trialEndsAt: input.trialEndsAt ?? null,
        currentPeriodEnd: input.currentPeriodEnd ?? null,
        updatedAt: stamp,
      })
      .where(eq(billingSubscriptions.id, existing.id));
  } else {
    await db.insert(billingSubscriptions).values({
      id: newId("sub"),
      organizationId: input.organizationId,
      provider: "manual",
      externalId: `manual_${input.organizationId}`,
      planId: input.planId,
      status: input.status,
      mrrCents: input.mrrCents,
      currency: input.currency,
      trialEndsAt: input.trialEndsAt ?? null,
      currentPeriodEnd: input.currentPeriodEnd ?? null,
      rawJson: "",
      updatedAt: stamp,
    });
  }
}

export async function handlePaddleWebhook(db: Db, env: BillingEnv, rawBody: string, signature: string | undefined) {
  const verified = await verifyPaddleSignature(env.PADDLE_WEBHOOK_SECRET, signature, rawBody);
  if (!verified.ok) return { status: 401 as const, body: { error: "Invalid Paddle signature." } };
  if (verified.skipped) return { status: 200 as const, body: { ok: true, skipped: true } };
  const payload = JSON.parse(rawBody) as {
    event_id?: string;
    event_type?: string;
    data?: {
      id?: string;
      status?: string;
      custom_data?: { organization_id?: string };
      items?: { price?: { unit_price?: { amount?: string } } }[];
      current_billing_period?: { ends_at?: string };
      trial_dates?: { ends_at?: string };
    };
  };
  const eventId = payload.event_id || newId("paddle");
  const fresh = await rememberEvent(db, "paddle", eventId, payload.event_type || "", rawBody);
  if (!fresh) return { status: 200 as const, body: { ok: true, duplicate: true } };
  const orgId = payload.data?.custom_data?.organization_id;
  if (orgId) {
    const amount = Number(payload.data?.items?.[0]?.price?.unit_price?.amount ?? 0);
    await applyManualSubscription(db, {
      organizationId: orgId,
      planId: "team",
      status: payload.data?.status || "active",
      mrrCents: Number.isFinite(amount) ? amount : 0,
      currency: "GBP",
      trialEndsAt: payload.data?.trial_dates?.ends_at ?? null,
      currentPeriodEnd: payload.data?.current_billing_period?.ends_at ?? null,
    });
    await db
      .update(orgPlatform)
      .set({ billingProvider: "paddle", paddleSubscriptionId: payload.data?.id ?? null, updatedAt: new Date().toISOString() })
      .where(eq(orgPlatform.organizationId, orgId));
  }
  return { status: 200 as const, body: { ok: true } };
}

export async function handlePaystackWebhook(db: Db, env: BillingEnv, rawBody: string, signature: string | undefined) {
  const verified = await verifyPaystackSignature(env.PAYSTACK_SECRET_KEY, signature, rawBody);
  if (!verified.ok) return { status: 401 as const, body: { error: "Invalid Paystack signature." } };
  if (verified.skipped) return { status: 200 as const, body: { ok: true, skipped: true } };
  const payload = JSON.parse(rawBody) as {
    event?: string;
    data?: { id?: number | string; reference?: string; amount?: number; status?: string; metadata?: { retainer_id?: string } };
  };
  const eventId = String(payload.data?.id || payload.data?.reference || newId("paystack"));
  const fresh = await rememberEvent(db, "paystack", eventId, payload.event || "", rawBody);
  if (!fresh) return { status: 200 as const, body: { ok: true, duplicate: true } };
  const retainerId = payload.data?.metadata?.retainer_id;
  if (retainerId && payload.event === "charge.success") {
    await db.insert(retainerInvoices).values({
      id: newId("rin"),
      retainerId,
      amountCents: Number(payload.data?.amount ?? 0),
      currency: "GBP",
      status: "paid",
      provider: "paystack",
      externalId: String(payload.data?.reference || eventId),
      issuedAt: new Date().toISOString(),
      paidAt: new Date().toISOString(),
    });
  }
  return { status: 200 as const, body: { ok: true } };
}
