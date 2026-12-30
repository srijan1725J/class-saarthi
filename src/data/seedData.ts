import type {
  AdminRequest,
  Announcement,
  AttendanceRecord,
  CalendarEvent,
  CancellationEvent,
  ChatMessage,
  ChecklistTask,
  ClassConfig,
  ClassMemberRole,
  CrAllowlistEntry,
  ExtraClassSession,
  Poll,
  PollVote,
  ScheduleSlot,
  StudyLogEntry,
  Subject,
  SubjectResource,
} from '../types/domain';
import { formatDateISO, getScheduleDayOfWeek } from '../utils/attendanceMath';
import { NITRR_SPRING_2027_EVENTS } from './academicCalendar2027';

export function buildSeedSemesterDates() {
  const today = new Date();
  return {
    startDate: '2027-01-04', // Official NIT Raipur UG Spring 2027 Commencement
    endDate: '2027-04-20',   // Official NIT Raipur UG Spring 2027 Last Date of classes
    todayStr: formatDateISO(today),
  };
}

export const DEFAULT_SUBJECTS: Subject[] = [
  // Theory Classes
  {
    id: 'sub-ma102',
    code: 'MA101',
    name: 'Mathematics-I',
    faculty: 'Dr. A. Verma',
    credits: 4,
    colorKey: 'teal',
    createdBy: 'seed',
  },
  {
    id: 'sub-ph101',
    code: 'PH101',
    name: 'Physics-I',
    faculty: 'Dr. S. Patel',
    credits: 3,
    colorKey: 'amber',
    createdBy: 'seed',
  },
  {
    id: 'sub-ch101',
    code: 'CH101',
    name: 'Applied Chemistry',
    faculty: 'Dr. N. Mishra',
    credits: 3,
    colorKey: 'emerald',
    createdBy: 'seed',
  },
  {
    id: 'sub-ee101',
    code: 'EE101',
    name: 'Basic Electrical Engg.',
    faculty: 'Prof. K. Rao',
    credits: 3,
    colorKey: 'blue',
    createdBy: 'seed',
  },
  {
    id: 'sub-hs101',
    code: 'HS101',
    name: 'Communication Skill',
    faculty: 'Dr. R. Sharma',
    credits: 2,
    colorKey: 'violet',
    createdBy: 'seed',
  },
  // Labs (separate attendance — once a week)
  {
    id: 'sub-ch101-lab',
    code: 'CH101P',
    name: 'Applied Chemistry Lab',
    faculty: 'Dr. N. Mishra',
    credits: 1,
    colorKey: 'emerald',
    createdBy: 'seed',
  },
  {
    id: 'sub-ph101-lab',
    code: 'PH101P',
    name: 'Physics-I Lab',
    faculty: 'Dr. S. Patel',
    credits: 1,
    colorKey: 'amber',
    createdBy: 'seed',
  },
  {
    id: 'sub-ee101-lab',
    code: 'EE101P',
    name: 'Basic Electrical Engg. Lab',
    faculty: 'Prof. K. Rao',
    credits: 1,
    colorKey: 'blue',
    createdBy: 'seed',
  },
  {
    id: 'sub-hs101-lab',
    code: 'HS101P',
    name: 'Communication Skill Lab',
    faculty: 'Dr. R. Sharma',
    credits: 1,
    colorKey: 'violet',
    createdBy: 'seed',
  },
  {
    id: 'sub-yo101-lab',
    code: 'YO101P',
    name: 'Yoga & Health Lab',
    faculty: 'Sports & Wellness Cell',
    credits: 1,
    colorKey: 'teal',
    createdBy: 'seed',
  },
  {
    id: 'sub-ws101-lab',
    code: 'ME101P',
    name: 'Workshop',
    faculty: 'Workshop Dept.',
    credits: 2,
    colorKey: 'slate',
    createdBy: 'seed',
  },
  {
    id: 'sub-ve101-lab',
    code: 'VE101P',
    name: 'Value Education Lab',
    faculty: 'Humanities Dept.',
    credits: 1,
    colorKey: 'rose',
    createdBy: 'seed',
  },
];

