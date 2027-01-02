function timingSafeEqualHex(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, payload: string, hash: "SHA-256" | "SHA-512") {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyPaddleSignature(secret: string | undefined, header: string | undefined, rawBody: string) {
  if (!secret) return { ok: true, skipped: true as const };
  if (!header) return { ok: false, skipped: false as const };
  const parts = Object.fromEntries(
    header.split(";").map((piece) => {
      const [k, ...rest] = piece.trim().split("=");
      return [k, rest.join("=")];
    }),
  );
  const ts = parts.ts;
  const h1 = parts.h1;
  if (!ts || !h1) return { ok: false, skipped: false as const };
  const expected = await hmacHex(secret, `${ts}:${rawBody}`, "SHA-256");
  return { ok: timingSafeEqualHex(expected, h1), skipped: false as const };
}

export async function verifyPaystackSignature(secret: string | undefined, header: string | undefined, rawBody: string) {
  if (!secret) return { ok: true, skipped: true as const };
  if (!header) return { ok: false, skipped: false as const };
  const expected = await hmacHex(secret, rawBody, "SHA-512");
  return { ok: timingSafeEqualHex(expected, header), skipped: false as const };
}
