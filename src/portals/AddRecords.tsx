import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { today } from "../data/checks";
import { addRecords, getOfficeStudents } from "../data/clearanceService";
import { OFFICE_TEXT } from "../data/offices";
import type { OfficeId } from "../data/types";
import { countOf } from "../shared/format";
import { useAction, useData } from "../shared/hooks";
import { PageTitle } from "../shared/list";
import { pageLink } from "../shared/route";
import { StudentPicker } from "../shared/StudentPicker";
import { Loading, Notice } from "../shared/ui";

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
  const pick = (ids: string[], on: boolean) => setPicked((old) => {
    const next = new Map(old);
    for (const x of ids) if (!on) next.delete(x); else if (!next.has(x)) next.set(x, first(office));
    return next;
  });
  const setValue = (x: string, value: string) => setPicked((old) => new Map(old).set(x, value));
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
        <StudentPicker students={students} picked={picked} onPick={pick} start={id} extra={(s) => office === "dean"
          ? <input className="grade" aria-label={`Grade of ${s.name}`} inputMode="decimal" placeholder="Incomplete" value={picked.get(s.id)} onChange={(e) => setValue(s.id, e.target.value)} />
          : office === "csc" && <select className="select" aria-label={`Attendance of ${s.name}`} value={picked.get(s.id)} onChange={(e) => setValue(s.id, e.target.value)}><option value="attended">Attended</option><option value="missed">Missed</option></select>}>
          {office === "dean" && picked.size > 0 && <p className="muted">Leave the grade empty if it is incomplete.</p>}
        </StudentPicker>
        <div role="alert">{failed && <Notice kind="hold" title={failed} />}</div>
        <button className="btn large" disabled={busy || !picked.size}><Plus size={22} aria-hidden />{picked.size ? `${add.button} for ${countOf(picked.size, "student")}` : add.button}</button>
      </form>
    </main>
  );
}

/** What a student gets when first ticked. */
const first = (office: OfficeId) => (office === "csc" ? "attended" : "");
