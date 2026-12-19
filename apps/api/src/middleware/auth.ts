import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Prisma, UserRole } from "@prisma/client";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../config/db.js";

export interface AuthUser {
  id: string;
  institutionId: string;
  email: string;
  fullName: string;
  role: UserRole;
  classGroupIds: string[];
  crClassGroupIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "AppError";
  }
}

interface JwtClaims {
  sub: string;
  institutionId: string;
  role: UserRole;
}

export function signAuthToken(claims: JwtClaims): string {
  return jwt.sign(claims, env.JWT_SECRET, { expiresIn: "7d" });
}

export async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { memberships: true },
  });
  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    institutionId: user.institutionId,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    classGroupIds: user.memberships.map((m) => m.classGroupId),
    crClassGroupIds: user.memberships.filter((m) => m.isCR).map((m) => m.classGroupId),
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new AppError(401, "Missing or invalid authorization token");
    }
    const token = header.slice(7);
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtClaims;
    const authUser = await loadAuthUser(decoded.sub);
    if (!authUser) {
      throw new AppError(401, "Account inactive or not found");
    }
    req.user = authUser;
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError(401, "Invalid or expired token"));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, "Authentication required"));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, "Insufficient permissions for this action"));
      return;
    }
    next();
  };
}

/**
 * Allows INSTITUTION_ADMIN, TEACHER, or a student flagged as CR for the target classGroupId.
 */
export function requireClassStaffOrCR(getClassGroupId: (req: Request) => string | undefined) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, "Authentication required"));
      return;
    }
    const { role, crClassGroupIds } = req.user;
    if (role === UserRole.INSTITUTION_ADMIN || role === UserRole.TEACHER) {
      next();
      return;
    }
    const targetClassId = getClassGroupId(req);
    if (targetClassId && crClassGroupIds.includes(targetClassId)) {
      next();
      return;
    }
    next(new AppError(403, "Requires Teacher, Admin, or Class Representative (CR) privileges"));
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "A record with this unique value already exists" });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Requested record was not found" });
      return;
    }
    if (err.code === "P2003") {
      res.status(400).json({ error: "Invalid reference ID provided" });
      return;
    }
  }
  console.error("Unhandled API error:", err);
  res.status(500).json({ error: "Internal server error" });
}
