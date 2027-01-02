// Reads and saves everything in Supabase. The rules are enforced by the database (supabase/setup.sql).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ClearanceService } from "./clearanceService";
import { PORTAL_NAMES } from "./offices";
import { classSemester, viewSteps } from "./rules";
import { cleanSubject, deviceName, makeRecords, today } from "./checks";
import { ServiceError, UNDO_SECONDS } from "./service";
import type { Announcement, ClearanceView, MisStudent, NewLogin, OfficeId, OfficeRecord, PortalId, PortalSettings, SavedStep, Semester, Session, Student, StudentRequest, Subject } from "./types";

const REFRESH_EVERY = 30_000;
const PAGE = 1000;
const sessionKey = (portal: PortalId) => `eclearance.live.${portal}`;

type Row = Record<string, any>;
const toStudent = (r: Row): Student => ({ id: r.id, name: r.name, program: r.program, course: r.course, year: r.year_level, section: r.section, email: r.email, phone: r.phone });
const toStep = (r: Row): SavedStep => ({ studentId: r.student_id, semester: r.semester, office: r.office, status: r.status, reason: r.reason ?? undefined, at: r.decided_at, by: r.decided_by });
const number = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
const toRecord = (r: Row): OfficeRecord => ({
  id: String(r.id), office: r.office, studentId: r.student_id, semester: r.semester ?? "", title: r.title, info: r.info, ok: r.ok, state: r.state,
  amount: number(r.amount), paid: number(r.paid), units: number(r.units), grade: number(r.grade), note: r.note ?? undefined,
});

const toSemester = (r: Row): Semester => ({ name: r.name, opens: r.opens, closes: r.closes, classesStart: r.classes_start });
const toSubject = (r: Row): Subject => ({ id: String(r.id), semester: r.semester, code: r.code, title: r.title, units: r.units, schedule: r.schedule, room: r.room, course: r.course });
const toRequest = (r: Row): StudentRequest => ({
  id: String(r.id), studentId: r.student_id, kind: r.kind, subjectId: r.subject_id ? String(r.subject_id) : undefined, title: r.title, reason: r.reason, status: r.status,
  note: r.note, at: r.sent_at, decidedAt: r.decided_at ?? undefined, decidedBy: r.decided_by ?? undefined,
});
const toAnnouncement = (r: Row): Announcement => ({ id: String(r.id), title: r.title, body: r.body, sender: r.sender, course: r.course, postOn: r.post_on });
const toMisStudent = (r: Row): MisStudent => ({ student: toStudent(r), account: r.account, lastSignIn: r.last_sign_in ?? undefined, steps: viewSteps((r.steps as Row[]).map(toStep)) });

/** Which file adds a function, when it is not mis.sql. */
const ADDED_BY: Record<string, string> = {
  add_records: "records.sql", remove_record: "records.sql",
  ...Object.fromEntries(["send_request", "cancel_request", "my_permanent_record", "decide_request", "save_subject", "delete_subject", "change_subject_students", "mis_set_max_units"].map((f) => [f, "students.sql"])),
};
const SIGN_IN_KEY = "eclearance.live.signin";

/** The project does not have every SQL file yet. */
const NOT_SET_UP = ["PGRST202", "PGRST205", "42P01", "42883"];

