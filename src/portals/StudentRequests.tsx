// Student pages for subjects, requests, the permanent record and account activity.
import { Ban, CircleCheck, Clock, FileText, KeyRound, OctagonAlert, Plus, Printer, Search, Trash2, User } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { cancelRequest, getAccountActivity, getPermanentRecord, sendRequest } from "../data/clearanceService";
import { totalUnits } from "../data/rules";
import type { NewRequest, PastGrade, RequestStatus, StudentPortalView, StudentRequest, Subject } from "../data/types";
import { countOf, dateTime } from "../shared/format";
import { useAction, useData } from "../shared/hooks";
import { SearchBox } from "../shared/list";
import { goTo, pageLink } from "../shared/route";
import { ChangePasswordButton, Dialog, Notice } from "../shared/ui";

type Data = StudentPortalView;
const nameOf = (s: Subject) => `${s.code} ${s.title}`;
export const whenAndWhere = (s: Subject) => [s.schedule, s.room].filter(Boolean).join(", ") || "No schedule yet";
const waitingFor = (data: Data, s: Subject) => data.requests.find((r) => r.status === "waiting" && r.subjectId === s.id);
const waitingAdds = (data: Data) => data.offered.filter((s) => waitingFor(data, s)?.kind === "add");
const Closed = ({ what }: { what: string }) => <Notice kind="locked" title={`${what} is closed now`}>MIS opens it when the school accepts requests.</Notice>;

const REQUEST_STATUS = { waiting: ["next", "Waiting", Clock], approved: ["cleared", "Approved", CircleCheck], declined: ["hold", "Declined", OctagonAlert], cancelled: ["locked", "Cancelled", Ban] } as const;
export function RequestTag({ status }: { status: RequestStatus }) {
  const [look, label, Icon] = REQUEST_STATUS[status];
  return <span className={`tag ${look}`}><Icon size={16} aria-hidden />{label}</span>;
}

const VERB = { add: "Add", drop: "Drop", petition: "Open", shift: "Shift to" };
export const requestTitle = (r: StudentRequest) => `${VERB[r.kind]} ${r.title}`;

/** Asks once more before a request is sent or cancelled. */
function Ask({ title, children, yes, no, danger, icon, onYes, onClose }: { title: string; children: ReactNode; yes: string; no: string; danger?: boolean; icon: ReactNode; onYes: () => Promise<unknown>; onClose: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Dialog title={title} className="sheet" onClose={onClose}>
      <span className={`round-icon ${danger ? "hold" : ""}`}>{icon}</span>
      <h2>{title}</h2><p>{children}</p>
      <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
      <button type="button" className={`btn large ${danger ? "danger" : ""}`} disabled={busy} onClick={() => void run(onYes)}>{yes}</button>
      <button type="button" className="btn secondary" onClick={onClose}>{no}</button>
    </Dialog>
  );
}

const PendingButton = ({ data }: { data: Data }) => <a className="btn secondary" href={pageLink("requests")}>View pending requests ({data.requests.filter((r) => r.status === "waiting").length})</a>;

function Units({ data }: { data: Data }) {
  const now = totalUnits(data.subjects), asked = totalUnits(waitingAdds(data)), left = data.maxUnits - now - asked;
  return (
    <section className="sum tall units">
      <div className="line-head"><h2>{now} of {data.maxUnits} units</h2><span className="muted">{left > 0 ? `You can add ${left} more` : "You cannot add more"}</span></div>
      <div className="unit-bar" aria-hidden><i style={{ width: `${Math.min(100, (now / data.maxUnits) * 100)}%` }} /></div>
      {asked > 0 && <p className="muted">{countOf(asked, "more unit")} waiting for the Registrar</p>}
    </section>
  );
}

export function AddDrop({ data }: { data: Data }) {
  const [dropping, setDropping] = useState<Subject>();
  const open = data.services.addDrop;
  return <>
    <Units data={data} />
    {open ? <a className="btn" href={pageLink("add-subject")}><Plus size={20} aria-hidden />Request to add a subject</a> : <Closed what="Add or drop" />}
    {data.subjects.length ? <ul className="rows lines">{data.subjects.map((s) => (
      <li key={s.id}><div><strong>{nameOf(s)}</strong><span>{whenAndWhere(s)}</span></div>
        {waitingFor(data, s) ? <RequestTag status="waiting" /> : open && <button type="button" className="btn danger-outline" aria-label={`Drop ${nameOf(s)}`} onClick={() => setDropping(s)}>Drop</button>}</li>
    ))}</ul> : <p className="muted">No subjects are recorded for you this semester. Ask the Registrar if this is wrong.</p>}
    <PendingButton data={data} />
    {dropping && <Ask title={`Request to drop ${nameOf(dropping)}?`} yes="Send drop request" no="Keep this subject" danger icon={<Trash2 size={26} aria-hidden />}
      onYes={() => sendRequest({ kind: "drop", subjectId: dropping.id }).then(() => setDropping(undefined))} onClose={() => setDropping(undefined)}>
      You will have {countOf(totalUnits(data.subjects) - dropping.units, "unit")} left. The subject stays on your record until the Registrar approves.</Ask>}
  </>;
}

