// The clearance order lives here and nowhere else.
import { OFFICES, type OfficeId, type SavedStep, type StepStatus, type StepView } from "./types";

type Steps = Pick<SavedStep, "office" | "status">[];

/** Cashier and Library (either order), then SBO, then CSC, then Dean. */
export const REQUIRES: Record<OfficeId, OfficeId[]> = {
  cashier: [],
  library: [],
  sbo: ["cashier", "library"],
  csc: ["sbo"],
  dean: ["csc"],
};

const isCleared = (steps: Steps, office: OfficeId) =>
  steps.some((s) => s.office === office && s.status === "cleared");

/** Offices that must clear the student before this one can. Empty means it is this office's turn. */
export function waitingFor(steps: Steps, office: OfficeId): OfficeId[] {
  const missing = REQUIRES[office].filter((o) => !isCleared(steps, o));
  return [...new Set(missing.flatMap((o) => {
    const earlier = waitingFor(steps, o);
    return earlier.length ? earlier : [o];
  }))];
}

export function statusOf(steps: Steps, office: OfficeId): StepStatus {
  if (waitingFor(steps, office).length) return "locked";
  return steps.find((s) => s.office === office)?.status ?? "next";
}

export function viewSteps(saved: SavedStep[]): StepView[] {
  return OFFICES.map((office) => {
    const status = statusOf(saved, office);
    const s = saved.find((x) => x.office === office);
    return status === "cleared" || status === "hold"
      ? { office, status, reason: s?.reason, at: s?.at, by: s?.by }
      : { office, status };
  });
}

/** Offices that depend on this one, directly or later in the line. */
export const laterOffices = (office: OfficeId): OfficeId[] =>
  OFFICES.filter((o) => REQUIRES[o].includes(office)).flatMap((o) => [o, ...laterOffices(o)]);

export const clearedCount = (steps: StepView[]) => steps.filter((s) => s.status === "cleared").length;
export const isComplete = (steps: StepView[]) => clearedCount(steps) === OFFICES.length;
