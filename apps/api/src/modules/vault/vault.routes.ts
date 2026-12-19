import { Router } from "express";
import { MaterialType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { AppError, requireAuth } from "../../middleware/auth.js";

export const vaultRouter = Router();

const createMaterialSchema = z.object({
  subjectId: z.string().min(1),
  title: z.string().min(3).max(160),
  type: z.nativeEnum(MaterialType),
  year: z.number().int().min(2015).max(2035).optional(),
  fileUrl: z.string().url(),
});

vaultRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    const q = (req.query.q as string | undefined)?.trim();
    const type = req.query.type as MaterialType | undefined;
    const subjectId = req.query.subjectId as string | undefined;

    const materials = await prisma.studyMaterial.findMany({
      where: {
        subject: { institutionId: req.user!.institutionId },
        ...(type ? { type } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { subject: { name: { contains: q, mode: "insensitive" } } },
                { subject: { code: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      include: {
        subject: { select: { id: true, code: true, name: true, semester: true } },
        uploader: { select: { id: true, fullName: true } },
      },
      orderBy: [{ upvoteCount: "desc" }, { createdAt: "desc" }],
    });

    res.json({ materials });
  } catch (err) {
    next(err);
  }
});

vaultRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    const body = createMaterialSchema.parse(req.body);
    const subject = await prisma.subject.findUnique({ where: { id: body.subjectId } });
    if (!subject || subject.institutionId !== req.user!.institutionId) {
      throw new AppError(404, "Subject not found");
    }

    const material = await prisma.studyMaterial.create({
      data: {
        ...body,
        uploaderId: req.user!.id,
      },
      include: {
        subject: { select: { id: true, code: true, name: true, semester: true } },
        uploader: { select: { id: true, fullName: true } },
      },
    });
    res.status(201).json({ material });
  } catch (err) {
    next(err);
  }
});

vaultRouter.post("/:id/upvote", requireAuth, async (req, res, next) => {
  try {
    const existing = await prisma.studyMaterial.findUnique({
      where: { id: req.params.id },
      include: { subject: true },
    });
    if (!existing || existing.subject.institutionId !== req.user!.institutionId) {
      throw new AppError(404, "Study material not found");
    }
    const updated = await prisma.studyMaterial.update({
      where: { id: existing.id },
      data: { upvoteCount: { increment: 1 } },
    });
    res.json({ id: updated.id, upvoteCount: updated.upvoteCount });
  } catch (err) {
    next(err);
  }
});
