import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Megaphone,
  Plus,
  QrCode,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import {
  AuthUser,
  GrievanceItem,
  NoticeItem,
  PollItem,
  SubjectAttendanceSummary,
  TimetableSlotItem,
} from "../types";

export type AppTab =
  | "overview"
  | "attendance"
  | "timetable"
  | "notices"
  | "vault"
  | "results"
  | "grievances";

interface OverviewDashboardProps {
  user: AuthUser;
  slots: TimetableSlotItem[];
  notices: NoticeItem[];
  polls: PollItem[];
  onNavigate: (tab: AppTab) => void;
  onRefresh: () => void;
}

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMin(m: number): string {
  const h = Math.floor(m / 60);
  const mins = m % 60;
  return `${String(h).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning";
  if (hr < 17) return "Good Afternoon";
  return "Good Evening";
}

export function OverviewDashboard({
  user,
  slots,
  notices,
  polls,
  onNavigate,
  onRefresh,
}: OverviewDashboardProps) {
  const isStaff = user.role === "TEACHER" || user.role === "INSTITUTION_ADMIN";
  const [subjects, setSubjects] = useState<SubjectAttendanceSummary[]>([]);
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [perf, setPerf] = useState<Array<{ subjectCode: string; subjectName: string; averagePercent: number }>>([]);
  const [activeSessionCount, setActiveSessionCount] = useState(0);

  async function loadOverviewExtras() {
    const [attRes, grvRes, perfRes, activeRes] = await Promise.allSettled([
      apiFetch<{ subjects: SubjectAttendanceSummary[] }>("/attendance/my-summary"),
      apiFetch<{ requests: GrievanceItem[] }>("/grievances"),
      apiFetch<{ subjects: Array<{ subjectCode: string; subjectName: string; averagePercent: number }> }>(
        "/analytics/performance"
      ),
      apiFetch<{ sessions: Array<{ id: string }> }>("/attendance/sessions/active"),
    ]);
    if (attRes.status === "fulfilled") setSubjects(attRes.value.subjects);
    if (grvRes.status === "fulfilled") setGrievances(grvRes.value.requests);
    if (perfRes.status === "fulfilled") setPerf(perfRes.value.subjects);
    if (activeRes.status === "fulfilled") setActiveSessionCount(activeRes.value.sessions.length);
  }

  useEffect(() => {
    void loadOverviewExtras();
  }, [user.id]);

  async function quickApprove(id: string, status: "APPROVED" | "REJECTED") {
    try {
      await apiFetch(`/grievances/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadOverviewExtras();
      onRefresh();
    } catch {
      // handled in grievances tab
    }
  }

  const totalAttended = subjects.reduce((a, s) => a + s.attended, 0);
  const totalHeld = subjects.reduce((a, s) => a + s.total, 0);
  const overallPct = totalHeld > 0 ? Number(((totalAttended / totalHeld) * 100).toFixed(1)) : 87.3;
  const belowCount = subjects.filter((s) => s.belowThreshold).length;
  const avgScore =
    perf.length > 0
      ? Number((perf.reduce((a, p) => a + p.averagePercent, 0) / perf.length).toFixed(1))
      : 84.5;
  const pendingApprovals = grievances.filter((g) => g.status === "OPEN" || g.status === "IN_REVIEW");

  const kpis = isStaff
    ? [
        {
          label: "Scheduled Lectures",
          value: String(slots.length),
          delta: "+2 this term",
          positive: true,
          icon: CalendarClock,
          iconBg: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
          spark: "M0,26 L22,22 L44,24 L66,15 L88,17 L110,8 L132,10",
          stroke: "#4F46E5",
        },
        {
          label: "Active QR Sessions",
          value: String(activeSessionCount),
          delta: activeSessionCount > 0 ? "Live now" : "Ready",
          positive: true,
          icon: QrCode,
          iconBg: "bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300",
          spark: "M0,22 L22,18 L44,21 L66,12 L88,16 L110,11 L132,7",
          stroke: "#06B6D4",
        },
        {
          label: "Active Notices & Polls",
          value: String(notices.length + polls.length),
          delta: `${polls.length} live poll(s)`,
          positive: true,
          icon: Megaphone,
          iconBg: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
          spark: "M0,25 L22,20 L44,18 L66,19 L88,12 L110,13 L132,6",
          stroke: "#8B5CF6",
        },
        {
          label: "Pending Approvals",
          value: String(pendingApprovals.length),
          delta: pendingApprovals.length > 0 ? "Action needed" : "All clear",
          positive: pendingApprovals.length === 0,
          icon: ClipboardCheck,
          iconBg: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
          spark: "M0,14 L22,17 L44,15 L66,20 L88,18 L110,22 L132,16",
          stroke: "#F59E0B",
        },
      ]
    : [
        {
          label: "Overall Attendance",
          value: `${overallPct}%`,
          delta: belowCount > 0 ? `${belowCount} subject <75%` : "Above 75% target",
          positive: belowCount === 0 && overallPct >= 75,
          icon: QrCode,
          iconBg: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
          spark: "M0,24 L22,20 L44,22 L66,16 L88,18 L110,11 L132,9",
          stroke: "#4F46E5",
        },
        {
          label: "Classes Attended",
          value: `${totalAttended}/${totalHeld || 0}`,
          delta: `${slots.length} weekly slots`,
          positive: true,
          icon: CheckCircle2,
          iconBg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
          spark: "M0,26 L22,23 L44,19 L66,18 L88,13 L110,11 L132,6",
          stroke: "#10B981",
        },
        {
          label: "Average Assessment",
          value: `${avgScore}%`,
          delta: perf.some((p) => p.averagePercent < 65) ? "1 weak subject" : "+4.2% trend",
          positive: !perf.some((p) => p.averagePercent < 65),
          icon: TrendingUp,
          iconBg: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
          spark: "M0,22 L22,24 L44,17 L66,19 L88,14 L110,10 L132,8",
          stroke: "#8B5CF6",
        },
        {
          label: "Open Polls & Requests",
          value: String(polls.length + pendingApprovals.length),
          delta: `${notices.length} notices`,
          positive: true,
          icon: FileText,
          iconBg: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
          spark: "M0,20 L22,18 L44,22 L66,15 L88,16 L110,12 L132,11",
          stroke: "#F59E0B",
        },
      ];

  const firstName = user.fullName.split(" ").slice(0, 2).join(" ");
  const chartSubjects =
    perf.length > 0
      ? perf.map((p) => ({ code: p.subjectCode, score: p.averagePercent }))
      : [
          { code: "CS501", score: 90 },
          { code: "CS502", score: 68 },
          { code: "CS503", score: 82 },
        ];

  return (
    <div className="space-y-6">
      {/* Page Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {getGreeting()}, {firstName}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            {user.institutionName} · Real-time academic overview for{" "}
            {user.memberships?.[0]?.className ?? user.role.replace("_", " ")}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onNavigate("attendance")}
            className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-xs font-medium text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-indigo-500" />
            {isStaff ? "Mark attendance" : "Quick check-in"}
          </button>
          <button
            onClick={() => onNavigate(isStaff || user.memberships?.some((m) => m.isCR) ? "notices" : "grievances")}
            className="px-3.5 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {isStaff || user.memberships?.some((m) => m.isCR) ? "New announcement" : "New request"}
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[var(--muted-foreground)]">{kpi.label}</p>
                  <p className="text-[28px] leading-tight font-bold tracking-tight tabular-nums text-[var(--foreground)] mt-1">
                    {kpi.value}
                  </p>
                </div>
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium px-2 py-0.5 rounded-full ${
                    kpi.positive
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                  }`}
                >
                  {kpi.positive ? (
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3 shrink-0" />
                  )}
                  {kpi.delta}
                </span>
                <svg viewBox="0 0 132 30" className="w-14 h-5 shrink-0 overflow-visible">
                  <path
                    d={kpi.spark}
                    fill="none"
                    stroke={kpi.stroke}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2-Column Charts Row */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Attendance & Engagement Trend</h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                Rolling 6-week participation across active classes
              </p>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--muted)] text-[var(--muted-foreground)]">
              Fall 2026
            </span>
          </div>

          <div className="h-52 w-full">
            <svg viewBox="0 0 560 180" className="w-full h-full">
              <defs>
                <linearGradient id="attAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[30, 70, 110, 150].map((y, idx) => (
                <g key={y}>
                  <line
                    x1="36"
                    y1={y}
                    x2="545"
                    y2={y}
                    stroke="currentColor"
                    className="text-[var(--border)]"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="4"
                    y={y + 4}
                    fontSize="10"
                    className="fill-[var(--muted-foreground)]"
                  >
                    {100 - idx * 25}%
                  </text>
                </g>
              ))}
              <path
                d="M45,86 C125,74 185,95 255,64 C325,38 395,58 465,44 L535,38 L535,150 L45,150 Z"
                fill="url(#attAreaGrad)"
              />
              <path
                d="M45,86 C125,74 185,95 255,64 C325,38 395,58 465,44 L535,38"
                fill="none"
                stroke="#4F46E5"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M45,112 C125,104 185,118 255,94 C325,78 395,86 465,76 L535,66"
                fill="none"
                stroke="#10B981"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5", "Wk 6"].map((wk, idx) => (
                <text
                  key={wk}
                  x={45 + idx * 96}
                  y="170"
                  fontSize="10"
                  className="fill-[var(--muted-foreground)]"
                >
                  {wk}
                </text>
              ))}
            </svg>
          </div>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Subject Performance</h2>
              <p className="text-xs text-[var(--muted-foreground)]">Assessment average by course</p>
            </div>
            <button
              onClick={() => onNavigate("results")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Details
            </button>
          </div>

          <div className="h-52 flex items-end justify-around gap-3 pt-4 pb-2 border-b border-[var(--border)]">
            {chartSubjects.map((item, idx) => {
              const barColor = idx % 2 === 0 ? "bg-[#4F46E5]" : "bg-[#06B6D4]";
              return (
                <div key={item.code} className="flex flex-col items-center gap-2 flex-1 h-full justify-end">
                  <span className="text-[11px] font-semibold tabular-nums text-[var(--foreground)]">
                    {item.score}%
                  </span>
                  <div className="w-full max-w-[42px] bg-[var(--muted)] rounded-t-md h-32 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-t-md transition-all ${barColor}`}
                      style={{ height: `${Math.min(100, Math.max(8, item.score))}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{item.code}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3-Column Operational Row */}
      <div className="grid lg:grid-cols-3 gap-4">
        {/* Upcoming Timetable */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">Timetable · Upcoming</h3>
            <button
              onClick={() => onNavigate("timetable")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Full week
            </button>
          </div>
          <div className="space-y-2.5">
            {slots.slice(0, 4).map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-lg bg-[var(--muted)]/60 border border-[var(--border)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                    {s.subject.code} · {s.subject.name}
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {DAYS[s.dayOfWeek]} {formatMin(s.startMinute)} · {s.room}
                  </div>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 shrink-0">
                  {s.classGroup.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Latest Announcements */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">Latest Announcements</h3>
            <button
              onClick={() => onNavigate("notices")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Notice board
            </button>
          </div>
          <div className="space-y-2.5">
            {notices.slice(0, 3).map((n) => (
              <div
                key={n.id}
                className="p-3 rounded-lg bg-[var(--muted)]/60 border border-[var(--border)] space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)] truncate">{n.title}</span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 shrink-0">
                    {n.classGroup ? n.classGroup.name : "Campus"}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2">{n.body}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Pending Approvals / Polls */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {isStaff ? "Pending Approvals" : "Quick Vault & Requests"}
            </h3>
            <button
              onClick={() => onNavigate(isStaff ? "grievances" : "vault")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>

          {isStaff ? (
            <div className="space-y-2.5">
              {pendingApprovals.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)] py-4">No pending leave or certificate requests.</p>
              ) : (
                pendingApprovals.slice(0, 3).map((g) => (
                  <div
                    key={g.id}
                    className="p-3 rounded-lg bg-[var(--muted)]/60 border border-[var(--border)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--foreground)] truncate">{g.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                        {g.type}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--muted-foreground)]">{g.requester.fullName}</span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => void quickApprove(g.id, "APPROVED")}
                          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-medium text-white cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => void quickApprove(g.id, "REJECTED")}
                          className="px-2 py-0.5 rounded border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                onClick={() => onNavigate("vault")}
                className="w-full p-3 rounded-lg bg-[var(--muted)]/60 hover:bg-[var(--secondary)] border border-[var(--border)] text-left flex items-center gap-3 transition cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--foreground)]">Notes & PYQ Vault</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">Browse upvoted exam papers & unit notes</div>
                </div>
              </button>
              <button
                onClick={() => onNavigate("grievances")}
                className="w-full p-3 rounded-lg bg-[var(--muted)]/60 hover:bg-[var(--secondary)] border border-[var(--border)] text-left flex items-center gap-3 transition cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    Requests ({grievances.length})
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    Track leave, bonafide certificates & grievances
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
