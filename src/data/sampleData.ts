// Made-up students and staff. Replace with real data when the database is connected.
import type { Announcement, OfficeId, OfficeRecord, PortalId, SavedStep, Semester, Student, StudentRequest, SubjectRow } from "./types";

export const SEMESTER = "2nd Sem 2026-2027";
const LAST_SEMESTER = "1st Sem 2026-2027";
export const DEMO_PASSWORD = "demo1234";

const student = (id: string, name: string, program: string, course: string, year: number, section: string): Student => ({
  id, name, program, course, year, section, phone: "0900 000 0000",
  email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
});

export const STUDENTS: Student[] = [
  student("2026-9305-1", "Liza Domingo", "BS Secondary Education", "BSED", 1, "A"),
  student("2026-9279-1", "Paolo Santos", "BS Accountancy", "BSA", 1, "A"),
  student("2025-9142-1", "Ana Reyes", "BS Information Technology", "BSIT", 2, "B"),
  student("2025-9264-1", "Grace Mendoza", "BS Hospitality Management", "BSHM", 2, "A"),
  student("2024-9231-1", "Ramon Cruz", "BS Civil Engineering", "BSCE", 3, "C"),
  student("2026-9210-1", "Carlo Bautista", "BS Information Technology", "BSIT", 1, "A"),
  student("2023-9198-1", "Jenny Flores", "BS Nursing", "BSN", 4, "A"),
  student("2024-9187-1", "Marco Villanueva", "BS Business Administration", "BSBA", 3, "A"),
];

export const STAFF: { username: string; name: string; portal: PortalId }[] = [
  { username: "cashier", name: "Rosa Lim", portal: "cashier" },
  { username: "library", name: "Ben Aquino", portal: "library" },
  { username: "sbo", name: "Kim Torres", portal: "sbo" },
  { username: "csc", name: "Noel Garcia", portal: "csc" },
  { username: "dean", name: "Lorna Uy", portal: "dean" },
  { username: "registrar", name: "Elsa Navarro", portal: "registrar" },
  { username: "mis", name: "Jun Perez", portal: "mis" },
];

export const SEMESTERS: Semester[] = [{ name: SEMESTER, opens: "2026-12-14", closes: "2027-01-22", classesStart: "2027-01-25" }];
export const ANNOUNCEMENTS: Announcement[] = [
  { id: "1", title: "Clearance is open until January 22", body: "Finish all five offices before you enroll.", sender: "MIS Office", course: null, postOn: "2026-12-14" },
  { id: "2", title: "Return your borrowed books", body: "The Library cannot clear unreturned books.", sender: "University Library", course: null, postOn: "2026-12-14" },
];

const [LIZA, PAOLO, ANA, GRACE, RAMON, CARLO, JENNY, MARCO] = STUDENTS.map((s) => s.id);

/** Sample decisions happened over the last two days, so new ones always come after them. */
export function sampleSteps(now = new Date()): SavedStep[] {
  const at = (daysAgo: number, time: string) => {
    const [h, m] = time.split(":").map(Number);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m).toISOString();
  };
  const by = (office: OfficeId) => STAFF.find((s) => s.portal === office)!.name;
  const ok = (studentId: string, office: OfficeId, daysAgo: number, time: string): SavedStep => ({ studentId, semester: SEMESTER, office, status: "cleared", at: at(daysAgo, time), by: by(office) });
  const hold = (studentId: string, office: OfficeId, time: string, reason: string): SavedStep => ({ studentId, semester: SEMESTER, office, status: "hold", reason, at: at(2, time), by: by(office) });
  return [
    ok(PAOLO, "library", 2, "09:27"),
    ok(ANA, "cashier", 2, "09:14"), ok(ANA, "library", 2, "09:42"),
    hold(GRACE, "cashier", "11:20", "Unpaid balance of PHP 4,350.00"),
    ok(RAMON, "cashier", 2, "10:05"), hold(RAMON, "library", "10:31", "Book not returned: “College Algebra”"),
    ok(CARLO, "cashier", 2, "08:58"), ok(CARLO, "library", 2, "09:20"), ok(CARLO, "sbo", 2, "14:15"),
    ok(JENNY, "cashier", 2, "08:31"), ok(JENNY, "library", 2, "08:52"), ok(JENNY, "sbo", 2, "13:41"), ok(JENNY, "csc", 1, "09:12"),
    ok(MARCO, "cashier", 2, "08:20"), ok(MARCO, "library", 2, "08:47"), ok(MARCO, "sbo", 2, "13:30"), ok(MARCO, "csc", 1, "09:05"), ok(MARCO, "dean", 1, "10:18"),
  ];
}

