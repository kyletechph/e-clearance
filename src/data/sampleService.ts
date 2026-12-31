// Sample data saved in this browser. Used when no Supabase project is set up.
import { ANNOUNCEMENTS, DEMO_PASSWORD, SEMESTER, SEMESTERS, STAFF, STUDENTS, sampleRecords, sampleRequests, sampleSteps, sampleSubjects } from "./sampleData";
import { cleanStudent, cleanSubject, deviceName, checkDates, checkStaff, checkStudent, makeRecords, SEMESTER_NAME, today } from "./checks";
import { PORTAL_NAMES, joinNames } from "./offices";
import { ServiceError, UNDO_SECONDS } from "./service";
import { classSemester, isComplete, laterOffices, previousSemester, statusOf, totalUnits, viewSteps, waitingFor } from "./rules";
import type { AccountEvent, AccountState, Activity, ActivityKind, Announcement, ClearanceView, MisStudent, NewLogin, NewRecord, NewRequest, NewSubject, OfficeId, OfficeRecord, OfficeStudentView, PastGrade, PortalId, PortalSettings, RequestRow, SavedStep, Semester, SemesterRow, ServiceName, Session, StaffAccount, StepView, Student, StudentPortalView, StudentRequest, Subject, SubjectRow } from "./types";

const DB_KEY = "eclearance.db.v4";
const sessionKey = (portal: PortalId) => `eclearance.session.${portal}`;

interface Account { username: string; name: string; portal: PortalId; password: string; lastSignIn?: string; disabled?: boolean; mustChange?: boolean }
interface Db {
  steps: SavedStep[];
  records: OfficeRecord[];
  students: Student[];
  accounts: Account[];
  semesters: Semester[];
  settings: PortalSettings;
  announcements: Announcement[];
  log: Activity[];
  subjects: SubjectRow[];
  requests: StudentRequest[];
  events: (Omit<AccountEvent, "current"> & { username: string })[];
}

const describe = (s: { status: string; reason?: string }) => (s.status === "cleared" ? "Marked as cleared" : `Put on hold: ${s.reason}`);

function sampleDb(): Db {
  const steps = sampleSteps();
  const lastSignIn = steps[0].at;
  return {
    steps, records: sampleRecords(), students: STUDENTS, semesters: SEMESTERS, announcements: ANNOUNCEMENTS,
    settings: { semester: SEMESTER, clearanceOpen: true, gradesOpen: true, services: { addDrop: true, petition: false, shift: false }, maxUnits: 17 },
    subjects: sampleSubjects(classSemester(SEMESTER, SEMESTERS[0].classesStart, today())), requests: sampleRequests(lastSignIn), events: [],
    accounts: [
      ...STAFF.map((s) => ({ ...s, password: DEMO_PASSWORD, lastSignIn })),
      // Liza has never signed in.
      ...STUDENTS.map((s, i) => ({ username: s.id, name: s.name, portal: "student" as const, password: DEMO_PASSWORD, ...(i ? { lastSignIn } : {}) })),
    ],
    log: steps.map((s, i): Activity => ({ id: String(i + 1), at: s.at, who: s.by, portal: s.office, kind: s.status, what: describe(s), studentId: s.studentId })),
  };
}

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
  const fresh = sampleDb();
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
  save(sampleDb());
}

// ---------- sign in ----------

export function currentSession(portal: PortalId): Session | null {
  const saved = storage("sessionStorage").getItem(sessionKey(portal));
  return saved ? (JSON.parse(saved) as Session) : null;
}

