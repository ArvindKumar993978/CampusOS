import crypto from "node:crypto";
import { Router } from "express";
import { AttendanceStatus, CheckInMethod, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { env } from "../../config/env.js";
import { AppError, requireAuth, requireRole } from "../../middleware/auth.js";
import { emitToClass, emitToUser } from "../../realtime/socket.js";
import { calculateAttendanceMetrics, isAttendedStatus } from "../../utils/attendanceStats.js";
import { isWithinGeoFence } from "../../utils/geo.js";
import { createQrToken, verifyQrToken } from "../../utils/qrToken.js";

export const attendanceRouter = Router();

const openSessionSchema = z.object({
  timetableSlotId: z.string().min(1),
  sessionDate: z.string().optional(), // YYYY-MM-DD
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  radiusMeters: z.number().int().min(20).max(1000).optional(),
});

const checkInSchema = z.object({
  qrToken: z.string().min(10),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  deviceHash: z.string().max(128).optional(),
});

const offlineBatchSchema = z.object({
  attendanceSessionId: z.string().min(1),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.nativeEnum(AttendanceStatus),
        offlineClientId: z.string().min(6),
      })
    )
    .min(1),
});

function toDateOnly(isoDate?: string): Date {
  if (isoDate && !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new AppError(400, "Invalid date format; expected YYYY-MM-DD");
  }
  const base = isoDate ? new Date(`${isoDate}T00:00:00.000Z`) : new Date();
  if (Number.isNaN(base.getTime())) {
    throw new AppError(400, "Invalid calendar date");
  }
  base.setUTCHours(0, 0, 0, 0);
  return base;
}

async function computeStudentSubjectSummary(studentId: string, institutionId: string) {
  const institution = await prisma.institution.findUnique({ where: { id: institutionId } });
  const threshold = institution?.attendanceThreshold ?? 75;

  const records = await prisma.attendanceRecord.findMany({
    where: { studentId },
    include: {
      attendanceSession: {
        include: {
          classSession: {
            include: {
              timetableSlot: { include: { subject: true } },
            },
          },
        },
      },
    },
  });

  const grouped = new Map<
    string,
    { subjectId: string; subjectCode: string; subjectName: string; attended: number; total: number }
  >();

  for (const rec of records) {
    const subj = rec.attendanceSession.classSession.timetableSlot.subject;
    const entry = grouped.get(subj.id) ?? {
      subjectId: subj.id,
      subjectCode: subj.code,
      subjectName: subj.name,
      attended: 0,
      total: 0,
    };
    entry.total += 1;
    if (isAttendedStatus(rec.status)) {
      entry.attended += 1;
    }
    grouped.set(subj.id, entry);
  }

  return {
    threshold,
    subjects: Array.from(grouped.values()).map((s) => ({
      ...s,
      ...calculateAttendanceMetrics(s.attended, s.total, threshold),
    })),
  };
}