export function AddSubject({ data }: { data: Data }) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<Subject>();
  const back = <a className="btn secondary" href={pageLink("add-drop")}>Back to add or drop</a>;
  if (!data.services.addDrop) return <><Closed what="Add or drop" />{back}</>;
  const used = totalUnits(data.subjects) + totalUnits(waitingAdds(data));
  const shown = data.offered.filter((s) => `${nameOf(s)} ${s.schedule}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Units data={data} />
    {data.offered.length > 0 && <SearchBox label="Search subject or code" value={query} onChange={setQuery} />}
    {shown.length ? <ul className="rows lines">{shown.map((s) => (
      <li key={s.id}><div><strong>{nameOf(s)}</strong><span>{countOf(s.units, "unit")}</span><span>{whenAndWhere(s)}</span></div>
        {waitingFor(data, s) ? <RequestTag status="waiting" /> : used + s.units > data.maxUnits ? <span className="muted too-many">Too many units</span>
          : <button type="button" className="btn secondary" aria-label={`Add ${nameOf(s)}`} onClick={() => setAdding(s)}>Add</button>}</li>
    ))}</ul> : <p className="muted">{data.offered.length ? "No subjects match." : "There are no other subjects for your program now."}</p>}
    {back}
    {adding && <Ask title={`Request to add ${nameOf(adding)}?`} yes="Send add request" no="Not now" icon={<Plus size={26} aria-hidden />}
      onYes={() => sendRequest({ kind: "add", subjectId: adding.id }).then(() => setAdding(undefined))} onClose={() => setAdding(undefined)}>
      {whenAndWhere(adding)}. Check that it does not overlap with your other subjects. It is added after the Registrar approves.</Ask>}
  </>;
}

const FORMS = {
  petition: { what: "Subject petition", label: "Subject you need", example: "Like Differential Equations", reason: "Why do you need it this semester?", open: (d: Data) => d.services.petition },
  shift: { what: "Shift program", label: "Program you want", example: "Like BS Civil Engineering", reason: "Why do you want to shift?", open: (d: Data) => d.services.shift },
};

/** Subject petition and shift program: the same short form. */
export function RequestForm({ data, kind }: { data: Data; kind: "petition" | "shift" }) {
  const form = FORMS[kind];
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  const waiting = kind === "shift" && data.requests.find((r) => r.kind === "shift" && r.status === "waiting");
  if (!form.open(data)) return <><Closed what={form.what} /><PendingButton data={data} /></>;
  if (waiting) return <><Notice kind="next" title="Your request is waiting">You asked to shift to {waiting.title}. The Registrar will answer it.</Notice><PendingButton data={data} /></>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const request: NewRequest = { kind, title, reason };
    void run(async () => { await sendRequest(request); goTo("requests"); });
  };
  return (
    <form className="sum tall request-form" noValidate onSubmit={submit}>
      {kind === "shift" && <p>You are in {data.student.program} now.</p>}
      <label className="field">{form.label}<input value={title} maxLength={100} placeholder={form.example} onChange={(e) => setTitle(e.target.value)} autoComplete="off" /></label>
      <label className="field">{form.reason}<textarea rows={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
      <button className="btn large" disabled={busy}>Send request</button>
    </form>
  );
}

export function MyRequests({ data }: { data: Data }) {
  const [cancelling, setCancelling] = useState<StudentRequest>();
  if (!data.requests.length) return <section className="sum tall"><h2>No requests yet</h2><p className="muted">When you send a request, you can follow it here.</p></section>;
  return <>
    <ul className="rows requests">{data.requests.map((r) => (
      <li key={r.id}>
        <div className="line-head"><strong>{requestTitle(r)}</strong><RequestTag status={r.status} /></div>
        <p className="muted">Sent {dateTime(r.at)}</p>
        {(r.status === "approved" || r.status === "declined") && <p className="muted">{r.status === "approved" ? "Approved" : "Declined"} {dateTime(r.decidedAt)}, {r.decidedBy}</p>}
        {r.note && <p>Registrar: {r.note}</p>}
        {r.kind === "shift" && r.status === "approved" && <p>MIS will change your program in the portal.</p>}
        {r.status === "waiting" && <button type="button" className="link" aria-label={`Cancel request: ${requestTitle(r)}`} onClick={() => setCancelling(r)}>Cancel request</button>}
      </li>
    ))}</ul>
    {cancelling && <Ask title="Cancel this request?" yes="Cancel request" no="Keep request" danger icon={<Trash2 size={26} aria-hidden />}
      onYes={() => cancelRequest(cancelling.id).then(() => setCancelling(undefined))} onClose={() => setCancelling(undefined)}>{requestTitle(cancelling)}. The Registrar will not see it as waiting anymore.</Ask>}
  </>;
}

// ---------- permanent record ----------

const average = (list: PastGrade[]) => {
  const done = list.filter((g) => g.grade !== undefined && g.units);
  const units = totalUnits(done);
  return units ? (done.reduce((t, g) => t + g.grade! * g.units, 0) / units).toFixed(2) : undefined;
};
/** 3.00 is the lowest passing grade. */
const passedUnits = (list: PastGrade[]) => totalUnits(list.filter((g) => g.grade !== undefined && g.grade <= 3));
const GradeRows = ({ list }: { list: PastGrade[] }) => (
  <ul className="rows lines">{list.map((g, i) => <li key={i}><div><strong>{g.title}</strong><span>{countOf(g.units, "unit")}</span></div><strong className={g.grade === undefined ? "hold-text" : ""}>{g.grade?.toFixed(2) ?? "Incomplete"}</strong></li>)}</ul>
);
const semesterOrder = (term: string) => (term.startsWith("Summer") ? `${Number(term.slice(-4)) - 1}3` : `${term.slice(8, 12)}${term[0]}`);

export function PermanentRecord({ data }: { data: Data }) {
  const { data: list, error } = useData(getPermanentRecord, "record");
  const back = <a className="btn secondary" href={pageLink("enrollment")}>Back to enrollment</a>;
  if (!data.gradesOpen) return <><Notice kind="locked" title="Grades are closed now">You can see your record here when MIS opens them.</Notice>{back}</>;
  if (error) return <Notice kind="hold" title={error} />;
  if (!list) return <p className="muted loading" role="status">Loading…</p>;
  if (!list.length) return <><section className="sum tall"><h2>No grades yet</h2><p className="muted">Your grades appear here after the Dean records them.</p></section>{back}</>;
  const terms = [...new Set(list.map((g) => g.term))].sort((a, b) => semesterOrder(b).localeCompare(semesterOrder(a)));
  return <>
    <section className="sum"><div><span>General average</span><span>{countOf(passedUnits(list), "unit")} passed</span></div><strong className="big">{average(list) ?? "None"}</strong></section>
    {terms.map((term) => {
      const mine = list.filter((g) => g.term === term);
      return <section key={term} className="record-term"><div className="line-head"><h2>{term}</h2><span className="muted">{average(mine) ? `Average ${average(mine)}` : "No average yet"}</span></div><GradeRows list={mine} /></section>;
    })}
    <p className="muted">This is a copy for your own use. Ask the Registrar for an official transcript.</p>
    <button type="button" className="btn" onClick={() => print()}><Printer size={20} aria-hidden />Print record</button>{back}
  </>;
}

/** The subjects of one semester: the current ones with their schedule, or the older ones with their grades. */
export function TermSubjects({ data, term }: { data: Data; term: string }) {
  const { data: list, error } = useData(getPermanentRecord, "record");
  const back = <a className="btn secondary" href={pageLink("enrollment")}>Back to enrollment</a>;
  const now = term === data.classSemester ? data.subjects : [];
  if (now.length) return <>
    <section className="sum"><h2>{countOf(now.length, "subject")}</h2><span className="muted">{countOf(totalUnits(now), "unit")}</span></section>
    <ul className="rows lines">{now.map((s) => <li key={s.id}><div><strong>{nameOf(s)}</strong><span>{whenAndWhere(s)}</span></div><span className="muted">{countOf(s.units, "unit")}</span></li>)}</ul>{back}</>;
  if (error) return <Notice kind="hold" title={error} />;
  if (!list) return <p className="muted loading" role="status">Loading…</p>;
  const mine = list.filter((g) => g.term === term);
  return <>{mine.length ? <GradeRows list={mine} /> : <section className="sum tall"><span className="icon-box locked">{data.gradesOpen ? <Search size={22} aria-hidden /> : <FileText size={22} aria-hidden />}</span><h2>{data.gradesOpen ? "No subjects are recorded" : "Grades are closed now"}</h2>
    <p className="muted">{data.gradesOpen ? "Ask the Registrar if you were enrolled in this semester." : "You can see the subjects of this semester when MIS opens grades."}</p></section>}{back}</>;
}

// ---------- account activity ----------

const EVENT = { "signed-in": ["Signed in", User], password: ["Password changed", KeyRound], reset: ["Password reset by MIS", KeyRound] } as const;

export function AccountActivity() {
  const { data, error } = useData(getAccountActivity, "activity");
  if (error) return <Notice kind="hold" title={error} />;
  if (!data) return <p className="muted loading" role="status">Loading…</p>;
  return <>
    {data.length ? <ul className="rows activity">{data.map((e) => {
      const [title, Icon] = EVENT[e.kind];
      return <li key={e.id}><span className="icon-box main"><Icon size={24} aria-hidden /></span><div><strong>{title}</strong>{e.device && <span>{e.device}</span>}<span>{dateTime(e.at)}</span></div>{e.current && <strong className="here">This device</strong>}</li>;
    })}</ul> : <section className="sum tall"><h2>No activity yet</h2><p className="muted">Your next sign in will show here.</p></section>}
    <section className="sum tall"><p>See something you didn’t do? Change your password now.</p><ChangePasswordButton portal="student" className="btn" /></section>
  </>;
}
