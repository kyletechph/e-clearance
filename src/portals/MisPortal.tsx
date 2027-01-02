import { CalendarDays, ChevronLeft, ChevronRight, CircleArrowRight, CircleCheck, CircleX, ClipboardCheck, Copy, Download, History, KeyRound, LayoutDashboard, Lock, LogOut, Megaphone, Menu, Plus, Settings, ShieldCheck, Upload, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { CSV_COLUMNS, SEMESTER_NAME, readStudentList, toCsv, today, type ImportRow } from "../data/checks";
import {
  addSemester, addStaff, addStudents, deleteAnnouncement, editStaff, editStudent, getActivity, getAnnouncements, getMisStudent, getMisStudents, getSemesters, getSettings, getStaff,
  resetPassword, saveAnnouncement, saveDates, setDisabled, setMaxUnits, setService,
} from "../data/clearanceService";
import { PLACES, PORTAL_NAMES, joinNames } from "../data/offices";
import { clearedCount, isComplete } from "../data/rules";
import { OFFICES, type AccountState, type ActivityKind, type Announcement, type MisStudent, type NewLogin, type OfficeId, type PortalId, type SemesterRow, type Session, type StaffAccount, type StepStatus, type Student } from "../data/types";
import { countOf, dateTime, dayMonth, fullDate } from "../shared/format";
import { useAction, useData } from "../shared/hooks";
import { PageTitle, PrintButton, SearchBox, Table, matches } from "../shared/list";
import { goTo, pageLink, usePage } from "../shared/route";
import { AppearanceButton, ChangePasswordButton, ClearedOf, Confirm, Dialog, Loading, Logo, Notice, Photo, Portal, StatusTag, Steps } from "../shared/ui";
import { AnnouncementItem } from "./StudentPortal";

const MENU: [string, string, LucideIcon][] = [
  ["overview", "Overview", LayoutDashboard], ["students", "Students", Users], ["staff", "Staff accounts", ShieldCheck], ["clearance", "Clearance", ClipboardCheck],
  ["semesters", "Semesters", CalendarDays], ["announcements", "Announcements", Megaphone], ["services", "Portal services", Settings], ["activity", "Activity log", History],
];
const PARENT: Record<string, string> = { student: "students", "add-student": "students", import: "students", "add-staff": "staff", announcement: "announcements" };

export function MisPortal() {
  const [page = "overview", id] = usePage();
  const [menu, setMenu] = useState(false);
  useEffect(() => { scrollTo(0, 0); setMenu(false); }, [page, id]);
  const at = MENU.some(([to]) => to === page) ? page : PARENT[page] ?? "overview";
  return (
    <Portal portal="mis">
      {(session, leave) => (
        <div className="mis">
          <aside className="mis-side"><SideContent at={at} session={session} leave={leave} /></aside>
          <header className="mis-top"><button type="button" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={24} aria-hidden /></button><strong>MIS Admin</strong></header>
          {menu && <Dialog title="Menu" className="side-menu mis-menu" onClose={() => setMenu(false)}><div className="mis-side"><button type="button" className="close" aria-label="Close menu" onClick={() => setMenu(false)}><CircleX size={26} aria-hidden /></button><SideContent at={at} session={session} leave={leave} onGo={() => setMenu(false)} /></div></Dialog>}
          <main className="mis-page" key={`${page}/${id ?? ""}`}><Page page={page} id={id} me={session.username} /></main>
        </div>
      )}
    </Portal>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

function SideContent({ at, session, leave, onGo }: { at: string; session: Session; leave: () => void; onGo?: () => void }) {
  return <>
    <div className="mis-brand"><Logo /><p><span>NwSSU Portal</span><strong>MIS Admin</strong></p></div>
    <nav aria-label="Main">{MENU.map(([to, label, Icon]) => <a key={to} href={pageLink(to)} aria-current={at === to ? "page" : undefined} onClick={onGo}><Icon size={22} aria-hidden />{label}</a>)}</nav>
    <div className="mis-me">
      <p><span className="initials" aria-hidden>{initials(session.name)}</span><span><strong>{session.name}</strong>MIS Office</span></p>
      <AppearanceButton className="side-button" />
      <ChangePasswordButton portal="mis" className="side-button" />
      <button type="button" className="side-button" onClick={leave}><LogOut size={20} aria-hidden />Sign out</button>
    </div>
  </>;
}

function Page({ page, id, me }: { page: string; id?: string; me: string }) {
  switch (page) {
    case "students": return <Students filter={id} />;
    case "student": return <StudentAccount id={id ?? ""} />;
    case "add-student": return <AddStudent />;
    case "import": return <ImportStudents />;
    case "staff": return <Staff me={me} />;
    case "add-staff": return <AddStaff />;
    case "clearance": return <Monitor semester={id} />;
    case "semesters": return <Semesters />;
    case "announcements": return <Announcements />;
    case "announcement": return <EditAnnouncement id={id === "new" ? undefined : id} />;
    case "services": return <Services />;
    case "activity": return <ActivityLog studentId={id} />;
    default: return <Overview />;
  }
}

// ---------- pieces ----------

const Failed = ({ message }: { message: string }) => <Notice kind="hold" title={message} />;
const Alert = ({ message }: { message: string }) => <div role="alert">{message && <Failed message={message} />}</div>;

const ACCOUNT: Record<AccountState, { label: string; kind: string; Icon: LucideIcon }> = {
  active: { label: "Active", kind: "cleared", Icon: CircleCheck },
  new: { label: "Not activated", kind: "next", Icon: CircleArrowRight },
  disabled: { label: "Disabled", kind: "locked", Icon: Lock },
  none: { label: "No login yet", kind: "next", Icon: CircleArrowRight },
};
const Account = ({ state }: { state: AccountState }) => {
  const { label, kind, Icon } = ACCOUNT[state];
  return <span className={`state ${kind}`}><Icon size={20} aria-hidden />{label}</span>;
};
const Person = ({ name }: { name: string }) => <span className="person"><span className="initials" aria-hidden>{initials(name)}</span><strong>{name}</strong></span>;
const Select = ({ label, value, onChange, options }: { label: string; value: string; onChange: (s: string) => void; options: [string, string][] }) =>
  <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>;

/** One status for the whole clearance. */
const overall = (s: MisStudent): StepStatus => (isComplete(s.steps) ? "cleared" : s.steps.some((x) => x.status === "hold") ? "hold" : "next");
const courses = (list: MisStudent[]): [string, string][] => [...new Set(list.map((s) => s.student.course))].sort().map((c) => [c, c]);
const classOf = (s: Student) => `${s.course} ${s.year}-${s.section}`;

const PER_PAGE = 25;
function usePages<T>(list: T[], key: string) {
  const [at, setAt] = useState({ key, page: 0 });
  const last = Math.max(0, Math.ceil(list.length / PER_PAGE) - 1);
  const page = at.key === key ? Math.min(at.page, last) : 0;
  const go = (n: number) => { setAt({ key, page: n }); scrollTo(0, 0); };
  const from = page * PER_PAGE;
  // Printing takes the whole list, not only the page on screen.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true)), after = () => setPrinting(false);
    addEventListener("beforeprint", before);
    addEventListener("afterprint", after);
    return () => { removeEventListener("beforeprint", before); removeEventListener("afterprint", after); };
  }, []);
  const footer = list.length > 0 && !printing && (
    <div className="pages"><p className="muted" role="status">Showing {from + 1} to {Math.min(from + PER_PAGE, list.length)} of {list.length.toLocaleString("en-US")}</p>
      {last > 0 && <div className="buttons"><button type="button" className="btn secondary" disabled={!page} onClick={() => go(page - 1)}><ChevronLeft size={20} aria-hidden />Previous</button><button type="button" className="btn secondary" disabled={page === last} onClick={() => go(page + 1)}>Next<ChevronRight size={20} aria-hidden /></button></div>}
    </div>
  );
  return { shown: printing ? list : list.slice(from, from + PER_PAGE), footer };
}

function download(name: string, rows: string[][]) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The only time a temporary password is shown. */
function NewPassword({ login, name, children }: { login: NewLogin; name: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return <>
    <h2>Temporary password for {name}</h2>
    <p>Give this to {name} in person. It is shown only once, and they must choose their own password when they sign in.</p>
    <dl className="new-password"><div><dt>Username</dt><dd>{login.username}</dd></div><div><dt>Temporary password</dt><dd>{login.password}</dd></div></dl>
    <div className="buttons">
      <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(login.password).then(() => setCopied(true)); }}><Copy size={20} aria-hidden />{copied ? "Copied" : "Copy password"}</button>
      {children}
    </div>
  </>;
}

