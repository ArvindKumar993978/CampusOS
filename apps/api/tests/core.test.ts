import { describe, expect, it } from "vitest";
import { calculateAttendanceMetrics } from "../src/utils/attendanceStats.js";
import { haversineDistanceMeters, isWithinGeoFence } from "../src/utils/geo.js";
import { createQrToken, verifyQrToken } from "../src/utils/qrToken.js";
import { findSlotConflict } from "../src/utils/timetableConflict.js";

describe("Geo-fence verification", () => {
  it("computes accurate Haversine distance and enforces radius", () => {
    const dist = haversineDistanceMeters(28.6139, 77.209, 28.6142, 77.209);
    expect(dist).toBeGreaterThan(20);
    expect(dist).toBeLessThan(50);

    const allowed = isWithinGeoFence({
      sessionLat: 28.6139,
      sessionLng: 77.209,
      radiusMeters: 80,
      studentLat: 28.6142,
      studentLng: 77.209,
    });
    expect(allowed.allowed).toBe(true);

    const blocked = isWithinGeoFence({
      sessionLat: 28.6139,
      sessionLng: 77.209,
      radiusMeters: 80,
      studentLat: 28.625,
      studentLng: 77.209,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain("Outside classroom geo-fence");
  });
});

describe("Rotating HMAC QR token", () => {
  const secret = "test-secret-key-for-campusos";

  it("verifies fresh token and rejects expired or tampered tokens", () => {
    const now = 1_700_000_000_000;
    const token = createQrToken({ sid: "sess_1", nonce: "abc123", exp: now + 15_000 }, secret);

    const ok = verifyQrToken(token, secret, now + 5_000);
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.sid).toBe("sess_1");
    }

    const expired = verifyQrToken(token, secret, now + 20_000);
    expect(expired.valid).toBe(false);

    const tampered = verifyQrToken(`${token}x`, secret, now + 5_000);
    expect(tampered.valid).toBe(false);
  });
});

describe("Attendance 75% threshold & buffer calculator", () => {
  it("calculates classes needed when below 75%", () => {
    // 7/10 = 70%; need (7+2)/(10+2) = 9/12 = 75%
    const res = calculateAttendanceMetrics(7, 10, 75);
    expect(res.percentage).toBe(70);
    expect(res.belowThreshold).toBe(true);
    expect(res.classesNeededForThreshold).toBe(2);
    expect(res.safeToSkip).toBe(0);
  });

  it("calculates safe-to-skip buffer when above 75%", () => {
    // 9/10 = 90%; can skip 2 => 9/12 = 75%
    const res = calculateAttendanceMetrics(9, 10, 75);
    expect(res.percentage).toBe(90);
    expect(res.belowThreshold).toBe(false);
    expect(res.classesNeededForThreshold).toBe(0);
    expect(res.safeToSkip).toBe(2);
  });
});

describe("Timetable conflict detector", () => {
  const existing = [
    {
      id: "slot-1",
      classGroupId: "class-a",
      teacherId: "teacher-1",
      dayOfWeek: 1,
      startMinute: 540,
      endMinute: 600,
      room: "LH-204",
    },
  ];

  it("detects teacher, room, and class overlaps", () => {
    expect(
      findSlotConflict(
        {
          classGroupId: "class-b",
          teacherId: "teacher-1",
          dayOfWeek: 1,
          startMinute: 570,
          endMinute: 630,
          room: "LH-301",
        },
        existing
      )
    ).toContain("Teacher is already scheduled");

    expect(
      findSlotConflict(
        {
          classGroupId: "class-b",
          teacherId: "teacher-2",
          dayOfWeek: 1,
          startMinute: 540,
          endMinute: 600,
          room: "lh-204",
        },
        existing
      )
    ).toContain("already occupied");

    expect(
      findSlotConflict(
        {
          classGroupId: "class-b",
          teacherId: "teacher-2",
          dayOfWeek: 1,
          startMinute: 600,
          endMinute: 660,
          room: "LH-204",
        },
        existing
      )
    ).toBeNull();
  });
});
