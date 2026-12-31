import { Check, OctagonAlert, Plus, ScanBarcode, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { addPayment, getOfficeHistory, getOfficeStudent, getOfficeStudents, markCleared, putOnHold, removeRecord, settleRecord, undoDecision } from "../data/clearanceService";
import { OFFICE_TEXT, OPENS_AFTER, PORTAL_NAMES, joinNames } from "../data/offices";
import { isComplete, waitingFor } from "../data/rules";
import type { OfficeId, OfficeRecord, OfficeStudentView, StepStatus, Student } from "../data/types";
import { dateTime, isStudentId, peso, yearLevel } from "../shared/format";
import { useAction, useData, useSecondsLeft, useUsbScanner } from "../shared/hooks";
import { goTo, pageLink, usePage } from "../shared/route";
import { Name, PageTitle, PrintButton, SearchBox, State, Table, matches } from "../shared/list";
import { AddRecords } from "./AddRecords";
import { ScanPage } from "../shared/ScanPage";
import { ClearedOf, Confirm, Dialog, Loading, Notice, Portal, StaffHeader, StatusTag, Steps, StudentHeading } from "../shared/ui";

export function OfficePortal({ office }: { office: OfficeId }) {
  const [page = "waiting", id] = usePage();
  const tabs = [["waiting", "Waiting"], ["scan", "Scan"], ["records", OFFICE_TEXT[office].menu], ["history", "History"]];
  return (
    <Portal portal={office}>
      {(session, leave) => (
        <>
          <StaffHeader portal={office} session={session} onSignOut={leave}>
            <nav aria-label="Main">
              {tabs.map(([to, label]) => <a key={to} href={pageLink(to)} aria-current={page === to || (page === "record" && to === "scan") || (page === "add" && to === "records") ? "page" : undefined}>{label}</a>)}
            </nav>
          </StaffHeader>
          {page === "scan" ? <ScanPage portal={office} />
            : page === "record" && id ? <StudentRecord key={id} office={office} id={id} />
            : page === "add" ? <AddRecords key={id ?? ""} office={office} id={id} />
            : page === "records" ? <Records office={office} />
            : page === "history" ? <History office={office} />
            : <Waiting office={office} />}
        </>
      )}
    </Portal>
  );
}

const balanceOf = (records: OfficeRecord[]) => records.reduce((t, r) => t + (r.amount ?? 0) - (r.paid ?? 0), 0);

/** What this office's own records say about a student, in a few words. */
function finding(office: OfficeId, records: OfficeRecord[]): { ok: boolean; none?: boolean; text: string; reason: string } {
  // A new student has no fees or grades here yet. That must not look like "No balance".
  if (!records.length && (office === "cashier" || office === "dean")) return { ok: true, none: true, text: office === "cashier" ? "No fees recorded yet" : "No grades recorded yet", reason: "" };
  const open = records.filter((r) => !r.ok);
  if (!open.length) return { ok: true, text: OFFICE_TEXT[office].allGood, reason: "" };
  if (office === "cashier") {
    const owed = peso(balanceOf(records));
    return { ok: false, text: `${owed} unpaid`, reason: `Unpaid balance of ${owed}` };
  }
  const titles = joinNames(open.map((r) => r.title));
  if (office === "library") return { ok: false, text: `“${titles}” not returned`, reason: `Book not returned: “${titles}”` };
  if (office === "sbo") return { ok: false, text: "Unpaid fine", reason: `Unpaid. ${open.map((r) => `${r.title}, ${r.info}`).join(". ")}` };
  if (office === "csc") return { ok: false, text: `Missed ${titles}`, reason: `Missed event: ${titles}` };
  return { ok: false, text: `Incomplete: ${titles}`, reason: `Incomplete grade: ${titles}` };
}

// ---------- list pieces ----------

function Toolbar({ query, onQuery, options, value, onChange }: { query: string; onQuery: (s: string) => void; options: string[]; value: string; onChange: (s: string) => void }) {
  return (
    <div className="toolbar">
      <SearchBox label="Search name or student ID" value={query} onChange={onQuery} />
      <div className="filter" role="group" aria-label="Filter by status">
        {options.map((o) => <button type="button" key={o} aria-pressed={o === value} onClick={() => onChange(o)}>{o === value && <Check size={18} aria-hidden />}{o}</button>)}
      </div>
    </div>
  );
}

// ---------- waiting list ----------

function Waiting({ office }: { office: OfficeId }) {
  const { data, error } = useData(() => getOfficeStudents(office), office);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  if (error) return <main className="page"><Notice kind="hold" title={error} /></main>;
  if (!data) return <Loading />;
  const statusFor = (v: OfficeStudentView) => v.steps.find((s) => s.office === office)!.status;
  const order: StepStatus[] = ["next", "hold", "locked"];
  const FILTERS: Record<string, StepStatus | undefined> = { All: undefined, Ready: "next", "On Hold": "hold", "Not yet": "locked" };
  const all = data.filter((v) => statusFor(v) !== "cleared").sort((a, b) => order.indexOf(statusFor(a)) - order.indexOf(statusFor(b)));
  const shown = all.filter((v) => (!FILTERS[filter] || statusFor(v) === FILTERS[filter]) && matches(v.student, query));
  const ready = all.filter((v) => statusFor(v) === "next").length;
  const first = !OPENS_AFTER[office];
  const name = office === "dean" ? "the Dean" : PORTAL_NAMES[office];
  return (
    <main className="page">
      {data[0] && !data[0].open && <div className="page-notice"><Notice kind="locked" title="Clearance is closed">Nobody can be cleared until MIS opens it.</Notice></div>}
      <PageTitle title={ready ? `${ready} ${ready === 1 ? "student is" : "students are"} ready for ${name}` : `No students are ready for ${name}`}
        text={first ? "Cashier and Library can clear in any order." : `Students appear here as ready after ${office === "sbo" ? "Cashier and Library clear" : office === "csc" ? "SBO clears" : "CSC clears"} them.`}>
        <button type="button" className="btn" onClick={() => goTo("scan")}><ScanBarcode size={22} aria-hidden />Scan barcode</button>
      </PageTitle>
      <Toolbar query={query} onQuery={setQuery} options={first ? ["All", "Ready", "On Hold"] : Object.keys(FILTERS)} value={filter} onChange={setFilter} />
      <Table columns={["Student", "Course and year", "Status", "What the records show", ""]}
        empty={all.length ? "No students match" : "Everyone is cleared here"}
        onClear={all.length ? () => { setQuery(""); setFilter("All"); } : undefined}
        rows={shown.map((v) => {
          const status = statusFor(v), f = finding(office, v.records);
          const saved = v.steps.filter((s) => s.status === "cleared" || s.status === "hold") as { office: OfficeId; status: "cleared" | "hold" }[];
          return { key: v.student.id, cells: [
            <Name student={v.student} />, `${v.student.course}, ${yearLevel(v.student.year)}`, <StatusTag status={status} />,
            status === "locked" ? <span className="muted">Waiting for {joinNames(waitingFor(saved, office).map((o) => PORTAL_NAMES[o]))}</span> : f.none ? <span className="muted">{f.text}</span> : <State ok={f.ok}>{f.text}</State>,
            <a className="link" href={pageLink(`record/${v.student.id}`)} aria-label={`Open record of ${v.student.name}`}>{status === "locked" ? "View" : "Open record"}</a>,
          ] };
        })} />
    </main>
  );
}

// ---------- one student ----------

function StudentRecord({ office, id }: { office: OfficeId; id: string }) {
  const { data, error } = useData(() => getOfficeStudent(office, id), id);
  const { busy, error: failed, run } = useAction();
  const [holding, setHolding] = useState(false);
  const [removing, setRemoving] = useState<OfficeRecord | null>(null);
  const mine = data?.steps.find((s) => s.office === office);
  const undoLeft = useSecondsLeft(mine?.undoUntil ?? 0);
  useUsbScanner((code) => goTo(isStudentId(code) ? `record/${code.trim()}` : "scan"));
  useEffect(() => { scrollTo(0, 0); }, [id]);

  const scanNext = (kind = "") => <button type="button" className={`btn ${kind}`} onClick={() => goTo("scan")}><ScanBarcode size={22} aria-hidden />Scan next</button>;
  if (error || data === null) return <main className="page"><Notice kind="hold" title={error ?? `No student found for ${id}`} /><p>{scanNext()}</p></main>;
  if (!data || !mine) return <Loading />;

  const { student, steps, records } = data;
  const name = PORTAL_NAMES[office], text = OFFICE_TEXT[office], f = finding(office, records);
  const saved = steps.filter((s) => s.status === "cleared" || s.status === "hold") as { office: OfficeId; status: "cleared" | "hold" }[];
  const waiting = joinNames(waitingFor(saved, office).map((o) => PORTAL_NAMES[o]));
  const justNow = undoLeft > 0;
  const locked = mine.status === "locked";
  const undo = justNow && <button type="button" className="btn secondary" disabled={busy} onClick={() => void run(() => undoDecision(office, id))}><Undo2 size={20} aria-hidden />Undo ({undoLeft} {undoLeft === 1 ? "second" : "seconds"} left)</button>;

  const clear = (kind: string) => <button type="button" className={`btn ${kind}`} disabled={busy || locked} onClick={() => void run(() => markCleared(office, id))}><Check size={24} aria-hidden />Mark as Cleared</button>;
  const hold = (kind: string, label = "Put on Hold") => <button type="button" className={`btn ${kind}`} disabled={busy || locked} onClick={() => setHolding(true)}><OctagonAlert size={20} aria-hidden />{label}</button>;

  let decision: ReactNode;
  if (holding && data.open && !locked && mine.status !== "cleared") {
    decision = <HoldForm initial={mine.reason ?? f.reason} busy={busy} onCancel={() => setHolding(false)}
      onSave={(reason) => void run(() => putOnHold(office, id, reason)).then((ok) => { if (ok) setHolding(false); })} />;
  } else if (mine.status === "cleared") {
    decision = <>
      <Notice kind="cleared" title={`Cleared by ${name}`} live>{dateTime(mine.at)}, {mine.by}.{isComplete(steps) && " Send the student to the Registrar."}</Notice>
      {scanNext("large")}{undo}
    </>;
  } else if (!data.open) {
    decision = <>
      <Notice kind="locked" title="Clearance is closed">Ask MIS to open it. You can still look at records.</Notice>
      {scanNext("large")}
    </>;
  } else if (locked) {
    decision = <>
      <Notice kind="locked" title={`Waiting for ${waiting}`}>{name} can clear this student after {office === "sbo" ? "both Cashier and Library do" : `${office === "csc" ? "SBO" : "CSC"} does`}.</Notice>
      {clear("large")}{hold("danger-outline")}{scanNext("secondary")}
    </>;
  } else if (mine.status === "hold" && justNow) {
    decision = <><Notice kind="hold" title={`On hold by ${name}`} live>{mine.reason}. {dateTime(mine.at)}</Notice>{scanNext("large")}{undo}</>;
  } else {
    decision = <>
      {mine.status === "hold" && <Notice kind="hold" title={`On hold by ${name}`}>{mine.reason}. {dateTime(mine.at)}</Notice>}
      {f.none ? <Notice kind="next" title={f.text}>Check your own files before you decide.</Notice> : f.ok ? <Notice kind="cleared" title={f.text}>From {office === "dean" ? "the Dean’s" : name} records</Notice>
        : mine.status !== "hold" && <Notice kind="hold" title={f.text}>From {office === "dean" ? "the Dean’s" : name} records</Notice>}
      <p className="muted">Check the records, then choose. Scanning does not clear the student.</p>
      {f.ok || mine.status === "hold"
        ? <>{clear(f.ok ? "large" : "secondary")}{hold("danger-outline", mine.status === "hold" ? "Edit reason" : "Put on Hold")}</>
        : <>{hold("danger large")}{clear("secondary")}</>}
    </>;
  }

  return (
    <main className="page record">
      <section className="panel details">
        <StudentHeading student={student} semester={data.semester} />
        <div className="record-lines">
          <div className="line-head"><h2>{text.checkTitle}</h2><a className="link" href={pageLink(`add/${id}`)}>{text.add.button}</a></div>
          {records.length ? <ul>{records.map((r) => (
            <li key={r.id}><strong>{r.title}</strong><span className="muted">{r.amount !== undefined ? peso(r.amount) : r.info}</span>
              <State ok={r.ok}>{r.amount !== undefined && !r.ok ? `${peso(r.amount - r.paid!)} unpaid` : r.state}</State>
              {!r.paid && <button type="button" className="link" aria-label={`Remove ${r.title}`} onClick={() => setRemoving(r)}>Remove</button>}</li>
          ))}</ul> : <p className="muted">Nothing recorded for this student.</p>}
        </div>
      </section>
      <section className="panel decision" aria-label="Decision">
        {decision}
        <div role="alert">{failed && <Notice kind="hold" title={failed} />}</div>
      </section>
      <section className="panel progress"><h2><ClearedOf steps={steps} /></h2><Steps steps={steps} mine={office} layout="row" /></section>
      {removing && <Confirm title={`Remove ${removing.title}?`} action="Remove record" danger onYes={() => removeRecord(office, removing.id).then(() => setRemoving(null))} onClose={() => setRemoving(null)}>Do this only if it was added by mistake. {student.name} will not have this record anymore.</Confirm>}
    </main>
  );
}

function HoldForm({ initial, busy, onSave, onCancel }: { initial: string; busy: boolean; onSave: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState(initial);
  const [missing, setMissing] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim()) return onSave(reason);
    setMissing(true);
    box.current?.focus();
  };
  return (
    <form onSubmit={submit} className="hold-form" noValidate>
      <label className="field">Reason for the hold<span className="help">Required. The student will see this.</span>
        <textarea ref={box} rows={3} maxLength={200} value={reason} aria-invalid={missing} aria-describedby={missing ? "hold-error" : undefined} onChange={(e) => { setReason(e.target.value); setMissing(false); }} />
      </label>
      {missing && <p id="hold-error" className="field-error" role="alert"><OctagonAlert size={18} aria-hidden />Enter a reason to put this student on hold.</p>}
      <button className="btn danger large" disabled={busy}><OctagonAlert size={20} aria-hidden />Put on Hold</button>
      <button type="button" className="btn secondary" onClick={onCancel}>Cancel</button>
    </form>
  );
}