function ResetDialog({ username, name, onClose }: { username: string; name: string; onClose: () => void }) {
  const [login, setLogin] = useState<NewLogin>();
  if (login) return <Dialog title="Temporary password" onClose={onClose}><NewPassword login={login} name={name}><button type="button" className="btn secondary" onClick={onClose}>Done</button></NewPassword></Dialog>;
  return <Confirm title={`Reset password for ${name}?`} action="Reset password" onYes={async () => setLogin(await resetPassword(username))} onClose={onClose}>The current password stops working now. You will get a temporary password to give to them.</Confirm>;
}

const DisableDialog = ({ username, name, disabled, onClose }: { username: string; name: string; disabled: boolean; onClose: () => void }) => disabled
  ? <Confirm title={`Enable the account of ${name}?`} action="Enable account" onYes={() => setDisabled(username, false).then(onClose)} onClose={onClose}>They can sign in again with their password.</Confirm>
  : <Confirm title={`Disable the account of ${name}?`} action="Disable account" danger onYes={() => setDisabled(username, true).then(onClose)} onClose={onClose}>They are signed out and cannot sign in. Their records stay saved.</Confirm>;

// ---------- overview ----------

function Overview() {
  const { data, error } = useData(async () => {
    const [students, staff, semesters, settings] = await Promise.all([getMisStudents(), getStaff(), getSemesters(), getSettings()]);
    return { students, staff, settings, semester: semesters.find((s) => s.current) };
  }, "overview");
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const { students, staff, settings, semester } = data;
  const done = students.filter((s) => isComplete(s.steps)).length;
  const count = (o: OfficeId, status: StepStatus) => students.filter((s) => s.steps.find((x) => x.office === o)!.status === status).length;
  const unused = students.filter((s) => s.account === "new" || s.account === "none").length;
  const staffUnused = staff.filter((s) => s.account === "new").length;
  const days = semester ? Math.round((Date.parse(semester.closes) - Date.parse(today())) / 86_400_000) : 0;
  const share = (n: number) => `${students.length ? (n / students.length) * 100 : 0}%`;
  const todo: [LucideIcon, string, string, string][] = [];
  if (!settings.clearanceOpen) todo.push([Lock, "Clearance is closed, so offices cannot clear anyone", "Open semesters", "semesters"]);
  if (settings.clearanceOpen && days < 0) todo.push([CalendarDays, "The closing date has passed, but clearance is still open", "Open semesters", "semesters"]);
  if (unused) todo.push([Users, `${countOf(unused, "student has", "students have")} not signed in yet`, "View students", "students/new"]);
  if (staffUnused) todo.push([KeyRound, `${countOf(staffUnused, "staff account is", "staff accounts are")} not activated`, "View staff", "staff"]);
  return <>
    <PageTitle title={`${done.toLocaleString("en-US")} of ${countOf(students.length, "student is", "students are")} cleared`}
      text={`${settings.semester}. ${!settings.clearanceOpen ? "Clearance is closed." : !semester ? "" : days < 0 ? `The closing date was ${fullDate(semester.closes)}.` : `Clearance closes on ${dayMonth(semester.closes)}, ${days ? `in ${countOf(days, "day")}` : "today"}.`}`} />
    <section className="panel overview"><h2>Clearance by office</h2>
      <Table columns={["Office", "Share of all students", "Cleared", "On hold", "Waiting"]} empty="" rows={OFFICES.map((o) => ({ key: o, cells: [
        <strong>{PORTAL_NAMES[o]}</strong>, <span className="share" aria-hidden><i className="cleared" style={{ width: share(count(o, "cleared")) }} /><i className="hold" style={{ width: share(count(o, "hold")) }} /></span>,
        <span className="green">{count(o, "cleared").toLocaleString("en-US")}</span>, <span className="hold-text">{count(o, "hold").toLocaleString("en-US")}</span>, count(o, "next").toLocaleString("en-US"),
      ] }))} />
      <p className="muted">Waiting means the student can go to that office now.</p>
    </section>
    <section className="panel"><h2>Needs your attention</h2>
      {todo.length ? <ul className="todo">{todo.map(([Icon, text, link, to]) => <li key={text}><Icon size={22} aria-hidden /><span>{text}</span><a className="link" href={pageLink(to)}>{link}</a></li>)}</ul> : <p className="muted">Nothing right now.</p>}
    </section>
  </>;
}

