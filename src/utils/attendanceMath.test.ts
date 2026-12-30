import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAttendanceMetrics,
  computeSubjectAttendance,
  computeOverallAttendance,
  isLabSubject,
  simulateWhatIf,
} from './attendanceMath';
import { DEFAULT_SLOTS, DEFAULT_SUBJECTS } from '../data/seedData';
import { parseScheduleCSV } from './scheduleParser';
import type {
  AttendanceRecord,
  CancellationEvent,
  ScheduleSlot,
  Subject,
} from '../types/domain';

test('calculateAttendanceMetrics returns exact percentage and safe bunk margin at >= 75%', () => {
  const m = calculateAttendanceMetrics(18, 20, 75);
  assert.equal(m.percentage, 90);
  assert.equal(m.status, 'safe');
  assert.equal(m.classesNeeded, 0);
  // Can miss 4 classes: 18/24 = 75.0%, missing 5 gives 18/25 = 72%
  assert.equal(m.safeToMiss, 4);
});

test('calculateAttendanceMetrics handles exact 75% boundary', () => {
  const m = calculateAttendanceMetrics(15, 20, 75);
  assert.equal(m.percentage, 75);
  assert.equal(m.status, 'safe');
  assert.equal(m.safeToMiss, 0);
  assert.equal(m.classesNeeded, 0);
});

test('calculateAttendanceMetrics computes recovery classes needed below 75%', () => {
  const m = calculateAttendanceMetrics(6, 10, 75);
  assert.equal(m.percentage, 60);
  assert.equal(m.status, 'critical');
  assert.equal(m.safeToMiss, 0);
  // Need 6 consecutive classes: (6+6)/(10+6) = 12/16 = 75%
  assert.equal(m.classesNeeded, 6);
});

test('calculateAttendanceMetrics handles warning zone (70% - 74.9%)', () => {
  const m = calculateAttendanceMetrics(14, 19, 75);
  assert.equal(m.status, 'warning');
  // (14 + 1) / (19 + 1) = 15 / 20 = 75.0%
  assert.equal(m.classesNeeded, 1);
});

test('calculateAttendanceMetrics handles zero conducted classes gracefully', () => {
  const m = calculateAttendanceMetrics(0, 0, 75);
  assert.equal(m.percentage, 100);
  assert.equal(m.status, 'no-classes');
  assert.equal(m.safeToMiss, 0);
  assert.equal(m.classesNeeded, 0);
});

