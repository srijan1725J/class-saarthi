import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pin,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Announcement,
  AnnouncementCategory,
  AnnouncementPriority,
  AttendanceStats,
  AttendanceStatus,
  CalendarEvent,
  ChecklistTask,
  ClassConfig,
  DailySessionOccurrence,
  NavTab,
  PomodoroMode,
  Subject,
  TaskPriority,
  UserRole,
} from '../types/domain';
import type { DueAlert } from '../utils/studentTools';
import { FocusPanel } from './FocusPanel';
import {
  FULL_DAY_NAMES,
  formatDateISO,
  getScheduleDayOfWeek,
  parseDateISO,
} from '../utils/attendanceMath';
import {
  formatFriendlyDate,
  getFirstName,
  getTimeGreeting,
} from '../utils/friendlyFormat';
import type { StudySceneId } from './AmbientBackdrop';
import { SunriseCanvas } from './SunriseCanvas';
import {
  playDone,
  playFull,
  playTap,
  playUndo,
  spawnSparks,
  triggerHeroRipple,
} from '../utils/focusFeedback';

interface OverviewViewProps {
  config: ClassConfig;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  overallStats: AttendanceStats;
  subjectRows: Array<{ subject: Subject; stats: AttendanceStats }>;
  dailyOccurrences: DailySessionOccurrence[];
  todayOccurrences?: DailySessionOccurrence[];
  calendarEvents?: CalendarEvent[];
  announcements: Announcement[];
  dueAlerts: DueAlert[];
  openTaskCount: number;
  canManageClassWide: boolean;
  subjects: Subject[];
  sceneId: StudySceneId;
  onChangeScene: (sceneId: StudySceneId) => void;
  showParticles: boolean;
  onToggleParticles: () => void;
  userName?: string;
  pomoMode: PomodoroMode;
  pomoSecondsLeft: number;
  pomoTotalSeconds: number;
  pomoRunning: boolean;
  pomoSound: boolean;
  pomoCompleted: number;
  pomoSubjectId: string;
  pomoCustomMinutes: Record<PomodoroMode, number>;
  onSelectPomoMode: (mode: PomodoroMode) => void;
  onTogglePomoRun: () => void;
  onResetPomo: () => void;
  onTogglePomoSound: () => void;
  onChangeFocusSubject: (subjectId: string) => void;
  onChangePomoCustomMinutes: (mode: PomodoroMode, mins: number) => void;
  tasks: ChecklistTask[];
  onAddTask: (task: {
    title: string;
    subjectId: string;
    dueDate: string;
    scheduledTime?: string;
    endTime?: string;
    priority: TaskPriority;
  }) => Promise<void> | void;
  onToggleTask: (task: ChecklistTask) => Promise<void> | void;
  onDeleteTask?: (taskId: string) => Promise<void> | void;
  onOpenMonthView?: () => void;
  onOpenTimelineView?: () => void;
  todayStr: string;
  onMarkAttendance: (
    date: string,
    slotId: string,
    subjectId: string,
    status: AttendanceStatus | null
  ) => void;
  onMarkAttendanceBatch?: (
    items: Array<{
      date: string;
      slotId: string;
      subjectId: string;
      status: AttendanceStatus;
    }>,
    toastLabel?: string
  ) => Promise<void> | void;
  onOpenMassBunk: (date: string, slotId?: string) => void;
  onRestoreCancellation: (cancelId: string) => void;
  onNavigate: (tab: NavTab) => void;
  currentRole?: UserRole;
  onCreateAnnouncement?: (ann: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    category: AnnouncementCategory;
    pinned: boolean;
  }) => Promise<void> | void;
  onTogglePinAnnouncement?: (id: string, pinned: boolean) => void;
  onDeleteAnnouncement?: (id: string) => void;
}

const ANN_CATEGORIES: AnnouncementCategory[] = [
  'General',
  'Mass Bunk',
  'Schedule',
  'Exam',
  'Assignment',
];

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatClock12(date: Date): { time: string; period: string } {
  const h24 = date.getHours();
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  const mins = String(date.getMinutes()).padStart(2, '0');
  return { time: `${h12}:${mins}`, period };
}

function formatRelativeTime(ms: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatCountdownMinutes(mins: number): string {
  if (mins <= 0) return 'now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function formatDayDiffBadge(targetISO: string, endISO: string, todayISO: string): string {
  if (targetISO <= todayISO && endISO >= todayISO) {
    return targetISO === endISO ? 'Today' : 'Ongoing';
  }
  const diff = Math.round(
    (parseDateISO(targetISO).getTime() - parseDateISO(todayISO).getTime()) / 86400_000
  );
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff <= 30) return `In ${diff}d`;
  return formatFriendlyDate(targetISO);
}

function ProgressRing({
  value,
  size = 66,
  stroke = 5,
}: {
  value: number;
  size?: number;
  stroke?: number;
}) {
  const pct = Math.max(0, Math.min(1, value));
  const r = 27;
  const circ = 2 * Math.PI * r;
  return (
    <div className="f-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="var(--rb)"
          strokeWidth={stroke}
        />
        <circle
          className="f-ring-arc"
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="var(--hot)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(pct * circ).toFixed(1)} ${circ.toFixed(1)}`}
          opacity={pct > 0 ? 1 : 0}
          transform="rotate(-90 32 32)"
        />
      </svg>
      <b>
        {Math.round(pct * 100)}
        <small>%</small>
      </b>
    </div>
  );
}

const RISE_VIEWPORT = { once: true, amount: 0.08 } as const;
const RISE_TRANSITION = { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const };

