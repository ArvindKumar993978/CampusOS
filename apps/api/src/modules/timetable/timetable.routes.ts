import { Router } from "express";
import { SessionStatus, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { AppError, requireAuth, requireRole } from "../../middleware/auth.js";
import { emitToClass, emitToUser } from "../../realtime/socket.js";
import { findSlotConflict } from "../../utils/timetableConflict.js";

export const timetableRouter = Router();

const createSlotSchema = z
  .object({
    classGroupId: z.string().min(1),
    subjectId: z.string().min(1),
    teacherId: z.string().min(1),
    dayOfWeek: z.number().int().min(1).max(7),
    startMinute: z.number().int().min(360).max(1320),
    endMinute: z.number().int().min(390).max(1380),
    room: z.string().min(1),
  })
  .refine((d) => d.endMinute > d.startMinute, {
    message: "End time must be after start time",
    path: ["endMinute"],
  });

const substituteSchema = z.object({
  timetableSlotId: z.string().min(1),
  sessionDate: z.string().min(8), // YYYY-MM-DD
  substituteTeacherId: z.string().min(1),
  note: z.string().max(300).optional(),
});

timetableRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    const classGroupId = (req.query.classGroupId as string | undefined) ?? req.user!.classGroupIds[0];

    const slots = await prisma.timetableSlot.findMany({
      where: {
        classGroup: { institutionId: req.user!.institutionId },
        ...(req.user!.role === UserRole.TEACHER
          ? { teacherId: req.user!.id }
          : classGroupId
            ? { classGroupId }
            : {}),
      },
      include: {
        subject: true,
        classGroup: true,
        teacher: { select: { id: true, fullName: true, rollOrEmpId: true } },
        sessions: {
          where: { sessionDate: { gte: new Date(new Date().setUTCHours(0, 0, 0, 0)) } },
          include: {
            substituteTeacher: { select: { id: true, fullName: true } },
          },
          orderBy: { sessionDate: "asc" },
          take: 3,
        },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });

    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

timetableRouter.get("/meta", requireAuth, async (req, res, next) => {
  try {
    const [classGroups, subjects, teachers] = await Promise.all([
      prisma.classGroup.findMany({ where: { institutionId: req.user!.institutionId } }),
      prisma.subject.findMany({ where: { institutionId: req.user!.institutionId } }),
      prisma.user.findMany({
        where: { institutionId: req.user!.institutionId, role: UserRole.TEACHER },
        select: { id: true, fullName: true, email: true, rollOrEmpId: true },
      }),
    ]);
    res.json({ classGroups, subjects, teachers });
  } catch (err) {
    next(err);
  }
});

timetableRouter.post(
  "/slots",
  requireAuth,
  requireRole(UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const body = createSlotSchema.parse(req.body);
      const existing = await prisma.timetableSlot.findMany({
        where: {
          dayOfWeek: body.dayOfWeek,
          classGroup: { institutionId: req.user!.institutionId },
        },
      });

      const [classGroup, subject, teacher] = await Promise.all([
        prisma.classGroup.findUnique({ where: { id: body.classGroupId } }),
        prisma.subject.findUnique({ where: { id: body.subjectId } }),
        prisma.user.findUnique({ where: { id: body.teacherId } }),
      ]);
      if (!classGroup || classGroup.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Class group not found");
      }
      if (!subject || subject.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Subject not found");
      }
      if (!teacher || teacher.institutionId !== req.user!.institutionId || teacher.role !== UserRole.TEACHER) {
        throw new AppError(404, "Teacher not found");
      }

      const conflict = findSlotConflict(body, existing);
      if (conflict) {
        throw new AppError(409, conflict);
      }

      const created = await prisma.timetableSlot.create({
        data: body,
        include: {
          subject: true,
          classGroup: true,
          teacher: { select: { id: true, fullName: true } },
        },
      });
      res.status(201).json({ slot: created });
    } catch (err) {
      next(err);
    }
  }
);

timetableRouter.post(
  "/substitute",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const body = substituteSchema.parse(req.body);
      const slot = await prisma.timetableSlot.findUnique({
        where: { id: body.timetableSlotId },
        include: { subject: true, classGroup: true },
      });
      if (!slot || slot.classGroup.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Timetable slot not found");
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.sessionDate)) {
        throw new AppError(400, "Invalid sessionDate format; expected YYYY-MM-DD");
      }
      const sessionDate = new Date(`${body.sessionDate}T00:00:00.000Z`);
      if (Number.isNaN(sessionDate.getTime())) {
        throw new AppError(400, "Invalid sessionDate calendar date");
      }

      const substituteTeacher = await prisma.user.findUnique({
        where: { id: body.substituteTeacherId },
      });
      if (
        !substituteTeacher ||
        substituteTeacher.institutionId !== req.user!.institutionId ||
        substituteTeacher.role !== UserRole.TEACHER
      ) {
        throw new AppError(404, "Substitute teacher not found");
      }
      const session = await prisma.classSession.upsert({
        where: {
          timetableSlotId_sessionDate: {
            timetableSlotId: slot.id,
            sessionDate,
          },
        },
        update: {
          substituteTeacherId: substituteTeacher.id,
          status: SessionStatus.SUBSTITUTED,
          note: body.note ?? null,
        },
        create: {
          timetableSlotId: slot.id,
          sessionDate,
          actualTeacherId: slot.teacherId,
          substituteTeacherId: substituteTeacher.id,
          status: SessionStatus.SUBSTITUTED,
          note: body.note ?? null,
        },
      });

      const payload = {
        classSessionId: session.id,
        classGroupId: slot.classGroupId,
        className: slot.classGroup.name,
        subjectName: slot.subject.name,
        sessionDate: body.sessionDate,
        room: slot.room,
        substituteTeacherName: substituteTeacher.fullName,
        note: body.note,
      };

      emitToClass(slot.classGroupId, "timetable:substitution", payload);
      emitToUser(substituteTeacher.id, "timetable:substitution_assigned", payload);

      res.json({ session, notification: payload });
    } catch (err) {
      next(err);
    }
  }
);
