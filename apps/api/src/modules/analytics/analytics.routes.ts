import { Router } from "express";
import { prisma } from "../../config/db.js";
import { requireAuth } from "../../middleware/auth.js";

export const analyticsRouter = Router();

analyticsRouter.get("/performance", requireAuth, async (req, res, next) => {
  try {
    const results = await prisma.assessmentResult.findMany({
      where: { studentId: req.user!.id },
      include: { subject: true },
      orderBy: { recordedAt: "asc" },
    });

    const bySubject = new Map<
      string,
      { subjectCode: string; subjectName: string; totalScored: number; totalMax: number; exams: Array<{ examType: string; percentage: number }> }
    >();

    for (const r of results) {
      const entry = bySubject.get(r.subjectId) ?? {
        subjectCode: r.subject.code,
        subjectName: r.subject.name,
        totalScored: 0,
        totalMax: 0,
        exams: [],
      };
      entry.totalScored += r.scored;
      entry.totalMax += r.maxScore;
      entry.exams.push({
        examType: r.examType,
        percentage: Number(((r.scored / r.maxScore) * 100).toFixed(1)),
      });
      bySubject.set(r.subjectId, entry);
    }

    const subjects = Array.from(bySubject.values()).map((s) => {
      const avg = s.totalMax > 0 ? Number(((s.totalScored / s.totalMax) * 100).toFixed(1)) : 0;
      return {
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        averagePercent: avg,
        isWeakSubject: avg < 65,
        exams: s.exams,
      };
    });

    res.json({ subjects });
  } catch (err) {
    next(err);
  }
});