export async function signIn(portal: PortalId, username: string, password: string): Promise<Session> {
  const db = load();
  const account = db.accounts.find((a) => a.username === username.trim().toLowerCase());
  if (!account || password !== account.password)
    throw new ServiceError(portal === "student" ? "The student ID or password is not correct." : "The username or password is not correct.");
  if (account.disabled) throw new ServiceError("This account is disabled. Go to the MIS Office.");
  if (account.portal !== portal)
    throw new ServiceError(`This is a ${account.portal === "student" ? "student" : PORTAL_NAMES[account.portal]} account. It cannot open this portal.`);
  const session: Session = { portal, username: account.username, name: account.name, ...(account.mustChange ? { mustChange: true } : {}) };
  storage("sessionStorage").setItem(sessionKey(portal), JSON.stringify(session));
  const next = { ...db, accounts: db.accounts.map((a) => (a === account ? { ...a, lastSignIn: new Date().toISOString() } : a)) };
  const id = crypto.randomUUID();
  if (portal === "student") storage("sessionStorage").setItem(SIGN_IN_KEY, id);
  save(portal === "student" ? withEvent(next, account.username, "signed-in", id) : next);
  return session;
}

const SIGN_IN_KEY = "eclearance.signin";
const withEvent = (db: Db, username: string, kind: AccountEvent["kind"], id: string = crypto.randomUUID()): Db => ({
  ...db, events: [{ id, username, kind, device: kind === "reset" ? "" : deviceName(globalThis.navigator?.userAgent ?? ""), at: new Date().toISOString() }, ...db.events].slice(0, 500),
});

export async function changePassword(portal: PortalId, current: string, next: string): Promise<Session> {
  const { username } = requireSession(portal);
  const db = load();
  const account = db.accounts.find((a) => a.username === username)!;
  if (account.password !== current) throw new ServiceError("The current password is not correct.");
  if (next.length < 8) throw new ServiceError("Use a new password with 8 or more characters.");
  if (next === current) throw new ServiceError("Choose a password that is different from the current one.");
  const session: Session = { portal, username, name: account.name };
  storage("sessionStorage").setItem(sessionKey(portal), JSON.stringify(session));
  const changed = { ...db, accounts: db.accounts.map((a) => (a === account ? { ...a, password: next, mustChange: false } : a)) };
  save(logged(portal === "student" ? withEvent(changed, username, "password") : changed, session, "account", "Changed their own password", portal === "student" ? username : undefined));
  return session;
}

export async function signOut(portal: PortalId): Promise<void> {
  storage("sessionStorage").removeItem(sessionKey(portal));
}

function requireSession(portal: PortalId): Session {
  const s = currentSession(portal);
  const account = s && load().accounts.find((a) => a.username === s.username);
  if (!s || !account || account.disabled) throw new ServiceError("You are signed out. Sign in again.");
  return { ...s, name: account.name };
}

const logged = (db: Db, by: Session, kind: ActivityKind, what: string, studentId?: string): Db => ({
  ...db, log: [...db.log, { id: String(db.log.length + 1), at: new Date().toISOString(), who: by.name, portal: by.portal, kind, what, ...(studentId ? { studentId } : {}) }],
});

// ---------- reading ----------

const stepsOf = (db: Db, studentId: string) => db.steps.filter((s) => s.studentId === studentId && s.semester === db.settings.semester);
const recordsOf = (db: Db, office: OfficeId, studentId: string) => db.records.filter((r) => r.office === office && r.studentId === studentId && (!r.ok || r.semester === db.settings.semester));
const view = (db: Db, student: Student): ClearanceView => {
  const saved = stepsOf(db, student.id);
  const undoUntil = (s: StepView) => (saved.find((x) => x.office === s.office)?.previous !== undefined ? { undoUntil: Date.parse(s.at!) + UNDO_SECONDS * 1000 } : {});
  return { student, semester: db.settings.semester, open: db.settings.clearanceOpen, steps: viewSteps(saved).map((s) => ({ ...s, ...undoUntil(s) })) };
};

const datesOf = (db: Db) => db.semesters.find((s) => s.name === db.settings.semester);
const classesNow = (db: Db) => classSemester(db.settings.semester, datesOf(db)?.classesStart, today());
const takenBy = (db: Db, studentId: string, semester: string) => db.subjects.filter((s) => s.semester === semester && s.students.includes(studentId));
const onlySubject = ({ students: _, ...s }: SubjectRow): Subject => s;

