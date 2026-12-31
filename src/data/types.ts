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
  /** The semester that has classes now. The subjects below are for it. */
  classSemester: string;
  subjects: Subject[];
  /** Subjects this student can still ask to add. */
  offered: Subject[];
  requests: StudentRequest[];
  services: StudentServices;
  maxUnits: number;
}

// ---------- subjects and requests ----------

export interface Subject {
  id: string;
  semester: string;
  code: string;
  title: string;
  units: number;
  schedule: string;
  room: string;
  /** Only this program can add it. Null means every program. */
  course: string | null;
}
export type NewSubject = Omit<Subject, "id"> & { id?: string };
export interface SubjectRow extends Subject { students: string[] }

export type RequestKind = "add" | "drop" | "petition" | "shift";
export type RequestStatus = "waiting" | "approved" | "declined" | "cancelled";
export interface StudentRequest {
  id: string;
  studentId: string;
  kind: RequestKind;
  subjectId?: string;
  /** The subject, or the program for a shift. */
  title: string;
  reason: string;
  status: RequestStatus;
  /** What the Registrar wrote back. */
  note: string;
  at: string;
  decidedAt?: string;
  decidedBy?: string;
}
export interface NewRequest { kind: RequestKind; subjectId?: string; title?: string; reason?: string }
export interface RequestRow extends StudentRequest { student: Student }
export interface StudentServices { addDrop: boolean; petition: boolean; shift: boolean }

/** One grade in the permanent record. The term is when the subject was taken. */
export interface PastGrade { term: string; title: string; units: number; grade?: number }
/** reset: MIS gave a new temporary password. */
export interface AccountEvent { id: string; kind: "signed-in" | "password" | "reset"; device: string; at: string; current: boolean }

// ---------- MIS ----------

/** new: has never signed in. none: a student without a login. */
export type AccountState = "active" | "new" | "disabled" | "none";
export interface MisStudent { student: Student; account: AccountState; lastSignIn?: string; steps: StepView[] }
export interface StaffAccount { username: string; name: string; portal: PortalId; account: AccountState; lastSignIn?: string }
export interface SemesterRow extends Semester { current: boolean; completed: number }
export interface PortalSettings { semester: string; clearanceOpen: boolean; gradesOpen: boolean; services: StudentServices; maxUnits: number }
export type ServiceName = "clearance" | "grades" | "add or drop" | "subject petition" | "shift program";
export type ActivityKind = "cleared" | "hold" | "undo" | "record" | "account" | "portal";
export interface Activity { id: string; at: string; who: string; portal: PortalId; kind: ActivityKind; what: string; studentId?: string }
export interface NewLogin { username: string; password: string }
