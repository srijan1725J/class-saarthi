import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateWeeklyStudyHours,
  buildMonthGrid,
  calculateSgpa,
  computeUpcomingDueAlerts,
  diffDaysISO,
  evaluateMassBunkPoll,
  extractYouTubeVideoId,
  formatTimerSeconds,
  getResourceDownloadInfo,
  getResourcePreviewInfo,
  isSafeResourceUrl,
  solveTargetGradePoint,
  tallyPollVotes,
} from './studentTools';
import type { CalendarEvent, Poll, PollVote } from '../types/domain';

test('formatTimerSeconds formats minutes and seconds cleanly', () => {
  assert.equal(formatTimerSeconds(1500), '25:00');
  assert.equal(formatTimerSeconds(65), '01:05');
  assert.equal(formatTimerSeconds(0), '00:00');
  assert.equal(formatTimerSeconds(-5), '00:00');
});

test('diffDaysISO computes positive and negative day deltas accurately', () => {
  assert.equal(diffDaysISO('2027-03-09', '2027-03-13'), 4);
  assert.equal(diffDaysISO('2027-03-10', '2027-03-09'), -1);
});

test('computeUpcomingDueAlerts highlights due today, tomorrow, and ongoing exams', () => {
  const events: CalendarEvent[] = [
    {
      id: 'a1',
      title: 'MEB Assignment 3',
      startDate: '2027-03-08',
      endDate: '2027-03-08',
      kind: 'assignment',
      subjectId: 'sub-ch102',
      description: 'Submit at CH-101',
      scope: 'personal',
      ownerId: 'u1',
      createdAtMs: 1,
    },
    {
      id: 'a2',
      title: 'Midsem Theory Exams',
      startDate: '2027-03-09',
      endDate: '2027-03-13',
      kind: 'exam',
      subjectId: '',
      description: 'Spring 2027',
      scope: 'class',
      ownerId: 'system',
      createdAtMs: 1,
    },
    {
      id: 'a3',
      title: 'Old Assignment',
      startDate: '2027-03-01',
      endDate: '2027-03-01',
      kind: 'assignment',
      subjectId: 'sub-ma102',
      description: 'Done',
      scope: 'personal',
      ownerId: 'u1',
      createdAtMs: 1,
    },
  ];

  const alerts = computeUpcomingDueAlerts(events, '2027-03-08', 14);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].event.id, 'a1');
  assert.equal(alerts[0].severity, 'urgent');
  assert.match(alerts[0].label, /Due today/);
  assert.equal(alerts[1].event.id, 'a2');
  assert.match(alerts[1].label, /Starts tomorrow/);
});

test('tallyPollVotes calculates single-choice and multi-choice counts correctly', () => {
  const multiPoll: Poll = {
    id: 'p1',
    question: 'Best revision slot?',
    options: ['Sat Morning', 'Sat Evening', 'Sun Morning'],
    allowMultiple: true,
    closed: false,
    authorId: 'u1',
    authorName: 'CR',
    createdAtMs: 1,
  };
  const votes: PollVote[] = [
    { pollId: 'p1', userId: 'u1', selectedIndexes: [0, 2], updatedAtMs: 1 },
    { pollId: 'p1', userId: 'u2', selectedIndexes: [2, 2], updatedAtMs: 1 },
  ];
  const tally = tallyPollVotes(multiPoll, votes);
  assert.equal(tally.totalVoters, 2);
  assert.deepEqual(tally.counts, [1, 0, 2]);
  assert.deepEqual(tally.percentages, [50, 0, 100]);

  const singlePoll: Poll = { ...multiPoll, id: 'p2', allowMultiple: false };
  const singleVotes: PollVote[] = [
    { pollId: 'p2', userId: 'u1', selectedIndexes: [1, 2], updatedAtMs: 1 },
  ];
  const singleTally = tallyPollVotes(singlePoll, singleVotes);
  assert.deepEqual(singleTally.counts, [0, 1, 0]);
});