// ---------- students ----------

function Students({ filter = "all" }: { filter?: string }) {
  const { data, error } = useData(() => getMisStudents(), "students");
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [state, setState] = useState(filter);
  const list = (data ?? []).filter((s) => matches(s.student, query) && (!course || s.student.course === course)
    && (state === "all" || overall(s) === state || s.account === state || (state === "new" && s.account === "none")));
  const { shown, footer } = usePages(list, `${query}|${course}|${state}`);
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  return <>
    <PageTitle title="Students" text={countOf(data.length, "student")}>
      <div className="buttons"><a className="btn secondary" href={pageLink("import")}><Upload size={20} aria-hidden />Import list</a><a className="btn" href={pageLink("add-student")}><Plus size={20} aria-hidden />Add student</a></div>
    </PageTitle>
    <div className="toolbar"><SearchBox label="Search name or student ID" value={query} onChange={setQuery} />
      <Select label="Program" value={course} onChange={setCourse} options={[["", "All programs"], ...courses(data)]} />
      <Select label="Status" value={state} onChange={setState} options={[["all", "Any status"], ["cleared", "Clearance complete"], ["hold", "On hold"], ["next", "Not complete"], ["new", "Not activated"], ["disabled", "Disabled"]]} />
    </div>
    <Table columns={["Student", "Student ID", "Program", "Clearance", "Account", ""]} empty={data.length ? "No students match" : "No students yet"}
      onClear={data.length ? () => { setQuery(""); setCourse(""); setState("all"); } : undefined}
      rows={shown.map((s) => ({ key: s.student.id, cells: [
        <Person name={s.student.name} />, <span className="nowrap">{s.student.id}</span>, classOf(s.student), <StatusTag status={overall(s)} />, <Account state={s.account} />,
        <a className="link" href={pageLink(`student/${s.student.id}`)} aria-label={`Open ${s.student.name}`}>Open</a>,
      ] }))} />
    {footer}
  </>;
}

function StudentAccount({ id }: { id: string }) {
  const { data, error } = useData(() => getMisStudent(id), id);
  const [dialog, setDialog] = useState<"reset" | "edit" | "disable" | null>(null);
  const back = <a className="btn secondary" href={pageLink("students")}>Back to students</a>;
  if (error || data === null) return <><Failed message={error ?? `No student found for ${id}`} /><p>{back}</p></>;
  if (!data) return <Loading />;
  const { student, steps, account, lastSignIn } = data;
  const close = () => setDialog(null);
  return <>
    <PageTitle title={student.name} text={student.id}>{back}</PageTitle>
    <section className="panel account-card">
      <Photo student={student} size={120} />
      <div><h2>{student.program}, {student.year}-{student.section}</h2><p>{student.email || "No email"}</p><p>{student.phone || "No mobile number"}</p><Account state={account} /></div>
      <div className="stack">
        <button type="button" className="btn" onClick={() => setDialog("reset")}><KeyRound size={20} aria-hidden />{account === "none" ? "Create login" : "Reset password"}</button>
        <button type="button" className="btn secondary" onClick={() => setDialog("edit")}>Edit details</button>
        {account !== "none" && <button type="button" className={`btn ${account === "disabled" ? "secondary" : "danger-outline"}`} onClick={() => setDialog("disable")}><Lock size={20} aria-hidden />{account === "disabled" ? "Enable account" : "Disable account"}</button>}
      </div>
    </section>
    <section className="panel progress"><div className="line-head"><h2>Clearance: <ClearedOf steps={steps} /></h2><span className="muted">View only. Offices clear their own step.</span></div><Steps steps={steps} layout="row" viewer /></section>
    <div className="line-head"><p className="muted">{lastSignIn ? `Last sign in: ${dateTime(lastSignIn)}` : "Has never signed in"}</p><a className="link" href={pageLink(`activity/${id}`)}>View this student’s activity</a></div>
    {dialog === "reset" && <ResetDialog username={id} name={student.name} onClose={close} />}
    {dialog === "disable" && <DisableDialog username={id} name={student.name} disabled={account === "disabled"} onClose={close} />}
    {dialog === "edit" && <Dialog title="Edit details" onClose={close}><StudentForm start={student} title={`Edit ${student.name}`} action="Save details" save={async (s) => { await editStudent(s); close(); }} onCancel={close} /></Dialog>}
  </>;
}