// ---------- office records ----------

function Records({ office }: { office: OfficeId }) {
  const { data, error } = useData(() => getOfficeStudents(office), office);
  const text = OFFICE_TEXT[office];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState<{ student: Student; record?: OfficeRecord; balance: number } | null>(null);
  if (error) return <main className="page"><Notice kind="hold" title={error} /></main>;
  if (!data) return <Loading />;

  const wanted = (ok: boolean) => filter === "All" || (filter === text.fine) === ok;
  const found = data.filter((v) => matches(v.student, query));
  const button = (ok: boolean, who: string, edit: () => void, id: string) => <span className="actions">
    {!ok && <button type="button" className="link" aria-label={`${text.action}, ${who}`} onClick={edit}>{text.action}</button>}
    <a className="link" href={pageLink(`record/${id}`)} aria-label={`Open ${who}`}>Open</a>
  </span>;
  let columns: string[], rows: { key: string; ok: boolean; cells: ReactNode[] }[];
  if (office === "cashier") {
    columns = ["Student", "Total fees", "Paid", "Balance", "State", ""];
    rows = found.map(({ student, records }) => {
      if (!records.length) return { key: student.id, ok: true, cells: [<Name student={student} />, "None", "None", "None", <span className="muted">No fees yet</span>, button(true, student.name, () => {}, student.id)] };
      const total = records.reduce((t, r) => t + r.amount!, 0), balance = balanceOf(records), ok = records.every((r) => r.ok);
      return { key: student.id, ok, cells: [<Name student={student} />, peso(total), peso(total - balance), peso(balance), <State ok={ok}>{ok ? text.fine : text.problem}</State>, button(ok, student.name, () => setEditing({ student, balance }), student.id)] };
    });
  } else {
    columns = ["Student", ...text.columns, "State", ""];
    rows = found.flatMap(({ student, records }) => records.map((r) => ({
      key: r.id, ok: r.ok, cells: [<Name student={student} />, r.title, r.info, <State ok={r.ok}>{r.state}</State>, button(r.ok, `${student.name}, ${r.title}`, () => setEditing({ student, record: r, balance: 0 }), student.id)],
    })));
  }
  const shown = rows.filter((r) => wanted(r.ok)).sort((a, b) => Number(a.ok) - Number(b.ok));
  return (
    <main className="page">
      <PageTitle title={text.menu} text={text.about}><div className="buttons"><PrintButton /><a className="btn" href={pageLink("add")}><Plus size={20} aria-hidden />{text.add.button}</a></div></PageTitle>
      <Toolbar query={query} onQuery={setQuery} options={["All", text.problem, text.fine]} value={filter} onChange={setFilter} />
      <Table columns={columns} rows={shown} empty="No records match" onClear={() => { setQuery(""); setFilter("All"); }} />
      {editing && <UpdateDialog office={office} {...editing} onClose={() => setEditing(null)} />}
    </main>
  );
}

