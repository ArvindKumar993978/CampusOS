import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  FileText,
  Plus,
  Search,
  ThumbsUp,
  TrendingDown,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import { AuthUser, GrievanceItem, MaterialItem } from "../types";

interface VaultGrievancesPanelProps {
  user: AuthUser;
  section?: "vault" | "results" | "grievances";
  initialSearch?: string;
}

const STATUS_STYLE: Record<GrievanceItem["status"], string> = {
  OPEN: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  IN_REVIEW: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  APPROVED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  RESOLVED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  REJECTED: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
};

export function VaultGrievancesPanel({
  user,
  section = "vault",
  initialSearch = "",
}: VaultGrievancesPanelProps) {
  const [query, setQuery] = useState(initialSearch);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [perf, setPerf] = useState<
    Array<{ subjectCode: string; subjectName: string; averagePercent: number; isWeakSubject: boolean }>
  >([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showAddMaterial, setShowAddMaterial] = useState(false);
  const [matSubjectId, setMatSubjectId] = useState("");
  const [matTitle, setMatTitle] = useState("");
  const [matType, setMatType] = useState<"NOTES" | "PYQ" | "SYLLABUS">("NOTES");
  const [matUrl, setMatUrl] = useState("");

  const [reqType, setReqType] = useState<"GRIEVANCE" | "LEAVE" | "CERTIFICATE">("LEAVE");
  const [reqTitle, setReqTitle] = useState("");
  const [reqDesc, setReqDesc] = useState("");

  async function loadAll(search = query) {
    setErrorMsg(null);
    try {
      const [mRes, gRes, pRes, metaRes] = await Promise.all([
        apiFetch<{ materials: MaterialItem[] }>(`/vault${search ? `?q=${encodeURIComponent(search)}` : ""}`),
        apiFetch<{ requests: GrievanceItem[] }>("/grievances"),
        apiFetch<{
          subjects: Array<{
            subjectCode: string;
            subjectName: string;
            averagePercent: number;
            isWeakSubject: boolean;
          }>;
        }>("/analytics/performance"),
        apiFetch<{ subjects: Array<{ id: string; code: string; name: string }> }>("/timetable/meta"),
      ]);
      setMaterials(mRes.materials);
      setGrievances(gRes.requests);
      setPerf(pRes.subjects);
      setSubjects(metaRes.subjects);
      if (!matSubjectId && metaRes.subjects[0]) setMatSubjectId(metaRes.subjects[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load campus data");
    }
  }

  useEffect(() => {
    setQuery(initialSearch);
    void loadAll(initialSearch);
  }, [initialSearch]);

  async function upvote(id: string) {
    setErrorMsg(null);
    try {
      await apiFetch(`/vault/${id}/upvote`, { method: "POST" });
      trackEvent("vault_upvote", { material_id: id });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upvote material");
    }
  }

  async function addMaterial(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/vault", {
        method: "POST",
        body: JSON.stringify({
          subjectId: matSubjectId,
          title: matTitle,
          type: matType,
          year: new Date().getFullYear(),
          fileUrl: matUrl,
        }),
      });
      setMatTitle("");
      setMatUrl("");
      setShowAddMaterial(false);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add study material");
    }
  }

  async function submitRequest(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/grievances", {
        method: "POST",
        body: JSON.stringify({ type: reqType, title: reqTitle, description: reqDesc }),
      });
      trackEvent("grievance_submit", { request_type: reqType });
      setReqTitle("");
      setReqDesc("");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit request");
    }
  }

  async function updateStatus(id: string, status: GrievanceItem["status"]) {
    setErrorMsg(null);
    try {
      await apiFetch(`/grievances/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update request status");
    }
  }

  const headers: Record<"vault" | "results" | "grievances", { title: string; desc: string }> = {
    vault: {
      title: "Notes & PYQ Vault",
      desc: "Searchable, community-upvoted study notes, syllabus PDFs, and previous year question papers.",
    },
    results: {
      title: "Results & Analytics",
      desc: "Per-subject exam performance trends and automatic weak-subject detection (<65%).",
    },
    grievances: {
      title: "Requests & Grievances",
      desc: "Submit and track campus grievances, leave applications, and bonafide certificate requests.",
    },
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
          {headers[section].title}
        </h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-0.5">{headers[section].desc}</p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      {section === "vault" && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> Study Material Repository
            </h2>
            <button
              onClick={() => setShowAddMaterial((s) => !s)}
              className="px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Share Material
            </button>
          </div>

          {showAddMaterial && (
            <form
              onSubmit={addMaterial}
              className="p-4 rounded-xl bg-[var(--muted)]/60 border border-[var(--border)] space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={matSubjectId}
                  onChange={(e) => setMatSubjectId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={matType}
                  onChange={(e) => setMatType(e.target.value as "NOTES" | "PYQ" | "SYLLABUS")}
                  className="px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                >
                  <option value="NOTES">NOTES</option>
                  <option value="PYQ">PYQ</option>
                  <option value="SYLLABUS">SYLLABUS</option>
                </select>
              </div>
              <input
                value={matTitle}
                onChange={(e) => setMatTitle(e.target.value)}
                placeholder="Title (e.g. OS Unit 4 Notes)..."
                className="w-full px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                required
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  required
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#4F46E5] text-xs font-medium text-white cursor-pointer"
                >
                  Upload
                </button>
              </div>
            </form>
          )}

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3 top-2.5" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void loadAll(query);
                }}
                placeholder="Search subject, code, or PYQ..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-sm text-[var(--foreground)]"
              />
            </div>
            <button
              onClick={() => void loadAll(query)}
              className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white cursor-pointer"
            >
              Search
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {materials.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-xl bg-[var(--muted)]/40 border border-[var(--border)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {m.type}
                    </span>
                    <span className="text-xs font-mono text-[var(--muted-foreground)]">{m.subject.code}</span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--foreground)] mt-1 truncate">{m.title}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    Uploaded by {m.uploader.fullName}
                  </div>
                </div>
                <button
                  onClick={() => void upvote(m.id)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> {m.upvoteCount}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "results" && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-[var(--foreground)] flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" /> Assessment Ledger & Weak-Subject Detection
          </h2>
          {perf.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] py-4">
              Assessment results appear here for student accounts (try switching to Student Priya).
            </p>
          ) : (
            <div className="grid md:grid-cols-3 gap-4">
              {perf.map((p) => (
                <div
                  key={p.subjectCode}
                  className={`p-4 rounded-xl border space-y-2 ${
                    p.isWeakSubject
                      ? "bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/40"
                      : "bg-[var(--muted)]/40 border-[var(--border)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-[var(--secondary)] text-[var(--secondary-foreground)]">
                      {p.subjectCode}
                    </span>
                    <span
                      className={`text-lg font-bold tabular-nums ${
                        p.isWeakSubject
                          ? "text-amber-600 dark:text-amber-300"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {p.averagePercent}%
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--foreground)]">{p.subjectName}</div>
                  <div className="w-full h-2 rounded-full bg-[var(--border)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${p.isWeakSubject ? "bg-amber-500" : "bg-emerald-500"}`}
                      style={{ width: `${Math.min(100, p.averagePercent)}%` }}
                    />
                  </div>
                  {p.isWeakSubject && (
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <TrendingDown className="w-3.5 h-3.5" /> Flagged below 65% target — review Vault PYQs.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === "grievances" && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-[var(--foreground)] flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Grievances, Leave & Certificate Requests
          </h2>

          {user.role === "STUDENT" && (
            <form
              onSubmit={submitRequest}
              className="grid md:grid-cols-4 gap-3 p-4 rounded-xl bg-[var(--muted)]/60 border border-[var(--border)]"
            >
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as "GRIEVANCE" | "LEAVE" | "CERTIFICATE")}
                className="px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="LEAVE">Leave Request</option>
                <option value="CERTIFICATE">Certificate / Bonafide</option>
                <option value="GRIEVANCE">Grievance</option>
              </select>
              <input
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                placeholder="Request title..."
                className="px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                required
              />
              <input
                value={reqDesc}
                onChange={(e) => setReqDesc(e.target.value)}
                placeholder="Brief reason..."
                className="px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white cursor-pointer"
              >
                Submit Request
              </button>
            </form>
          )}

          <div className="space-y-2.5">
            {grievances.map((g) => (
              <div
                key={g.id}
                className="p-4 rounded-xl bg-[var(--muted)]/40 border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--secondary-foreground)]">
                      {g.type}
                    </span>
                    <span className="text-sm font-semibold text-[var(--foreground)]">{g.title}</span>
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)] mt-1">{g.description}</p>
                  <div className="text-[11px] text-[var(--muted-foreground)] mt-1">
                    {g.requester.fullName} ({g.requester.rollOrEmpId})
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${STATUS_STYLE[g.status]}`}>
                    {g.status}
                  </span>
                  {user.role !== "STUDENT" && (
                    <select
                      value={g.status}
                      onChange={(e) => void updateStatus(g.id, e.target.value as GrievanceItem["status"])}
                      className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_REVIEW">IN_REVIEW</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="REJECTED">REJECTED</option>
                      <option value="RESOLVED">RESOLVED</option>
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
