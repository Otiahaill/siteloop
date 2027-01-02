import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { googleBusinessConnections } from "./db/schema";
import { decryptSecret, encryptSecret, googleBusinessReady, saveGoogleConnection, type ReviewsEnv } from "./reviews";

type Db = DrizzleD1Database<Record<string, never>>;

const SCOPE = "https://www.googleapis.com/auth/business.manage";

export function googleAuthUrl(env: ReviewsEnv, origin: string, state: string) {
  const redirect = `${env.BETTER_AUTH_URL || origin}/api/reviews/google/callback`;
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID || "",
    redirect_uri: redirect,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(env: ReviewsEnv, origin: string, code: string) {
  const redirect = `${env.BETTER_AUTH_URL || origin}/api/reviews/google/callback`;
  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID || "",
    client_secret: env.GOOGLE_CLIENT_SECRET || "",
    redirect_uri: redirect,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error("Google did not return a token.");
  return (await response.json()) as { access_token: string; refresh_token?: string; expires_in?: number };
}

async function accessToken(db: Db, env: ReviewsEnv, organizationId: string) {
  const row = await db.select().from(googleBusinessConnections).where(eq(googleBusinessConnections.organizationId, organizationId)).get();
  if (!row?.accessTokenEnc || !env.GBP_TOKEN_SECRET) return null;
  return {
    row,
    token: await decryptSecret(env.GBP_TOKEN_SECRET, row.accessTokenEnc),
  };
}

async function googleGet(token: string, url: string) {
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export async function listGoogleAccounts(db: Db, env: ReviewsEnv, organizationId: string) {
  const auth = await accessToken(db, env, organizationId);
  if (!auth) return [];
  const result = await googleGet(auth.token, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
  if (!result.ok) return [];
  return ((result.data as { accounts?: { name: string; accountName?: string }[] }).accounts ?? []).map((account) => ({
    name: account.name,
    title: account.accountName || account.name,
  }));
}

export async function listGoogleLocations(db: Db, env: ReviewsEnv, organizationId: string, accountName: string) {
  const auth = await accessToken(db, env, organizationId);
  if (!auth) return [];
  const result = await googleGet(
    auth.token,
    `https://mybusinessbusinessinformation.googleapis.com/v1/${accountName}/locations?readMask=name,title`,
  );
  if (!result.ok) return [];
  return ((result.data as { locations?: { name: string; title?: string }[] }).locations ?? []).map((location) => ({
    name: location.name,
    title: location.title || location.name,
  }));
}

function normalizeReview(raw: Record<string, unknown>) {
  const reply = (raw.reviewReply || raw.reviewReply || {}) as Record<string, unknown>;
  const reviewer = (raw.reviewer || {}) as Record<string, unknown>;
  return {
    name: String(raw.name || ""),
    reviewId: String(raw.reviewId || ""),
    reviewer: String(reviewer.displayName || "Google reviewer"),
    rating: Number(
      raw.starRating === "FIVE"
        ? 5
        : raw.starRating === "FOUR"
          ? 4
          : raw.starRating === "THREE"
            ? 3
            : raw.starRating === "TWO"
              ? 2
              : raw.starRating === "ONE"
                ? 1
                : raw.starRating || 0,
    ),
    comment: String(raw.comment || ""),
    updateTime: String(raw.updateTime || raw.createTime || ""),
    reply: String(reply.comment || ""),
    replyState: String(reply.reviewReplyState || reply.reviewReplyState || ""),
  };
}

export async function listGoogleReviews(db: Db, env: ReviewsEnv, organizationId: string) {
  const auth = await accessToken(db, env, organizationId);
  if (!auth?.row.locationName) return { source: "none", reviews: [] as ReturnType<typeof normalizeReview>[] };
  const locationId = auth.row.locationName.split("/").pop();
  const modern = await googleGet(
    auth.token,
    `https://businessprofilereviews.googleapis.com/v1alpha/locations/${locationId}/reviews?pageSize=50`,
  );
  if (modern.ok) {
    const reviews = ((modern.data as { reviews?: Record<string, unknown>[] }).reviews ?? []).map(normalizeReview);
    return { source: "businessprofilereviews", reviews };
  }
  const legacyParent = auth.row.accountName && auth.row.locationName.includes("locations/")
    ? `${auth.row.accountName}/${auth.row.locationName.replace(/^accounts\/[^/]+\//, "")}`
    : auth.row.locationName;
  const legacy = await googleGet(auth.token, `https://mybusiness.googleapis.com/v4/${legacyParent}/reviews`);
  if (!legacy.ok) return { source: "unavailable", reviews: [] };
  const reviews = ((legacy.data as { reviews?: Record<string, unknown>[] }).reviews ?? []).map(normalizeReview);
  return { source: "v4", reviews };
}

export async function replyToGoogleReview(db: Db, env: ReviewsEnv, organizationId: string, reviewName: string, comment: string) {
  const auth = await accessToken(db, env, organizationId);
  if (!auth) throw new Error("Google is not connected.");
  const modernName = reviewName.includes("/reviews/") ? reviewName : `locations/${auth.row.locationName.split("/").pop()}/reviews/${reviewName}`;
  const modern = await fetch(`https://businessprofilereviews.googleapis.com/v1alpha/${modernName}/reply`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json" },
    body: JSON.stringify({ comment }),
  });
  if (modern.ok) return modern.json();
  const legacyName = reviewName.startsWith("accounts/")
    ? reviewName
    : `${auth.row.accountName}/${auth.row.locationName.replace(/^accounts\/[^/]+\//, "")}/reviews/${reviewName.split("/").pop()}`;
  const legacy = await fetch(`https://mybusiness.googleapis.com/v4/${legacyName}/reply`, {
    method: "PUT",
    headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json" },
    body: JSON.stringify({ comment }),
  });
  if (!legacy.ok) throw new Error("Google did not accept the reply.");
  return legacy.json();
}

export async function storeGoogleTokens(
  db: Db,
  env: ReviewsEnv,
  organizationId: string,
  userId: string,
  tokens: { access_token: string; refresh_token?: string; expires_in?: number },
) {
  if (!env.GBP_TOKEN_SECRET) throw new Error("GBP_TOKEN_SECRET is not set.");
  await saveGoogleConnection(db, organizationId, {
    accessTokenEnc: await encryptSecret(env.GBP_TOKEN_SECRET, tokens.access_token),
    refreshTokenEnc: tokens.refresh_token ? await encryptSecret(env.GBP_TOKEN_SECRET, tokens.refresh_token) : "",
    tokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
    connectedBy: userId,
  });
}

export function googleBusinessStatus(env: ReviewsEnv) {
  if (!googleBusinessReady(env)) {
    return { enabled: false, label: "Connect Google (coming soon)" };
  }
  return { enabled: true, label: "Connect Google" };
}
