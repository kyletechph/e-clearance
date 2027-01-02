import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, CircleArrowRight, CircleCheck, Eye, EyeOff, KeyRound, GraduationCap, Lock, LogOut, OctagonAlert, SunMoon, WifiOff, type LucideIcon } from "lucide-react";
import { USES_SAMPLE_DATA, changePassword, currentSession, resetDemo, signIn, signOut } from "../data/clearanceService";
import { OPENS_AFTER, PORTAL_NAMES } from "../data/offices";
import { clearedCount } from "../data/rules";
import { DEMO_PASSWORD } from "../data/sampleData";
import { OFFICES, type OfficeId, type PortalId, type Session, type StepStatus, type StepView, type Student } from "../data/types";
import { dateTime, yearLevel } from "./format";
import { useAction, useIdle, useOnline } from "./hooks";
import { portalLink } from "./route";
import { savedTheme, setTheme, type Theme } from "./theme";

export const STATUS: Record<StepStatus, { label: string; Icon: LucideIcon }> = {
  cleared: { label: "Cleared", Icon: CircleCheck },
  hold: { label: "On Hold", Icon: OctagonAlert },
  next: { label: "Next", Icon: CircleArrowRight },
  locked: { label: "Locked", Icon: Lock },
};

export function StatusTag({ status }: { status: StepStatus }) {
  const { label, Icon } = STATUS[status];
  return <span className={`tag ${status}`}><Icon size={16} aria-hidden />{label}</span>;
}

export function Notice({ kind, title, children, live }: { kind: StepStatus; title: string; children?: ReactNode; live?: boolean }) {
  const { Icon } = STATUS[kind];
  return (
    <div className={`notice ${kind}`} role={live ? "status" : undefined}>
      <Icon size={24} aria-hidden />
      <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
    </div>
  );
}

export function Photo({ student, size }: { student: Student; size: number }) {
  return (
    <svg className="photo" width={size} height={size * 1.2} viewBox="0 0 100 120" role="img" aria-label={`Photo of ${student.name} (placeholder)`}>
      <rect width="100" height="120" rx="8" fill="var(--main-tint)" />
      <path d="M10 120c2-26 14-36 40-36s38 10 40 36z" fill="var(--sheet)" />
      <path d="M42 70h16v18l-8 8-8-8z" fill="var(--line-strong)" />
      <ellipse cx="50" cy="52" rx="19" ry="24" fill="var(--line-strong)" />
      <path d="M29 52c-3-24 8-32 21-32s24 8 21 32c-3-12-8-16-21-16s-18 4-21 16z" fill="var(--muted)" />
      <path d="m42 84 8 12 8-12" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
    </svg>
  );
}

export function StudentHeading({ student, semester, size = 92 }: { student: Student; semester: string; size?: number }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, [student.id]);
  return (
    <div className="student">
      <Photo student={student} size={size} />
      <div>
        <h1 ref={ref} tabIndex={-1}>{student.name}</h1>
        <p className="student-id">{student.id}</p>
        <p>{student.course}, {yearLevel(student.year)}</p>
        <p className="muted">{semester}</p>
      </div>
    </div>
  );
}

export function ProgressBar({ steps }: { steps: StepView[] }) {
  return <div className="bar" aria-hidden>{steps.map((s) => <span key={s.office} className={s.status} />)}</div>;
}

/** The path through the five offices. Cashier and Library share the first place, because either can go first. `mine` is the office looking at the screen. `viewer` is staff who only look. */
export function Steps({ steps, mine, layout, viewer }: { steps: StepView[]; mine?: OfficeId; layout: "slip" | "row"; viewer?: boolean }) {
  const detail = (s: StepView) => {
    if (s.status === "cleared") return dateTime(s.at);
    if (s.status === "hold") return s.reason;
    if (s.status === "locked") return OPENS_AFTER[s.office];
    if (mine) return s.office === mine ? "You can clear this now" : "Student can go now";
    return viewer ? "Student can go now" : "You can go now";
  };
  const done = clearedCount(steps) === OFFICES.length;
  return (
    <div className="steps-box">
    <ol className={`steps ${layout === "slip" ? "down" : "row"}`}>
      {steps.map((s) => {
        const { label } = STATUS[s.status];
        const Icon = s.status === "cleared" ? Check : STATUS[s.status].Icon;
        return (
          <li key={s.office} className={`${s.office} ${s.status}`}>
            <span className="node" aria-hidden><Icon size={20} /></span>
            <div className="step-text"><strong>{PORTAL_NAMES[s.office]}</strong><span>{detail(s)}</span></div>
            <span className={s.status === "cleared" && layout === "slip" ? "stamp" : "step-word"}>{label}</span>
          </li>
        );
      })}
      {layout === "slip" && <li className={`goal ${done ? "next" : "locked"}`}>
        <span className="node" aria-hidden><GraduationCap size={20} /></span>
        <div className="step-text"><strong>Registrar</strong><span>{done ? "Go here to enroll" : "Enroll here when all five are cleared"}</span></div>
      </li>}
    </ol>
    </div>
  );
}