/** Subjects of the semester that has classes now, and one request that waits for the Registrar. */
export function sampleSubjects(semester: string): SubjectRow[] {
  return ([
    ["IT 211", "Data Structures", 3, "Thu, 7:30 to 10:30 AM", "Room 303", "BSIT", [ANA]],
    ["IT 212", "Web Development", 3, "Thu, 1:00 to 4:00 PM", "Room 309", "BSIT", [ANA]],
    ["GE 5", "Purposive Communication", 3, "Wed, 9:00 AM to 12:00 PM", "Room 301", null, [ANA, CARLO]],
    ["GE 6", "Art Appreciation", 3, "Tue, 9:00 AM to 12:00 PM", "Room 205", null, [ANA]],
    ["PE 3", "Individual Sports", 2, "Fri, 1:00 to 3:00 PM", "Gym", null, [ANA, CARLO]],
    ["GE 7", "Ethics", 3, "Mon, 1:00 to 4:00 PM", "Room 204", null, []],
    ["IT 213", "Discrete Mathematics", 3, "Mon, 9:00 AM to 12:00 PM", "Room 303", "BSIT", []],
    ["IT 215", "Computer Networks with Laboratory", 5, "Sat, 8:00 AM to 1:00 PM", "Room 310", "BSIT", []],
    ["CE 221", "Surveying", 4, "Tue, 1:00 to 5:00 PM", "Room 112", "BSCE", []],
  ] as [string, string, number, string, string, string | null, string[]][])
    .map(([code, title, units, schedule, room, course, students], i) => ({ id: String(i + 1), semester, code, title, units, schedule, room, course, students }));
}
export const sampleRequests = (at: string): StudentRequest[] => [{ id: "1", studentId: CARLO, kind: "add", subjectId: "6", title: "GE 7 Ethics", reason: "", status: "waiting", note: "", at }];

