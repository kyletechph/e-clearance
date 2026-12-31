// Words each office uses on its screens.
import type { OfficeId, PortalId, StepView } from "./types";
import { isComplete } from "./rules";

export const PORTAL_NAMES: Record<PortalId, string> = {
  student: "Student Portal", cashier: "Cashier", library: "Library", sbo: "SBO", csc: "CSC", dean: "Dean", registrar: "Registrar", mis: "MIS Admin",
};

export const PLACES: Record<OfficeId, string> = {
  cashier: "the Cashier", library: "the Library", sbo: "the SBO office", csc: "the CSC office", dean: "the Dean’s office",
};

export const OPENS_AFTER: Record<OfficeId, string> = {
  cashier: "", library: "", sbo: "Opens after Cashier and Library", csc: "Opens after SBO", dean: "Opens after CSC",
};

interface OfficeText {
  menu: string;
  about: string;
  checkTitle: string;
  columns: [string, string];
  problem: string;
  fine: string;
  allGood: string;
  action: string;
  dialog: string;
  add: { button: string; title: string; example: string };
  fields: [string, string];
}

export const OFFICE_TEXT: Record<OfficeId, OfficeText> = {
  cashier: { menu: "Balances", about: "What each student still owes the school.", checkTitle: "School fees", columns: ["Fee", "Amount"], problem: "Unpaid", fine: "Paid", allGood: "No balance", action: "Add payment", dialog: "Add payment", add: { button: "Add fee", title: "Fee", example: "Like Tuition" }, fields: ["Amount received", "Official receipt number"] },
  library: { menu: "Books", about: "Books that students borrowed this semester.", checkTitle: "Borrowed books", columns: ["Book", "Due"], problem: "Not returned", fine: "Returned", allGood: "No books to return", action: "Mark returned", dialog: "Mark this book as returned", add: { button: "Add borrowed book", title: "Book title", example: "Like College Algebra" }, fields: ["Date returned", "Book condition"] },
  sbo: { menu: "Fines", about: "Fines and membership fees recorded by the SBO.", checkTitle: "SBO records", columns: ["Record", "Details"], problem: "Unpaid", fine: "Settled", allGood: "No unpaid fines", action: "Mark paid", dialog: "Mark this fine as paid", add: { button: "Add fine or fee", title: "What it is for", example: "Like Fine: missed general assembly" }, fields: ["Received by", "Receipt number"] },
  csc: { menu: "Attendance", about: "Required college events this semester.", checkTitle: "College events", columns: ["Event", "Date"], problem: "Missed", fine: "Attended", allGood: "No missed events", action: "Add excuse", dialog: "Add an excuse", add: { button: "Add event", title: "Event", example: "Like Foundation Day" }, fields: ["Reason", "Approved by"] },
  dean: { menu: "Grades", about: "Grades that students need before the next semester.", checkTitle: "Grades, last semester", columns: ["Subject", "Units"], problem: "Incomplete", fine: "Complete", allGood: "All grades complete", action: "Update grade", dialog: "Update a grade", add: { button: "Add grades", title: "Subject", example: "Like Data Structures" }, fields: ["Final grade", "Teacher"] },
};

export const joinNames = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export interface Guidance { kind: "next" | "hold" | "complete"; title: string; detail: string }

/** Tells the student where to go now. */
export function guidance(steps: StepView[]): Guidance {
  if (isComplete(steps)) return { kind: "complete", title: "Clearance complete", detail: "Proceed to the Registrar." };
  const holds = steps.filter((s) => s.status === "hold");
  const next = steps.filter((s) => s.status === "next");
  if (holds.length) {
    const also = next.length ? ` You can also go to ${PLACES[next[0].office]} now.` : "";
    const reasons = holds.map((h) => (holds.length > 1 ? `${PORTAL_NAMES[h.office]}: ${h.reason}` : h.reason)).join(" ");
    return { kind: "hold", title: `Go back to ${holds.map((h) => PLACES[h.office]).join(" and ")}`, detail: `${reasons.replace(/[.\s]*$/, "")}. Settle this, then have your barcode scanned again.${also}` };
  }
  if (next.length > 1) return { kind: "next", title: "Go to Cashier or Library", detail: "You can start with either one." };
  const done = steps.filter((s) => s.status === "cleared").map((s) => PORTAL_NAMES[s.office]);
  return {
    kind: "next",
    title: `Go to ${PLACES[next[0].office]}`,
    detail: next[0].office === "dean" ? "This is your last office." : `${joinNames(done)} ${done.length > 1 ? "are" : "is"} cleared.`,
  };
}
