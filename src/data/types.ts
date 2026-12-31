export const OFFICES = ["cashier", "library", "sbo", "csc", "dean"] as const;
export type OfficeId = (typeof OFFICES)[number];
export type PortalId = OfficeId | "student" | "registrar";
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
  steps: StepView[];
}

export interface OfficeStudentView extends ClearanceView {
  records: OfficeRecord[];
}

export interface Session {
  portal: PortalId;
  username: string;
  name: string;
}
