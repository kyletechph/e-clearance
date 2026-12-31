// Checks shared by the sample data, the forms and the student import. The database checks everything again.
import { ServiceError } from "./service";
import type { NewRecord, NewSubject, OfficeId, OfficeRecord, Semester, Student } from "./types";

export const SEMESTER_NAME = /^((1st|2nd) Sem \d{4}-\d{4}|Summer \d{4})$/;

/** The date in the Philippines, like 2027-01-22. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const cleanStudent = (s: Student): Student => ({
  id: s.id.trim(), name: s.name.trim(), program: s.program.trim(), course: s.course.trim().toUpperCase(), year: s.year,
  section: s.section.trim().toUpperCase(), email: s.email.trim(), phone: s.phone.trim(),
});

/** What is wrong with a student's details, or nothing. `owner` is who already has this ID. */
export function checkStudent(s: Student, owner?: string): string | undefined {
  if (!/^\d{4}-\d{4}-\d$/.test(s.id)) return s.id ? "Student ID is not complete. Use a number like 2026-0000-1" : "Student ID is missing";
  if (owner !== undefined) return `This ID already belongs to ${owner}`;
  if (!s.name) return "Student name is missing";
  if (!s.program || !s.course) return "Program is missing";
  if (!Number.isInteger(s.year) || s.year < 1 || s.year > 6) return "Year level must be 1 to 6";
  if (!s.section) return "Section is missing";
}

export function checkStaff(username: string, name: string) {
  if (!name.trim()) throw new ServiceError("Enter the full name.");
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(username)) throw new ServiceError("Use a username with 3 to 30 letters or numbers, starting with a letter.");
}

export function checkDates({ opens, closes, classesStart }: Omit<Semester, "name">) {
  if (!opens || !closes || !classesStart) throw new ServiceError("Enter all three dates.");
  if (closes < opens) throw new ServiceError("Clearance must close after it opens.");
}

const shortDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const pesos = (n: number) => `PHP ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Checks a new office record, and makes it for each student. */
export function makeRecords(office: OfficeId, r: NewRecord): Omit<OfficeRecord, "id" | "semester">[] {
  const title = r.title.trim();
  const amount = Math.round((r.amount ?? NaN) * 100) / 100;
  if (!title) throw new ServiceError("Fill in the name of the record.");
  if ((office === "library" || office === "csc") && !r.date) throw new ServiceError("Choose the date.");
  if ((office === "cashier" || office === "sbo") && !(amount > 0 && amount < 1_000_000)) throw new ServiceError("Enter the amount.");
  if (office === "dean" && !(Number.isInteger(r.units) && r.units! >= 1 && r.units! <= 12)) throw new ServiceError("Units must be 1 to 12.");
  if (!r.students.length) throw new ServiceError("Choose at least one student.");
  return r.students.map(({ id, value }) => {
    const base = { office, studentId: id, title };
    if (office === "cashier") return { ...base, info: "", ok: false, state: "Unpaid", amount, paid: 0 };
    if (office === "library") return { ...base, info: shortDate(r.date!), ok: false, state: "Not returned" };
    if (office === "sbo") return { ...base, info: pesos(amount), ok: Boolean(r.paid), state: r.paid ? "Paid" : "Unpaid" };
    if (office === "csc") {
      if (value !== "attended" && value !== "missed") throw new ServiceError("Choose attended or missed for every student.");
      return { ...base, info: shortDate(r.date!), ok: value === "attended", state: value === "attended" ? "Attended" : "Missed" };
    }
    const units = r.units!, info = `${units} ${units === 1 ? "unit" : "units"}`, mark = value.trim();
    if (!mark) return { ...base, info, ok: false, state: "Incomplete", units };
    if (!/^[1-5](\.\d{1,2})?$/.test(mark) || Number(mark) > 5) throw new ServiceError(`Enter a grade from 1.00 to 5.00 for ${id}.`);
    return { ...base, info, ok: true, state: `Grade: ${Number(mark).toFixed(2)}`, units, grade: Number(mark) };
  });
}

export function cleanSubject(s: NewSubject): NewSubject {
  const subject = { ...s, code: s.code.trim().toUpperCase(), title: s.title.trim(), schedule: s.schedule.trim(), room: s.room.trim(), course: s.course?.trim().toUpperCase() || null };
  if (!subject.code || !subject.title) throw new ServiceError("Enter the subject code and name.");
  if (!Number.isInteger(s.units) || s.units < 1 || s.units > 12) throw new ServiceError("Units must be 1 to 12.");
  return subject;
}

/** "Safari on iPhone", from what the browser says about itself. */
export function deviceName(agent: string): string {
  if (!agent) return "";
  const browser = [[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]].find(([r]) => (r as RegExp).test(agent))?.[1] ?? "Browser";
  const on = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/CrOS/, "Chromebook"], [/Mac OS/, "Mac"], [/Linux/, "Linux"]].find(([r]) => (r as RegExp).test(agent))?.[1];
  return on ? `${browser} on ${on}` : String(browser);
}

// ---------- student list files (CSV) ----------

export const CSV_COLUMNS = ["Student ID", "Name", "Program", "Course", "Year", "Section", "Email", "Mobile"] as const;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const first = text.split(/\r?\n/, 1)[0];
  const comma = first.includes(";") && !first.includes(",") ? ";" : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === comma) { row.push(cell); cell = ""; }
    else if (c === "\n") { rows.push([...row, cell]); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

export interface ImportRow { row: number; student: Student; problem?: string }

/** Reads a student list and says what to fix in each row. */
export function readStudentList(text: string, taken: Map<string, string>): ImportRow[] {
  const [head = [], ...body] = parseCsv(text.replace(/^\uFEFF/, ""));
  const names = head.map((h) => h.trim().toLowerCase());
  const at = CSV_COLUMNS.map((c) => names.indexOf(c.toLowerCase()));
  const missing = CSV_COLUMNS.slice(0, 6).filter((_, i) => at[i] < 0);
  if (missing.length) throw new ServiceError(`The file has no column named ${missing.join(", ")}. Download the sample file to see the format.`);
  const seen = new Map(taken);
  const list = body.flatMap((cells, i): ImportRow[] => {
    if (cells.every((c) => !c.trim())) return [];
    const [id, name, program, course, year, section, email, phone] = at.map((n) => (n < 0 ? "" : cells[n] ?? ""));
    const student = cleanStudent({ id, name, program, course, year: Number(year.trim() || NaN), section, email, phone });
    const problem = checkStudent(student, seen.get(student.id));
    if (!problem) seen.set(student.id, student.name);
    return [{ row: i + 2, student, problem }];
  });
  if (!list.length) throw new ServiceError("The file has no students.");
  return list;
}

/** Makes a CSV file. Text that a spreadsheet could run as a formula is made safe. */
export const toCsv = (rows: string[][]) =>
  rows.map((r) => r.map((c) => { const safe = /^[=+\-@\t\r]/.test(c) ? `'${c}` : c; return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; }).join(",")).join("\r\n");
