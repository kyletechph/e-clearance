import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { today } from "../data/checks";
import { addRecords, getOfficeStudents } from "../data/clearanceService";
import { OFFICE_TEXT } from "../data/offices";
import type { OfficeId } from "../data/types";
import { countOf } from "../shared/format";
import { useAction, useData } from "../shared/hooks";
import { SearchBox, matches, PageTitle } from "../shared/list";
import { pageLink } from "../shared/route";
import { Loading, Notice } from "../shared/ui";

const SHOWN = 100;

/** Fill in a record once, then tick one student or a whole class. */
export function AddRecords({ office, id }: { office: OfficeId; id?: string }) {
  const { data, error } = useData(() => getOfficeStudents(office), office);
  const { add, menu } = OFFICE_TEXT[office];
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(office === "csc" ? today() : "");
  const [amount, setAmount] = useState("");
  const [units, setUnits] = useState("3");
  const [paid, setPaid] = useState(false);
  const [picked, setPicked] = useState<Map<string, string>>(() => new Map(id ? [[id, first(office)]] : []));
  const [query, setQuery] = useState(id ?? "");
  const [group, setGroup] = useState({ course: "", year: "", section: "" });
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [done, setDone] = useState<{ added: number; skipped: number; title: string }>();
  const { busy, error: failed, run } = useAction();
  if (error) return <main className="page"><Notice kind="hold" title={error} /></main>;
  if (!data) return <Loading />;

  const back = <a className="btn secondary" href={pageLink("records")}>Back to {menu.toLowerCase()}</a>;
  if (done) return (
    <main className="page add-records"><h1>{add.button}</h1><section className="panel form">
      {done.added > 0 && <Notice kind="cleared" title={`${done.title} added for ${countOf(done.added, "student")}`} live>Their clearance did not change.</Notice>}
      {done.skipped > 0 && <Notice kind="next" title={`${countOf(done.skipped, "student")} skipped`} live>They already have {done.title}.</Notice>}
      <div className="buttons"><button type="button" className="btn" onClick={() => { setDone(undefined); setTitle(""); setAmount(""); setPicked(new Map([...picked.keys()].map((k) => [k, first(office)]))); }}><Plus size={20} aria-hidden />Add another for the same students</button>{back}</div>
    </section></main>
  );

  const students = data.map((v) => v.student);
  const values = (key: "course" | "year" | "section") => [...new Set(students.map((s) => String(s[key])))].sort();
  const filtered = Boolean(query.trim() || group.course || group.year || group.section);
  const found = onlyPicked ? students.filter((s) => picked.has(s.id)) : !filtered ? [] : students.filter((s) => matches(s, query)
    && (!group.course || s.course === group.course) && (!group.year || String(s.year) === group.year) && (!group.section || s.section === group.section));
  const allPicked = found.length > 0 && found.every((s) => picked.has(s.id));
  const pick = (ids: string[], on: boolean) => setPicked((old) => {
    const next = new Map(old);
    for (const x of ids) if (!on) next.delete(x); else if (!next.has(x)) next.set(x, first(office));
    return next;
  });
  const setValue = (x: string, value: string) => setPicked((old) => new Map(old).set(x, value));
  const filter = (key: "course" | "year" | "section", label: string) => (
    <select className="select" aria-label={label} value={group[key]} onChange={(e) => { setGroup({ ...group, [key]: e.target.value }); setOnlyPicked(false); }}>
      <option value="">{label}</option>{values(key).map((v) => <option key={v} value={v}>{key === "year" ? `Year ${v}` : key === "section" ? `Section ${v}` : v}</option>)}
    </select>
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const result = await addRecords(office, {
        title, date: date || undefined, amount: amount.trim() ? Number(amount.replace(/PHP|,|\s/gi, "")) : undefined, units: Number(units) || undefined, paid,
        students: [...picked].map(([studentId, value]) => ({ id: studentId, value })),
      });
      setDone({ ...result, title: title.trim() });
      scrollTo(0, 0);
    });
  };
  return (
    <main className="page add-records">
      <PageTitle title={add.button} text={`For ${data[0]?.semester ?? "this semester"}. This does not clear or hold anyone.`}>{back}</PageTitle>
      <form noValidate onSubmit={submit}>
        <section className="panel">
          <div className="two">
            <label className="field">{add.title}<input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder={add.example} autoComplete="off" /></label>
            {(office === "library" || office === "csc") && <label className="field">{office === "library" ? "Due date" : "Date of the event"}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
            {(office === "cashier" || office === "sbo") && <label className="field">Amount in PHP<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" /></label>}
            {office === "dean" && <label className="field">Units<input inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} autoComplete="off" /></label>}
          </div>
          {office === "sbo" && <label className="check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /><span>Already paid</span></label>}
        </section>
        <section className="panel">
          <div className="line-head"><h2>Students</h2><span className="muted" role="status">{countOf(picked.size, "student")} selected</span></div>
          <div className="toolbar"><SearchBox label="Search name or student ID" value={query} onChange={(q) => { setQuery(q); setOnlyPicked(false); }} />
            {filter("course", "All programs")}{filter("year", "All years")}{filter("section", "All sections")}</div>
          <div className="buttons">
            {found.length > 0 && <button type="button" className="btn secondary" onClick={() => pick(found.map((s) => s.id), !allPicked)}>{allPicked ? "Unselect" : "Select"} all {found.length.toLocaleString("en-US")}</button>}
            {picked.size > 0 && <button type="button" className="btn secondary" aria-pressed={onlyPicked} onClick={() => setOnlyPicked(!onlyPicked)}>{onlyPicked ? "Back to search" : "Show selected"}</button>}
          </div>
          {!found.length && <p className="muted">{onlyPicked ? "No students selected." : filtered ? "No students match." : "Search for a student, or choose a program, year or section."}</p>}
          <ul className="pick">{found.slice(0, SHOWN).map((s) => (
            <li key={s.id}>
              <label className="check"><input type="checkbox" checked={picked.has(s.id)} onChange={(e) => pick([s.id], e.target.checked)} /><span><strong>{s.name}</strong><span className="muted">{s.id}, {s.course} {s.year}-{s.section}</span></span></label>
              {picked.has(s.id) && office === "dean" && <input className="grade" aria-label={`Grade of ${s.name}`} inputMode="decimal" placeholder="Incomplete" value={picked.get(s.id)} onChange={(e) => setValue(s.id, e.target.value)} />}
              {picked.has(s.id) && office === "csc" && <select className="select" aria-label={`Attendance of ${s.name}`} value={picked.get(s.id)} onChange={(e) => setValue(s.id, e.target.value)}><option value="attended">Attended</option><option value="missed">Missed</option></select>}
            </li>
          ))}</ul>
          {found.length > SHOWN && <p className="muted">Showing the first {SHOWN}. Search or choose a section to see the others.</p>}
          {office === "dean" && picked.size > 0 && <p className="muted">Leave the grade empty if it is incomplete.</p>}
        </section>
        <div role="alert">{failed && <Notice kind="hold" title={failed} />}</div>
        <button className="btn large" disabled={busy || !picked.size}><Plus size={22} aria-hidden />{picked.size ? `${add.button} for ${countOf(picked.size, "student")}` : add.button}</button>
      </form>
    </main>
  );
}

/** What a student gets when first ticked. */
const first = (office: OfficeId) => (office === "csc" ? "attended" : "");