function UpdateDialog({ office, student, record, balance, onClose }: { office: OfficeId; student: Student; record?: OfficeRecord; balance: number; onClose: () => void }) {
  const text = OFFICE_TEXT[office];
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const [first, setFirst] = useState(office === "cashier" ? balance.toFixed(2) : office === "library" ? today : "");
  const [second, setSecond] = useState(office === "library" ? "Good" : "");
  const { busy, error, run } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const work = office === "cashier" ? () => addPayment(student.id, Number(first.replace(/PHP|,|\s/gi, "")), second) : () => settleRecord(office, record!.id, first, second);
    if (await run(work)) onClose();
  };
  return (
    <Dialog title={text.dialog} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div><h2>{text.dialog}</h2><p className="muted">{student.name}. {record ? `${record.title}, ${record.info}` : `Balance: ${peso(balance)}`}</p></div>
        <label className="field">{text.fields[0]}<input value={first} onChange={(e) => setFirst(e.target.value)} inputMode={office === "cashier" || office === "dean" ? "decimal" : undefined} /></label>
        <label className="field">{text.fields[1]}<input value={second} onChange={(e) => setSecond(e.target.value)} /></label>
        <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
        <p>This updates the record only. You still need to mark the student as cleared.</p>
        <div className="buttons"><button className="btn" disabled={busy}>{text.action}</button><button type="button" className="btn secondary" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

// ---------- history ----------

function History({ office }: { office: OfficeId }) {
  const { data, error } = useData(() => getOfficeHistory(office), office);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  if (error) return <main className="page"><Notice kind="hold" title={error} /></main>;
  if (!data) return <Loading />;
  const shown = data.filter(({ student, step }) => matches(student, query) && (filter === "All" || (filter === "Cleared") === (step.status === "cleared")));
  return (
    <main className="page">
      <PageTitle title={`${PORTAL_NAMES[office]} history`} text="Everyone this office cleared or put on hold."><PrintButton /></PageTitle>
      <Toolbar query={query} onQuery={setQuery} options={["All", "Cleared", "On Hold"]} value={filter} onChange={setFilter} />
      <Table columns={["Student", "Course and year", "Status", "Reason", "Date and time", "Staff"]}
        empty={data.length ? "No students match" : "Nothing here yet"} onClear={data.length ? () => { setQuery(""); setFilter("All"); } : undefined}
        rows={shown.map(({ student, step }) => ({ key: student.id, cells: [
          <Name student={student} />, `${student.course}, ${yearLevel(student.year)}`, <StatusTag status={step.status} />,
          step.reason ? <span className="hold-text">{step.reason}</span> : <span className="muted">None</span>, dateTime(step.at), step.by,
        ] }))} />
    </main>
  );
}
