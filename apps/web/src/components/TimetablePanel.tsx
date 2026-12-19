import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, PlusCircle, UserCheck } from "lucide-react";
import { apiFetch } from "../lib/api";
import { AuthUser, TimetableSlotItem } from "../types";

interface TimetablePanelProps {
  user: AuthUser;
  slots: TimetableSlotItem[];
  onRefresh: () => void;
}

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMin(m: number): string {
  const h = Math.floor(m / 60);
  const mins = m % 60;
  return `${String(h).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function TimetablePanel({ user, slots, onRefresh }: TimetablePanelProps) {
  const isStaff = user.role === "TEACHER" || user.role === "INSTITUTION_ADMIN";
  const isAdmin = user.role === "INSTITUTION_ADMIN";

  const [teachers, setTeachers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [classGroups, setClassGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);

  const [subSlotId, setSubSlotId] = useState("");
  const [subTeacherId, setSubTeacherId] = useState("");
  const [subDate, setSubDate] = useState(new Date().toISOString().slice(0, 10));
  const [subNote, setSubNote] = useState("Faculty on medical leave");

  // Admin add-slot state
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

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">
          {feedback}
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2 mb-4">
          <CalendarClock className="w-5 h-5 text-indigo-400" /> Weekly Timetable & Live Substitutions
        </h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {slots.map((slot) => {
            const latestSub = slot.sessions.find((s) => s.status === "SUBSTITUTED");
            return (
              <div key={slot.id} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                    {DAYS[slot.dayOfWeek]} · {formatMin(slot.startMinute)}–{formatMin(slot.endMinute)}
                  </span>
                  <span className="text-xs text-slate-400">{slot.room}</span>
                </div>
                <div className="text-sm font-semibold text-white">
                  {slot.subject.code} — {slot.subject.name}
                </div>
                <div className="text-xs text-slate-400">
                  {slot.classGroup.name} · {slot.teacher.fullName}
                </div>
                {latestSub?.substituteTeacher && (
                  <div className="text-xs px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                    Substituted by {latestSub.substituteTeacher.fullName} ({latestSub.sessionDate.slice(0, 10)})
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {isStaff && (
        <form
          onSubmit={assignSubstitute}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-amber-400" /> Mark Absence & Push Instant Substitution Alert
          </h3>
          <div className="grid md:grid-cols-4 gap-3">
            <select
              value={subSlotId}
              onChange={(e) => setSubSlotId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {DAYS[s.dayOfWeek]} {s.subject.code} ({s.classGroup.name})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={subDate}
              onChange={(e) => setSubDate(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <select
              value={subTeacherId}
              onChange={(e) => setSubTeacherId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-sm font-medium text-white cursor-pointer"
            >
              Assign Substitute
            </button>
          </div>
          <input
            value={subNote}
            onChange={(e) => setSubNote(e.target.value)}
            placeholder="Reason / instruction for students..."
            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          />
        </form>
      )}

      {isAdmin && (
        <form
          onSubmit={createSlot}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-indigo-400" /> Admin: Add Timetable Slot (With Clash Detection)
          </h3>
          <div className="grid md:grid-cols-3 lg:grid-cols-6 gap-3">
            <select
              value={newClassId}
              onChange={(e) => setNewClassId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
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
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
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
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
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
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            >
              {DAYS.slice(1).map((d, idx) => (
                <option key={d} value={idx + 1}>
                  {d}
                </option>
              ))}
            </select>
            <div className="flex gap-1">
              <input
                type="number"
                value={newStartMin}
                onChange={(e) => setNewStartMin(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                title="Start minute from midnight"
              />
              <input
                type="number"
                value={newEndMin}
                onChange={(e) => setNewEndMin(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                title="End minute from midnight"
              />
            </div>
            <div className="flex gap-2">
              <input
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="Room"
                className="w-20 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="flex-1 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white cursor-pointer"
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