function fail(error: { message: string; code?: string }, file = "mis.sql"): never {
  // P0001 is a message written in setup.sql for people to read.
  if (error.code === "P0001") throw new ServiceError(error.message);
  if (error.code && NOT_SET_UP.includes(error.code)) throw new ServiceError(`Run supabase/${file} in Supabase first, then try again.`);
  if (error.code === "PGRST116") throw new ServiceError("You are signed out. Sign in again.");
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

  const settings = async (portal: PortalId): Promise<PortalSettings> => {
    const { data, error } = await client(portal).from("settings").select("*").single();
    if (error) fail(error);
    return { semester: data!.semester, clearanceOpen: data!.clearance_open !== false, gradesOpen: data!.grades_open !== false,
      services: { addDrop: data!.add_drop_open === true, petition: data!.petition_open === true, shift: data!.shift_open === true }, maxUnits: data!.max_units ?? 17 };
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
  const view = (portal: PortalId, student: Student, now: PortalSettings, saved: SavedStep[]): ClearanceView => ({
    student, semester: now.semester, open: now.clearanceOpen,
    steps: viewSteps(saved).map((s) => (s.office === portal && s.at ? { ...s, undoUntil: undoUntil.get(`${portal} ${student.id}`) } : s)),
  });

  async function findStudent(portal: PortalId, id: string): Promise<Student | null> {
    const { data, error } = await client(portal).from("students").select("*").eq("id", id.trim()).maybeSingle();
    if (error) fail(error);
    return data ? toStudent(data) : null;
  }

  async function call(portal: PortalId, name: string, input: Row) {
    const { data, error } = await client(portal).rpc(name, input);
    if (error) fail(error, ADDED_BY[name]);
    return data;
  }

  /** A change made by MIS. Every open screen loads again after it. */
  async function mis(name: string, input: Row) {
    const data = await call("mis", name, input);
    notify();
    return data;
  }
  const studentInput = (s: Student) => ({ name: s.name, program: s.program, course: s.course, year: s.year, section: s.section, email: s.email, phone: s.phone });

  async function decide(office: OfficeId, studentId: string, status: "cleared" | "hold", reason?: string) {
    await call(office, "decide_step", { p_student: studentId, p_status: status, p_reason: reason ?? null });
    undoUntil.set(`${office} ${studentId}`, Date.now() + UNDO_SECONDS * 1000);
    notify();
  }

  return {
    currentSession,

    subscribe(onChange) {
      listeners.add(onChange);
      // Adding a fee to a whole class sends many changes at once. Load again only once for all of them.
      let soon = 0;
      const onLive = () => { clearTimeout(soon); soon = window.setTimeout(onChange, 400); };
      const open = [...clients].filter(([portal]) => currentSession(portal)).map(([, c]) => ({
        c,
        channel: c.channel(`changes-${crypto.randomUUID()}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "clearance_steps" }, onLive)
          .on("postgres_changes", { event: "*", schema: "public", table: "office_records" }, onLive)
          .subscribe(),
      }));
      // A backup in case the live connection drops.
      const refresh = () => { if (!document.hidden) onChange(); };
      const timer = setInterval(refresh, REFRESH_EVERY);
      addEventListener("focus", refresh);
      return () => {
        listeners.delete(onChange);
        clearInterval(timer);
        clearTimeout(soon);
        removeEventListener("focus", refresh);
        open.forEach(({ c, channel }) => void c.removeChannel(channel));
      };
    },

    async resetDemo() { throw new ServiceError("Real data cannot be reset."); },

    async signIn(portal, username, password) {
      const c = client(portal);
      const { data, error } = await c.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@eclearance.local`, password });
      if (error) {
        if (error.code === "user_banned") throw new ServiceError("This account is disabled. Go to the MIS Office.");
        if (error.status === 400) throw new ServiceError(portal === "student" ? "The student ID or password is not correct." : "The username or password is not correct.");
        if (error.status === 429) throw new ServiceError("Too many tries. Wait a few minutes, then try again.");
        fail(error);
      }
      const { data: account, error: noAccount } = await c.from("accounts").select("*").eq("user_id", data!.user!.id).maybeSingle();
      if (noAccount || account?.portal !== portal) {
        await c.auth.signOut({ scope: "local" });
        if (noAccount) fail(noAccount);
        throw new ServiceError(account ? `This is a ${account.portal === "student" ? "student" : PORTAL_NAMES[account.portal as PortalId]} account. It cannot open this portal.` : "This account has no portal yet. Ask MIS for help.");
      }
      const session: Session = { portal, username: account.username, name: account.name, ...(account.must_change ? { mustChange: true } : {}) };
      sessionStorage.setItem(sessionKey(portal), JSON.stringify(session));
      if (portal === "student") {
        // Shown in Account activity. A problem here must not stop the sign in.
        const { data: id } = await c.rpc("note_sign_in");
        sessionStorage.setItem(SIGN_IN_KEY, String(id ?? ""));
      }
      return session;
    },

    async changePassword(portal, current, next) {
      // security.sql answers with a message, because an exception would undo the count of wrong tries.
      const problem = await call(portal, "change_my_password", { p_current: current, p_new: next });
      if (typeof problem === "string" && problem) throw new ServiceError(problem);
      const { mustChange: _, ...session } = currentSession(portal)!;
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
      const c = client("student");
      const [student, now, mine, semesters, news, taken, asked] = await Promise.all([
        findStudent("student", id), settings("student"), records("student", id),
        c.from("semesters").select("*"), c.from("announcements").select("*").order("post_on", { ascending: false }).order("id", { ascending: false }).limit(20),
        c.from("subject_students").select("subject_id"),
        c.from("student_requests").select("*").order("id", { ascending: false }).limit(200),
      ]);
      if (!student) throw new ServiceError("Your record was not found. Ask the Registrar for help.");
      const optional = ({ data, error }: { data: Row[] | null; error: any }) => (error && !NOT_SET_UP.includes(error.code) ? fail(error) : data ?? []);
      const dates = optional(semesters).find((r) => r.name === now.semester);
      const term = classSemester(now.semester, dates?.classes_start, today());
      const ids = new Set(optional(taken).map((r) => r.subject_id));
      const list = optional(await c.from("subjects").select("*").eq("semester", term).order("code").order("id").range(0, PAGE - 1));
      return {
        ...view("student", student, now, await steps("student", now.semester, id)),
        fees: mine.filter((r) => r.office === "cashier"), grades: mine.filter((r) => r.office === "dean"), gradesOpen: now.gradesOpen,
        dates: dates ? toSemester(dates) : null, announcements: optional(news).map(toAnnouncement),
        classSemester: term, services: now.services, maxUnits: now.maxUnits, requests: optional(asked).map(toRequest),
        subjects: list.filter((r) => ids.has(r.id)).map(toSubject), offered: list.filter((r) => !ids.has(r.id) && (!r.course || r.course === student.course)).map(toSubject),
      };
    },

    findStudent,

    async getOfficeStudent(office, id) {
      const [student, now, mine] = await Promise.all([findStudent(office, id), settings(office), records(office, id)]);
      return student && { ...view(office, student, now, await steps(office, now.semester, id)), records: mine };
    },

    async getOfficeStudents(office) {
      const now = await settings(office);
      const [students, saved, mine] = await Promise.all([
        rows((from, to) => client(office).from("students").select("*").order("name").order("id").range(from, to)), steps(office, now.semester), records(office),
      ]);
      const group = <T extends { studentId: string }>(list: T[]) => list.reduce((m, x) => m.set(x.studentId, [...(m.get(x.studentId) ?? []), x]), new Map<string, T[]>());
      const stepsOf = group(saved), recordsOf = group(mine);
      return students.map(toStudent).map((s) => ({ ...view(office, s, now, stepsOf.get(s.id) ?? []), records: recordsOf.get(s.id) ?? [] }));
    },

    async getOfficeHistory(office) {
      const { semester: term } = await settings(office);
      const list = await rows((from, to) => client(office).from("clearance_steps").select("*, students(*)").eq("semester", term).eq("office", office)
        .order("decided_at", { ascending: false }).order("student_id").range(from, to));
      return list.map((r) => ({ student: toStudent(r.students), step: toStep(r) }));
    },

    async getEnrollmentResult(id) {
      const [student, now] = await Promise.all([findStudent("registrar", id), settings("registrar")]);
      return student && view("registrar", student, now, await steps("registrar", now.semester, student.id));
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

    async addRecords(office, given) {
      makeRecords(office, given); // says what to fix before asking the database
      const added: number = await call(office, "add_records", { p_title: given.title, p_date: given.date ?? null, p_amount: given.amount ?? null, p_units: given.units ?? null, p_paid: given.paid ?? false, p_rows: given.students });
      notify();
      return { added, skipped: given.students.length - added };
    },
    async removeRecord(office, recordId) {
      await call(office, "remove_record", { p_record: Number(recordId) });
      notify();
    },

    // ---------- student requests ----------

    getPermanentRecord: async () => ((await call("student", "my_permanent_record", {})) as Row[]).map((r) => ({ term: r.term, title: r.title, units: r.units ?? 0, ...(r.grade !== null ? { grade: Number(r.grade) } : {}) })),
    async getAccountActivity() {
      const { data, error } = await client("student").from("account_events").select("*").order("id", { ascending: false }).limit(50);
      if (error) fail(error, "students.sql");
      const mine = sessionStorage.getItem(SIGN_IN_KEY);
      return data!.map((r) => ({ id: String(r.id), kind: r.kind, device: deviceName(r.device), at: r.at, current: String(r.id) === mine }));
    },
    async sendRequest(r) {
      await call("student", "send_request", { p_kind: r.kind, p_subject: r.subjectId ? Number(r.subjectId) : null, p_title: r.title ?? null, p_reason: r.reason ?? null });
      notify();
    },
    async cancelRequest(id) {
      await call("student", "cancel_request", { p_request: Number(id) });
      notify();
    },

    // ---------- registrar ----------

    async getRequests() {
      const { data, error } = await client("registrar").from("student_requests").select("*, students(*)").eq("status", "waiting").order("id", { ascending: false }).limit(PAGE);
      if (error) fail(error, "students.sql");
      const { data: done, error: failed } = await client("registrar").from("student_requests").select("*, students(*)").neq("status", "waiting").order("id", { ascending: false }).limit(200);
      if (failed) fail(failed);
      return [...data!, ...done!].map((r) => ({ ...toRequest(r), student: toStudent(r.students) }));
    },
    async decideRequest(id, approve, note) {
      await call("registrar", "decide_request", { p_request: Number(id), p_approve: approve, p_note: note });
      notify();
    },
    async getSubjects(term) {
      const c = client("registrar");
      const [now, { data: dates }] = await Promise.all([settings("registrar"), c.from("semesters").select("*")]);
      const classes = classSemester(now.semester, dates?.find((r) => r.name === now.semester)?.classes_start, today());
      const semester = term ?? classes;
      const { error } = await c.from("subjects").select("id").limit(1);
      if (error) fail(error, "students.sql");
      const [subjects, taken, students] = await Promise.all([
        rows((from, to) => c.from("subjects").select("*").eq("semester", semester).order("code").order("id").range(from, to)),
        rows((from, to) => c.from("subject_students").select("*, subjects!inner(semester)").eq("subjects.semester", semester).order("subject_id").order("student_id").range(from, to)),
        rows((from, to) => c.from("students").select("*").order("name").order("id").range(from, to)),
      ]);
      const of = new Map<number, string[]>();
      for (const r of taken) of.set(r.subject_id, [...(of.get(r.subject_id) ?? []), r.student_id]);
      return { semester, semesters: [...new Set([classes, now.semester])], subjects: subjects.map((r) => ({ ...toSubject(r), students: of.get(r.id) ?? [] })), students: students.map(toStudent) };
    },
    async saveSubject(given) {
      const s = cleanSubject(given);
      const id = await call("registrar", "save_subject", { p_id: s.id ? Number(s.id) : null, p_semester: s.semester, p_code: s.code, p_title: s.title, p_units: s.units, p_schedule: s.schedule, p_room: s.room, p_course: s.course });
      notify();
      return String(id);
    },
    async deleteSubject(id) {
      await call("registrar", "delete_subject", { p_id: Number(id) });
      notify();
    },
    async changeSubjectStudents(id, add, remove) {
      await call("registrar", "change_subject_students", { p_subject: Number(id), p_add: add, p_remove: remove });
      notify();
    },

    // ---------- MIS ----------

    getSettings: () => settings("mis"),
    getMisStudents: async (term) => (await rows((from, to) => client("mis").rpc("mis_students", { p_semester: term ?? null }).order("name").order("id").range(from, to))).map(toMisStudent),
    async getMisStudent(id) {
      const { data, error } = await client("mis").rpc("mis_students", { p_semester: null }).eq("id", id);
      if (error) fail(error);
      return data?.length ? toMisStudent(data[0]) : null;
    },
    getStaff: async () => ((await call("mis", "mis_staff", {})) as Row[]).map((r) => ({ username: r.username, name: r.name, portal: r.portal, account: r.account, lastSignIn: r.last_sign_in ?? undefined })),
    getSemesters: async () => ((await call("mis", "mis_semesters", {})) as Row[]).map((r) => ({ ...toSemester(r), current: r.is_current, completed: Number(r.completed) })),
    getAnnouncements: async () => (await rows((from, to) => client("mis").from("announcements").select("*").order("post_on", { ascending: false }).order("id", { ascending: false }).range(from, to))).map(toAnnouncement),
    async getActivity({ day, studentId }) {
      const query = () => {
        let q = client("mis").from("activity_log").select("*");
        if (studentId) q = q.eq("student_id", studentId);
        if (day) {
          const start = new Date(`${day}T00:00:00+08:00`);
          q = q.gte("at", start.toISOString()).lt("at", new Date(start.getTime() + 86_400_000).toISOString());
        }
        return q.order("at", { ascending: false }).order("id", { ascending: false });
      };
      let list: Row[];
      if (day) list = await rows((from, to) => query().range(from, to));
      else {
        const { data, error } = await query().limit(200);
        if (error) fail(error);
        list = data!;
      }
      return list.map((r) => ({ id: String(r.id), at: r.at, who: r.who, portal: r.portal, kind: r.kind, what: r.what, studentId: r.student_id ?? undefined }));
    },

    /** In small groups, because making each password takes the database a moment. */
    async addStudents(list, onProgress) {
      const logins: NewLogin[] = [];
      try {
        for (let i = 0; i < list.length; i += 20) {
          const added = (await call("mis", "mis_add_students", { p_students: list.slice(i, i + 20).map((s) => ({ id: s.id, ...studentInput(s) })) })) as Row[];
          logins.push(...added.map((r) => ({ username: r.student_id, password: r.temporary_password })));
          onProgress?.(logins.length);
        }
      } catch (e) {
        if (!logins.length) throw e;
        // Keep the passwords already made. The rest can be imported again.
        throw Object.assign(new ServiceError(`${(e as Error).message} ${logins.length} of ${list.length} students were added before this.`), { logins });
      } finally {
        if (logins.length) notify();
      }
      return logins;
    },
    async editStudent(s) {
      const i = studentInput(s);
      await mis("mis_edit_student", { p_id: s.id, p_name: i.name, p_program: i.program, p_course: i.course, p_year: i.year, p_section: i.section, p_email: i.email, p_phone: i.phone });
    },
    addStaff: async (username, name, portal) => ({ username: username.trim().toLowerCase(), password: await mis("mis_add_staff", { p_username: username, p_name: name, p_portal: portal }) }),
    async editStaff(username, name) { await mis("mis_edit_staff", { p_username: username, p_name: name }); },
    resetPassword: async (username) => ({ username, password: await mis("mis_reset_password", { p_username: username }) }),
    async setDisabled(username, disabled) { await mis("mis_set_disabled", { p_username: username, p_disabled: disabled }); },
    async saveDates(d) { await mis("mis_save_dates", { p_opens: d.opens || null, p_closes: d.closes || null, p_classes: d.classesStart || null }); },
    async addSemester(s) { await mis("mis_add_semester", { p_name: s.name, p_opens: s.opens || null, p_closes: s.closes || null, p_classes: s.classesStart || null }); },
    async setMaxUnits(units) { await mis("mis_set_max_units", { p_units: Number.isInteger(units) ? units : null }); },
    async setService(service, open) { await mis("mis_set_service", { p_service: service, p_open: open }); },
    async saveAnnouncement(a) { await mis("mis_save_announcement", { p_id: a.id ? Number(a.id) : null, p_title: a.title, p_body: a.body, p_sender: a.sender, p_course: a.course, p_post_on: a.postOn || null }); },
    async deleteAnnouncement(id) { await mis("mis_delete_announcement", { p_id: Number(id) }); },
  };
}
