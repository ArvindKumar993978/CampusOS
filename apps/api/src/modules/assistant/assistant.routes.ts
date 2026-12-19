import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { requireAuth } from "../../middleware/auth.js";
import { calculateAttendanceMetrics, isAttendedStatus } from "../../utils/attendanceStats.js";

export const assistantRouter = Router();

const querySchema = z.object({
  question: z.string().min(2).max(400),
});

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${hr12}:${String(m).padStart(2, "0")} ${suffix}`;
}

assistantRouter.post("/ask", requireAuth, async (req, res, next) => {
  try {
    const { question } = querySchema.parse(req.body);
    const q = question.toLowerCase();

    if (q.includes("attendance") || q.includes("75") || q.includes("skip") || q.includes("bunk")) {
      const records = await prisma.attendanceRecord.findMany({
        where: { studentId: req.user!.id },
        include: {
          attendanceSession: {
            include: { classSession: { include: { timetableSlot: { include: { subject: true } } } } },
          },
        },
      });
      if (records.length === 0) {
        res.json({ answer: "You don't have any recorded attendance sessions yet." });
        return;
      }

      const map = new Map<string, { name: string; attended: number; total: number }>();
      for (const r of records) {
        const subj = r.attendanceSession.classSession.timetableSlot.subject;
        const curr = map.get(subj.id) ?? { name: `${subj.code} (${subj.name})`, attended: 0, total: 0 };
        curr.total += 1;
        if (isAttendedStatus(r.status)) {
          curr.attended += 1;
        }
        map.set(subj.id, curr);
      }

      const lines = Array.from(map.values()).map((s) => {
        const m = calculateAttendanceMetrics(s.attended, s.total, 75);
        return m.belowThreshold
          ? `• ${s.name}: ${m.percentage}% (${s.attended}/${s.total}) — attend the next ${m.classesNeededForThreshold} class(es) to reach 75%.`
          : `• ${s.name}: ${m.percentage}% (${s.attended}/${s.total}) — safe to skip ${m.safeToSkip} class(es).`;
      });

      res.json({ answer: `Here is your live attendance breakdown:\n${lines.join("\n")}` });
      return;
    }

    if (q.includes("class") || q.includes("next") || q.includes("timetable") || q.includes("schedule")) {
      const classGroupId = req.user!.classGroupIds[0];
      const slots = await prisma.timetableSlot.findMany({
        where: classGroupId ? { classGroupId } : { teacherId: req.user!.id },
        include: { subject: true, teacher: true },
        orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
        take: 4,
      });

      if (slots.length === 0) {
        res.json({ answer: "No upcoming timetable slots found for your account." });
        return;
      }

      const formatted = slots.map(
        (s) =>
          `• ${DAY_NAMES[s.dayOfWeek]} ${formatTime(s.startMinute)}: ${s.subject.code} ${s.subject.name} (${s.room}, ${s.teacher.fullName})`
      );
      res.json({ answer: `Upcoming scheduled lectures:\n${formatted.join("\n")}` });
      return;
    }

    if (q.includes("notice") || q.includes("exam") || q.includes("announcement")) {
      const notices = await prisma.notice.findMany({
        where: { institutionId: req.user!.institutionId },
        orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
        take: 3,
      });
      const text = notices.map((n) => `• ${n.title}: ${n.body}`).join("\n");
      res.json({ answer: text ? `Latest campus notices:\n${text}` : "No recent notices found." });
      return;
    }

    if (q.includes("note") || q.includes("pyq") || q.includes("material") || q.includes("study")) {
      const materials = await prisma.studyMaterial.findMany({
        where: { subject: { institutionId: req.user!.institutionId } },
        include: { subject: true },
        orderBy: { upvoteCount: "desc" },
        take: 3,
      });
      const text = materials
        .map((m) => `• [${m.type}] ${m.subject.code}: ${m.title} (${m.upvoteCount} upvotes)`)
        .join("\n");
      res.json({ answer: text ? `Top study materials in Vault:\n${text}` : "No study materials found yet." });
      return;
    }

    if (q.includes("grievance") || q.includes("leave") || q.includes("certificate") || q.includes("request")) {
      const requests = await prisma.grievanceRequest.findMany({
        where: { institutionId: req.user!.institutionId, requesterId: req.user!.id },
        orderBy: { createdAt: "desc" },
        take: 3,
      });
      const text = requests.map((r) => `• [${r.type}] ${r.title} — Status: ${r.status}`).join("\n");
      res.json({ answer: text ? `Your recent requests:\n${text}` : "You have no submitted requests." });
      return;
    }

    res.json({
      answer:
        "I can answer scoped questions about your attendance buffer ('What is my attendance?'), upcoming classes ('When is my next class?'), exam notices ('Any exam notices?'), study materials ('Top PYQs?'), or request status ('My certificate request?').",
    });
  } catch (err) {
    next(err);
  }
});
