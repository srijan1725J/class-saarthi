export type UserRole = 'admin' | 'cr' | 'student';

export type SubjectColorKey =
  | 'teal'
  | 'slate'
  | 'amber'
  | 'blue'
  | 'rose'
  | 'emerald'
  | 'violet';

export type SessionType = 'Lecture' | 'Tutorial' | 'Lab';

export type AttendanceStatus = 'present' | 'absent' | 'medical';

export type CancellationScope = 'slot' | 'day' | 'subject';

export type CancellationReason =
  | 'Mass Bunk'
  | 'Faculty Cancelled'
  | 'Institute Holiday'
  | 'Event / Exam';

export type AnnouncementPriority = 'normal' | 'urgent';

export type AnnouncementCategory =
  | 'General'
  | 'Mass Bunk'
  | 'Schedule'
  | 'Exam'
  | 'Assignment';

export interface ClassConfig {
  semesterName: string;
  department: string;
  institute: string;
  batchSize: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  thresholdPercent: number; // 75
  chatRetentionDays?: number; // 0 = never expire, default 7
  updatedBy: string;
  updatedAtMs: number;
}

export interface PersonalTimeBlock {
  id: string;
  userId: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  note: string;
  colorIndex: number; // 0..4
  createdAtMs: number;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  faculty: string;
  credits: number;
  colorKey: SubjectColorKey;
  createdBy: string;
}

export interface ScheduleSlot {
  id: string;
  dayOfWeek: number; // 1 = Mon ... 6 = Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  subjectId: string;
  room: string;
  sessionType: SessionType;
  createdBy: string;
}

export interface CancellationEvent {
  id: string;
  date: string; // YYYY-MM-DD
  scope: CancellationScope;
  slotId: string;
  subjectId: string;
  reason: CancellationReason;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
}

export interface AttendanceRecord {
  id: string; // `${date}_${slotId}`
  userId: string;
  date: string;
  slotId: string;
  subjectId: string;
  status: AttendanceStatus;
  updatedAtMs: number;
}

export interface SubjectBaseline {
  subjectId: string;
  basePresent: number;
  baseTotal: number;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  category: AnnouncementCategory;
  pinned: boolean;
  authorId: string;
  authorName: string;
  authorRole: 'admin' | 'cr';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: string;
  body: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  pinned?: boolean;
  createdAtMs: number;
}

export interface ClassMemberRole {
  uid: string;
  displayName: string;
  rollNo: string;
  role: UserRole;
  assignedBy: string;
  updatedAtMs: number;
}

export type AttendanceHealth = 'safe' | 'warning' | 'critical' | 'no-classes';

export interface ExtraClassSession {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  subjectId: string;
  room: string;
  sessionType: SessionType;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
}

export interface AttendanceStats {
  present: number;
  absent: number;
  totalConducted: number;
  cancelledCount: number;
  medicalLeaveCount: number;
  extraClassCount: number;
  scheduledBeforeCancel: number;
  unmarkedCount: number;
  percentage: number;
  status: AttendanceHealth;
  safeToMiss: number;
  classesNeeded: number;
}

export interface DailySessionOccurrence {
  date: string;
  slot: ScheduleSlot;
  subject: Subject;
  cancellation: CancellationEvent | null;
  record: AttendanceRecord | null;
  isExtra?: boolean;
  extraNote?: string;
}

// -------- Cozy Sanctuary Domain Types --------

export interface LinkedMassBunkTarget {
  subjectId: string;
  date: string; // YYYY-MM-DD
  slotId: string;
  label: string;
}

export interface Poll {
  id: string;
  question: string;
  options: string[]; // 2..6 options
  allowMultiple: boolean;
  closed: boolean;
  authorId: string;
  authorName: string;
  createdAtMs: number;
  linkedMassBunk?: LinkedMassBunkTarget | null;
  appliedCancellationId?: string;
}

export interface PollVote {
  pollId: string;
  userId: string;
  selectedIndexes: number[];
  updatedAtMs: number;
}

export interface StudyLogEntry {
  id: string;
  subjectId: string; // '' for general study
  minutes: number;
  date: string; // YYYY-MM-DD
  createdAtMs: number;
}

export type NitGradeCode = 'O' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'P' | 'F';

export interface GradeSelectionMap {
  [subjectId: string]: {
    credits: number;
    grade: NitGradeCode | '';
  };
}

export type CalendarEventKind =
  | 'exam'
  | 'assignment'
  | 'holiday'
  | 'fest'
  | 'academic';

export interface CalendarEvent {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (same as startDate for single-day)
  kind: CalendarEventKind;
  subjectId: string; // '' when general / institute-wide
  description: string;
  scope: 'class' | 'personal';
  ownerId: string;
  source?: 'official-pdf' | 'user';
  createdAtMs: number;
}

export type TaskPriority = 'normal' | 'high';

export interface ChecklistTask {
  id: string;
  title: string;
  subjectId: string; // '' optional
  dueDate: string; // '' or YYYY-MM-DD
  scheduledTime?: string; // '' or HH:MM
  endTime?: string; // '' or HH:MM
  completed: boolean;
  priority: TaskPriority;
  createdAtMs: number;
}

export type ResourceCategory =
  | 'Class Notes'
  | 'PYQ'
  | 'Extra Materials'
  | 'Links'
  | 'Images & Videos';

export interface SubjectResource {
  id: string;
  subjectId: string;
  category: ResourceCategory;
  title: string;
  url: string;
  notes: string;
  addedBy: string;
  addedByName: string;
  createdAtMs: number;
}

export interface CrAllowlistEntry {
  id: string;
  email: string;
  label: string;
  addedBy: string;
  createdAtMs: number;
}

export interface WorkspaceAllowlistEntry {
  id: string;
  email: string;
  label: string;
  addedBy: string;
  createdAtMs: number;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  rollNo: string;
  branch: string;
  year: string;
  onboardingCompleted: boolean;
}

export type AdminRequestCategory =
  | 'Feature Request'
  | 'General'
  | 'Role / CR Access'
  | 'Schedule Issue'
  | 'Subject / Vault'
  | 'Attendance Help';

export type AdminRequestStatus = 'open' | 'reviewed' | 'resolved';

export interface AdminRequest {
  id: string;
  authorId: string;
  authorEmail: string;
  authorName: string;
  authorRole: UserRole;
  branch: string;
  year: string;
  category: AdminRequestCategory;
  subject: string;
  message: string;
  status: AdminRequestStatus;
  adminReply: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type PomodoroMode = 'focus' | 'short' | 'long';

export type NavTab =
  | 'overview'
  | 'calendar'
  | 'attendance'
  | 'documents'
  | 'schedule'
  | 'announcements'
  | 'settings'
  | 'admin';