export function sampleRecords(): OfficeRecord[] {
  const list: OfficeRecord[] = [];
  const add = (office: OfficeId, studentId: string, title: string, info: string, ok: boolean, state: string, extra: Partial<OfficeRecord> = {}) =>
    list.push({ id: `${office}-${list.length + 1}`, office, studentId, semester: SEMESTER, title, info, ok, state, ...extra });

  // Cashier: tuition, miscellaneous, laboratory [amount, paid]
  const fees: Record<string, [number, number][]> = {
    [LIZA]: [[2100, 2100], [2130, 2130], [750, 750]],
    [GRACE]: [[2500, 0], [2700, 850], [750, 750]],
    [RAMON]: [[2800, 2800], [2650, 2650], [750, 750]],
  };
  for (const s of STUDENTS)
    (fees[s.id] ?? [[2100, 2100], [2570, 2570], [750, 750]]).forEach(([amount, paid], i) =>
      add("cashier", s.id, ["Tuition", "Miscellaneous fees", "Laboratory"][i], "", paid >= amount, paid >= amount ? "Paid" : "Unpaid", { amount, paid }));

  const book = (id: string, title: string, due: string, ok = true) => add("library", id, title, due, ok, ok ? "Returned" : "Not returned");
  book(RAMON, "College Algebra", "Dec 11, 2026", false);
  book(LIZA, "The Teaching Profession", "Dec 4, 2026"); book(LIZA, "Child Development", "Dec 11, 2026");
  book(ANA, "Database Systems", "Dec 9, 2026"); book(JENNY, "Nursing Research", "Dec 7, 2026");
  book(CARLO, "Intro to Computing", "Dec 8, 2026"); book(MARCO, "Principles of Marketing", "Dec 3, 2026");

  for (const s of STUDENTS) add("sbo", s.id, "Membership fee", LAST_SEMESTER, true, "Paid");
  add("sbo", PAOLO, "Fine: missed general assembly", "PHP 50.00", false, "Unpaid");
  add("sbo", CARLO, "Fine: missed general assembly", "PHP 50.00", true, "Paid");
  add("sbo", JENNY, "Fine: no school ID at event", "PHP 20.00", true, "Paid");

  for (const s of STUDENTS)
    for (const [event, date] of [["Foundation Day", "Oct 9, 2026"], ["College Week", "Nov 16, 2026"], ["Clean-up drive", "Dec 5, 2026"]]) {
      const week = event === "College Week";
      const missed = week && s.id === LIZA;
      add("csc", s.id, event, date, !missed, missed ? "Missed" : week && s.id === JENNY ? "Excused" : "Attended");
    }

  const subjects: Record<string, [string, number, number | null][]> = {
    [LIZA]: [["The Teaching Profession", 3, 1.75], ["Child Development", 3, 1.5], ["Purposive Communication", 3, 1.75]],
    [PAOLO]: [["Financial Accounting", 6, 2], ["Business Law", 3, 1.75], ["Mathematics in the Modern World", 3, 2.25]],
    [ANA]: [["Data Structures", 3, 1.75], ["Web Development", 3, 1.5], ["Purposive Communication", 3, 1.75], ["Art Appreciation", 3, 1.5], ["Individual Sports", 2, 1.25]],
    [GRACE]: [["Kitchen Essentials", 3, 1.75], ["Food Safety", 3, null], ["Front Office Operations", 3, 2]],
    [RAMON]: [["Statics of Rigid Bodies", 3, 2.25], ["Surveying", 4, 2], ["Differential Equations", 3, 2.5]],
    [CARLO]: [["Intro to Computing", 3, 1.5], ["Computer Programming 1", 3, 1.75], ["Understanding the Self", 3, 1.5]],
    [JENNY]: [["Nursing Research", 3, 1.5], ["Community Health", 5, 1.75], ["Related Learning Experience", 4, 1.5]],
    [MARCO]: [["Principles of Marketing", 3, 1.75], ["Human Resource Management", 3, 2], ["Operations Management", 3, 1.75]],
  };
  for (const [id, rows] of Object.entries(subjects))
    for (const [title, units, grade] of rows)
      add("dean", id, title, `${units} units`, grade !== null, grade !== null ? `Grade: ${grade.toFixed(2)}` : "Incomplete", { units, ...(grade !== null ? { grade } : {}) });

  // Older grades, saved with the clearance that came after them. They show only in the permanent record.
  for (const [semester, rows] of Object.entries({
    "2nd Sem 2025-2026": [["Intro to Computing", 3, 1.5], ["Computer Programming 1", 3, 1.75], ["Understanding the Self", 3, 1.5], ["Movement Competency", 2, 1.25]],
    "1st Sem 2026-2027": [["Computer Programming 2", 3, 2], ["Human Computer Interaction", 3, 1.75], ["Mathematics in the Modern World", 3, 2.25], ["Fitness Exercise", 2, 1.5]],
  } as Record<string, [string, number, number][]>))
    for (const [title, units, grade] of rows) add("dean", ANA, title, `${units} units`, true, `Grade: ${grade.toFixed(2)}`, { semester, units, grade });
  return list;
}
