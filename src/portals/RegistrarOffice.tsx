// Registrar pages for student requests and subjects. Nothing here can clear a student.
import { Check, OctagonAlert, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { changeSubjectStudents, decideRequest, deleteSubject, getRequests, getSubjects, saveSubject } from "../data/clearanceService";
import type { RequestRow, Student, SubjectRow } from "../data/types";
import { countOf, dateTime } from "../shared/format";
import { useAction, useData } from "../shared/hooks";
import { Name, PageTitle, SearchBox, Table, matches } from "../shared/list";
import { goTo, pageLink } from "../shared/route";
import { StudentPicker } from "../shared/StudentPicker";
import { Confirm, Dialog, Loading, Notice } from "../shared/ui";
import { RequestTag, requestTitle, whenAndWhere } from "./StudentRequests";

const Failed = ({ message }: { message: string }) => <main className="page"><Notice kind="hold" title={message} /></main>;

export function Requests() {
  const { data, error } = useData(getRequests, "requests");
  const [answered, setAnswered] = useState(false);
  const [query, setQuery] = useState("");
  const [answering, setAnswering] = useState<RequestRow>();
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const waiting = data.filter((r) => r.status === "waiting").reverse();
  const list = (answered ? data.filter((r) => r.status === "approved" || r.status === "declined") : waiting).filter((r) => matches(r.student, query));
  return (
    <main className="page">
      <PageTitle title={waiting.length ? `${countOf(waiting.length, "request")} waiting for you` : "No requests are waiting"} text="Your answer changes the student’s subjects, never their clearance." />
      <div className="toolbar"><SearchBox label="Search name or student ID" value={query} onChange={setQuery} />
        <div className="filter" role="group" aria-label="Show">{[["Waiting", false], ["Answered", true]].map(([label, on]) => (
          <button type="button" key={String(label)} aria-pressed={answered === on} onClick={() => setAnswered(Boolean(on))}>{answered === on && <Check size={18} aria-hidden />}{label}</button>))}</div></div>
      <Table columns={["Student", "Request", answered ? "Answer" : "Reason", "Sent", ""]} empty={query ? "No requests match" : answered ? "No answered requests yet" : "You are all done"} onClear={query ? () => setQuery("") : undefined}
        rows={list.map((r) => ({ key: r.id, cells: [
          <Name student={r.student} />, <strong>{requestTitle(r)}</strong>,
          answered ? <span className="stack"><RequestTag status={r.status} />{r.note && <span className="muted">{r.note}</span>}</span> : r.reason || <span className="muted">None needed</span>,
          dateTime(r.at),
          answered ? null : <button type="button" className="link" aria-label={`Answer ${r.student.name}: ${requestTitle(r)}`} onClick={() => setAnswering(r)}>Answer</button>,
        ] }))} />
      {answering && <Answer request={answering} onClose={() => setAnswering(undefined)} />}
    </main>
  );
}

const EFFECT = {
  add: "If you approve, the subject is added to the student’s list.", drop: "If you approve, the subject is removed from the student’s list.",
  petition: "If you approve, add the subject to the Subjects page yourself.", shift: "If you approve, tell MIS to change the student’s program.",
};

function Answer({ request, onClose }: { request: RequestRow; onClose: () => void }) {
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  const answer = (approve: boolean) => void run(async () => { await decideRequest(request.id, approve, note); onClose(); });
  const s = request.student;
  return (
    <Dialog title="Answer request" onClose={onClose}>
      <h2>{requestTitle(request)}</h2>
      <p><strong>{s.name}</strong>, {s.id}, {s.course} {s.year}-{s.section}</p>
      {request.reason && <p>Reason: {request.reason}</p>}
      <p className="muted">{EFFECT[request.kind]}</p>
      <label className="field">Message to the student<span className="help">Needed if you decline.</span><textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
      <div className="buttons">
        <button type="button" className="btn" disabled={busy} onClick={() => answer(true)}><Check size={20} aria-hidden />Approve</button>
        <button type="button" className="btn danger-outline" disabled={busy} onClick={() => answer(false)}><OctagonAlert size={20} aria-hidden />Decline</button>
        <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}

export function Subjects({ term }: { term?: string }) {
  const { data, error } = useData(() => getSubjects(term), term ?? "now");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const shown = data.subjects.filter((s) => `${s.code} ${s.title}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <main className="page">
      <PageTitle title="Subjects" text="Students can ask to add or drop these."><button type="button" className="btn" onClick={() => setAdding(true)}><Plus size={20} aria-hidden />Add subject</button></PageTitle>
      <div className="toolbar"><SearchBox label="Search subject or code" value={query} onChange={setQuery} />
        {data.semesters.length > 1 && <select className="select" aria-label="Semester" value={data.semester} onChange={(e) => goTo(`subjects/${encodeURIComponent(e.target.value)}`)}>{data.semesters.map((s) => <option key={s}>{s}</option>)}</select>}</div>
      <Table columns={["Subject", "Units", "Schedule and room", "Who can add it", "Students", ""]} empty={data.subjects.length ? "No subjects match" : `No subjects yet for ${data.semester}`} onClear={query ? () => setQuery("") : undefined}
        rows={shown.map((s) => ({ key: s.id, cells: [
          <span className="name-cell"><strong>{s.title}</strong><span>{s.code}</span></span>, s.units, whenAndWhere(s), s.course ? `${s.course} only` : "Every program", s.students.length,
          <a className="link" href={pageLink(`subject/${s.id}/${encodeURIComponent(s.semester)}`)} aria-label={`Open ${s.code} ${s.title}`}>Open</a>,
        ] }))} />
      {adding && <SubjectForm semester={data.semester} students={data.students} onClose={() => setAdding(false)} />}
    </main>
  );
}

function SubjectForm({ semester, students, old, onClose }: { semester: string; students: Student[]; old?: SubjectRow; onClose: () => void }) {
  const [form, setForm] = useState({ code: old?.code ?? "", title: old?.title ?? "", units: String(old?.units ?? 3), schedule: old?.schedule ?? "", room: old?.room ?? "", course: old?.course ?? "" });
  const { busy, error, run } = useAction();
  const courses = [...new Set([...students.map((s) => s.course), ...(old?.course ? [old.course] : [])])].sort();
  const text = (key: keyof typeof form, label: string, placeholder: string, max: number) => <label className="field">{label}<input value={form[key]} maxLength={max} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} autoComplete="off" /></label>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const id = await saveSubject({ ...form, id: old?.id, semester, units: Number(form.units), course: form.course || null });
      onClose();
      if (!old) goTo(`subject/${id}/${encodeURIComponent(semester)}`);
    });
  };
  const title = old ? "Edit subject" : "Add subject";
  return (
    <Dialog title={title} className="wide" onClose={onClose}>
      <form noValidate onSubmit={submit}><h2>{title}</h2><p className="muted">{semester}</p>
        <div className="two">{text("code", "Code", "Like IT 211", 20)}{text("title", "Subject name", "Like Data Structures", 100)}</div>
        <div className="two">{text("units", "Units", "", 2)}<label className="field">Who can add it<select value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })}><option value="">Every program</option>{courses.map((c) => <option key={c} value={c}>{c} only</option>)}</select></label></div>
        <div className="two">{text("schedule", "Schedule", "Like Thu, 7:30 to 10:30 AM", 100)}{text("room", "Room", "Like Room 303", 50)}</div>
        <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
        <div className="buttons"><button className="btn" disabled={busy}>{old ? "Save subject" : "Add subject"}</button><button type="button" className="btn secondary" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

export function SubjectPage({ id, term }: { id: string; term?: string }) {
  const { data, error } = useData(() => getSubjects(term), term ?? "now");
  const [changes, setChanges] = useState<Map<string, boolean>>(new Map());
  const [open, setOpen] = useState<"edit" | "remove">();
  const [saved, setSaved] = useState(false);
  const { busy, error: failed, run } = useAction();
  if (error) return <Failed message={error} />;
  if (!data) return <Loading />;
  const back = <a className="btn secondary" href={pageLink(term ? `subjects/${encodeURIComponent(term)}` : "subjects")}>Back to subjects</a>;
  const subject = data.subjects.find((s) => s.id === id);
  if (!subject) return <main className="page"><Notice kind="hold" title="This subject was not found" /><p>{back}</p></main>;
  const before = new Set(subject.students);
  // Only what was ticked here is saved, so an approval made at the same time is kept.
  const changed = [...changes].filter(([s, on]) => on !== before.has(s));
  const picked = new Set(before);
  for (const [s, on] of changed) on ? picked.add(s) : picked.delete(s);
  const pick = (ids: string[], on: boolean) => { setSaved(false); setChanges((old) => { const next = new Map(old); for (const x of ids) next.set(x, on); return next; }); };
  const save = () => void run(async () => {
    await changeSubjectStudents(id, changed.filter(([, on]) => on).map(([s]) => s), changed.filter(([, on]) => !on).map(([s]) => s));
    setChanges(new Map());
    setSaved(true);
  });
  return (
    <main className="page add-records subject-page">
      <PageTitle title={`${subject.code} ${subject.title}`} text={`${subject.semester}. ${countOf(subject.units, "unit")}. ${whenAndWhere(subject)}. ${subject.course ? `Only ${subject.course} can add it.` : "Every program can add it."}`}>
        <div className="buttons">{back}<button type="button" className="btn secondary" onClick={() => setOpen("edit")}>Edit subject</button>
          <button type="button" className="btn danger-outline" onClick={() => setOpen("remove")}><Trash2 size={20} aria-hidden />Remove</button></div></PageTitle>
      <StudentPicker students={data.students} picked={picked} onPick={pick} showPicked={before.size > 0} />
      <div role="alert">{failed && <Notice kind="hold" title={failed} />}</div>
      {saved && !changed.length && <Notice kind="cleared" title="Students saved" live />}
      <button type="button" className="btn large" disabled={busy || !changed.length} onClick={save}><Check size={22} aria-hidden />{changed.length ? `Save ${countOf(changed.length, "change")}` : "Save students"}</button>
      {open === "edit" && <SubjectForm semester={subject.semester} students={data.students} old={subject} onClose={() => setOpen(undefined)} />}
      {open === "remove" && <Confirm title={`Remove ${subject.code}?`} action="Remove subject" danger onYes={async () => { await deleteSubject(id); goTo("subjects"); }} onClose={() => setOpen(undefined)}>Students will not see {subject.title} anymore. This works only when nobody is in it.</Confirm>}
    </main>
  );
}
