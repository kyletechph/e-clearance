import { ArrowLeftRight, Calendar, ChevronLeft, ChevronRight, CircleArrowRight, CircleCheck, CircleX, ClipboardCheck, FileText, LayoutDashboard, Lock, LogOut, Menu, OctagonAlert, Printer, Star, User, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { getMyPortal } from "../data/clearanceService";
import { guidance } from "../data/offices";
import { isComplete } from "../data/rules";
import { LAST_SEMESTER } from "../data/sampleData";
import type { OfficeRecord, StepView, Student } from "../data/types";
import { Barcode } from "../shared/Barcode";
import { peso } from "../shared/format";
import { useData } from "../shared/hooks";
import { pageLink, usePage } from "../shared/route";
import { ClearedOf, Dialog, Loading, Notice, Photo, Portal, ProgressBar, Steps, StudentHeading } from "../shared/ui";

type Data = Awaited<ReturnType<typeof getMyPortal>>;
const GUIDE_ICON = { next: CircleArrowRight, hold: OctagonAlert, complete: CircleCheck };

const TABS: [string, string, LucideIcon][] = [["home", "Home", LayoutDashboard], ["clearance", "Clearance", ClipboardCheck], ["grades", "Grades", Star], ["fees", "Fees", Wallet]];
const TITLES: Record<string, string> = { clearance: "E-Clearance", grades: "Grades", fees: "Fees", enrollment: "Enrollment", calendar: "Calendar", profile: "Profile" };

export function StudentPortal() {
  const [page = "home"] = usePage();
  return <Portal portal="student">{(session, leave) => <Pages page={page} name={session.name} leave={leave} />}</Portal>;
}

function Pages({ page, name, leave }: { page: string; name: string; leave: () => void }) {
  const { data, error } = useData(getMyPortal, "me");
  const [menu, setMenu] = useState(false);
  useEffect(() => { scrollTo(0, 0); setMenu(false); }, [page]);
  const inMenu = ["enrollment", "calendar", "profile"].includes(page);
  return (
    <>
      <header className="student-header"><div className="inner">
        <button type="button" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={24} aria-hidden /></button>
        <strong>{page === "clearance" ? "E-Clearance" : "NwSSU Student Portal"}</strong>
        <a href={pageLink("profile")} aria-label={`Profile of ${name}`}><User size={24} aria-hidden /></a>
      </div></header>
      {error ? <main className="student-page"><Notice kind="hold" title={error} /></main> : !data ? <Loading />
        : page === "clearance" ? <Clearance data={data} /> : !TITLES[page] ? <Home data={data} /> : (
          <main className="student-page">
            <h1>{TITLES[page]}</h1>
            {page === "grades" ? <Grades grades={data.grades} /> : page === "fees" ? <Fees fees={data.fees} />
              : page === "enrollment" ? <Enrollment data={data} /> : page === "calendar" ? <CalendarPage /> : <Profile student={data.student} />}
          </main>
        )}
      <nav className="tab-bar" aria-label="Main"><div>
        {TABS.map(([to, label, Icon]) => <a key={to} href={pageLink(to)} aria-current={page === to ? "page" : undefined}><span><Icon size={22} aria-hidden /></span>{label}</a>)}
        <button type="button" className={inMenu ? "on" : undefined} onClick={() => setMenu(true)}><span><Menu size={22} aria-hidden /></span>Menu</button>
      </div></nav>
      {menu && <SideMenu page={page} name={name} student={data?.student} steps={data?.steps} leave={leave} onClose={() => setMenu(false)} />}
    </>
  );
}

const MENU: [string | null, [string, string, LucideIcon][]][] = [
  [null, [["home", "Home", LayoutDashboard]]],
  ["Registration", [["clearance", "E-Clearance", ClipboardCheck], ["enrollment", "Enrollment", FileText]]],
  ["My records", [["profile", "Profile", User], ["grades", "Grades", Star], ["fees", "Fees", Wallet], ["calendar", "Calendar", Calendar]]],
];

function SideMenu({ page, name, student, steps, leave, onClose }: { page: string; name: string; student?: Student; steps?: StepView[]; leave: () => void; onClose: () => void }) {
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
              </a>
            ))}
          </div>
        ))}
        <h2>Requests</h2>
        <p><FileText size={22} aria-hidden />Subject petition<span>Closed <Lock size={18} aria-hidden /></span></p>
        <p><ArrowLeftRight size={22} aria-hidden />Shift program<span>Closed <Lock size={18} aria-hidden /></span></p>
        <h2>Account</h2>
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

