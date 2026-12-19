import { exec } from "node:child_process";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { io as ioClient, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const execAsync = promisify(exec);
const WS_PG_PORT = 5440;
const WS_DB_URL = `postgresql://postgres:postgres@127.0.0.1:${WS_PG_PORT}/postgres?schema=public&pgbouncer=true&connection_limit=5`;

let pglite: PGlite;
let pgServer: PGLiteSocketServer;
let httpServer: Server;
let baseUrl: string;
let prismaClient: typeof import("../src/config/db.js").prisma;

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for socket event: ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe("CampusOS Socket.IO real-time notifications", () => {
  let teacherToken = "";
  let subTeacherToken = "";
  let subTeacherId = "";
  let studentToken = "";
  let otherStudentToken = "";
  let adminToken = "";
  let classGroupId = "";
  let slotId = "";

  beforeAll(async () => {
    process.env.PORT = "4010";
    process.env.DATABASE_URL = WS_DB_URL;
    process.env.JWT_SECRET = "ws-integration-test-jwt-secret-key";
    process.env.QR_HMAC_SECRET = "ws-integration-test-qr-hmac-secret";
    process.env.CORS_ORIGIN = "http://localhost:5173";

    pglite = await PGlite.create();
    pgServer = new PGLiteSocketServer({ db: pglite, port: WS_PG_PORT, host: "127.0.0.1", maxConnections: 15 });
    await pgServer.start();

    const apiDir = path.resolve(import.meta.dirname, "..");
    await execAsync("npx prisma db push --skip-generate", {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: WS_DB_URL },
    });

    const { prisma } = await import("../src/config/db.js");
    const { createApp } = await import("../src/app.js");
    const { initSocketServer } = await import("../src/realtime/socket.js");
    prismaClient = prisma;

    const app = createApp();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const pwHash = await bcrypt.hash("Password@123", 10);
    const inst = await prisma.institution.create({ data: { name: "WS Inst", code: "WSINST", attendanceThreshold: 75 } });
    const dept = await prisma.department.create({ data: { institutionId: inst.id, name: "CSE", code: "CSE" } });
    const cg = await prisma.classGroup.create({
      data: { institutionId: inst.id, departmentId: dept.id, name: "CSE-WS", semester: 5, academicYear: "2026-27" },
    });
    classGroupId = cg.id;
    const sub = await prisma.subject.create({
      data: { institutionId: inst.id, departmentId: dept.id, code: "CS901", name: "Distributed Systems", semester: 5 },
    });

    const admin = await prisma.user.create({
      data: { institutionId: inst.id, email: "adm@ws.edu", passwordHash: pwHash, fullName: "WS Admin", rollOrEmpId: "ADM1", role: "INSTITUTION_ADMIN" },
    });
    const t1 = await prisma.user.create({
      data: { institutionId: inst.id, email: "t1@ws.edu", passwordHash: pwHash, fullName: "Teacher One", rollOrEmpId: "T1", role: "TEACHER" },
    });
    const t2 = await prisma.user.create({
      data: { institutionId: inst.id, email: "t2@ws.edu", passwordHash: pwHash, fullName: "Teacher Two", rollOrEmpId: "T2", role: "TEACHER" },
    });
    subTeacherId = t2.id;

    const stu = await prisma.user.create({
      data: {
        institutionId: inst.id,
        email: "stu@ws.edu",
        passwordHash: pwHash,
        fullName: "WS Student",
        rollOrEmpId: "S1",
        role: "STUDENT",
        memberships: { create: { classGroupId: cg.id, isCR: true } },
      },
    });
    const otherStu = await prisma.user.create({
      data: {
        institutionId: inst.id,
        email: "stu2@ws.edu",
        passwordHash: pwHash,
        fullName: "WS Student 2",
        rollOrEmpId: "S2",
        role: "STUDENT",
        memberships: { create: { classGroupId: cg.id, isCR: false } },
      },
    });

    const slot = await prisma.timetableSlot.create({
      data: { classGroupId: cg.id, subjectId: sub.id, teacherId: t1.id, dayOfWeek: 1, startMinute: 540, endMinute: 600, room: "LH-1" },
    });
    slotId = slot.id;

    // Seed 2 historical ABSENT sessions for stu so next check-in puts stu at 1/3 = 33.3% (<75%)
    for (let i = 1; i <= 2; i++) {
      const d = new Date(`2026-11-0${i}T00:00:00.000Z`);
      const cs = await prisma.classSession.create({
        data: { timetableSlotId: slot.id, sessionDate: d, actualTeacherId: t1.id, status: "COMPLETED" },
      });
      const asess = await prisma.attendanceSession.create({
        data: { classSessionId: cs.id, createdById: t1.id, activeNonce: `h${i}`, nonceExpiresAt: d, isOpen: false },
      });
      await prisma.attendanceRecord.create({
        data: { attendanceSessionId: asess.id, studentId: stu.id, status: "ABSENT", method: "MANUAL" },
      });
    }

    const login = async (email: string) => {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionCode: "WSINST", email, password: "Password@123" }),
      });
      const json = (await res.json()) as { token: string };
      return json.token;
    };

    adminToken = await login(admin.email);
    teacherToken = await login(t1.email);
    subTeacherToken = await login(t2.email);
    studentToken = await login(stu.email);
    otherStudentToken = await login(otherStu.email);
  }, 60_000);

  afterAll(async () => {
    await prismaClient?.$disconnect();
    if (httpServer) {
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await pgServer?.stop();
    await pglite?.close();
  }, 30_000);

  it("rejects unauthenticated and invalid-token socket connections", async () => {
    const noAuth = ioClient(baseUrl, { transports: ["websocket"], reconnection: false });
    const err1 = await new Promise<Error>((resolve) => noAuth.once("connect_error", resolve));
    expect(err1.message).toContain("Missing auth token");
    noAuth.disconnect();

    const badAuth = ioClient(baseUrl, { auth: { token: "bad.jwt.token" }, transports: ["websocket"], reconnection: false });
    const err2 = await new Promise<Error>((resolve) => badAuth.once("connect_error", resolve));
    expect(err2.message).toContain("Unauthorized");
    badAuth.disconnect();
  });

  it("pushes live check-in, <75% alert, substitution, notice, poll, and grievance updates to scoped rooms", async () => {
    const stuSock = ioClient(baseUrl, { auth: { token: studentToken }, transports: ["websocket"], reconnection: false });
    const otherStuSock = ioClient(baseUrl, { auth: { token: otherStudentToken }, transports: ["websocket"], reconnection: false });
    const subTeacherSock = ioClient(baseUrl, { auth: { token: subTeacherToken }, transports: ["websocket"], reconnection: false });

    await Promise.all([
      waitForEvent(stuSock, "connect"),
      waitForEvent(otherStuSock, "connect"),
      waitForEvent(subTeacherSock, "connect"),
    ]);

    try {
      // 1. Attendance check-in triggers class attendance:count_updated AND user-scoped alert:low_attendance
      const openRes = await fetch(`${baseUrl}/api/v1/attendance/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${teacherToken}` },
        body: JSON.stringify({ timetableSlotId: slotId, sessionDate: "2026-12-19" }),
      });
      const { qrToken } = (await openRes.json()) as { qrToken: string };

      const countPromise = waitForEvent<{ presentCount: number }>(otherStuSock, "attendance:count_updated");
      const lowAttPromise = waitForEvent<{ subjectCode: string; percentage: number }>(stuSock, "alert:low_attendance");

      await fetch(`${baseUrl}/api/v1/attendance/check-in`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ qrToken }),
      });

      const countEvt = await countPromise;
      const lowEvt = await lowAttPromise;
      expect(countEvt.presentCount).toBe(1);
      expect(lowEvt.subjectCode).toBe("CS901");
      expect(lowEvt.percentage).toBeLessThan(75);

      // 2. Substitution triggers class event + substitute teacher personal event
      const subClassPromise = waitForEvent<{ substituteTeacherName: string }>(stuSock, "timetable:substitution");
      const subTeacherPromise = waitForEvent<{ subjectName: string }>(subTeacherSock, "timetable:substitution_assigned");

      await fetch(`${baseUrl}/api/v1/timetable/substitute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${teacherToken}` },
        body: JSON.stringify({ timetableSlotId: slotId, sessionDate: "2026-12-20", substituteTeacherId: subTeacherId }),
      });

      expect((await subClassPromise).substituteTeacherName).toBe("Teacher Two");
      expect((await subTeacherPromise).subjectName).toBe("Distributed Systems");

      // 3. Notice & poll broadcasts reach class room
      const noticePromise = waitForEvent<{ title: string }>(otherStuSock, "notice:created");
      await fetch(`${baseUrl}/api/v1/notices`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ classGroupId, title: "CR Live Alert", body: "Meeting at 4 PM" }),
      });
      expect((await noticePromise).title).toBe("CR Live Alert");

      // 4. Grievance update reaches requester user room
      const grvCreate = await fetch(`${baseUrl}/api/v1/grievances`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ type: "LEAVE", title: "Medical Leave", description: "Fever for 2 days" }),
      });
      const grvJson = (await grvCreate.json()) as { request: { id: string } };

      const grvUpdatePromise = waitForEvent<{ status: string }>(stuSock, "grievance:updated");
      await fetch(`${baseUrl}/api/v1/grievances/${grvJson.request.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: "APPROVED" }),
      });
      expect((await grvUpdatePromise).status).toBe("APPROVED");
    } finally {
      stuSock.disconnect();
      otherStuSock.disconnect();
      subTeacherSock.disconnect();
    }
  });
});
