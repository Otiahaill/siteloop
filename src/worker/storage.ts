/**
 * Object storage used for photos, logos, stamps, signatures and form heroes.
 * Call sites depend on this interface so R2 can be swapped later without a rewrite.
 *
 * Signed URLs are Worker HMAC links, not provider-native presigns. That keeps the
 * free plan free of extra S3 API tokens and works for any backend that can get().
 */

export type StoredObject = {
  body: ReadableStream | null;
  size: number;
  contentType: string | null;
  etag: string | null;
  writeHttpMetadata: (headers: Headers) => void;
};

export type PutOptions = {
  contentType?: string;
};

export type SignedUrlOptions = {
  expiresInSeconds?: number;
  origin: string;
};

export interface ObjectStorage {
  put(key: string, body: Uint8Array | ArrayBuffer | ReadableStream, options?: PutOptions): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
  signedUrl(key: string, options: SignedUrlOptions): Promise<string>;
}

export type StorageEnv = {
  UPLOADS?: R2Bucket;
  BETTER_AUTH_SECRET?: string;
  SESSION_SECRET?: string;
};

const encoder = new TextEncoder();

function signingSecret(env: StorageEnv) {
  return env.BETTER_AUTH_SECRET || env.SESSION_SECRET || "";
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return [...signature].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function r2Object(object: R2ObjectBody): StoredObject {
  return {
    body: object.body,
    size: object.size,
    contentType: object.httpMetadata?.contentType ?? null,
    etag: object.httpEtag,
    writeHttpMetadata: (headers) => object.writeHttpMetadata(headers),
  };
}

export class R2ObjectStorage implements ObjectStorage {
  bucket: R2Bucket;
  env: StorageEnv;

  constructor(bucket: R2Bucket, env: StorageEnv) {
    this.bucket = bucket;
    this.env = env;
  }

  async put(key: string, body: Uint8Array | ArrayBuffer | ReadableStream, options?: PutOptions) {
    await this.bucket.put(key, body, {
      httpMetadata: options?.contentType ? { contentType: options.contentType } : undefined,
    });
  }

  async get(key: string) {
    const object = await this.bucket.get(key);
    return object ? r2Object(object) : null;
  }

  async delete(key: string) {
    await this.bucket.delete(key);
  }

  async signedUrl(key: string, options: SignedUrlOptions) {
    const secret = signingSecret(this.env);
    if (!secret) throw new Error("Storage signing secret is not configured.");
    const expiresInSeconds = options.expiresInSeconds ?? 300;
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const payload = `${key}\n${exp}`;
    const sig = await hmacHex(secret, payload);
    const url = new URL("/api/storage/object", options.origin);
    url.searchParams.set("key", key);
    url.searchParams.set("exp", String(exp));
    url.searchParams.set("sig", sig);
    return url.toString();
  }
}

export function storageOf(env: StorageEnv): ObjectStorage | null {
  if (!env.UPLOADS) return null;
  return new R2ObjectStorage(env.UPLOADS, env);
}

export async function verifySignedStorageRequest(env: StorageEnv, url: URL) {
  const key = url.searchParams.get("key") ?? "";
  const expRaw = url.searchParams.get("exp") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  const exp = Number(expRaw);
  if (!key || !sig || !Number.isFinite(exp)) return null;
  if (exp < Math.floor(Date.now() / 1000)) return null;
  const secret = signingSecret(env);
  if (!secret) return null;
  const expected = await hmacHex(secret, `${key}\n${exp}`);
  if (!timingSafeEqual(expected, sig)) return null;
  return key;
}

export function storedObjectResponse(object: StoredObject, fallbackType: string, cacheControl: string) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.get("Content-Type")) headers.set("Content-Type", object.contentType || fallbackType);
  headers.set("Cache-Control", cacheControl);
  if (object.etag) headers.set("ETag", object.etag);
  if (object.size) headers.set("Content-Length", String(object.size));
  return new Response(object.body, { headers });
}
