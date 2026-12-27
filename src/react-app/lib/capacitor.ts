import { Capacitor } from "@capacitor/core";
import { handleAppBack } from "../native-shell";

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/** Native polish for the Capacitor Android/iOS shell. No-op in the browser/PWA. */
export async function initCapacitor() {
  if (!Capacitor.isNativePlatform()) return;
  document.documentElement.classList.add("capacitor-native");

  const [{ App }, { StatusBar, Style }] = await Promise.all([import("@capacitor/app"), import("@capacitor/status-bar")]);

  const syncStatusBar = async () => {
    const dark = document.documentElement.dataset.theme === "dark";
    try {
      // Style.Dark = light text (for dark backgrounds); Style.Light = dark text.
      await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
      if (Capacitor.getPlatform() === "android") {
        await StatusBar.setBackgroundColor({ color: dark ? "#0C0E11" : "#141619" });
      }
    } catch {
      // Status bar APIs are unavailable on some platforms.
    }
  };
  await syncStatusBar();
  new MutationObserver(() => void syncStatusBar()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  await App.addListener("backButton", () => {
    // Close an open modal/sheet if there is one; otherwise stay on the current screen.
    // Never exits the app and never walks browser history.
    handleAppBack();
  });
}
