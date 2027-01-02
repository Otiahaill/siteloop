export type AccessEnv = {
  CF_ACCESS_AUD?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  APP_ENV?: string;
  ENVIRONMENT?: string;
  ADMIN_DEV_BYPASS?: string;
};

export type AccessIdentity = {
  email: string;
  sub: string;
};

type Jwk = JsonWebKey & { kid?: string };

const jwksCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();

function teamHost(domain: string) {
  return domain.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function b64urlToBytes(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson(part: string) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as Record<string, unknown>;
}

export function isLocalAdminHost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".local");
}

export function accessConfigured(env: AccessEnv) {
  return Boolean(env.CF_ACCESS_AUD && env.CF_ACCESS_TEAM_DOMAIN);
}

async function loadJwks(teamDomain: string) {
  const host = teamHost(teamDomain);
  const cached = jwksCache.get(host);
  if (cached && Date.now() - cached.fetchedAt < 60 * 60 * 1000) return cached.keys;
  const response = await fetch(`https://${host}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error("Could not load Cloudflare Access certs.");
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = body.keys ?? [];
  jwksCache.set(host, { keys, fetchedAt: Date.now() });
  return keys;
}

async function verifyRs256(token: string, jwk: Jwk) {
  const [header, payload, signature] = token.split(".");
  if (!header || !payload || !signature) return false;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(signature),
    new TextEncoder().encode(`${header}.${payload}`),
  );
}

export async function verifyAccessJwt(
  env: AccessEnv,
  request: Request,
  now = Date.now(),
): Promise<{ ok: true; identity: AccessIdentity } | { ok: false; error: string; status: 401 | 403 }> {
  const url = new URL(request.url);
  if (!accessConfigured(env)) {
    if (isLocalAdminHost(url.hostname) && env.ADMIN_DEV_BYPASS === "1") {
      return { ok: true, identity: { email: "local-dev@siteloop.site", sub: "local-dev" } };
    }
    return { ok: false, error: "Cloudflare Access is not configured.", status: 403 };
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion") || "";
  if (!token) return { ok: false, error: "Cloudflare Access is required.", status: 401 };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, error: "Cloudflare Access token is invalid.", status: 401 };

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
  } catch {
    return { ok: false, error: "Cloudflare Access token is invalid.", status: 401 };
  }

  const team = teamHost(env.CF_ACCESS_TEAM_DOMAIN || "");
  const issuer = `https://${team}`;
  const aud = payload.aud;
  const audOk = Array.isArray(aud) ? aud.includes(env.CF_ACCESS_AUD) : aud === env.CF_ACCESS_AUD;
  if (!audOk) return { ok: false, error: "Cloudflare Access audience mismatch.", status: 403 };
  if (payload.iss !== issuer) return { ok: false, error: "Cloudflare Access issuer mismatch.", status: 403 };
  const exp = Number(payload.exp ?? 0) * 1000;
  const nbf = Number(payload.nbf ?? 0) * 1000;
  if (exp && now >= exp) return { ok: false, error: "Cloudflare Access token expired.", status: 401 };
  if (nbf && now + 60_000 < nbf) return { ok: false, error: "Cloudflare Access token is not yet valid.", status: 401 };

  try {
    const keys = await loadJwks(team);
    const kid = typeof header.kid === "string" ? header.kid : "";
    const candidates = kid ? keys.filter((key) => key.kid === kid) : keys;
    for (const key of candidates.length ? candidates : keys) {
      if (await verifyRs256(token, key)) {
        const email = String(payload.email || payload.common_name || "");
        return { ok: true, identity: { email, sub: String(payload.sub || "") } };
      }
    }
  } catch {
    return { ok: false, error: "Could not verify Cloudflare Access.", status: 403 };
  }
  return { ok: false, error: "Cloudflare Access token is invalid.", status: 401 };
}

export function resetAccessJwksCache() {
  jwksCache.clear();
}
