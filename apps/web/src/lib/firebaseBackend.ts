import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "./firebase";
import {
  AuthUser,
  GrievanceItem,
  MaterialItem,
  NoticeItem,
  PollItem,
  SubjectAttendanceSummary,
  TimetableSlotItem,
} from "../types";

interface StoredUser extends AuthUser {
  password: string;
}

interface StoredAttendanceSession {
  id: string;
  timetableSlotId: string;
  activeNonce: string;
  nonceExpiresAt: number;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  isOpen: boolean;
  createdAt: string;
}

interface StoredAttendanceRecord {
  id: string;
  attendanceSessionId: string;
  studentId: string;
  subjectId: string;
  status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "FLAGGED";
  method: "QR_GEO" | "MANUAL" | "OFFLINE_SYNC";
  deviceHash?: string | null;
  offlineClientId?: string | null;
}

interface StoredPoll extends PollItem {
  votesByUser: Record<string, string>;
}

interface CampusWorkspaceState {
  users: StoredUser[];
  subjects: Array<{ id: string; code: string; name: string; semester: number }>;
  classGroups: Array<{ id: string; name: string; semester: number }>;
  slots: TimetableSlotItem[];
  sessions: StoredAttendanceSession[];
  records: StoredAttendanceRecord[];
  notices: NoticeItem[];
  polls: StoredPoll[];
  materials: MaterialItem[];
  grievances: GrievanceItem[];
  results: Array<{ studentId: string; subjectId: string; examType: string; scored: number; maxScore: number }>;
}

const STORAGE_KEY = "campusos_cloud_state_v1";
const FIRESTORE_DOC_PATH = ["campusos_workspaces", "DIT2026"] as const;

type EventListener = (event: string, payload: unknown) => void;
const listeners = new Set<EventListener>();

