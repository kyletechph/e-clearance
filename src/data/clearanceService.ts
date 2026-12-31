// The one door to all data. Screens import only from here.
// With a Supabase project in .env.local it uses Supabase. Without one it uses sample data in this browser.
import * as sample from "./sampleService";
import { connectSupabase } from "./supabaseService";

export type ClearanceService = typeof sample;

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const USES_SAMPLE_DATA = !(url && key);
const service: ClearanceService = url && key ? connectSupabase(url, key) : sample;

export const {
  subscribe, resetDemo, currentSession, signIn, signOut, changePassword,
  getMyPortal, findStudent, getOfficeStudent, getOfficeStudents, getOfficeHistory, getEnrollmentResult,
  markCleared, putOnHold, undoDecision, addPayment, settleRecord, addRecords, removeRecord,
  getPermanentRecord, getAccountActivity, sendRequest, cancelRequest,
  getRequests, decideRequest, getSubjects, saveSubject, deleteSubject, changeSubjectStudents,
  getSettings, getMisStudents, getMisStudent, getStaff, getSemesters, getAnnouncements, getActivity,
  addStudents, editStudent, addStaff, editStaff, resetPassword, setDisabled,
  saveDates, addSemester, setService, setMaxUnits, saveAnnouncement, deleteAnnouncement,
} = service;
