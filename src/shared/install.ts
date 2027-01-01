import { useSyncExternalStore } from "react";

/** Chrome and Edge on Android and computers offer this. Safari does not. */
interface InstallEvent extends Event { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

const DEMO_FILE = import.meta.env.MODE === "demo";
let offer: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const change = () => listeners.forEach((l) => l());

// The browser sends the offer once, often before sign in, so keep it from the start.
if (typeof window !== "undefined" && !DEMO_FILE) {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e as InstallEvent; change(); });
  addEventListener("appinstalled", () => { offer = null; installed = true; change(); });
}

const isOpenAsApp = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const watch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** The one-file demo cannot be added, and inside the app there is nothing to add. */
export const canAddToHome = () => !DEMO_FILE && !isOpenAsApp();

export function useInstall() {
  const ready = useSyncExternalStore(watch, () => offer !== null);
  const done = useSyncExternalStore(watch, () => installed);
  const install = async () => {
    const now = offer;
    if (!now) return;
    await now.prompt();
    await now.userChoice;
    offer = null; // each offer works once. The written steps stay on the page.
    change();
  };
  return { ready, done, install };
}
