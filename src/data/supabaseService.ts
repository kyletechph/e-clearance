// Reads and saves everything in Supabase. The rules are enforced by the database (supabase/setup.sql).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ClearanceService } from "./clearanceService";
import { PORTAL_NAMES } from "./offices";
import { viewSteps } from "./rules";
import { ServiceError, UNDO_SECONDS } from "./service";
import type { ClearanceView, OfficeId, OfficeRecord, PortalId, SavedStep, Session, Student } from "./types";

const REFRESH_EVERY = 30_000;
const PAGE = 1000;
const sessionKey = (portal: PortalId) => `eclearance.live.${portal}`;

type Row = Record<string, any>;
const toStudent = (r: Row): Student => ({ id: r.id, name: r.name, program: r.program, course: r.course, year: r.year_level, section: r.section, email: r.email, phone: r.phone });
const toStep = (r: Row): SavedStep => ({ studentId: r.student_id, semester: r.semester, office: r.office, status: r.status, reason: r.reason ?? undefined, at: r.decided_at, by: r.decided_by });
const number = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
const toRecord = (r: Row): OfficeRecord => ({
  id: String(r.id), office: r.office, studentId: r.student_id, title: r.title, info: r.info, ok: r.ok, state: r.state,
  amount: number(r.amount), paid: number(r.paid), units: number(r.units), grade: number(r.grade), note: r.note ?? undefined,
});

function fail(error: { message: string; code?: string }): never {
  // P0001 is a message written in setup.sql for people to read.
  if (error.code === "P0001") throw new ServiceError(error.message);
  if (/fetch|network/i.test(error.message)) throw new ServiceError("Cannot reach the database. Check your internet, then try again.");
  if (/jwt/i.test(error.message)) throw new ServiceError("You are signed out. Sign in again.");
  console.error(error);
  throw new ServiceError("The database could not do this. Try again.");
}