export function onFirebaseEvent(listener: EventListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitLocalEvent(event: string, payload: unknown): void {
  for (const l of listeners) {
    l(event, payload);
  }
}

function buildInitialState(): CampusWorkspaceState {
  const classGroup = { id: "cg_cse3a", name: "CSE-3A", semester: 5 };
  const osSub = { id: "sub_os", code: "CS501", name: "Operating Systems", semester: 5 };
  const dbmsSub = { id: "sub_dbms", code: "CS502", name: "Database Management Systems", semester: 5 };
  const cnSub = { id: "sub_cn", code: "CS503", name: "Computer Networks", semester: 5 };

  const admin: StoredUser = {
    id: "u_admin",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "admin@dit.edu",
    password: "Password@123",
    fullName: "Dr. Meera Nair",
    rollOrEmpId: "EMP-001",
    role: "INSTITUTION_ADMIN",
    memberships: [],
  };
  const rao: StoredUser = {
    id: "u_rao",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "rao@dit.edu",
    password: "Password@123",
    fullName: "Prof. Rajesh Rao",
    rollOrEmpId: "EMP-104",
    role: "TEACHER",
    memberships: [],
  };
  const sen: StoredUser = {
    id: "u_sen",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "sen@dit.edu",
    password: "Password@123",
    fullName: "Prof. Ananya Sen",
    rollOrEmpId: "EMP-108",
    role: "TEACHER",
    memberships: [],
  };
  const cr: StoredUser = {
    id: "u_cr",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "arjun.cr@dit.edu",
    password: "Password@123",
    fullName: "Arjun Verma",
    rollOrEmpId: "CSE24-001",
    role: "STUDENT",
    memberships: [{ classGroupId: classGroup.id, className: "CSE-3A", semester: 5, isCR: true }],
  };
  const priya: StoredUser = {
    id: "u_priya",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "priya@dit.edu",
    password: "Password@123",
    fullName: "Priya Sharma",
    rollOrEmpId: "CSE24-014",
    role: "STUDENT",
    memberships: [{ classGroupId: classGroup.id, className: "CSE-3A", semester: 5, isCR: false }],
  };
  const kabir: StoredUser = {
    id: "u_kabir",
    institutionId: "inst_dit",
    institutionName: "Demo Institute of Technology",
    institutionCode: "DIT2026",
    email: "kabir@dit.edu",
    password: "Password@123",
    fullName: "Kabir Mehta",
    rollOrEmpId: "CSE24-022",
    role: "STUDENT",
    memberships: [{ classGroupId: classGroup.id, className: "CSE-3A", semester: 5, isCR: false }],
  };

  const slots: TimetableSlotItem[] = [
    {
      id: "slot_1",
      classGroupId: classGroup.id,
      subjectId: osSub.id,
      teacherId: rao.id,
      dayOfWeek: 1,
      startMinute: 540,
      endMinute: 600,
      room: "LH-204",
      subject: osSub,
      classGroup,
      teacher: { id: rao.id, fullName: rao.fullName, rollOrEmpId: rao.rollOrEmpId },
      sessions: [],
    },
    {
      id: "slot_2",
      classGroupId: classGroup.id,
      subjectId: dbmsSub.id,
      teacherId: sen.id,
      dayOfWeek: 1,
      startMinute: 600,
      endMinute: 660,
      room: "LH-204",
      subject: dbmsSub,
      classGroup,
      teacher: { id: sen.id, fullName: sen.fullName, rollOrEmpId: sen.rollOrEmpId },
      sessions: [],
    },
    {
      id: "slot_3",
      classGroupId: classGroup.id,
      subjectId: cnSub.id,
      teacherId: rao.id,
      dayOfWeek: 2,
      startMinute: 540,
      endMinute: 600,
      room: "LH-206",
      subject: cnSub,
      classGroup,
      teacher: { id: rao.id, fullName: rao.fullName, rollOrEmpId: rao.rollOrEmpId },
      sessions: [],
    },
    {
      id: "slot_4",
      classGroupId: classGroup.id,
      subjectId: osSub.id,
      teacherId: rao.id,
      dayOfWeek: 3,
      startMinute: 660,
      endMinute: 720,
      room: "LH-204",
      subject: osSub,
      classGroup,
      teacher: { id: rao.id, fullName: rao.fullName, rollOrEmpId: rao.rollOrEmpId },
      sessions: [],
    },
    {
      id: "slot_5",
      classGroupId: classGroup.id,
      subjectId: dbmsSub.id,
      teacherId: sen.id,
      dayOfWeek: 4,
      startMinute: 540,
      endMinute: 600,
      room: "Lab-2",
      subject: dbmsSub,
      classGroup,
      teacher: { id: sen.id, fullName: sen.fullName, rollOrEmpId: sen.rollOrEmpId },
      sessions: [],
    },
  ];

  const records: StoredAttendanceRecord[] = [];
  for (let i = 1; i <= 10; i++) {
    records.push({
      id: `rec_cr_${i}`,
      attendanceSessionId: `hist_${i}`,
      studentId: cr.id,
      subjectId: osSub.id,
      status: i <= 9 ? "PRESENT" : "ABSENT",
      method: "QR_GEO",
    });
    records.push({
      id: `rec_priya_${i}`,
      attendanceSessionId: `hist_${i}`,
      studentId: priya.id,
      subjectId: osSub.id,
      status: i <= 7 ? "PRESENT" : "ABSENT",
      method: "QR_GEO",
    });
    records.push({
      id: `rec_kabir_${i}`,
      attendanceSessionId: `hist_${i}`,
      studentId: kabir.id,
      subjectId: osSub.id,
      status: i <= 8 ? "PRESENT" : "ABSENT",
      method: "MANUAL",
    });
  }

  return {
    users: [admin, rao, sen, cr, priya, kabir],
    subjects: [osSub, dbmsSub, cnSub],
    classGroups: [classGroup],
    slots,
    sessions: [],
    records,
    notices: [
      {
        id: "not_1",
        title: "Mid-Semester Exam Schedule Released",
        body: "Mid-semester exams begin on the 18th of next month. Ensure at least 75% attendance across all core courses.",
        isPinned: true,
        createdAt: new Date().toISOString(),
        author: { id: admin.id, fullName: admin.fullName, role: admin.role },
        classGroup: null,
      },
      {
        id: "not_2",
        title: "CSE-3A OS Lab Viva Submission",
        body: "Please upload your OS lab record PDF before Friday 5:00 PM.",
        isPinned: false,
        createdAt: new Date().toISOString(),
        author: { id: cr.id, fullName: cr.fullName, role: cr.role },
        classGroup: { id: classGroup.id, name: classGroup.name },
      },
    ],
    polls: [
      {
        id: "poll_1",
        classGroupId: classGroup.id,
        className: classGroup.name,
        question: "Preferred slot for DBMS extra doubt-clearing session?",
        createdBy: cr.fullName,
        myVoteOptionId: null,
        totalVotes: 0,
        options: [
          { id: "opt_1", label: "Thursday 4:00 PM", votes: 0 },
          { id: "opt_2", label: "Friday 3:00 PM", votes: 0 },
          { id: "opt_3", label: "Saturday 11:00 AM (Online)", votes: 0 },
        ],
        votesByUser: {},
      },
    ],
    materials: [
      {
        id: "mat_1",
        title: "OS Unit 1–3 Deadlocks & Scheduling Notes",
        type: "NOTES",
        year: 2026,
        fileUrl: "https://example.edu/materials/os-unit1-3.pdf",
        upvoteCount: 24,
        subject: osSub,
        uploader: { id: cr.id, fullName: cr.fullName },
      },
      {
        id: "mat_2",
        title: "DBMS 2025 End-Sem PYQ Solved",
        type: "PYQ",
        year: 2025,
        fileUrl: "https://example.edu/materials/dbms-2025-pyq.pdf",
        upvoteCount: 31,
        subject: dbmsSub,
        uploader: { id: priya.id, fullName: priya.fullName },
      },
    ],
    grievances: [
      {
        id: "grv_1",
        type: "CERTIFICATE",
        title: "Bonafide Certificate for Hackathon Travel",
        description: "Need signed bonafide certificate for national hackathon participation next week.",
        status: "IN_REVIEW",
        resolutionNote: null,
        createdAt: new Date().toISOString(),
        requester: { id: priya.id, fullName: priya.fullName, rollOrEmpId: priya.rollOrEmpId },
      },
    ],
    results: [
      { studentId: priya.id, subjectId: osSub.id, examType: "QUIZ_1", scored: 18, maxScore: 20 },
      { studentId: priya.id, subjectId: dbmsSub.id, examType: "QUIZ_1", scored: 12, maxScore: 20 },
      { studentId: priya.id, subjectId: cnSub.id, examType: "QUIZ_1", scored: 16, maxScore: 20 },
    ],
  };
}

let cachedState: CampusWorkspaceState | null = null;

async function loadState(): Promise<CampusWorkspaceState> {
  if (cachedState) return cachedState;

  try {
    const ref = doc(getFirebaseDb(), FIRESTORE_DOC_PATH[0], FIRESTORE_DOC_PATH[1]);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      cachedState = snap.data() as CampusWorkspaceState;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
      return cachedState;
    }
  } catch {
    // Firestore unavailable or rules restricted — use localStorage seamlessly
  }

  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      cachedState = JSON.parse(raw) as CampusWorkspaceState;
      return cachedState;
    } catch {
      // fall through to seed
    }
  }

  cachedState = buildInitialState();
  await saveState(cachedState);
  return cachedState;
}

