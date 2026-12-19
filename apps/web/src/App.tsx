import { useEffect, useState } from "react";
import {
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  ChevronRight,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PanelLeftClose,
  Plus,
  QrCode,
  Search,
  Sun,
  Users,
  X,
} from "lucide-react";
import { apiFetch, getBackendMode, getToken, setToken } from "./lib/api";
import { initAnalytics, trackEvent, trackPageView } from "./lib/firebase";
import { onFirebaseEvent } from "./lib/firebaseBackend";
import { connectSocket, disconnectSocket } from "./lib/socket";
import { AuthUser, NoticeItem, PollItem, TimetableSlotItem } from "./types";
import { LoginView } from "./components/LoginView";
import { AppTab, OverviewDashboard } from "./components/OverviewDashboard";
import { AttendancePanel } from "./components/AttendancePanel";
import { TimetablePanel } from "./components/TimetablePanel";
import { NoticesPollsPanel } from "./components/NoticesPollsPanel";
import { VaultGrievancesPanel } from "./components/VaultGrievancesPanel";
import { AssistantDrawer } from "./components/AssistantDrawer";

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    title: "CORE",
    items: [{ id: "overview", label: "Overview", icon: LayoutDashboard }],
  },
  {
    title: "DAILY OPERATIONS",
    items: [
      { id: "attendance", label: "Attendance & QR", icon: QrCode },
      { id: "timetable", label: "Timetable", icon: CalendarClock },
      { id: "notices", label: "Announcements & Polls", icon: Megaphone },
    ],
  },
  {
    title: "ACADEMICS & VAULT",
    items: [
      { id: "vault", label: "Notes & PYQ Vault", icon: BookOpen },
      { id: "results", label: "Results & Analytics", icon: Award },
    ],
  },
  {
    title: "CAMPUS SERVICES",
    items: [{ id: "grievances", label: "Requests & Grievances", icon: FileText }],
  },
];

const TAB_LABELS: Record<AppTab, string> = {
  overview: "Overview",
  attendance: "Attendance & QR",
  timetable: "Timetable",
  notices: "Announcements & Polls",
  vault: "Notes & PYQ Vault",
  results: "Results & Analytics",
  grievances: "Requests & Grievances",
};

const QUICK_SWITCH_ACCOUNTS = [
  { label: "Admin (Dr. Meera)", email: "admin@dit.edu" },
  { label: "Teacher (Prof. Rao)", email: "rao@dit.edu" },
  { label: "CR (Arjun Verma)", email: "arjun.cr@dit.edu" },
  { label: "Student (Priya <75%)", email: "priya@dit.edu" },
];