// Mon–Fri timetable matching Periods I–X (09:00–18:00, Recess 13:00–14:00)
export const DEFAULT_SLOTS: ScheduleSlot[] = [
  // Monday
  { id: 'slot-mon-0900-yo101-lab', dayOfWeek: 1, startTime: '09:00', endTime: '10:40', subjectId: 'sub-yo101-lab', room: 'APJ Abdul Kalam Hall', sessionType: 'Lab', createdBy: 'seed' },
  { id: 'slot-mon-1040-ma102', dayOfWeek: 1, startTime: '10:40', endTime: '11:30', subjectId: 'sub-ma102', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-mon-1130-ph101', dayOfWeek: 1, startTime: '11:30', endTime: '12:20', subjectId: 'sub-ph101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-mon-1220-ch101', dayOfWeek: 1, startTime: '12:20', endTime: '13:00', subjectId: 'sub-ch101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  // Tuesday
  { id: 'slot-tue-1400-hs101', dayOfWeek: 2, startTime: '14:00', endTime: '14:50', subjectId: 'sub-hs101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-tue-1450-ee101', dayOfWeek: 2, startTime: '14:50', endTime: '15:40', subjectId: 'sub-ee101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-tue-1540-ma102', dayOfWeek: 2, startTime: '15:40', endTime: '16:30', subjectId: 'sub-ma102', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-tue-1630-ch101', dayOfWeek: 2, startTime: '16:30', endTime: '17:15', subjectId: 'sub-ch101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  // Wednesday
  { id: 'slot-wed-0950-hs101', dayOfWeek: 3, startTime: '09:50', endTime: '10:40', subjectId: 'sub-hs101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-wed-1040-ma102', dayOfWeek: 3, startTime: '10:40', endTime: '11:30', subjectId: 'sub-ma102', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-wed-1130-ee101', dayOfWeek: 3, startTime: '11:30', endTime: '12:20', subjectId: 'sub-ee101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-wed-1220-ph101', dayOfWeek: 3, startTime: '12:20', endTime: '13:00', subjectId: 'sub-ph101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-wed-1400-ph101-lab', dayOfWeek: 3, startTime: '14:00', endTime: '15:40', subjectId: 'sub-ph101-lab', room: 'Physics Lab', sessionType: 'Lab', createdBy: 'seed' },
  { id: 'slot-wed-1540-ch101-lab', dayOfWeek: 3, startTime: '15:40', endTime: '17:15', subjectId: 'sub-ch101-lab', room: 'Chemistry Lab', sessionType: 'Lab', createdBy: 'seed' },
  // Thursday
  { id: 'slot-thu-0900-ee101-lab', dayOfWeek: 4, startTime: '09:00', endTime: '10:40', subjectId: 'sub-ee101-lab', room: 'Basic Electrical Lab', sessionType: 'Lab', createdBy: 'seed' },
  { id: 'slot-thu-1040-hs101-lab', dayOfWeek: 4, startTime: '10:40', endTime: '12:20', subjectId: 'sub-hs101-lab', room: 'CCC', sessionType: 'Lab', createdBy: 'seed' },
  { id: 'slot-thu-1400-ws101-lab', dayOfWeek: 4, startTime: '14:00', endTime: '17:15', subjectId: 'sub-ws101-lab', room: 'Workshop', sessionType: 'Lab', createdBy: 'seed' },
  // Friday
  { id: 'slot-fri-0900-ee101', dayOfWeek: 5, startTime: '09:00', endTime: '09:50', subjectId: 'sub-ee101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-fri-0950-hs101', dayOfWeek: 5, startTime: '09:50', endTime: '10:40', subjectId: 'sub-hs101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-fri-1040-ch101', dayOfWeek: 5, startTime: '10:40', endTime: '11:30', subjectId: 'sub-ch101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-fri-1130-ma102', dayOfWeek: 5, startTime: '11:30', endTime: '12:20', subjectId: 'sub-ma102', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-fri-1220-ph101', dayOfWeek: 5, startTime: '12:20', endTime: '13:00', subjectId: 'sub-ph101', room: 'SN-3', sessionType: 'Lecture', createdBy: 'seed' },
  { id: 'slot-fri-1400-ve101-lab', dayOfWeek: 5, startTime: '14:00', endTime: '15:40', subjectId: 'sub-ve101-lab', room: 'SN-3', sessionType: 'Lab', createdBy: 'seed' },
];

export function createSeedState() {
  const { startDate, endDate, todayStr } = buildSeedSemesterDates();
  const now = Date.now();

  const config: ClassConfig = {
    semesterName: 'Semester II (Spring 2027)',
    department: 'Chemical Engineering · 1st Year',
    institute: 'NIT Raipur',
    batchSize: 80,
    startDate,
    endDate,
    thresholdPercent: 75,
    chatRetentionDays: 7,
    updatedBy: 'seed',
    updatedAtMs: now,
  };

  // Seed 2 realistic opening weeks inside Spring 2027 (Jan 4–Jan 16, 2027)
  // including 1 mass bunk, 1 faculty cancellation, 1 excused medical leave, and 1 extra class.
  const records: AttendanceRecord[] = [];
  const cancellations: CancellationEvent[] = [];
  const extraClasses: ExtraClassSession[] = [
    {
      id: 'extra-2027-01-09-ee101',
      date: '2027-01-09',
      startTime: '11:30',
      endTime: '12:30',
      subjectId: 'sub-ee101',
      room: 'LH-105',
      sessionType: 'Tutorial',
      note: 'Makeup circuit-analysis numerical session scheduled by Prof. K. Rao.',
      createdBy: 'seed-cr',
      createdByName: 'Aarav Deshmukh (CR)',
      createdAtMs: now - 3 * 86400_000,
    },
  ];

  const todayDate = new Date();
  let massBunkAdded = false;
  let facultyCancelAdded = false;
  let medicalAdded = false;

  for (let dayNum = 4; dayNum <= 16; dayNum += 1) {
    const dateStr = `2027-01-${String(dayNum).padStart(2, '0')}`;
    const dow = getScheduleDayOfWeek(dateStr);
    if (dow === 0) continue;

    const daySlots = DEFAULT_SLOTS.filter((s) => s.dayOfWeek === dow);
    if (daySlots.length === 0) continue;

    if (!massBunkAdded && dayNum === 15) {
      const targetSlot = daySlots[daySlots.length - 1];
      cancellations.push({
        id: `cancel-mb-${dateStr}`,
        date: dateStr,
        scope: 'slot',
        slotId: targetSlot.id,
        subjectId: targetSlot.subjectId,
        reason: 'Mass Bunk',
        note: 'Unanimous batch decision — excluded from total class count.',
        createdBy: 'seed-cr',
        createdByName: 'Aarav Deshmukh (CR)',
        createdAtMs: now - 2 * 86400_000,
      });
      massBunkAdded = true;
    } else if (!facultyCancelAdded && dayNum === 11) {
      const targetSlot = daySlots[0];
      cancellations.push({
        id: `cancel-fc-${dateStr}`,
        date: dateStr,
        scope: 'slot',
        slotId: targetSlot.id,
        subjectId: targetSlot.subjectId,
        reason: 'Faculty Cancelled',
        note: 'Faculty on departmental committee duty.',
        createdBy: 'seed-cr',
        createdByName: 'Aarav Deshmukh (CR)',
        createdAtMs: now - 5 * 86400_000,
      });
      facultyCancelAdded = true;
    }

    daySlots.forEach((slot, idx) => {
      const isCancelled = cancellations.some(
        (c) => c.date === dateStr && (c.slotId === slot.id || c.scope === 'day')
      );
      if (isCancelled) return;

      if (!medicalAdded && dayNum === 13 && slot.subjectId === 'sub-ph101') {
        records.push({
          id: `${dateStr}_${slot.id}`,
          userId: 'preview-student',
          date: dateStr,
          slotId: slot.id,
          subjectId: slot.subjectId,
          status: 'medical',
          updatedAtMs: now - 3 * 86400_000,
        });
        medicalAdded = true;
        return;
      }

      let present = true;
      if (slot.subjectId === 'sub-ph101') {
        present = (dayNum + idx) % 3 !== 0; // Shortage preview
      } else if (slot.subjectId === 'sub-hs101') {
        present = (dayNum + idx) % 4 !== 0; // Watch / edge preview
      } else if (slot.subjectId === 'sub-ch101') {
        present = (dayNum + idx) % 5 !== 0; // Safe preview
      } else if (slot.subjectId === 'sub-ee101') {
        present = (dayNum + idx) % 6 !== 0; // Safe preview
      } else if (slot.subjectId.endsWith('-lab')) {
        present = true; // Weekly labs attended in opening seed weeks
      } else {
        present = (dayNum + idx) % 8 !== 0; // Safe preview
      }

      records.push({
        id: `${dateStr}_${slot.id}`,
        userId: 'preview-student',
        date: dateStr,
        slotId: slot.id,
        subjectId: slot.subjectId,
        status: present ? 'present' : 'absent',
        updatedAtMs: now - (20 - dayNum) * 86400_000,
      });
    });
  }

  // Mark extra tutorial attended in preview
  records.push({
    id: '2027-01-09_extra-2027-01-09-ee101',
    userId: 'preview-student',
    date: '2027-01-09',
    slotId: 'extra-2027-01-09-ee101',
    subjectId: 'sub-ee101',
    status: 'present',
    updatedAtMs: now - 2 * 86400_000,
  });

  const announcements: Announcement[] = [
    {
      id: 'ann-1',
      title: 'Basic Electrical Engineering Assignment 2 deadline extended',
      body: 'Prof. K. Rao confirmed submission of Assignment 2 (Thevenin & Norton Circuits) is extended to Friday 5:00 PM at LH-105. Handwritten sheets only.',
      priority: 'urgent',
      category: 'Assignment',
      pinned: true,
      authorId: 'seed-cr',
      authorName: 'Aarav Deshmukh',
      authorRole: 'cr',
      createdAtMs: now - 2 * 3600_000,
      updatedAtMs: now - 2 * 3600_000,
    },
    {
      id: 'ann-2',
      title: 'Unanimous mass bunk logged — excluded from denominator',
      body: 'The last lecture earlier this week was cancelled due to unanimous mass bunk. It has been marked cancelled here so total conducted classes reduce automatically.',
      priority: 'normal',
      category: 'Mass Bunk',
      pinned: false,
      authorId: 'seed-cr',
      authorName: 'Aarav Deshmukh',
      authorRole: 'cr',
      createdAtMs: now - 26 * 3600_000,
      updatedAtMs: now - 26 * 3600_000,
    },
    {
      id: 'ann-3',
      title: 'Second semester timetable uploaded for all 80 students',
      body: 'All five core subjects are loaded. Please report any lab batch timing clashes in class chat.',
      priority: 'normal',
      category: 'Schedule',
      pinned: false,
      authorId: 'seed-admin',
      authorName: 'Om Chandra',
      authorRole: 'admin',
      createdAtMs: now - 72 * 3600_000,
      updatedAtMs: now - 72 * 3600_000,
    },
  ];

  const chatMessages: ChatMessage[] = [
    {
      id: 'msg-1',
      body: 'Are we keeping Thursday afternoon Chem Lab split into Batch A and B or combined this week?',
      authorId: 'seed-s1',
      authorName: 'Riya Verma',
      authorRole: 'student',
      createdAtMs: now - 5 * 3600_000,
    },
    {
      id: 'msg-2',
      body: 'Confirmed combined orientation for the first 30 mins, then regular lab batches.',
      authorId: 'seed-cr',
      authorName: 'Aarav Deshmukh',
      authorRole: 'cr',
      pinned: true,
      createdAtMs: now - 4 * 3600_000,
    },
    {
      id: 'msg-3',
      body: 'Thanks! Also make sure to update Physics I attendance if you attended Monday extra problem session.',
      authorId: 'seed-s2',
      authorName: 'Siddharth Nair',
      authorRole: 'student',
      createdAtMs: now - 90 * 60_000,
    },
  ];

  const members: ClassMemberRole[] = [
    {
      uid: 'seed-admin',
      displayName: 'Om Chandra',
      rollNo: '25114001',
      role: 'admin',
      assignedBy: 'system',
      updatedAtMs: now - 10 * 86400_000,
    },
    {
      uid: 'seed-cr',
      displayName: 'Aarav Deshmukh',
      rollNo: '25114012',
      role: 'cr',
      assignedBy: 'seed-admin',
      updatedAtMs: now - 10 * 86400_000,
    },
    {
      uid: 'seed-s1',
      displayName: 'Riya Verma',
      rollNo: '25114034',
      role: 'student',
      assignedBy: 'seed-s1',
      updatedAtMs: now - 8 * 86400_000,
    },
  ];

  const addDaysStr = (days: number) => {
    const d = new Date(todayDate);
    d.setDate(todayDate.getDate() + days);
    return formatDateISO(d);
  };

  const polls: Poll[] = [
    {
      id: 'poll-1',
      question: 'Which slots work best for the Math II Midsem revision session?',
      options: [
        'Wednesday 5:00 PM (LH-204)',
        'Friday 4:30 PM (LH-204)',
        'Saturday 11:15 AM (Online)',
        'Sunday evening problem walkthrough',
      ],
      allowMultiple: true,
      closed: false,
      authorId: 'seed-cr',
      authorName: 'Aarav Deshmukh',
      createdAtMs: now - 3 * 3600_000,
    },
    {
      id: 'poll-2',
      question: 'Mass bunk Friday 9:00 AM Basic Electrical Engg. lecture for Electika prep?',
      options: [
        'Yes — cancel the class',
        'No — attend regularly',
      ],
      allowMultiple: false,
      closed: false,
      authorId: 'seed-cr',
      authorName: 'Aarav Deshmukh',
      createdAtMs: now - 8 * 3600_000,
      linkedMassBunk: {
        subjectId: 'sub-ee101',
        date: '2027-01-22',
        slotId: 'slot-fri-0900-ee101',
        label: 'Basic Electrical Engg. · Fri 2027-01-22 (09:00–09:50)',
      },
    },
  ];

  const pollVotes: PollVote[] = [
    { pollId: 'poll-1', userId: 'seed-s1', selectedIndexes: [0, 2], updatedAtMs: now - 2 * 3600_000 },
    { pollId: 'poll-1', userId: 'seed-s2', selectedIndexes: [0, 1], updatedAtMs: now - 110 * 60_000 },
    { pollId: 'poll-1', userId: 'seed-s3', selectedIndexes: [2, 3], updatedAtMs: now - 85 * 60_000 },
    { pollId: 'poll-1', userId: 'seed-cr', selectedIndexes: [0, 2], updatedAtMs: now - 70 * 60_000 },
    { pollId: 'poll-2', userId: 'seed-s1', selectedIndexes: [0], updatedAtMs: now - 5 * 3600_000 },
    { pollId: 'poll-2', userId: 'seed-s2', selectedIndexes: [1], updatedAtMs: now - 4 * 3600_000 },
    { pollId: 'poll-2', userId: 'seed-s3', selectedIndexes: [0], updatedAtMs: now - 3 * 3600_000 },
    { pollId: 'poll-2', userId: 'seed-cr', selectedIndexes: [0], updatedAtMs: now - 2 * 3600_000 },
    { pollId: 'poll-2', userId: 'seed-s4', selectedIndexes: [1], updatedAtMs: now - 95 * 60_000 },
  ];

  const calendarEvents: CalendarEvent[] = [
    {
      id: 'cal-near-ee101-assign',
      title: 'Basic Electrical Engineering Assignment 2 — Circuits',
      startDate: addDaysStr(1),
      endDate: addDaysStr(1),
      kind: 'assignment',
      subjectId: 'sub-ee101',
      description: 'Submit handwritten sheets at LH-105 before 5:00 PM.',
      scope: 'class',
      ownerId: 'seed-cr',
      source: 'user',
      createdAtMs: now - 6 * 3600_000,
    },
    {
      id: 'cal-near-ph101-lab',
      title: 'Physics I Optics Lab Record Sign-off',
      startDate: addDaysStr(3),
      endDate: addDaysStr(3),
      kind: 'assignment',
      subjectId: 'sub-ph101',
      description: 'Complete graph calculations and observations before lab slot.',
      scope: 'personal',
      ownerId: 'preview-student',
      source: 'user',
      createdAtMs: now - 10 * 3600_000,
    },
    {
      id: 'cal-near-hs101-quiz',
      title: 'Communication Skills Presentation Review',
      startDate: addDaysStr(6),
      endDate: addDaysStr(6),
      kind: 'exam',
      subjectId: 'sub-hs101',
      description: 'Short group presentation and technical writing check.',
      scope: 'class',
      ownerId: 'seed-cr',
      source: 'user',
      createdAtMs: now - 18 * 3600_000,
    },
    ...NITRR_SPRING_2027_EVENTS,
  ];

  const tasks: ChecklistTask[] = [
    {
      id: 'task-1',
      title: 'Finish Q4 & Q5 of AC circuits sheet',
      subjectId: 'sub-ee101',
      dueDate: todayStr,
      scheduledTime: '18:00',
      endTime: '19:00',
      completed: false,
      priority: 'high',
      createdAtMs: now - 4 * 3600_000,
    },
    {
      id: 'task-2',
      title: 'Plot interference fringe graph for lab record',
      subjectId: 'sub-ph101',
      dueDate: todayStr,
      scheduledTime: '20:30',
      endTime: '21:15',
      completed: false,
      priority: 'high',
      createdAtMs: now - 7 * 3600_000,
    },
    {
      id: 'task-3',
      title: 'Revise eigenvalues & Cayley-Hamilton proofs',
      subjectId: 'sub-ma102',
      dueDate: '',
      completed: false,
      priority: 'normal',
      createdAtMs: now - 12 * 3600_000,
    },
    {
      id: 'task-4',
      title: 'Download Spring 2027 academic calendar PDF',
      subjectId: '',
      dueDate: todayStr,
      completed: true,
      priority: 'normal',
      createdAtMs: now - 24 * 3600_000,
    },
    {
      id: 'task-5',
      title: 'Draft slides for Communication Skills seminar',
      subjectId: 'sub-hs101',
      dueDate: addDaysStr(4),
      completed: false,
      priority: 'normal',
      createdAtMs: now - 30 * 3600_000,
    },
  ];

  const resources: SubjectResource[] = [
    {
      id: 'res-official-cal',
      subjectId: '',
      category: 'Extra Materials',
      title: 'NIT Raipur Official Calendar — Spring 2027 (New PDF)',
      url: '/assets/aistudio/SPRING_2027_New.pdf',
      notes: 'Updated Spring 2027 schedule (Midsems Mar 9–13, Holi Mar 22–26, Endsems Apr 26–May 08, Summer May 28–Jul 11).',
      addedBy: 'seed-cr',
      addedByName: 'Aarav Deshmukh',
      createdAtMs: now - 1 * 3600_000,
    },
    {
      id: 'res-ma102-notes',
      subjectId: 'sub-ma102',
      category: 'Class Notes',
      title: 'Unit 1 & 2 — Matrices & Differential Equations (Senior Notes)',
      url: 'https://ocw.mit.edu/courses/18-03-differential-equations-spring-2010/',
      notes: 'Handwritten PDF link from senior batch CR drive folder.',
      addedBy: 'seed-cr',
      addedByName: 'Aarav Deshmukh',
      createdAtMs: now - 2 * 86400_000,
    },
    {
      id: 'res-ma102-pyq',
      subjectId: 'sub-ma102',
      category: 'PYQ',
      title: 'Midsem & Endsem Past Papers (2022–2025)',
      url: 'https://www.nitrr.ac.in/',
      notes: 'Archive of previous year question sets with marking scheme highlights.',
      addedBy: 'seed-admin',
      addedByName: 'Om Chandra',
      createdAtMs: now - 3 * 86400_000,
    },
    {
      id: 'res-ee101-notes',
      subjectId: 'sub-ee101',
      category: 'Class Notes',
      title: 'Basic Electrical Engineering — DC & AC Circuits Deck',
      url: 'https://www.electronics-tutorials.ws/',
      notes: 'Worked examples matching Prof. K. Rao Assignment 2.',
      addedBy: 'seed-cr',
      addedByName: 'Aarav Deshmukh',
      createdAtMs: now - 1 * 86400_000,
    },
    {
      id: 'res-ph101-pyq',
      subjectId: 'sub-ph101',
      category: 'PYQ',
      title: 'Wave Optics & Mechanics Question Bank',
      url: 'https://ocw.mit.edu/courses/8-03sc-physics-iii-vibrations-and-waves-fall-2016/',
      notes: 'Focus on Newton rings, diffraction grating, and oscillations numericals.',
      addedBy: 'seed-cr',
      addedByName: 'Aarav Deshmukh',
      createdAtMs: now - 5 * 86400_000,
    },
    {
      id: 'res-ch101-extra',
      subjectId: 'sub-ch101',
      category: 'Extra Materials',
      title: 'Chemistry — Water Treatment & Catalysis Summary Sheet',
      url: 'https://chem.libretexts.org/',
      notes: 'Quick 4-page revision sheet for hardness EDTA numericals.',
      addedBy: 'seed-cr',
      addedByName: 'Aarav Deshmukh',
      createdAtMs: now - 6 * 86400_000,
    },
    {
      id: 'res-hs101-links',
      subjectId: 'sub-hs101',
      category: 'Links',
      title: 'Technical Writing & Presentation Guide',
      url: 'https://owl.purdue.edu/owl/subject_specific_writing/professional_technical_writing/',
      notes: 'Structure, concise reports, and slide formatting tips.',
      addedBy: 'seed-admin',
      addedByName: 'Om Chandra',
      createdAtMs: now - 2 * 86400_000,
    },
  ];

  const crAllowlist: CrAllowlistEntry[] = [
    {
      id: 'cr_aarav_cr_nitrr_ac_in',
      email: 'aarav.cr@nitrr.ac.in',
      label: 'Primary CR (Semester II)',
      addedBy: 'seed-admin',
      createdAtMs: now - 10 * 86400_000,
    },
  ];

  const adminRequests: AdminRequest[] = [
    {
      id: 'req-1',
      authorId: 'seed-s1',
      authorEmail: 'riya.verma@nitrr.ac.in',
      authorName: 'Riya Verma',
      authorRole: 'student',
      branch: 'Chemical Engineering',
      year: '1st Year',
      category: 'Schedule Issue',
      subject: 'Thursday Lab Batch Split Timing',
      message: 'Batch B lab ends at 4:00 PM instead of 3:50 PM — could we note that in the timetable description?',
      status: 'open',
      adminReply: '',
      createdAtMs: now - 6 * 3600_000,
      updatedAtMs: now - 6 * 3600_000,
    },
    {
      id: 'req-2',
      authorId: 'seed-cr',
      authorEmail: 'aarav.cr@nitrr.ac.in',
      authorName: 'Aarav Deshmukh',
      authorRole: 'cr',
      branch: 'Chemical Engineering',
      year: '1st Year',
      category: 'Subject / Vault',
      subject: 'Add PYQ section for Physics I Endsems',
      message: 'Seniors shared the 2023–2025 Physics I endsem folder link. I have added the question bank link inside the Notes Library.',
      status: 'resolved',
      adminReply: 'Great, thanks! Students can access it under Notes → Physics I → PYQ.',
      createdAtMs: now - 2 * 86400_000,
      updatedAtMs: now - 1 * 86400_000,
    },
  ];

  const studyLogs: StudyLogEntry[] = [
    { id: 'log-1', subjectId: 'sub-ee101', minutes: 75, date: addDaysStr(0), createdAtMs: now - 3 * 3600_000 },
    { id: 'log-2', subjectId: 'sub-ma102', minutes: 100, date: addDaysStr(-1), createdAtMs: now - 24 * 3600_000 },
    { id: 'log-3', subjectId: 'sub-ph101', minutes: 50, date: addDaysStr(-2), createdAtMs: now - 48 * 3600_000 },
    { id: 'log-4', subjectId: 'sub-hs101', minutes: 75, date: addDaysStr(-3), createdAtMs: now - 72 * 3600_000 },
    { id: 'log-5', subjectId: 'sub-ee101', minutes: 50, date: addDaysStr(-4), createdAtMs: now - 96 * 3600_000 },
    { id: 'log-6', subjectId: 'sub-ch101', minutes: 60, date: addDaysStr(-5), createdAtMs: now - 120 * 3600_000 },
  ];

  return {
    todayStr,
    config,
    subjects: DEFAULT_SUBJECTS,
    slots: DEFAULT_SLOTS,
    extraClasses,
    cancellations,
    records,
    announcements,
    chatMessages,
    members,
    polls,
    pollVotes,
    calendarEvents,
    tasks,
    resources,
    crAllowlist,
    adminRequests,
    studyLogs,
  };
}