async function saveState(state: CampusWorkspaceState): Promise<void> {
  cachedState = state;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  try {
    const ref = doc(getFirebaseDb(), FIRESTORE_DOC_PATH[0], FIRESTORE_DOC_PATH[1]);
    await setDoc(ref, state);
  } catch {
    // Keep working seamlessly via localStorage if Firestore write rules are locked
  }
}

function calcMetrics(attended: number, total: number, threshold = 75) {
  if (total === 0) {
    return { percentage: 100, belowThreshold: false, classesNeededForThreshold: 0, safeToSkip: 0 };
  }
  const ratio = threshold / 100;
  const percentage = Number(((attended / total) * 100).toFixed(1));
  const belowThreshold = percentage < threshold;
  const classesNeededForThreshold = belowThreshold
    ? Math.max(0, Math.ceil((ratio * total - attended) / (1 - ratio)))
    : 0;
  const safeToSkip = !belowThreshold
    ? Math.max(0, Math.floor(attended / ratio - total))
    : 0;
  return { percentage, belowThreshold, classesNeededForThreshold, safeToSkip };
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function makeFirebaseToken(userId: string): string {
  return `fb_${userId}`;
}

function getCurrentUser(state: CampusWorkspaceState, token: string | null): StoredUser {
  if (!token) throw new Error("Missing or invalid authorization token");
  const uid = token.startsWith("fb_") ? token.slice(3) : "";
  const user = state.users.find((u) => u.id === uid);
  if (!user) throw new Error("Invalid or expired session — please sign in again");
  return user;
}

function stripPassword(u: StoredUser): AuthUser {
  const { password: _pw, ...rest } = u;
  return rest;
}

function computeSummary(state: CampusWorkspaceState, studentId: string) {
  const map = new Map<string, { subjectId: string; subjectCode: string; subjectName: string; attended: number; total: number }>();
  for (const r of state.records) {
    if (r.studentId !== studentId) continue;
    const sub = state.subjects.find((s) => s.id === r.subjectId);
    if (!sub) continue;
    const entry = map.get(sub.id) ?? {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      attended: 0,
      total: 0,
    };
    entry.total += 1;
    if (r.status === "PRESENT" || r.status === "LATE" || r.status === "EXCUSED") {
      entry.attended += 1;
    }
    map.set(sub.id, entry);
  }
  return {
    threshold: 75,
    subjects: Array.from(map.values()).map((s) => ({ ...s, ...calcMetrics(s.attended, s.total, 75) })) as SubjectAttendanceSummary[],
  };
}

export async function handleFirebaseFallbackRequest<T>(
  path: string,
  init: RequestInit,
  token: string | null
): Promise<T> {
  const state = await loadState();
  const method = (init.method ?? "GET").toUpperCase();
  const body = init.body ? (JSON.parse(init.body as string) as Record<string, any>) : {};
  const [cleanPath, queryString] = path.split("?");
  const query = new URLSearchParams(queryString ?? "");

  if (cleanPath === "/auth/login" && method === "POST") {
    const code = String(body.institutionCode ?? "").toUpperCase();
    const email = String(body.email ?? "").toLowerCase();
    const password = String(body.password ?? "");
    if (code !== "DIT2026") throw new Error("Institution code not found");
    const found = state.users.find((u) => u.email.toLowerCase() === email && u.password === password);
    if (!found) throw new Error("Invalid email or password");
    return { token: makeFirebaseToken(found.id), user: stripPassword(found) } as T;
  }

  if (cleanPath === "/auth/me" && method === "GET") {
    const u = getCurrentUser(state, token);
    return stripPassword(u) as T;
  }

  const user = getCurrentUser(state, token);

  if (cleanPath === "/attendance/my-summary" && method === "GET") {
    return computeSummary(state, user.id) as T;
  }

  if (cleanPath === "/attendance/sessions/active" && method === "GET") {
    const active = state.sessions
      .filter((s) => s.isOpen)
      .map((s) => {
        const slot = state.slots.find((sl) => sl.id === s.timetableSlotId)!;
        return {
          id: s.id,
          classSession: { timetableSlot: slot },
          _count: { records: state.records.filter((r) => r.attendanceSessionId === s.id).length },
        };
      });
    return { sessions: active } as T;
  }

  if (cleanPath === "/attendance/sessions" && method === "POST") {
    if (user.role === "STUDENT") throw new Error("Insufficient permissions");
    const slot = state.slots.find((s) => s.id === body.timetableSlotId);
    if (!slot) throw new Error("Timetable slot not found");
    const nonce = Math.random().toString(36).slice(2, 10);
    const exp = Date.now() + 20_000;
    const sess: StoredAttendanceSession = {
      id: `sess_${Date.now()}`,
      timetableSlotId: slot.id,
      activeNonce: nonce,
      nonceExpiresAt: exp,
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      radiusMeters: body.radiusMeters ?? 100,
      isOpen: true,
      createdAt: new Date().toISOString(),
    };
    state.sessions.unshift(sess);
    await saveState(state);
    const qrToken = btoa(JSON.stringify({ sid: sess.id, nonce, exp }));
    return {
      attendanceSessionId: sess.id,
      classGroupId: slot.classGroupId,
      subjectName: slot.subject.name,
      qrToken,
      expiresAt: new Date(exp).toISOString(),
    } as T;
  }

  const rotateMatch = cleanPath.match(/^\/attendance\/sessions\/([^/]+)\/rotate-nonce$/);
  if (rotateMatch && method === "POST") {
    const sess = state.sessions.find((s) => s.id === rotateMatch[1]);
    if (!sess || !sess.isOpen) throw new Error("Attendance session not found or closed");
    sess.activeNonce = Math.random().toString(36).slice(2, 10);
    sess.nonceExpiresAt = Date.now() + 20_000;
    await saveState(state);
    return {
      qrToken: btoa(JSON.stringify({ sid: sess.id, nonce: sess.activeNonce, exp: sess.nonceExpiresAt })),
      expiresAt: new Date(sess.nonceExpiresAt).toISOString(),
    } as T;
  }

  const closeMatch = cleanPath.match(/^\/attendance\/sessions\/([^/]+)\/close$/);
  if (closeMatch && method === "POST") {
    const sess = state.sessions.find((s) => s.id === closeMatch[1]);
    if (!sess) throw new Error("Attendance session not found");
    sess.isOpen = false;
    await saveState(state);
    return { id: sess.id, isOpen: false } as T;
  }

  const rosterMatch = cleanPath.match(/^\/attendance\/sessions\/([^/]+)\/roster$/);
  if (rosterMatch && method === "GET") {
    const sess = state.sessions.find((s) => s.id === rosterMatch[1]);
    if (!sess) throw new Error("Attendance session not found");
    const slot = state.slots.find((sl) => sl.id === sess.timetableSlotId);
    const students = state.users.filter(
      (u) => u.role === "STUDENT" && u.memberships?.some((m) => m.classGroupId === slot?.classGroupId)
    );
    return {
      attendanceSessionId: sess.id,
      isOpen: sess.isOpen,
      roster: students.map((st) => {
        const rec = state.records.find(
          (r) => r.attendanceSessionId === sess.id && r.studentId === st.id
        );
        return {
          studentId: st.id,
          fullName: st.fullName,
          rollOrEmpId: st.rollOrEmpId,
          status: rec?.status ?? null,
          method: rec?.method ?? null,
        };
      }),
    } as T;
  }

  const manualMatch = cleanPath.match(/^\/attendance\/sessions\/([^/]+)\/mark-manual$/);
  if (manualMatch && method === "POST") {
    const sess = state.sessions.find((s) => s.id === manualMatch[1]);
    if (!sess) throw new Error("Attendance session not found");
    const slot = state.slots.find((sl) => sl.id === sess.timetableSlotId)!;
    const existing = state.records.find(
      (r) => r.attendanceSessionId === sess.id && r.studentId === body.studentId
    );
    if (existing) {
      existing.status = body.status;
      existing.method = "MANUAL";
    } else {
      state.records.push({
        id: `rec_${Date.now()}`,
        attendanceSessionId: sess.id,
        studentId: body.studentId,
        subjectId: slot.subjectId,
        status: body.status,
        method: "MANUAL",
      });
    }
    await saveState(state);
    return { record: existing ?? state.records[state.records.length - 1] } as T;
  }

  if (cleanPath === "/attendance/check-in" && method === "POST") {
    if (user.role !== "STUDENT") throw new Error("Only students can check in");
    let parsed: { sid: string; nonce: string; exp: number };
    try {
      parsed = JSON.parse(atob(String(body.qrToken ?? "")));
    } catch {
      throw new Error("Malformed QR token");
    }
    if (Date.now() > parsed.exp) throw new Error("QR code expired — scan the latest rotating code");
    const sess = state.sessions.find((s) => s.id === parsed.sid && s.isOpen);
    if (!sess) throw new Error("Attendance session is closed or invalid");
    if (sess.activeNonce !== parsed.nonce) throw new Error("QR code has rotated — scan the latest code");
    if (sess.latitude !== null && sess.longitude !== null) {
      if (body.latitude === undefined || body.longitude === undefined) {
        throw new Error("Location is required for geo-fenced check-in");
      }
      const dist = Math.round(haversineM(sess.latitude, sess.longitude, body.latitude, body.longitude));
      if (dist > sess.radiusMeters) {
        throw new Error(`Outside classroom geo-fence (${dist}m away, max ${sess.radiusMeters}m)`);
      }
    }
    const slot = state.slots.find((sl) => sl.id === sess.timetableSlotId)!;
    const dupDevice =
      body.deviceHash &&
      state.records.some(
        (r) => r.attendanceSessionId === sess.id && r.deviceHash === body.deviceHash && r.studentId !== user.id
      );
    const status = dupDevice ? "FLAGGED" : "PRESENT";
    const existing = state.records.find(
      (r) => r.attendanceSessionId === sess.id && r.studentId === user.id
    );
    if (existing) {
      existing.status = status;
    } else {
      state.records.push({
        id: `rec_${Date.now()}`,
        attendanceSessionId: sess.id,
        studentId: user.id,
        subjectId: slot.subjectId,
        status,
        method: "QR_GEO",
        deviceHash: body.deviceHash ?? null,
      });
    }
    await saveState(state);
    const summary = computeSummary(state, user.id);
    const subjectStat = summary.subjects.find((s) => s.subjectId === slot.subjectId);
    if (subjectStat?.belowThreshold) {
      emitLocalEvent("alert:low_attendance", {
        subjectCode: subjectStat.subjectCode,
        percentage: subjectStat.percentage,
        classesNeeded: subjectStat.classesNeededForThreshold,
      });
    }
    return { record: existing ?? state.records[state.records.length - 1], flaggedForReview: Boolean(dupDevice), subjectStat } as T;
  }

  if (cleanPath === "/attendance/offline-sync" && method === "POST") {
    const sess = state.sessions.find((s) => s.id === body.attendanceSessionId);
    if (!sess) throw new Error("Attendance session not found");
    const slot = state.slots.find((sl) => sl.id === sess.timetableSlotId)!;
    const entries = (body.entries ?? []) as Array<{ studentId: string; status: "PRESENT" | "ABSENT" | "LATE"; offlineClientId: string }>;
    for (const e of entries) {
      if (state.records.some((r) => r.offlineClientId === e.offlineClientId)) continue;
      state.records.push({
        id: `rec_${Date.now()}_${Math.random()}`,
        attendanceSessionId: sess.id,
        studentId: e.studentId,
        subjectId: slot.subjectId,
        status: e.status,
        method: "OFFLINE_SYNC",
        offlineClientId: e.offlineClientId,
      });
    }
    await saveState(state);
    return { syncedCount: entries.length, records: [] } as T;
  }

  if (cleanPath === "/timetable" && method === "GET") {
    return { slots: state.slots } as T;
  }

  if (cleanPath === "/timetable/meta" && method === "GET") {
    return {
      classGroups: state.classGroups,
      subjects: state.subjects,
      teachers: state.users.filter((u) => u.role === "TEACHER").map(stripPassword),
    } as T;
  }

  if (cleanPath === "/timetable/slots" && method === "POST") {
    if (user.role !== "INSTITUTION_ADMIN") throw new Error("Only admins can add slots");
    if (body.endMinute <= body.startMinute) throw new Error("End time must be after start time");
    for (const s of state.slots) {
      if (s.dayOfWeek !== body.dayOfWeek) continue;
      if (!(body.startMinute < s.endMinute && body.endMinute > s.startMinute)) continue;
      if (s.classGroupId === body.classGroupId) throw new Error("Class group already has a lecture during this time");
      if (s.teacherId === body.teacherId) throw new Error("Teacher is already scheduled in another class during this time");
      if (s.room.toLowerCase() === String(body.room).toLowerCase()) throw new Error(`Room ${s.room} is already occupied during this time`);
    }
    const cg = state.classGroups.find((c) => c.id === body.classGroupId)!;
    const sub = state.subjects.find((s) => s.id === body.subjectId)!;
    const tch = state.users.find((u) => u.id === body.teacherId)!;
    const created: TimetableSlotItem = {
      id: `slot_${Date.now()}`,
      classGroupId: cg.id,
      subjectId: sub.id,
      teacherId: tch.id,
      dayOfWeek: body.dayOfWeek,
      startMinute: body.startMinute,
      endMinute: body.endMinute,
      room: body.room,
      subject: sub,
      classGroup: cg,
      teacher: { id: tch.id, fullName: tch.fullName, rollOrEmpId: tch.rollOrEmpId },
      sessions: [],
    };
    state.slots.push(created);
    await saveState(state);
    return { slot: created } as T;
  }

  if (cleanPath === "/timetable/substitute" && method === "POST") {
    const slot = state.slots.find((s) => s.id === body.timetableSlotId);
    const subTeacher = state.users.find((u) => u.id === body.substituteTeacherId && u.role === "TEACHER");
    if (!slot || !subTeacher) throw new Error("Slot or substitute teacher not found");
    slot.sessions.unshift({
      id: `cs_${Date.now()}`,
      sessionDate: body.sessionDate,
      status: "SUBSTITUTED",
      substituteTeacher: { id: subTeacher.id, fullName: subTeacher.fullName },
    });
    await saveState(state);
    emitLocalEvent("timetable:substitution", {
      subjectName: slot.subject.name,
      substituteTeacherName: subTeacher.fullName,
    });
    return { session: slot.sessions[0] } as T;
  }

  if (cleanPath === "/notices" && method === "GET") {
    return { notices: state.notices } as T;
  }

  if (cleanPath === "/notices" && method === "POST") {
    const isCR = user.memberships?.some((m) => m.isCR);
    if (user.role === "STUDENT" && !isCR) throw new Error("Requires Teacher, Admin, or CR privileges");
    const cg = body.classGroupId ? state.classGroups.find((c) => c.id === body.classGroupId) ?? null : null;
    const notice: NoticeItem = {
      id: `not_${Date.now()}`,
      title: body.title,
      body: body.body,
      isPinned: Boolean(body.isPinned),
      createdAt: new Date().toISOString(),
      author: { id: user.id, fullName: user.fullName, role: user.role },
      classGroup: cg ? { id: cg.id, name: cg.name } : null,
    };
    state.notices.unshift(notice);
    await saveState(state);
    return { notice } as T;
  }

  if (cleanPath === "/notices/polls" && method === "GET") {
    return {
      polls: state.polls.map((p) => ({
        id: p.id,
        classGroupId: p.classGroupId,
        className: p.className,
        question: p.question,
        createdBy: p.createdBy,
        myVoteOptionId: p.votesByUser[user.id] ?? null,
        totalVotes: p.options.reduce((a, o) => a + o.votes, 0),
        options: p.options,
      })),
    } as T;
  }

  if (cleanPath === "/notices/polls" && method === "POST") {
    const cg = state.classGroups.find((c) => c.id === body.classGroupId)!;
    const poll: StoredPoll = {
      id: `poll_${Date.now()}`,
      classGroupId: cg.id,
      className: cg.name,
      question: body.question,
      createdBy: user.fullName,
      myVoteOptionId: null,
      totalVotes: 0,
      options: (body.options as string[]).map((label, idx) => ({
        id: `opt_${Date.now()}_${idx}`,
        label,
        votes: 0,
      })),
      votesByUser: {},
    };
    state.polls.unshift(poll);
    await saveState(state);
    return { poll } as T;
  }

  const voteMatch = cleanPath.match(/^\/notices\/polls\/([^/]+)\/vote$/);
  if (voteMatch && method === "POST") {
    const poll = state.polls.find((p) => p.id === voteMatch[1]);
    if (!poll) throw new Error("Poll not found");
    const prevOpt = poll.votesByUser[user.id];
    if (prevOpt) {
      const o = poll.options.find((x) => x.id === prevOpt);
      if (o && o.votes > 0) o.votes -= 1;
    }
    const target = poll.options.find((x) => x.id === body.optionId);
    if (!target) throw new Error("Option not found");
    target.votes += 1;
    poll.votesByUser[user.id] = target.id;
    await saveState(state);
    return { ok: true } as T;
  }

  if (cleanPath === "/vault" && method === "GET") {
    const q = (query.get("q") ?? "").toLowerCase();
    const filtered = state.materials.filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.subject.name.toLowerCase().includes(q) ||
        m.subject.code.toLowerCase().includes(q)
    );
    return { materials: filtered } as T;
  }

  if (cleanPath === "/vault" && method === "POST") {
    const sub = state.subjects.find((s) => s.id === body.subjectId)!;
    const mat: MaterialItem = {
      id: `mat_${Date.now()}`,
      title: body.title,
      type: body.type,
      year: body.year ?? null,
      fileUrl: body.fileUrl,
      upvoteCount: 0,
      subject: sub,
      uploader: { id: user.id, fullName: user.fullName },
    };
    state.materials.unshift(mat);
    await saveState(state);
    return { material: mat } as T;
  }

  const upvoteMatch = cleanPath.match(/^\/vault\/([^/]+)\/upvote$/);
  if (upvoteMatch && method === "POST") {
    const mat = state.materials.find((m) => m.id === upvoteMatch[1]);
    if (!mat) throw new Error("Study material not found");
    mat.upvoteCount += 1;
    await saveState(state);
    return { id: mat.id, upvoteCount: mat.upvoteCount } as T;
  }

  if (cleanPath === "/grievances" && method === "GET") {
    const list =
      user.role === "STUDENT"
        ? state.grievances.filter((g) => g.requester.id === user.id)
        : state.grievances;
    return { requests: list } as T;
  }

  if (cleanPath === "/grievances" && method === "POST") {
    const reqItem: GrievanceItem = {
      id: `grv_${Date.now()}`,
      type: body.type,
      title: body.title,
      description: body.description,
      status: "OPEN",
      resolutionNote: null,
      createdAt: new Date().toISOString(),
      requester: { id: user.id, fullName: user.fullName, rollOrEmpId: user.rollOrEmpId },
    };
    state.grievances.unshift(reqItem);
    await saveState(state);
    return { request: reqItem } as T;
  }

  const grvMatch = cleanPath.match(/^\/grievances\/([^/]+)\/status$/);
  if (grvMatch && method === "PATCH") {
    if (user.role === "STUDENT") throw new Error("Insufficient permissions");
    const reqItem = state.grievances.find((g) => g.id === grvMatch[1]);
    if (!reqItem) throw new Error("Request not found");
    reqItem.status = body.status;
    await saveState(state);
    emitLocalEvent("grievance:updated", { title: reqItem.title, status: reqItem.status });
    return { request: reqItem } as T;
  }

  if (cleanPath === "/analytics/performance" && method === "GET") {
    const userResults = state.results.filter((r) => r.studentId === user.id);
    const subjects = userResults.map((r) => {
      const sub = state.subjects.find((s) => s.id === r.subjectId)!;
      const avg = Number(((r.scored / r.maxScore) * 100).toFixed(1));
      return {
        subjectCode: sub.code,
        subjectName: sub.name,
        averagePercent: avg,
        isWeakSubject: avg < 65,
        exams: [{ examType: r.examType, percentage: avg }],
      };
    });
    return { subjects } as T;
  }

  if (cleanPath === "/assistant/ask" && method === "POST") {
    const q = String(body.question ?? "").toLowerCase();
    if (q.includes("attendance") || q.includes("75") || q.includes("skip")) {
      const summary = computeSummary(state, user.id);
      if (summary.subjects.length === 0) {
        return { answer: "You don't have any recorded attendance sessions yet." } as T;
      }
      const lines = summary.subjects.map((s) =>
        s.belowThreshold
          ? `• ${s.subjectCode} (${s.subjectName}): ${s.percentage}% (${s.attended}/${s.total}) — attend the next ${s.classesNeededForThreshold} class(es) to reach 75%.`
          : `• ${s.subjectCode} (${s.subjectName}): ${s.percentage}% (${s.attended}/${s.total}) — safe to skip ${s.safeToSkip} class(es).`
      );
      return { answer: `Here is your live attendance breakdown:\n${lines.join("\n")}` } as T;
    }
    if (q.includes("class") || q.includes("next") || q.includes("timetable")) {
      const days = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const lines = state.slots.slice(0, 4).map((s) => `• ${days[s.dayOfWeek]}: ${s.subject.code} ${s.subject.name} (${s.room})`);
      return { answer: `Upcoming scheduled lectures:\n${lines.join("\n")}` } as T;
    }
    if (q.includes("notice") || q.includes("exam")) {
      const lines = state.notices.slice(0, 3).map((n) => `• ${n.title}: ${n.body}`);
      return { answer: `Latest campus notices:\n${lines.join("\n")}` } as T;
    }
    if (q.includes("note") || q.includes("pyq")) {
      const lines = state.materials.slice(0, 3).map((m) => `• [${m.type}] ${m.subject.code}: ${m.title} (${m.upvoteCount} upvotes)`);
      return { answer: `Top study materials in Vault:\n${lines.join("\n")}` } as T;
    }
    return {
      answer: "I can answer scoped questions about your attendance buffer, upcoming classes, exam notices, or top PYQs.",
    } as T;
  }

  throw new Error(`Unsupported route in Firebase Cloud Mode: ${method} ${cleanPath}`);
}