/** Students can read only their own clearance, fees, grades, subjects and requests. */
export async function getMyPortal(): Promise<StudentPortalView> {
  const { username } = requireSession("student");
  const db = load();
  const student = db.students.find((s) => s.id === username)!;
  const { gradesOpen, services, maxUnits } = db.settings;
  const term = classesNow(db);
  return {
    ...view(db, student), fees: recordsOf(db, "cashier", username), grades: gradesOpen ? recordsOf(db, "dean", username) : [], gradesOpen,
    dates: datesOf(db) ?? null, classSemester: term, services, maxUnits,
    subjects: takenBy(db, username, term).map(onlySubject),
    offered: db.subjects.filter((s) => s.semester === term && !s.students.includes(username) && (!s.course || s.course === student.course)).map(onlySubject),
    requests: db.requests.filter((r) => r.studentId === username).reverse(),
    announcements: newestFirst(db.announcements.filter((a) => a.postOn <= today() && (!a.course || a.course === student.course))),
  };
}

export async function findStudent(portal: OfficeId | "registrar", id: string): Promise<Student | null> {
  requireSession(portal);
  return load().students.find((s) => s.id === id.trim()) ?? null;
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
  return db.students.map((s) => ({ ...view(db, s), records: recordsOf(db, office, s.id) }));
}

export async function getOfficeHistory(office: OfficeId): Promise<{ student: Student; step: StepView }[]> {
  requireSession(office);
  const db = load();
  return db.steps
    .filter((s) => s.office === office && s.semester === db.settings.semester)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((step) => ({ student: db.students.find((s) => s.id === step.studentId)!, step }));
}

/** The Registrar can only read. There is no function that lets the Registrar change a step. */
export async function getEnrollmentResult(id: string): Promise<ClearanceView | null> {
  const student = await findStudent("registrar", id);
  return student ? view(load(), student) : null;
}

// ---------- office decisions ----------

function decide(office: OfficeId, studentId: string, status: "cleared" | "hold", reason?: string) {
  const me = requireSession(office);
  const db = load();
  if (!db.students.some((s) => s.id === studentId)) throw new ServiceError("This student was not found.");
  if (!db.settings.clearanceOpen) throw new ServiceError("Clearance is closed. Ask MIS to open it.");
  const steps = stepsOf(db, studentId);
  const waiting = waitingFor(steps, office);
  if (waiting.length) throw new ServiceError(`Waiting for ${joinNames(waiting.map((o) => PORTAL_NAMES[o]))}.`);
  if (statusOf(steps, office) === "cleared") throw new ServiceError(`${PORTAL_NAMES[office]} already cleared this student.`);
  const old = steps.find((s) => s.office === office);
  const { previous: _, ...previous } = old ?? ({} as SavedStep);
  const step: SavedStep = { studentId, semester: db.settings.semester, office, status, ...(reason ? { reason } : {}), at: new Date().toISOString(), by: me.name, previous: old ? previous : null };
  save(logged({ ...db, steps: [...db.steps.filter((s) => s !== old), step] }, me, status, describe(step), studentId));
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
  const me = requireSession(office);
  const db = load();
  const steps = stepsOf(db, studentId);
  const step = steps.find((s) => s.office === office);
  if (!step || step.previous === undefined || Date.now() - Date.parse(step.at) > UNDO_SECONDS * 1000)
    throw new ServiceError("It is too late to undo this.");
  if (steps.some((s) => laterOffices(office).includes(s.office)))
    throw new ServiceError("The next office already updated this student, so this cannot be undone.");
  save(logged({ ...db, steps: [...db.steps.filter((s) => s !== step), ...(step.previous ? [step.previous] : [])] }, me, "undo", `Undid: ${step.status === "cleared" ? "marked as cleared" : "put on hold"}`, studentId));
}

// ---------- office records ----------

const money = (n: number) => Math.round(n * 100) / 100;

