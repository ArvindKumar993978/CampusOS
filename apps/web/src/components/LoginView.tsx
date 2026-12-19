import { FormEvent, useState } from "react";
import { GraduationCap, ShieldCheck, Users } from "lucide-react";
import { apiFetch, setToken } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import { AuthUser } from "../types";

interface LoginViewProps {
  onSuccess: (user: AuthUser, token: string) => void;
}

const DEMO_ACCOUNTS = [
  { label: "Admin (Dr. Meera)", email: "admin@dit.edu", badge: "INSTITUTION_ADMIN" },
  { label: "Teacher (Prof. Rao)", email: "rao@dit.edu", badge: "TEACHER" },
  { label: "Class Rep (Arjun CR)", email: "arjun.cr@dit.edu", badge: "STUDENT + CR" },
  { label: "Student (Priya <75%)", email: "priya@dit.edu", badge: "STUDENT" },
];

export function LoginView({ onSuccess }: LoginViewProps) {
  const [institutionCode, setInstitutionCode] = useState("DIT2026");
  const [email, setEmail] = useState("priya@dit.edu");
  const [password, setPassword] = useState("Password@123");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function performLogin(targetEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ institutionCode, email: targetEmail, password }),
      });
      setToken(res.token);
      trackEvent("login", { method: "campusos_jwt", role: res.user.role });
      onSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void performLogin(email);
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 gap-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 md:p-8 shadow-2xl">
        <div className="flex flex-col justify-between space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-medium mb-4">
              <GraduationCap className="w-4 h-4" />
              Unified College Operating System
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">CampusOS</h1>
            <p className="text-slate-400 mt-2 text-sm leading-relaxed">
              One real-time workspace replacing scattered WhatsApp groups, paper notices, Google Forms, and Excel attendance.
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              1-Click Seeded Demo Accounts (DIT2026)
            </p>
            <div className="grid grid-cols-1 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    void performLogin(acc.email);
                  }}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-800/80 hover:bg-indigo-600/20 border border-slate-700 hover:border-indigo-500/50 text-left transition"
                >
                  <div>
                    <div className="text-sm font-medium text-white">{acc.label}</div>
                    <div className="text-xs text-slate-400">{acc.email}</div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-700 text-indigo-300">
                    {acc.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Rotating QR + Geo-fence
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-indigo-400" /> Multi-tenant RBAC
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="bg-slate-950/60 border border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Sign in to your institution</h2>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Institution Code</label>
            <input
              value={institutionCode}
              onChange={(e) => setInstitutionCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm transition cursor-pointer"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
