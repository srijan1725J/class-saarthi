import type { CalendarEvent, Poll, PollVote } from '../types/domain';
import { parseDateISO } from './attendanceMath';

export interface DueAlert {
  event: CalendarEvent;
  daysUntil: number;
  isOngoing: boolean;
  label: string;
  severity: 'urgent' | 'soon' | 'info';
}

/**
 * Formats seconds into MM:SS for the Pomodoro timer display.
 */
export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes day difference from reference date to target date (target - ref).
 */
export function diffDaysISO(refDateStr: string, targetDateStr: string): number {
  const a = parseDateISO(refDateStr).getTime();
  const b = parseDateISO(targetDateStr).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Builds personal countdown reminder announcements for upcoming/ongoing exams
 * and assignment submission deadlines within `windowDays`.
 */
export function computeUpcomingDueAlerts(
  events: CalendarEvent[],
  todayStr: string,
  windowDays = 14
): DueAlert[] {
  const alerts: DueAlert[] = [];

  for (const ev of events) {
    if (ev.kind !== 'exam' && ev.kind !== 'assignment' && ev.kind !== 'academic') {
      continue;
    }
    const end = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
    const daysToStart = diffDaysISO(todayStr, ev.startDate);
    const daysToEnd = diffDaysISO(todayStr, end);

    if (daysToEnd < 0) continue; // Already passed

    const isOngoing = daysToStart <= 0 && daysToEnd >= 0;

    if (!isOngoing && daysToStart > windowDays) continue;

    let label: string;
    let severity: DueAlert['severity'];

    if (ev.kind === 'assignment') {
      if (daysToStart === 0) {
        label = 'Due today — please submit before deadline';
        severity = 'urgent';
      } else if (daysToStart === 1) {
        label = 'Due tomorrow — please submit soon';
        severity = 'urgent';
      } else if (daysToStart <= 4) {
        label = `Due in ${daysToStart} days — start wrapping up`;
        severity = 'soon';
      } else {
        label = `Due in ${daysToStart} days`;
        severity = 'info';
      }
    } else if (ev.kind === 'exam') {
      if (isOngoing) {
        label =
          daysToEnd === 0
            ? 'Final day of exam window'
            : `Ongoing exam window (${daysToEnd}d left)`;
        severity = 'urgent';
      } else if (daysToStart === 1) {
        label = 'Starts tomorrow — stay calm and review notes';
        severity = 'urgent';
      } else if (daysToStart <= 7) {
        label = `Starts in ${daysToStart} days`;
        severity = 'soon';
      } else {
        label = `Starts in ${daysToStart} days`;
        severity = 'info';
      }
    } else {
      if (daysToStart === 0) {
        label = 'Happening today';
        severity = 'soon';
      } else if (daysToStart <= 3) {
        label = `In ${daysToStart} day${daysToStart === 1 ? '' : 's'}`;
        severity = 'info';
      } else {
        label = `In ${daysToStart} days`;
        severity = 'info';
      }
    }

    alerts.push({
      event: ev,
      daysUntil: isOngoing ? 0 : daysToStart,
      isOngoing,
      label,
      severity,
    });
  }

  return alerts.sort((a, b) => {
    const sevRank = { urgent: 0, soon: 1, info: 2 };
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return sevRank[a.severity] - sevRank[b.severity];
  });
}

/**
 * Tallies votes per option for single-choice or multi-choice polls.
 */
export function tallyPollVotes(
  poll: Poll,
  votes: PollVote[]
): {
  counts: number[];
  percentages: number[];
  totalVoters: number;
  totalSelections: number;
} {
  const counts = poll.options.map(() => 0);
  const relevantVotes = votes.filter((v) => v.pollId === poll.id);
  let totalSelections = 0;

  for (const vote of relevantVotes) {
    const uniqueValid = Array.from(new Set(vote.selectedIndexes)).filter(
      (idx) => Number.isInteger(idx) && idx >= 0 && idx < poll.options.length
    );
    const applied = poll.allowMultiple ? uniqueValid : uniqueValid.slice(0, 1);
    for (const idx of applied) {
      counts[idx] += 1;
      totalSelections += 1;
    }
  }

  const denominator = relevantVotes.length;
  const percentages = counts.map((c) =>
    denominator === 0 ? 0 : Math.round((c / denominator) * 100)
  );

  return {
    counts,
    percentages,
    totalVoters: denominator,
    totalSelections,
  };
}

/**
 * Validates resource URLs to prevent javascript:/data: XSS injection while permitting
 * https://, http://, and local workspace asset links under /assets/.
 */
export function isSafeResourceUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Generates YYYY-MM-DD cells for a calendar month grid starting on Monday.
 */
export function buildMonthGrid(year: number, monthIndex: number): Array<{
  dateStr: string;
  dayNum: number;
  inCurrentMonth: boolean;
}> {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startDow = (firstOfMonth.getDay() + 6) % 7; // 0=Mon..6=Sun
  const startCell = new Date(year, monthIndex, 1 - startDow);

  const cells: Array<{ dateStr: string; dayNum: number; inCurrentMonth: boolean }> = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(startCell.getFullYear(), startCell.getMonth(), startCell.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    cells.push({
      dateStr: `${y}-${m}-${day}`,
      dayNum: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex,
    });
  }
  return cells;
}

// -------- Vault Preview & Thumbnail Helpers --------

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (match) return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

export interface ResourcePreviewInfo {
  kind: 'youtube' | 'pdf' | 'image' | 'none';
  embedUrl?: string;
  thumbnailUrl?: string;
  videoId?: string;
}

export function getResourcePreviewInfo(rawUrl: string): ResourcePreviewInfo {
  if (!isSafeResourceUrl(rawUrl)) return { kind: 'none' };
  const trimmed = rawUrl.trim();

  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      kind: 'youtube',
      videoId: ytId,
      embedUrl: `https://www.youtube.com/embed/${ytId}`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
    };
  }

  // Google Drive shared file link -> /preview embed
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return {
      kind: 'pdf',
      embedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
    };
  }

  const lowerPath = trimmed.split('?')[0].split('#')[0].toLowerCase();
  if (lowerPath.endsWith('.pdf')) {
    return { kind: 'pdf', embedUrl: trimmed };
  }
  if (/\.(png|jpe?g|webp|gif)$/.test(lowerPath)) {
    return { kind: 'image', embedUrl: trimmed, thumbnailUrl: trimmed };
  }

  return { kind: 'none' };
}

