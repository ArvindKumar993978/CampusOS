export type UserRole = "INSTITUTION_ADMIN" | "TEACHER" | "STUDENT";

export interface ClassMembershipInfo {
  classGroupId: string;
  className: string;
  semester: number;
  isCR: boolean;
}

export interface AuthUser {
  id: string;
  institutionId: string;
  institutionName: string;
  institutionCode: string;
  email: string;
  fullName: string;
  rollOrEmpId: string;
  role: UserRole;
  memberships?: ClassMembershipInfo[];
}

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

export interface TimetableSlotItem {
  id: string;
  classGroupId: string;
  subjectId: string;
  teacherId: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  room: string;
  subject: { id: string; code: string; name: string };
  classGroup: { id: string; name: string };
  teacher: { id: string; fullName: string; rollOrEmpId: string };
  sessions: Array<{
    id: string;
    sessionDate: string;
    status: string;
    substituteTeacher?: { id: string; fullName: string } | null;
  }>;
}

export interface NoticeItem {
  id: string;
  title: string;
  body: string;
  isPinned: boolean;
  createdAt: string;
  author: { id: string; fullName: string; role: UserRole };
  classGroup: { id: string; name: string } | null;
}

export interface PollItem {
  id: string;
  classGroupId: string;
  className: string;
  question: string;
  createdBy: string;
  myVoteOptionId: string | null;
  totalVotes: number;
  options: Array<{ id: string; label: string; votes: number }>;
}

export interface MaterialItem {
  id: string;
  title: string;
  type: "NOTES" | "PYQ" | "SYLLABUS";
  year: number | null;
  fileUrl: string;
  upvoteCount: number;
  subject: { id: string; code: string; name: string; semester: number };
  uploader: { id: string; fullName: string };
}

export interface GrievanceItem {
  id: string;
  type: "GRIEVANCE" | "LEAVE" | "CERTIFICATE";
  title: string;
  description: string;
  status: "OPEN" | "IN_REVIEW" | "APPROVED" | "REJECTED" | "RESOLVED";
  resolutionNote: string | null;
  createdAt: string;
  requester: { id: string; fullName: string; rollOrEmpId: string };
}
