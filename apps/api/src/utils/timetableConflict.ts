export interface SlotCandidate {
  id?: string;
  classGroupId: string;
  teacherId: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  room: string;
}

/**
 * Detect whether a candidate timetable slot overlaps any existing slot
 * for the same class group, teacher, or room on the same day.
 */
export function findSlotConflict(
  candidate: SlotCandidate,
  existingSlots: SlotCandidate[]
): string | null {
  if (candidate.endMinute <= candidate.startMinute) {
    return "End time must be after start time";
  }

  for (const slot of existingSlots) {
    if (slot.id && candidate.id && slot.id === candidate.id) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const overlaps =
      candidate.startMinute < slot.endMinute && candidate.endMinute > slot.startMinute;
    if (!overlaps) continue;

    if (slot.classGroupId === candidate.classGroupId) {
      return "Class group already has a lecture during this time";
    }
    if (slot.teacherId === candidate.teacherId) {
      return "Teacher is already scheduled in another class during this time";
    }
    if (slot.room.toLowerCase() === candidate.room.toLowerCase()) {
      return `Room ${slot.room} is already occupied during this time`;
    }
  }

  return null;
}
