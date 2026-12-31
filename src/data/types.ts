export const OFFICES = ["cashier", "library", "sbo", "csc", "dean"] as const;
export type OfficeId = (typeof OFFICES)[number];
export type PortalId = OfficeId | "student" | "registrar" | "mis";
export type StepStatus = "cleared" | "hold" | "next" | "locked";

export interface Student {
  id: string;
  name: string;
  program: string;
  course: string;
  year: number;
  section: string;
  email: string;
  phone: string;
}

/** A decision an office made. No saved step means the office has not decided yet. */
export interface SavedStep {
  studentId: string;
  semester: string;
  office: OfficeId;
  status: "cleared" | "hold";
  reason?: string;
  at: string;
  by: string;
  /** What was here before, so a mistake can be undone for a few seconds. */
  previous?: Omit<SavedStep, "previous"> | null;
}

/** One line in an office's own records: a fee, a book, a fine, an event or a grade. */
export interface OfficeRecord {
  id: string;
  office: OfficeId;
  studentId: string;
  /** The semester it was added in. */
  semester: string;
  title: string;
  info: string;
  ok: boolean;
  state: string;
  amount?: number;
  paid?: number;
  units?: number;
  grade?: number;
  note?: string;
}

/** One record for one or many students. The value is a grade for the Dean, or attended or missed for CSC. */
export interface NewRecord {
  title: string;
  date?: string;
  amount?: number;
  units?: number;
  paid?: boolean;
  students: { id: string; value: string }[];
}

export interface StepView {
  office: OfficeId;
  status: StepStatus;
  reason?: string;
  at?: string;
  by?: string;
  /** Set after a new decision: this office can undo it until this time. */
  undoUntil?: number;
}

export interface ClearanceView {
  student: Student;
  semester: string;
  /** False when MIS closed clearance. Offices cannot decide until it opens again. */
  open: boolean;
  steps: StepView[];
}

export interface OfficeStudentView extends ClearanceView {
  records: OfficeRecord[];
}

export interface Session {
  portal: PortalId;
  username: string;
  name: string;
  /** Signed in with a temporary password, so they must choose their own first. */
  mustChange?: boolean;
}

/** Dates are written like 2027-01-22. */
export interface Semester { name: string; opens: string; closes: string; classesStart: string }
export interface Announcement { id: string; title: string; body: string; sender: string; course: string | null; postOn: string }

export interface StudentPortalView extends ClearanceView {
  fees: OfficeRecord[];
  grades: OfficeRecord[];
  gradesOpen: boolean;
  dates: Semester | null;
  announcements: Announcement[];
}

// ---------- MIS ----------

/** new: has never signed in. none: a student without a login. */
export type AccountState = "active" | "new" | "disabled" | "none";
export interface MisStudent { student: Student; account: AccountState; lastSignIn?: string; steps: StepView[] }
export interface StaffAccount { username: string; name: string; portal: PortalId; account: AccountState; lastSignIn?: string }
export interface SemesterRow extends Semester { current: boolean; completed: number }
export interface PortalSettings { semester: string; clearanceOpen: boolean; gradesOpen: boolean }
export type ActivityKind = "cleared" | "hold" | "undo" | "record" | "account" | "portal";
export interface Activity { id: string; at: string; who: string; portal: PortalId; kind: ActivityKind; what: string; studentId?: string }
export interface NewLogin { username: string; password: string }
