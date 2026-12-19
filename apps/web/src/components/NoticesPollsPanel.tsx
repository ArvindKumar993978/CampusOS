import { FormEvent, useState } from "react";
import { AlertTriangle, BarChart3, Megaphone, Pin } from "lucide-react";
import { apiFetch } from "../lib/api";
import { trackEvent } from "../lib/firebase";
import { AuthUser, NoticeItem, PollItem } from "../types";

interface NoticesPollsPanelProps {
  user: AuthUser;
  notices: NoticeItem[];
  polls: PollItem[];
  onRefresh: () => void;
}

export function NoticesPollsPanel({ user, notices, polls, onRefresh }: NoticesPollsPanelProps) {
  const crMembership = user.memberships?.find((m) => m.isCR);
  const canBroadcast = user.role !== "STUDENT" || Boolean(crMembership);
  const defaultClassId = user.memberships?.[0]?.classGroupId ?? "";

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptionsText, setPollOptionsText] = useState("Option A, Option B, Option C");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function publishNotice(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/notices", {
        method: "POST",
        body: JSON.stringify({
          title,
          body,
          classGroupId: user.role === "INSTITUTION_ADMIN" ? null : defaultClassId || null,
        }),
      });
      trackEvent("notice_created", { scope: user.role === "INSTITUTION_ADMIN" ? "campus" : "class" });
      setTitle("");
      setBody("");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to publish notice");
    }
  }

  async function createPoll(e: FormEvent) {
    e.preventDefault();
    if (!defaultClassId) return;
    setErrorMsg(null);
    try {
      const options = pollOptionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch("/notices/polls", {
        method: "POST",
        body: JSON.stringify({ classGroupId: defaultClassId, question: pollQuestion, options }),
      });
      setPollQuestion("");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create poll");
    }
  }

  async function vote(pollId: string, optionId: string) {
    setErrorMsg(null);
    try {
      await apiFetch(`/notices/polls/${pollId}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionId }),
      });
      trackEvent("poll_vote", { poll_id: pollId });
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit vote");
    }
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-indigo-400" /> Notices & Announcements
            </h2>

            {canBroadcast && (
              <form onSubmit={publishNotice} className="space-y-2.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="text-xs font-medium text-indigo-300">
                  {crMembership ? `CR Broadcast (${crMembership.className})` : "Post New Notice"}
                </div>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Notice headline..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  required
                />
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Details or deadline..."
                  rows={2}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  required
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white cursor-pointer"
                >
                  Broadcast Live
                </button>
              </form>
            )}

            <div className="space-y-3">
              {notices.map((n) => (
                <div key={n.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                      {n.isPinned && <Pin className="w-3.5 h-3.5 text-amber-400" />}
                      {n.title}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {n.classGroup ? n.classGroup.name : "CAMPUS-WIDE"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.body}</p>
                  <div className="text-[11px] text-slate-500">
                    By {n.author.fullName} · {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-400" /> CR Hub — Live Class Polls
            </h2>

            {canBroadcast && defaultClassId && (
              <form onSubmit={createPoll} className="space-y-2.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="text-xs font-medium text-emerald-300">Launch Instant Class Poll</div>
                <input
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Ask your class..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  required
                />
                <input
                  value={pollOptionsText}
                  onChange={(e) => setPollOptionsText(e.target.value)}
                  placeholder="Comma-separated options..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300"
                  required
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
                >
                  Create Poll
                </button>
              </form>
            )}

            <div className="space-y-4">
              {polls.map((poll) => (
                <div key={poll.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-white">{poll.question}</div>
                    <div className="text-[11px] text-slate-400">
                      {poll.className} · By {poll.createdBy} · {poll.totalVotes} vote(s)
                    </div>
                  </div>
                  <div className="space-y-2">
                    {poll.options.map((opt) => {
                      const pct = poll.totalVotes > 0 ? Math.round((opt.votes / poll.totalVotes) * 100) : 0;
                      const isMine = poll.myVoteOptionId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => void vote(poll.id, opt.id)}
                          className={`w-full text-left p-2.5 rounded-lg border relative overflow-hidden transition cursor-pointer ${
                            isMine
                              ? "border-indigo-500 bg-indigo-500/15"
                              : "border-slate-800 bg-slate-900 hover:border-slate-700"
                          }`}
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-indigo-500/15 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex justify-between text-xs font-medium text-white">
                            <span>{opt.label}</span>
                            <span>{pct}%</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
