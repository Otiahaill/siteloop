import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { App } from "./App";
import { installNativeShell } from "./native-shell";
import { initCapacitor } from "./lib/capacitor";
import { ThemeProvider } from "./theme";
import { startOfflineSync } from "./lib/offline-sync";
import "./styles.css";
import "./documents.css";

installNativeShell();
void initCapacitor();
startOfflineSync();

if ("serviceWorker" in navigator && !window.location.protocol.startsWith("capacitor")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
