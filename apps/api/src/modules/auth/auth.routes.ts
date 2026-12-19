import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "../../config/db.js";
import { AppError, loadAuthUser, requireAuth, signAuthToken } from "../../middleware/auth.js";

export const authRouter = Router();

const loginSchema = z.object({
  institutionCode: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  institutionCode: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(2),
  rollOrEmpId: z.string().min(2),
  classGroupId: z.string().optional(),
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const institution = await prisma.institution.findUnique({
      where: { code: body.institutionCode.toUpperCase() },
    });
    if (!institution) {
      throw new AppError(404, "Institution code not found");
    }

    const user = await prisma.user.findUnique({
      where: {
        institutionId_email: {
          institutionId: institution.id,
          email: body.email.toLowerCase(),
        },
      },
      include: { memberships: { include: { classGroup: true } } },
    });

    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw new AppError(401, "Invalid email or password");
    }

    const token = signAuthToken({
      sub: user.id,
      institutionId: institution.id,
      role: user.role,
    });

    res.json({
      token,
      user: {
        id: user.id,
        institutionId: institution.id,
        institutionName: institution.name,
        institutionCode: institution.code,
        email: user.email,
        fullName: user.fullName,
        rollOrEmpId: user.rollOrEmpId,
        role: user.role,
        memberships: user.memberships.map((m) => ({
          classGroupId: m.classGroupId,
          className: m.classGroup.name,
          semester: m.classGroup.semester,
          isCR: m.isCR,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/register", async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const institution = await prisma.institution.findUnique({
      where: { code: body.institutionCode.toUpperCase() },
    });
    if (!institution) {
      throw new AppError(404, "Institution code not found");
    }

    if (body.classGroupId) {
      const cg = await prisma.classGroup.findUnique({ where: { id: body.classGroupId } });
      if (!cg || cg.institutionId !== institution.id) {
        throw new AppError(400, "Class group does not belong to this institution");
      }
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await prisma.user.create({
      data: {
        institutionId: institution.id,
        email: body.email.toLowerCase(),
        passwordHash,
        fullName: body.fullName,
        rollOrEmpId: body.rollOrEmpId,
        role: UserRole.STUDENT,
        ...(body.classGroupId
          ? {
              memberships: {
                create: { classGroupId: body.classGroupId, isCR: false },
              },
            }
          : {}),
      },
      include: { memberships: { include: { classGroup: true } } },
    });

    const token = signAuthToken({
      sub: user.id,
      institutionId: institution.id,
      role: user.role,
    });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        institutionId: institution.id,
        institutionName: institution.name,
        institutionCode: institution.code,
        email: user.email,
        fullName: user.fullName,
        rollOrEmpId: user.rollOrEmpId,
        role: user.role,
        memberships: user.memberships.map((m) => ({
          classGroupId: m.classGroupId,
          className: m.classGroup.name,
          semester: m.classGroup.semester,
          isCR: m.isCR,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const authUser = await loadAuthUser(req.user!.id);
    if (!authUser) throw new AppError(404, "User not found");

    const fullUser = await prisma.user.findUnique({
      where: { id: authUser.id },
      include: {
        institution: true,
        memberships: { include: { classGroup: true } },
      },
    });
    if (!fullUser) throw new AppError(404, "User not found");

    res.json({
      id: fullUser.id,
      institutionId: fullUser.institutionId,
      institutionName: fullUser.institution.name,
      institutionCode: fullUser.institution.code,
      attendanceThreshold: fullUser.institution.attendanceThreshold,
      email: fullUser.email,
      fullName: fullUser.fullName,
      rollOrEmpId: fullUser.rollOrEmpId,
      role: fullUser.role,
      memberships: fullUser.memberships.map((m) => ({
        classGroupId: m.classGroupId,
        className: m.classGroup.name,
        semester: m.classGroup.semester,
        isCR: m.isCR,
      })),
    });
  } catch (err) {
    next(err);
  }
});