export async function addPayment(studentId: string, amount: number, receipt: string): Promise<void> {
  const me = requireSession("cashier");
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
  save(logged({ ...db, records: db.records.map((r) => updated.get(r.id) ?? r) }, me, "record", `Added payment of PHP ${amount.toFixed(2)}. Receipt ${receipt.trim()}`, studentId));
}

/** Settles a book, fine, missed event or incomplete grade. This never clears the student. */
export async function settleRecord(office: Exclude<OfficeId, "cashier">, recordId: string, first: string, second: string): Promise<void> {
  const me = requireSession(office);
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
  save(logged({ ...db, records: db.records.map((r) => (r === record ? { ...r, ...change } : r)) }, me, "record", `Updated ${record.title} to ${change.state}`, record.studentId));
}

/** Adds one record to one or many students. Students who already have it are skipped. */
export async function addRecords(office: OfficeId, given: NewRecord): Promise<{ added: number; skipped: number }> {
  const me = requireSession(office);
  const db = load();
  const { semester } = db.settings;
  const list = makeRecords(office, given);
  const unknown = list.find((r) => !db.students.some((s) => s.id === r.studentId));
  if (unknown) throw new ServiceError(`No student found for ${unknown.studentId}.`);
  const fresh = list.filter((r) => !db.records.some((o) => o.office === office && o.studentId === r.studentId && o.semester === semester
    && o.title.toLowerCase() === r.title.toLowerCase() && (office === "cashier" || office === "dean" || o.info === r.info)));
  const [one] = fresh;
  if (one) {
    const detail = office === "cashier" ? `, PHP ${one.amount!.toFixed(2)}` : office === "dean" ? "" : `, ${one.info}`;
    const many = list.length > 1;
    save(logged({ ...db, records: [...db.records, ...fresh.map((r) => ({ ...r, id: `${office}-${crypto.randomUUID()}`, semester }))] }, me, "record",
      `Added ${one.title}${detail}${many ? ` for ${fresh.length} ${fresh.length === 1 ? "student" : "students"}` : ""}`, many ? undefined : one.studentId));
  }
  return { added: fresh.length, skipped: list.length - fresh.length };
}

/** For records added by mistake. The activity log keeps what was removed. */
export async function removeRecord(office: OfficeId, recordId: string): Promise<void> {
  const me = requireSession(office);
  const db = load();
  const old = db.records.find((r) => r.id === recordId && r.office === office);
  if (!old) throw new ServiceError("This record was not found.");
  if (old.paid) throw new ServiceError("This fee already has a payment, so it cannot be removed.");
  save(logged({ ...db, records: db.records.filter((r) => r !== old) }, me, "record", `Removed ${old.title}${old.info ? `, ${old.info}` : ""} (${old.state})`, old.studentId));
}

// ---------- student requests ----------

/** Every grade from every semester. */
export async function getPermanentRecord(): Promise<PastGrade[]> {
  const { username } = requireSession("student");
  const db = load();
  if (!db.settings.gradesOpen) return [];
  return db.records.filter((r) => r.office === "dean" && r.studentId === username).map((r) => ({ term: previousSemester(r.semester), title: r.title, units: r.units!, ...(r.grade !== undefined ? { grade: r.grade } : {}) }));
}

export async function getAccountActivity(): Promise<AccountEvent[]> {
  const { username } = requireSession("student");
  const mine = storage("sessionStorage").getItem(SIGN_IN_KEY);
  return load().events.filter((e) => e.username === username).slice(0, 50).map(({ username: _, ...e }) => ({ ...e, current: e.id === mine }));
}

