import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./clearanceService";
import { DEMO_PASSWORD, STAFF } from "./sampleData";
import { OFFICES, type OfficeId } from "./types";

const LIZA = "2026-9305-1", ANA = "2025-9142-1", GRACE = "2025-9264-1", MARCO = "2024-9187-1";
const status = async (id: string) => (await api.getEnrollmentResult(id))!.steps.map((s) => s.status);

beforeEach(async () => {
  vi.useRealTimers();
  await api.resetDemo();
  for (const s of STAFF) await api.signIn(s.portal, s.username, DEMO_PASSWORD);
  await api.signIn("student", ANA, DEMO_PASSWORD);
});

describe("clearance order", () => {
  it("takes a student from 0 of 5 to complete, Library first", async () => {
    expect(await status(LIZA)).toEqual(["next", "next", "locked", "locked", "locked"]);
    for (const o of ["library", "cashier", "sbo", "csc", "dean"] as OfficeId[]) await api.markCleared(o, LIZA);
    expect(await status(LIZA)).toEqual(Array(5).fill("cleared"));
  });

  it("does not open SBO when only one of Cashier and Library is cleared", async () => {
    await api.markCleared("cashier", LIZA);
    await expect(api.markCleared("sbo", LIZA)).rejects.toThrow("Waiting for Library");
  });

  it("refuses to clear or hold a locked step, for every later office", async () => {
    for (const o of ["sbo", "csc", "dean"] as OfficeId[]) {
      await expect(api.markCleared(o, LIZA)).rejects.toThrow("Waiting for Cashier and Library");
      await expect(api.putOnHold(o, LIZA, "reason")).rejects.toThrow("Waiting for");
    }
    expect(await status(LIZA)).toEqual(["next", "next", "locked", "locked", "locked"]);
  });

  it("opening a record never changes it", async () => {
    for (const o of OFFICES) await api.getOfficeStudent(o, LIZA);
    expect(await status(LIZA)).toEqual(["next", "next", "locked", "locked", "locked"]);
  });
});

describe("holds and undo", () => {
  it("needs a reason and blocks the next office", async () => {
    await expect(api.putOnHold("sbo", ANA, "  ")).rejects.toThrow("Enter a reason");
    await api.putOnHold("sbo", ANA, "Unpaid fine");
    await expect(api.markCleared("csc", ANA)).rejects.toThrow("Waiting for SBO");
    await api.markCleared("sbo", ANA);
    expect((await status(ANA))[3]).toBe("next");
  });

  it("undo brings back the earlier hold", async () => {
    await api.markCleared("cashier", GRACE);
    await api.undoDecision("cashier", GRACE);
    expect((await api.getEnrollmentResult(GRACE))!.steps[0]).toMatchObject({ status: "hold", reason: "Unpaid balance of PHP 4,350.00" });
  });

  it("cannot undo late or after the next office acted", async () => {
    await api.markCleared("sbo", ANA);
    await api.markCleared("csc", ANA);
    await expect(api.undoDecision("sbo", ANA)).rejects.toThrow("next office");
    vi.useFakeTimers({ now: Date.now() + 11_000 });
    await expect(api.undoDecision("csc", ANA)).rejects.toThrow("too late");
    await expect(api.undoDecision("dean", MARCO)).rejects.toThrow("too late");
  });
});

describe("accounts", () => {
  it("each account opens only its own portal", async () => {
    await expect(api.signIn("cashier", "library", DEMO_PASSWORD)).rejects.toThrow("Library account");
    await expect(api.signIn("dean", ANA, DEMO_PASSWORD)).rejects.toThrow("student account");
    await expect(api.signIn("cashier", "cashier", "wrong")).rejects.toThrow("not correct");
  });

  it("nothing works after sign out, and a student reads only their own record", async () => {
    expect((await api.getMyPortal()).student.id).toBe(ANA);
    await api.signOut("cashier");
    await expect(api.markCleared("cashier", LIZA)).rejects.toThrow("signed out");
  });
});

describe("office records", () => {
  it("accepts part payments and does not clear the student", async () => {
    await api.addPayment(GRACE, 1000.5, "001");
    await expect(api.addPayment(GRACE, 3349.51, "002")).rejects.toThrow("more than the balance");
    await api.addPayment(GRACE, 3349.5, "002");
    const g = (await api.getOfficeStudent("cashier", GRACE))!;
    expect(g.records.every((r) => r.ok)).toBe(true);
    expect(g.steps[0].status).toBe("hold");
  });

  it("checks grades", async () => {
    const r = (await api.getOfficeStudent("dean", GRACE))!.records.find((x) => !x.ok)!;
    await expect(api.settleRecord("dean", r.id, "9", "Lorna Uy")).rejects.toThrow("1.00 to 5.00");
    await api.settleRecord("dean", r.id, "2", "Lorna Uy");
    expect((await api.getOfficeStudent("dean", GRACE))!.records.find((x) => x.id === r.id)!.state).toBe("Grade: 2.00");
  });
});
