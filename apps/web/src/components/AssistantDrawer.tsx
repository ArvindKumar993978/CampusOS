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
        className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl flex items-center gap-2 text-sm font-medium cursor-pointer"
      >
        <Bot className="w-4 h-4" /> Campus Assistant
      </button>

      {open && (
        <div className="fixed bottom-20 right-5 z-50 w-80 sm:w-96 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[480px]">
          <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-400" /> CampusOS Assistant
            </span>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 space-y-2.5 overflow-y-auto flex-1 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl whitespace-pre-line ${
                  m.role === "user"
                    ? "bg-indigo-600 text-white ml-8"
                    : "bg-slate-800 text-slate-200 mr-6"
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
                className="text-[11px] px-2 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-indigo-300 cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="p-2.5 border-t border-slate-800 flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask CampusOS..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