function Home({ data }: { data: Data }) {
  const { student, steps } = data;
  const g = guidance(steps);
  const kind = g.kind === "complete" ? "cleared" : g.kind;
  const owed = balance(data.fees);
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
          <Row to="grades" icon={Star} title="Grades" fact={data.grades.every((r) => r.ok) ? "1st Sem posted" : "1 incomplete"} />
          <Row to="fees" icon={Wallet} title="Fees" fact={owed ? `${peso(owed)} unpaid` : "No balance"} />
          <Row to="enrollment" icon={FileText} title="Enrollment" fact={student.year === 1 ? "1 past semester" : `${student.year * 2 - 1} past semesters`} />
          <Row to="calendar" icon={Calendar} title="Calendar" fact={`Next: Jan ${nextEvent().day}`} />
        </ul>
        <h2>Announcements</h2>
        <ul className="rows notes">
          <li><DateTile day={22} /><div><strong>Clearance is open until January 22</strong><span>Finish all five offices before you enroll.</span></div></li>
          <li><DateTile day={8} /><div><strong>Return borrowed books by January 8</strong><span>The Library cannot clear unreturned books.</span></div></li>
        </ul>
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
      <div className={`guide ${g.kind}`} role="status"><Icon size={30} aria-hidden /><div><h2>{g.title}</h2><p>{g.detail}</p></div></div>
      <section className="slip">
        <div className="slip-part id-part">
          <StudentHeading student={student} semester={data.semester} size={84} />
          <button type="button" className="barcode-button" onClick={() => setLarge(true)}>
            <Barcode value={student.id} /><span className="student-id">{student.id}</span><span className="muted">Show this at each office. Tap to enlarge.</span>
          </button>
        </div>
        <Perforation />
        <div className="slip-part"><h2><ClearedOf steps={steps} /></h2><ProgressBar steps={steps} /><Steps steps={steps} layout="slip" /></div>
      </section>
      {large && <Dialog title="Your barcode" className="barcode-dialog" onClose={() => setLarge(false)}>
        <p><strong>{student.name}</strong><span className="student-id">{student.id}</span></p>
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

function Grades({ grades }: { grades: OfficeRecord[] }) {
  const done = grades.filter((r) => r.grade !== undefined);
  const units = done.reduce((t, r) => t + r.units!, 0);
  const average = units ? done.reduce((t, r) => t + r.grade! * r.units!, 0) / units : null;
  const failed = done.some((r) => r.grade! > 3);
  const left = grades.length - done.length;
  return <>
    <p className="term">{LAST_SEMESTER}</p>
    <section className="sum"><div><span>Semester average</span>
      <Tag ok={!left && !failed}>{left ? `${left} incomplete` : failed ? "See the Dean’s office" : `All ${units} units passed`}</Tag></div>
      <strong className="big">{average?.toFixed(2) ?? "None"}</strong></section>
    <ul className="rows lines">{grades.map((r) => <li key={r.id}><div><strong>{r.title}</strong><span>{r.info}</span></div><strong className={r.grade === undefined ? "hold-text" : ""}>{r.grade?.toFixed(2) ?? "Incomplete"}</strong></li>)}</ul>
    <PrintButton>Print grades</PrintButton>
  </>;
}

function Fees({ fees }: { fees: OfficeRecord[] }) {
  const owed = balance(fees);
  const paid = fees.reduce((t, r) => t + r.paid!, 0);
  return <>
    <p className="term">{LAST_SEMESTER}</p>
    <section className="sum tall"><div className="line-head"><span>Balance</span><Tag ok={!owed}>{owed ? "Unpaid" : "Fully paid"}</Tag></div>
      <strong className={`big ${owed ? "hold-text" : ""}`}>{peso(owed)}</strong><p>{owed ? "Pay at the Cashier, then have your barcode scanned again." : "You have nothing to pay."}</p></section>
    <h2>Breakdown</h2>
    <Facts rows={[...fees.map((r): [string, ReactNode] => [r.title, peso(r.amount!)]), ["Payments", <span className="paid">- {peso(paid)}</span>]]} />
    <PrintButton>Print ledger</PrintButton>
  </>;
}

function Enrollment({ data }: { data: Data }) {
  const { year, section, course } = data.student;
  const count = year * 2 - 1;
  const past = Array.from({ length: count }, (_, i) => {
    const back = Math.floor((i + 1) / 2), start = 2026 - back;
    return { term: `${i % 2 ? "2nd" : "1st"} Sem ${start}-${start + 1}`, info: `${course} ${year - back}-${section}, ${i === count - 1 ? "new student" : "continuing"}` };
  });
  return <>
    <section className="sum"><EnrollmentStatus data={data} /></section>
    <h2>Past and current</h2>
    <ul className="rows terms">{past.map(({ term, info }, i) => {
      const text = <><span className="icon-box main"><FileText size={24} aria-hidden /></span><div><strong>{term}</strong><span>{info}</span></div></>;
      return <li key={term}>{i ? <div className="row">{text}</div> : <a href={pageLink("grades")} aria-label={`${term}, see subjects and grades`}>{text}<ChevronRight size={20} aria-hidden /></a>}</li>;
    })}</ul>
  </>;
}

const EVENTS: { day: number; title: string; detail: string; kind: string }[] = [
  { day: 8, title: "Return borrowed books", detail: "Bring them to the Library.", kind: "main" },
  { day: 22, title: "Last day of clearance", detail: "All five offices must clear you.", kind: "hold" },
  { day: 25, title: "2nd Sem classes start", detail: "Main Campus", kind: "gold" },
];
const EVENT_YEAR = 2027, EVENT_MONTH = 0;
const nextEvent = () => EVENTS.find((e) => new Date(EVENT_YEAR, EVENT_MONTH, e.day + 1) > new Date()) ?? EVENTS[EVENTS.length - 1];
const DateTile = ({ day }: { day: number }) => <span className="date-tile" aria-hidden>Jan<b>{day}</b></span>;

function CalendarPage() {
  const [shift, setShift] = useState(0);
  const first = new Date(EVENT_YEAR, EVENT_MONTH + shift, 1);
  const month = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const days = new Date(EVENT_YEAR, EVENT_MONTH + shift + 1, 0).getDate();
  const events = shift ? [] : EVENTS;
  return <>
    <section className="calendar">
      <div className="line-head"><h2 aria-live="polite">{month}</h2><div>
        <button type="button" aria-label="Previous month" onClick={() => setShift(shift - 1)}><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" aria-label="Next month" onClick={() => setShift(shift + 1)}><ChevronRight size={20} aria-hidden /></button>
      </div></div>
      <div className="days" aria-hidden>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d} className="weekday">{d}</span>)}
        {Array.from({ length: days }, (_, i) => <span key={i} style={i ? undefined : { gridColumnStart: first.getDay() + 1 }} className={events.find((e) => e.day === i + 1)?.kind}>{i + 1}</span>)}
      </div>
    </section>
    <h2>{shift ? month : "This month"}</h2>
    {events.length ? <ul className="rows events">{events.map((e) => <li key={e.day}><i className={e.kind} aria-hidden /><strong>Jan {e.day}</strong><div><strong>{e.title}</strong><span>{e.detail}</span></div></li>)}</ul>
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
    <p className="muted">To correct your details, visit the Registrar.</p>
  </>;
}
