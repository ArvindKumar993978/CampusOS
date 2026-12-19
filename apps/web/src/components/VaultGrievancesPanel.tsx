import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, BookOpen, FileText, Plus, Search, ThumbsUp, TrendingDown } from "lucide-react";
import { apiFetch } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import { AuthUser, GrievanceItem, MaterialItem } from "../types";

interface VaultGrievancesPanelProps {
  user: AuthUser;
}

export function VaultGrievancesPanel({ user }: VaultGrievancesPanelProps) {
  const [query, setQuery] = useState("");
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [perf, setPerf] = useState<Array<{ subjectCode: string; subjectName: string; averagePercent: number; isWeakSubject: boolean }>>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add material state
  const [showAddMaterial, setShowAddMaterial] = useState(false);
  const [matSubjectId, setMatSubjectId] = useState("");
  const [matTitle, setMatTitle] = useState("");
  const [matType, setMatType] = useState<"NOTES" | "PYQ" | "SYLLABUS">("NOTES");
  const [matUrl, setMatUrl] = useState("");

  // Grievance / request state
  const [reqType, setReqType] = useState<"GRIEVANCE" | "LEAVE" | "CERTIFICATE">("LEAVE");
  const [reqTitle, setReqTitle] = useState("");
  const [reqDesc, setReqDesc] = useState("");

  async function loadAll(search = query) {
    setErrorMsg(null);
    try {
      const [mRes, gRes, pRes, metaRes] = await Promise.all([
        apiFetch<{ materials: MaterialItem[] }>(`/vault${search ? `?q=${encodeURIComponent(search)}` : ""}`),
        apiFetch<{ requests: GrievanceItem[] }>("/grievances"),
        apiFetch<{ subjects: Array<{ subjectCode: string; subjectName: string; averagePercent: number; isWeakSubject: boolean }> }>(
          "/analytics/performance"
        ),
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
    void loadAll("");
  }, []);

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

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Notes & PYQ Vault */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-indigo-400" /> Notes & PYQ Vault
            </h2>
            <button
              onClick={() => setShowAddMaterial((s) => !s)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-indigo-300 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Share Material
            </button>
          </div>

          {showAddMaterial && (
            <form onSubmit={addMaterial} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={matSubjectId}
                  onChange={(e) => setMatSubjectId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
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
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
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
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                required
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  required
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-xs font-medium text-white cursor-pointer"
                >
                  Upload
                </button>
              </div>
            </form>
          )}

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void loadAll(query);
                }}
                placeholder="Search subject, code, or PYQ..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
            <button
              onClick={() => void loadAll(query)}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 text-xs font-medium text-white cursor-pointer"
            >
              Search
            </button>
          </div>

          <div className="space-y-2.5">
            {materials.map((m) => (
              <div
                key={m.id}
                className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                      {m.type}
                    </span>
                    <span className="text-xs text-slate-400">{m.subject.code}</span>
                  </div>
                  <div className="text-sm font-medium text-white mt-1">{m.title}</div>
                  <div className="text-[11px] text-slate-500">Uploaded by {m.uploader.fullName}</div>
                </div>
                <button
                  onClick={() => void upvote(m.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600/25 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5 text-indigo-400" /> {m.upvoteCount}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Performance & Weak-Subject Detection */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <TrendingDown className="w-5 h-5 text-amber-400" /> Results & Weak-Subject Detection
          </h2>
          {perf.length === 0 ? (
            <p className="text-sm text-slate-500">Assessment results appear here for student accounts.</p>
          ) : (
            <div className="space-y-3">
              {perf.map((p) => (
                <div
                  key={p.subjectCode}
                  className={`p-3.5 rounded-xl border ${
                    p.isWeakSubject
                      ? "bg-amber-500/10 border-amber-500/40"
                      : "bg-slate-950/60 border-slate-800"
                  }`}
                >
                  <div className="flex justify-between text-sm font-medium text-white">
                    <span>
                      {p.subjectCode} — {p.subjectName}
                    </span>
                    <span className={p.isWeakSubject ? "text-amber-300" : "text-emerald-400"}>
                      {p.averagePercent}%
                    </span>
                  </div>
                  {p.isWeakSubject && (
                    <p className="text-xs text-amber-300 mt-1">
                      Flagged for extra practice: scored below 65% target.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grievances, Leave & Certificate Requests */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-emerald-400" /> Grievances, Leave & Certificate Requests
        </h2>

        {user.role === "STUDENT" && (
          <form onSubmit={submitRequest} className="grid md:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
            <select
              value={reqType}
              onChange={(e) => setReqType(e.target.value as "GRIEVANCE" | "LEAVE" | "CERTIFICATE")}
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
            >
              <option value="LEAVE">Leave Request</option>
              <option value="CERTIFICATE">Certificate / Bonafide</option>
              <option value="GRIEVANCE">Grievance</option>
            </select>
            <input
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="Request title..."
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              required
            />
            <input
              value={reqDesc}
              onChange={(e) => setReqDesc(e.target.value)}
              placeholder="Brief reason..."
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              required
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
            >
              Submit Request
            </button>
          </form>
        )}

        <div className="space-y-2.5">
          {grievances.map((g) => (
            <div
              key={g.id}
              className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {g.type}
                  </span>
                  <span className="text-sm font-medium text-white">{g.title}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{g.description}</p>
                <div className="text-[11px] text-slate-500 mt-1">
                  {g.requester.fullName} ({g.requester.rollOrEmpId})
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300">
                  {g.status}
                </span>
                {user.role !== "STUDENT" && (
                  <select
                    value={g.status}
                    onChange={(e) => void updateStatus(g.id, e.target.value as GrievanceItem["status"])}
                    className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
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
    </div>
  );
}