attendanceRouter.post(
  "/sessions",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const body = openSessionSchema.parse(req.body);
      const slot = await prisma.timetableSlot.findUnique({
        where: { id: body.timetableSlotId },
        include: { classGroup: true, subject: true },
      });
      if (!slot || slot.classGroup.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Timetable slot not found");
      }

      const sessionDate = toDateOnly(body.sessionDate);
      const classSession = await prisma.classSession.upsert({
        where: {
          timetableSlotId_sessionDate: {
            timetableSlotId: slot.id,
            sessionDate,
          },
        },
        update: {},
        create: {
          timetableSlotId: slot.id,
          sessionDate,
          actualTeacherId: slot.teacherId,
        },
      });
      if (classSession.status === "CANCELLED") {
        throw new AppError(400, "Cannot open attendance for a cancelled class session");
      }

      const nonce = crypto.randomBytes(8).toString("hex");
      const expiresAt = new Date(Date.now() + 20_000);

      const attSession = await prisma.attendanceSession.upsert({
        where: { classSessionId: classSession.id },
        update: {
          activeNonce: nonce,
          nonceExpiresAt: expiresAt,
          latitude: body.latitude ?? null,
          longitude: body.longitude ?? null,
          radiusMeters: body.radiusMeters ?? 100,
          isOpen: true,
        },
        create: {
          classSessionId: classSession.id,
          createdById: req.user!.id,
          activeNonce: nonce,
          nonceExpiresAt: expiresAt,
          latitude: body.latitude ?? null,
          longitude: body.longitude ?? null,
          radiusMeters: body.radiusMeters ?? 100,
          isOpen: true,
        },
      });

      const qrToken = createQrToken(
        { sid: attSession.id, nonce, exp: expiresAt.getTime() },
        env.QR_HMAC_SECRET
      );

      res.status(201).json({
        attendanceSessionId: attSession.id,
        classGroupId: slot.classGroupId,
        subjectName: slot.subject.name,
        qrToken,
        expiresAt: expiresAt.toISOString(),
        geoFenced: attSession.latitude !== null && attSession.longitude !== null,
      });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  "/sessions/:id/rotate-nonce",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const existing = await prisma.attendanceSession.findUnique({
        where: { id: req.params.id },
        include: { classSession: { include: { timetableSlot: { include: { classGroup: true } } } } },
      });
      if (
        !existing ||
        existing.classSession.timetableSlot.classGroup.institutionId !== req.user!.institutionId
      ) {
        throw new AppError(404, "Attendance session not found");
      }
      if (!existing.isOpen) {
        throw new AppError(400, "Attendance session is already closed");
      }

      const nonce = crypto.randomBytes(8).toString("hex");
      const expiresAt = new Date(Date.now() + 20_000);

      await prisma.attendanceSession.update({
        where: { id: existing.id },
        data: { activeNonce: nonce, nonceExpiresAt: expiresAt },
      });

      const qrToken = createQrToken(
        { sid: existing.id, nonce, exp: expiresAt.getTime() },
        env.QR_HMAC_SECRET
      );

      res.json({ qrToken, expiresAt: expiresAt.toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  "/sessions/:id/close",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const existing = await prisma.attendanceSession.findUnique({
        where: { id: req.params.id },
        include: { classSession: { include: { timetableSlot: { include: { classGroup: true } } } } },
      });
      if (
        !existing ||
        existing.classSession.timetableSlot.classGroup.institutionId !== req.user!.institutionId
      ) {
        throw new AppError(404, "Attendance session not found");
      }
      const updated = await prisma.attendanceSession.update({
        where: { id: existing.id },
        data: { isOpen: false },
      });
      res.json({ id: updated.id, isOpen: updated.isOpen });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  "/sessions/:id/roster",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const session = await prisma.attendanceSession.findUnique({
        where: { id: req.params.id },
        include: {
          classSession: { include: { timetableSlot: { include: { classGroup: true } } } },
          records: { include: { student: { select: { id: true, fullName: true, rollOrEmpId: true } } } },
        },
      });
      if (
        !session ||
        session.classSession.timetableSlot.classGroup.institutionId !== req.user!.institutionId
      ) {
        throw new AppError(404, "Attendance session not found");
      }

      const memberships = await prisma.classMembership.findMany({
        where: { classGroupId: session.classSession.timetableSlot.classGroupId },
        include: { user: { select: { id: true, fullName: true, rollOrEmpId: true } } },
        orderBy: { user: { rollOrEmpId: "asc" } },
      });

      const recordByStudent = new Map(session.records.map((r) => [r.studentId, r]));
      res.json({
        attendanceSessionId: session.id,
        isOpen: session.isOpen,
        roster: memberships.map((m) => {
          const rec = recordByStudent.get(m.userId);
          return {
            studentId: m.userId,
            fullName: m.user.fullName,
            rollOrEmpId: m.user.rollOrEmpId,
            status: rec?.status ?? null,
            method: rec?.method ?? null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  "/sessions/:id/mark-manual",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          studentId: z.string().min(1),
          status: z.nativeEnum(AttendanceStatus),
        })
        .parse(req.body);

      const session = await prisma.attendanceSession.findUnique({
        where: { id: req.params.id },
        include: { classSession: { include: { timetableSlot: { include: { classGroup: true } } } } },
      });
      if (
        !session ||
        session.classSession.timetableSlot.classGroup.institutionId !== req.user!.institutionId
      ) {
        throw new AppError(404, "Attendance session not found");
      }

      const membership = await prisma.classMembership.findUnique({
        where: {
          classGroupId_userId: {
            classGroupId: session.classSession.timetableSlot.classGroupId,
            userId: body.studentId,
          },
        },
      });
      if (!membership) {
        throw new AppError(404, "Student is not enrolled in this class group");
      }

      const record = await prisma.attendanceRecord.upsert({
        where: {
          attendanceSessionId_studentId: {
            attendanceSessionId: session.id,
            studentId: body.studentId,
          },
        },
        update: { status: body.status, method: CheckInMethod.MANUAL },
        create: {
          attendanceSessionId: session.id,
          studentId: body.studentId,
          status: body.status,
          method: CheckInMethod.MANUAL,
        },
      });

      const presentCount = await prisma.attendanceRecord.count({
        where: { attendanceSessionId: session.id, status: { in: [AttendanceStatus.PRESENT, AttendanceStatus.LATE] } },
      });
      emitToClass(session.classSession.timetableSlot.classGroupId, "attendance:count_updated", {
        attendanceSessionId: session.id,
        presentCount,
        studentName: "Manual Update",
      });

      res.json({ record });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  "/check-in",
  requireAuth,
  requireRole(UserRole.STUDENT),
  async (req, res, next) => {
    try {
      const body = checkInSchema.parse(req.body);
      const verified = verifyQrToken(body.qrToken, env.QR_HMAC_SECRET);
      if (!verified.valid) {
        throw new AppError(400, verified.reason);
      }

      const attSession = await prisma.attendanceSession.findUnique({
        where: { id: verified.payload.sid },
        include: {
          classSession: {
            include: { timetableSlot: { include: { classGroup: true, subject: true } } },
          },
        },
      });
      if (!attSession || !attSession.isOpen) {
        throw new AppError(400, "Attendance session is closed or invalid");
      }
      if (attSession.activeNonce !== verified.payload.nonce) {
        throw new AppError(400, "QR code has rotated — scan the latest code");
      }

      const classGroupId = attSession.classSession.timetableSlot.classGroupId;
      if (!req.user!.classGroupIds.includes(classGroupId)) {
        throw new AppError(403, "You are not enrolled in this class group");
      }

      const geo = isWithinGeoFence({
        sessionLat: attSession.latitude,
        sessionLng: attSession.longitude,
        radiusMeters: attSession.radiusMeters,
        studentLat: body.latitude,
        studentLng: body.longitude,
      });
      if (!geo.allowed) {
        throw new AppError(403, geo.reason ?? "Outside classroom geo-fence");
      }

      // Soft device-sharing check: flag duplicate device check-in in the same session
      let finalStatus: AttendanceStatus = AttendanceStatus.PRESENT;
      if (body.deviceHash) {
        const duplicateDevice = await prisma.attendanceRecord.findFirst({
          where: {
            attendanceSessionId: attSession.id,
            deviceHash: body.deviceHash,
            NOT: { studentId: req.user!.id },
          },
        });
        if (duplicateDevice) {
          finalStatus = AttendanceStatus.FLAGGED;
        }
      }

      const record = await prisma.attendanceRecord.upsert({
        where: {
          attendanceSessionId_studentId: {
            attendanceSessionId: attSession.id,
            studentId: req.user!.id,
          },
        },
        update: {
          status: finalStatus,
          method: CheckInMethod.QR_GEO,
          deviceHash: body.deviceHash ?? null,
        },
        create: {
          attendanceSessionId: attSession.id,
          studentId: req.user!.id,
          status: finalStatus,
          method: CheckInMethod.QR_GEO,
          deviceHash: body.deviceHash ?? null,
        },
      });

      const presentCount = await prisma.attendanceRecord.count({
        where: { attendanceSessionId: attSession.id },
      });

      emitToClass(classGroupId, "attendance:count_updated", {
        attendanceSessionId: attSession.id,
        presentCount,
        studentName: req.user!.fullName,
      });

      // Check <75% alert threshold for this subject
      const summary = await computeStudentSubjectSummary(req.user!.id, req.user!.institutionId);
      const subjectStat = summary.subjects.find(
        (s) => s.subjectId === attSession.classSession.timetableSlot.subjectId
      );
      if (subjectStat?.belowThreshold) {
        emitToUser(req.user!.id, "alert:low_attendance", {
          subjectCode: subjectStat.subjectCode,
          subjectName: subjectStat.subjectName,
          percentage: subjectStat.percentage,
          threshold: summary.threshold,
          classesNeeded: subjectStat.classesNeededForThreshold,
        });
      }

      res.json({
        record,
        distanceMeters: geo.distanceMeters,
        flaggedForReview: finalStatus === AttendanceStatus.FLAGGED,
        subjectStat,
      });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  "/offline-sync",
  requireAuth,
  requireRole(UserRole.TEACHER, UserRole.INSTITUTION_ADMIN),
  async (req, res, next) => {
    try {
      const body = offlineBatchSchema.parse(req.body);
      const session = await prisma.attendanceSession.findUnique({
        where: { id: body.attendanceSessionId },
        include: { classSession: { include: { timetableSlot: { include: { classGroup: true } } } } },
      });
      if (
        !session ||
        session.classSession.timetableSlot.classGroup.institutionId !== req.user!.institutionId
      ) {
        throw new AppError(404, "Attendance session not found");
      }

      const classMembers = await prisma.classMembership.findMany({
        where: { classGroupId: session.classSession.timetableSlot.classGroupId },
        select: { userId: true },
      });
      const memberIds = new Set(classMembers.map((m) => m.userId));
      const results = [];

      for (const entry of body.entries) {
        if (!memberIds.has(entry.studentId)) {
          throw new AppError(400, `Student ${entry.studentId} is not enrolled in this class`);
        }
        const existingByClientId = await prisma.attendanceRecord.findUnique({
          where: { offlineClientId: entry.offlineClientId },
        });
        if (existingByClientId) {
          results.push(existingByClientId);
          continue;
        }

        const upserted = await prisma.attendanceRecord.upsert({
          where: {
            attendanceSessionId_studentId: {
              attendanceSessionId: body.attendanceSessionId,
              studentId: entry.studentId,
            },
          },
          update: {
            status: entry.status,
            method: CheckInMethod.OFFLINE_SYNC,
            offlineClientId: entry.offlineClientId,
          },
          create: {
            attendanceSessionId: body.attendanceSessionId,
            studentId: entry.studentId,
            status: entry.status,
            method: CheckInMethod.OFFLINE_SYNC,
            offlineClientId: entry.offlineClientId,
          },
        });
        results.push(upserted);
      }

      res.json({ syncedCount: results.length, records: results });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get("/my-summary", requireAuth, async (req, res, next) => {
  try {
    const summary = await computeStudentSubjectSummary(req.user!.id, req.user!.institutionId);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

attendanceRouter.get(
  "/sessions/active",
  requireAuth,
  async (req, res, next) => {
    try {
      const sessions = await prisma.attendanceSession.findMany({
        where: {
          isOpen: true,
          classSession: {
            timetableSlot: {
              classGroup: { institutionId: req.user!.institutionId },
              ...(req.user!.role === UserRole.STUDENT
                ? { classGroupId: { in: req.user!.classGroupIds } }
                : {}),
            },
          },
        },
        select: {
          id: true,
          radiusMeters: true,
          latitude: true,
          longitude: true,
          createdAt: true,
          classSession: {
            select: {
              sessionDate: true,
              timetableSlot: {
                select: {
                  room: true,
                  subject: { select: { id: true, code: true, name: true } },
                  classGroup: { select: { id: true, name: true } },
                  teacher: { select: { id: true, fullName: true } },
                },
              },
            },
          },
          _count: { select: { records: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      res.json({ sessions });
    } catch (err) {
      next(err);
    }
  }
);
