import { Camera, CameraOff, ScanBarcode, UserX } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { findStudent } from "../data/clearanceService";
import type { OfficeId } from "../data/types";
import { isStudentId } from "./format";
import { useUsbScanner } from "./hooks";
import { readBarcode } from "./readBarcode";
import { goTo } from "./route";
import { Notice } from "./ui";

type Problem = { kind: "missing"; id: string } | { kind: "unreadable" } | { kind: "typed" } | { kind: "error"; text: string };

export function ScanPage({ portal }: { portal: OfficeId | "registrar" }) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const registrar = portal === "registrar";

  // A scan only opens the record. It never clears anyone.
  const open = async (code: string, scanned: boolean) => {
    if (busy.current) return;
    const id = code.trim();
    if (!isStudentId(id)) {
      setProblem({ kind: scanned ? "unreadable" : "typed" });
      if (scanned) setTyped("");
      return input.current?.focus();
    }
    busy.current = true;
    try {
      if (await findStudent(portal, id)) return goTo(`${registrar ? "result" : "record"}/${id}`);
      setTyped(id);
      setProblem({ kind: "missing", id });
      input.current?.select();
    } catch (e) {
      setProblem({ kind: "error", text: (e as Error).message });
    } finally {
      busy.current = false;
    }
  };
  useUsbScanner((code) => void open(code, true));
  // Do not open the keyboard on phones, where the camera is the main way to scan.
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) input.current?.focus(); }, []);

  return (
    <main className="page scan">
      <CameraView onRead={(code) => void open(code, true)} />
      <section className="panel">
        <h1>Scan student barcode</h1>
        <p className="muted">Use the camera or a USB scanner. {registrar ? "The enrollment result" : "The student’s record"} opens automatically.</p>
        <div role="alert">
          {problem?.kind === "missing" && <div className="notice hold"><UserX size={24} aria-hidden /><div><strong>No student found for {problem.id}</strong><p>Check the number on the student’s ID, then scan or type it again.</p></div></div>}
          {problem?.kind === "unreadable" && <div className="notice next"><ScanBarcode size={24} aria-hidden /><div><strong>Could not read the barcode</strong><p>Turn up the phone’s brightness and hold it steady, or type the student ID.</p></div></div>}
          {problem?.kind === "typed" && <Notice kind="next" title="Type the full student ID">It looks like 2026-0000-1.</Notice>}
          {problem?.kind === "error" && <Notice kind="hold" title={problem.text} />}
        </div>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); void open(typed, false); }}>
          <label className="field">Or type the student ID
            <input ref={input} data-scan-input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="2026-0000-1" inputMode="text" autoComplete="off" spellCheck={false} />
          </label>
          <button className="btn large">{registrar ? "Check clearance" : "Open record"}</button>
        </form>
      </section>
    </main>
  );
}

function CameraView({ onRead }: { onRead: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "blocked" | "none">("starting");
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const read = useRef(onRead);
  read.current = onRead;

  useEffect(() => {
    let live = true, stream: MediaStream | undefined, next = 0, last = "", lastAt = 0;
    setState("starting");
    setSlow(false);
    if (!navigator.mediaDevices?.getUserMedia) { setState("none"); return; }
    const canvas = document.createElement("canvas");
    const brush = canvas.getContext("2d", { willReadFrequently: true })!;
    const slowTimer = setTimeout(() => setSlow(true), 20_000);

    const look = () => {
      const v = video.current;
      if (!live) return;
      if (v?.videoWidth) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        brush.drawImage(v, 0, 0);
        const code = readBarcode(brush.getImageData(0, 0, canvas.width, canvas.height));
        if (code && (code !== last || Date.now() - lastAt > 3000)) {
          last = code;
          lastAt = Date.now();
          read.current(code);
        }
      }
      next = window.setTimeout(look, 100);
    };

    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }).then(async (s) => {
      if (!live || !video.current) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      video.current.srcObject = s;
      await video.current.play();
      if (!live) return;
      setState("on");
      look();
    }).catch((e: Error) => { if (live) setState(e.name === "NotAllowedError" ? "blocked" : "none"); });
    return () => {
      live = false;
      clearTimeout(slowTimer);
      clearTimeout(next);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  const off = state === "blocked" || state === "none";
  return (
    <section className={`camera ${state}`} aria-label="Camera">
      <video ref={video} muted playsInline hidden={off} />
      {off ? (
        <div className="camera-off">
          <CameraOff size={56} strokeWidth={1.5} aria-hidden />
          <h2>{state === "blocked" ? "Camera is blocked" : "No camera available"}</h2>
          <p>{state === "blocked" ? "Allow camera access in your browser settings. You can also use the USB scanner or type the student ID." : "Use the USB scanner or type the student ID."}</p>
          <button type="button" className="btn on-dark" onClick={() => setAttempt((n) => n + 1)}><Camera size={20} aria-hidden />Try camera again</button>
        </div>
      ) : (
        <>
          <div className="frame" aria-hidden>{state === "starting" && <ScanBarcode size={56} strokeWidth={1.5} />}</div>
          <p className="camera-hint">{slow ? "Not scanning? Turn up the phone’s brightness, or type the student ID." : "Hold the barcode inside the frame"}</p>
        </>
      )}
    </section>
  );
}