test('mass bunk cancellation reduces total conducted classes and preserves percentage', () => {
  const subject: Subject = {
    id: 'sub-ch102',
    code: 'CH102',
    name: 'Material & Energy Balance',
    faculty: 'Dr. Sharma',
    credits: 4,
    colorKey: 'blue',
    createdBy: 'cr',
  };

  // Mondays in Jan 2026: 2026-01-05, 2026-01-12, 2026-01-19, 2026-01-26 (4 classes)
  const slots: ScheduleSlot[] = [
    {
      id: 'slot-mon-10',
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      subjectId: 'sub-ch102',
      room: 'CH-101',
      sessionType: 'Lecture',
      createdBy: 'cr',
    },
  ];

  // Student attended 3, missed 1 (the 4th class on 2026-01-26)
  const records: AttendanceRecord[] = [
    { id: '2026-01-05_slot-mon-10', userId: 'u1', date: '2026-01-05', slotId: 'slot-mon-10', subjectId: 'sub-ch102', status: 'present', updatedAtMs: 1 },
    { id: '2026-01-12_slot-mon-10', userId: 'u1', date: '2026-01-12', slotId: 'slot-mon-10', subjectId: 'sub-ch102', status: 'present', updatedAtMs: 1 },
    { id: '2026-01-19_slot-mon-10', userId: 'u1', date: '2026-01-19', slotId: 'slot-mon-10', subjectId: 'sub-ch102', status: 'present', updatedAtMs: 1 },
    { id: '2026-01-26_slot-mon-10', userId: 'u1', date: '2026-01-26', slotId: 'slot-mon-10', subjectId: 'sub-ch102', status: 'absent', updatedAtMs: 1 },
  ];

  // Without mass bunk: 3 / 4 = 75%
  const withoutBunk = computeSubjectAttendance(
    subject,
    slots,
    records,
    [],
    '2026-01-01',
    '2026-01-31',
    75
  );
  assert.equal(withoutBunk.scheduledBeforeCancel, 4);
  assert.equal(withoutBunk.cancelledCount, 0);
  assert.equal(withoutBunk.totalConducted, 4);
  assert.equal(withoutBunk.percentage, 75);

  // With mass bunk on 2026-01-26: cancelled class is NOT counted -> 3 / 3 = 100%!
  const cancellations: CancellationEvent[] = [
    {
      id: 'c1',
      date: '2026-01-26',
      scope: 'slot',
      slotId: 'slot-mon-10',
      subjectId: 'sub-ch102',
      reason: 'Mass Bunk',
      note: 'Unanimous mass bunk',
      createdBy: 'cr',
      createdByName: 'CR',
      createdAtMs: 1,
    },
  ];
  const withBunk = computeSubjectAttendance(
    subject,
    slots,
    records,
    cancellations,
    '2026-01-01',
    '2026-01-31',
    75
  );
  assert.equal(withBunk.scheduledBeforeCancel, 4);
  assert.equal(withBunk.cancelledCount, 1);
  assert.equal(withBunk.totalConducted, 3);
  assert.equal(withBunk.present, 3);
  assert.equal(withBunk.percentage, 100);
});

test('full-day mass bunk cancels all classes scheduled on that date', () => {
  const subject: Subject = {
    id: 'sub-ma102',
    code: 'MA102',
    name: 'Maths II',
    faculty: 'Dr. Verma',
    credits: 4,
    colorKey: 'teal',
    createdBy: 'cr',
  };
  const slots: ScheduleSlot[] = [
    { id: 's1', dayOfWeek: 1, startTime: '09:00', endTime: '10:00', subjectId: 'sub-ma102', room: 'LH-204', sessionType: 'Lecture', createdBy: 'cr' },
  ];
  const cancellations: CancellationEvent[] = [
    { id: 'c-day', date: '2026-01-05', scope: 'day', slotId: '', subjectId: '', reason: 'Mass Bunk', note: 'Whole day cancelled', createdBy: 'cr', createdByName: 'CR', createdAtMs: 1 },
  ];
  const stats = computeSubjectAttendance(subject, slots, [], cancellations, '2026-01-05', '2026-01-05', 75);
  assert.equal(stats.scheduledBeforeCancel, 1);
  assert.equal(stats.cancelledCount, 1);
  assert.equal(stats.unmarkedCount, 0);
  assert.equal(stats.totalConducted, 0);
});

test('simulateWhatIf projects future attendance accurately', () => {
  const sim = simulateWhatIf(12, 16, 0, 2, 75);
  // 12/18 = 66.7%
  assert.equal(sim.present, 12);
  assert.equal(sim.total, 18);
  assert.equal(sim.percentage, 66.7);
  assert.equal(sim.status, 'critical');
  assert.equal(sim.classesNeeded, 6);
});

test('computeOverallAttendance sums totals across subjects accurately', () => {
  const s1 = { present: 10, absent: 2, totalConducted: 12, cancelledCount: 1, medicalLeaveCount: 1, extraClassCount: 0, scheduledBeforeCancel: 14, unmarkedCount: 0, percentage: 83.3, status: 'safe' as const, safeToMiss: 1, classesNeeded: 0 };
  const s2 = { present: 5, absent: 3, totalConducted: 8, cancelledCount: 0, medicalLeaveCount: 0, extraClassCount: 1, scheduledBeforeCancel: 9, unmarkedCount: 1, percentage: 62.5, status: 'critical' as const, safeToMiss: 0, classesNeeded: 4 };
  const overall = computeOverallAttendance([s1, s2], 75);
  assert.equal(overall.present, 15);
  assert.equal(overall.totalConducted, 20);
  assert.equal(overall.cancelledCount, 1);
  assert.equal(overall.medicalLeaveCount, 1);
  assert.equal(overall.extraClassCount, 1);
  assert.equal(overall.percentage, 75);
  assert.equal(overall.status, 'safe');
});

