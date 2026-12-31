// Sample data saved in this browser. Used when no Supabase project is set up.
import { DEMO_PASSWORD, SEMESTER, STAFF, STUDENTS, sampleRecords, sampleSteps } from "./sampleData";
import { PORTAL_NAMES, joinNames } from "./offices";
import { ServiceError, UNDO_SECONDS } from "./service";
import { laterOffices, statusOf, viewSteps, waitingFor } from "./rules";
import type { ClearanceView, OfficeId, OfficeRecord, OfficeStudentView, PortalId, SavedStep, Session, StepView, Student } from "./types";

const DB_KEY = "eclearance.db.v1";
const sessionKey = (portal: PortalId) => `eclearance.session.${portal}`;

interface Db { steps: SavedStep[]; records: OfficeRecord[] }

// ---------- storage: shared by every portal in this browser ----------

const memory = new Map<string, string>();
const storage = (kind: "localStorage" | "sessionStorage") => {
  try {
    const s = globalThis[kind];
    s.getItem("test");
    return s;
  } catch {
    return { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
  }
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function load(): Db {
  try {
    const saved = storage("localStorage").getItem(DB_KEY);
    if (saved) return JSON.parse(saved) as Db;
  } catch { /* unreadable data: start again from the sample */ }
  const fresh: Db = { steps: sampleSteps(), records: sampleRecords() };
  storage("localStorage").setItem(DB_KEY, JSON.stringify(fresh));
  return fresh;
}

function save(db: Db) {
  storage("localStorage").setItem(DB_KEY, JSON.stringify(db));
  notify();
}

/** Calls back when any portal, in this tab or another one, changes something. */
export function subscribe(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === DB_KEY) onChange(); };
  listeners.add(onChange);
  globalThis.addEventListener?.("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    globalThis.removeEventListener?.("storage", onStorage);
  };
}

export async function resetDemo(): Promise<void> {
  save({ steps: sampleSteps(), records: sampleRecords() });
}

// ---------- sign in ----------

export function currentSession(portal: PortalId): Session | null {
  const saved = storage("sessionStorage").getItem(sessionKey(portal));
  return saved ? (JSON.parse(saved) as Session) : null;
}

export async function signIn(portal: PortalId, username: string, password: string): Promise<Session> {
  const name = username.trim().toLowerCase();
  const account: Session | undefined =
    STAFF.find((s) => s.username === name) ??
    STUDENTS.filter((s) => s.id === name).map((s) => ({ portal: "student" as const, username: s.id, name: s.name }))[0];
  if (!account || password !== DEMO_PASSWORD)
    throw new ServiceError(portal === "student" ? "The student ID or password is not correct." : "The username or password is not correct.");
  if (account.portal !== portal)
    throw new ServiceError(`This is a ${account.portal === "student" ? "student" : PORTAL_NAMES[account.portal]} account. It cannot open this portal.`);
  const session: Session = { portal, username: account.username, name: account.name };
  storage("sessionStorage").setItem(sessionKey(portal), JSON.stringify(session));
  return session;
}

export async function signOut(portal: PortalId): Promise<void> {
  storage("sessionStorage").removeItem(sessionKey(portal));
}

function requireSession(portal: PortalId): Session {
  const s = currentSession(portal);
  if (!s) throw new ServiceError("You are signed out. Sign in again.");
  return s;
}

// ---------- reading ----------

const stepsOf = (db: Db, studentId: string) => db.steps.filter((s) => s.studentId === studentId && s.semester === SEMESTER);
const recordsOf = (db: Db, office: OfficeId, studentId: string) => db.records.filter((r) => r.office === office && r.studentId === studentId);
const view = (db: Db, student: Student): ClearanceView => {
  const saved = stepsOf(db, student.id);
  const undoUntil = (s: StepView) => (saved.find((x) => x.office === s.office)?.previous !== undefined ? { undoUntil: Date.parse(s.at!) + UNDO_SECONDS * 1000 } : {});
  return { student, semester: SEMESTER, steps: viewSteps(saved).map((s) => ({ ...s, ...undoUntil(s) })) };
};

/** Students can read only their own clearance, fees and grades. */
export async function getMyPortal(): Promise<ClearanceView & { fees: OfficeRecord[]; grades: OfficeRecord[] }> {
  const { username } = requireSession("student");
  const db = load();
  const student = STUDENTS.find((s) => s.id === username)!;
  return { ...view(db, student), fees: recordsOf(db, "cashier", username), grades: recordsOf(db, "dean", username) };
}

export async function findStudent(portal: OfficeId | "registrar", id: string): Promise<Student | null> {
  requireSession(portal);
  return STUDENTS.find((s) => s.id === id.trim()) ?? null;
}

export async function getOfficeStudent(office: OfficeId, id: string): Promise<OfficeStudentView | null> {
  const student = await findStudent(office, id);
  if (!student) return null;
  const db = load();
  return { ...view(db, student), records: recordsOf(db, office, id) };
}

