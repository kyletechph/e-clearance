import { useState, type ReactNode } from "react";
import type { Student } from "../data/types";
import { countOf } from "./format";
import { SearchBox, matches } from "./list";

const SHOWN = 100;

/** Tick one student or a whole class. `extra` is shown beside a ticked student. */
export function StudentPicker({ students, picked, onPick, start = "", showPicked = false, extra, children }: {
  students: Student[]; picked: { has: (id: string) => boolean; size: number }; onPick: (ids: string[], on: boolean) => void;
  start?: string; showPicked?: boolean; extra?: (s: Student) => ReactNode; children?: ReactNode;
}) {
  const [query, setQuery] = useState(start);
  const [group, setGroup] = useState({ course: "", year: "", section: "" });
  const [onlyPicked, setOnlyPicked] = useState(showPicked);
  const values = (key: "course" | "year" | "section") => [...new Set(students.map((s) => String(s[key])))].sort();
  const filtered = Boolean(query.trim() || group.course || group.year || group.section);
  const found = onlyPicked ? students.filter((s) => picked.has(s.id)) : !filtered ? [] : students.filter((s) => matches(s, query)
    && (!group.course || s.course === group.course) && (!group.year || String(s.year) === group.year) && (!group.section || s.section === group.section));
  const allPicked = found.length > 0 && found.every((s) => picked.has(s.id));
  const filter = (key: "course" | "year" | "section", label: string) => (
    <select className="select" aria-label={label} value={group[key]} onChange={(e) => { setGroup({ ...group, [key]: e.target.value }); setOnlyPicked(false); }}>
      <option value="">{label}</option>{values(key).map((v) => <option key={v} value={v}>{key === "year" ? `Year ${v}` : key === "section" ? `Section ${v}` : v}</option>)}
    </select>
  );
  return (
    <section className="panel">
      <div className="line-head"><h2>Students</h2><span className="muted" role="status">{countOf(picked.size, "student")} selected</span></div>
      <div className="toolbar"><SearchBox label="Search name or student ID" value={query} onChange={(q) => { setQuery(q); setOnlyPicked(false); }} />
        {filter("course", "All programs")}{filter("year", "All years")}{filter("section", "All sections")}</div>
      <div className="buttons">
        {found.length > 0 && <button type="button" className="btn secondary" onClick={() => onPick(found.map((s) => s.id), !allPicked)}>{allPicked ? "Unselect" : "Select"} all {found.length.toLocaleString("en-US")}</button>}
        {(picked.size > 0 || onlyPicked) && <button type="button" className="btn secondary" aria-pressed={onlyPicked} onClick={() => setOnlyPicked(!onlyPicked)}>{onlyPicked ? "Back to search" : "Show selected"}</button>}
      </div>
      {!found.length && <p className="muted">{onlyPicked ? "No students selected." : filtered ? "No students match." : "Search for a student, or choose a program, year or section."}</p>}
      <ul className="pick">{found.slice(0, SHOWN).map((s) => (
        <li key={s.id}>
          <label className="check"><input type="checkbox" checked={picked.has(s.id)} onChange={(e) => onPick([s.id], e.target.checked)} /><span><strong>{s.name}</strong><span className="muted">{s.id}, {s.course} {s.year}-{s.section}</span></span></label>
          {picked.has(s.id) && extra?.(s)}
        </li>
      ))}</ul>
      {found.length > SHOWN && <p className="muted">Showing the first {SHOWN}. Search or choose a section to see the others.</p>}
      {children}
    </section>
  );
}