export async function sendRequest(given: NewRequest): Promise<void> {
  const { username } = requireSession("student");
  const db = load();
  const { services, maxUnits } = db.settings;
  const { kind } = given;
  if (!(kind === "petition" ? services.petition : kind === "shift" ? services.shift : services.addDrop)) throw new ServiceError("This request is closed now.");
  const waiting = db.requests.filter((r) => r.studentId === username && r.status === "waiting");
  let title = given.title?.trim() ?? "", reason = given.reason?.trim() ?? "";
  if (kind === "add" || kind === "drop") {
    const term = classesNow(db);
    const subject = db.subjects.find((s) => s.id === given.subjectId && s.semester === term);
    if (!subject) throw new ServiceError("This subject was not found.");
    const taking = subject.students.includes(username);
    if (waiting.some((r) => r.subjectId === subject.id)) throw new ServiceError("You already have a request for this subject.");
    if (kind === "drop" && !taking) throw new ServiceError("You are not taking this subject.");
    if (kind === "add") {
      if (taking) throw new ServiceError("You already have this subject.");
      if (subject.course && subject.course !== db.students.find((s) => s.id === username)!.course) throw new ServiceError(`This subject is only for ${subject.course}.`);
      const asked = db.subjects.filter((s) => s.semester === term && waiting.some((r) => r.kind === "add" && r.subjectId === s.id));
      if (totalUnits([...takenBy(db, username, term), ...asked, subject]) > maxUnits) throw new ServiceError(`This is more than ${maxUnits} units.`);
    }
    title = `${subject.code} ${subject.title}`;
    reason = "";
  } else {
    if (!title) throw new ServiceError(kind === "petition" ? "Enter the subject." : "Enter the program you want.");
    if (!reason) throw new ServiceError("Write your reason.");
    const same = waiting.filter((r) => r.kind === kind);
    if (same.some((r) => kind === "shift" || r.title.toLowerCase() === title.toLowerCase())) throw new ServiceError("You already sent this request. Wait for the Registrar.");
    if (same.length >= 5) throw new ServiceError("You have 5 requests waiting. Wait for the Registrar first.");
  }
  save({ ...db, requests: [...db.requests, { id: crypto.randomUUID(), studentId: username, kind, ...(given.subjectId ? { subjectId: given.subjectId } : {}), title, reason, status: "waiting", note: "", at: new Date().toISOString() }] });
}

export async function cancelRequest(id: string): Promise<void> {
  const { username } = requireSession("student");
  const db = load();
  if (!db.requests.some((r) => r.id === id && r.studentId === username && r.status === "waiting")) throw new ServiceError("This request is not waiting anymore.");
  save({ ...db, requests: db.requests.map((r) => (r.id === id ? { ...r, status: "cancelled", decidedAt: new Date().toISOString() } : r)) });
}

// ---------- registrar: requests and subjects. None of these change a clearance. ----------

/** Newest first. */
export async function getRequests(): Promise<RequestRow[]> {
  requireSession("registrar");
  const db = load();
  return db.requests.map((r) => ({ ...r, student: db.students.find((s) => s.id === r.studentId)! })).reverse();
}

const ACTION = { add: "add ", drop: "drop ", petition: "open ", shift: "shift to " };

export async function decideRequest(id: string, approve: boolean, note: string): Promise<void> {
  const me = requireSession("registrar");
  const db = load();
  const r = db.requests.find((x) => x.id === id && x.status === "waiting");
  if (!r) throw new ServiceError("This request is not waiting anymore.");
  if (!approve && !note.trim()) throw new ServiceError("Write the reason, so the student knows what to do.");
  let { subjects } = db;
  if (approve && (r.kind === "add" || r.kind === "drop")) {
    const subject = subjects.find((s) => s.id === r.subjectId);
    if (!subject) throw new ServiceError("This subject was removed. Decline the request.");
    const others = subject.students.filter((x) => x !== r.studentId);
    if (r.kind === "add" && others.length === subject.students.length && totalUnits([...takenBy(db, r.studentId, subject.semester), subject]) > db.settings.maxUnits)
      throw new ServiceError(`The student would have more than ${db.settings.maxUnits} units.`);
    subjects = subjects.map((s) => (s === subject ? { ...s, students: r.kind === "add" ? [...others, r.studentId] : others } : s));
  }
  const decided = { status: approve ? "approved" as const : "declined" as const, note: note.trim(), decidedAt: new Date().toISOString(), decidedBy: me.name };
  save(logged({ ...db, subjects, requests: db.requests.map((x) => (x === r ? { ...r, ...decided } : x)) }, me, "record", `${approve ? "Approved" : "Declined"} request to ${ACTION[r.kind]}${r.title}`, r.studentId));
}

