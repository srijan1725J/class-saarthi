import type {
  AttendanceHealth,
  AttendanceRecord,
  AttendanceStats,
  CalendarEvent,
  CancellationEvent,
  DailySessionOccurrence,
  ExtraClassSession,
  ScheduleSlot,
  Subject,
  SubjectBaseline,
} from '../types/domain';

export const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const FULL_DAY_NAMES = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/**
 * Formats a Date object as local YYYY-MM-DD without UTC offset drift.
 */
export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD into a local midnight Date object.
 */
export function parseDateISO(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/**
 * Maps JS Date.getDay() (0=Sun..6=Sat) to schedule day (1=Mon..6=Sat, 0=Sun).
 */
export function getScheduleDayOfWeek(dateStr: string): number {
  const d = parseDateISO(dateStr);
  return d.getDay();
}

function extraClassToSlot(extra: ExtraClassSession): ScheduleSlot {
  return {
    id: extra.id,
    dayOfWeek: getScheduleDayOfWeek(extra.date) || 1,
    startTime: extra.startTime,
    endTime: extra.endTime,
    subjectId: extra.subjectId,
    room: extra.room,
    sessionType: extra.sessionType,
    createdBy: extra.createdBy,
  };
}

/**
 * Returns the first cancellation event that applies to a specific (date, slot) pair.
 * Handles slot-level, subject-level, and full-day mass bunks / cancellations.
 */
export function findMatchingCancellation(
  cancellations: CancellationEvent[],
  date: string,
  slot: ScheduleSlot
): CancellationEvent | null {
  const slotMatch = cancellations.find(
    (c) => c.date === date && c.scope === 'slot' && c.slotId === slot.id
  );
  if (slotMatch) return slotMatch;

  const subjectMatch = cancellations.find(
    (c) => c.date === date && c.scope === 'subject' && c.subjectId === slot.subjectId
  );
  if (subjectMatch) return subjectMatch;

  const dayMatch = cancellations.find((c) => c.date === date && c.scope === 'day');
  return dayMatch ?? null;
}

const OFFICIAL_NO_CLASS_EVENT_IDS = new Set(['cal-2027-midsem-theory']);
export const OFFICIAL_CALENDAR_CREATED_BY = 'official-calendar';

/**
 * Expands official holiday events (and written midsem exam break) from calendarEvents
 * into read-only full-day CancellationEvent entries so attendance totals and daily
 * class cards exclude gazetted holidays automatically without duplicating manual cancellations.
 */
export function buildCalendarHolidayCancellations(
  calendarEvents: CalendarEvent[],
  existingCancellations: CancellationEvent[] = []
): CancellationEvent[] {
  const manualDayDates = new Set(
    existingCancellations.filter((c) => c.scope === 'day').map((c) => c.date)
  );
  const byDate = new Map<string, CancellationEvent>();

  for (const ev of calendarEvents) {
    const isHoliday = ev.kind === 'holiday';
    const isNonTeachingExam =
      ev.source === 'official-pdf' && OFFICIAL_NO_CLASS_EVENT_IDS.has(ev.id);
    if (!isHoliday && !isNonTeachingExam) continue;
    if (!ev.startDate || !ev.endDate || ev.startDate > ev.endDate) continue;

    const cursor = parseDateISO(ev.startDate);
    const end = parseDateISO(ev.endDate);
    let steps = 0;

    while (cursor <= end && steps < 180) {
      steps += 1;
      const dateStr = formatDateISO(cursor);
      // Skip if manual day cancellation already covers this date or a specific gazetted holiday already registered
      if (!manualDayDates.has(dateStr)) {
        const existing = byDate.get(dateStr);
        const isSpecificSingleDay = ev.startDate === ev.endDate;
        if (!existing || isSpecificSingleDay) {
          byDate.set(dateStr, {
            id: `auto-hol-${dateStr}`,
            date: dateStr,
            scope: 'day',
            slotId: '',
            subjectId: '',
            reason: isHoliday ? 'Institute Holiday' : 'Event / Exam',
            note: ev.title,
            createdBy: OFFICIAL_CALENDAR_CREATED_BY,
            createdByName: 'Official Calendar',
            createdAtMs: ev.createdAtMs,
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Calculates attendance percentage, status, bunk margin, and recovery requirement.
 * Threshold defaults to 75 (for 75% mandatory attendance).
 */
export function calculateAttendanceMetrics(
  present: number,
  total: number,
  thresholdPercent = 75
): {
  percentage: number;
  status: AttendanceHealth;
  safeToMiss: number;
  classesNeeded: number;
} {
  const clampedPct = Math.min(Math.max(thresholdPercent, 1), 100);
  const safeThreshold = clampedPct / 100;
  const cleanTotal = Math.max(0, Math.round(total));
  const cleanPresent = Math.min(Math.max(0, Math.round(present)), cleanTotal);

  if (cleanTotal === 0) {
    return {
      percentage: 100,
      status: 'no-classes',
      safeToMiss: 0,
      classesNeeded: 0,
    };
  }

  const ratio = cleanPresent / cleanTotal;
  const percentage = Math.round(ratio * 1000) / 10;

  let status: AttendanceHealth;
  if (ratio + 1e-9 >= safeThreshold) {
    status = 'safe';
  } else if (ratio + 1e-9 >= safeThreshold - 0.05) {
    status = 'warning';
  } else {
    status = 'critical';
  }

  if (ratio + 1e-9 >= safeThreshold) {
    const rawMiss = Math.floor(cleanPresent / safeThreshold - cleanTotal + 1e-9);
    return {
      percentage,
      status,
      safeToMiss: Math.max(0, rawMiss),
      classesNeeded: 0,
    };
  }

  if (safeThreshold >= 1) {
    return {
      percentage,
      status,
      safeToMiss: 0,
      classesNeeded: cleanPresent < cleanTotal ? Number.POSITIVE_INFINITY : 0,
    };
  }

  const rawNeed = Math.ceil(
    (safeThreshold * cleanTotal - cleanPresent) / (1 - safeThreshold) - 1e-9
  );
  return {
    percentage,
    status,
    safeToMiss: 0,
    classesNeeded: Math.max(1, rawNeed),
  };
}

/**
 * Generates ordered class occurrences for a single date (weekly slots + extra classes),
 * attaching cancellation and attendance state.
 */
export function buildDailyOccurrences(
  dateStr: string,
  subjects: Subject[],
  slots: ScheduleSlot[],
  cancellations: CancellationEvent[],
  records: AttendanceRecord[],
  extraClasses: ExtraClassSession[] = []
): DailySessionOccurrence[] {
  const dow = getScheduleDayOfWeek(dateStr);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const recordMap = new Map(
    records.filter((r) => r.date === dateStr).map((r) => [r.slotId, r])
  );

  const regularItems: DailySessionOccurrence[] =
    dow === 0
      ? []
      : slots
          .filter((slot) => slot.dayOfWeek === dow && subjectMap.has(slot.subjectId))
          .map((slot) => ({
            date: dateStr,
            slot,
            subject: subjectMap.get(slot.subjectId)!,
            cancellation: findMatchingCancellation(cancellations, dateStr, slot),
            record: recordMap.get(slot.id) ?? null,
            isExtra: false,
          }));

  const extraItems: DailySessionOccurrence[] = extraClasses
    .filter((ex) => ex.date === dateStr && subjectMap.has(ex.subjectId))
    .map((ex) => {
      const slot = extraClassToSlot(ex);
      return {
        date: dateStr,
        slot,
        subject: subjectMap.get(ex.subjectId)!,
        cancellation: findMatchingCancellation(cancellations, dateStr, slot),
        record: recordMap.get(slot.id) ?? null,
        isExtra: true,
        extraNote: ex.note,
      };
    });

  return [...regularItems, ...extraItems].sort((a, b) =>
    a.slot.startTime.localeCompare(b.slot.startTime)
  );
}

/**
 * Computes subject-wise attendance from semester start up to targetEndDate (inclusive).
 * Cancelled / mass-bunk classes and excused medical leaves are excluded from `totalConducted`.
 * One-off extra classes scheduled inside the range are added to conducted sessions.
 */
export function computeSubjectAttendance(
  subject: Subject,
  slots: ScheduleSlot[],
  records: AttendanceRecord[],
  cancellations: CancellationEvent[],
  startDateStr: string,
  endDateStr: string,
  thresholdPercent = 75,
  baseline?: SubjectBaseline | null,
  extraClasses: ExtraClassSession[] = []
): AttendanceStats {
  const subjectSlots = slots.filter((s) => s.subjectId === subject.id);
  const subjectExtras = extraClasses.filter(
    (ex) =>
      ex.subjectId === subject.id &&
      startDateStr &&
      endDateStr &&
      ex.date >= startDateStr &&
      ex.date <= endDateStr
  );

  const recordByKey = new Map<string, AttendanceRecord>();
  for (const r of records) {
    if (r.subjectId === subject.id) {
      recordByKey.set(`${r.date}_${r.slotId}`, r);
    }
  }

  let scheduledBeforeCancel = 0;
  let cancelledCount = 0;
  let medicalLeaveCount = 0;
  let markedPresent = 0;
  let markedAbsent = 0;
  let unmarkedCount = 0;

  const evaluateOccurrence = (dateStr: string, slot: ScheduleSlot) => {
    scheduledBeforeCancel += 1;
    const cancellation = findMatchingCancellation(cancellations, dateStr, slot);
    if (cancellation) {
      cancelledCount += 1;
      return;
    }
    const rec = recordByKey.get(`${dateStr}_${slot.id}`);
    if (!rec) {
      unmarkedCount += 1;
    } else if (rec.status === 'present') {
      markedPresent += 1;
    } else if (rec.status === 'medical') {
      medicalLeaveCount += 1;
    } else {
      markedAbsent += 1;
    }
  };

  if (startDateStr && endDateStr && startDateStr <= endDateStr) {
    const start = parseDateISO(startDateStr);
    const end = parseDateISO(endDateStr);
    const cursor = new Date(start.getTime());
    let steps = 0;
    while (cursor <= end && steps < 240) {
      steps += 1;
      const dow = cursor.getDay();
      if (dow >= 1 && dow <= 6) {
        const dateStr = formatDateISO(cursor);
        for (const slot of subjectSlots) {
          if (slot.dayOfWeek !== dow) continue;
          evaluateOccurrence(dateStr, slot);
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  for (const ex of subjectExtras) {
    evaluateOccurrence(ex.date, extraClassToSlot(ex));
  }

  const basePresent = Math.max(0, Math.round(baseline?.basePresent ?? 0));
  const baseTotal = Math.max(basePresent, Math.round(baseline?.baseTotal ?? 0));
  const baseAbsent = baseTotal - basePresent;

  const present = basePresent + markedPresent;
  const absent = baseAbsent + markedAbsent;
  const totalConducted = present + absent;

  const metrics = calculateAttendanceMetrics(present, totalConducted, thresholdPercent);

  return {
    present,
    absent,
    totalConducted,
    cancelledCount,
    medicalLeaveCount,
    extraClassCount: subjectExtras.length,
    scheduledBeforeCancel,
    unmarkedCount,
    ...metrics,
  };
}

/**
 * Aggregates overall attendance stats across all active subjects.
 */
export function computeOverallAttendance(
  subjectStats: AttendanceStats[],
  thresholdPercent = 75
): AttendanceStats {
  const present = subjectStats.reduce((sum, s) => sum + s.present, 0);
  const absent = subjectStats.reduce((sum, s) => sum + s.absent, 0);
  const totalConducted = present + absent;
  const cancelledCount = subjectStats.reduce((sum, s) => sum + s.cancelledCount, 0);
  const medicalLeaveCount = subjectStats.reduce(
    (sum, s) => sum + (s.medicalLeaveCount ?? 0),
    0
  );
  const extraClassCount = subjectStats.reduce(
    (sum, s) => sum + (s.extraClassCount ?? 0),
    0
  );
  const scheduledBeforeCancel = subjectStats.reduce(
    (sum, s) => sum + s.scheduledBeforeCancel,
    0
  );
  const unmarkedCount = subjectStats.reduce((sum, s) => sum + s.unmarkedCount, 0);
  const metrics = calculateAttendanceMetrics(present, totalConducted, thresholdPercent);

  return {
    present,
    absent,
    totalConducted,
    cancelledCount,
    medicalLeaveCount,
    extraClassCount,
    scheduledBeforeCancel,
    unmarkedCount,
    ...metrics,
  };
}

/**
 * Simulates "What-If" scenarios when planning to attend or miss upcoming classes.
 */
export function simulateWhatIf(
  present: number,
  total: number,
  attendNext: number,
  missNext: number,
  thresholdPercent = 75
) {
  const nextPresent = Math.max(0, present) + Math.max(0, Math.round(attendNext));
  const nextTotal =
    Math.max(0, total) +
    Math.max(0, Math.round(attendNext)) +
    Math.max(0, Math.round(missNext));
  return {
    present: nextPresent,
    total: nextTotal,
    ...calculateAttendanceMetrics(nextPresent, nextTotal, thresholdPercent),
  };
}

/**
 * Computes projected total classes across the entire semester (startDate..endDate),
 * adding scheduled extra classes and subtracting cancelled / holiday sessions.
 */
export function computeProjectedSemesterTotal(
  subject: Subject,
  slots: ScheduleSlot[],
  cancellations: CancellationEvent[],
  startDateStr: string,
  endDateStr: string,
  extraClasses: ExtraClassSession[] = [],
  baselineTotal = 0,
  conductedCount?: number,
  excusedCount = 0
): { totalPossible: number; remainingScheduled: number } {
  const stats = computeSubjectAttendance(
    subject,
    slots,
    [],
    cancellations,
    startDateStr,
    endDateStr,
    75,
    { subjectId: subject.id, basePresent: 0, baseTotal: baselineTotal },
    extraClasses
  );
  const cleanExcused = Math.max(0, Math.round(excusedCount));
  const totalPossible = Math.max(
    0,
    stats.scheduledBeforeCancel -
      stats.cancelledCount -
      cleanExcused +
      Math.max(0, Math.round(baselineTotal))
  );
  const actualConducted = conductedCount !== undefined ? conductedCount : stats.totalConducted;
  const adjustedTotal = Math.max(totalPossible, Math.max(0, Math.round(actualConducted)));
  return {
    totalPossible: adjustedTotal,
    remainingScheduled: Math.max(0, adjustedTotal - Math.max(0, Math.round(actualConducted))),
  };
}

/**
 * Returns true when a subject represents a standalone Lab / Workshop rather than a theory class.
 * Uses attached schedule slots when available (all slots marked 'Lab'), otherwise falls back
 * to the subject name containing "lab" or "workshop".
 */
export function isLabSubject(subject: Subject, slots: ScheduleSlot[]): boolean {
  const subjectSlots = slots.filter((s) => s.subjectId === subject.id);
  if (subjectSlots.length > 0) {
    return subjectSlots.every((s) => s.sessionType === 'Lab');
  }
  return /\blab\b|\bworkshop\b/i.test(subject.name);
}

/**
 * Generates a Firestore-safe document ID containing only [a-zA-Z0-9_-].
 */
export function slugifySafeId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}
