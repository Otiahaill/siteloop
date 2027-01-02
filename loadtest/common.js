import http from "k6/http";
import { check } from "k6";
import { Trend, Rate } from "k6/metrics";
import { assertStagingTarget } from "./guard.js";

export const d1Duration = new Trend("d1_duration_ms");
export const errors = new Rate("app_errors");

export const BASE_URL = assertStagingTarget(__ENV.BASE_URL || "https://staging.siteloop.site");
export const EMAIL = __ENV.LOADTEST_EMAIL || "owner-0001@staging.siteloop.test";
export const PASSWORD = __ENV.LOADTEST_PASSWORD || "LoadTest!234";

export function record(res) {
  const failed = res.status >= 400;
  errors.add(failed);
  const timing = res.headers["Server-Timing"] || res.headers["server-timing"] || "";
  const match = /d1;dur=([0-9.]+)/.exec(timing);
  if (match) d1Duration.add(Number(match[1]));
  try {
    const body = res.json();
    if (body && body.d1 && typeof body.d1.duration === "number") d1Duration.add(body.d1.duration);
  } catch {
    // Non-JSON responses still contribute to HTTP metrics.
  }
  return !failed;
}

export function login() {
  const res = http.post(
    `${BASE_URL}/api/auth/signin`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(res, { "signed in": (r) => r.status === 200 });
  record(res);
  return res;
}

export function smokeOnce(session) {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, { "health ok": (r) => r.status === 200 });
  record(health);

  const params = session ? { headers: { Cookie: session } } : {};
  if (session) {
    const jobs = http.get(`${BASE_URL}/api/jobs?limit=50`, params);
    check(jobs, { "jobs page": (r) => r.status === 200 });
    record(jobs);
    const dash = http.get(`${BASE_URL}/api/dashboard`, params);
    check(dash, { "dashboard": (r) => r.status === 200 });
    record(dash);
  }
}

export function cookieFrom(res) {
  const raw = res.headers["Set-Cookie"] || res.headers["set-cookie"];
  if (!raw) return "";
  return Array.isArray(raw) ? raw.map((item) => item.split(";")[0]).join("; ") : String(raw).split(";")[0];
}