test('medical leave excludes excused session from denominator and extra class adds to conducted count', () => {
  const subject: Subject = {
    id: 'sub-ch102',
    code: 'CH102',
    name: 'Material & Energy Balance',
    faculty: 'Dr. Sharma',
    credits: 4,
    colorKey: 'blue',
    createdBy: 'cr',
  };
  const slots: ScheduleSlot[] = [
    { id: 's1', dayOfWeek: 1, startTime: '10:00', endTime: '11:00', subjectId: 'sub-ch102', room: 'CH-101', sessionType: 'Lecture', createdBy: 'cr' },
  ];
  const extras = [
    {
      id: 'ex-1',
      date: '2027-01-09',
      startTime: '11:00',
      endTime: '12:00',
      subjectId: 'sub-ch102',
      room: 'CH-101',
      sessionType: 'Lecture' as const,
      note: 'Makeup session',
      createdBy: 'cr',
      createdByName: 'CR',
      createdAtMs: 1,
    },
  ];
  const records: AttendanceRecord[] = [
    { id: '2027-01-04_s1', userId: 'u1', date: '2027-01-04', slotId: 's1', subjectId: 'sub-ch102', status: 'present', updatedAtMs: 1 },
    { id: '2027-01-11_s1', userId: 'u1', date: '2027-01-11', slotId: 's1', subjectId: 'sub-ch102', status: 'medical', updatedAtMs: 1 },
    { id: '2027-01-09_ex-1', userId: 'u1', date: '2027-01-09', slotId: 'ex-1', subjectId: 'sub-ch102', status: 'present', updatedAtMs: 1 },
  ];
  const stats = computeSubjectAttendance(
    subject,
    slots,
    records,
    [],
    '2027-01-04',
    '2027-01-12',
    75,
    null,
    extras
  );
  assert.equal(stats.extraClassCount, 1);
  assert.equal(stats.medicalLeaveCount, 1);
  assert.equal(stats.present, 2);
  assert.equal(stats.totalConducted, 2); // medical leave excluded from denominator!
  assert.equal(stats.percentage, 100);
});

test('parseScheduleCSV validates headers, times, and deduplicates subjects', () => {
  const csv = [
    'day,start_time,end_time,subject_code,subject_name,room,type,faculty,credits',
    'Mon,09:00,10:00,MA102,Engineering Maths II,LH-204,Lecture,Dr. Verma,4',
    'Wed,9:00,10:00,MA102,Engineering Maths II,LH-204,Tutorial,Dr. Verma,4',
    'InvalidDay,10:00,11:00,CH102,MEB,CH-101,Lecture,Dr. Sharma,4',
  ].join('\n');

  const res = parseScheduleCSV(csv);
  assert.equal(res.subjects.length, 1);
  assert.equal(res.slots.length, 2);
  assert.equal(res.slots[1].startTime, '09:00');
  assert.equal(res.slots[1].sessionType, 'Tutorial');
  assert.equal(res.errors.length, 1);
});

