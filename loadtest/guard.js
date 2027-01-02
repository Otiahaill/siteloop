const PROD_HOSTS = new Set(["app.siteloop.site", "siteloop.siteloop.site"]);

export function assertStagingTarget(rawUrl) {
  if (!rawUrl) {
    throw new Error("Set BASE_URL to the staging origin, for example https://staging.siteloop.site");
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`BASE_URL is not a valid URL: ${rawUrl}`);
  }
  const host = url.hostname.toLowerCase();
  if (PROD_HOSTS.has(host) || host === "app.siteloop.site" || /(^|\.)app\.siteloop\.site$/.test(host)) {
    throw new Error(`Refusing to load-test production host ${host}. Point BASE_URL at staging.siteloop.site.`);
  }
  if (host === "siteloop.workers.dev" || host.endsWith(".siteloop.workers.dev")) {
    throw new Error(`Refusing to load-test the production workers.dev host ${host}.`);
  }
  const stagingOk =
    host === "staging.siteloop.site" ||
    host === "siteloop-staging.workers.dev" ||
    host.endsWith(".siteloop-staging.workers.dev") ||
    host === "127.0.0.1" ||
    host === "localhost";
  if (!stagingOk) {
    throw new Error(`Refusing host ${host}. Load tests may only target staging.siteloop.site, siteloop-staging.workers.dev, or localhost.`);
  }
  return url.origin;
}