function getInitials(name: string): string {
  const parts = name.replace(/^(Dr\.|Prof\.)\s*/i, "").trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<AppTab>("overview");
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem("campusos_theme") === "dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [liveCheckInCount, setLiveCheckInCount] = useState<number | null>(null);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [backendMode, setBackendMode] = useState<"api" | "firebase">("api");
  const [globalQuery, setGlobalQuery] = useState("");

  // Popovers
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    localStorage.setItem("campusos_theme", darkMode ? "dark" : "light");
  }, [darkMode]);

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
        ...prev.slice(0, 6),
      ]);
    });

    sock.on("timetable:substitution", (p: { subjectName: string; substituteTeacherName: string }) => {
      setAlerts((prev) => [
        `Substitution Alert: ${p.subjectName} will be taken by ${p.substituteTeacherName}`,
        ...prev.slice(0, 6),
      ]);
      void refreshDashboardData();
    });

    sock.on("timetable:substitution_assigned", (p: { subjectName: string; className: string; sessionDate: string }) => {
      setAlerts((prev) => [
        `Assigned Substitute: ${p.subjectName} (${p.className}) on ${p.sessionDate}`,
        ...prev.slice(0, 6),
      ]);
      void refreshDashboardData();
    });

    sock.on("grievance:updated", (p: { title: string; status: string }) => {
      setAlerts((prev) => [`Request Update: "${p.title}" is now ${p.status}`, ...prev.slice(0, 6)]);
    });

    sock.on("notice:created", () => void refreshDashboardData());
    sock.on("poll:created", () => void refreshDashboardData());
    sock.on("poll:updated", () => void refreshDashboardData());
  }

  useEffect(() => {
    void initAnalytics();
    const unsubscribeFb = onFirebaseEvent((event, payload) => {
      if (event === "alert:low_attendance") {
        const p = payload as { subjectCode: string; percentage: number; classesNeeded: number };
        setAlerts((prev) => [
          `Low Attendance Alert: ${p.subjectCode} dropped to ${p.percentage}% (attend ${p.classesNeeded} class(es))`,
          ...prev.slice(0, 6),
        ]);
      } else if (event === "timetable:substitution") {
        const p = payload as { subjectName: string; substituteTeacherName: string };
        setAlerts((prev) => [
          `Substitution Alert: ${p.subjectName} will be taken by ${p.substituteTeacherName}`,
          ...prev.slice(0, 6),
        ]);
      } else if (event === "grievance:updated") {
        const p = payload as { title: string; status: string };
        setAlerts((prev) => [`Request Update: "${p.title}" is now ${p.status}`, ...prev.slice(0, 6)]);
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

  async function switchDemoAccount(email: string) {
    setProfileOpen(false);
    const res = await apiFetch<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        institutionCode: user?.institutionCode ?? "DIT2026",
        email,
        password: "Password@123",
      }),
    });
    setToken(res.token);
    trackEvent("login", { method: "role_switcher", role: res.user.role });
    disconnectSocket();
    setUser(res.user);
    setupRealtime(res.token);
    await refreshDashboardData();
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted-foreground)]">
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
  const initials = getInitials(user.fullName);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#111827] text-[#F9FAFB] select-none">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#1F2937]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#4F46E5] flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4 text-white" />
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white truncate">CampusOS</div>
              <div className="text-[11px] text-[#9CA3AF] truncate">Enterprise v2.4 · {user.institutionCode}</div>
            </div>
          )}
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-[#9CA3AF] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider uppercase text-[#6B7280]">
                {group.title}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              const badge =
                item.id === "notices" && notices.length > 0
                  ? notices.length
                  : item.id === "timetable" && slots.length > 0
                    ? slots.length
                    : null;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium transition relative cursor-pointer ${
                    active
                      ? "bg-[#1F2937] text-white"
                      : "text-[#D1D5DB] hover:bg-[#1F2937]/60 hover:text-white"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#6366F1]" />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#818CF8]" : "text-[#9CA3AF]"}`} />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && badge !== null && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#1F2937] border border-[#374151] text-[#D1D5DB]">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Bottom Profile Card */}
      <div className="p-3 border-t border-[#1F2937]">
        <div className="p-2.5 rounded-xl bg-[#1F2937]/80 border border-[#374151]/60 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#4F46E5] flex items-center justify-center text-xs font-bold text-white shrink-0">
            {initials}
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-[#9CA3AF] truncate">
                {user.role.replace("_", " ")} {isCR ? "· CR" : ""}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--background)] text-[var(--foreground)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[#1F2937] transition-all duration-200 ${
          sidebarCollapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky 64px Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-[var(--card)] border-b border-[var(--border)] px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Left: Collapse + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-2 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              title="Toggle sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] truncate">
              <button
                onClick={() => setTab("overview")}
                className="hover:text-[var(--foreground)] cursor-pointer"
              >
                Overview
              </button>
              {tab !== "overview" && (
                <>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="font-semibold text-[var(--foreground)]">{TAB_LABELS[tab]}</span>
                </>
              )}
            </div>
          </div>

          {/* Center: Global Search + Status Pill */}
          <div className="hidden md:flex items-center gap-3 flex-1 max-w-xl justify-center">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-3 top-2.5" />
              <input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && globalQuery.trim()) {
                    setTab("vault");
                  }
                }}
                placeholder="Search CampusOS..."
                className="w-full pl-8 pr-11 py-1.5 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-indigo-500"
              />
              <kbd className="absolute right-2 top-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)]">
                ⌘K
              </kbd>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--card)] text-[11px] font-medium text-[var(--foreground)] whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Fall 2026 · {backendMode === "firebase" ? "Firebase Cloud" : "Live API"}
            </div>
          </div>

          {/* Right: Quick Action, Notifications, Help, Theme, User */}
          <div className="flex items-center gap-1.5 relative">
            <button
              onClick={() => setTab("attendance")}
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Quick Action
            </button>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setHelpOpen(false);
                  setProfileOpen(false);
                }}
                className="p-2 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] relative cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
                    {alerts.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-lg p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Live Notifications</span>
                    {alerts.length > 0 && (
                      <button
                        onClick={() => setAlerts([])}
                        className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)] py-3">
                      All caught up — real-time alerts appear here.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {alerts.map((a, idx) => (
                        <div key={idx} className="p-2 rounded-lg bg-[var(--muted)] text-xs">
                          {a}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Help Popover */}
            <div className="relative">
              <button
                onClick={() => {
                  setHelpOpen((o) => !o);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="p-2 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
                title="Help & Support"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              {helpOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-lg p-3 z-50 space-y-1.5 text-xs">
                  <div className="font-semibold text-[var(--foreground)]">CampusOS Help</div>
                  <p className="text-[var(--muted-foreground)]">
                    Use the profile menu to switch between Admin, Teacher, CR, and Student views instantly.
                  </p>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              title="Toggle Light/Dark theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* User Profile + Working Demo Role Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                  setHelpOpen(false);
                }}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-full border border-[var(--border)] hover:bg-[var(--muted)] transition cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-[#4F46E5] text-white text-xs font-bold flex items-center justify-center">
                  {initials}
                </div>
                <div className="hidden xl:block text-left">
                  <div className="text-xs font-semibold leading-none">{user.fullName}</div>
                  <div className="text-[10px] text-[var(--muted-foreground)] leading-tight">
                    {user.rollOrEmpId}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-lg p-2 z-50 space-y-1">
                  <div className="px-2.5 py-1.5 border-b border-[var(--border)]">
                    <div className="text-xs font-semibold">{user.fullName}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{user.email}</div>
                  </div>
                  <div className="px-2.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1">
                    <Users className="w-3 h-3" /> Switch Demo Role
                  </div>
                  {QUICK_SWITCH_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      onClick={() => void switchDemoAccount(acc.email)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--muted)] text-xs flex items-center justify-between cursor-pointer"
                    >
                      <span>{acc.label}</span>
                      {user.email === acc.email && (
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                      )}
                    </button>
                  ))}
                  <div className="border-t border-[var(--border)] pt-1">
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        setToken(null);
                        disconnectSocket();
                        setUser(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-8 pt-6 pb-20">
          {tab === "overview" && (
            <OverviewDashboard
              user={user}
              slots={slots}
              notices={notices}
              polls={polls}
              onNavigate={setTab}
              onRefresh={() => void refreshDashboardData()}
            />
          )}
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
          {(tab === "vault" || tab === "results" || tab === "grievances") && (
            <VaultGrievancesPanel user={user} section={tab} initialSearch={globalQuery} />
          )}
        </main>

        {/* Subtle Footer */}
        <footer className="border-t border-[var(--border)] px-6 pr-48 py-3 text-xs text-[var(--muted-foreground)] flex flex-wrap items-center justify-between gap-2">
          <span>CampusOS · {user.institutionName} ({user.institutionCode})</span>
          <span>Multi-Tenant Academic Operating System</span>
        </footer>
      </div>

      <AssistantDrawer />
    </div>
  );
}

export default App;
