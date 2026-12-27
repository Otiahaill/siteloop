import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.siteledger.app",
  appName: "SiteLedger",
  webDir: "dist/client",
  server: {
    androidScheme: "https",
    // Load the live Cloudflare deployment so the native shell talks to the same
    // Worker API, D1 database and session cookies as the web/PWA app.
    url: "https://siteledger.drianotiato.workers.dev",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#141619",
    zoomEnabled: false,
  },
};

export default config;