export function connectSupabase(url: string, key: string): ClearanceService {
  // Each portal keeps its own sign in, so one browser can have several portals open.
  const clients = new Map<PortalId, SupabaseClient>();
  const client = (portal: PortalId) => {
    let c = clients.get(portal);
    if (!c) {
      c = createClient(url, key, { auth: { storage: sessionStorage, storageKey: `eclearance.auth.${portal}`, detectSessionInUrl: false } });
      c.auth.onAuthStateChange((event) => {
        // The sign in expired or was ended somewhere else: show the sign in page.
        if (event === "SIGNED_OUT" && currentSession(portal)) {
          sessionStorage.removeItem(sessionKey(portal));
          location.reload();
        }
      });
      clients.set(portal, c);
    }
    return c;
  };

  function currentSession(portal: PortalId): Session | null {
    const saved = sessionStorage.getItem(sessionKey(portal));
    return saved ? (JSON.parse(saved) as Session) : null;
  }

  /** Reads every page, because Supabase returns at most 1,000 rows at a time. */
  async function rows(query: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: any }>): Promise<Row[]> {
    const all: Row[] = [];
    for (;;) {
      const { data, error } = await query(all.length, all.length + PAGE - 1);
      if (error) fail(error);
      all.push(...data!);
      if (data!.length < PAGE) return all;
    }
  }

  const undoUntil = new Map<string, number>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const semester = async (portal: PortalId): Promise<string> => {
    const { data, error } = await client(portal).from("settings").select("semester").single();
    if (error) fail(error);
    return data!.semester;
  };
  const steps = async (portal: PortalId, term: string, studentId?: string) =>
    (await rows((from, to) => {
      const q = client(portal).from("clearance_steps").select("*").eq("semester", term);
      return (studentId ? q.eq("student_id", studentId) : q).order("student_id").order("office").range(from, to);
    })).map(toStep);
  const records = async (portal: PortalId, studentId?: string) =>
    (await rows((from, to) => {
      const q = client(portal).from("office_records").select("*");
      return (studentId ? q.eq("student_id", studentId) : q).order("id").range(from, to);
    })).map(toRecord);
  const view = (portal: PortalId, student: Student, term: string, saved: SavedStep[]): ClearanceView => ({
    student, semester: term,
    steps: viewSteps(saved).map((s) => (s.office === portal && s.at ? { ...s, undoUntil: undoUntil.get(`${portal} ${student.id}`) } : s)),
  });

  async function findStudent(portal: PortalId, id: string): Promise<Student | null> {
    const { data, error } = await client(portal).from("students").select("*").eq("id", id.trim()).maybeSingle();
    if (error) fail(error);
    return data ? toStudent(data) : null;
  }

  async function call(portal: PortalId, name: string, input: Row) {
    const { error } = await client(portal).rpc(name, input);
    if (error) fail(error);
  }

  async function decide(office: OfficeId, studentId: string, status: "cleared" | "hold", reason?: string) {
    await call(office, "decide_step", { p_student: studentId, p_status: status, p_reason: reason ?? null });
    undoUntil.set(`${office} ${studentId}`, Date.now() + UNDO_SECONDS * 1000);
    notify();
  }

  return {
    currentSession,

    subscribe(onChange) {
      listeners.add(onChange);
      const open = [...clients].filter(([portal]) => currentSession(portal)).map(([, c]) => ({
        c,
        channel: c.channel(`changes-${crypto.randomUUID()}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "clearance_steps" }, onChange)
          .on("postgres_changes", { event: "*", schema: "public", table: "office_records" }, onChange)
          .subscribe(),
      }));
      // A backup in case the live connection drops.
      const refresh = () => { if (!document.hidden) onChange(); };
      const timer = setInterval(refresh, REFRESH_EVERY);
      addEventListener("focus", refresh);
      return () => {
        listeners.delete(onChange);
        clearInterval(timer);
        removeEventListener("focus", refresh);
        open.forEach(({ c, channel }) => void c.removeChannel(channel));
      };
    },

    async resetDemo() { throw new ServiceError("Real data cannot be reset."); },

    async signIn(portal, username, password) {
      const c = client(portal);
      const { data, error } = await c.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@eclearance.local`, password });
      if (error) {
        if (error.status === 400) throw new ServiceError(portal === "student" ? "The student ID or password is not correct." : "The username or password is not correct.");
        if (error.status === 429) throw new ServiceError("Too many tries. Wait a few minutes, then try again.");
        fail(error);
      }
      const { data: account, error: noAccount } = await c.from("accounts").select("username, name, portal").eq("user_id", data!.user!.id).maybeSingle();
      if (noAccount || account?.portal !== portal) {
        await c.auth.signOut({ scope: "local" });
        if (noAccount) fail(noAccount);
        throw new ServiceError(account ? `This is a ${account.portal === "student" ? "student" : PORTAL_NAMES[account.portal as PortalId]} account. It cannot open this portal.` : "This account has no portal yet. Ask MIS for help.");
      }
      const session: Session = { portal, username: account.username, name: account.name };
      sessionStorage.setItem(sessionKey(portal), JSON.stringify(session));
      return session;
    },

    async signOut(portal) {
      sessionStorage.removeItem(sessionKey(portal));
      await client(portal).auth.signOut({ scope: "local" });
    },

    async getMyPortal() {
      const id = currentSession("student")?.username;
      if (!id) throw new ServiceError("You are signed out. Sign in again.");
      const [student, term, mine] = await Promise.all([findStudent("student", id), semester("student"), records("student", id)]);
      if (!student) throw new ServiceError("Your record was not found. Ask the Registrar for help.");
      return { ...view("student", student, term, await steps("student", term, id)), fees: mine.filter((r) => r.office === "cashier"), grades: mine.filter((r) => r.office === "dean") };
    },

    findStudent,

    async getOfficeStudent(office, id) {
      const [student, term, mine] = await Promise.all([findStudent(office, id), semester(office), records(office, id)]);
      return student && { ...view(office, student, term, await steps(office, term, id)), records: mine };
    },

    async getOfficeStudents(office) {
      const term = await semester(office);
      const [students, saved, mine] = await Promise.all([
        rows((from, to) => client(office).from("students").select("*").order("name").order("id").range(from, to)), steps(office, term), records(office),
      ]);
      const group = <T extends { studentId: string }>(list: T[]) => list.reduce((m, x) => m.set(x.studentId, [...(m.get(x.studentId) ?? []), x]), new Map<string, T[]>());
      const stepsOf = group(saved), recordsOf = group(mine);
      return students.map(toStudent).map((s) => ({ ...view(office, s, term, stepsOf.get(s.id) ?? []), records: recordsOf.get(s.id) ?? [] }));
    },

    async getOfficeHistory(office) {
      const term = await semester(office);
      const list = await rows((from, to) => client(office).from("clearance_steps").select("*, students(*)").eq("semester", term).eq("office", office)
        .order("decided_at", { ascending: false }).order("student_id").range(from, to));
      return list.map((r) => ({ student: toStudent(r.students), step: toStep(r) }));
    },

    async getEnrollmentResult(id) {
      const [student, term] = await Promise.all([findStudent("registrar", id), semester("registrar")]);
      return student && view("registrar", student, term, await steps("registrar", term, student.id));
    },

    markCleared: (office, studentId) => decide(office, studentId, "cleared"),
    putOnHold: (office, studentId, reason) => decide(office, studentId, "hold", reason),
    async undoDecision(office, studentId) {
      await call(office, "undo_step", { p_student: studentId });
      undoUntil.delete(`${office} ${studentId}`);
      notify();
    },
    async addPayment(studentId, amount, receipt) {
      await call("cashier", "add_payment", { p_student: studentId, p_amount: Number.isFinite(amount) ? amount : null, p_receipt: receipt });
      notify();
    },
    async settleRecord(office, recordId, first, second) {
      await call(office, "settle_record", { p_record: Number(recordId), p_first: first, p_second: second });
      notify();
    },
  };
}
