import { FormEvent, useState } from "react";
import { GraduationCap, ShieldCheck, Users } from "lucide-react";
import { apiFetch, setToken } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import { AuthUser } from "../types";

interface LoginViewProps {
  onSuccess: (user: AuthUser, token: string) => void;
}

const DEMO_ACCOUNTS = [
  { label: "Admin (Dr. Meera)", email: "admin@dit.edu", badge: "ADMIN" },
  { label: "Teacher (Prof. Rao)", email: "rao@dit.edu", badge: "FACULTY" },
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
    <div className="min-h-screen bg-[var(--background)] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-2xl overflow-hidden border border-[var(--border)] shadow-lg bg-[var(--card)]">
        {/* Left Navy Showcase (matches persistent #111827 sidebar) */}
        <div className="bg-[#111827] text-white p-7 md:p-8 flex flex-col justify-between space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#1F2937] border border-[#374151] text-indigo-300 text-[11px] font-medium mb-4">
              <GraduationCap className="w-3.5 h-3.5" />
              Enterprise v2.4 · Unified College OS
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">CampusOS</h1>
            <p className="text-[#9CA3AF] mt-2 text-xs leading-relaxed">
              One real-time workspace replacing scattered WhatsApp groups, paper notices, Google Forms, and Excel attendance.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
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
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#1F2937] hover:bg-[#374151]/70 border border-[#374151] text-left transition cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{acc.label}</div>
                    <div className="text-[11px] text-[#9CA3AF]">{acc.email}</div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#4F46E5]/20 text-indigo-300 border border-indigo-500/30">
                    {acc.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-[#9CA3AF]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Rotating QR + Geo-fence
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-indigo-400" /> Multi-tenant RBAC
            </span>
          </div>
        </div>

        {/* Right Clean Sign-In Card */}
        <form onSubmit={handleSubmit} className="p-7 md:p-8 flex flex-col justify-center space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--foreground)]">Sign in to your institution</h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Enter your college code and credentials or select a demo account.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
              Institution Code
            </label>
            <input
              value={institutionCode}
              onChange={(e) => setInstitutionCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-sm text-[var(--foreground)] focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-sm text-[var(--foreground)] focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-sm text-[var(--foreground)] focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-white font-medium text-sm transition cursor-pointer"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
