import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.siteloop.app",
  appName: "Site Loop",
  webDir: "dist/client",
  server: {
    androidScheme: "https",
    // Load the live Cloudflare deployment so the native shell talks to the same
    // Worker API, D1 database and session cookies as the web/PWA app.
    url: "https://siteloop.drianotiato.workers.dev",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#141619",
    zoomEnabled: false,
  },
};

export default config;