/** The subjects of one semester, and the students the Registrar can put in them. */
export async function getSubjects(term?: string): Promise<{ semester: string; semesters: string[]; subjects: SubjectRow[]; students: Student[] }> {
  requireSession("registrar");
  const db = load();
  const now = classesNow(db);
  const semester = term ?? now;
  return { semester, semesters: [...new Set([now, db.settings.semester])], subjects: db.subjects.filter((s) => s.semester === semester).sort((a, b) => a.code.localeCompare(b.code)), students: [...db.students].sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveSubject(given: NewSubject): Promise<string> {
  const me = requireSession("registrar");
  const db = load();
  const subject = cleanSubject(given);
  const old = db.subjects.find((s) => s.id === given.id);
  if (given.id && !old) throw new ServiceError("This subject was not found.");
  const semester = old?.semester ?? subject.semester;
  if (db.subjects.some((s) => s !== old && s.semester === semester && s.code === subject.code && s.schedule.toLowerCase() === subject.schedule.toLowerCase()))
    throw new ServiceError(`${subject.code} with this schedule is already in the list.`);
  const saved: SubjectRow = { ...subject, id: old?.id ?? crypto.randomUUID(), semester, students: old?.students ?? [] };
  save(logged({ ...db, subjects: old ? db.subjects.map((s) => (s === old ? saved : s)) : [...db.subjects, saved] }, me, "record", `${old ? "Edited" : "Added"} subject ${saved.code} ${saved.title}`));
  return saved.id;
}

export async function deleteSubject(id: string): Promise<void> {
  const me = requireSession("registrar");
  const db = load();
  const old = db.subjects.find((s) => s.id === id);
  if (!old) throw new ServiceError("This subject was not found.");
  if (old.students.length) throw new ServiceError("Remove the students from this subject first.");
  if (db.requests.some((r) => r.subjectId === id && r.status === "waiting")) throw new ServiceError("Answer the requests for this subject first.");
  save(logged({ ...db, subjects: db.subjects.filter((s) => s !== old) }, me, "record", `Removed subject ${old.code} ${old.title}`));
}

export async function changeSubjectStudents(id: string, add: string[], remove: string[]): Promise<void> {
  const me = requireSession("registrar");
  const db = load();
  const old = db.subjects.find((s) => s.id === id);
  if (!old) throw new ServiceError("This subject was not found.");
  const fresh = add.filter((x) => !old.students.includes(x)), gone = old.students.filter((x) => remove.includes(x));
  if (!fresh.length && !gone.length) return;
  save(logged({ ...db, subjects: db.subjects.map((s) => (s === old ? { ...s, students: [...s.students.filter((x) => !gone.includes(x)), ...fresh] } : s)) }, me, "record",
    `Changed the students of ${old.code} ${old.title}: ${fresh.length} added, ${gone.length} removed`));
}

// ---------- MIS: manages people and settings, and can never clear a student ----------

const newestFirst = (list: Announcement[]) => [...list].sort((a, b) => b.postOn.localeCompare(a.postOn) || Number(b.id) - Number(a.id));
const stateOf = (a?: Account): AccountState => (!a ? "none" : a.disabled ? "disabled" : a.lastSignIn ? "active" : "new");
const temporaryPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("");

export async function getSettings(): Promise<PortalSettings> {
  requireSession("mis");
  return load().settings;
}

export async function getMisStudents(semester?: string): Promise<MisStudent[]> {
  requireSession("mis");
  const db = load();
  const accounts = new Map(db.accounts.map((a) => [a.username, a]));
  return db.students.map((student) => {
    const account = accounts.get(student.id);
    return { student, account: stateOf(account), lastSignIn: account?.lastSignIn, steps: viewSteps(db.steps.filter((s) => s.studentId === student.id && s.semester === (semester ?? db.settings.semester))) };
  });
}

export async function getMisStudent(id: string): Promise<MisStudent | null> {
  return (await getMisStudents()).find((s) => s.student.id === id) ?? null;
}

export async function getStaff(): Promise<StaffAccount[]> {
  requireSession("mis");
  return load().accounts.filter((a) => a.portal !== "student").map((a) => ({ username: a.username, name: a.name, portal: a.portal, account: stateOf(a), lastSignIn: a.lastSignIn }));
}

export async function getSemesters(): Promise<SemesterRow[]> {
  requireSession("mis");
  const db = load();
  return [...db.semesters].reverse().map((s) => ({
    ...s, current: s.name === db.settings.semester,
    completed: db.students.filter((x) => isComplete(viewSteps(db.steps.filter((p) => p.studentId === x.id && p.semester === s.name)))).length,
  }));
}

export async function getAnnouncements(): Promise<Announcement[]> {
  requireSession("mis");
  return newestFirst(load().announcements);
}

/** One day, one student, or the latest 200. */
export async function getActivity({ day, studentId }: { day?: string; studentId?: string }): Promise<Activity[]> {
  requireSession("mis");
  const list = load().log.filter((a) => (!day || today(new Date(a.at)) === day) && (!studentId || a.studentId === studentId))
    .sort((a, b) => b.at.localeCompare(a.at) || Number(b.id) - Number(a.id));
  return day ? list : list.slice(0, 200);
}

export async function addStudents(list: Student[], onProgress?: (done: number) => void): Promise<NewLogin[]> {
  const me = requireSession("mis");
  let db = load();
  const logins = list.map((given) => {
    const student = cleanStudent(given);
    const problem = checkStudent(student, db.students.find((s) => s.id === student.id)?.name);
    if (problem) throw new ServiceError(`${problem}.`);
    const password = temporaryPassword();
    db = logged({ ...db, students: [...db.students, student], accounts: [...db.accounts, { username: student.id, name: student.name, portal: "student", password, mustChange: true }] }, me, "account", `Added student ${student.name}`, student.id);
    return { username: student.id, password };
  });
  save(db);
  onProgress?.(list.length);
  return logins;
}

export async function editStudent(given: Student): Promise<void> {
  const me = requireSession("mis");
  const db = load();
  const student = cleanStudent(given);
  const problem = checkStudent(student);
  if (problem) throw new ServiceError(`${problem}.`);
  save(logged({ ...db, students: db.students.map((s) => (s.id === student.id ? student : s)), accounts: db.accounts.map((a) => (a.username === student.id ? { ...a, name: student.name } : a)) }, me, "account", "Edited student details", student.id));
}

export async function addStaff(username: string, name: string, portal: PortalId): Promise<NewLogin> {
  const me = requireSession("mis");
  const db = load();
  const id = username.trim().toLowerCase();
  checkStaff(id, name);
  if (db.accounts.some((a) => a.username === id)) throw new ServiceError(`The username ${id} is already used.`);
  const password = temporaryPassword();
  save(logged({ ...db, accounts: [...db.accounts, { username: id, name: name.trim(), portal, password, mustChange: true }] }, me, "account", `Added staff account ${id}`));
  return { username: id, password };
}

export async function editStaff(username: string, name: string): Promise<void> {
  const me = requireSession("mis");
  if (!name.trim()) throw new ServiceError("Enter the full name.");
  const db = load();
  save(logged({ ...db, accounts: db.accounts.map((a) => (a.username === username ? { ...a, name: name.trim() } : a)) }, me, "account", `Edited staff account ${username}`));
}

export async function resetPassword(username: string): Promise<NewLogin> {
  const me = requireSession("mis");
  if (username === me.username) throw new ServiceError("Use Change password for your own account.");
  const db = load();
  const password = temporaryPassword();
  const isStudent = db.students.some((s) => s.id === username);
  const changed = { ...db, accounts: db.accounts.map((a) => (a.username === username ? { ...a, password, mustChange: true } : a)) };
  save(logged(isStudent ? withEvent(changed, username, "reset") : changed, me, "account", `Reset password of ${username}`, isStudent ? username : undefined));
  return { username, password };
}

export async function setDisabled(username: string, disabled: boolean): Promise<void> {
  const me = requireSession("mis");
  if (username === me.username) throw new ServiceError("You cannot disable your own account.");
  const db = load();
  save(logged({ ...db, accounts: db.accounts.map((a) => (a.username === username ? { ...a, disabled } : a)) }, me, "account", `${disabled ? "Disabled" : "Enabled"} account ${username}`, db.students.some((s) => s.id === username) ? username : undefined));
}

export async function saveDates(dates: Omit<Semester, "name">): Promise<void> {
  const me = requireSession("mis");
  checkDates(dates);
  const db = load();
  save(logged({ ...db, semesters: db.semesters.map((s) => (s.name === db.settings.semester ? { name: s.name, opens: dates.opens, closes: dates.closes, classesStart: dates.classesStart } : s)) }, me, "portal", "Changed the clearance dates"));
}

/** Every student begins again at 0 of 5. Old clearances stay saved. Clearance starts closed. */
export async function addSemester(semester: Semester): Promise<void> {
  const me = requireSession("mis");
  const db = load();
  if (!SEMESTER_NAME.test(semester.name)) throw new ServiceError("Write the semester like 1st Sem 2027-2028.");
  checkDates(semester);
  if (db.semesters.some((s) => s.name === semester.name)) throw new ServiceError(`${semester.name} already exists.`);
  save(logged({ ...db, semesters: [...db.semesters, semester], settings: { ...db.settings, semester: semester.name, clearanceOpen: false } }, me, "portal", `Started ${semester.name}`));
}

export async function setService(service: ServiceName, open: boolean): Promise<void> {
  const me = requireSession("mis");
  const db = load();
  const change = { clearance: { clearanceOpen: open }, grades: { gradesOpen: open }, "add or drop": { services: { ...db.settings.services, addDrop: open } },
    "subject petition": { services: { ...db.settings.services, petition: open } }, "shift program": { services: { ...db.settings.services, shift: open } } }[service];
  save(logged({ ...db, settings: { ...db.settings, ...change } }, me, "portal", `${open ? "Opened" : "Closed"} ${service}${service === "clearance" ? ` for ${db.settings.semester}` : ""}`));
}

export async function setMaxUnits(units: number): Promise<void> {
  const me = requireSession("mis");
  if (!Number.isInteger(units) || units < 1 || units > 60) throw new ServiceError("Enter a number from 1 to 60.");
  const db = load();
  save(logged({ ...db, settings: { ...db.settings, maxUnits: units } }, me, "portal", `Changed the most units to ${units}`));
}

export async function saveAnnouncement(given: Omit<Announcement, "id"> & { id?: string }): Promise<void> {
  const me = requireSession("mis");
  const a = { ...given, title: given.title.trim(), body: given.body.trim() };
  if (!a.title) throw new ServiceError("Enter a title.");
  if (!a.body) throw new ServiceError("Enter a message.");
  if (!a.postOn) throw new ServiceError("Choose the date to post.");
  const db = load();
  const id = a.id ?? String(Math.max(0, ...db.announcements.map((x) => Number(x.id))) + 1);
  save(logged({ ...db, announcements: [...db.announcements.filter((x) => x.id !== id), { ...a, id }] }, me, "portal", `Saved announcement: ${a.title}`));
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const me = requireSession("mis");
  const db = load();
  const old = db.announcements.find((a) => a.id === id);
  if (!old) throw new ServiceError("This announcement was not found.");
  save(logged({ ...db, announcements: db.announcements.filter((a) => a !== old) }, me, "portal", `Deleted announcement: ${old.title}`));
}