const EMPTY: Student = { id: "", name: "", program: "", course: "", year: 1, section: "", email: "", phone: "" };

function StudentForm({ start, title, action, save, onCancel }: { start?: Student; title?: string; action: string; save: (s: Student) => Promise<unknown>; onCancel: () => void }) {
  const [s, setS] = useState(start ?? EMPTY);
  const { busy, error, run } = useAction();
  const text = (key: "id" | "name" | "program" | "course" | "section" | "email" | "phone", label: string, help?: string) => (
    <label className="field">{label}{help && <span className="help">{help}</span>}<input value={s[key]} onChange={(e) => setS({ ...s, [key]: e.target.value })} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} autoComplete="off" /></label>
  );
  return (
    <form noValidate className="form" onSubmit={(e) => { e.preventDefault(); void run(() => save(s)); }}>
      {title && <h2>{title}</h2>}
      <div className="two">{!start && text("id", "Student ID", "Like 2026-0000-1")}{text("name", "Full name", start ? undefined : "First name, then last name")}</div>
      <div className="two">{text("program", "Program", "Like BS Information Technology")}{text("course", "Short program name", "Like BSIT")}</div>
      <div className="two"><label className="field">Year level<select value={s.year} onChange={(e) => setS({ ...s, year: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label>{text("section", "Section")}</div>
      <div className="two">{text("email", "Email (optional)")}{text("phone", "Mobile number (optional)")}</div>
      <Alert message={error} />
      <div className="buttons"><button className="btn" disabled={busy}>{action}</button><button type="button" className="btn secondary" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function AddStudent() {
  const [added, setAdded] = useState<{ login: NewLogin; name: string }>();
  if (added) return <><h1>Student added</h1><section className="panel form"><NewPassword login={added.login} name={added.name}>
    <button type="button" className="btn secondary" onClick={() => setAdded(undefined)}>Add another student</button><a className="btn secondary" href={pageLink(`student/${added.login.username}`)}>Open student</a></NewPassword></section></>;
  return <><h1>Add student</h1><section className="panel"><StudentForm action="Add student" onCancel={() => goTo("students")} save={async (s) => { const [login] = await addStudents([s]); setAdded({ login, name: s.name.trim() }); }} /></section></>;
}

function ImportStudents() {
  const [file, setFile] = useState<{ name: string; rows: ImportRow[] }>();
  const [progress, setProgress] = useState(0);
  const [logins, setLogins] = useState<NewLogin[]>();
  const { busy, error, setError, run } = useAction();
  const bad = file?.rows.filter((r) => r.problem) ?? [], good = file?.rows.filter((r) => !r.problem) ?? [];
  const choose = (f?: File) => f && void run(async () => {
    setFile(undefined);
    const taken = new Map((await getMisStudents()).map((s) => [s.student.id, s.student.name]));
    setFile({ name: f.name, rows: readStudentList(await f.text(), taken) });
  });
  const start = async () => {
    setProgress(0);
    let made: NewLogin[] | undefined;
    await run(async () => {
      try { made = await addStudents(good.map((r) => r.student), setProgress); }
      catch (e) { made = (e as { logins?: NewLogin[] }).logins; throw e; }
    });
    if (made) setLogins(made);
  };
  // Leaving now would lose passwords that are shown only once.
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!busy && (!logins || saved)) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [busy, logins, saved]);

  if (logins) {
    const names = new Map(good.map((r) => [r.student.id, r.student.name]));
    return <><h1>{countOf(logins.length, "student")} added</h1><section className="panel form">
      <Alert message={error} />
      <Notice kind="next" title="Download the passwords now">They are shown only once. Give each student their own, then delete the file.</Notice>
      <div className="buttons"><button type="button" className="btn" onClick={() => { download("student-passwords.csv", [["Student ID", "Name", "Temporary password"], ...logins.map((l) => [l.username, names.get(l.username) ?? "", l.password])]); setSaved(true); }}><Download size={20} aria-hidden />Download passwords</button>
        <button type="button" className="btn secondary" disabled={!saved} onClick={() => goTo("students")}>Back to students</button></div>
    </section></>;
  }
  const picker = (label: string, kind: string) => <label className={`btn ${kind} file`}><Upload size={20} aria-hidden />{label}<input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} /></label>;
  if (!file) return <>
    <PageTitle title="Import students" text="Step 1 of 2: choose your student list"><a className="btn secondary" href={pageLink("students")}>Cancel</a></PageTitle>
    <section className="panel form"><p>Use a CSV file with these columns: {joinNames([...CSV_COLUMNS])}. In Excel or Google Sheets, save or download your list as CSV.</p>
      <Alert message={error} />
      <div className="buttons">{picker("Choose file", "")}<button type="button" className="btn secondary" onClick={() => download("students-sample.csv", [[...CSV_COLUMNS], ["2026-0000-1", "Juan Dela Cruz", "BS Information Technology", "BSIT", "1", "A", "juan@example.com", "0900 000 0000"]])}><Download size={20} aria-hidden />Download sample file</button></div>
    </section></>;
  const list = bad.length ? bad : good.slice(0, 10);
  return <>
    <PageTitle title="Import students" text="Step 2 of 2: check the list before saving">
      <div className="buttons"><button type="button" className="btn secondary" disabled={busy} onClick={() => { setFile(undefined); setError(""); }}>Cancel</button>{good.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void start()}>{busy ? `Adding ${progress} of ${good.length}…` : `Import ${countOf(good.length, "student")}`}</button>}</div>
    </PageTitle>
    <Alert message={error} />
    {bad.length ? <Notice kind="hold" title={`${bad.length} of ${countOf(file.rows.length, "row")} ${bad.length === 1 ? "has an error" : "have errors"} and will be skipped`}>Fix them in your file and choose it again{good.length ? `, or import the other ${good.length} now` : ""}.</Notice>
      : <Notice kind="cleared" title={`All ${countOf(good.length, "row")} are ready`}>{good.length > 10 ? "Here are the first 10." : "Check the names, then import."}</Notice>}
    <Table columns={["Row", "Student", "Student ID", "Program", bad.length ? "What to fix" : "Email"]} empty="" rows={list.map(({ row, student: s, problem }) => ({ key: String(row), cells: [
      row, <strong>{s.name || "(empty)"}</strong>, s.id || "(empty)", s.course ? `${s.course} ${Number.isNaN(s.year) ? "?" : s.year}-${s.section || "?"}` : "(empty)", problem ? <strong className="hold-text">{problem}</strong> : s.email || "None"] }))} />
    <p className="muted">File: {file.name}</p>{picker("Choose another file", "secondary")}
  </>;
}

