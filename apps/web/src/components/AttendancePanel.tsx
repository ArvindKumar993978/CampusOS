import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  Users,
  WifiOff,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import {
  clearOfflineAttendance,
  enqueueOfflineAttendance,
  listOfflineAttendance,
} from "../lib/offlineQueue";
import { AuthUser, SubjectAttendanceSummary, TimetableSlotItem } from "../types";

interface AttendancePanelProps {
  user: AuthUser;
  slots: TimetableSlotItem[];
  liveCheckInCount: number | null;
}

interface RosterStudent {
  studentId: string;
  fullName: string;
  rollOrEmpId: string;
  status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "FLAGGED" | null;
  method: string | null;
}

interface ActiveSessionInfo {
  id: string;
  classSession: {
    timetableSlot: {
      room: string;
      subject: { code: string; name: string };
      classGroup: { name: string };
      teacher: { fullName: string };
    };
  };
  _count: { records: number };
}

export function AttendancePanel({ user, slots, liveCheckInCount }: AttendancePanelProps) {
  const isStaff = user.role === "TEACHER" || user.role === "INSTITUTION_ADMIN";

  // Teacher QR session state
  const [selectedSlotId, setSelectedSlotId] = useState(slots[0]?.id ?? "");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [qrToken, setQrToken] = useState<string>("");
  const [useGeoFence, setUseGeoFence] = useState(false);
  const [roster, setRoster] = useState<RosterStudent[]>([]);

  // Student check-in + summary + active sessions state
  const [tokenInput, setTokenInput] = useState("");
  const [activeSessions, setActiveSessions] = useState<ActiveSessionInfo[]>([]);
  const [summary, setSummary] = useState<{ threshold: number; subjects: SubjectAttendanceSummary[] }>({
    threshold: 75,
    subjects: [],
  });
  const [offlineCount, setOfflineCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadSummary() {
    try {
      const data = await apiFetch<{ threshold: number; subjects: SubjectAttendanceSummary[] }>(
        "/attendance/my-summary"
      );
      setSummary(data);
    } catch {
      // ignore on initial mount if staff has no student records
    }
  }

  async function loadActiveSessions() {
    try {
      const data = await apiFetch<{ sessions: ActiveSessionInfo[] }>("/attendance/sessions/active");
      setActiveSessions(data.sessions);
    } catch {
      // non-fatal
    }
  }

  async function loadRoster(sessionId: string) {
    try {
      const data = await apiFetch<{ roster: RosterStudent[] }>(`/attendance/sessions/${sessionId}/roster`);
      setRoster(data.roster);
    } catch {
      // ignore if session closed
    }
  }

  async function refreshOfflineCount() {
    const items = await listOfflineAttendance();
    setOfflineCount(items.length);
  }

  useEffect(() => {
    void loadSummary();
    void loadActiveSessions();
    void refreshOfflineCount();
  }, []);

  useEffect(() => {
    if (!selectedSlotId && slots[0]) {
      setSelectedSlotId(slots[0].id);
    }
  }, [slots, selectedSlotId]);

  // Rotate QR nonce automatically every 12 seconds while session is open
  useEffect(() => {
    if (!activeSessionId) return;
    void loadRoster(activeSessionId);
    const timer = setInterval(() => {
      void apiFetch<{ qrToken: string }>(`/attendance/sessions/${activeSessionId}/rotate-nonce`, {
        method: "POST",
      })
        .then((res) => setQrToken(res.qrToken))
        .catch(() => {});
      void loadRoster(activeSessionId);
    }, 12_000);
    return () => clearInterval(timer);
  }, [activeSessionId]);

  useEffect(() => {
    if (activeSessionId && liveCheckInCount !== null) {
      void loadRoster(activeSessionId);
    }
  }, [activeSessionId, liveCheckInCount]);

  async function startQrSession() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!selectedSlotId) return;

    let coords: { latitude?: number; longitude?: number } = {};
    if (useGeoFence && navigator.geolocation) {
      coords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve({})
        );
      });
    }

    try {
      const res = await apiFetch<{ attendanceSessionId: string; qrToken: string; subjectName: string }>(
        "/attendance/sessions",
        {
          method: "POST",
          body: JSON.stringify({ timetableSlotId: selectedSlotId, ...coords }),
        }
      );
      setActiveSessionId(res.attendanceSessionId);
      setQrToken(res.qrToken);
      trackEvent("attendance_session_open", { subject: res.subjectName, geofenced: useGeoFence });
      setStatusMsg(`Live QR session opened for ${res.subjectName} (rotates every 12s).`);
      await loadActiveSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to open session");
    }
  }

  async function closeQrSession() {
    if (!activeSessionId) return;
    setErrorMsg(null);
    try {
      await apiFetch(`/attendance/sessions/${activeSessionId}/close`, { method: "POST" });
      setActiveSessionId(null);
      setQrToken("");
      setRoster([]);
      setStatusMsg("Attendance session closed.");
      await loadActiveSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to close session");
    }
  }

  async function markManual(studentId: string, status: "PRESENT" | "ABSENT" | "EXCUSED") {
    if (!activeSessionId) return;
    setErrorMsg(null);
    try {
      await apiFetch(`/attendance/sessions/${activeSessionId}/mark-manual`, {
        method: "POST",
        body: JSON.stringify({ studentId, status }),
      });
      await loadRoster(activeSessionId);
    } catch (err) {
      // Queue offline when network/API is unreachable
      if (status !== "EXCUSED") {
        await enqueueOfflineAttendance({
          offlineClientId: `off_${activeSessionId}_${studentId}_${Date.now()}`,
          attendanceSessionId: activeSessionId,
          studentId,
          status,
          queuedAt: new Date().toISOString(),
        });
        await refreshOfflineCount();
        setStatusMsg("Connection unavailable — saved attendance mark to offline IndexedDB queue.");
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to mark attendance");
      }
    }
  }

  async function handleStudentCheckIn() {
    setErrorMsg(null);
    setStatusMsg(null);
    let coords: { latitude?: number; longitude?: number } = {};
    if (navigator.geolocation) {
      coords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve({}),
          { timeout: 3000 }
        );
      });
    }

    try {
      const res = await apiFetch<{ subjectStat?: SubjectAttendanceSummary; flaggedForReview: boolean }>(
        "/attendance/check-in",
        {
          method: "POST",
          body: JSON.stringify({
            qrToken: tokenInput.trim(),
            ...coords,
            deviceHash: navigator.userAgent.slice(0, 64),
          }),
        }
      );
      trackEvent("attendance_checkin", { flagged: res.flaggedForReview });
      setStatusMsg(
        res.flaggedForReview
          ? "Checked in, but flagged for duplicate device review."
          : "Attendance marked PRESENT!"
      );
      setTokenInput("");
      await loadSummary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Check-in failed");
    }
  }

  async function syncOfflineQueue() {
    setErrorMsg(null);
    try {
      const items = await listOfflineAttendance();
      if (items.length === 0) return;

      // Group entries cleanly by attendanceSessionId so multi-session queues sync accurately
      const bySession = new Map<string, typeof items>();
      for (const item of items) {
        const list = bySession.get(item.attendanceSessionId) ?? [];
        list.push(item);
        bySession.set(item.attendanceSessionId, list);
      }

      const syncedIds: string[] = [];
      for (const [sessionId, sessionItems] of bySession.entries()) {
        await apiFetch("/attendance/offline-sync", {
          method: "POST",
          body: JSON.stringify({
            attendanceSessionId: sessionId,
            entries: sessionItems.map((i) => ({
              studentId: i.studentId,
              status: i.status,
              offlineClientId: i.offlineClientId,
            })),
          }),
        });
        syncedIds.push(...sessionItems.map((i) => i.offlineClientId));
      }

      await clearOfflineAttendance(syncedIds);
      await refreshOfflineCount();
      if (activeSessionId) await loadRoster(activeSessionId);
      setStatusMsg(`Synced ${syncedIds.length} offline attendance record(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Offline sync failed");
    }
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      {isStaff ? (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-indigo-400" /> Live Anti-Proxy QR Attendance
                </h2>
                {offlineCount > 0 && (
                  <button
                    onClick={() => void syncOfflineQueue()}
                    className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <WifiOff className="w-3.5 h-3.5" /> Sync {offlineCount} offline
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Select Class Slot</label>
                <select
                  value={selectedSlotId}
                  onChange={(e) => setSelectedSlotId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.classGroup.name} — {s.subject.code} {s.subject.name} ({s.room})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useGeoFence}
                  onChange={(e) => setUseGeoFence(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <MapPin className="w-4 h-4 text-indigo-400" />
                Enforce 100m Classroom Geo-Fence
              </label>

              <div className="flex gap-3">
                {!activeSessionId ? (
                  <button
                    onClick={() => void startQrSession()}
                    disabled={!selectedSlotId}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium text-white cursor-pointer"
                  >
                    Start Rotating QR Session
                  </button>
                ) : (
                  <button
                    onClick={() => void closeQrSession()}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-medium text-white cursor-pointer"
                  >
                    Close Session
                  </button>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center min-h-[280px]">
              {qrToken ? (
                <div className="text-center space-y-3">
                  <div className="bg-white p-4 rounded-2xl inline-block">
                    <QRCodeSVG value={qrToken} size={180} />
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xs text-indigo-300">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Rotating every 12s · Live check-ins: {liveCheckInCount ?? roster.filter((r) => r.status === "PRESENT" || r.status === "FLAGGED").length}
                  </div>
                  <div className="text-[11px] font-mono bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg text-slate-400 max-w-xs truncate">
                    {qrToken}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Start a session to project an anti-proxy rotating QR code.
                </p>
              )}
            </div>
          </div>

          {activeSessionId && roster.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" /> Live Class Roster & Manual Override
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {roster.map((stu) => (
                  <div
                    key={stu.studentId}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">{stu.fullName}</div>
                      <div className="text-xs text-slate-400">
                        {stu.rollOrEmpId} · {stu.status ?? "NOT MARKED"}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => void markManual(stu.studentId, "PRESENT")}
                        className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-[11px] cursor-pointer"
                      >
                        P
                      </button>
                      <button
                        onClick={() => void markManual(stu.studentId, "ABSENT")}
                        className="px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-[11px] cursor-pointer"
                      >
                        A
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <QrCode className="w-5 h-5 text-indigo-400" /> Quick QR Check-In
            </h2>
            <p className="text-xs text-slate-400">
              Scan the classroom QR or paste the rotating session token below to mark attendance with geo-verification.
            </p>
            {activeSessions.length > 0 && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" /> Live Attendance Window Open
                </div>
                {activeSessions.map((s) => (
                  <div key={s.id} className="text-xs text-slate-300">
                    {s.classSession.timetableSlot.subject.code} — {s.classSession.timetableSlot.room} ({s.classSession.timetableSlot.teacher.fullName})
                  </div>
                ))}
              </div>
            )}
            <input
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste rotating QR token..."
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white font-mono"
            />
            <button
              onClick={() => void handleStudentCheckIn()}
              disabled={!tokenInput.trim()}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium text-white cursor-pointer"
            >
              Verify & Mark Present
            </button>
          </div>

          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Subject Attendance & 75% Buffer</h2>
              <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                Minimum required: {summary.threshold}%
              </span>
            </div>

            {summary.subjects.length === 0 ? (
              <p className="text-sm text-slate-500">No attendance records recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {summary.subjects.map((sub) => (
                  <div
                    key={sub.subjectId}
                    className={`p-4 rounded-xl border ${
                      sub.belowThreshold
                        ? "bg-rose-500/10 border-rose-500/40"
                        : "bg-slate-950/60 border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <span className="text-xs font-mono text-indigo-400 mr-2">{sub.subjectCode}</span>
                        <span className="text-sm font-medium text-white">{sub.subjectName}</span>
                      </div>
                      <span
                        className={`text-sm font-bold ${
                          sub.belowThreshold ? "text-rose-400" : "text-emerald-400"
                        }`}
                      >
                        {sub.percentage}% ({sub.attended}/{sub.total})
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mb-2">
                      <div
                        className={`h-full rounded-full ${
                          sub.belowThreshold ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.min(100, sub.percentage)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-300">
                      {sub.belowThreshold ? (
                        <span className="text-rose-300 font-medium">
                          Alert: Below {summary.threshold}% — attend the next {sub.classesNeededForThreshold} consecutive class(es) to recover.
                        </span>
                      ) : (
                        <span className="text-emerald-300">
                          Safe buffer: you can miss up to {sub.safeToSkip} upcoming class(es) and stay above {summary.threshold}%.
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
