import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarClock,
  GraduationCap,
  LogOut,
  Megaphone,
  QrCode,
  X,
} from "lucide-react";
import { apiFetch, getBackendMode, getToken, setToken } from "./lib/api";
import { initAnalytics, trackPageView } from "./lib/firebase";
import { onFirebaseEvent } from "./lib/firebaseBackend";
import { connectSocket, disconnectSocket } from "./lib/socket";
import { AuthUser, NoticeItem, PollItem, TimetableSlotItem } from "./types";
import { LoginView } from "./components/LoginView";
import { AttendancePanel } from "./components/AttendancePanel";
import { TimetablePanel } from "./components/TimetablePanel";
import { NoticesPollsPanel } from "./components/NoticesPollsPanel";
import { VaultGrievancesPanel } from "./components/VaultGrievancesPanel";
import { AssistantDrawer } from "./components/AssistantDrawer";

type Tab = "attendance" | "timetable" | "notices" | "vault";

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>("attendance");

  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [liveCheckInCount, setLiveCheckInCount] = useState<number | null>(null);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [backendMode, setBackendMode] = useState<"api" | "firebase">("api");

  async function refreshDashboardData() {
    const [ttRes, noticeRes, pollRes] = await Promise.all([
      apiFetch<{ slots: TimetableSlotItem[] }>("/timetable"),
      apiFetch<{ notices: NoticeItem[] }>("/notices"),
      apiFetch<{ polls: PollItem[] }>("/notices/polls"),
    ]);
    setSlots(ttRes.slots);
    setNotices(noticeRes.notices);
    setPolls(pollRes.polls);
    setBackendMode(getBackendMode());
  }

  function setupRealtime(token: string) {
    if (token.startsWith("fb_") || getBackendMode() === "firebase") {
      return;
    }
    const sock = connectSocket(token);

    sock.on("attendance:count_updated", (p: { presentCount: number; studentName: string }) => {
      setLiveCheckInCount(p.presentCount);
    });

    sock.on("alert:low_attendance", (p: { subjectCode: string; percentage: number; classesNeeded: number }) => {
      setAlerts((prev) => [
        `Low Attendance Alert: ${p.subjectCode} dropped to ${p.percentage}% (attend ${p.classesNeeded} class(es))`,
        ...prev.slice(0, 4),
      ]);
    });

    sock.on("timetable:substitution", (p: { subjectName: string; substituteTeacherName: string }) => {
      setAlerts((prev) => [
        `Substitution Alert: ${p.subjectName} will be taken by ${p.substituteTeacherName}`,
        ...prev.slice(0, 4),
      ]);
      void refreshDashboardData();
    });

    sock.on("timetable:substitution_assigned", (p: { subjectName: string; className: string; sessionDate: string }) => {
      setAlerts((prev) => [
        `Assigned Substitute: ${p.subjectName} (${p.className}) on ${p.sessionDate}`,
        ...prev.slice(0, 4),
      ]);
      void refreshDashboardData();
    });

    sock.on("grievance:updated", (p: { title: string; status: string }) => {
      setAlerts((prev) => [
        `Request Update: "${p.title}" is now ${p.status}`,
        ...prev.slice(0, 4),
      ]);
    });

    sock.on("notice:created", () => {
      void refreshDashboardData();
    });

    sock.on("poll:created", () => {
      void refreshDashboardData();
    });

    sock.on("poll:updated", () => {
      void refreshDashboardData();
    });
  }

  useEffect(() => {
    void initAnalytics();
    const unsubscribeFb = onFirebaseEvent((event, payload) => {
      if (event === "alert:low_attendance") {
        const p = payload as { subjectCode: string; percentage: number; classesNeeded: number };
        setAlerts((prev) => [
          `Low Attendance Alert: ${p.subjectCode} dropped to ${p.percentage}% (attend ${p.classesNeeded} class(es))`,
          ...prev.slice(0, 4),
        ]);
      } else if (event === "timetable:substitution") {
        const p = payload as { subjectName: string; substituteTeacherName: string };
        setAlerts((prev) => [
          `Substitution Alert: ${p.subjectName} will be taken by ${p.substituteTeacherName}`,
          ...prev.slice(0, 4),
        ]);
      } else if (event === "grievance:updated") {
        const p = payload as { title: string; status: string };
        setAlerts((prev) => [`Request Update: "${p.title}" is now ${p.status}`, ...prev.slice(0, 4)]);
      }
    });

    const token = getToken();
    if (!token) {
      setBooting(false);
      return () => unsubscribeFb();
    }
    void apiFetch<AuthUser>("/auth/me")
      .then((me) => {
        setUser(me);
        setBackendMode(getBackendMode());
        setupRealtime(token);
        return refreshDashboardData();
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setBooting(false));

    return () => {
      unsubscribeFb();
      disconnectSocket();
    };
  }, []);

  useEffect(() => {
    if (user) {
      trackPageView(tab, user.role);
    }
  }, [tab, user]);

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Loading CampusOS...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(loggedInUser, token) => {
          setUser(loggedInUser);
          setupRealtime(token);
          void refreshDashboardData();
        }}
      />
    );
  }

  const isCR = Boolean(user.memberships?.some((m) => m.isCR));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                CampusOS
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-indigo-300">
                  {user.institutionCode}
                </span>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  {backendMode === "firebase" ? "Firebase Cloud" : "Live API"}
                </span>
              </div>
              <div className="text-xs text-slate-400">
                {user.fullName} · {user.role} {isCR ? "· CR" : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {alerts.length > 0 && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs">
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-xs truncate">{alerts[0]}</span>
                <button
                  onClick={() => setAlerts((prev) => prev.slice(1))}
                  className="hover:text-white cursor-pointer"
                  title="Dismiss alert"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              onClick={() => {
                setToken(null);
                disconnectSocket();
                setUser(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        <nav className="max-w-7xl mx-auto px-4 flex gap-2 overflow-x-auto pb-2">
          {[
            { id: "attendance", label: "Attendance & QR", icon: QrCode },
            { id: "timetable", label: "Timetable & Subs", icon: CalendarClock },
            { id: "notices", label: "Notices & CR Hub", icon: Megaphone },
            { id: "vault", label: "Vault, Results & Requests", icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as Tab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {tab === "attendance" && (
          <AttendancePanel user={user} slots={slots} liveCheckInCount={liveCheckInCount} />
        )}
        {tab === "timetable" && (
          <TimetablePanel
            user={user}
            slots={slots}
            onRefresh={() => void refreshDashboardData()}
          />
        )}
        {tab === "notices" && (
          <NoticesPollsPanel
            user={user}
            notices={notices}
            polls={polls}
            onRefresh={() => void refreshDashboardData()}
          />
        )}
        {tab === "vault" && <VaultGrievancesPanel user={user} />}
      </main>

      <AssistantDrawer />
    </div>
  );
}

export default App;