export const ClearedOf = ({ steps }: { steps: StepView[] }) => <>{clearedCount(steps)} of {OFFICES.length} cleared</>;

export function Dialog({ title, onClose, children, className }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={onClose} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** Appears only when loading takes a moment, so fast pages do not flash. */
export const Loading = () => (
  <main className="page loading" role="status"><span className="sr-only">Loading…</span>
    <div className="skeleton title" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
  </main>
);

export function Logo() {
  return <span className="logo" aria-hidden><GraduationCap size={24} /></span>;
}

const THEMES: [Theme, string, string][] = [["auto", "Same as this device", "Changes with your phone or computer"], ["light", "Light", "Dark text on a light page"], ["dark", "Dark", "Easier on the eyes at night"]];

export function AppearanceButton({ className, size = 20 }: { className?: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const [theme, pick] = useState(savedTheme);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}><SunMoon size={size} aria-hidden /><span className="label">Light or dark</span></button>
    {open && <Dialog title="Light or dark" onClose={() => setOpen(false)}>
      <h2>Light or dark</h2>
      <fieldset><legend className="sr-only">Choose how the portal looks</legend>
        {THEMES.map(([value, label, help]) => <label key={value} className="choice"><input type="radio" name="theme" checked={theme === value} onChange={() => { pick(value); setTheme(value); }} /><span><strong>{label}</strong><span>{help}</span></span></label>)}
      </fieldset>
      <div className="buttons"><button type="button" className="btn" onClick={() => setOpen(false)}>Done</button></div>
    </Dialog>}
  </>;
}

/** Shared office computers: staff are signed out after 30 minutes without a click, key or scan. */
function IdleGuard({ onLeave }: { onLeave: () => void }) {
  const { warn, stay } = useIdle(onLeave);
  if (!warn) return null;
  return (
    <Dialog title="Still there?" onClose={stay}>
      <h2>Still there?</h2><p>Nobody has used this page for a while. You will be signed out in less than a minute to keep student records safe.</p>
      <div className="buttons"><button type="button" className="btn" onClick={stay}>Stay signed in</button></div>
    </Dialog>
  );
}

const Offline = () => <div className="offline" role="status"><WifiOff size={20} aria-hidden />No internet. What you see may be old, and changes cannot be saved.</div>;

const PORTALS: PortalId[] = ["student", ...OFFICES, "registrar", "mis"];

/** Shown only with sample data. It disappears when Supabase is connected. */
export function DemoBar({ portal }: { portal: PortalId }) {
  return (
    <div className="demo-bar">
      <label>Demo: portal{" "}
        <select value={portal} onChange={(e) => { location.href = portalLink(e.target.value as PortalId); }}>
          {PORTALS.map((p) => <option key={p} value={p}>{PORTAL_NAMES[p]}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => { if (confirm("Reset all sample data in every portal?")) void resetDemo(); }}>Reset demo</button>
    </div>
  );
}

/** Shows sign in first. Every portal has its own account and its own sign in. */
export function Portal({ portal, children }: { portal: PortalId; children: (session: Session, leave: () => void) => ReactNode }) {
  const [session, setSession] = useState(() => currentSession(portal));
  const [idle, setIdle] = useState(false);
  const online = useOnline();
  const leave = () => { void signOut(portal).then(() => setSession(null)); };
  const enter = (s: Session) => { setIdle(false); setSession(s); };
  useEffect(() => { document.title = `${PORTAL_NAMES[portal]} | NwSSU`; }, [portal]);
  return (
    <div className={`portal ${portal === "student" ? "for-student" : "for-staff"}`}>
      {USES_SAMPLE_DATA && <DemoBar portal={portal} />}
      {!USES_SAMPLE_DATA && !online && <Offline />}
      {session && portal !== "student" && <IdleGuard onLeave={() => { setIdle(true); leave(); }} />}
      {!session ? <SignIn portal={portal} idle={idle} onDone={enter} />
        : session.mustChange ? <FirstPassword portal={portal} name={session.name} onDone={setSession} onLeave={leave} />
        : children(session, leave)}
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (s: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} />
      <button type="button" aria-pressed={show} aria-label="Show password" onClick={() => setShow(!show)}>{show ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}{show ? "Hide" : "Show"}</button>
    </div>
  );
}

function PasswordForm({ portal, first, onDone, cancel }: { portal: PortalId; first?: boolean; onDone: (s: Session) => void; cancel: ReactNode }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void run(async () => onDone(await changePassword(portal, current, next))); }}>
      <h2>{first ? "Choose your own password" : "Change password"}</h2>
      {first && <p>You signed in with a temporary password. Choose one that only you know.</p>}
      <div className="field"><label htmlFor="current">{first ? "Temporary password" : "Current password"}</label><PasswordInput id="current" value={current} onChange={setCurrent} autoComplete="current-password" /></div>
      <div className="field"><label htmlFor="next">New password</label><span className="help">Use 8 or more characters.</span><PasswordInput id="next" value={next} onChange={setNext} autoComplete="new-password" /></div>
      <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
      <div className="buttons"><button className="btn" disabled={busy}>Save password</button>{cancel}</div>
    </form>
  );
}