// ---------- staff ----------

const CAN_DO = (p: PortalId) => (p === "registrar" ? "View clearance only" : p === "mis" ? "Manage the portal" : `Clear ${PORTAL_NAMES[p]} step`);
const ROLES: [string, string][] = [...OFFICES, "registrar", "mis"].map((p) => [p, p === "mis" ? "MIS" : PORTAL_NAMES[p as PortalId]]);
const roleName = (p: PortalId) => (p === "mis" ? "MIS" : PORTAL_NAMES[p]);

function Staff({ me }: { me: string }) {
  const { data, error } = useData(getStaff, "staff");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [editing, setEditing] = useState<string>();
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const order = ROLES.map(([p]) => p);
  const list = data.filter((s) => `${s.name} ${s.username}`.toLowerCase().includes(query.trim().toLowerCase()) && (!role || s.portal === role)).sort((a, b) => order.indexOf(a.portal) - order.indexOf(b.portal) || a.name.localeCompare(b.name));
  const open = data.find((s) => s.username === editing);
  return <>
    <PageTitle title="Staff accounts" text="Each account can use only what its role allows."><a className="btn" href={pageLink("add-staff")}><Plus size={20} aria-hidden />Add staff</a></PageTitle>
    <div className="toolbar"><SearchBox label="Search name or username" value={query} onChange={setQuery} /><Select label="Role" value={role} onChange={setRole} options={[["", "All roles"], ...ROLES]} /></div>
    <Table columns={["Name", "Username", "Role", "Can do", "Account", ""]} empty="No accounts match" onClear={() => { setQuery(""); setRole(""); }}
      rows={list.map((s) => ({ key: s.username, cells: [<Person name={s.name} />, s.username, roleName(s.portal), s.account === "disabled" ? "Nothing, disabled" : CAN_DO(s.portal), <Account state={s.account} />,
        <button type="button" className="link" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s.username)}>Edit</button>] }))} />
    {open && <EditStaff key={open.username} staff={open} mine={open.username === me} onClose={() => setEditing(undefined)} />}
  </>;
}

function EditStaff({ staff, mine, onClose }: { staff: StaffAccount; mine: boolean; onClose: () => void }) {
  const [name, setName] = useState(staff.name);
  const [step, setStep] = useState<"reset" | "disable">();
  const { busy, error, run } = useAction();
  if (step === "reset") return <ResetDialog username={staff.username} name={staff.name} onClose={onClose} />;
  if (step === "disable") return <DisableDialog username={staff.username} name={staff.name} disabled={staff.account === "disabled"} onClose={onClose} />;
  return (
    <Dialog title={`Edit ${staff.name}`} onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void run(() => editStaff(staff.username, name).then(onClose)); }}>
        <div><h2>{staff.name}</h2><p className="muted">{roleName(staff.portal)}, username {staff.username}. {staff.lastSignIn ? `Last sign in: ${dateTime(staff.lastSignIn)}` : "Has never signed in."}</p></div>
        <label className="field">Full name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <Alert message={error} />
        <div className="buttons"><button className="btn" disabled={busy}>Save name</button><button type="button" className="btn secondary" onClick={onClose}>Cancel</button></div>
      </form>
      {mine ? <p className="muted">This is your account. Use Change password in the menu.</p> : <div className="buttons line-above">
        <button type="button" className="btn secondary" onClick={() => setStep("reset")}><KeyRound size={20} aria-hidden />Reset password</button>
        <button type="button" className={`btn ${staff.account === "disabled" ? "secondary" : "danger-outline"}`} onClick={() => setStep("disable")}><Lock size={20} aria-hidden />{staff.account === "disabled" ? "Enable account" : "Disable account"}</button>
      </div>}
    </Dialog>
  );
}

