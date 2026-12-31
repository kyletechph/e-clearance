import { ChevronRight } from "lucide-react";
import { PORTAL_NAMES } from "../data/offices";
import type { PortalId } from "../data/types";
import { portalLink } from "../shared/route";
import { Logo } from "../shared/ui";

const LIST: [PortalId, string][] = [
  ["student", "See your clearance and show your barcode"],
  ["cashier", "First, in any order with Library"],
  ["library", "First, in any order with Cashier"],
  ["sbo", "Opens after Cashier and Library"],
  ["csc", "Opens after SBO"],
  ["dean", "Opens after CSC"],
  ["registrar", "Checks if the student can enroll"],
  ["mis", "Manages students, staff and settings"],
];

export function Directory() {
  return (
    <main className="directory">
      <header><Logo /><p>Northwest Samar State University</p><h1>Choose your portal</h1></header>
      <ul>{LIST.map(([p, text]) => (
        <li key={p}><a href={portalLink(p)}><span><strong>{PORTAL_NAMES[p]}</strong><span>{text}</span></span><ChevronRight size={22} aria-hidden /></a></li>
      ))}</ul>
    </main>
  );
}