function FirstPassword({ portal, name, onDone, onLeave }: { portal: PortalId; name: string; onDone: (s: Session) => void; onLeave: () => void }) {
  return (
    <main className="sign-in">
      <div className="sign-in-brand"><Logo /><h1>Welcome, {name.split(" ")[0]}</h1><p>Northwest Samar State University</p></div>
      <PasswordForm portal={portal} first onDone={onDone} cancel={<button type="button" className="btn secondary" onClick={onLeave}>Sign out</button>} />
    </main>
  );
}

export function ChangePasswordButton({ portal, className = "btn secondary" }: { portal: PortalId; className?: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => { setOpen(true); setDone(false); }}><KeyRound size={20} aria-hidden />Change password</button>
    {open && <Dialog title="Change password" onClose={() => setOpen(false)}>
      {done ? <><Notice kind="cleared" title="Password changed" live>Use the new one next time you sign in.</Notice><div className="buttons"><button type="button" className="btn" onClick={() => setOpen(false)}>Done</button></div></>
        : <PasswordForm portal={portal} onDone={() => setDone(true)} cancel={<button type="button" className="btn secondary" onClick={() => setOpen(false)}>Cancel</button>} />}
    </Dialog>}
  </>;
}

const DEMO_STUDENTS = [["2026-9305-1", "Liza, not started"], ["2025-9142-1", "Ana, SBO is next"], ["2025-9264-1", "Grace, on hold"], ["2024-9187-1", "Marco, complete"]];

function SignIn({ portal, idle, onDone }: { portal: PortalId; idle: boolean; onDone: (s: Session) => void }) {
  const isStudent = portal === "student";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const { busy, error, setError, run } = useAction();
  const enter = (u: string, p: string) => void run(async () => onDone(await signIn(portal, u, p)));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return setError(isStudent ? "Enter your student ID and password." : "Enter your username and password.");
    enter(username, password);
  };
  return (
    <main className="sign-in">
      <div className="sign-in-brand"><Logo /><h1>{isStudent ? "NwSSU Student Portal" : portal === "mis" ? "MIS Admin" : `${PORTAL_NAMES[portal]} Portal`}</h1><p>Northwest Samar State University</p></div>
      <form onSubmit={submit} noValidate>
        <h2>Sign in</h2>
        {idle && !error && <Notice kind="locked" title="You were signed out" live>Nobody used this page for 30 minutes.</Notice>}
        <label className="field">{isStudent ? "Student ID" : "Username"}
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" placeholder={isStudent ? "2026-0000-1" : undefined} />
        </label>
        <div className="field"><label htmlFor="password">Password</label>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </div>
        <button type="button" className="link forgot" onClick={() => setForgot(true)}>Forgot password?</button>
        <div role="alert">{error && <Notice kind="hold" title={error} />}</div>
        <button className="btn large" disabled={busy}>Sign in</button>
        {USES_SAMPLE_DATA && <div className="demo-accounts">
          <p>Demo accounts. The password for all of them is <strong>{DEMO_PASSWORD}</strong>.</p>
          <div>
            {(isStudent ? DEMO_STUDENTS : [[portal, `Sign in as ${PORTAL_NAMES[portal]}`]]).map(([id, label]) => (
              <button type="button" key={id} className="btn secondary" disabled={busy} onClick={() => enter(id, DEMO_PASSWORD)}>{label}</button>
            ))}
          </div>
        </div>}
      </form>
      {forgot && <Dialog title="Forgot password" onClose={() => setForgot(false)}>
        <h2>Forgot your password?</h2>
        <p>{portal === "mis" ? "Ask another MIS admin to reset it." : "Bring your school ID to the MIS Office. They will give you a new password."}</p>
        <div className="buttons"><button type="button" className="btn" onClick={() => setForgot(false)}>Back to sign in</button></div>
      </Dialog>}
    </main>
  );
}

export function StaffHeader({ portal, session, onSignOut, children }: { portal: PortalId; session: Session; onSignOut: () => void; children?: ReactNode }) {
  return (
    <header className="staff-header">
      <div className="inner">
        <Logo />
        <div className="office-name"><span>Northwest Samar State University</span><strong>{PORTAL_NAMES[portal]}</strong></div>
        {children}
        <div className="account"><span>{session.name}</span><AppearanceButton className="quiet theme" /><button type="button" className="quiet" onClick={onSignOut}><LogOut size={20} aria-hidden />Sign out</button></div>
      </div>
    </header>
  );
}

export function Confirm({ title, children, action, danger, onYes, onClose }: { title: string; children: ReactNode; action: string; danger?: boolean; onYes: () => Promise<unknown>; onClose: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Dialog title={title} onClose={onClose}>
      <h2>{title}</h2><p>{children}</p><div role="alert">{error && <Notice kind="hold" title={error} />}</div>
      <div className="buttons"><button type="button" className={`btn ${danger ? "danger" : ""}`} disabled={busy} onClick={() => void run(onYes)}>{action}</button><button type="button" className="btn secondary" onClick={onClose}>Cancel</button></div>
    </Dialog>
  );
}
