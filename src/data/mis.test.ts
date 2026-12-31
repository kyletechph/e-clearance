import { beforeEach, describe, expect, it } from "vitest";
import { readStudentList, toCsv, today } from "./checks";
import * as api from "./clearanceService";
import { previousSemester } from "./rules";
import { DEMO_PASSWORD, STAFF } from "./sampleData";

const LIZA = "2026-9305-1", ANA = "2025-9142-1";
const NEW = { id: "2026-0001-1", name: "Juan Dela Cruz", program: "BS Information Technology", course: "bsit", year: 1, section: "a", email: "", phone: "" };

beforeEach(async () => {
  await api.resetDemo();
  for (const s of STAFF) await api.signIn(s.portal, s.username, DEMO_PASSWORD);
  await api.signIn("student", ANA, DEMO_PASSWORD);
});

describe("MIS", () => {
  it("adds a student who must choose a password, then can be cleared", async () => {
    const [login] = await api.addStudents([NEW]);
    expect((await api.signIn("student", NEW.id, login.password)).mustChange).toBe(true);
    await expect(api.changePassword("student", "wrong", "my-own-password")).rejects.toThrow("not correct");
    await expect(api.changePassword("student", login.password, "short")).rejects.toThrow("8 or more");
    await api.changePassword("student", login.password, "my-own-password");
    expect((await api.signIn("student", NEW.id, "my-own-password")).mustChange).toBeUndefined();
    expect((await api.getMyPortal()).student.course).toBe("BSIT");
    await api.markCleared("cashier", NEW.id);
    expect((await api.getMisStudent(NEW.id))!.steps[0].status).toBe("cleared");
  });

  it("refuses a used ID and saves nothing from that list", async () => {
    await expect(api.addStudents([NEW, { ...NEW, id: LIZA }])).rejects.toThrow("already belongs to Liza Domingo");
    expect(await api.getMisStudent(NEW.id)).toBeNull();
  });

  it("resets passwords and disables accounts at once", async () => {
    const { password } = await api.resetPassword(ANA);
    await expect(api.signIn("student", ANA, DEMO_PASSWORD)).rejects.toThrow("not correct");
    await api.signIn("student", ANA, password);
    await api.setDisabled("cashier", true);
    await expect(api.markCleared("cashier", LIZA)).rejects.toThrow("signed out");
    await expect(api.signIn("cashier", "cashier", DEMO_PASSWORD)).rejects.toThrow("disabled");
    await expect(api.setDisabled("mis", true)).rejects.toThrow("your own account");
  });

  it("closes and opens clearance, and logs who did it", async () => {
    await api.setService("clearance", false);
    await expect(api.markCleared("cashier", LIZA)).rejects.toThrow("Clearance is closed");
    await api.setService("clearance", true);
    await api.markCleared("cashier", LIZA);
    const [last] = await api.getActivity({ studentId: LIZA });
    expect(last).toMatchObject({ portal: "cashier", what: "Marked as cleared", studentId: LIZA });
  });

  it("starts a semester at 0 of 5 and keeps the old one", async () => {
    await api.addSemester({ name: "1st Sem 2027-2028", opens: "2027-06-01", closes: "2027-06-20", classesStart: "2027-06-25" });
    expect((await api.getMisStudents()).every((s) => s.steps.every((x) => x.status === "next" || x.status === "locked"))).toBe(true);
    expect((await api.getSemesters()).map((s) => s.completed)).toEqual([0, 1]);
    expect((await api.getSettings()).clearanceOpen).toBe(false);
  });

  it("shows announcements only on their day and to their program", async () => {
    const base = { body: "Text", sender: "MIS Office", course: null, postOn: today() };
    await api.saveAnnouncement({ ...base, title: "Now" });
    await api.saveAnnouncement({ ...base, title: "Later", postOn: "2999-01-01" });
    await api.saveAnnouncement({ ...base, title: "Nursing", course: "BSN" });
    const titles = (await api.getMyPortal()).announcements.map((a) => a.title);
    expect(titles).toContain("Now");
    expect(titles).not.toContain("Later");
    expect(titles).not.toContain("Nursing");
  });

  it("hides closed grades from students", async () => {
    await api.setService("grades", false);
    expect(await api.getMyPortal()).toMatchObject({ grades: [], gradesOpen: false });
  });
});

describe("student list files", () => {
  const head = "Student ID,Name,Program,Course,Year,Section,Email,Mobile\r\n";
  it("says what to fix in each row", () => {
    const text = `\uFEFF${head}2026-0001-1,"Cruz, Leo",BS Nursing,BSN,1,A,,\r\n2026-0002,Lim,BS Nursing,BSN,1,A,,\r\n${ANA},Lim,BS Nursing,BSN,1,A,,\r\n2026-0001-1,Twice,BS Nursing,BSN,1,A,,\r\n\r\n2026-0004-1,,BS Nursing,BSN,1,A,,\r\n2026-0005-1,Joy,,,1,A,,\r\n2026-0006-1,Joy,BS Nursing,BSN,,A,,`;
    const rows = readStudentList(text, new Map([[ANA, "Ana Reyes"]]));
    expect(rows[0]).toMatchObject({ row: 2, student: { name: "Cruz, Leo" }, problem: undefined });
    expect(rows.slice(1).map((r) => [r.row, r.problem?.slice(0, 26)])).toEqual([
      [3, "Student ID is not complete"], [4, "This ID already belongs to"], [5, "This ID already belongs to"], [7, "Student name is missing"], [8, "Program is missing"], [9, "Year level must be 1 to 6"],
    ]);
  });
  it("explains a file with the wrong columns", () => expect(() => readStudentList("a,b\n1,2", new Map())).toThrow("no column named Student ID"));
  it("reads a file that uses semicolons", () => expect(readStudentList(`${head.replaceAll(",", ";")}2026-0001-1;Leo;BS Nursing;BSN;1;A;;`, new Map())[0].problem).toBeUndefined());
  it("makes formulas safe", () => expect(toCsv([["=1+1", 'a "b", c']])).toBe(`'=1+1,"a ""b"", c"`));
});

it("knows the semester before", () => {
  expect(["2nd Sem 2026-2027", "1st Sem 2026-2027", "Summer 2027"].map(previousSemester)).toEqual(["1st Sem 2026-2027", "2nd Sem 2025-2026", "2nd Sem 2026-2027"]);
});