export function OverviewView({
  config,
  selectedDate,
  onChangeDate,
  overallStats,
  subjectRows,
  dailyOccurrences,
  todayOccurrences,
  calendarEvents = [],
  announcements,
  dueAlerts,
  canManageClassWide,
  subjects,
  sceneId,
  onChangeScene,
  showParticles,
  onToggleParticles,
  userName = 'Student',
  pomoMode,
  pomoSecondsLeft,
  pomoTotalSeconds,
  pomoRunning,
  pomoSound,
  pomoCompleted,
  pomoSubjectId,
  pomoCustomMinutes,
  onSelectPomoMode,
  onTogglePomoRun,
  onResetPomo,
  onTogglePomoSound,
  onChangeFocusSubject,
  onChangePomoCustomMinutes,
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onOpenMonthView,
  onOpenTimelineView,
  todayStr,
  onMarkAttendance,
  onMarkAttendanceBatch,
  onOpenMassBunk,
  onRestoreCancellation,
  onNavigate,
  onCreateAnnouncement,
  onTogglePinAnnouncement,
  onDeleteAnnouncement,
}: OverviewViewProps) {
  const [quickTask, setQuickTask] = useState('');
  const [timedTitle, setTimedTitle] = useState('');
  const [timedStart, setTimedStart] = useState('18:00');
  const [timedEnd, setTimedEnd] = useState('19:00');
  const [nowTick, setNowTick] = useState(() => new Date());
  const [annBoardOpen, setAnnBoardOpen] = useState(false);
  const [annComposerOpen, setAnnComposerOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('General');
  const [annPriority, setAnnPriority] = useState<AnnouncementPriority>('normal');
  const [annPinned, setAnnPinned] = useState(false);
  const [annError, setAnnError] = useState('');
  const [annPosting, setAnnPosting] = useState(false);
  const [autoTagging, setAutoTagging] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const firstName = getFirstName(userName);
  const greeting = getTimeGreeting();
  const clock = formatClock12(nowTick);
  const dow = getScheduleDayOfWeek(selectedDate);
  const dayLabel = dow === 0 ? 'Sunday' : FULL_DAY_NAMES[dow];
  const isToday = selectedDate === todayStr;

  const shiftDate = (delta: number) => {
    playTap();
    const d = parseDateISO(selectedDate);
    d.setDate(d.getDate() + delta);
    onChangeDate(formatDateISO(d));
  };

  // Daily progress combines tasks + active classes on the selected day
  const activeClasses = useMemo(
    () => dailyOccurrences.filter((o) => !o.cancellation),
    [dailyOccurrences]
  );
  const markedClasses = activeClasses.filter((o) => o.record !== null).length;
  const completedTasks = tasks.filter((t) => t.completed).length;
  const totalItems = activeClasses.length + tasks.length;
  const doneItems = markedClasses + completedTasks;
  const dayProgress = totalItems > 0 ? doneItems / totalItems : overallStats.percentage / 100;

  // Next up item (prioritizes next unmarked class, then next pending task)
  const nextUnmarkedClass = useMemo(() => {
    const nowMin = nowTick.getHours() * 60 + nowTick.getMinutes();
    const unmarked = activeClasses.filter((o) => !o.record);
    return (
      unmarked.find((o) => timeToMinutes(o.slot.endTime) >= nowMin) ??
      unmarked[0] ??
      null
    );
  }, [activeClasses, nowTick]);

  // Split tasks into TWO clear categories:
  // 1. Timed tasks scheduled for the currently selected day
  // 2. Anytime tasks (normal tasks without a fixed time)
  const timedTasksForDay = useMemo(
    () =>
      tasks
        .filter((t) => Boolean(t.scheduledTime) && (!t.dueDate || t.dueDate === selectedDate))
        .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '')),
    [tasks, selectedDate]
  );

  const anytimeTasks = useMemo(
    () => tasks.filter((t) => !t.scheduledTime),
    [tasks]
  );

  const nextPendingTask = useMemo(
    () =>
      timedTasksForDay.find((t) => !t.completed) ??
      anytimeTasks.find((t) => !t.completed) ??
      null,
    [timedTasksForDay, anytimeTasks]
  );

  // Sunrise headline words for Focus 2027 blur-rise word pop
  const headline =
    totalItems > 0 && doneItems >= totalItems
      ? 'All caught up.'
      : dayProgress >= 0.65
      ? 'Strong momentum.'
      : doneItems > 0
      ? 'Keep it moving.'
      : 'Today is open.';
  const headlineWords = headline.split(' ');

  const heroSubline =
    overallStats.totalConducted > 0
      ? overallStats.status === 'safe'
        ? `${overallStats.percentage.toFixed(0)}% attendance · Safe to miss ${overallStats.safeToMiss} ${overallStats.safeToMiss === 1 ? 'class' : 'classes'}`
        : `Attend next ${overallStats.classesNeeded} ${overallStats.classesNeeded === 1 ? 'class' : 'classes'} to reach ${config.thresholdPercent}%`
      : totalItems > 0
      ? `${doneItems} of ${totalItems} done today`
      : config.semesterName;

  const leadNotice = useMemo(
    () =>
      announcements.find((a) => a.pinned) ??
      announcements.find((a) => a.priority === 'urgent') ??
      announcements[0] ??
      null,
    [announcements]
  );

  const visibleAnnouncements = annBoardOpen ? announcements : announcements.slice(0, 3);
  const nextDue = dueAlerts[0] ?? null;

  // Live Next Class Countdown Strip (always computed from today's live schedule)
  const liveClassStrip = useMemo(() => {
    const source = (todayOccurrences ?? dailyOccurrences)
      .filter((o) => !o.cancellation)
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
    const nowMin = nowTick.getHours() * 60 + nowTick.getMinutes();
    const ongoing = source.find(
      (o) => timeToMinutes(o.slot.startTime) <= nowMin && nowMin < timeToMinutes(o.slot.endTime)
    );
    if (ongoing) {
      const leftMin = Math.max(1, timeToMinutes(ongoing.slot.endTime) - nowMin);
      return {
        mode: 'live' as const,
        occ: ongoing,
        badge: `Live · ${formatCountdownMinutes(leftMin)} left`,
      };
    }
    const upcoming = source.find((o) => timeToMinutes(o.slot.startTime) > nowMin);
    if (upcoming) {
      const waitMin = Math.max(1, timeToMinutes(upcoming.slot.startTime) - nowMin);
      return {
        mode: 'upcoming' as const,
        occ: upcoming,
        badge: `Next in ${formatCountdownMinutes(waitMin)}`,
      };
    }
    return {
      mode: source.length > 0 ? ('done' as const) : ('empty' as const),
      occ: null,
      badge: source.length > 0 ? 'Classes done today' : 'No classes today',
    };
  }, [todayOccurrences, dailyOccurrences, nowTick]);

  // Upcoming Exam & Holiday peek pulled from Timeline events
  const timelinePeekEvents = useMemo(
    () =>
      calendarEvents
        .filter((ev) => {
          const end = ev.endDate || ev.startDate;
          return (ev.kind === 'exam' || ev.kind === 'holiday') && end >= todayStr;
        })
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title))
        .slice(0, 3),
    [calendarEvents, todayStr]
  );

  async function handleQuickTaskSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = quickTask.trim();
    if (!clean) return;
    playTap();
    await onAddTask({
      title: clean,
      subjectId: '',
      dueDate: '',
      priority: 'normal',
    });
    setQuickTask('');
  }

  async function handleTimedTaskSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = timedTitle.trim();
    if (!clean) return;
    playTap();
    await onAddTask({
      title: clean,
      subjectId: '',
      dueDate: selectedDate,
      scheduledTime: timedStart,
      endTime: timedEnd > timedStart ? timedEnd : '',
      priority: 'normal',
    });
    setTimedTitle('');
  }

  function handleTaskTap(task: ChecklistTask, e: MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX || rect.left + 20;
    const cy = e.clientY || rect.top + rect.height / 2;
    const nextDone = !task.completed;

    if (nextDone) {
      const willCompleteAll = doneItems + 1 >= totalItems && totalItems > 0;
      if (willCompleteAll) {
        playFull();
        spawnSparks(cx, cy, true, 1);
      } else {
        playDone(completedTasks);
        spawnSparks(cx, cy, false, Math.min(1, (doneItems + 1) / Math.max(1, totalItems)));
      }
      triggerHeroRipple();
    } else {
      playUndo();
    }
    void onToggleTask(task);
  }

  function handleMarkTap(
    date: string,
    slotId: string,
    subjectId: string,
    nextStatus: AttendanceStatus | null,
    e: MouseEvent<HTMLButtonElement>
  ) {
    if (nextStatus === 'present') {
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = e.clientX || rect.left + rect.width / 2;
      const cy = e.clientY || rect.top + rect.height / 2;
      const willCompleteAll = doneItems + 1 >= totalItems && totalItems > 0;
      if (willCompleteAll) {
        playFull();
        spawnSparks(cx, cy, true, 1);
      } else {
        playDone(markedClasses);
        spawnSparks(cx, cy, false, Math.min(1, (doneItems + 1) / Math.max(1, totalItems)));
      }
      triggerHeroRipple();
    } else if (nextStatus === null) {
      playUndo();
    } else {
      playTap();
    }
    onMarkAttendance(date, slotId, subjectId, nextStatus);
  }

  async function handleAutoTagAnnouncement() {
    if (!annTitle.trim() && !annBody.trim()) {
      setAnnError('Add a title or message first.');
      return;
    }
    setAnnError('');
    setAutoTagging(true);
    try {
      const resp = await fetch('/api/gemini/decide-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'announcement',
          title: annTitle.trim(),
          body: annBody.trim(),
        }),
      });
      const data = (await resp.json()) as {
        category?: string;
        priority?: AnnouncementPriority;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Could not auto-tag.');
      if (data.category && ANN_CATEGORIES.includes(data.category as AnnouncementCategory)) {
        setAnnCategory(data.category as AnnouncementCategory);
      }
      if (data.priority === 'urgent' || data.priority === 'normal') {
        setAnnPriority(data.priority);
      }
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : 'Unable to auto-tag.');
    } finally {
      setAutoTagging(false);
    }
  }

  async function handlePostAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!onCreateAnnouncement) return;
    if (annTitle.trim().length < 2 || annBody.trim().length < 2) {
      setAnnError('Please enter a title and message.');
      return;
    }
    setAnnPosting(true);
    setAnnError('');
    try {
      await onCreateAnnouncement({
        title: annTitle.trim(),
        body: annBody.trim(),
        category: annCategory,
        priority: annPriority,
        pinned: annPinned,
      });
      setAnnTitle('');
      setAnnBody('');
      setAnnPriority('normal');
      setAnnPinned(false);
      setAnnComposerOpen(false);
      playDone(3);
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : 'Unable to post.');
    } finally {
      setAnnPosting(false);
    }
  }

  return (
    <div className="pb-4 flex flex-col lg:flex-row items-start gap-3.5">
      {/* Main Overview Workspace */}
      <div className="flex-1 min-w-0 w-full space-y-2.5 sm:space-y-3">
      {/* Live Next Class Countdown Strip */}
      <section
        aria-label="Live next class countdown"
        className="rounded-[20px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              liveClassStrip.mode === 'live' ? 'animate-pulse' : ''
            }`}
            style={{
              background:
                liveClassStrip.mode === 'live'
                  ? '#4ADE80'
                  : liveClassStrip.mode === 'upcoming'
                  ? 'var(--sun)'
                  : 'var(--mute)',
            }}
            aria-hidden="true"
          />
          <span
            className="text-[11px] font-bold uppercase tracking-[0.06em] px-2.5 py-1 rounded-full shrink-0 tabular-nums"
            style={
              liveClassStrip.mode === 'live'
                ? { background: 'rgba(74, 222, 128, 0.16)', color: '#4ADE80' }
                : liveClassStrip.mode === 'upcoming'
                ? { background: 'color-mix(in srgb, var(--sun) 18%, transparent)', color: 'var(--sun)' }
                : { background: 'var(--well)', color: 'var(--mute)' }
            }
          >
            {liveClassStrip.badge}
          </span>
          {liveClassStrip.occ ? (
            <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[14px] font-bold truncate" style={{ color: 'var(--ink)' }}>
                {liveClassStrip.occ.subject.name}
              </span>
              <span className="text-[12px] truncate tabular-nums" style={{ color: 'var(--mute)' }}>
                {liveClassStrip.occ.slot.startTime}–{liveClassStrip.occ.slot.endTime}
                {liveClassStrip.occ.slot.room ? ` · ${liveClassStrip.occ.slot.room}` : ''}
              </span>
            </div>
          ) : (
            <span className="text-[13px] truncate" style={{ color: 'var(--mute)' }}>
              {liveClassStrip.mode === 'done'
                ? 'All scheduled classes for today have wrapped up.'
                : 'Open schedule for upcoming study or extra sessions.'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {liveClassStrip.occ && !liveClassStrip.occ.record && (
            <button
              type="button"
              onClick={(e) =>
                handleMarkTap(
                  todayStr,
                  liveClassStrip.occ!.slot.id,
                  liveClassStrip.occ!.subject.id,
                  'present',
                  e
                )
              }
              className="f-btn f-btn-hot !min-h-[30px] !px-3 text-[12px]"
            >
              Mark present
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playTap();
              onNavigate('schedule');
            }}
            className="f-btn !min-h-[30px] !px-3 text-[12px]"
          >
            Schedule
          </button>
        </div>
      </section>

      {/* #hero — Interactive Painted Sunrise Canvas (Compact Desktop Height) */}
      <section
        data-focus-hero
        aria-label="Today's sunrise"
        onClick={() => {
          triggerHeroRipple();
          playTap();
        }}
        className="f-hero select-none !h-[260px] sm:!h-[285px] lg:!h-[296px]"
      >
        <SunriseCanvas
          progress={Math.max(0.08, Math.min(1, dayProgress))}
          mood={overallStats.status === 'critical' ? 2 : dayProgress >= 0.7 ? 5 : 3}
          water={Math.max(0.25, Math.min(1, overallStats.percentage / 100 || 0.45))}
          birds={doneItems > 0 || pomoRunning}
          focusActive={pomoRunning}
          stars={dayProgress < 0.75}
          seed={14}
          live
          parallax
          className="absolute inset-0 w-full h-full block"
        />

        <div className="relative z-10 h-full p-4 sm:p-6 flex flex-col">
          {/* Top hero bar: date stepper + live clock */}
          <div className="flex items-start justify-between gap-3">
            <div
              className="flex items-center gap-0.5 -ml-2"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => shiftDate(-1)}
                className="w-9 h-9 rounded-full grid place-items-center text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-1 text-[14px] font-medium text-white/95 whitespace-nowrap">
                {isToday ? 'Today' : dayLabel}, {formatFriendlyDate(selectedDate)}
              </span>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => shiftDate(1)}
                className="w-9 h-9 rounded-full grid place-items-center text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {!isToday && (
                <button
                  type="button"
                  onClick={() => {
                    playTap();
                    onChangeDate(todayStr);
                  }}
                  className="ml-1 px-2 min-h-[32px] text-[12.5px] font-semibold underline underline-offset-4 text-white/90 hover:text-white cursor-pointer"
                >
                  Today
                </button>
              )}
            </div>

            <div className="text-right leading-none shrink-0">
              <div
                className="text-[26px] sm:text-[32px] font-bold tracking-[-0.01em] text-white tabular-nums"
                style={{ fontFamily: 'var(--num)' }}
              >
                {clock.time}{' '}
                <small className="text-[13px] font-medium text-white/80">
                  {clock.period}
                </small>
              </div>
            </div>
          </div>

          {/* Bottom animated greeting headline */}
          <div className="mt-auto max-w-[740px]">
            <p className="text-[14.5px] sm:text-[16px] font-medium text-white/88 mb-1">
              {greeting}, {firstName}
            </p>
            <h2
              key={headline}
              className="font-bold text-white leading-[0.88] tracking-[-0.022em]"
              style={{
                fontFamily: 'var(--num)',
                fontSize: 'clamp(42px, 7.6vw, 86px)',
                textShadow: '0 2px 32px rgba(9,11,8,0.45)',
              }}
            >
              {headlineWords.map((word, idx) => (
                <span
                  key={`${word}-${idx}`}
                  className="f-word-pop mr-[0.2em]"
                  style={{ '--i': idx } as React.CSSProperties}
                >
                  {word}
                </span>
              ))}
            </h2>
            <p className="text-[14px] sm:text-[15.5px] text-white/90 mt-2.5">
              {heroSubline}
            </p>
          </div>
        </div>
      </section>

      {/* #strip — "Do this next" with animated SVG progress ring */}
      <section
        aria-label="Next up"
        className="rounded-[22px] px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap sm:flex-nowrap items-center gap-3.5 sm:gap-4"
        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
      >
        <ProgressRing value={dayProgress} size={58} stroke={5} />

        <div className="flex-1 min-w-[160px]">
          <p
            className="text-[12px] font-semibold uppercase tracking-[0.06em]"
            style={{ color: 'var(--mute)' }}
          >
            {nextUnmarkedClass
              ? 'Next class'
              : nextPendingTask
              ? 'Next task'
              : 'All done'}
          </p>
          <p
            className="text-[24px] sm:text-[28px] font-bold leading-[1.08] mt-0.5 truncate"
            style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
          >
            {nextUnmarkedClass
              ? nextUnmarkedClass.subject.name
              : nextPendingTask
              ? nextPendingTask.title
              : 'Nothing left for today'}
          </p>
          <p className="text-[14px] mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
            {nextUnmarkedClass
              ? `${nextUnmarkedClass.slot.startTime}–${nextUnmarkedClass.slot.endTime}${
                  nextUnmarkedClass.slot.room ? ` · ${nextUnmarkedClass.slot.room}` : ''
                }`
              : nextPendingTask
              ? nextPendingTask.dueDate
                ? `Due ${formatFriendlyDate(nextPendingTask.dueDate)}`
                : 'Simple task'
              : `${doneItems} of ${totalItems} complete`}
          </p>
        </div>

        {nextUnmarkedClass ? (
          <button
            type="button"
            onClick={(e) =>
              handleMarkTap(
                selectedDate,
                nextUnmarkedClass.slot.id,
                nextUnmarkedClass.subject.id,
                'present',
                e
              )
            }
            className="f-btn f-btn-hot w-full sm:w-auto px-6 shrink-0"
          >
            Mark present
          </button>
        ) : nextPendingTask ? (
          <button
            type="button"
            onClick={(e) => handleTaskTap(nextPendingTask, e)}
            className="f-btn f-btn-hot w-full sm:w-auto px-6 shrink-0"
          >
            Done
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              playTap();
              onTogglePomoRun();
            }}
            className="f-btn w-full sm:w-auto px-6 shrink-0"
          >
            {pomoRunning ? 'Pause focus' : 'Start focus'}
          </button>
        )}
      </section>

      {/* Overview 2-column matte tactile grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* Left column: Simple Tasks + Today's Classes */}
        <div className="xl:col-span-7 space-y-3">
          {/* Dual Task Sections: Timed Tasks (selected day) + Anytime Tasks */}
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={RISE_VIEWPORT}
            transition={RISE_TRANSITION}
            className="f-card !p-4 sm:!p-5 space-y-4"
          >
            {/* Section 1: Tasks with time */}
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <h3
                    className="text-[24px] font-bold leading-none flex items-center gap-2"
                    style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                  >
                    <Clock className="w-5 h-5" style={{ color: 'var(--sun)' }} />
                    Scheduled for {isToday ? 'today' : dayLabel}
                  </h3>
                  <p className="text-[13px] mt-1" style={{ color: 'var(--mute)' }}>
                    {timedTasksForDay.length === 0
                      ? 'Add a task for a specific time today'
                      : `${timedTasksForDay.filter((t) => t.completed).length} of ${timedTasksForDay.length} done`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => (onOpenMonthView ? onOpenMonthView() : onNavigate('schedule'))}
                  className="text-[13.5px] font-semibold cursor-pointer min-h-[36px] px-1"
                  style={{ color: 'var(--sun)' }}
                >
                  Schedule
                </button>
              </div>

              <form onSubmit={handleTimedTaskSubmit} className="flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  type="text"
                  value={timedTitle}
                  onChange={(e) => setTimedTitle(e.target.value)}
                  placeholder="Task with a time…"
                  aria-label="Add a scheduled task"
                  className="f-input rounded-full px-4 flex-1 min-w-[160px]"
                />
                <input
                  type="time"
                  value={timedStart}
                  onChange={(e) => setTimedStart(e.target.value)}
                  aria-label="Start time"
                  className="f-input rounded-full px-3 w-[112px] shrink-0 text-[13px]"
                />
                <input
                  type="time"
                  value={timedEnd}
                  onChange={(e) => setTimedEnd(e.target.value)}
                  aria-label="End time"
                  className="f-input rounded-full px-3 w-[112px] shrink-0 text-[13px]"
                />
                <button
                  type="submit"
                  disabled={!timedTitle.trim()}
                  aria-label="Add scheduled task"
                  className="f-ic shrink-0 disabled:opacity-40"
                  style={{ background: 'var(--grad)', color: 'var(--on)' }}
                >
                  <Plus className="w-5 h-5" />
                </button>
              </form>

              {timedTasksForDay.length > 0 && (
                <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                  {timedTasksForDay.map((task) => (
                    <div key={task.id} className="flex items-center gap-2" style={{ borderColor: 'var(--line)' }}>
                      <button
                        type="button"
                        aria-pressed={task.completed}
                        onClick={(e) => handleTaskTap(task, e)}
                        className="f-hab flex-1 min-w-0"
                      >
                        <span className="f-dot" aria-hidden="true" />
                        <span className="f-label flex-1 min-w-0 truncate">{task.title}</span>
                        <span
                          className="text-[12px] font-semibold px-2.5 py-1 rounded-full shrink-0 tabular-nums"
                          style={{ background: 'var(--well)', color: 'var(--sun)' }}
                        >
                          {task.scheduledTime}
                          {task.endTime ? `–${task.endTime}` : ''}
                        </span>
                      </button>
                      {onDeleteTask && (
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="p-2 rounded-full cursor-pointer opacity-60 hover:opacity-100"
                          style={{ color: 'var(--mute)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t" style={{ borderColor: 'var(--line)' }} />

            {/* Section 2: Normal / Anytime tasks */}
            <div className="space-y-2.5">
              <div>
                <h3
                  className="text-[22px] font-bold leading-none"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  Anytime tasks
                </h3>
                <p className="text-[13px] mt-1" style={{ color: 'var(--mute)' }}>
                  {anytimeTasks.length === 0
                    ? 'Do anytime, anywhere — no fixed time'
                    : `${anytimeTasks.filter((t) => t.completed).length} of ${anytimeTasks.length} done`}
                </p>
              </div>

              <form onSubmit={handleQuickTaskSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={quickTask}
                  onChange={(e) => setQuickTask(e.target.value)}
                  placeholder="Add an anytime task…"
                  aria-label="Add an anytime task"
                  className="f-input rounded-full px-4"
                />
                <button
                  type="submit"
                  disabled={!quickTask.trim()}
                  aria-label="Add anytime task"
                  className="f-ic shrink-0 disabled:opacity-40"
                  style={{ background: 'var(--well)', color: 'var(--ink)' }}
                >
                  <Plus className="w-5 h-5" />
                </button>
              </form>

              {anytimeTasks.length > 0 && (
                <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                  {anytimeTasks.slice(0, 7).map((task) => (
                    <div key={task.id} className="flex items-center gap-2" style={{ borderColor: 'var(--line)' }}>
                      <button
                        type="button"
                        aria-pressed={task.completed}
                        onClick={(e) => handleTaskTap(task, e)}
                        className="f-hab flex-1 min-w-0"
                      >
                        <span className="f-dot" aria-hidden="true" />
                        <span className="f-label flex-1 min-w-0 truncate">{task.title}</span>
                        {task.dueDate && (
                          <span className="text-[12.5px] shrink-0" style={{ color: 'var(--mute)' }}>
                            {task.dueDate === todayStr ? 'Today' : formatFriendlyDate(task.dueDate)}
                          </span>
                        )}
                      </button>
                      {onDeleteTask && (
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="p-2 rounded-full cursor-pointer opacity-60 hover:opacity-100"
                          style={{ color: 'var(--mute)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.section>

          {/* Today's Classes card */}
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={RISE_VIEWPORT}
            transition={RISE_TRANSITION}
            className="f-card !p-4 sm:!p-5 space-y-2.5"
          >
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h3
                  className="text-[28px] font-bold leading-none"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  Classes
                </h3>
                <p className="text-[14px] mt-1" style={{ color: 'var(--mute)' }}>
                  {activeClasses.length === 0
                    ? `No classes scheduled for ${dayLabel}`
                    : `${markedClasses} of ${activeClasses.length} marked`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeClasses.length > 0 && (() => {
                  const notPresent = activeClasses.filter((occ) => occ.record?.status !== 'present');
                  const allPresent = notPresent.length === 0;
                  return (
                    <button
                      type="button"
                      disabled={allPresent}
                      onClick={(e) => {
                        if (allPresent) return;
                        playFull();
                        const rect = e.currentTarget.getBoundingClientRect();
                        spawnSparks(rect.left + rect.width / 2, rect.top + rect.height / 2, true, 1);
                        const batchItems = notPresent.map((occ) => ({
                          date: selectedDate,
                          slotId: occ.slot.id,
                          subjectId: occ.subject.id,
                          status: 'present' as const,
                        }));
                        if (onMarkAttendanceBatch) {
                          void onMarkAttendanceBatch(
                            batchItems,
                            `Marked all ${activeClasses.length} class${activeClasses.length === 1 ? '' : 'es'} present!`
                          );
                        } else {
                          for (const item of batchItems) {
                            onMarkAttendance(item.date, item.slotId, item.subjectId, 'present');
                          }
                        }
                      }}
                      aria-label={
                        allPresent
                          ? `All ${activeClasses.length} classes already marked present`
                          : `Mark all ${activeClasses.length} classes present`
                      }
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full text-[12.5px] font-semibold transition-transform active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-default"
                      style={
                        allPresent
                          ? { background: 'var(--well)', color: 'var(--mute)' }
                          : { background: 'var(--grad)', color: 'var(--on)' }
                      }
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      {allPresent ? 'Attended all' : 'All present'}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="text-[14px] font-semibold cursor-pointer min-h-[40px] px-1"
                  style={{ color: 'var(--sun)' }}
                >
                  Schedule
                </button>
              </div>
            </div>

            {dailyOccurrences.length > 0 && (
              <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {dailyOccurrences.map((occ) => {
                  const status = occ.record?.status ?? null;
                  const cancelled = Boolean(occ.cancellation);

                  return (
                    <div
                      key={`${occ.slot.id}-${occ.isExtra ? 'x' : 'r'}`}
                      className="py-3 flex flex-wrap items-center gap-3"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div className="w-[54px] shrink-0">
                        <p
                          className="text-[18px] font-bold leading-none tabular-nums"
                          style={{
                            fontFamily: 'var(--num)',
                            color: cancelled ? 'var(--mute)' : 'var(--ink)',
                          }}
                        >
                          {occ.slot.startTime}
                        </p>
                        <p className="text-[12px] mt-0.5 tabular-nums" style={{ color: 'var(--mute)' }}>
                          {occ.slot.endTime}
                        </p>
                      </div>

                      <div className="flex-1 min-w-[130px]">
                        <p
                          className={`text-[16px] font-semibold leading-snug truncate ${
                            cancelled ? 'line-through' : ''
                          }`}
                          style={{ color: cancelled ? 'var(--mute)' : 'var(--ink)' }}
                        >
                          {occ.subject.name}
                        </p>
                        <p className="text-[13px] truncate" style={{ color: 'var(--mute)' }}>
                          {cancelled
                            ? occ.cancellation?.reason ?? 'Cancelled'
                            : [occ.slot.room, occ.isExtra ? 'Extra class' : '']
                                .filter(Boolean)
                                .join(' · ') || occ.subject.code}
                        </p>
                      </div>

                      {cancelled ? (
                        canManageClassWide &&
                        occ.cancellation &&
                        !occ.cancellation.id.startsWith('auto-hol-') ? (
                          <button
                            type="button"
                            onClick={() => onRestoreCancellation(occ.cancellation!.id)}
                            className="f-btn text-[13px] min-h-[38px] px-3.5"
                          >
                            Restore
                          </button>
                        ) : (
                          <span
                            className="text-[12px] font-semibold px-3 py-1.5 rounded-full"
                            style={{ background: 'var(--well)', color: 'var(--mute)' }}
                          >
                            {occ.cancellation?.reason === 'Institute Holiday'
                              ? 'Holiday'
                              : occ.cancellation?.reason ?? 'No class'}
                          </span>
                        )
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {(['present', 'absent', 'medical'] as const).map((code) => {
                            const active = status === code;
                            const label = code === 'present' ? 'P' : code === 'absent' ? 'A' : 'M';
                            return (
                              <button
                                key={code}
                                type="button"
                                aria-label={`Mark ${occ.subject.name} ${code}`}
                                aria-pressed={active}
                                onClick={(e) =>
                                  handleMarkTap(
                                    selectedDate,
                                    occ.slot.id,
                                    occ.subject.id,
                                    active ? null : code,
                                    e
                                  )
                                }
                                className="w-[40px] h-[40px] rounded-full text-[14px] font-bold transition-transform active:scale-90 cursor-pointer"
                                style={
                                  active
                                    ? code === 'present'
                                      ? { background: 'var(--grad)', color: 'var(--on)' }
                                      : code === 'absent'
                                      ? { background: '#ef6b7e', color: '#1b090c' }
                                      : { background: '#57c9ba', color: '#071312' }
                                    : { background: 'var(--well)', color: 'var(--mute)' }
                                }
                              >
                                {label}
                              </button>
                            );
                          })}
                          {canManageClassWide && (
                            <button
                              type="button"
                              aria-label={`Cancel ${occ.subject.name}`}
                              title="Cancel class / mass bunk"
                              onClick={() => onOpenMassBunk(selectedDate, occ.slot.id)}
                              className="w-[38px] h-[38px] rounded-full grid place-items-center cursor-pointer transition-colors"
                              style={{ color: 'var(--mute)' }}
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        </div>

        {/* Middle/Right Overview column: Attendance Summary, Timeline Peek, Class Updates */}
        <div className="xl:col-span-5 space-y-3">
          {/* Attendance overview (compact 2-col subjects on desktop) */}
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={RISE_VIEWPORT}
            transition={RISE_TRANSITION}
            className="f-card !p-4 sm:!p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium" style={{ color: 'var(--mute)' }}>
                  Overall attendance
                </p>
                <div
                  className="text-[44px] font-bold leading-[0.95] mt-1 tabular-nums"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  {overallStats.percentage.toFixed(0)}
                  <small className="text-[20px] ml-0.5" style={{ color: 'var(--mute)' }}>
                    %
                  </small>
                </div>
              </div>
              <ProgressRing value={overallStats.percentage / 100} size={64} stroke={5} />
            </div>

            <div className="f-meter">
              <i style={{ width: `${Math.min(100, overallStats.percentage)}%` }} />
            </div>

            {subjectRows.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-0.5">
                {subjectRows.slice(0, 6).map(({ subject, stats }) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="w-full text-left space-y-1 cursor-pointer group"
                  >
                    <div className="flex items-baseline justify-between gap-1.5 text-[12.5px]">
                      <span
                        className="font-medium truncate group-hover:underline"
                        style={{ color: 'var(--ink)' }}
                      >
                        {subject.name}
                      </span>
                      <span
                        className="font-bold tabular-nums shrink-0"
                        style={{
                          fontFamily: 'var(--num)',
                          fontSize: '15px',
                          color:
                            stats.status === 'critical'
                              ? '#ef6b7e'
                              : stats.status === 'warning'
                              ? 'var(--sun)'
                              : 'var(--ink)',
                        }}
                      >
                        {stats.percentage.toFixed(0)}%
                      </span>
                    </div>
                    <div className="f-meter" style={{ height: 5 }}>
                      <i style={{ width: `${Math.min(100, stats.percentage)}%` }} />
                    </div>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="f-btn !min-h-[38px] w-full justify-between text-[13.5px]"
            >
              <span>View attendance</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </motion.section>

          {/* Upcoming Exams & Holidays Peek from Timeline */}
          {(timelinePeekEvents.length > 0 || nextDue) && (
            <motion.section
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={RISE_VIEWPORT}
              transition={RISE_TRANSITION}
              className="f-card !p-4 sm:!p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  className="text-[20px] font-bold leading-none flex items-center gap-2"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  <CalendarDays className="w-4 h-4" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                  Upcoming on Timeline
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    playTap();
                    if (onOpenTimelineView) onOpenTimelineView();
                    else if (onOpenMonthView) onOpenMonthView();
                    else onNavigate('schedule');
                  }}
                  className="text-[12.5px] font-semibold cursor-pointer inline-flex items-center gap-1"
                  style={{ color: 'var(--sun)' }}
                >
                  Timeline
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {timelinePeekEvents.length > 0 ? (
                <div className="space-y-1.5">
                  {timelinePeekEvents.map((ev) => {
                    const isExam = ev.kind === 'exam';
                    const badge = formatDayDiffBadge(ev.startDate, ev.endDate || ev.startDate, todayStr);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          playTap();
                          if (onOpenTimelineView) onOpenTimelineView();
                          else onNavigate('schedule');
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 cursor-pointer transition-colors hover:brightness-110"
                        style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: isExam ? '#f28298' : '#5ad39a' }}
                              aria-hidden="true"
                            />
                            <span
                              className="text-[10px] font-bold uppercase tracking-wider shrink-0"
                              style={{ color: isExam ? '#ffb8c6' : '#a2f0c8' }}
                            >
                              {isExam ? 'Exam' : 'Holiday'}
                            </span>
                            <span className="text-[11px] truncate" style={{ color: 'var(--mute)' }}>
                              {formatFriendlyDate(ev.startDate)}
                            </span>
                          </div>
                          <p className="text-[13.5px] font-semibold truncate mt-0.5" style={{ color: 'var(--ink)' }}>
                            {ev.title}
                          </p>
                        </div>
                        <span
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 tabular-nums"
                          style={{ background: 'var(--card)', color: 'var(--sun)', border: '1px solid var(--line)' }}
                        >
                          {badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : nextDue ? (
                <button
                  type="button"
                  onClick={() => (onOpenTimelineView ? onOpenTimelineView() : onNavigate('schedule'))}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer"
                  style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--sun)' }}>
                      {nextDue.label}
                    </p>
                    <p className="text-[14px] font-bold truncate mt-0.5" style={{ color: 'var(--ink)' }}>
                      {nextDue.event.title}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" style={{ color: 'var(--mute)' }} />
                </button>
              ) : null}
            </motion.section>
          )}

          {/* Class Updates / Announcements */}
          {(announcements.length > 0 || (canManageClassWide && onCreateAnnouncement)) && (
            <motion.section
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={RISE_VIEWPORT}
              transition={RISE_TRANSITION}
              className="f-card !p-4 sm:!p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  className="text-[26px] font-bold leading-none"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  Updates
                </h3>
                {canManageClassWide && onCreateAnnouncement && (
                  <button
                    type="button"
                    onClick={() => setAnnComposerOpen((v) => !v)}
                    className="f-btn min-h-[36px] px-3.5 text-[13px]"
                  >
                    {annComposerOpen ? 'Close' : 'Post'}
                  </button>
                )}
              </div>

              {annComposerOpen && onCreateAnnouncement && (
                <form
                  onSubmit={handlePostAnnouncement}
                  className="f-well p-3.5 space-y-2.5"
                >
                  <input
                    type="text"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Headline"
                    className="f-input"
                    style={{ background: 'var(--card)' }}
                  />
                  <textarea
                    rows={2}
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    placeholder="Details for the class…"
                    className="f-input resize-none"
                    style={{ background: 'var(--card)' }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={autoTagging}
                      onClick={handleAutoTagAnnouncement}
                      className="f-btn min-h-[38px] text-[13px] px-3"
                      style={{ background: 'var(--card)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {autoTagging ? 'Tagging…' : 'Auto-tag'}
                    </button>
                    <button
                      type="submit"
                      disabled={annPosting}
                      className="f-btn f-btn-hot min-h-[38px] text-[13px] px-4 ml-auto"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {annPosting ? 'Posting…' : 'Publish'}
                    </button>
                  </div>
                  {annError && (
                    <p className="text-xs" style={{ color: '#ef6b7e' }}>
                      {annError}
                    </p>
                  )}
                </form>
              )}

              {visibleAnnouncements.length > 0 ? (
                <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                  {visibleAnnouncements.map((ann) => (
                    <div
                      key={ann.id}
                      className="py-2.5 space-y-1"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className="text-[15px] font-semibold leading-snug"
                          style={{ color: 'var(--ink)' }}
                        >
                          {ann.pinned && (
                            <Pin
                              className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5"
                              style={{ color: 'var(--sun)' }}
                            />
                          )}
                          {ann.title}
                        </p>
                        {canManageClassWide && onDeleteAnnouncement && (
                          <div className="flex items-center gap-1 shrink-0">
                            {onTogglePinAnnouncement && (
                              <button
                                type="button"
                                aria-label="Pin update"
                                onClick={() => onTogglePinAnnouncement(ann.id, !ann.pinned)}
                                className="p-1.5 rounded-full cursor-pointer"
                                style={{ color: ann.pinned ? 'var(--sun)' : 'var(--mute)' }}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label="Delete update"
                              onClick={() => onDeleteAnnouncement(ann.id)}
                              className="p-1.5 rounded-full cursor-pointer"
                              style={{ color: 'var(--mute)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="text-[14px] leading-relaxed" style={{ color: 'var(--mute)' }}>
                        {ann.body}
                      </p>
                      <p className="text-[12px]" style={{ color: 'var(--mute)' }}>
                        {ann.authorName} · {formatRelativeTime(ann.createdAtMs)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                !leadNotice && (
                  <p className="text-[14px]" style={{ color: 'var(--mute)' }}>
                    No class updates yet.
                  </p>
                )
              )}

              {announcements.length > 3 && (
                <button
                  type="button"
                  onClick={() => setAnnBoardOpen((v) => !v)}
                  className="text-[14px] font-semibold cursor-pointer"
                  style={{ color: 'var(--sun)' }}
                >
                  {annBoardOpen ? 'Show less' : `Show all ${announcements.length}`}
                </button>
              )}
            </motion.section>
          )}
        </div>
      </div>
      </div>

      {/* Side of Overview within Main Panel: Full Focus Workspace */}
      <aside
        aria-label="Focus section"
        className="w-full lg:w-[340px] xl:w-[366px] shrink-0 lg:sticky lg:top-4"
      >
        <FocusPanel
          userName={userName}
          subjects={subjects}
          mode={pomoMode}
          secondsLeft={pomoSecondsLeft}
          totalSeconds={pomoTotalSeconds}
          isRunning={pomoRunning}
          soundEnabled={pomoSound}
          completedSessions={pomoCompleted}
          focusSubjectId={pomoSubjectId}
          customMinutes={pomoCustomMinutes}
          onSelectMode={onSelectPomoMode}
          onToggleRun={onTogglePomoRun}
          onResetTimer={onResetPomo}
          onToggleSound={onTogglePomoSound}
          onChangeFocusSubject={onChangeFocusSubject}
          onChangeCustomMinutes={onChangePomoCustomMinutes}
          sceneId={sceneId}
          onChangeScene={onChangeScene}
          showParticles={showParticles}
          onToggleParticles={onToggleParticles}
        />
      </aside>
    </div>
  );
}