export async function getOfficeStudents(office: OfficeId): Promise<OfficeStudentView[]> {
  requireSession(office);
  const db = load();
  return STUDENTS.map((s) => ({ ...view(db, s), records: recordsOf(db, office, s.id) }));
}

export async function getOfficeHistory(office: OfficeId): Promise<{ student: Student; step: StepView }[]> {
  requireSession(office);
  return load().steps
    .filter((s) => s.office === office && s.semester === SEMESTER)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((step) => ({ student: STUDENTS.find((s) => s.id === step.studentId)!, step }));
}

/** The Registrar can only read. There is no function that lets the Registrar change a step. */
export async function getEnrollmentResult(id: string): Promise<ClearanceView | null> {
  const student = await findStudent("registrar", id);
  return student ? view(load(), student) : null;
}

// ---------- office decisions ----------

function decide(office: OfficeId, studentId: string, status: "cleared" | "hold", reason?: string) {
  const { name } = requireSession(office);
  if (!STUDENTS.some((s) => s.id === studentId)) throw new ServiceError("This student was not found.");
  const db = load();
  const steps = stepsOf(db, studentId);
  const waiting = waitingFor(steps, office);
  if (waiting.length) throw new ServiceError(`Waiting for ${joinNames(waiting.map((o) => PORTAL_NAMES[o]))}.`);
  if (statusOf(steps, office) === "cleared") throw new ServiceError(`${PORTAL_NAMES[office]} already cleared this student.`);
  const old = steps.find((s) => s.office === office);
  const { previous: _, ...previous } = old ?? ({} as SavedStep);
  save({
    ...db,
    steps: [
      ...db.steps.filter((s) => s !== old),
      { studentId, semester: SEMESTER, office, status, ...(reason ? { reason } : {}), at: new Date().toISOString(), by: name, previous: old ? previous : null },
    ],
  });
}

export async function markCleared(office: OfficeId, studentId: string): Promise<void> {
  decide(office, studentId, "cleared");
}

export async function putOnHold(office: OfficeId, studentId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new ServiceError("Enter a reason to put this student on hold.");
  decide(office, studentId, "hold", reason.trim());
}

/** Takes back this office's last decision, only for a few seconds and only if no later office has acted. */
export async function undoDecision(office: OfficeId, studentId: string): Promise<void> {
  requireSession(office);
  const db = load();
  const steps = stepsOf(db, studentId);
  const step = steps.find((s) => s.office === office);
  if (!step || step.previous === undefined || Date.now() - Date.parse(step.at) > UNDO_SECONDS * 1000)
    throw new ServiceError("It is too late to undo this.");
  if (steps.some((s) => laterOffices(office).includes(s.office)))
    throw new ServiceError("The next office already updated this student, so this cannot be undone.");
  save({ ...db, steps: [...db.steps.filter((s) => s !== step), ...(step.previous ? [step.previous] : [])] });
}

// ---------- office records ----------

const money = (n: number) => Math.round(n * 100) / 100;

export async function addPayment(studentId: string, amount: number, receipt: string): Promise<void> {
  requireSession("cashier");
  const db = load();
  const unpaid = recordsOf(db, "cashier", studentId).filter((r) => !r.ok);
  const balance = money(unpaid.reduce((t, r) => t + r.amount! - r.paid!, 0));
  if (!Number.isFinite(amount) || amount <= 0) throw new ServiceError("Enter the amount received.");
  if (money(amount) > balance) throw new ServiceError("The amount is more than the balance.");
  if (!receipt.trim()) throw new ServiceError("Enter the official receipt number.");
  let left = money(amount);
  const updated = new Map(unpaid.map((r) => {
    const pay = Math.min(left, money(r.amount! - r.paid!));
    left = money(left - pay);
    const paid = money(r.paid! + pay);
    const ok = paid >= r.amount!;
    return [r.id, { ...r, paid, ok, state: ok ? "Paid" : "Unpaid", ...(pay ? { note: `Receipt ${receipt.trim()}` } : {}) }];
  }));
  save({ ...db, records: db.records.map((r) => updated.get(r.id) ?? r) });
}

/** Settles a book, fine, missed event or incomplete grade. This never clears the student. */
export async function settleRecord(office: Exclude<OfficeId, "cashier">, recordId: string, first: string, second: string): Promise<void> {
  requireSession(office);
  const db = load();
  const record = db.records.find((r) => r.id === recordId && r.office === office);
  if (!record) throw new ServiceError("This record was not found.");
  if (!first.trim() || !second.trim()) throw new ServiceError("Fill in both fields.");
  const change: Partial<OfficeRecord> = { ok: true, note: `${first.trim()}, ${second.trim()}` };
  if (office === "library") change.state = "Returned";
  if (office === "sbo") change.state = "Paid";
  if (office === "csc") change.state = "Excused";
  if (office === "dean") {
    const grade = Number(first);
    if (!(grade >= 1 && grade <= 5)) throw new ServiceError("Enter a grade from 1.00 to 5.00.");
    change.grade = grade;
    change.state = `Grade: ${grade.toFixed(2)}`;
  }
  save({ ...db, records: db.records.map((r) => (r === record ? { ...r, ...change } : r)) });
}
