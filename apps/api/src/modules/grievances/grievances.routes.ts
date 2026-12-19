import { Router } from "express";
import { RequestStatus, RequestType, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { AppError, requireAuth, requireRole } from "../../middleware/auth.js";
import { emitToUser } from "../../realtime/socket.js";

export const grievancesRouter = Router();

const createRequestSchema = z.object({
  type: z.nativeEnum(RequestType),
  title: z.string().min(4).max(160),
  description: z.string().min(6).max(2000),
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(RequestStatus),
  resolutionNote: z.string().max(500).optional(),
});

grievancesRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    const isStaff = req.user!.role !== UserRole.STUDENT;
    const requests = await prisma.grievanceRequest.findMany({
      where: {
        institutionId: req.user!.institutionId,
        ...(isStaff ? {} : { requesterId: req.user!.id }),
      },
      include: {
        requester: { select: { id: true, fullName: true, rollOrEmpId: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

grievancesRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    const body = createRequestSchema.parse(req.body);
    const created = await prisma.grievanceRequest.create({
      data: {
        institutionId: req.user!.institutionId,
        requesterId: req.user!.id,
        ...body,
      },
      include: {
        requester: { select: { id: true, fullName: true, rollOrEmpId: true } },
      },
    });
    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

grievancesRouter.patch(
  "/:id/status",
  requireAuth,
  requireRole(UserRole.INSTITUTION_ADMIN, UserRole.TEACHER),
  async (req, res, next) => {
    try {
      const body = updateStatusSchema.parse(req.body);
      const existing = await prisma.grievanceRequest.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Request not found");
      }

      const updated = await prisma.grievanceRequest.update({
        where: { id: existing.id },
        data: {
          status: body.status,
          resolutionNote: body.resolutionNote ?? existing.resolutionNote,
        },
        include: {
          requester: { select: { id: true, fullName: true, rollOrEmpId: true } },
        },
      });

      emitToUser(updated.requesterId, "grievance:updated", {
        id: updated.id,
        title: updated.title,
        status: updated.status,
      });

      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  }
);