/**
 * Resolves a safe download URL and suggested filename for vault resources
 * (converts Google Drive viewer links to direct download endpoints).
 */
export function getResourceDownloadInfo(
  rawUrl: string,
  title: string
): { url: string; filename: string; canUseDownloadAttr: boolean } | null {
  if (!isSafeResourceUrl(rawUrl)) return null;
  const trimmed = rawUrl.trim();
  const safeSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'document';

  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return {
      url: `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`,
      filename: `${safeSlug}.pdf`,
      canUseDownloadAttr: false,
    };
  }

  const lowerPath = trimmed.split('?')[0].split('#')[0].toLowerCase();
  const extMatch = lowerPath.match(/\.(pdf|png|jpe?g|webp|gif)$/);
  const ext = extMatch ? extMatch[1].replace('jpeg', 'jpg') : 'pdf';
  const urlFile = lowerPath.split('/').pop() || '';
  const hasRealFile = /\.[a-z0-9]{2,5}$/i.test(urlFile);

  return {
    url: trimmed,
    filename: hasRealFile ? urlFile : `${safeSlug}.${ext}`,
    canUseDownloadAttr: trimmed.startsWith('/assets/'),
  };
}

// -------- Mass Bunk Poll Auto-Cancel Evaluation --------

export function evaluateMassBunkPoll(
  poll: Poll,
  votes: PollVote[]
): {
  canApply: boolean;
  shouldCancel: boolean;
  yesVotes: number;
  nextHighest: number;
  totalVoters: number;
} {
  const tally = tallyPollVotes(poll, votes);
  const yesVotes = tally.counts[0] ?? 0;
  const otherCounts = tally.counts.slice(1);
  const nextHighest = otherCounts.length > 0 ? Math.max(...otherCounts) : 0;
  const hasTarget = Boolean(poll.linkedMassBunk?.subjectId && poll.linkedMassBunk?.date);
  const alreadyApplied = Boolean(poll.appliedCancellationId);
  const shouldCancel = yesVotes > 0 && yesVotes > nextHighest;
  return {
    canApply: hasTarget && !alreadyApplied && shouldCancel,
    shouldCancel,
    yesVotes,
    nextHighest,
    totalVoters: tally.totalVoters,
  };
}

