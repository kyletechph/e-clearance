import { CircleCheck, CircleX, ScanBarcode } from "lucide-react";
import { useEffect } from "react";
import { getEnrollmentResult } from "../data/clearanceService";
import { PLACES, PORTAL_NAMES, joinNames } from "../data/offices";
import { isComplete } from "../data/rules";
import { useData, useUsbScanner } from "../shared/hooks";
import { goTo, pageLink, usePage } from "../shared/route";
import { isStudentId } from "../shared/format";
import { ScanPage } from "../shared/ScanPage";
import { Requests, SubjectPage, Subjects } from "./RegistrarOffice";
import { Loading, Notice, Portal, StaffHeader, Steps, StudentHeading } from "../shared/ui";

export function RegistrarPortal() {
  const [page = "scan", id, term] = usePage();
  const on = page === "result" ? "scan" : page === "subject" ? "subjects" : page;
  return (
    <Portal portal="registrar">
      {(session, leave) => (
        <>
          <StaffHeader portal="registrar" session={session} onSignOut={leave}><nav aria-label="Main">
            {[["scan", "Scan"], ["requests", "Requests"], ["subjects", "Subjects"]].map(([to, label]) => <a key={to} href={pageLink(to)} aria-current={on === to ? "page" : undefined}>{label}</a>)}
          </nav></StaffHeader>
          {page === "result" && id ? <Result key={id} id={id} />
            : page === "requests" ? <Requests /> : page === "subjects" ? <Subjects key={id} term={id} /> : page === "subject" && id ? <SubjectPage key={id} id={id} term={term} /> : <ScanPage portal="registrar" />}
        </>
      )}
    </Portal>
  );
}

function Result({ id }: { id: string }) {
  const { data, error } = useData(() => getEnrollmentResult(id), id);
  useUsbScanner((code) => goTo(isStudentId(code) ? `result/${code.trim()}` : "scan"));
  useEffect(() => { scrollTo(0, 0); }, [id]);
  const next = <button type="button" className="btn large" onClick={() => goTo("scan")}><ScanBarcode size={24} aria-hidden />Scan next</button>;
  if (error || data === null) return <main className="page"><Notice kind="hold" title={error ?? `No student found for ${id}`} /><p>{next}</p></main>;
  if (!data) return <Loading />;

  const { steps, student } = data;
  const ok = isComplete(steps);
  const missing = steps.filter((s) => s.status !== "cleared");
  const holds = steps.filter((s) => s.status === "hold");
  const go = holds.length ? holds : steps.filter((s) => s.status === "next");
  const Icon = ok ? CircleCheck : CircleX;
  return (
    <main className="result">
      <div className={`verdict ${ok ? "yes" : "no"}`} role="status">
        <div className="inner"><Icon strokeWidth={1.2} aria-hidden /><p><span>{ok ? "Clearance complete" : "Not complete"}</span><strong>{ok ? "Can enroll" : "Cannot enroll yet"}</strong></p></div>
      </div>
      <div className="page">
        <div className="result-top">
          <StudentHeading student={student} semester={data.semester} size={120} />
          {!ok && (
            <div className="missing">
              <p><strong>Next: Go to {go.map((s) => PLACES[s.office]).join(holds.length ? " and " : " or ")}</strong></p>
              <p>Missing: {joinNames(missing.map((s) => PORTAL_NAMES[s.office]))}</p>
              {holds.map((h) => <p key={h.office} className="hold-text">{PORTAL_NAMES[h.office]} hold: {h.reason}</p>)}
            </div>
          )}
          {next}
        </div>
        <Steps steps={steps} layout="row" viewer />
      </div>
    </main>
  );
}
