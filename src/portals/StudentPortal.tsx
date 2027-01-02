import { ArrowLeftRight, Barcode as BarcodeIcon, Calendar, ChevronLeft, ChevronRight, CircleArrowRight, CircleCheck, CircleX, ClipboardCheck, ClipboardList, FileText, History, LayoutDashboard, Lock, LogOut, Menu, OctagonAlert, Printer, Smartphone, Star, User, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { getMyPortal } from "../data/clearanceService";
import { guidance } from "../data/offices";
import { isComplete, previousSemester } from "../data/rules";
import { today } from "../data/checks";
import type { Announcement, OfficeRecord, Semester, Student } from "../data/types";
import { Barcode } from "../shared/Barcode";
import { dayMonth, peso, yearLevel } from "../shared/format";
import { useData } from "../shared/hooks";
import { pageLink, usePage } from "../shared/route";
import { canAddToHome } from "../shared/install";
import { AddToHome } from "./AddToHome";
import { AccountActivity, AddDrop, AddSubject, MyRequests, PermanentRecord, RequestForm, TermSubjects } from "./StudentRequests";
import { AppearanceButton, ChangePasswordButton, ClearedOf, Dialog, Loading, Notice, Photo, Portal, ProgressBar, Steps } from "../shared/ui";

type Data = Awaited<ReturnType<typeof getMyPortal>>;
const GUIDE_ICON = { next: CircleArrowRight, hold: OctagonAlert, complete: CircleCheck };

const TABS: [string, string, LucideIcon][] = [["home", "Home", LayoutDashboard], ["clearance", "Clearance", ClipboardCheck], ["grades", "Grades", Star], ["fees", "Fees", Wallet]];
const TITLES: Record<string, string> = { clearance: "E-Clearance", grades: "Grades", fees: "Fees", enrollment: "Enrollment", calendar: "Calendar", profile: "Profile",
  "add-drop": "Add or drop", "add-subject": "Add a subject", petition: "Subject petition", shift: "Shift program", requests: "My requests", activity: "Account activity", record: "Permanent record", install: "Add to Home Screen" };
const REVIEWED = "The Registrar reviews every request.";
/** A short line under the title. */
const leadOf = (page: string, data: Data): string | undefined => ({
  "add-drop": `${data.classSemester}. ${REVIEWED}`, "add-subject": `${data.classSemester}. ${REVIEWED}`, enrollment: "Tap a semester to see its subjects.",
  install: "Open the portal like an app, with its own icon.", petition: "Ask the school to open a subject you need.", shift: "Ask to move to another program.", record: `${data.student.name}, ${data.student.id}` } as Record<string, string>)[page];

export function StudentPortal() {
  const [page = "home", detail] = usePage();
  return <Portal portal="student">{(session, leave) => <Pages page={page} detail={detail} name={session.name} leave={leave} />}</Portal>;
}

function Pages({ page, detail, name, leave }: { page: string; detail?: string; name: string; leave: () => void }) {
  const { data, error } = useData(getMyPortal, "me");
  const [menu, setMenu] = useState(false);
  useEffect(() => { scrollTo(0, 0); setMenu(false); }, [page, detail]);
  const inMenu = page === "term" || (page in TITLES && !TABS.some(([to]) => to === page));
  return (
    <>
      <header className="student-header"><div className="inner">
        <button type="button" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={24} aria-hidden /></button>
        <strong>{page === "clearance" ? "E-Clearance" : "NwSSU Student Portal"}</strong>
        <a href={pageLink("profile")} aria-label={`Profile of ${name}`}><User size={24} aria-hidden /></a>
      </div></header>
      {error ? <main className="student-page"><Notice kind="hold" title={error} /></main> : !data ? <Loading />
        : page === "clearance" ? <Clearance data={data} /> : page === "term" && detail ? <main className="student-page"><h1>{detail}</h1><TermSubjects key={detail} data={data} term={detail} /></main>
        : !TITLES[page] ? <Home data={data} /> : (
          <main className="student-page">
            <div className="head"><h1>{TITLES[page]}</h1>{leadOf(page, data) && <p>{leadOf(page, data)}</p>}</div>
            {page === "grades" ? <Grades data={data} /> : page === "fees" ? <Fees data={data} />
              : page === "enrollment" ? <Enrollment data={data} /> : page === "calendar" ? <CalendarPage dates={data.dates} />
              : page === "add-drop" ? <AddDrop data={data} /> : page === "add-subject" ? <AddSubject data={data} />
              : page === "petition" || page === "shift" ? <RequestForm key={page} data={data} kind={page} /> : page === "requests" ? <MyRequests data={data} />
              : page === "activity" ? <AccountActivity /> : page === "install" ? <AddToHome /> : page === "record" ? <PermanentRecord data={data} /> : <Profile student={data.student} />}
          </main>
        )}
      <nav className="tab-bar" aria-label="Main"><div>
        {TABS.map(([to, label, Icon]) => <a key={to} href={pageLink(to)} aria-current={page === to ? "page" : undefined}><span><Icon size={22} aria-hidden /></span>{label}</a>)}
        <button type="button" className={inMenu ? "on" : undefined} onClick={() => setMenu(true)}><span><Menu size={22} aria-hidden /></span>Menu</button>
      </div></nav>
      {menu && <SideMenu page={page} name={name} data={data} leave={leave} onClose={() => setMenu(false)} />}
    </>
  );
}

const MENU: [string | null, [string, string, LucideIcon][]][] = [
  [null, [["home", "Home", LayoutDashboard]]],
  ["Registration", [["clearance", "E-Clearance", ClipboardCheck], ["enrollment", "Enrollment", FileText], ["add-drop", "Add or drop", ArrowLeftRight]]],
  ["My records", [["profile", "Profile", User], ["grades", "Grades", Star], ["fees", "Fees", Wallet], ["calendar", "Calendar", Calendar]]],
  ["Requests", [["petition", "Subject petition", FileText], ["shift", "Shift program", ArrowLeftRight], ["requests", "My requests", ClipboardList]]],
];
const isClosed = (to: string, data: Data) => ({ grades: !data.gradesOpen, "add-drop": !data.services.addDrop, petition: !data.services.petition, shift: !data.services.shift } as Record<string, boolean>)[to];

function SideMenu({ page, name, data, leave, onClose }: { page: string; name: string; data?: Data; leave: () => void; onClose: () => void }) {
  const { student, steps } = data ?? {};
  const waiting = data?.requests.filter((r) => r.status === "waiting").length;
  return (
    <Dialog title="Menu" className="side-menu" onClose={onClose}>
      <div className="side-head">
        {student && <Photo student={student} size={44} />}
        <p><strong>{name}</strong>{student && <span>{student.course} {student.year}-{student.section}, {student.id}</span>}</p>
        <button type="button" aria-label="Close menu" onClick={onClose}><CircleX size={26} aria-hidden /></button>
      </div>
      <nav aria-label="All pages">
        {MENU.map(([group, links]) => (
          <div key={group ?? "top"}>
            {group && <h2>{group}</h2>}
            {links.map(([to, label, Icon]) => (
              <a key={to} href={pageLink(to)} aria-current={page === to ? "page" : undefined} onClick={onClose}>
                <Icon size={22} aria-hidden />{label}{to === "clearance" && steps && <strong>{steps.filter((x) => x.status === "cleared").length} of {steps.length}</strong>}
                {to === "requests" && Boolean(waiting) && <strong>{waiting} waiting</strong>}
                {data && isClosed(to, data) && <span className="closed">Closed <Lock size={18} aria-hidden /></span>}
              </a>
            ))}
          </div>
        ))}
        <h2>Account</h2>
        <a href={pageLink("activity")} aria-current={page === "activity" ? "page" : undefined} onClick={onClose}><History size={22} aria-hidden />Account activity</a>
        {canAddToHome() && <a href={pageLink("install")} aria-current={page === "install" ? "page" : undefined} onClick={onClose}><Smartphone size={22} aria-hidden />Add to Home Screen</a>}
        <AppearanceButton size={22} />
        <button type="button" onClick={leave}><LogOut size={22} aria-hidden />Sign out</button>
      </nav>
    </Dialog>
  );
}

const Perforation = () => <div className="perforation" aria-hidden />;

function Row({ to, icon: Icon, title, fact }: { to: string; icon: LucideIcon; title: string; fact?: string }) {
  return <li><a href={pageLink(to)}><Icon size={24} aria-hidden /><strong>{title}</strong><span>{fact}</span><ChevronRight size={20} aria-hidden /></a></li>;
}

function EnrollmentStatus({ data }: { data: Data }) {
  const open = isComplete(data.steps);
  const Icon = open ? CircleArrowRight : Lock;
  return <div className="stub"><span className={`icon-box ${open ? "next" : "locked"}`}><Icon size={24} aria-hidden /></span><div><strong>{data.semester.slice(0, 7)} enrollment</strong><span>{open ? "Open. Go to the Registrar to enroll." : "Opens when your clearance is complete"}</span></div></div>;
}

const balance = (fees: OfficeRecord[]) => fees.reduce((t, r) => t + r.amount! - r.paid!, 0);

/** Also used by MIS to preview an announcement. */
export function AnnouncementItem({ item }: { item: Omit<Announcement, "id"> }) {
  const [month, day] = dayMonth(item.postOn).split(" ");
  return <li><span className="date-tile"><span className="sr-only">Posted </span>{month}<b>{day}</b></span><div><strong>{item.title}</strong><span>{item.body}</span><span>From {item.sender}</span></div></li>;
}

const gradesFact = ({ grades, gradesOpen, semester }: Data) => {
  const left = grades.filter((r) => !r.ok).length;
  return !gradesOpen ? "Closed" : !grades.length ? "None yet" : left ? `${left} incomplete` : `${previousSemester(semester).slice(0, 7)} posted`;
};

function pastSemesters({ student: { course, section, year }, semester }: Data) {
  const list: { term: string; info: string }[] = [];
  let level = year;
  for (let term = semester; ;) {
    const before = previousSemester(term);
    if (term.startsWith("1st")) level--;
    if (level < 1) break;
    list.push({ term: before, info: `${course} ${level}-${section}` });
    term = before;
  }
  return list.map((x, i) => ({ ...x, info: `${x.info}, ${i === list.length - 1 ? "new student" : "continuing"}` }));
}

function Home({ data }: { data: Data }) {
  const { student, steps } = data;
  const g = guidance(steps);
  const kind = g.kind === "complete" ? "cleared" : g.kind;
  const owed = balance(data.fees);
  const past = pastSemesters(data);
  const coming = eventsOf(data.dates).find((e) => e.date >= today());
  return (
    <main className="student-page home">
      <div className="greeting"><Photo student={student} size={52} /><div><h1>Hello, {student.name.split(" ")[0]}</h1><p>{student.course} {student.year}-{student.section}, {student.id}</p></div></div>
      <section className="slip">
        <div className="slip-part">
          <div className="line-head"><h2>E-Clearance</h2><strong className="count"><ClearedOf steps={steps} /></strong></div>
          <ProgressBar steps={steps} />
          <Notice kind={kind} title={g.kind === "next" ? `Next: ${g.title[0].toLowerCase()}${g.title.slice(1)}` : g.title}>{g.detail}</Notice>
          <a className="btn large" href={pageLink("clearance")}>{g.kind === "complete" ? "Show my barcode" : "Open E-Clearance"}</a>
        </div>
        <Perforation />
        <EnrollmentStatus data={data} />
      </section>
      <div className="home-side">
        <h2>My records</h2>
        <ul className="rows">
          <Row to="grades" icon={Star} title="Grades" fact={gradesFact(data)} />
          <Row to="fees" icon={Wallet} title="Fees" fact={!data.fees.length ? "None recorded" : owed ? `${peso(owed)} unpaid` : "No balance"} />
          <Row to="enrollment" icon={FileText} title="Enrollment" fact={past.length === 1 ? "1 past semester" : `${past.length || "No"} past semesters`} />
          <Row to="calendar" icon={Calendar} title="Calendar" fact={coming && `Next: ${dayMonth(coming.date)}`} />
        </ul>
        <h2>Announcements</h2>
        {data.announcements.length ? <ul className="rows notes">{data.announcements.map((x) => <AnnouncementItem key={x.id} item={x} />)}</ul> : <p className="muted">No announcements now.</p>}
      </div>
    </main>
  );
}

function Clearance({ data }: { data: Data }) {
  const { student, steps } = data;
  const [large, setLarge] = useState(false);
  const g = guidance(steps);
  const Icon = GUIDE_ICON[g.kind];
  return (
    <main className="student-page clearance">
      <div className={`guide ${g.kind}`} role="status"><Icon size={36} aria-hidden /><div><h1>{g.title}</h1><p>{g.detail}</p></div></div>
      <section className="sheet-card path">
        <div className="line-head"><h2><ClearedOf steps={steps} /></h2><span className="muted">{data.semester}</span></div>
        <Steps steps={steps} layout="slip" />
      </section>
      <section className="pass" aria-label="Your barcode">
        <div className="who"><Photo student={student} size={64} /><p><strong>{student.name}</strong><span>{student.course}, {yearLevel(student.year)}</span></p></div>
        <Barcode value={student.id} /><span className="student-id">{student.id}</span>
        <button type="button" className="btn large barcode-button" onClick={() => setLarge(true)}><BarcodeIcon size={26} aria-hidden />Show my barcode</button>
      </section>
      {large && <Dialog title="Your barcode" className="barcode-dialog" onClose={() => setLarge(false)}>
        <div className="who"><Photo student={student} size={52} /><p><strong>{student.name}</strong><span className="student-id">{student.id}</span></p></div>
        <Barcode value={student.id} height={180} />
        <Barcode value={student.id} vertical />
        <p className="muted">Turn up your screen brightness.</p>
        <button type="button" className="btn secondary" onClick={() => setLarge(false)}>Close</button>
      </Dialog>}
    </main>
  );
}

const Facts = ({ rows, stacked }: { rows: [string, ReactNode][]; stacked?: boolean }) => <dl className={`facts ${stacked ? "stacked" : ""}`}>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const PrintButton = ({ children }: { children: string }) => <button type="button" className="btn secondary" onClick={() => print()}><Printer size={20} aria-hidden />{children}</button>;
const Tag = ({ ok, children }: { ok: boolean; children: ReactNode }) => <span className={`tag ${ok ? "cleared" : "hold"}`}>{ok ? <CircleCheck size={16} aria-hidden /> : <OctagonAlert size={16} aria-hidden />}{children}</span>;

function Grades({ data }: { data: Data }) {
  const { grades } = data;
  const term = <p className="term">{previousSemester(data.semester)}</p>;
  if (!data.gradesOpen) return <>{term}<Notice kind="locked" title="Grades are closed now">You can see them here when MIS opens them.</Notice></>;
  if (!grades.length) return <>{term}<p className="muted">No grades are recorded for you yet.</p></>;
  const done = grades.filter((r) => r.grade !== undefined);
  const units = done.reduce((t, r) => t + r.units!, 0);
  const average = units ? done.reduce((t, r) => t + r.grade! * r.units!, 0) / units : null;
  const failed = done.some((r) => r.grade! > 3);
  const left = grades.length - done.length;
  return <>
    {term}
    <section className="sum"><div><span>Semester average</span>
      <Tag ok={!left && !failed}>{left ? `${left} incomplete` : failed ? "See the Dean’s office" : `All ${units} units passed`}</Tag></div>
      <strong className="big">{average?.toFixed(2) ?? "None"}</strong></section>
    <ul className="rows lines">{grades.map((r) => <li key={r.id}><div><strong>{r.title}</strong><span>{r.info}</span></div><strong className={r.grade === undefined ? "hold-text" : ""}>{r.grade?.toFixed(2) ?? "Incomplete"}</strong></li>)}</ul>
    <PrintButton>Print grades</PrintButton>
  </>;
}

function Fees({ data }: { data: Data }) {
  const { fees } = data;
  const term = <p className="term">{previousSemester(data.semester)}</p>;
  if (!fees.length) return <>{term}<p className="muted">No fees are recorded for you yet. Ask the Cashier if you need your balance.</p></>;
  const owed = balance(fees);
  const paid = fees.reduce((t, r) => t + r.paid!, 0);
  return <>
    {term}
    <section className="sum tall"><div className="line-head"><span>Balance</span><Tag ok={!owed}>{owed ? "Unpaid" : "Fully paid"}</Tag></div>
      <strong className={`big ${owed ? "hold-text" : ""}`}>{peso(owed)}</strong><p>{owed ? "Pay at the Cashier, then have your barcode scanned again." : "You have nothing to pay."}</p></section>
    <h2>Breakdown</h2>
    <Facts rows={[...fees.map((r): [string, ReactNode] => [r.title, peso(r.amount!)]), ["Payments", <span className="paid">- {peso(paid)}</span>]]} />
    <PrintButton>Print ledger</PrintButton>
  </>;
}

function Enrollment({ data }: { data: Data }) {
  const past = pastSemesters(data);
  return <>
    <section className="sum"><EnrollmentStatus data={data} /></section>
    <h2>Past and current</h2>
    {!past.length && <p className="muted">This is your first semester.</p>}
    <ul className="rows terms">{past.map(({ term, info }) => {
      const text = <><span className="icon-box main"><FileText size={24} aria-hidden /></span><div><strong>{term}</strong><span>{info}</span></div></>;
      return <li key={term}><a href={pageLink(`term/${encodeURIComponent(term)}`)} aria-label={`${term}, see subjects`}>{text}<ChevronRight size={20} aria-hidden /></a></li>;
    })}</ul>
    <a className="btn secondary" href={pageLink("record")}><FileText size={20} aria-hidden />View permanent record</a>
  </>;
}

interface SchoolDate { date: string; title: string; detail: string; kind: string }
const eventsOf = (d: Semester | null): SchoolDate[] => d ? [
  { date: d.opens, title: "Clearance opens", detail: "Start at the Cashier or Library.", kind: "main" },
  { date: d.closes, title: "Last day of clearance", detail: "All five offices must clear you.", kind: "hold" },
  { date: d.classesStart, title: "Classes start", detail: d.name, kind: "gold" },
] : [];

function CalendarPage({ dates }: { dates: Semester | null }) {
  const all = eventsOf(dates);
  const [start] = useState(() => (all.find((e) => e.date >= today())?.date ?? today()).slice(0, 7));
  const [shift, setShift] = useState(0);
  const [y, m] = start.split("-").map(Number);
  const first = new Date(y, m - 1 + shift, 1);
  const month = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const days = new Date(y, m + shift, 0).getDate();
  const prefix = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-`;
  const events = all.filter((e) => e.date.startsWith(prefix));
  const kindOf = (day: number) => events.find((e) => Number(e.date.slice(8)) === day)?.kind;
  return <>
    <section className="calendar">
      <div className="line-head"><h2 aria-live="polite">{month}</h2><div>
        <button type="button" aria-label="Previous month" onClick={() => setShift(shift - 1)}><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" aria-label="Next month" onClick={() => setShift(shift + 1)}><ChevronRight size={20} aria-hidden /></button>
      </div></div>
      <div className="days" aria-hidden>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d} className="weekday">{d}</span>)}
        {Array.from({ length: days }, (_, i) => <span key={i} style={i ? undefined : { gridColumnStart: first.getDay() + 1 }} className={kindOf(i + 1)}>{i + 1}</span>)}
      </div>
    </section>
    <h2>Dates in {month}</h2>
    {events.length ? <ul className="rows events">{events.map((e) => <li key={e.title}><i className={e.kind} aria-hidden /><strong>{dayMonth(e.date)}</strong><div><strong>{e.title}</strong><span>{e.detail}</span></div></li>)}</ul>
      : <p className="muted">No school dates this month.</p>}
  </>;
}

function Profile({ student: s }: { student: Student }) {
  return <>
    <section className="sum profile-card"><Photo student={s} size={96} /><h2>{s.name}</h2><p className="muted">{s.id}</p></section>
    <h2>School</h2>
    <Facts stacked rows={[["Program", `${s.program}, ${s.year}-${s.section}`], ["Campus", "NwSSU Main Campus"]]} />
    <h2>Contact</h2>
    <Facts stacked rows={[["Mobile number", s.phone || "Not given"], ["Email", s.email || "Not given"]]} />
    <ChangePasswordButton portal="student" />
    <p className="muted">To correct your details, visit the MIS Office.</p>
  </>;
}
