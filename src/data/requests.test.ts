import { beforeEach, expect, it } from "vitest";
import { deviceName } from "./checks";
import * as api from "./clearanceService";
import { classSemester } from "./rules";
import { DEMO_PASSWORD } from "./sampleData";

const ANA = "2025-9142-1", LIZA = "2026-9305-1";
const idOf = async (code: string) => (await api.getSubjects()).subjects.find((s) => s.code === code)!.id;
const waitingOf = async (id: string) => (await api.getRequests()).filter((r) => r.studentId === id && r.status === "waiting");

beforeEach(async () => {
  await api.resetDemo();
  await api.signIn("registrar", "registrar", DEMO_PASSWORD);
  await api.signIn("mis", "mis", DEMO_PASSWORD);
  await api.signIn("student", ANA, DEMO_PASSWORD);
});

it("uses last semester's subjects until the new classes start", () => {
  expect(classSemester("2nd Sem 2026-2027", "2027-01-25", "2027-01-24")).toBe("1st Sem 2026-2027");
  expect(classSemester("2nd Sem 2026-2027", "2027-01-25", "2027-01-25")).toBe("2nd Sem 2026-2027");
});

it("changes subjects only after the Registrar approves, and never the clearance", async () => {
  const before = await api.getMyPortal();
  await api.sendRequest({ kind: "drop", subjectId: await idOf("IT 212") });
  expect((await api.getMyPortal()).subjects.length).toBe(5);
  await expect(api.sendRequest({ kind: "drop", subjectId: await idOf("IT 212") })).rejects.toThrow("already have a request");
  await api.decideRequest((await waitingOf(ANA))[0].id, true, "");
  const after = await api.getMyPortal();
  expect(after.subjects.map((s) => s.code)).not.toContain("IT 212");
  expect(after.requests[0]).toMatchObject({ status: "approved", decidedBy: "Elsa Navarro" });
  expect(after.steps).toEqual(before.steps);
});

it("counts waiting requests in the unit limit and keeps programs apart", async () => {
  await expect(api.sendRequest({ kind: "add", subjectId: await idOf("IT 215") })).rejects.toThrow("more than 17 units");
  await api.sendRequest({ kind: "add", subjectId: await idOf("GE 7") });
  await expect(api.sendRequest({ kind: "add", subjectId: await idOf("IT 213") })).rejects.toThrow("more than 17 units");
  await api.setMaxUnits(30);
  await expect(api.sendRequest({ kind: "add", subjectId: await idOf("CE 221") })).rejects.toThrow("only for BSCE");
  await expect(api.sendRequest({ kind: "add", subjectId: await idOf("GE 5") })).rejects.toThrow("already have this subject");
});

it("needs a reason to decline, and a student can cancel", async () => {
  await api.sendRequest({ kind: "add", subjectId: await idOf("GE 7") });
  const [r] = await waitingOf(ANA);
  await expect(api.decideRequest(r.id, false, " ")).rejects.toThrow("Write the reason");
  await api.cancelRequest(r.id);
  await expect(api.decideRequest(r.id, true, "")).rejects.toThrow("not waiting anymore");
});

it("opens petitions and shifts only when MIS does", async () => {
  await expect(api.sendRequest({ kind: "shift", title: "BSCE", reason: "x" })).rejects.toThrow("closed now");
  await api.setService("shift program", true);
  await expect(api.sendRequest({ kind: "shift", title: "BSCE", reason: "" })).rejects.toThrow("Write your reason");
  await api.sendRequest({ kind: "shift", title: "BSCE", reason: "x" });
  await expect(api.sendRequest({ kind: "shift", title: "BSA", reason: "x" })).rejects.toThrow("already sent");
});

it("lets the Registrar manage subjects", async () => {
  const { semester } = await api.getSubjects();
  const id = await api.saveSubject({ semester, code: "ma 1", title: "Calculus", units: 3, schedule: "Mon", room: "", course: "" });
  await expect(api.saveSubject({ semester, code: "MA 1", title: "Again", units: 3, schedule: "mon", room: "", course: null })).rejects.toThrow("already in the list");
  await api.changeSubjectStudents(id, [LIZA, ANA], []);
  expect((await api.getMyPortal()).subjects.map((s) => s.code)).toContain("MA 1");
  await expect(api.deleteSubject(id)).rejects.toThrow("Remove the students");
  await api.changeSubjectStudents(id, [], [LIZA, ANA]);
  await api.deleteSubject(id);
});

it("shows older grades only in the permanent record", async () => {
  expect((await api.getMyPortal()).grades.length).toBe(5);
  const record = await api.getPermanentRecord();
  expect([...new Set(record.map((g) => g.term))].sort()).toEqual(["1st Sem 2025-2026", "1st Sem 2026-2027", "2nd Sem 2025-2026"]);
  await api.setService("grades", false);
  expect(await api.getPermanentRecord()).toEqual([]);
});

it("lists sign ins and password changes of this student only", async () => {
  await api.signIn("student", ANA, DEMO_PASSWORD);
  await api.changePassword("student", DEMO_PASSWORD, "another-one-1");
  await api.resetPassword(ANA);
  const list = await api.getAccountActivity();
  expect(list.map((e) => e.kind)).toEqual(["reset", "password", "signed-in", "signed-in"]);
  expect(list.map((e) => e.current)).toEqual([false, false, true, false]);
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604")).toBe("Safari on iPhone");
  expect(deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537 Edg/130")).toBe("Edge on Windows");
});
