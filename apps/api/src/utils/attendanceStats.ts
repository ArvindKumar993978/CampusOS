import { AttendanceStatus } from "@prisma/client";

export interface SubjectAttendanceSummary {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  attended: number;
  total: number;
  percentage: number;
  belowThreshold: boolean;
  classesNeededForThreshold: number;
  safeToSkip: number;
}

/**
 * Determine whether an attendance status counts toward attended classes.
 */
export function isAttendedStatus(status: AttendanceStatus): boolean {
  return (
    status === AttendanceStatus.PRESENT ||
    status === AttendanceStatus.LATE ||
    status === AttendanceStatus.EXCUSED
  );
}

/**
 * Compute attendance percentage and recovery/skip buffer relative to threshold (default 75%).
 */
export function calculateAttendanceMetrics(
  attended: number,
  total: number,
  thresholdPercent: number = 75
): {
  percentage: number;
  belowThreshold: boolean;
  classesNeededForThreshold: number;
  safeToSkip: number;
} {
  if (total === 0) {
    return {
      percentage: 100,
      belowThreshold: false,
      classesNeededForThreshold: 0,
      safeToSkip: 0,
    };
  }

  const ratio = thresholdPercent / 100;
  const percentage = Number(((attended / total) * 100).toFixed(1));
  const belowThreshold = percentage < thresholdPercent;

  // Solve (attended + x) / (total + x) >= ratio => x >= (ratio * total - attended) / (1 - ratio)
  const classesNeededForThreshold = belowThreshold && ratio < 1
    ? Math.max(0, Math.ceil((ratio * total - attended) / (1 - ratio)))
    : 0;

  // Solve attended / (total + y) >= ratio => y <= floor(attended / ratio - total)
  const safeToSkip = !belowThreshold && ratio > 0
    ? Math.max(0, Math.floor(attended / ratio - total))
    : 0;

  return {
    percentage,
    belowThreshold,
    classesNeededForThreshold,
    safeToSkip,
  };
}