function AddStaff() {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"office" | "registrar" | "mis">("office");
  const [office, setOffice] = useState<OfficeId>("cashier");
  const [login, setLogin] = useState<NewLogin>();
  const { busy, error, run } = useAction();
  if (login) return <><h1>Staff account added</h1><section className="panel form"><NewPassword login={login} name={name.trim()}><a className="btn secondary" href={pageLink("staff")}>Back to staff</a></NewPassword></section></>;
  const choice = (value: typeof role, title: string, text: string) => <label className="choice"><input type="radio" name="role" checked={role === value} onChange={() => setRole(value)} /><span><strong>{title}</strong><span>{text}</span></span></label>;
  return <><h1>Add staff account</h1>
    <form noValidate className="panel form" onSubmit={(e) => { e.preventDefault(); void run(async () => setLogin(await addStaff(username, name, role === "office" ? office : role))); }}>
      <div className="two"><label className="field">Full name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
        <label className="field">Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="off" /></label></div>
      <fieldset><legend>Role</legend>
        {choice("office", "Clearance office", "Can clear or hold students for one office only")}
        {choice("registrar", "Registrar", "Can scan and view clearance. Cannot clear anyone")}
        {choice("mis", "MIS", "Can manage students, staff and portal settings. Cannot clear anyone")}
      </fieldset>
      {role === "office" && <label className="field">Office<select value={office} onChange={(e) => setOffice(e.target.value as OfficeId)}>{OFFICES.map((o) => <option key={o} value={o}>{PORTAL_NAMES[o]}</option>)}</select></label>}
      <Alert message={error} />
      <div className="buttons"><button className="btn" disabled={busy}>Create account</button><a className="btn secondary" href={pageLink("staff")}>Cancel</a></div>
      <p className="muted">You will get a temporary password to give to them.</p>
    </form></>;
}

// ---------- clearance monitor ----------

function where(s: MisStudent) {
  if (isComplete(s.steps)) return "Can enroll";
  const holds = s.steps.filter((x) => x.status === "hold");
  if (holds.length) return holds.map((h) => `${PORTAL_NAMES[h.office]}: ${h.reason}`).join(". ");
  return `Go to ${s.steps.filter((x) => x.status === "next").map((x) => PLACES[x.office]).join(" or ")}`;
}

function Monitor({ semester }: { semester?: string }) {
  const { data, error } = useData(async () => ({ list: await getMisStudents(semester), term: semester ?? (await getSettings()).semester }), semester ?? "now");
  const [query, setQuery] = useState("");
  const [at, setAt] = useState("");
  const [course, setCourse] = useState("");
  const list = (data?.list ?? []).filter((s) => {
    if (!matches(s.student, query) || (course && s.student.course !== course)) return false;
    return !at || (at === "done" ? isComplete(s.steps) : at === "hold" ? overall(s) === "hold" : ["next", "hold"].includes(s.steps.find((x) => x.office === at)!.status));
  });
  const { shown, footer } = usePages(list, `${query}|${at}|${course}`);
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  return <>
    <PageTitle title="Clearance" text={`${data.term}. View only. Offices clear their own step.`}><PrintButton /></PageTitle>
    <div className="toolbar"><SearchBox label="Search name or student ID" value={query} onChange={setQuery} />
      <Select label="Where the student is" value={at} onChange={setAt} options={[["", "All students"], ...OFFICES.map((o): [string, string] => [o, `Waiting at ${PORTAL_NAMES[o]}`]), ["hold", "On hold"], ["done", "Can enroll"]]} />
      <Select label="Program" value={course} onChange={setCourse} options={[["", "All programs"], ...courses(data.list)]} /></div>
    <Table columns={["Student", "Student ID", "Progress", "Status", "Where the student is"]} empty="No students match" onClear={() => { setQuery(""); setAt(""); setCourse(""); }}
      rows={shown.map((s) => ({ key: s.student.id, cells: [<Person name={s.student.name} />, <span className="nowrap">{s.student.id}</span>, `${clearedCount(s.steps)} of 5`, <StatusTag status={overall(s)} />, where(s)] }))} />
    {footer}
  </>;
}

// ---------- semesters ----------

type Dates = Omit<SemesterRow, "name" | "current" | "completed">;
const DateFields = ({ value, onChange }: { value: Dates; onChange: (d: Dates) => void }) => (
  <div className="three">{([["opens", "Clearance opens"], ["closes", "Clearance closes"], ["classesStart", "Classes start"]] as const).map(([k, label]) =>
    <label className="field" key={k}>{label}<input type="date" value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} /></label>)}</div>
);

function Semesters() {
  const { data, error } = useData(async () => ({ list: await getSemesters(), open: (await getSettings()).clearanceOpen }), "semesters");
  const [adding, setAdding] = useState(false);
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const current = data.list.find((s) => s.current), past = data.list.filter((s) => !s.current);
  return <>
    <PageTitle title="Semesters" text="Each clearance belongs to one semester."><button type="button" className="btn" onClick={() => setAdding(true)}><Plus size={20} aria-hidden />Start new semester</button></PageTitle>
    {current && <CurrentSemester key={`${current.name}${current.opens}${current.closes}${current.classesStart}`} semester={current} open={data.open} />}
    {past.length > 0 && <Table columns={["Semester", "Clearance dates", "Completed", ""]} empty="" rows={past.map((s) => ({ key: s.name, cells: [<strong>{s.name}</strong>, `${fullDate(s.opens)} to ${fullDate(s.closes)}`, countOf(s.completed, "student"), <a className="link" href={pageLink(`clearance/${encodeURIComponent(s.name)}`)} aria-label={`View list of ${s.name}`}>View list</a>] }))} />}
    {adding && <NewSemester onClose={() => setAdding(false)} />}
  </>;
}

function CurrentSemester({ semester, open }: { semester: SemesterRow; open: boolean }) {
  const [dates, setDates] = useState<Dates>(semester);
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <form noValidate className="panel form" onSubmit={(e) => { e.preventDefault(); void run(() => saveDates(dates)); }}>
      <div className="line-head"><h2>{semester.name}</h2><span className={`state ${open ? "cleared" : "locked"}`}>{open ? <CircleCheck size={20} aria-hidden /> : <Lock size={20} aria-hidden />}{open ? "Current, clearance is open" : "Current, clearance is closed"}</span></div>
      <DateFields value={dates} onChange={setDates} />
      <p className="muted">Students see these dates in their calendar. They do not open or close clearance by themselves. Use the button below.</p>
      <div><strong>Clearance order</strong><p>Cashier and Library in any order, then SBO, CSC, Dean. The Registrar checks last.</p></div>
      <Alert message={error} />
      <div className="buttons"><button className="btn" disabled={busy}>Save dates</button>
        <button type="button" className={`btn ${open ? "danger-outline" : "secondary"}`} onClick={() => setAsking(true)}><Lock size={20} aria-hidden />{open ? "Close clearance now" : "Open clearance now"}</button></div>
      {asking && <OpenDialog open={open} onClose={() => setAsking(false)} />}
    </form>
  );
}

const OpenDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => open
  ? <Confirm title="Close clearance now?" action="Close clearance" danger onYes={() => setService("clearance", false).then(onClose)} onClose={onClose}>Offices cannot clear or hold anyone until you open it again. Nothing is deleted.</Confirm>
  : <Confirm title="Open clearance now?" action="Open clearance" onYes={() => setService("clearance", true).then(onClose)} onClose={onClose}>Offices can clear students right away.</Confirm>;

function NewSemester({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [dates, setDates] = useState<Dates>({ opens: "", closes: "", classesStart: "" });
  const [sure, setSure] = useState(false);
  const { busy, error, setError, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!SEMESTER_NAME.test(name.trim())) return setError("Write the semester like 1st Sem 2027-2028.");
    if (!sure) return setError("Tick the box to confirm.");
    void run(() => addSemester({ name: name.trim(), ...dates }).then(onClose));
  };
  return (
    <Dialog title="Start new semester" className="wide" onClose={onClose}>
      <form noValidate onSubmit={submit}><h2>Start new semester</h2>
        <label className="field">Semester<span className="help">Like 1st Sem 2027-2028</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <DateFields value={dates} onChange={setDates} />
        <label className="check"><input type="checkbox" checked={sure} onChange={(e) => { setSure(e.target.checked); setError(""); }} /><span>Every student starts again at 0 of 5. This cannot be undone. Old clearances stay saved. Unpaid fees, unreturned books and other open records carry over.</span></label>
        <Alert message={error} />
        <div className="buttons"><button className="btn" disabled={busy}>Start semester</button><button type="button" className="btn secondary" onClick={onClose}>Cancel</button></div>
        <p className="muted">Clearance starts closed. Open it when the offices are ready.</p>
      </form>
    </Dialog>
  );
}

// ---------- announcements ----------

const SENDERS = ["MIS Office", "Registrar", "Cashier", "University Library", "SBO", "CSC", "Dean’s Office"];

function Announcements() {
  const { data, error } = useData(getAnnouncements, "announcements");
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  return <>
    <PageTitle title="Announcements" text="Students see these on their Home page."><a className="btn" href={pageLink("announcement/new")}><Plus size={20} aria-hidden />New announcement</a></PageTitle>
    <Table columns={["Title", "From", "Shown to", "Date", "State", ""]} empty="No announcements yet" rows={data.map((a) => {
      const posted = a.postOn <= today();
      return { key: a.id, cells: [<strong>{a.title}</strong>, a.sender, a.course ?? "All students", dayMonth(a.postOn), <span className={`state ${posted ? "cleared" : "next"}`}>{posted ? <CircleCheck size={20} aria-hidden /> : <CalendarDays size={20} aria-hidden />}{posted ? "Posted" : "Scheduled"}</span>,
        <a className="link" href={pageLink(`announcement/${a.id}`)} aria-label={`Edit ${a.title}`}>Edit</a>] };
    })} />
  </>;
}

function EditAnnouncement({ id }: { id?: string }) {
  const { data, error } = useData(async () => {
    const [list, students] = await Promise.all([getAnnouncements(), getMisStudents()]);
    return { old: list.find((a) => a.id === id), courses: courses(students) };
  }, id ?? "new");
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  if (id && !data.old) return <><Failed message="This announcement was not found." /><p><a className="btn secondary" href={pageLink("announcements")}>Back to announcements</a></p></>;
  return <AnnouncementForm key={id ?? "new"} old={data.old} courses={data.courses} />;
}

function AnnouncementForm({ old, courses: list }: { old?: Announcement; courses: [string, string][] }) {
  const [a, setA] = useState<Omit<Announcement, "id"> & { id?: string }>(old ?? { title: "", body: "", sender: SENDERS[0], course: null, postOn: today() });
  const [dialog, setDialog] = useState<"preview" | "delete">();
  const { busy, error, run } = useAction();
  const done = () => goTo("announcements");
  return <><h1>{old ? "Edit announcement" : "New announcement"}</h1>
    <form noValidate className="panel form" onSubmit={(e) => { e.preventDefault(); void run(() => saveAnnouncement(a).then(done)); }}>
      <label className="field">Title<input value={a.title} maxLength={100} onChange={(e) => setA({ ...a, title: e.target.value })} /></label>
      <label className="field">Message<textarea rows={4} maxLength={600} value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })} /></label>
      <div className="three">
        <label className="field">From<select value={a.sender} onChange={(e) => setA({ ...a, sender: e.target.value })}>{[...new Set([...SENDERS, a.sender])].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field">Show to<select value={a.course ?? ""} onChange={(e) => setA({ ...a, course: e.target.value || null })}><option value="">All students</option>{list.map(([c]) => <option key={c}>{c}</option>)}</select></label>
        <label className="field">Post on<input type="date" value={a.postOn} onChange={(e) => setA({ ...a, postOn: e.target.value })} /></label>
      </div>
      <Alert message={error} />
      <div className="buttons"><button className="btn" disabled={busy}>{old ? "Save changes" : a.postOn > today() ? "Schedule announcement" : "Post announcement"}</button>
        <button type="button" className="btn secondary" onClick={() => setDialog("preview")}>Preview</button><button type="button" className="btn secondary" onClick={done}>Cancel</button>
        {old && <button type="button" className="btn danger-outline" onClick={() => setDialog("delete")}>Delete</button>}</div>
    </form>
    {dialog === "preview" && <Dialog title="Preview" className="phone" onClose={() => setDialog(undefined)}><h2>What students see</h2><ul className="rows notes"><AnnouncementItem item={{ ...a, title: a.title || "Title", body: a.body || "Message", postOn: a.postOn || today() }} /></ul><button type="button" className="btn secondary" onClick={() => setDialog(undefined)}>Close</button></Dialog>}
    {dialog === "delete" && <Confirm title="Delete this announcement?" action="Delete" danger onYes={() => deleteAnnouncement(old!.id).then(done)} onClose={() => setDialog(undefined)}>Students will not see “{old!.title}” anymore.</Confirm>}
  </>;
}

