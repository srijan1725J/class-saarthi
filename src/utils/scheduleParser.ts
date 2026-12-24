import type {
  AttendanceStats,
  ScheduleSlot,
  SessionType,
  Subject,
  SubjectColorKey,
} from '../types/domain';
import { DAY_NAMES, slugifySafeId } from './attendanceMath';

export interface ParsedScheduleResult {
  subjects: Array<{
    code: string;
    name: string;
    faculty: string;
    credits: number;
    colorKey: SubjectColorKey;
  }>;
  slots: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjectCode: string;
    room: string;
    sessionType: SessionType;
  }>;
  errors: string[];
}

const DAY_LOOKUP: Record<string, number> = {
  mon: 1,
  monday: 1,
  '1': 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  '2': 2,
  wed: 3,
  wednesday: 3,
  '3': 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  '4': 4,
  fri: 5,
  friday: 5,
  '5': 5,
  sat: 6,
  saturday: 6,
  '6': 6,
};

const COLOR_ROTATION: SubjectColorKey[] = [
  'teal',
  'blue',
  'amber',
  'slate',
  'emerald',
  'rose',
  'violet',
];

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function splitCSVLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function normalizeTime(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return trimmed;
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}`;
}

function normalizeSessionType(raw: string): SessionType {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('lab') || lower.includes('prac')) return 'Lab';
  if (lower.includes('tut')) return 'Tutorial';
  return 'Lecture';
}

/**
 * Parses an uploaded CSV timetable with columns:
 * day,start_time,end_time,subject_code,subject_name,room,type,faculty,credits
 */
export function parseScheduleCSV(csvText: string): ParsedScheduleResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      subjects: [],
      slots: [],
      errors: ['CSV must include a header row and at least one class row.'],
    };
  }

  const headers = splitCSVLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9_]/g, '_')
  );

  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const dayIdx = idx(['day', 'day_of_week', 'weekday']);
  const startIdx = idx(['start_time', 'start', 'from']);
  const endIdx = idx(['end_time', 'end', 'to']);
  const codeIdx = idx(['subject_code', 'code', 'course_code']);
  const nameIdx = idx(['subject_name', 'subject', 'course_name', 'title']);
  const roomIdx = idx(['room', 'venue', 'hall']);
  const typeIdx = idx(['type', 'session_type', 'kind']);
  const facultyIdx = idx(['faculty', 'professor', 'instructor']);
  const creditsIdx = idx(['credits', 'credit']);

  const errors: string[] = [];
  if (dayIdx === -1 || startIdx === -1 || endIdx === -1 || codeIdx === -1) {
    return {
      subjects: [],
      slots: [],
      errors: [
        'Missing required CSV columns. Expected: day, start_time, end_time, subject_code (optional: subject_name, room, type, faculty, credits).',
      ],
    };
  }

  const subjectMap = new Map<
    string,
    {
      code: string;
      name: string;
      faculty: string;
      credits: number;
      colorKey: SubjectColorKey;
    }
  >();
  const slots: ParsedScheduleResult['slots'] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCSVLine(lines[i]);
    const rowNum = i + 1;

    const rawDay = (cols[dayIdx] ?? '').toLowerCase();
    const dayOfWeek = DAY_LOOKUP[rawDay];
    if (!dayOfWeek) {
      errors.push(`Row ${rowNum}: Invalid day "${cols[dayIdx] ?? ''}". Use Mon–Sat.`);
      continue;
    }

    const startTime = normalizeTime(cols[startIdx] ?? '');
    const endTime = normalizeTime(cols[endIdx] ?? '');
    if (!TIME_REGEX.test(startTime) || !TIME_REGEX.test(endTime)) {
      errors.push(`Row ${rowNum}: Invalid time "${startTime} - ${endTime}". Use 24h HH:MM.`);
      continue;
    }
    if (startTime >= endTime) {
      errors.push(`Row ${rowNum}: Start time must be earlier than end time.`);
      continue;
    }

    const subjectCode = (cols[codeIdx] ?? '').trim().toUpperCase().slice(0, 20);
    if (subjectCode.length < 2) {
      errors.push(`Row ${rowNum}: Subject code is missing or too short.`);
      continue;
    }

    const subjectName =
      nameIdx >= 0 && cols[nameIdx]?.trim()
        ? cols[nameIdx].trim().slice(0, 120)
        : subjectCode;
    const room = roomIdx >= 0 ? (cols[roomIdx] ?? '').trim().slice(0, 40) : '';
    const sessionType =
      typeIdx >= 0 ? normalizeSessionType(cols[typeIdx] ?? '') : 'Lecture';
    const faculty =
      facultyIdx >= 0 ? (cols[facultyIdx] ?? '').trim().slice(0, 100) : '';
    const rawCredits = creditsIdx >= 0 ? Number(cols[creditsIdx]) : 3;
    const credits =
      Number.isFinite(rawCredits) && rawCredits >= 0 && rawCredits <= 10
        ? rawCredits
        : 3;

    if (!subjectMap.has(subjectCode)) {
      subjectMap.set(subjectCode, {
        code: subjectCode,
        name: subjectName,
        faculty,
        credits,
        colorKey: COLOR_ROTATION[subjectMap.size % COLOR_ROTATION.length],
      });
    }

    slots.push({
      dayOfWeek,
      startTime,
      endTime,
      subjectCode,
      room,
      sessionType,
    });
  }

  return {
    subjects: Array.from(subjectMap.values()),
    slots,
    errors,
  };
}

/**
 * Generates a downloadable CSV template pre-filled with 5 NIT Raipur ChemE Sem II subjects.
 */
export function generateScheduleCSVTemplate(): string {
  return [
    'day,start_time,end_time,subject_code,subject_name,room,type,faculty,credits',
    'Mon,09:00,10:00,MA102,Engineering Mathematics II,LH-204,Lecture,Dr. A. Verma,4',
    'Mon,10:00,11:00,CH102,Material & Energy Balance,CH-101,Lecture,Dr. R. Sharma,4',
    'Mon,11:15,12:15,PH102,Applied Physics II,LH-108,Lecture,Dr. S. Patel,3',
    'Tue,09:00,10:00,CY102,Industrial Chemistry,LH-204,Lecture,Dr. N. Mishra,3',
    'Tue,10:00,11:00,CS102,Programming & Problem Solving,CC-02,Lecture,Prof. K. Rao,3',
    'Wed,09:00,10:00,CH102,Material & Energy Balance,CH-101,Tutorial,Dr. R. Sharma,4',
    'Thu,14:00,16:00,CH102,Material & Energy Balance,Chem Lab,Lab,Dr. R. Sharma,4',
    'Fri,10:00,11:00,MA102,Engineering Mathematics II,LH-204,Lecture,Dr. A. Verma,4',
  ].join('\n');
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports subject-wise attendance stats to CSV.
 */
export function exportAttendanceCSV(
  rows: Array<{ subject: Subject; stats: AttendanceStats }>,
  thresholdPercent: number
): string {
  const header = [
    'Subject Code',
    'Subject Name',
    'Present',
    'Absent',
    'Total Conducted',
    'Cancelled / Mass Bunk',
    'Percentage',
    'Status',
    `Safe To Miss (>=${thresholdPercent}%)`,
    `Classes Needed (to ${thresholdPercent}%)`,
  ].join(',');

  const body = rows.map(({ subject, stats }) =>
    [
      csvEscape(subject.code),
      csvEscape(subject.name),
      stats.present,
      stats.absent,
      stats.totalConducted,
      stats.cancelledCount,
      `${stats.percentage.toFixed(1)}%`,
      csvEscape(stats.status),
      stats.safeToMiss,
      stats.classesNeeded,
    ].join(',')
  );

  return [header, ...body].join('\n');
}

/**
 * Converts parsed schedule rows into deterministic Firestore-ready subjects and slots.
 */
export function buildEntitiesFromParsedSchedule(
  parsed: ParsedScheduleResult,
  existingSubjects: Subject[],
  createdBy: string
): { newSubjects: Subject[]; newSlots: ScheduleSlot[] } {
  const byCode = new Map(existingSubjects.map((s) => [s.code.toUpperCase(), s]));
  const newSubjects: Subject[] = [];

  for (const s of parsed.subjects) {
    if (!byCode.has(s.code)) {
      const id = `sub-${slugifySafeId(s.code) || Date.now().toString(36)}`;
      const entity: Subject = {
        id,
        code: s.code,
        name: s.name,
        faculty: s.faculty,
        credits: s.credits,
        colorKey: s.colorKey,
        createdBy,
      };
      newSubjects.push(entity);
      byCode.set(s.code, entity);
    }
  }

  const newSlots: ScheduleSlot[] = parsed.slots.map((slot, index) => {
    const subject = byCode.get(slot.subjectCode)!;
    const dayTag = (DAY_NAMES[slot.dayOfWeek] || 'd').toLowerCase();
    const timeTag = slot.startTime.replace(':', '');
    return {
      id: `slot-${dayTag}-${timeTag}-${slugifySafeId(slot.subjectCode)}-${index}`,
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subjectId: subject.id,
      room: slot.room,
      sessionType: slot.sessionType,
      createdBy,
    };
  });

  return { newSubjects, newSlots };
}