test('buildCalendarHolidayCancellations expands 2027 gazetted holidays and prefers specific single-day holiday names', async () => {
  const { buildCalendarHolidayCancellations, computeProjectedSemesterTotal } = await import('./attendanceMath');
  const { NITRR_SPRING_2027_EVENTS } = await import('../data/academicCalendar2027');

  const auto = buildCalendarHolidayCancellations(NITRR_SPRING_2027_EVENTS, []);
  const byDate = new Map(auto.map((c) => [c.date, c]));

  assert.equal(byDate.get('2027-01-26')?.note, 'Republic Day');
  assert.equal(byDate.get('2027-03-10')?.note, 'Id-ul-Fitr'); // overrides multi-day midsem label
  assert.equal(byDate.get('2027-03-23')?.note, 'Holi'); // overrides multi-day Holi Break label
  assert.equal(byDate.get('2027-03-26')?.note, 'Good Friday');
  assert.equal(byDate.get('2027-04-15')?.note, 'Ram Navmi');
  assert.equal(byDate.get('2027-04-19')?.note, 'Mahavir Jayanti');
  assert.equal(byDate.get('2027-03-09')?.note, 'Midsemester Theory Exams');
  assert.equal(byDate.get('2027-08-15')?.reason, 'Institute Holiday');
  assert.equal(byDate.get('2027-10-29')?.note, 'Diwali (Deepawali)');
  assert.equal(byDate.get('2027-12-25')?.note, 'Christmas Day');

  // Verify medical leave reduces projected totalPossible & remainingScheduled
  const subject: Subject = {
    id: 'sub-ee101',
    code: 'EE101',
    name: 'Basic Electrical Engineering',
    faculty: 'Prof. Rao',
    credits: 4,
    colorKey: 'blue',
    createdBy: 'cr',
  };
  const slots: ScheduleSlot[] = [
    { id: 's-tue', dayOfWeek: 2, startTime: '09:00', endTime: '10:00', subjectId: 'sub-ee101', room: 'LH-105', sessionType: 'Lecture', createdBy: 'cr' },
  ];
  // Tuesdays Jan 5, 12, 19, 26 (Jan 26 is Republic Day => 3 conducted possibilities)
  const projNoMed = computeProjectedSemesterTotal(subject, slots, auto, '2027-01-04', '2027-01-31', [], 0, 1, 0);
  const projWithMed = computeProjectedSemesterTotal(subject, slots, auto, '2027-01-04', '2027-01-31', [], 0, 1, 1);
  assert.equal(projNoMed.totalPossible, 3);
  assert.equal(projWithMed.totalPossible, 2);
  assert.equal(projWithMed.remainingScheduled, 1);
});

test('isLabSubject distinguishes theory classes from standalone once-a-week labs', () => {
  const chemClass = DEFAULT_SUBJECTS.find((s) => s.id === 'sub-ch101');
  const chemLab = DEFAULT_SUBJECTS.find((s) => s.id === 'sub-ch101-lab');
  assert.ok(chemClass && chemLab);
  assert.equal(isLabSubject(chemClass, DEFAULT_SLOTS), false);
  assert.equal(isLabSubject(chemLab, DEFAULT_SLOTS), true);

  // Every lab subject in default seed runs once a week and has no lecture slots mixed in
  const labSubjects = DEFAULT_SUBJECTS.filter((s) => isLabSubject(s, DEFAULT_SLOTS));
  const theorySubjects = DEFAULT_SUBJECTS.filter((s) => !isLabSubject(s, DEFAULT_SLOTS));
  assert.equal(theorySubjects.length, 5);
  assert.equal(labSubjects.length, 7);
  for (const lab of labSubjects) {
    const labSlots = DEFAULT_SLOTS.filter((slot) => slot.subjectId === lab.id);
    assert.equal(labSlots.length, 1, `${lab.name} should meet once a week`);
    assert.equal(labSlots[0].sessionType, 'Lab');
  }

  // Fallback by name when a newly created subject has no slots yet
  assert.equal(
    isLabSubject(
      { id: 'tmp-1', code: 'CS101P', name: 'Data Structures Lab', faculty: '', credits: 1, colorKey: 'teal', createdBy: 'cr' },
      []
    ),
    true
  );
  assert.equal(
    isLabSubject(
      { id: 'tmp-2', code: 'CS101', name: 'Data Structures', faculty: '', credits: 3, colorKey: 'teal', createdBy: 'cr' },
      []
    ),
    false
  );
});
