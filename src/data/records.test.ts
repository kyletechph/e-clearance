import { beforeEach, expect, it } from "vitest";
import * as api from "./clearanceService";
import { DEMO_PASSWORD, STAFF } from "./sampleData";
import type { OfficeId } from "./types";

const LIZA = "2026-9305-1", ANA = "2025-9142-1", MARCO = "2024-9187-1";
const of = async (o: OfficeId, id: string, title: string) => (await api.getOfficeStudent(o, id))!.records.find((r) => r.title === title);
const all = (...ids: string[]) => ids.map((id) => ({ id, value: "" }));

beforeEach(async () => {
  await api.resetDemo();
  for (const s of STAFF) await api.signIn(s.portal, s.username, DEMO_PASSWORD);
  await api.signIn("student", ANA, DEMO_PASSWORD);
});

it("adds a fee once for each student and changes no clearance", async () => {
  expect(await api.addRecords("cashier", { title: " ID card ", amount: 150.5, students: all(ANA, MARCO) })).toEqual({ added: 2, skipped: 0 });
  expect(await api.addRecords("cashier", { title: "id CARD", amount: 150.5, students: all(ANA, LIZA) })).toEqual({ added: 1, skipped: 1 });
  expect(await of("cashier", ANA, "ID card")).toMatchObject({ amount: 150.5, paid: 0, ok: false, state: "Unpaid" });
  expect((await api.getMyPortal()).fees.map((f) => f.title)).toContain("ID card");
  expect((await api.getEnrollmentResult(MARCO))!.steps.every((s) => s.status === "cleared")).toBe(true);
});

it("saves the right record for each office", async () => {
  await api.addRecords("library", { title: "Calculus", date: "2027-01-08", students: all(ANA) });
  expect(await of("library", ANA, "Calculus")).toMatchObject({ info: "Jan 8, 2027", state: "Not returned", ok: false });
  await api.addRecords("sbo", { title: "Fine", amount: 1050, paid: true, students: all(ANA) });
  expect(await of("sbo", ANA, "Fine")).toMatchObject({ info: "PHP 1,050.00", state: "Paid", ok: true });
  await api.addRecords("csc", { title: "Sports day", date: "2027-01-08", students: [{ id: ANA, value: "attended" }, { id: LIZA, value: "missed" }] });
  expect([(await of("csc", ANA, "Sports day"))!.ok, (await of("csc", LIZA, "Sports day"))!.ok]).toEqual([true, false]);
  await api.addRecords("dean", { title: "Ethics", units: 3, students: [{ id: ANA, value: "1.5" }, { id: LIZA, value: "" }] });
  expect(await of("dean", ANA, "Ethics")).toMatchObject({ grade: 1.5, state: "Grade: 1.50", info: "3 units" });
  expect(await of("dean", LIZA, "Ethics")).toMatchObject({ ok: false, state: "Incomplete" });
});

it("explains what is missing and saves nothing", async () => {
  await expect(api.addRecords("cashier", { title: "", amount: 1, students: all(ANA) })).rejects.toThrow("name of the record");
  await expect(api.addRecords("cashier", { title: "A", amount: NaN, students: all(ANA) })).rejects.toThrow("amount");
  await expect(api.addRecords("library", { title: "A", students: all(ANA) })).rejects.toThrow("date");
  await expect(api.addRecords("cashier", { title: "A", amount: 1, students: [] })).rejects.toThrow("at least one");
  await expect(api.addRecords("dean", { title: "A", units: 3, students: [{ id: LIZA, value: "2" }, { id: ANA, value: "5.25" }] })).rejects.toThrow(ANA);
  expect(await of("dean", LIZA, "A")).toBeUndefined();
});

it("removes a mistake, but not a fee with a payment", async () => {
  await api.addRecords("cashier", { title: "Wrong", amount: 100, students: all(ANA) });
  await api.removeRecord("cashier", (await of("cashier", ANA, "Wrong"))!.id);
  expect(await of("cashier", ANA, "Wrong")).toBeUndefined();
  await expect(api.removeRecord("cashier", (await of("cashier", ANA, "Tuition"))!.id)).rejects.toThrow("already has a payment");
  expect((await api.getActivity({ studentId: ANA })).slice(0, 2).map((a) => a.what)).toEqual(["Removed Wrong (Unpaid)", "Added Wrong, PHP 100.00"]);
});

it("carries over only what is still open to a new semester", async () => {
  await api.addSemester({ name: "1st Sem 2027-2028", opens: "2027-06-01", closes: "2027-06-20", classesStart: "2027-06-25" });
  const grace = (await api.getOfficeStudent("cashier", "2025-9264-1"))!.records;
  expect(grace.length).toBe(2);
  expect(grace.every((r) => !r.ok)).toBe(true);
  expect((await api.getMyPortal()).fees).toEqual([]);
  expect((await api.addRecords("cashier", { title: "Tuition", amount: 2000, students: all(ANA) })).added).toBe(1);
});
