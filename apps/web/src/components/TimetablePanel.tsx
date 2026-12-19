import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, PlusCircle, UserCheck } from "lucide-react";
import { apiFetch } from "../lib/api";
import { AuthUser, TimetableSlotItem } from "../types";

interface TimetablePanelProps {
  user: AuthUser;
  slots: TimetableSlotItem[];
  onRefresh: () => void;
}

const DAYS = [
  { id: 1, label: "Monday" },
  { id: 2, label: "Tuesday" },
  { id: 3, label: "Wednesday" },
  { id: 4, label: "Thursday" },
  { id: 5, label: "Friday" },
];

const BORDER_ACCENTS = [
  "border-l-[#4F46E5]",
  "border-l-[#06B6D4]",
  "border-l-[#8B5CF6]",
  "border-l-[#10B981]",
  "border-l-[#F59E0B]",
];

function formatMin(m: number): string {
  const h = Math.floor(m / 60);
  const mins = m % 60;
  return `${String(h).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function TimetablePanel({ user, slots, onRefresh }: TimetablePanelProps) {
  const isStaff = user.role === "TEACHER" || user.role === "INSTITUTION_ADMIN";
  const isAdmin = user.role === "INSTITUTION_ADMIN";

  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [teachers, setTeachers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [classGroups, setClassGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);

  const [subSlotId, setSubSlotId] = useState("");
  const [subTeacherId, setSubTeacherId] = useState("");
  const [subDate, setSubDate] = useState(new Date().toISOString().slice(0, 10));
  const [subNote, setSubNote] = useState("Faculty on medical leave");

  const [newClassId, setNewClassId] = useState("");
  const [newSubjectId, setNewSubjectId] = useState("");
  const [newTeacherId, setNewTeacherId] = useState("");
  const [newDay, setNewDay] = useState(1);
  const [newStartMin, setNewStartMin] = useState(660);
  const [newEndMin, setNewEndMin] = useState(720);
  const [newRoom, setNewRoom] = useState("LH-205");

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isStaff) return;
    void apiFetch<{
      teachers: Array<{ id: string; fullName: string }>;
      classGroups: Array<{ id: string; name: string }>;
      subjects: Array<{ id: string; code: string; name: string }>;
    }>("/timetable/meta")
      .then((res) => {
        setTeachers(res.teachers);
        setClassGroups(res.classGroups);
        setSubjects(res.subjects);
        if (res.teachers[0]) {
          setSubTeacherId(res.teachers[0].id);
          setNewTeacherId(res.teachers[0].id);
        }
        if (res.classGroups[0]) setNewClassId(res.classGroups[0].id);
        if (res.subjects[0]) setNewSubjectId(res.subjects[0].id);
      })
      .catch(() => {});
  }, [isStaff]);

  useEffect(() => {
    if (!subSlotId && slots[0]) setSubSlotId(slots[0].id);
  }, [slots, subSlotId]);

  async function assignSubstitute(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiFetch("/timetable/substitute", {
        method: "POST",
        body: JSON.stringify({
          timetableSlotId: subSlotId,
          sessionDate: subDate,
          substituteTeacherId: subTeacherId,
          note: subNote,
        }),
      });
      setFeedback("Substitution saved & instant WebSocket alert pushed to class!");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to assign substitute");
    }
  }

  async function createSlot(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiFetch("/timetable/slots", {
        method: "POST",
        body: JSON.stringify({
          classGroupId: newClassId,
          subjectId: newSubjectId,
          teacherId: newTeacherId,
          dayOfWeek: Number(newDay),
          startMinute: Number(newStartMin),
          endMinute: Number(newEndMin),
          room: newRoom,
        }),
      });
      setFeedback("New timetable slot added (clash check passed).");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create slot");
    }
  }

  const courseChips = Array.from(new Set(slots.map((s) => s.subject.code)));
  const visibleSlots =
    subjectFilter === "ALL" ? slots : slots.filter((s) => s.subject.code === subjectFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">Timetable</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            5-day weekly lecture schedule, instant faculty substitution alerts, and conflict detection.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSubjectFilter("ALL")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition ${
              subjectFilter === "ALL"
                ? "bg-[#4F46E5] text-white"
                : "bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)]"
            }`}
          >
            All Courses
          </button>
          {courseChips.map((code) => (
            <button
              key={code}
              onClick={() => setSubjectFilter(code)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition ${
                subjectFilter === code
                  ? "bg-[#4F46E5] text-white"
                  : "bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)]"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs">
          {feedback}
        </div>
      )}

      {/* 5-Day Timetable Columns */}
      <div className="grid md:grid-cols-3 lg:grid-cols-5 gap-4">
        {DAYS.map((day, dayIdx) => {
          const daySlots = visibleSlots.filter((s) => s.dayOfWeek === day.id);
          return (
            <div
              key={day.id}
              className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                <span className="text-xs font-semibold text-[var(--foreground)]">{day.label}</span>
                <span className="text-[11px] text-[var(--muted-foreground)]">{daySlots.length} slot(s)</span>
              </div>
              {daySlots.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)] py-4 text-center">No lectures</p>
              ) : (
                <div className="space-y-2.5">
                  {daySlots.map((slot, idx) => {
                    const latestSub = slot.sessions.find((s) => s.status === "SUBSTITUTED");
                    const accent = BORDER_ACCENTS[(dayIdx + idx) % BORDER_ACCENTS.length];
                    return (
                      <div
                        key={slot.id}
                        className={`p-3 rounded-lg bg-[var(--muted)]/50 border border-[var(--border)] border-l-4 ${accent} space-y-1`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--secondary-foreground)]">
                            {slot.subject.code}
                          </span>
                          <span className="text-[10px] text-[var(--muted-foreground)]">{slot.room}</span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--foreground)]">{slot.subject.name}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {formatMin(slot.startMinute)}–{formatMin(slot.endMinute)} · {slot.teacher.fullName}
                        </div>
                        {latestSub?.substituteTeacher && (
                          <div className="text-[10px] px-2 py-1 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">
                            Sub: {latestSub.substituteTeacher.fullName}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {isStaff && (
        <form
          onSubmit={assignSubstitute}
          className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-xs space-y-4"
        >
          <h3 className="text-sm font-semibold text-[var(--foreground)] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-amber-500" /> Mark Absence & Push Instant Substitution Alert
          </h3>
          <div className="grid md:grid-cols-4 gap-3">
            <select
              value={subSlotId}
              onChange={(e) => setSubSlotId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {DAYS.find((d) => d.id === s.dayOfWeek)?.label} {s.subject.code} ({s.classGroup.name})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={subDate}
              onChange={(e) => setSubDate(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <select
              value={subTeacherId}
              onChange={(e) => setSubTeacherId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white cursor-pointer"
            >
              Assign Substitute
            </button>
          </div>
          <input
            value={subNote}
            onChange={(e) => setSubNote(e.target.value)}
            placeholder="Reason / instruction for students..."
            className="w-full px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          />
        </form>
      )}

      {isAdmin && (
        <form
          onSubmit={createSlot}
          className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-xs space-y-4"
        >
          <h3 className="text-sm font-semibold text-[var(--foreground)] flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> Admin: Add Timetable Slot (With Clash Detection)
          </h3>
          <div className="grid md:grid-cols-3 lg:grid-cols-6 gap-3">
            <select
              value={newClassId}
              onChange={(e) => setNewClassId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {classGroups.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={newSubjectId}
              onChange={(e) => setNewSubjectId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>
            <select
              value={newTeacherId}
              onChange={(e) => setNewTeacherId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
            <select
              value={newDay}
              onChange={(e) => setNewDay(Number(e.target.value))}
              className="px-3 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              {DAYS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <div className="flex gap-1">
              <input
                type="number"
                value={newStartMin}
                onChange={(e) => setNewStartMin(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <input
                type="number"
                value={newEndMin}
                onChange={(e) => setNewEndMin(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
            </div>
            <div className="flex gap-2">
              <input
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="Room"
                className="w-20 px-2 py-2 rounded-lg bg-[var(--muted)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                required
              />
              <button
                type="submit"
                className="flex-1 px-3 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-medium text-white cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