// ---------- portal services ----------

function Services() {
  const { data, error } = useData(getSettings, "services");
  const [asking, setAsking] = useState(false);
  const { busy, error: failed, run } = useAction();
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const item = (title: string, text: string, open: boolean, change: () => void) => (
    <li><div><strong>{title}</strong><span className="muted">{text}</span></div>
      <button type="button" role="switch" aria-checked={open} aria-label={title} className="switch" disabled={busy} onClick={change}><i aria-hidden />{open ? "Open" : "Closed"}</button></li>
  );
  return <>
    <PageTitle title="Portal services" text="Choose what is open now." />
    <Alert message={failed} />
    <ul className="panel services">
      {item("E-Clearance", data.clearanceOpen ? "Offices can clear students" : "Offices cannot clear anyone. Students still see their clearance", data.clearanceOpen, () => setAsking(true))}
      {item("Grades", data.gradesOpen ? "Students can see their grades" : "Students see a lock on Grades", data.gradesOpen, () => void run(() => setService("grades", !data.gradesOpen)))}
      {item("Add or drop subjects", data.services.addDrop ? "Students can ask the Registrar to add or drop" : "Students can see their subjects but cannot ask", data.services.addDrop, () => void run(() => setService("add or drop", !data.services.addDrop)))}
      {item("Subject petition", data.services.petition ? "Students can ask to open a subject" : "Students see a lock on Subject petition", data.services.petition, () => void run(() => setService("subject petition", !data.services.petition)))}
      {item("Shift program", data.services.shift ? "Students can ask to change their program" : "Students see a lock on Shift program", data.services.shift, () => void run(() => setService("shift program", !data.services.shift)))}
      <MaxUnits key={data.maxUnits} now={data.maxUnits} />
    </ul>
    {asking && <OpenDialog open={data.clearanceOpen} onClose={() => setAsking(false)} />}
  </>;
}

function MaxUnits({ now }: { now: number }) {
  const [units, setUnits] = useState(String(now));
  const { busy, error, run } = useAction();
  return <li><div><strong>Most units in a semester</strong><span className="muted">Students cannot ask for more than this</span>{error && <span className="hold-text" role="alert">{error}</span>}</div>
    <form className="max-units" noValidate onSubmit={(e) => { e.preventDefault(); void run(() => setMaxUnits(Number(units))); }}>
      <input aria-label="Most units in a semester" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} /><button className="btn secondary" disabled={busy || units === String(now)}>Save</button></form></li>;
}

// ---------- activity log ----------

const KINDS: [ActivityKind | "", string][] = [["", "All actions"], ["cleared", "Cleared"], ["hold", "Put on hold"], ["undo", "Undone"], ["record", "Office records"], ["account", "Accounts"], ["portal", "Portal settings"]];

function ActivityLog({ studentId }: { studentId?: string }) {
  const [day, setDay] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const { data, error } = useData(() => getActivity({ day, studentId }), `${day}|${studentId ?? ""}`);
  const list = (data ?? []).filter((a) => (!kind || a.kind === kind) && `${a.who} ${a.what} ${a.studentId ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const { shown, footer } = usePages(list, `${query}|${kind}|${day}`);
  const who = (a: (typeof list)[number]) => `${a.who}, ${a.portal === "student" ? "Student" : roleName(a.portal)}`;
  return <>
    <PageTitle title="Activity log" text={`${studentId ? `Only student ${studentId}. ` : ""}${day ? fullDate(day) : "Latest 200 changes. Choose a date to see a whole day"}. Nobody can edit this.`}>
      <div className="buttons">{studentId && <a className="btn secondary" href={pageLink("activity")}>Show everyone</a>}
        <button type="button" className="btn secondary" disabled={!list.length} onClick={() => download(`activity-${day || today()}.csv`, [["Time", "Who", "What happened", "Student"], ...list.map((a) => [dateTime(a.at), who(a), a.what, a.studentId ?? ""])])}><Download size={20} aria-hidden />Export</button></div>
    </PageTitle>
    <div className="toolbar"><SearchBox label="Search person or student ID" value={query} onChange={setQuery} /><Select label="Action" value={kind} onChange={setKind} options={KINDS} />
      <input type="date" className="select" aria-label="Date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} /></div>
    {error ? <Failed message={error} /> : !data ? <Loading /> : <>
      <Table columns={["Time", "Who", "What happened", "Student"]} empty="Nothing found" onClear={() => { setQuery(""); setKind(""); setDay(""); }}
        rows={shown.map((a) => ({ key: a.id, cells: [dateTime(a.at), <strong>{who(a)}</strong>, a.what, a.studentId ? <a className="link nowrap" href={pageLink(`student/${a.studentId}`)}>{a.studentId}</a> : <span className="muted">None</span>] }))} />
      {footer}</>}
  </>;
}
