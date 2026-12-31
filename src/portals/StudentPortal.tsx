import { Calendar, ChevronRight, CircleArrowRight, CircleCheck, ClipboardCheck, FileText, LayoutDashboard, Lock, LogOut, Menu, OctagonAlert, Star, User, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { getMyPortal } from "../data/clearanceService";
import { guidance } from "../data/offices";
import { isComplete } from "../data/rules";
import { LAST_SEMESTER } from "../data/sampleData";
import type { OfficeRecord } from "../data/types";
import { Barcode } from "../shared/Barcode";
import { peso, yearLevel } from "../shared/format";
import { useData } from "../shared/hooks";
import { pageLink, usePage } from "../shared/route";
import { ClearedOf, Dialog, Loading, Notice, Photo, Portal, ProgressBar, Steps, StudentHeading } from "../shared/ui";

type Data = Awaited<ReturnType<typeof getMyPortal>>;
const GUIDE_ICON = { next: CircleArrowRight, hold: OctagonAlert, complete: CircleCheck };

const TABS: [string, string, LucideIcon][] = [["home", "Home", LayoutDashboard], ["clearance", "Clearance", ClipboardCheck], ["grades", "Grades", Star], ["fees", "Fees", Wallet], ["menu", "Menu", Menu]];
const TITLES: Record<string, string> = { clearance: "E-Clearance", grades: "Grades", fees: "Fees", enrollment: "Enrollment", calendar: "Calendar", profile: "Profile", menu: "Menu" };

export function StudentPortal() {
  const [page = "home"] = usePage();
  return (
    <Portal portal="student">
      {(session, leave) => (
        <>
          <header className="student-header"><div className="inner">
            <strong>{page === "clearance" ? "E-Clearance" : "NwSSU Student Portal"}</strong>
            <a href={pageLink("profile")} aria-label={`Profile of ${session.name}`}><User size={24} aria-hidden /></a>
          </div></header>
          <Pages page={page} leave={leave} />
          <nav className="tab-bar" aria-label="Main"><div>
            {TABS.map(([to, label, Icon]) => {
              const on = page === to || (to === "menu" && ["enrollment", "calendar", "profile"].includes(page));
              return <a key={to} href={pageLink(to)} aria-current={on ? "page" : undefined}><span><Icon size={22} aria-hidden /></span>{label}</a>;
            })}
          </div></nav>
        </>
      )}
    </Portal>
  );
}

function Pages({ page, leave }: { page: string; leave: () => void }) {
  const { data, error } = useData(getMyPortal, "me");
  useEffect(() => { scrollTo(0, 0); }, [page]);
  if (error) return <main className="student-page"><Notice kind="hold" title={error} /></main>;
  if (!data) return <Loading />;
  if (page === "clearance") return <Clearance data={data} />;
  if (!TITLES[page]) return <Home data={data} />;
  return (
    <main className="student-page">
      <h1>{TITLES[page]}</h1>
      {page === "grades" ? <Grades grades={data.grades} /> : page === "fees" ? <Fees fees={data.fees} /> : page === "enrollment" ? <Enrollment data={data} />
        : page === "calendar" ? <Dates /> : page === "profile" ? <Profile data={data} /> : <MenuPage leave={leave} />}
    </main>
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
          <Row to="calendar" icon={Calendar} title="Calendar" fact="Next: Jan 22" />
        </ul>
        <h2>Announcements</h2>
        <ul className="rows notes">
          <li><strong>Clearance is open until January 22</strong><span>Finish all five offices before you enroll.</span></li>
          <li><strong>Return borrowed books this week</strong><span>The Library cannot clear unreturned books.</span></li>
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

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

function Grades({ grades }: { grades: OfficeRecord[] }) {
  const done = grades.filter((r) => r.grade !== undefined);
  const units = done.reduce((t, r) => t + r.units!, 0);
  const average = done.reduce((t, r) => t + r.grade! * r.units!, 0) / units;
  return <>
    <section className="sum"><p><strong>{LAST_SEMESTER}</strong><span>{done.length === grades.length ? "All grades posted" : "One grade is incomplete. See the Dean’s office."}</span></p>
      <p className="big">{average.toFixed(2)}<span>Average</span></p></section>
    <Facts rows={grades.map((r) => [`${r.title}, ${r.info}`, r.grade?.toFixed(2) ?? <span className="hold-text">Incomplete</span>])} />
  </>;
}

function Fees({ fees }: { fees: OfficeRecord[] }) {
  const owed = balance(fees);
  return <>
    <section className="sum"><p><strong>Balance</strong><span>{LAST_SEMESTER}. {owed ? "Pay at the Cashier." : "Fully paid."}</span></p><p className={`big ${owed ? "hold-text" : ""}`}>{peso(owed)}</p></section>
    <Facts rows={fees.map((r) => [r.title, <>{peso(r.amount!)}{!r.ok && <span className="hold-text">{peso(r.amount! - r.paid!)} unpaid</span>}</>])} />
  </>;
}

function Enrollment({ data }: { data: Data }) {
  const { year, section, course } = data.student;
  const past = Array.from({ length: year * 2 - 1 }, (_, i): [string, string] => {
    const start = 2026 - Math.floor((i + 1) / 2), sem = i % 2 ? 2 : 1;
    return [`${sem === 1 ? "1st" : "2nd"} Sem ${start}-${start + 1}`, `${course} ${year - Math.floor((i + 1) / 2)}-${section}`];
  });
  return <><section className="sum"><EnrollmentStatus data={data} /></section><h2>Past semesters</h2><Facts rows={past} /></>;
}

const Dates = () => <Facts rows={[["January 22, 2027", "Last day of clearance"], ["January 25, 2027", "2nd Sem classes start"]]} />;

function Profile({ data: { student: s, semester } }: { data: Data }) {
  return <><section className="sum"><StudentHeading student={s} semester={semester} size={84} /></section>
    <Facts rows={[["Program", s.program], ["Year and section", `${yearLevel(s.year)}, section ${s.section}`], ["Email", s.email], ["Mobile number", s.phone]]} />
    <p className="muted">To correct your details, visit the Registrar.</p></>;
}

const MenuPage = ({ leave }: { leave: () => void }) => <>
  <ul className="rows"><Row to="profile" icon={User} title="Profile" /><Row to="enrollment" icon={FileText} title="Enrollment" /><Row to="calendar" icon={Calendar} title="Calendar" /></ul>
  <button type="button" className="btn secondary" onClick={leave}><LogOut size={20} aria-hidden />Sign out</button>
</>;
