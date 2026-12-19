import { exec } from "node:child_process";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { promisify } from "node:util";

const execAsync = promisify(exec);
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createQrToken } from "../src/utils/qrToken.js";

const TEST_PG_PORT = 5439;
const TEST_DB_URL = `postgresql://postgres:postgres@127.0.0.1:${TEST_PG_PORT}/postgres?schema=public&pgbouncer=true&connection_limit=5`;

let pglite: PGlite;
let pgServer: PGLiteSocketServer;
let httpServer: Server;
let baseUrl: string;
let prismaClient: typeof import("../src/config/db.js").prisma;

interface ApiResult {
  status: number;
  data: any;
}

async function api(route: string, options: RequestInit = {}, token?: string): Promise<ApiResult> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${baseUrl}/api/v1${route}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe("CampusOS multi-scenario integration suite", () => {
  let instAId = "";
  let instBId = "";
  let classA1Id = "";
  let classA2Id = "";
  let classB1Id = "";
  let subOsId = "";
  let subDbmsId = "";
  let slotA1Id = "";

  let adminAToken = "";
  let teacherAToken = "";
  let teacherA2Id = "";
  let teacherBToken = "";
  let teacherBId = "";
  let crAToken = "";
  let studentA1Token = "";
  let studentA1Id = "";
  let studentA2Token = "";
  let studentA2Id = "";
  let studentOtherClassToken = "";
  let studentBToken = "";

  beforeAll(async () => {
    process.env.PORT = "4009";
    process.env.DATABASE_URL = TEST_DB_URL;
    process.env.JWT_SECRET = "integration-test-jwt-secret-key";
    process.env.QR_HMAC_SECRET = "integration-test-qr-hmac-secret";
    process.env.CORS_ORIGIN = "http://localhost:5173";

    pglite = await PGlite.create();
    pgServer = new PGLiteSocketServer({
      db: pglite,
      port: TEST_PG_PORT,
      host: "127.0.0.1",
      maxConnections: 15,
    });
    await pgServer.start();

    const apiDir = path.resolve(import.meta.dirname, "..");
    // Use async exec so the Node event loop stays free to serve pgServer connections
    await execAsync("npx prisma db push --skip-generate", {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    });

    const { prisma } = await import("../src/config/db.js");
    const { createApp } = await import("../src/app.js");
    prismaClient = prisma;

    const app = createApp();
    await new Promise<void>((resolve) => {
      httpServer = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Seed two isolated institutions
    const pwHash = await bcrypt.hash("Password@123", 10);
    const instA = await prisma.institution.create({
      data: { name: "Alpha Tech", code: "ALPHA", attendanceThreshold: 75, defaultGeoRadiusM: 80 },
    });
    const instB = await prisma.institution.create({
      data: { name: "Beta College", code: "BETA", attendanceThreshold: 75, defaultGeoRadiusM: 80 },
    });
    instAId = instA.id;
    instBId = instB.id;

    const deptA = await prisma.department.create({
      data: { institutionId: instA.id, name: "CSE", code: "CSE" },
    });
    const deptB = await prisma.department.create({
      data: { institutionId: instB.id, name: "ECE", code: "ECE" },
    });

    const classA1 = await prisma.classGroup.create({
      data: { institutionId: instA.id, departmentId: deptA.id, name: "CSE-A", semester: 5, academicYear: "2026-27" },
    });
    const classA2 = await prisma.classGroup.create({
      data: { institutionId: instA.id, departmentId: deptA.id, name: "CSE-B", semester: 5, academicYear: "2026-27" },
    });
    const classB1 = await prisma.classGroup.create({
      data: { institutionId: instB.id, departmentId: deptB.id, name: "ECE-A", semester: 3, academicYear: "2026-27" },
    });
    classA1Id = classA1.id;
    classA2Id = classA2.id;
    classB1Id = classB1.id;

    const subOs = await prisma.subject.create({
      data: { institutionId: instA.id, departmentId: deptA.id, code: "CS501", name: "Operating Systems", semester: 5 },
    });
    const subDbms = await prisma.subject.create({
      data: { institutionId: instA.id, departmentId: deptA.id, code: "CS502", name: "DBMS", semester: 5 },
    });
    subOsId = subOs.id;
    subDbmsId = subDbms.id;

    const adminA = await prisma.user.create({
      data: { institutionId: instA.id, email: "admin@alpha.edu", passwordHash: pwHash, fullName: "Admin A", rollOrEmpId: "A-ADM", role: "INSTITUTION_ADMIN" },
    });
    const teacherA = await prisma.user.create({
      data: { institutionId: instA.id, email: "t1@alpha.edu", passwordHash: pwHash, fullName: "Prof One", rollOrEmpId: "A-T1", role: "TEACHER" },
    });
    const teacherA2 = await prisma.user.create({
      data: { institutionId: instA.id, email: "t2@alpha.edu", passwordHash: pwHash, fullName: "Prof Two", rollOrEmpId: "A-T2", role: "TEACHER" },
    });
    teacherA2Id = teacherA2.id;

    const teacherB = await prisma.user.create({
      data: { institutionId: instB.id, email: "tb@beta.edu", passwordHash: pwHash, fullName: "Prof Beta", rollOrEmpId: "B-T1", role: "TEACHER" },
    });
    teacherBId = teacherB.id;

    const crA = await prisma.user.create({
      data: {
        institutionId: instA.id,
        email: "cr@alpha.edu",
        passwordHash: pwHash,
        fullName: "CR Alpha",
        rollOrEmpId: "A-S0",
        role: "STUDENT",
        memberships: { create: { classGroupId: classA1.id, isCR: true } },
      },
    });
    const sA1 = await prisma.user.create({
      data: {
        institutionId: instA.id,
        email: "s1@alpha.edu",
        passwordHash: pwHash,
        fullName: "Student One",
        rollOrEmpId: "A-S1",
        role: "STUDENT",
        memberships: { create: { classGroupId: classA1.id, isCR: false } },
      },
    });
    studentA1Id = sA1.id;

    const sA2 = await prisma.user.create({
      data: {
        institutionId: instA.id,
        email: "s2@alpha.edu",
        passwordHash: pwHash,
        fullName: "Student Two",
        rollOrEmpId: "A-S2",
        role: "STUDENT",
        memberships: { create: { classGroupId: classA1.id, isCR: false } },
      },
    });
    studentA2Id = sA2.id;

    const sOther = await prisma.user.create({
      data: {
        institutionId: instA.id,
        email: "sother@alpha.edu",
        passwordHash: pwHash,
        fullName: "Student Other Class",
        rollOrEmpId: "A-S3",
        role: "STUDENT",
        memberships: { create: { classGroupId: classA2.id, isCR: false } },
      },
    });
    const sB = await prisma.user.create({
      data: {
        institutionId: instB.id,
        email: "sb@beta.edu",
        passwordHash: pwHash,
        fullName: "Student Beta",
        rollOrEmpId: "B-S1",
        role: "STUDENT",
        memberships: { create: { classGroupId: classB1.id, isCR: false } },
      },
    });

    const slot = await prisma.timetableSlot.create({
      data: {
        classGroupId: classA1.id,
        subjectId: subOs.id,
        teacherId: teacherA.id,
        dayOfWeek: 1,
        startMinute: 540,
        endMinute: 600,
        room: "LH-101",
      },
    });
    slotA1Id = slot.id;

    // Login helper
    const login = async (institutionCode: string, email: string) => {
      const res = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ institutionCode, email, password: "Password@123" }),
      });
      expect(res.status).toBe(200);
      return res.data.token as string;
    };

    adminAToken = await login("ALPHA", adminA.email);
    teacherAToken = await login("ALPHA", teacherA.email);
    teacherBToken = await login("BETA", teacherB.email);
    crAToken = await login("ALPHA", crA.email);
    studentA1Token = await login("ALPHA", sA1.email);
    studentA2Token = await login("ALPHA", sA2.email);
    studentOtherClassToken = await login("ALPHA", sOther.email);
    studentBToken = await login("BETA", sB.email);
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

  it("handles auth failures, duplicate conflict (409), and cross-tenant registration guards", async () => {
    const badPw = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ institutionCode: "ALPHA", email: "s1@alpha.edu", password: "wrong" }),
    });
    expect(badPw.status).toBe(401);

    const badInst = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ institutionCode: "NOPE", email: "s1@alpha.edu", password: "Password@123" }),
    });
    expect(badInst.status).toBe(404);

    // Registering with a classGroupId from BETA while institutionCode is ALPHA must fail
    const crossClassReg = await api("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        institutionCode: "ALPHA",
        email: "newbie@alpha.edu",
        password: "Password@123",
        fullName: "Newbie",
        rollOrEmpId: "A-NEW",
        classGroupId: classB1Id,
      }),
    });
    expect(crossClassReg.status).toBe(400);

    // Valid registration always assigns STUDENT role and duplicate email returns 409
    const okReg = await api("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        institutionCode: "ALPHA",
        email: "newbie@alpha.edu",
        password: "Password@123",
        fullName: "Newbie",
        rollOrEmpId: "A-NEW",
        role: "INSTITUTION_ADMIN", // attempt privilege escalation
        classGroupId: classA1Id,
      }),
    });
    expect(okReg.status).toBe(201);
    expect(okReg.data.user.role).toBe("STUDENT");

    const dupReg = await api("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        institutionCode: "ALPHA",
        email: "newbie@alpha.edu",
        password: "Password@123",
        fullName: "Newbie 2",
        rollOrEmpId: "A-NEW-2",
      }),
    });
    expect(dupReg.status).toBe(409);

    const unauth = await api("/notices");
    expect(unauth.status).toBe(401);
  });

  it("enforces anti-proxy QR, geo-fence, device flagging, cross-tenant isolation, and offline sync", async () => {
    // Student cannot open attendance session
    const stuOpen = await api(
      "/attendance/sessions",
      { method: "POST", body: JSON.stringify({ timetableSlotId: slotA1Id }) },
      studentA1Token
    );
    expect(stuOpen.status).toBe(403);

    // Invalid date returns 400
    const badDate = await api(
      "/attendance/sessions",
      { method: "POST", body: JSON.stringify({ timetableSlotId: slotA1Id, sessionDate: "2026-99-99" }) },
      teacherAToken
    );
    expect(badDate.status).toBe(400);

    // Teacher opens geo-fenced session
    const openRes = await api(
      "/attendance/sessions",
      {
        method: "POST",
        body: JSON.stringify({
          timetableSlotId: slotA1Id,
          sessionDate: "2026-12-15",
          latitude: 28.6139,
          longitude: 77.209,
          radiusMeters: 80,
        }),
      },
      teacherAToken
    );
    expect(openRes.status).toBe(201);
    const { attendanceSessionId, qrToken: token1 } = openRes.data;

    // Active sessions endpoint must NOT expose activeNonce
    const activeForStu = await api("/attendance/sessions/active", {}, studentA1Token);
    expect(activeForStu.status).toBe(200);
    expect(activeForStu.data.sessions).toHaveLength(1);
    expect(activeForStu.data.sessions[0].activeNonce).toBeUndefined();

    // Missing coordinates on geo-fenced session -> 403
    const noGeo = await api(
      "/attendance/check-in",
      { method: "POST", body: JSON.stringify({ qrToken: token1 }) },
      studentA1Token
    );
    expect(noGeo.status).toBe(403);

    // Far away coordinates -> 403
    const farGeo = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({ qrToken: token1, latitude: 28.7, longitude: 77.209 }),
      },
      studentA1Token
    );
    expect(farGeo.status).toBe(403);

    // Student from another class -> 403
    const wrongClass = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({ qrToken: token1, latitude: 28.6139, longitude: 77.209 }),
      },
      studentOtherClassToken
    );
    expect(wrongClass.status).toBe(403);

    // Valid check-in by student 1
    const okCheckIn1 = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({
          qrToken: token1,
          latitude: 28.614,
          longitude: 77.209,
          deviceHash: "shared-phone-hash",
        }),
      },
      studentA1Token
    );
    expect(okCheckIn1.status).toBe(200);
    expect(okCheckIn1.data.record.status).toBe("PRESENT");
    expect(okCheckIn1.data.flaggedForReview).toBe(false);

    // Second student using the exact same deviceHash gets FLAGGED
    const sharedDeviceCheckIn = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({
          qrToken: token1,
          latitude: 28.614,
          longitude: 77.209,
          deviceHash: "shared-phone-hash",
        }),
      },
      studentA2Token
    );
    expect(sharedDeviceCheckIn.status).toBe(200);
    expect(sharedDeviceCheckIn.data.flaggedForReview).toBe(true);
    expect(sharedDeviceCheckIn.data.record.status).toBe("FLAGGED");

    // Rotate QR nonce -> old token1 becomes invalid
    const rotated = await api(
      `/attendance/sessions/${attendanceSessionId}/rotate-nonce`,
      { method: "POST" },
      teacherAToken
    );
    expect(rotated.status).toBe(200);
    const oldTokenAttempt = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({ qrToken: token1, latitude: 28.6139, longitude: 77.209 }),
      },
      crAToken
    );
    expect(oldTokenAttempt.status).toBe(400);

    // Fresh token works for CR
    const freshAttempt = await api(
      "/attendance/check-in",
      {
        method: "POST",
        body: JSON.stringify({ qrToken: rotated.data.qrToken, latitude: 28.6139, longitude: 77.209 }),
      },
      crAToken
    );
    expect(freshAttempt.status).toBe(200);

    // Expired token -> 400
    const expiredToken = createQrToken(
      { sid: attendanceSessionId, nonce: "stale", exp: Date.now() - 5000 },
      process.env.QR_HMAC_SECRET!
    );
    const expiredRes = await api(
      "/attendance/check-in",
      { method: "POST", body: JSON.stringify({ qrToken: expiredToken, latitude: 28.6139, longitude: 77.209 }) },
      crAToken
    );
    expect(expiredRes.status).toBe(400);

    // Cross-institution teacher cannot close or sync this session -> 404
    const crossClose = await api(`/attendance/sessions/${attendanceSessionId}/close`, { method: "POST" }, teacherBToken);
    expect(crossClose.status).toBe(404);

    // Teacher marks student 2 EXCUSED manually via roster flow
    const rosterRes = await api(`/attendance/sessions/${attendanceSessionId}/roster`, {}, teacherAToken);
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.data.roster.length).toBeGreaterThanOrEqual(3);

    const manualRes = await api(
      `/attendance/sessions/${attendanceSessionId}/mark-manual`,
      { method: "POST", body: JSON.stringify({ studentId: studentA2Id, status: "EXCUSED" }) },
      teacherAToken
    );
    expect(manualRes.status).toBe(200);
    expect(manualRes.data.record.status).toBe("EXCUSED");

    // Verify EXCUSED counts consistently in both /my-summary and /assistant/ask
    const summaryRes = await api("/attendance/my-summary", {}, studentA2Token);
    expect(summaryRes.data.subjects[0].percentage).toBe(100);
    const assistantRes = await api(
      "/assistant/ask",
      { method: "POST", body: JSON.stringify({ question: "What is my attendance?" }) },
      studentA2Token
    );
    expect(assistantRes.data.answer).toContain("100%");

    // Offline sync idempotency check
    const offlinePayload = {
      attendanceSessionId,
      entries: [{ studentId: studentA1Id, status: "PRESENT", offlineClientId: "offline-key-1" }],
    };
    const sync1 = await api("/attendance/offline-sync", { method: "POST", body: JSON.stringify(offlinePayload) }, teacherAToken);
    const sync2 = await api("/attendance/offline-sync", { method: "POST", body: JSON.stringify(offlinePayload) }, teacherAToken);
    expect(sync1.status).toBe(200);
    expect(sync2.status).toBe(200);
    expect(sync1.data.records[0].id).toBe(sync2.data.records[0].id);

    // Close session
    const closeOk = await api(`/attendance/sessions/${attendanceSessionId}/close`, { method: "POST" }, teacherAToken);
    expect(closeOk.status).toBe(200);
    expect(closeOk.data.isOpen).toBe(false);
  });

  it("validates timetable clash detection and cross-tenant substitution rules", async () => {
    // Overlap with existing slotA1 (day 1, 540..600, room LH-101)
    const roomClash = await api(
      "/timetable/slots",
      {
        method: "POST",
        body: JSON.stringify({
          classGroupId: classA2Id,
          subjectId: subDbmsId,
          teacherId: teacherA2Id,
          dayOfWeek: 1,
          startMinute: 540,
          endMinute: 600,
          room: "lh-101",
        }),
      },
      adminAToken
    );
    expect(roomClash.status).toBe(409);

    // Non-overlapping slot succeeds
    const okSlot = await api(
      "/timetable/slots",
      {
        method: "POST",
        body: JSON.stringify({
          classGroupId: classA1Id,
          subjectId: subDbmsId,
          teacherId: teacherA2Id,
          dayOfWeek: 2,
          startMinute: 600,
          endMinute: 660,
          room: "LH-202",
        }),
      },
      adminAToken
    );
    expect(okSlot.status).toBe(201);

    // Substitute from another institution -> 404
    const crossSub = await api(
      "/timetable/substitute",
      {
        method: "POST",
        body: JSON.stringify({
          timetableSlotId: slotA1Id,
          sessionDate: "2026-12-16",
          substituteTeacherId: teacherBId,
        }),
      },
      teacherAToken
    );
    expect(crossSub.status).toBe(404);

    // Invalid date -> 400
    const badDateSub = await api(
      "/timetable/substitute",
      {
        method: "POST",
        body: JSON.stringify({
          timetableSlotId: slotA1Id,
          sessionDate: "16-12-2026",
          substituteTeacherId: teacherA2Id,
        }),
      },
      teacherAToken
    );
    expect(badDateSub.status).toBe(400);

    // Valid substitution -> 200
    const okSub = await api(
      "/timetable/substitute",
      {
        method: "POST",
        body: JSON.stringify({
          timetableSlotId: slotA1Id,
          sessionDate: "2026-12-16",
          substituteTeacherId: teacherA2Id,
          note: "Covering lecture",
        }),
      },
      teacherAToken
    );
    expect(okSub.status).toBe(200);
    expect(okSub.data.session.status).toBe("SUBSTITUTED");
  });

  it("enforces CR-scoped notices & polls, vault isolation, and grievance status workflows", async () => {
    // Non-CR student cannot post notice or poll
    const stuNotice = await api(
      "/notices",
      { method: "POST", body: JSON.stringify({ classGroupId: classA1Id, title: "Spam", body: "Nope" }) },
      studentA1Token
    );
    expect(stuNotice.status).toBe(403);

    // CR cannot post campus-wide notice (classGroupId: null)
    const crGlobalNotice = await api(
      "/notices",
      { method: "POST", body: JSON.stringify({ classGroupId: null, title: "Global", body: "No" }) },
      crAToken
    );
    expect(crGlobalNotice.status).toBe(403);

    // CR posts class notice & poll
    const crNotice = await api(
      "/notices",
      { method: "POST", body: JSON.stringify({ classGroupId: classA1Id, title: "Lab Tomorrow", body: "Bring records" }) },
      crAToken
    );
    expect(crNotice.status).toBe(201);

    const poll1 = await api(
      "/notices/polls",
      { method: "POST", body: JSON.stringify({ classGroupId: classA1Id, question: "Quiz day?", options: ["Mon", "Wed"] }) },
      crAToken
    );
    expect(poll1.status).toBe(201);
    const pollId = poll1.data.poll.id;
    const optMon = poll1.data.poll.options[0].id;
    const optWed = poll1.data.poll.options[1].id;

    // Cross-institution student cannot vote -> 404
    const crossVote = await api(
      `/notices/polls/${pollId}/vote`,
      { method: "POST", body: JSON.stringify({ optionId: optMon }) },
      studentBToken
    );
    expect(crossVote.status).toBe(404);

    // Student in another class of same institution cannot vote -> 403
    const otherClassVote = await api(
      `/notices/polls/${pollId}/vote`,
      { method: "POST", body: JSON.stringify({ optionId: optMon }) },
      studentOtherClassToken
    );
    expect(otherClassVote.status).toBe(403);

    // Student votes Mon then changes vote to Wed -> total votes remains 1
    expect((await api(`/notices/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ optionId: optMon }) }, studentA1Token)).status).toBe(200);
    expect((await api(`/notices/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ optionId: optWed }) }, studentA1Token)).status).toBe(200);
    const pollsRes = await api("/notices/polls", {}, studentA1Token);
    expect(pollsRes.data.polls[0].totalVotes).toBe(1);
    expect(pollsRes.data.polls[0].myVoteOptionId).toBe(optWed);

    // Vault upload, search, upvote, and cross-tenant upvote guard
    const matRes = await api(
      "/vault",
      {
        method: "POST",
        body: JSON.stringify({
          subjectId: subOsId,
          title: "OS Memory Paging Summary",
          type: "NOTES",
          fileUrl: "https://example.edu/os-paging.pdf",
        }),
      },
      crAToken
    );
    expect(matRes.status).toBe(201);
    const matId = matRes.data.material.id;

    const searchRes = await api("/vault?q=Paging", {}, studentA1Token);
    expect(searchRes.data.materials).toHaveLength(1);

    const crossUpvote = await api(`/vault/${matId}/upvote`, { method: "POST" }, studentBToken);
    expect(crossUpvote.status).toBe(404);
    const okUpvote = await api(`/vault/${matId}/upvote`, { method: "POST" }, studentA1Token);
    expect(okUpvote.data.upvoteCount).toBe(1);

    // Grievances workflow + Assistant check
    const reqCreate = await api(
      "/grievances",
      { method: "POST", body: JSON.stringify({ type: "CERTIFICATE", title: "Bonafide Request", description: "Need for internship" }) },
      studentA1Token
    );
    expect(reqCreate.status).toBe(201);
    const reqId = reqCreate.data.request.id;

    // Student cannot approve own request
    const stuApprove = await api(
      `/grievances/${reqId}/status`,
      { method: "PATCH", body: JSON.stringify({ status: "APPROVED" }) },
      studentA1Token
    );
    expect(stuApprove.status).toBe(403);

    const adminApprove = await api(
      `/grievances/${reqId}/status`,
      { method: "PATCH", body: JSON.stringify({ status: "APPROVED", resolutionNote: "Collect from office" }) },
      adminAToken
    );
    expect(adminApprove.status).toBe(200);
    expect(adminApprove.data.request.status).toBe("APPROVED");

    // Assistant handles notes & requests queries
    const askNotes = await api("/assistant/ask", { method: "POST", body: JSON.stringify({ question: "Top PYQ or notes?" }) }, studentA1Token);
    expect(askNotes.data.answer).toContain("OS Memory Paging Summary");

    const askReq = await api("/assistant/ask", { method: "POST", body: JSON.stringify({ question: "My certificate request status?" }) }, studentA1Token);
    expect(askReq.data.answer).toContain("APPROVED");
  });

  it("verifies <75% recovery crossing, grievance privacy, analytics weak-subject detection, vault filters, and inactive users", async () => {
    // 1. Seed 10 historical DBMS sessions where studentA1 has 7/10 (70%) -> below 75%
    const dbmsSlot = await prismaClient.timetableSlot.findFirstOrThrow({
      where: { classGroupId: classA1Id, subjectId: subDbmsId },
    });
    const teacherA = await prismaClient.user.findFirstOrThrow({
      where: { institutionId: instAId, email: "t1@alpha.edu" },
    });

    for (let i = 10; i >= 1; i--) {
      const d = new Date("2026-11-01T00:00:00.000Z");
      d.setUTCDate(d.getUTCDate() + i);
      const cs = await prismaClient.classSession.create({
        data: { timetableSlotId: dbmsSlot.id, sessionDate: d, actualTeacherId: teacherA.id, status: "COMPLETED" },
      });
      const asess = await prismaClient.attendanceSession.create({
        data: {
          classSessionId: cs.id,
          createdById: teacherA.id,
          activeNonce: `n_${i}`,
          nonceExpiresAt: new Date(d.getTime() + 60_000),
          isOpen: false,
        },
      });
      await prismaClient.attendanceRecord.create({
        data: {
          attendanceSessionId: asess.id,
          studentId: studentA1Id,
          status: i <= 7 ? "PRESENT" : "ABSENT",
          method: "QR_GEO",
        },
      });
    }

    const beforeRecovery = await api("/attendance/my-summary", {}, studentA1Token);
    const dbmsBefore = beforeRecovery.data.subjects.find((s: any) => s.subjectId === subDbmsId);
    expect(dbmsBefore.percentage).toBe(70);
    expect(dbmsBefore.belowThreshold).toBe(true);
    expect(dbmsBefore.classesNeededForThreshold).toBe(2);

    // Attend 2 more DBMS sessions -> 9/12 = 75% -> belowThreshold flips to false!
    for (let j = 1; j <= 2; j++) {
      const openDbms = await api(
        "/attendance/sessions",
        { method: "POST", body: JSON.stringify({ timetableSlotId: dbmsSlot.id, sessionDate: `2026-12-2${j}` }) },
        teacherAToken
      );
      expect(openDbms.status).toBe(201);
      const ci = await api(
        "/attendance/check-in",
        { method: "POST", body: JSON.stringify({ qrToken: openDbms.data.qrToken }) },
        studentA1Token
      );
      expect(ci.status).toBe(200);
    }

    const afterRecovery = await api("/attendance/my-summary", {}, studentA1Token);
    const dbmsAfter = afterRecovery.data.subjects.find((s: any) => s.subjectId === subDbmsId);
    expect(dbmsAfter.percentage).toBe(75);
    expect(dbmsAfter.belowThreshold).toBe(false);
    expect(dbmsAfter.classesNeededForThreshold).toBe(0);

    // 2. Cancelled class session cannot open attendance
    const cancelledDate = new Date("2026-12-29T00:00:00.000Z");
    await prismaClient.classSession.create({
      data: { timetableSlotId: dbmsSlot.id, sessionDate: cancelledDate, actualTeacherId: teacherA.id, status: "CANCELLED" },
    });
    const openCancelled = await api(
      "/attendance/sessions",
      { method: "POST", body: JSON.stringify({ timetableSlotId: dbmsSlot.id, sessionDate: "2026-12-29" }) },
      teacherAToken
    );
    expect(openCancelled.status).toBe(400);

    // 3. Grievance privacy: Student 2 cannot see Student 1's grievance
    const s2Grievances = await api("/grievances", {}, studentA2Token);
    expect(s2Grievances.status).toBe(200);
    expect(s2Grievances.data.requests).toHaveLength(0);
    const admGrievances = await api("/grievances", {}, adminAToken);
    expect(admGrievances.data.requests.length).toBeGreaterThanOrEqual(1);

    // 4. Analytics weak-subject detection (<65% flagged)
    await prismaClient.assessmentResult.createMany({
      data: [
        { studentId: studentA1Id, subjectId: subOsId, examType: "MID_1", scored: 40, maxScore: 50 }, // 80%
        { studentId: studentA1Id, subjectId: subDbmsId, examType: "MID_1", scored: 25, maxScore: 50 }, // 50%
      ],
    });
    const perfRes = await api("/analytics/performance", {}, studentA1Token);
    expect(perfRes.status).toBe(200);
    const osPerf = perfRes.data.subjects.find((s: any) => s.subjectCode === "CS501");
    const dbmsPerf = perfRes.data.subjects.find((s: any) => s.subjectCode === "CS502");
    expect(osPerf.isWeakSubject).toBe(false);
    expect(dbmsPerf.isWeakSubject).toBe(true);

    // 5. Vault multi-filter + Timetable adjacent slots & role guard
    await api(
      "/vault",
      { method: "POST", body: JSON.stringify({ subjectId: subDbmsId, title: "DBMS 2025 PYQ", type: "PYQ", year: 2025, fileUrl: "https://example.edu/dbms.pdf" }) },
      crAToken
    );
    const pyqFiltered = await api(`/vault?type=PYQ&subjectId=${subDbmsId}&q=2025`, {}, studentA1Token);
    expect(pyqFiltered.data.materials).toHaveLength(1);

    const teacherCreateSlot = await api(
      "/timetable/slots",
      { method: "POST", body: JSON.stringify({ classGroupId: classA1Id, subjectId: subDbmsId, teacherId: teacherA2Id, dayOfWeek: 3, startMinute: 540, endMinute: 600, room: "LH-999" }) },
      teacherAToken
    );
    expect(teacherCreateSlot.status).toBe(403);

    const badTimes = await api(
      "/timetable/slots",
      { method: "POST", body: JSON.stringify({ classGroupId: classA1Id, subjectId: subDbmsId, teacherId: teacherA2Id, dayOfWeek: 3, startMinute: 600, endMinute: 600, room: "LH-999" }) },
      adminAToken
    );
    expect(badTimes.status).toBe(400);

    // 6. /auth/me & inactive user blocked (401)
    const meOk = await api("/auth/me", {}, studentA2Token);
    expect(meOk.status).toBe(200);
    expect(meOk.data.attendanceThreshold).toBe(75);

    await prismaClient.user.update({ where: { id: studentA2Id }, data: { isActive: false } });
    const meInactive = await api("/auth/me", {}, studentA2Token);
    expect(meInactive.status).toBe(401);
  });
});
