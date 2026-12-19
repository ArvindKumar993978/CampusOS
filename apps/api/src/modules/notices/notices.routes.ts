import { Router } from "express";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db.js";
import { AppError, requireAuth, requireClassStaffOrCR } from "../../middleware/auth.js";
import { emitToClass, emitToInstitution } from "../../realtime/socket.js";

export const noticesRouter = Router();

const createNoticeSchema = z.object({
  classGroupId: z.string().nullable().optional(),
  title: z.string().min(3).max(160),
  body: z.string().min(3).max(4000),
  isPinned: z.boolean().optional(),
});

const createPollSchema = z.object({
  classGroupId: z.string().min(1),
  question: z.string().min(5).max(240),
  options: z.array(z.string().min(1).max(100)).min(2).max(6),
});

const voteSchema = z.object({
  optionId: z.string().min(1),
});

noticesRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    const classIds = req.user!.classGroupIds;
    const notices = await prisma.notice.findMany({
      where: {
        institutionId: req.user!.institutionId,
        OR: [
          { classGroupId: null },
          ...(classIds.length > 0 ? [{ classGroupId: { in: classIds } }] : []),
          ...(req.user!.role !== UserRole.STUDENT ? [{ classGroupId: { not: null } }] : []),
        ],
      },
      include: {
        author: { select: { id: true, fullName: true, role: true } },
        classGroup: { select: { id: true, name: true } },
      },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      take: 30,
    });
    res.json({ notices });
  } catch (err) {
    next(err);
  }
});

noticesRouter.post(
  "/",
  requireAuth,
  requireClassStaffOrCR((req) => req.body?.classGroupId),
  async (req, res, next) => {
    try {
      const body = createNoticeSchema.parse(req.body);
      if (!body.classGroupId && req.user!.role === UserRole.STUDENT) {
        throw new AppError(403, "Only teachers or admins can post institution-wide notices");
      }
      if (body.classGroupId) {
        const cg = await prisma.classGroup.findUnique({ where: { id: body.classGroupId } });
        if (!cg || cg.institutionId !== req.user!.institutionId) {
          throw new AppError(404, "Class group not found");
        }
      }

      const notice = await prisma.notice.create({
        data: {
          institutionId: req.user!.institutionId,
          classGroupId: body.classGroupId ?? null,
          authorId: req.user!.id,
          title: body.title,
          body: body.body,
          isPinned: Boolean(body.isPinned),
        },
        include: {
          author: { select: { id: true, fullName: true, role: true } },
          classGroup: { select: { id: true, name: true } },
        },
      });

      if (notice.classGroupId) {
        emitToClass(notice.classGroupId, "notice:created", notice);
      } else {
        emitToInstitution(req.user!.institutionId, "notice:created", notice);
      }

      res.status(201).json({ notice });
    } catch (err) {
      next(err);
    }
  }
);

noticesRouter.get("/polls", requireAuth, async (req, res, next) => {
  try {
    const polls = await prisma.poll.findMany({
      where: {
        classGroup: { institutionId: req.user!.institutionId },
        ...(req.user!.role === UserRole.STUDENT
          ? { classGroupId: { in: req.user!.classGroupIds } }
          : {}),
      },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        classGroup: { select: { id: true, name: true } },
        options: {
          include: { _count: { select: { votes: true } } },
        },
        votes: {
          where: { userId: req.user!.id },
          select: { optionId: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      polls: polls.map((p) => ({
        id: p.id,
        classGroupId: p.classGroupId,
        className: p.classGroup.name,
        question: p.question,
        createdBy: p.createdBy.fullName,
        myVoteOptionId: p.votes[0]?.optionId ?? null,
        totalVotes: p.options.reduce((acc, o) => acc + o._count.votes, 0),
        options: p.options.map((o) => ({
          id: o.id,
          label: o.label,
          votes: o._count.votes,
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
});

noticesRouter.post(
  "/polls",
  requireAuth,
  requireClassStaffOrCR((req) => req.body?.classGroupId),
  async (req, res, next) => {
    try {
      const body = createPollSchema.parse(req.body);
      const cg = await prisma.classGroup.findUnique({ where: { id: body.classGroupId } });
      if (!cg || cg.institutionId !== req.user!.institutionId) {
        throw new AppError(404, "Class group not found");
      }
      const poll = await prisma.poll.create({
        data: {
          classGroupId: body.classGroupId,
          createdById: req.user!.id,
          question: body.question,
          options: {
            create: body.options.map((label) => ({ label })),
          },
        },
        include: {
          options: true,
          classGroup: true,
        },
      });

      emitToClass(body.classGroupId, "poll:created", {
        id: poll.id,
        question: poll.question,
        className: poll.classGroup.name,
      });

      res.status(201).json({ poll });
    } catch (err) {
      next(err);
    }
  }
);

noticesRouter.post("/polls/:id/vote", requireAuth, async (req, res, next) => {
  try {
    const body = voteSchema.parse(req.body);
    const poll = await prisma.poll.findUnique({
      where: { id: req.params.id },
      include: { options: true, classGroup: true },
    });
    if (!poll || poll.classGroup.institutionId !== req.user!.institutionId) {
      throw new AppError(404, "Poll not found");
    }
    if (req.user!.role === UserRole.STUDENT && !req.user!.classGroupIds.includes(poll.classGroupId)) {
      throw new AppError(403, "You can only vote in polls for your own class");
    }
    if (!poll.options.some((o) => o.id === body.optionId)) {
      throw new AppError(400, "Option does not belong to this poll");
    }

    await prisma.pollVote.upsert({
      where: { pollId_userId: { pollId: poll.id, userId: req.user!.id } },
      update: { optionId: body.optionId },
      create: {
        pollId: poll.id,
        optionId: body.optionId,
        userId: req.user!.id,
      },
    });

    emitToClass(poll.classGroupId, "poll:updated", { pollId: poll.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
