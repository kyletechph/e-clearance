// Pieces used by every page that shows a list.
import { CircleCheck, OctagonAlert, Printer, Search } from "lucide-react";
import type { ReactNode } from "react";
import type { Student } from "../data/types";

export const matches = (s: Student, q: string) => `${s.name} ${s.id}`.toLowerCase().includes(q.trim().toLowerCase());

export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (s: string) => void }) {
  return (
    <label className="search"><Search size={22} aria-hidden /><span className="sr-only">{label}</span>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} />
    </label>
  );
}

export function Table({ columns, rows, empty, onClear }: { columns: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string; onClear?: () => void }) {
  if (!rows.length) return <div className="panel empty"><h2>{empty}</h2>{onClear && <button type="button" className="btn secondary" onClick={onClear}>Clear search and filter</button>}</div>;
  return (
    <table>
      <thead><tr>{columns.map((c, i) => <th key={i} scope="col">{c || <span className="sr-only">Action</span>}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i} data-label={columns[i]}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

export const Name = ({ student }: { student: Student }) => <span className="name-cell"><strong>{student.name}</strong><span>{student.id}</span></span>;
export const State = ({ ok, children }: { ok: boolean; children: ReactNode }) => {
  const Icon = ok ? CircleCheck : OctagonAlert;
  return <span className={`state ${ok ? "cleared" : "hold"}`}><Icon size={20} aria-hidden />{children}</span>;
};
export const PageTitle = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <div className="page-title"><div><h1>{title}</h1><p className="muted">{text}</p></div>{children}</div>
);
export const PrintButton = () => <button type="button" className="btn secondary print" onClick={() => print()}><Printer size={20} aria-hidden />Print list</button>;
