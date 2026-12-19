import { Server as HttpServer } from "node:http";
import { Server as SocketServer } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { loadAuthUser } from "../middleware/auth.js";

let io: SocketServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(","),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        return next(new Error("Missing auth token"));
      }
      const decoded = jwt.verify(token, env.JWT_SECRET) as { sub: string };
      const user = await loadAuthUser(decoded.sub);
      if (!user) {
        return next(new Error("User not found"));
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Unauthorized socket connection"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;
    if (!user) return;

    socket.join(`inst:${user.institutionId}`);
    socket.join(`user:${user.id}`);
    for (const classId of user.classGroupIds) {
      socket.join(`class:${classId}`);
    }
  });

  return io;
}

export function emitToInstitution(institutionId: string, event: string, payload: unknown): void {
  io?.to(`inst:${institutionId}`).emit(event, payload);
}

export function emitToClass(classGroupId: string, event: string, payload: unknown): void {
  io?.to(`class:${classGroupId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit(event, payload);
}
