// Checks shared by the sample data, the forms and the student import. The database checks everything again.
import { ServiceError } from "./service";
import type { Semester, Student } from "./types";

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