// -------- NIT Raipur 10-Point SGPA & Target Solver --------

export const NITRR_GRADE_POINTS: Record<string, number> = {
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
  P: 4,
  F: 0,
};

export function calculateSgpa(
  entries: Array<{ credits: number; gradePoint: number | null }>
): {
  sgpa: number;
  completedCredits: number;
  totalCredits: number;
  remainingCredits: number;
} {
  let totalCredits = 0;
  let completedCredits = 0;
  let weightedPoints = 0;

  for (const e of entries) {
    const cr = Math.max(0, Number(e.credits) || 0);
    totalCredits += cr;
    if (e.gradePoint !== null && Number.isFinite(e.gradePoint)) {
      completedCredits += cr;
      weightedPoints += cr * e.gradePoint;
    }
  }

  const sgpa =
    completedCredits > 0 ? Math.round((weightedPoints / completedCredits) * 100) / 100 : 0;

  return {
    sgpa,
    completedCredits,
    totalCredits,
    remainingCredits: Math.max(0, totalCredits - completedCredits),
  };
}

export function solveTargetGradePoint(
  entries: Array<{ credits: number; gradePoint: number | null }>,
  targetSgpa: number
): {
  requiredAvg: number;
  achievable: boolean;
  maxPossible: number;
} {
  const { sgpa, completedCredits, totalCredits, remainingCredits } = calculateSgpa(entries);
  if (totalCredits === 0) {
    return { requiredAvg: 0, achievable: true, maxPossible: 10 };
  }

  const earnedPoints = sgpa * completedCredits;
  if (remainingCredits === 0) {
    return {
      requiredAvg: 0,
      achievable: sgpa + 1e-9 >= targetSgpa,
      maxPossible: sgpa,
    };
  }

  const neededPoints = targetSgpa * totalCredits - earnedPoints;
  const requiredAvg = Math.round((neededPoints / remainingCredits) * 100) / 100;
  const maxPossible =
    Math.round(((earnedPoints + remainingCredits * 10) / totalCredits) * 100) / 100;

  return {
    requiredAvg: Math.max(0, requiredAvg),
    achievable: requiredAvg <= 10 + 1e-9,
    maxPossible,
  };
}

// -------- Weekly Study Hours Aggregator --------

export function aggregateWeeklyStudyHours(
  logs: Array<{ subjectId: string; minutes: number; date: string }>,
  todayStr: string
): {
  totalMinutes: number;
  bySubject: Array<{ subjectId: string; minutes: number }>;
  byDay: Array<{ date: string; minutes: number }>;
} {
  const dayTotals = new Map<string, number>();
  const ref = parseDateISO(todayStr);
  const days: string[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(ref);
    d.setDate(ref.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    days.push(iso);
    dayTotals.set(iso, 0);
  }

  const subTotals = new Map<string, number>();
  let totalMinutes = 0;

  for (const log of logs) {
    if (!dayTotals.has(log.date)) continue;
    const mins = Math.max(0, Math.round(log.minutes));
    totalMinutes += mins;
    dayTotals.set(log.date, (dayTotals.get(log.date) ?? 0) + mins);
    subTotals.set(log.subjectId, (subTotals.get(log.subjectId) ?? 0) + mins);
  }

  const bySubject = Array.from(subTotals.entries())
    .map(([subjectId, minutes]) => ({ subjectId, minutes }))
    .sort((a, b) => b.minutes - a.minutes);

  const byDay = days.map((date) => ({
    date,
    minutes: dayTotals.get(date) ?? 0,
  }));

  return { totalMinutes, bySubject, byDay };
}
