import { PrismaClient, UserRole, AttendanceStatus, CheckInMethod, MaterialType, RequestType, RequestStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("Password@123", 10);

  const institution = await prisma.institution.upsert({
    where: { code: "DIT2026" },
    update: {},
    create: {
      name: "Demo Institute of Technology",
      code: "DIT2026",
      attendanceThreshold: 75,
      defaultGeoRadiusM: 100,
    },
  });

  const dept = await prisma.department.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: "CSE" } },
    update: {},
    create: {
      institutionId: institution.id,
      name: "Computer Science & Engineering",
      code: "CSE",
    },
  });

  const classGroup = await prisma.classGroup.upsert({
    where: {
      institutionId_name_academicYear: {
        institutionId: institution.id,
        name: "CSE-3A",
        academicYear: "2026-27",
      },
    },
    update: {},
    create: {
      institutionId: institution.id,
      departmentId: dept.id,
      name: "CSE-3A",
      semester: 5,
      academicYear: "2026-27",
    },
  });

  const upsertUser = (email: string, fullName: string, rollOrEmpId: string, role: UserRole) =>
    prisma.user.upsert({
      where: { institutionId_email: { institutionId: institution.id, email } },
      update: {},
      create: {
        institutionId: institution.id,
        email,
        passwordHash,
        fullName,
        rollOrEmpId,
        role,
      },
    });

  const admin = await upsertUser("admin@dit.edu", "Dr. Meera Nair", "EMP-001", UserRole.INSTITUTION_ADMIN);
  const teacherRao = await upsertUser("rao@dit.edu", "Prof. Rajesh Rao", "EMP-104", UserRole.TEACHER);
  const teacherSen = await upsertUser("sen@dit.edu", "Prof. Ananya Sen", "EMP-108", UserRole.TEACHER);

  const studentCR = await upsertUser("arjun.cr@dit.edu", "Arjun Verma", "CSE24-001", UserRole.STUDENT);
  const studentPriya = await upsertUser("priya@dit.edu", "Priya Sharma", "CSE24-014", UserRole.STUDENT);
  const studentKabir = await upsertUser("kabir@dit.edu", "Kabir Mehta", "CSE24-022", UserRole.STUDENT);

  const students = [
    { user: studentCR, isCR: true },
    { user: studentPriya, isCR: false },
    { user: studentKabir, isCR: false },
  ];

  for (const s of students) {
    await prisma.classMembership.upsert({
      where: { classGroupId_userId: { classGroupId: classGroup.id, userId: s.user.id } },
      update: { isCR: s.isCR },
      create: { classGroupId: classGroup.id, userId: s.user.id, isCR: s.isCR },
    });
  }

  const upsertSubject = (code: string, name: string) =>
    prisma.subject.upsert({
      where: { institutionId_code: { institutionId: institution.id, code } },
      update: {},
      create: {
        institutionId: institution.id,
        departmentId: dept.id,
        code,
        name,
        semester: 5,
      },
    });

  const osSub = await upsertSubject("CS501", "Operating Systems");
  const dbmsSub = await upsertSubject("CS502", "Database Management Systems");
  const cnSub = await upsertSubject("CS503", "Computer Networks");

  const existingSlots = await prisma.timetableSlot.count({ where: { classGroupId: classGroup.id } });
  if (existingSlots === 0) {
    const slotDefs = [
      { subjectId: osSub.id, teacherId: teacherRao.id, dayOfWeek: 1, startMinute: 540, endMinute: 600, room: "LH-204" },
      { subjectId: dbmsSub.id, teacherId: teacherSen.id, dayOfWeek: 1, startMinute: 600, endMinute: 660, room: "LH-204" },
      { subjectId: cnSub.id, teacherId: teacherRao.id, dayOfWeek: 2, startMinute: 540, endMinute: 600, room: "LH-206" },
      { subjectId: osSub.id, teacherId: teacherRao.id, dayOfWeek: 3, startMinute: 660, endMinute: 720, room: "LH-204" },
      { subjectId: dbmsSub.id, teacherId: teacherSen.id, dayOfWeek: 4, startMinute: 540, endMinute: 600, room: "Lab-2" },
      { subjectId: cnSub.id, teacherId: teacherRao.id, dayOfWeek: 5, startMinute: 600, endMinute: 660, room: "LH-201" },
    ];

    const createdSlots = [];
    for (const def of slotDefs) {
      createdSlots.push(
        await prisma.timetableSlot.create({
          data: { classGroupId: classGroup.id, ...def },
        })
      );
    }

    // Seed 10 historical OS sessions so Priya sits right around 70% (below 75%)
    const osSlot = createdSlots[0];
    for (let i = 10; i >= 1; i--) {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - i * 2);

      const cs = await prisma.classSession.create({
        data: {
          timetableSlotId: osSlot.id,
          sessionDate: date,
          actualTeacherId: teacherRao.id,
          status: "COMPLETED",
        },
      });

      const attSession = await prisma.attendanceSession.create({
        data: {
          classSessionId: cs.id,
          createdById: teacherRao.id,
          activeNonce: crypto.randomBytes(8).toString("hex"),
          nonceExpiresAt: new Date(date.getTime() + 60_000),
          latitude: 28.6139,
          longitude: 77.209,
          radiusMeters: 100,
          isOpen: false,
        },
      });

      await prisma.attendanceRecord.createMany({
        data: [
          {
            attendanceSessionId: attSession.id,
            studentId: studentCR.id,
            status: i <= 9 ? AttendanceStatus.PRESENT : AttendanceStatus.ABSENT,
            method: CheckInMethod.QR_GEO,
          },
          {
            attendanceSessionId: attSession.id,
            studentId: studentPriya.id,
            status: i <= 7 ? AttendanceStatus.PRESENT : AttendanceStatus.ABSENT,
            method: CheckInMethod.QR_GEO,
          },
          {
            attendanceSessionId: attSession.id,
            studentId: studentKabir.id,
            status: i <= 8 ? AttendanceStatus.PRESENT : AttendanceStatus.ABSENT,
            method: CheckInMethod.MANUAL,
          },
        ],
      });
    }

    await prisma.notice.createMany({
      data: [
        {
          institutionId: institution.id,
          authorId: admin.id,
          title: "Mid-Semester Exam Schedule Released",
          body: "Mid-semester exams begin on the 18th of next month. Ensure at least 75% attendance across all core courses.",
          isPinned: true,
        },
        {
          institutionId: institution.id,
          classGroupId: classGroup.id,
          authorId: studentCR.id,
          title: "CSE-3A OS Lab Viva Submission",
          body: "Please upload your OS lab record PDF before Friday 5:00 PM.",
          isPinned: false,
        },
      ],
    });

    await prisma.poll.create({
      data: {
        classGroupId: classGroup.id,
        createdById: studentCR.id,
        question: "Preferred slot for DBMS extra doubt-clearing session?",
        options: {
          create: [
            { label: "Thursday 4:00 PM" },
            { label: "Friday 3:00 PM" },
            { label: "Saturday 11:00 AM (Online)" },
          ],
        },
      },
    });

    await prisma.studyMaterial.createMany({
      data: [
        {
          subjectId: osSub.id,
          uploaderId: studentCR.id,
          title: "OS Unit 1–3 Deadlocks & Scheduling Notes",
          type: MaterialType.NOTES,
          year: 2026,
          fileUrl: "https://example.edu/materials/os-unit1-3.pdf",
          upvoteCount: 24,
        },
        {
          subjectId: dbmsSub.id,
          uploaderId: studentPriya.id,
          title: "DBMS 2025 End-Sem PYQ Solved",
          type: MaterialType.PYQ,
          year: 2025,
          fileUrl: "https://example.edu/materials/dbms-2025-pyq.pdf",
          upvoteCount: 31,
        },
      ],
    });

    await prisma.assessmentResult.createMany({
      data: [
        { studentId: studentPriya.id, subjectId: osSub.id, examType: "QUIZ_1", scored: 18, maxScore: 20 },
        { studentId: studentPriya.id, subjectId: dbmsSub.id, examType: "QUIZ_1", scored: 12, maxScore: 20 },
        { studentId: studentPriya.id, subjectId: cnSub.id, examType: "QUIZ_1", scored: 16, maxScore: 20 },
      ],
    });

    await prisma.grievanceRequest.create({
      data: {
        institutionId: institution.id,
        requesterId: studentPriya.id,
        type: RequestType.CERTIFICATE,
        title: "Bonafide Certificate for Hackathon Travel",
        description: "Need signed bonafide certificate for national hackathon participation next week.",
        status: RequestStatus.IN_REVIEW,
      },
    });
  }

  console.log("Seeded Demo Institute of Technology (DIT2026) successfully.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
