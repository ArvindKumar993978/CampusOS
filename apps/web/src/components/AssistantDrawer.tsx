import { FormEvent, useState } from "react";
import { Bot, Send, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { trackEvent } from "../lib/firebase";

export function AssistantDrawer() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Array<{ role: "user" | "bot"; text: string }>>([
    {
      role: "bot",
      text: "Hi! Ask me about your attendance buffer, next scheduled class, or latest exam notices.",
    },
  ]);

  async function ask(text: string) {
    if (!text.trim()) return;
    setMessages((prev) => [...prev, { role: "user", text }]);
    setQuestion("");
    try {
      const res = await apiFetch<{ answer: string }>("/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ question: text }),
      });
      trackEvent("assistant_ask");
      setMessages((prev) => [...prev, { role: "bot", text: res.answer }]);
    } catch {
      setMessages((prev) => [...prev, { role: "bot", text: "Unable to fetch scoped campus data right now." }]);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] text-white shadow-lg flex items-center gap-2 text-xs font-semibold cursor-pointer"
      >
        <Bot className="w-4 h-4" /> Campus Assistant
      </button>

      {open && (
        <div className="fixed bottom-18 right-5 z-50 w-80 sm:w-96 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[480px]">
          <div className="px-4 py-3 bg-[#111827] text-white flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#818CF8]" /> CampusOS Assistant
            </span>
            <button onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 space-y-2.5 overflow-y-auto flex-1 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl whitespace-pre-line ${
                  m.role === "user"
                    ? "bg-[#4F46E5] text-white ml-8"
                    : "bg-[var(--muted)] text-[var(--foreground)] mr-6 border border-[var(--border)]"
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          <div className="px-3 pb-2 flex flex-wrap gap-1.5">
            {["What is my attendance?", "When is my next class?", "Any exam notices?"].map((chip) => (
              <button
                key={chip}
                onClick={() => void ask(chip)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80 cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="p-2.5 border-t border-[var(--border)] flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask CampusOS..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#4F46E5] text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