test('isSafeResourceUrl permits https, http, and local /assets/ and rejects javascript:', () => {
  assert.equal(isSafeResourceUrl('https://drive.google.com/file/d/123'), true);
  assert.equal(isSafeResourceUrl('http://nitrr.ac.in/syllabus'), true);
  assert.equal(isSafeResourceUrl('/assets/aistudio/UG_SPRING_2027_3fac9cfd.pdf'), true);
  assert.equal(isSafeResourceUrl('javascript:alert(1)'), false);
  assert.equal(isSafeResourceUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('buildMonthGrid returns 42 calendar cells starting on Monday', () => {
  const cells = buildMonthGrid(2027, 2); // March 2027 starts on Monday!
  assert.equal(cells.length, 42);
  assert.equal(cells[0].dateStr, '2027-03-01');
  assert.equal(cells[0].inCurrentMonth, true);
  assert.equal(cells[31].inCurrentMonth, false);
});

test('extractYouTubeVideoId and getResourcePreviewInfo detect videos, PDFs, drive links, and images', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=RF778F-D6p8'), 'RF778F-D6p8');
  assert.equal(extractYouTubeVideoId('https://youtu.be/sBNsM2-fkTw'), 'sBNsM2-fkTw');
  assert.equal(getResourcePreviewInfo('https://www.youtube.com/watch?v=RF778F-D6p8').kind, 'youtube');
  assert.equal(
    getResourcePreviewInfo('/assets/aistudio/UG_SPRING_2027_3fac9cfd.pdf').kind,
    'pdf'
  );
  assert.equal(
    getResourcePreviewInfo('https://drive.google.com/file/d/abc123XYZ/view?usp=sharing').embedUrl,
    'https://drive.google.com/file/d/abc123XYZ/preview'
  );
  assert.equal(getResourcePreviewInfo('https://example.com/diagram.png').kind, 'image');
  assert.equal(getResourcePreviewInfo('javascript:alert(1)').kind, 'none');
});

test('evaluateMassBunkPoll approves auto-cancel only when Yes option strictly leads', () => {
  const poll: Poll = {
    id: 'mb-1',
    question: 'Mass bunk CH102?',
    options: ['Yes — cancel class', 'No'],
    allowMultiple: false,
    closed: false,
    authorId: 'cr',
    authorName: 'CR',
    createdAtMs: 1,
    linkedMassBunk: { subjectId: 'sub-ch102', date: '2027-01-08', slotId: 'slot-1', label: 'CH102 Fri 11:15' },
  };
  const passVotes: PollVote[] = [
    { pollId: 'mb-1', userId: 'u1', selectedIndexes: [0], updatedAtMs: 1 },
    { pollId: 'mb-1', userId: 'u2', selectedIndexes: [0], updatedAtMs: 1 },
    { pollId: 'mb-1', userId: 'u3', selectedIndexes: [1], updatedAtMs: 1 },
  ];
  assert.equal(evaluateMassBunkPoll(poll, passVotes).canApply, true);

  const tieVotes: PollVote[] = [
    { pollId: 'mb-1', userId: 'u1', selectedIndexes: [0], updatedAtMs: 1 },
    { pollId: 'mb-1', userId: 'u2', selectedIndexes: [1], updatedAtMs: 1 },
  ];
  assert.equal(evaluateMassBunkPoll(poll, tieVotes).canApply, false);

  const applied = evaluateMassBunkPoll({ ...poll, appliedCancellationId: 'c1' }, passVotes);
  assert.equal(applied.canApply, false);
});

test('calculateSgpa and solveTargetGradePoint compute exact NIT Raipur 10-point math', () => {
  const entries = [
    { credits: 4, gradePoint: 9 },
    { credits: 4, gradePoint: 8 },
    { credits: 3, gradePoint: null },
  ];
  const calc = calculateSgpa(entries);
  assert.equal(calc.sgpa, 8.5);
  assert.equal(calc.completedCredits, 8);
  assert.equal(calc.remainingCredits, 3);

  const solver = solveTargetGradePoint(entries, 8.8);
  assert.equal(solver.achievable, true);
  assert.equal(solver.requiredAvg, 9.6);
});

test('aggregateWeeklyStudyHours sums past 7 days and sorts by subject', () => {
  const agg = aggregateWeeklyStudyHours(
    [
      { subjectId: 'sub-ch102', minutes: 50, date: '2026-12-19' },
      { subjectId: 'sub-ma102', minutes: 75, date: '2026-12-17' },
      { subjectId: 'sub-ch102', minutes: 25, date: '2026-12-15' },
      { subjectId: 'sub-ph102', minutes: 100, date: '2026-11-01' }, // outside 7d window
    ],
    '2026-12-19'
  );
  assert.equal(agg.totalMinutes, 150);
  assert.equal(agg.bySubject[0].subjectId, 'sub-ch102');
  assert.equal(agg.bySubject[0].minutes, 75);
  assert.equal(agg.byDay.length, 7);
});

test('getResourceDownloadInfo resolves direct PDFs, Drive downloads, and rejects unsafe URLs', () => {
  const local = getResourceDownloadInfo('/assets/aistudio/UG_SPRING_2027_3fac9cfd.pdf', 'Academic Calendar');
  assert.ok(local);
  assert.equal(local.url, '/assets/aistudio/UG_SPRING_2027_3fac9cfd.pdf');
  assert.equal(local.canUseDownloadAttr, true);

  const drive = getResourceDownloadInfo('https://drive.google.com/file/d/xyz987ABC/view?usp=sharing', 'CH102 Unit 1');
  assert.ok(drive);
  assert.equal(drive.url, 'https://drive.google.com/uc?export=download&id=xyz987ABC');
  assert.equal(drive.filename, 'ch102-unit-1.pdf');
  assert.equal(drive.canUseDownloadAttr, false);

  assert.equal(getResourceDownloadInfo('javascript:alert(1)', 'Bad'), null);
});

