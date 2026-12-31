import { useSyncExternalStore } from "react";
import type { PortalId } from "../data/types";

/** In the one-file demo all portals share a page, so the address starts with the portal: #/cashier/scan */
const DEMO_FILE = import.meta.env.MODE === "demo";

const parts = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
const listen = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

export function useDemoPortal(): string | undefined {
  useSyncExternalStore(listen, () => location.hash);
  return parts()[0];
}

/** The page inside the current portal, such as ["record", "2026-9305-1"]. */
export function usePage(): string[] {
  useSyncExternalStore(listen, () => location.hash);
  return DEMO_FILE ? parts().slice(1) : parts();
}

export const pageLink = (page: string) => `#/${DEMO_FILE ? `${parts()[0]}/` : ""}${page}`;
export const goTo = (page: string) => { location.hash = pageLink(page); };

const atRoot = () => document.getElementById("root")?.dataset.portal === "directory";
export const portalLink = (portal: PortalId | "directory") => {
  if (DEMO_FILE) return portal === "directory" ? "#/" : `#/${portal}`;
  const up = atRoot() ? "./" : "../";
  return portal === "directory" ? up : `${up}${portal}/`;
};
