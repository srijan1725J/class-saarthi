import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Ban,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CloudRain,
  FolderOpen,
  HeartPulse,
  Maximize2,
  MessageSquareText,
  Moon,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Sunrise,
  Timer,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AttendanceStats,
  AttendanceStatus,
  ChecklistTask,
  ClassConfig,
  DailySessionOccurrence,
  NavTab,
  Subject,
  TaskPriority,
} from '../types/domain';
import type { DueAlert } from '../utils/studentTools';
import { formatTimerSeconds } from '../utils/studentTools';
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
import { STUDY_SCENES, type StudySceneId } from './AmbientBackdrop';
import { SpotlightCard } from './SpotlightCard';

interface OverviewViewProps {
  config: ClassConfig;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  overallStats: AttendanceStats;
  subjectRows: Array<{ subject: Subject; stats: AttendanceStats }>;
  dailyOccurrences: DailySessionOccurrence[];
  announcements: Announcement[];
  dueAlerts: DueAlert[];
  openTaskCount: number;
  canManageClassWide: boolean;
  sceneId?: StudySceneId;
  onChangeScene?: (sceneId: StudySceneId) => void;
  userName?: string;
  // Live mini timer controls right on the main space
  pomoSecondsLeft: number;
  pomoTotalSeconds: number;
  pomoRunning: boolean;
  pomoCompleted: number;
  onTogglePomoRun: () => void;
  onResetPomo: () => void;
  // Quick checklist right on the main space
  tasks: ChecklistTask[];
  onAddTask: (task: {
    title: string;
    subjectId: string;
    dueDate: string;
    priority: TaskPriority;
  }) => Promise<void> | void;
  onToggleTask: (task: ChecklistTask) => Promise<void> | void;
  todayStr: string;
  onMarkAttendance: (
    date: string,
    slotId: string,
    subjectId: string,
    status: AttendanceStatus | null
  ) => void;
  onOpenMassBunk: (date: string, slotId?: string) => void;
  onRestoreCancellation: (cancelId: string) => void;
  onNavigate: (tab: NavTab) => void;
}

function statusMeta(status: AttendanceStats['status']) {
  if (status === 'safe') return { text: 'On track', cls: 'text-[#5AD39A]', bar: 'bg-[#4CC9B8]' };
  if (status === 'warning') return { text: 'Close', cls: 'text-[#F2A65A]', bar: 'bg-[#F2A65A]' };
  if (status === 'critical') return { text: 'Low', cls: 'text-[#F28298]', bar: 'bg-[#F28298]' };
  return { text: 'No classes yet', cls: 'text-[#9398AC]', bar: 'bg-[#9398AC]' };
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

const EASE = [0.22, 1, 0.36, 1] as const;

const SUBJECT_PASTEL: Record<string, { bg: string; border: string; text: string; arc: string }> = {
  teal: { bg: 'bg-[#4CC9B8]/18', border: 'border-[#4CC9B8]/40', text: 'text-[#89EFE0]', arc: '#4CC9B8' },
  amber: { bg: 'bg-[#F2A65A]/18', border: 'border-[#F2A65A]/40', text: 'text-[#FFD09B]', arc: '#F2A65A' },
  violet: { bg: 'bg-[#A892F2]/20', border: 'border-[#A892F2]/40', text: 'text-[#D6CCFF]', arc: '#A892F2' },
  blue: { bg: 'bg-[#76A9FA]/20', border: 'border-[#76A9FA]/40', text: 'text-[#BDD7FF]', arc: '#76A9FA' },
  rose: { bg: 'bg-[#F28298]/20', border: 'border-[#F28298]/40', text: 'text-[#FFBAC8]', arc: '#F28298' },
  emerald: { bg: 'bg-[#5AD39A]/18', border: 'border-[#5AD39A]/40', text: 'text-[#A2F0C8]', arc: '#5AD39A' },
  slate: { bg: 'bg-white/[0.08]', border: 'border-white/[0.16]', text: 'text-[#E5E7F0]', arc: '#9398AC' },
};

const VIBE_ICON: Record<StudySceneId, typeof Sun> = {
  twilight: Moon,
  aurora: Sparkles,
  rainy: CloudRain,
  sunset: Sunrise,
  observatory: Sun,
};

const QUICK_SPACES: Array<{
  id: NavTab;
  label: string;
  hint: string;
  icon: typeof Timer;
  accent: string;
}> = [
  { id: 'study', label: 'Focus Room', hint: 'Timer, ambience & checklist', icon: Timer, accent: 'text-[#F2A65A]' },
  { id: 'calendar', label: 'Planner', hint: 'Exams & deadlines', icon: Calendar, accent: 'text-[#A892F2]' },
  { id: 'attendance', label: 'Attendance', hint: 'Safe bunk math', icon: ClipboardCheck, accent: 'text-[#4CC9B8]' },
  { id: 'documents', label: 'Notes & PDFs', hint: 'Viewer & saved', icon: FolderOpen, accent: 'text-[#76A9FA]' },
  { id: 'schedule', label: 'Timetable', hint: 'Slots & extras', icon: CalendarDays, accent: 'text-[#5AD39A]' },
  { id: 'announcements', label: 'Class Chat', hint: 'Notices, polls & pins', icon: MessageSquareText, accent: 'text-[#F28298]' },
];

export function OverviewView({
  config,
  selectedDate,
  onChangeDate,
  overallStats,
  subjectRows,
  dailyOccurrences,
  announcements,
  dueAlerts,
  openTaskCount,
  canManageClassWide,
  sceneId = 'twilight',
  onChangeScene,
  userName = 'Om',
  pomoSecondsLeft,
  pomoTotalSeconds,
  pomoRunning,
  pomoCompleted,
  onTogglePomoRun,
  onResetPomo,
  tasks,
  onAddTask,
  onToggleTask,
  todayStr,
  onMarkAttendance,
  onOpenMassBunk,
  onRestoreCancellation,
  onNavigate,
}: OverviewViewProps) {
  const [quickTask, setQuickTask] = useState('');
  const [nowTick, setNowTick] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeScene = STUDY_SCENES.find((s) => s.id === sceneId) ?? STUDY_SCENES[0];
  const greeting = getTimeGreeting();
  const firstName = getFirstName(userName);

  const atRiskCount = subjectRows.filter(
    (r) => r.stats.status === 'critical' || r.stats.status === 'warning'
  ).length;
  const dow = getScheduleDayOfWeek(selectedDate);
  const dayLabel = dow === 0 ? 'Sunday' : FULL_DAY_NAMES[dow];

  const shiftDate = (delta: number) => {
    const d = parseDateISO(selectedDate);
    d.setDate(d.getDate() + delta);
    onChangeDate(formatDateISO(d));
  };

  const overallInfo = statusMeta(overallStats.status);
  const latestAnnouncements = announcements.slice(0, 3);
  const nextDue = dueAlerts[0] ?? null;
  const doneCount = tasks.filter((t) => t.completed).length;
  const totalTasks = tasks.length;

  const markedToday = dailyOccurrences.filter(
    (o) => !o.cancellation && o.record !== null
  ).length;
  const activeTodayCount = dailyOccurrences.filter((o) => !o.cancellation).length;

  const nowMinutes = nowTick.getHours() * 60 + nowTick.getMinutes();
  const liveClockStr = `${String(nowTick.getHours()).padStart(2, '0')}:${String(
    nowTick.getMinutes()
  ).padStart(2, '0')}`;

  // Next upcoming class for circular SmartDuke-style dial
  const nextOccurrence = useMemo(() => {
    const active = dailyOccurrences.filter((o) => !o.cancellation);
    return (
      active.find((o) => timeToMinutes(o.slot.endTime) > nowMinutes) ??
      active[0] ??
      null
    );
  }, [dailyOccurrences, nowMinutes]);

  // 24h circular dial geometry
  const dialR = 84;
  const dialC = 2 * Math.PI * dialR;
  const nowAngleDeg = (nowMinutes / 1440) * 360 + 90;
  const nowRad = (nowAngleDeg * Math.PI) / 180;
  const nowDotX = 110 + dialR * Math.cos(nowRad);
  const nowDotY = 110 + dialR * Math.sin(nowRad);

  // Day timeline range (08:00 to 18:00 = 600 mins)
  const TL_START = 8 * 60;
  const TL_END = 18 * 60;
  const TL_SPAN = TL_END - TL_START;
  const nowTlPct = Math.min(100, Math.max(0, ((nowMinutes - TL_START) / TL_SPAN) * 100));

  const friendlyHeadlineHint =
    overallStats.status === 'safe'
      ? `Safe to miss ${overallStats.safeToMiss} more ${overallStats.safeToMiss === 1 ? 'class' : 'classes'} above ${config.thresholdPercent}%.`
      : overallStats.classesNeeded > 0
      ? `Attend your next ${overallStats.classesNeeded} ${overallStats.classesNeeded === 1 ? 'class' : 'classes'} to reach ${config.thresholdPercent}%.`
      : `Your Semester II day, calmly laid out on one screen.`;

  const timerProgress =
    pomoTotalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - pomoSecondsLeft / pomoTotalSeconds))
      : 0;

  const previewTasks = tasks.slice(0, 5);

  async function handleQuickTaskSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = quickTask.trim();
    if (!clean) return;
    await onAddTask({
      title: clean,
      subjectId: '',
      dueDate: todayStr,
      priority: 'normal',
    });
    setQuickTask('');
  }

  return (
    <div className="space-y-5">
      {/* SmartDuke-inspired Living Sky Hero with Editorial Serif + 3 Glass Tiles + Circular 24h Dial */}
      <motion.section
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.52, ease: EASE }}
        className="relative rounded-[32px] overflow-hidden border border-white/[0.14] bg-[#0B0D16]/75 shadow-[0_32px_90px_-28px_rgba(0,0,0,0.92)]"
      >
        {/* Atmospheric backdrop synced to selected vibe */}
        {activeScene.image ? (
          <img
            src={activeScene.image}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55 transition-opacity duration-700"
          />
        ) : (
          <div className={`absolute inset-0 bg-gradient-to-br ${activeScene.gradient} opacity-92`}>
            <div
              className="aurora-orb-a absolute -top-24 -left-16 w-[62%] h-[100%] rounded-full blur-[88px]"
              style={{ background: activeScene.orbA ?? 'rgba(139,92,246,0.52)' }}
            />
            <div
              className="aurora-orb-b absolute -bottom-24 -right-12 w-[56%] h-[96%] rounded-full blur-[90px]"
              style={{ background: activeScene.orbB ?? 'rgba(244,114,182,0.44)' }}
            />
          </div>
        )}
        {/* Warm dusk-horizon tint for SmartDuke richness while keeping dark comfort */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#0E1120]/82 via-[#241B3E]/48 to-[#0B0F1A]/80"
        />

        <div className="relative z-10 p-5 sm:p-7 lg:px-9 lg:py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-8">
          {/* Left: Live badge + Editorial Serif Greeting + 3 Embedded Glass Metric Tiles + Controls */}
          <div className="flex-1 min-w-0 space-y-4 lg:space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#F7F4EF]/80">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#F28298] shadow-[0_0_10px_rgba(242,130,152,0.9)] animate-pulse"
                  />
                  Live · {dayLabel.slice(0, 3)} {formatFriendlyDate(selectedDate)}
                </p>
                <h1
                  className="text-4xl sm:text-5xl lg:text-[58px] font-normal text-[#F7F4EF] tracking-tight leading-[1.02] mt-2"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {greeting}, <span className="italic text-[#FFE3C2]">{firstName}.</span>
                </h1>
                <p className="text-xs sm:text-sm text-[#E5E3EC]/85 mt-2 leading-relaxed max-w-md">
                  {friendlyHeadlineHint}
                </p>
              </div>

              {/* Compact mobile attendance chip */}
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="sm:hidden shrink-0 px-3 py-2 rounded-2xl bg-[#0B0D16]/72 backdrop-blur-md border border-white/[0.15] text-right"
              >
                <span className="block text-lg font-semibold font-mono tabular-nums text-[#F7F4EF] leading-none">
                  {overallStats.percentage.toFixed(0)}%
                </span>
                <span className={`block text-[10px] font-medium mt-0.5 ${overallInfo.cls}`}>
                  {overallInfo.text}
                </span>
              </button>
            </div>

            {/* 3 Embedded SmartDuke Frosted Hero Stat Tiles (desktop/tablet) */}
            <div className="hidden sm:grid grid-cols-3 gap-2.5 max-w-md">
              {[
                {
                  label: 'Attendance',
                  val: `${overallStats.present}`,
                  denom: `/ ${overallStats.totalConducted}`,
                  pct: Math.min(100, overallStats.percentage),
                  color: overallInfo.bar,
                },
                {
                  label: 'Today',
                  val: `${markedToday}`,
                  denom: `/ ${activeTodayCount || 0}`,
                  pct: activeTodayCount > 0 ? (markedToday / activeTodayCount) * 100 : 100,
                  color: 'bg-[#A892F2]',
                },
                {
                  label: 'Tasks',
                  val: `${doneCount}`,
                  denom: `/ ${totalTasks || 0}`,
                  pct: totalTasks > 0 ? (doneCount / totalTasks) * 100 : 0,
                  color: 'bg-[#F2A65A]',
                },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="rounded-2xl bg-white/[0.08] backdrop-blur-md border border-white/[0.14] px-3.5 py-2.5"
                >
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#F7F4EF]/65">
                    {tile.label}
                  </p>
                  <p className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
                    <span
                      className="text-2xl font-normal text-[#F7F4EF] leading-none"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      {tile.val}
                    </span>
                    <span className="text-xs text-[#F7F4EF]/60">{tile.denom}</span>
                  </p>
                  <div className="h-1 w-full bg-white/[0.14] rounded-full overflow-hidden mt-2">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(0, tile.pct))}%` }}
                      transition={{ duration: 0.8, ease: EASE }}
                      className={`h-full rounded-full ${tile.color}`}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom hero controls: Primary pill CTA + icon sky/vibe switcher (desktop) */}
            <div className="hidden md:flex flex-wrap items-center gap-2.5 pt-0.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => onNavigate('study')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#F7F4EF] text-[#0E1120] text-xs font-semibold shadow-lg hover:bg-white transition-colors cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                {pomoRunning ? `Focus · ${formatTimerSeconds(pomoSecondsLeft)}` : 'Start focus'}
              </motion.button>

              {onChangeScene && (
                <div
                  role="group"
                  aria-label="Atmosphere vibe"
                  className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.08] backdrop-blur-md border border-white/[0.14]"
                >
                  {STUDY_SCENES.map((scene) => {
                    const selected = scene.id === sceneId;
                    const Icon = VIBE_ICON[scene.id] ?? Sparkles;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        title={scene.label}
                        aria-label={scene.label}
                        aria-pressed={selected}
                        onClick={() => onChangeScene(scene.id)}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-white/[0.22] text-[#FFE3C2]'
                            : 'text-[#F7F4EF]/65 hover:text-[#F7F4EF] hover:bg-white/[0.1]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Mobile: Tiny Sleek 1-Line Mini Focus Bar */}
          <div className="md:hidden flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl glass-panel-strong">
            <div className="flex items-center gap-2.5 min-w-0">
              <Timer
                className={`w-4 h-4 shrink-0 ${pomoRunning ? 'text-[#F2A65A] animate-pulse' : 'text-[#4CC9B8]'}`}
                aria-hidden="true"
              />
              <span className="text-sm font-semibold font-mono tabular-nums text-[#F7F4EF]">
                {formatTimerSeconds(pomoSecondsLeft)}
              </span>
              <span className="text-[11px] text-[#9398AC] truncate">
                {pomoRunning ? 'Focusing' : 'Mini timer'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePomoRun}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold ${
                  pomoRunning
                    ? 'bg-[#F2A65A] text-[#17110A]'
                    : 'bg-white/[0.1] border border-[#F2A65A]/45 text-[#F7F4EF]'
                }`}
              >
                {pomoRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {pomoRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('study')}
                aria-label="Open full Focus Room"
                className="p-1.5 rounded-xl bg-white/[0.06] text-[#CFD2DF]"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Desktop Right: SmartDuke Circular 24-Hour Day Dial + Live Clock Pill */}
          <div className="hidden lg:flex flex-col items-center shrink-0 gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0D16]/55 backdrop-blur-md border border-white/[0.14] text-[11px] font-mono text-[#F7F4EF]/90 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F2A65A]" aria-hidden="true" />
              {liveClockStr} · {config.semesterName.split('(')[0].trim()}
            </span>

            <div className="relative w-[220px] h-[220px] flex items-center justify-center">
              <svg viewBox="0 0 220 220" className="w-full h-full" aria-hidden="true">
                {/* Outer soft halo */}
                <circle
                  cx="110"
                  cy="110"
                  r={dialR + 14}
                  fill="rgba(255,255,255,0.06)"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="1"
                />
                {/* 24h track */}
                <circle
                  cx="110"
                  cy="110"
                  r={dialR}
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="10"
                />
                {/* Scheduled class arcs around 24h dial */}
                {dailyOccurrences
                  .filter((o) => !o.cancellation)
                  .map(({ slot, subject }) => {
                    const startM = timeToMinutes(slot.startTime);
                    const durM = Math.max(30, timeToMinutes(slot.endTime) - startM);
                    const arcLen = (durM / 1440) * dialC;
                    const startOffset = -((startM / 1440) * dialC);
                    const color = SUBJECT_PASTEL[subject.colorKey]?.arc ?? '#4CC9B8';
                    return (
                      <circle
                        key={slot.id}
                        cx="110"
                        cy="110"
                        r={dialR}
                        fill="none"
                        stroke={color}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={`${Math.max(4, arcLen)} ${dialC}`}
                        strokeDashoffset={startOffset}
                        transform="rotate(90 110 110)"
                        opacity="0.92"
                      />
                    );
                  })}
                {/* Inner soft face */}
                <circle
                  cx="110"
                  cy="110"
                  r={dialR - 18}
                  fill="rgba(12,15,28,0.88)"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="1"
                />
                {/* Active Pomodoro inner arc when running */}
                {pomoRunning && (
                  <circle
                    cx="110"
                    cy="110"
                    r={dialR - 22}
                    fill="none"
                    stroke="#F2A65A"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={`${dialC * 0.74 * timerProgress} ${dialC}`}
                    transform="rotate(-90 110 110)"
                  />
                )}
                {/* Cardinal hours */}
                <text x="110" y="13" textAnchor="middle" className="fill-white/60 text-[9px] font-mono">12</text>
                <text x="208" y="113" textAnchor="middle" className="fill-white/60 text-[9px] font-mono">18</text>
                <text x="110" y="213" textAnchor="middle" className="fill-white/60 text-[9px] font-mono">00</text>
                <text x="12" y="113" textAnchor="middle" className="fill-white/60 text-[9px] font-mono">06</text>
                {/* Live time indicator dot */}
                <circle
                  cx={nowDotX}
                  cy={nowDotY}
                  r="6"
                  fill="#F28298"
                  stroke="#F7F4EF"
                  strokeWidth="2"
                />
              </svg>

              {/* Center Face Content */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                {pomoRunning ? (
                  <>
                    <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#F2A65A]">
                      Focusing
                    </span>
                    <span
                      className="text-3xl font-normal text-[#F7F4EF] leading-none mt-1 tabular-nums"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      {formatTimerSeconds(pomoSecondsLeft)}
                    </span>
                    <button
                      type="button"
                      onClick={onTogglePomoRun}
                      className="mt-2 px-2.5 py-0.5 rounded-full bg-[#F2A65A]/20 text-[#F2A65A] text-[10px] font-semibold hover:bg-[#F2A65A] hover:text-[#17110A] transition-colors cursor-pointer"
                    >
                      Pause
                    </button>
                  </>
                ) : nextOccurrence ? (
                  <>
                    <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#9398AC]">
                      Up next
                    </span>
                    <span className="text-xs font-semibold text-[#F7F4EF] mt-0.5 truncate max-w-[126px]">
                      {nextOccurrence.subject.name}
                    </span>
                    <span
                      className="text-2xl font-normal text-[#FFE3C2] leading-tight mt-0.5 tabular-nums"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      {nextOccurrence.slot.startTime}
                    </span>
                    <span className="text-[10px] text-[#9398AC] truncate max-w-[110px]">
                      {nextOccurrence.slot.room || 'Lecture Hall'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#5AD39A]">
                      Free day
                    </span>
                    <span
                      className="text-3xl font-normal text-[#F7F4EF] leading-tight mt-0.5"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      Calm.
                    </span>
                    <button
                      type="button"
                      onClick={onTogglePomoRun}
                      className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.1] text-[#F7F4EF] text-[10px] font-medium hover:bg-[#F2A65A] hover:text-[#17110A] transition-colors cursor-pointer"
                    >
                      <Play className="w-2.5 h-2.5" />
                      Timer
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* SmartDuke Pastel-Tinted Bento Glance Strip (2-col mobile, 5-col desktop) */}
      <section aria-label="Semester overview cards" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Card 1: Attendance (Sky/Mint wash) */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onNavigate('attendance')}
          className="text-left rounded-[22px] p-4 border border-[#4CC9B8]/25 bg-gradient-to-br from-[#4CC9B8]/[0.14] via-[#131826]/85 to-[#0D111C]/90 flex flex-col justify-between gap-2.5 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#89EFE0]">
              <span className="w-7 h-7 rounded-xl bg-[#4CC9B8]/25 flex items-center justify-center">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#89EFE0]" />
              </span>
              Attend
            </span>
            <span className={`text-[10px] font-semibold ${overallInfo.cls}`}>{overallInfo.text}</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-3xl font-normal text-[#F7F4EF] leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {overallStats.percentage.toFixed(0)}%
            </span>
            <span className="text-[11px] font-mono text-[#9398AC] tabular-nums">
              {overallStats.present}/{overallStats.totalConducted}
            </span>
          </div>
          <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div className={`h-full rounded-full ${overallInfo.bar}`} style={{ width: `${Math.min(100, overallStats.percentage)}%` }} />
          </div>
        </motion.button>

        {/* Card 2: Next Due (Rose/Amber wash) */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onNavigate('calendar')}
          className="text-left rounded-[22px] p-4 border border-[#F28298]/25 bg-gradient-to-br from-[#F28298]/[0.14] via-[#131826]/85 to-[#0D111C]/90 flex flex-col justify-between gap-2.5 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#FFBAC8]">
            <span className="w-7 h-7 rounded-xl bg-[#F28298]/25 flex items-center justify-center">
              <CalendarClock className="w-3.5 h-3.5 text-[#FFBAC8]" />
            </span>
            Next Due
          </span>
          <div>
            <p
              className="text-xl font-normal text-[#F7F4EF] leading-tight line-clamp-1"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {nextDue ? formatFriendlyDate(nextDue.event.startDate) : 'All clear'}
            </p>
            <p className="text-[11px] text-[#CFD2DF]/80 truncate mt-0.5">
              {nextDue ? nextDue.event.title : 'No upcoming deadlines'}
            </p>
          </div>
          <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-[#F28298]" style={{ width: nextDue ? '68%' : '15%' }} />
          </div>
        </motion.button>

        {/* Card 3: Focus (Violet wash) */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onNavigate('study')}
          className="hidden md:flex text-left rounded-[22px] p-4 border border-[#A892F2]/25 bg-gradient-to-br from-[#A892F2]/[0.15] via-[#131826]/85 to-[#0D111C]/90 flex-col justify-between gap-2.5 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#D6CCFF]">
              <span className="w-7 h-7 rounded-xl bg-[#A892F2]/25 flex items-center justify-center">
                <Timer className="w-3.5 h-3.5 text-[#D6CCFF]" />
              </span>
              Focus
            </span>
            <span
              onClick={(e) => {
                e.stopPropagation();
                onResetPomo();
              }}
              className="text-[10px] font-mono text-[#D6CCFF]/80 hover:text-white"
            >
              {pomoCompleted} done
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-3xl font-normal text-[#F7F4EF] leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {formatTimerSeconds(pomoSecondsLeft)}
            </span>
            <span className="text-[11px] text-[#9398AC]">{pomoRunning ? 'live' : 'ready'}</span>
          </div>
          <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-[#A892F2]" style={{ width: `${Math.max(12, timerProgress * 100)}%` }} />
          </div>
        </motion.button>

        {/* Card 4: Checklist (Amber wash) */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onNavigate('study')}
          className="hidden lg:flex text-left rounded-[22px] p-4 border border-[#F2A65A]/25 bg-gradient-to-br from-[#F2A65A]/[0.14] via-[#131826]/85 to-[#0D111C]/90 flex-col justify-between gap-2.5 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#FFD09B]">
            <span className="w-7 h-7 rounded-xl bg-[#F2A65A]/25 flex items-center justify-center">
              <Check className="w-3.5 h-3.5 text-[#FFD09B]" />
            </span>
            Tasks
          </span>
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-3xl font-normal text-[#F7F4EF] leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {doneCount}
            </span>
            <span className="text-[11px] font-mono text-[#9398AC] tabular-nums">
              of {totalTasks} done
            </span>
          </div>
          <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-[#F2A65A]"
              style={{ width: `${totalTasks > 0 ? (doneCount / totalTasks) * 100 : 0}%` }}
            />
          </div>
        </motion.button>

        {/* Card 5: Skipped & Excused (Sky wash) */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onNavigate('schedule')}
          className="hidden lg:flex text-left rounded-[22px] p-4 border border-[#76A9FA]/25 bg-gradient-to-br from-[#76A9FA]/[0.14] via-[#131826]/85 to-[#0D111C]/90 flex-col justify-between gap-2.5 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#BDD7FF]">
              <span className="w-7 h-7 rounded-xl bg-[#76A9FA]/25 flex items-center justify-center">
                <CalendarDays className="w-3.5 h-3.5 text-[#BDD7FF]" />
              </span>
              Excused
            </span>
            <span className="text-[10px] text-[#9398AC]">
              {atRiskCount > 0 ? `${atRiskCount} low` : 'All safe'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-3xl font-normal text-[#F7F4EF] leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {overallStats.cancelledCount + overallStats.medicalLeaveCount}
            </span>
            <span className="text-[11px] text-[#9398AC]">
              {overallStats.cancelledCount} cancel · {overallStats.medicalLeaveCount} ML
            </span>
          </div>
          <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-[#76A9FA]" style={{ width: '55%' }} />
          </div>
        </motion.button>
      </section>

      {/* SmartDuke Horizontal "Your Day" Timeline Strip (desktop/tablet) */}
      <section className="hidden md:block glass-panel rounded-[26px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#76A9FA]/18 border border-[#76A9FA]/30 flex items-center justify-center">
              <Calendar className="w-4 h-4 text-[#BDD7FF]" aria-hidden="true" />
            </span>
            <div>
              <h2
                className="text-2xl font-normal text-[#F7F4EF] leading-none"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Your <span className="italic text-[#CFD2DF]">day.</span>
              </h2>
              <p className="text-[11px] text-[#9398AC] mt-0.5 tabular-nums">
                {dailyOccurrences.length} block{dailyOccurrences.length === 1 ? '' : 's'} · {dayLabel}, {formatFriendlyDate(selectedDate)}
                {nextOccurrence ? ` · next: ${nextOccurrence.subject.name} at ${nextOccurrence.slot.startTime}` : ''}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.1] text-[11px] text-[#9398AC]">
            Tap a block to manage
          </span>
        </div>

        <div className="relative h-24 rounded-2xl bg-[#090C16]/75 border border-white/[0.08] px-3 pt-6 pb-3 overflow-hidden">
          {/* Hour grid lines */}
          {[8, 10, 12, 14, 16, 18].map((hr) => {
            const pct = ((hr * 60 - TL_START) / TL_SPAN) * 100;
            return (
              <div
                key={hr}
                className="absolute top-0 bottom-0 border-l border-white/[0.06]"
                style={{ left: `${pct}%` }}
              >
                <span className="absolute top-1.5 left-1.5 text-[9px] font-mono text-[#6E748B]">
                  {String(hr).padStart(2, '0')}:00
                </span>
              </div>
            );
          })}

          {/* Live time marker */}
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-0.5 bg-[#F28298] z-10 pointer-events-none"
            style={{ left: `${Math.min(99.5, Math.max(0.5, nowTlPct))}%` }}
          >
            <span
              className={`absolute top-1 px-1.5 py-0.5 rounded-md bg-[#F28298] text-[#1D080E] text-[9px] font-mono font-bold leading-none whitespace-nowrap ${
                nowTlPct > 90 ? 'right-1' : nowTlPct < 10 ? 'left-1' : 'left-1/2 -translate-x-1/2'
              }`}
            >
              {liveClockStr}
            </span>
          </div>

          {/* Class blocks */}
          {dailyOccurrences.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#9398AC]">
              Open day — enjoy the calm or catch up on a chapter.
            </div>
          ) : (
            dailyOccurrences.map(({ slot, subject, cancellation }) => {
              const sMin = Math.max(TL_START, timeToMinutes(slot.startTime));
              const eMin = Math.min(TL_END, Math.max(sMin + 40, timeToMinutes(slot.endTime)));
              const leftPct = ((sMin - TL_START) / TL_SPAN) * 100;
              const widthPct = Math.max(8, ((eMin - sMin) / TL_SPAN) * 100);
              const style = SUBJECT_PASTEL[subject.colorKey] ?? SUBJECT_PASTEL.teal;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-7 bottom-2.5 rounded-2xl border px-2.5 py-1.5 text-left flex flex-col justify-center overflow-hidden transition-transform hover:-translate-y-0.5 cursor-pointer ${
                    cancellation
                      ? 'bg-white/[0.03] border-dashed border-white/[0.15] opacity-60 line-through'
                      : `${style.bg} ${style.border}`
                  }`}
                >
                  <span className={`text-[11px] font-semibold truncate ${cancellation ? 'text-[#9398AC]' : style.text}`}>
                    {subject.name}
                  </span>
                  <span className="text-[10px] font-mono text-[#F7F4EF]/75 truncate">
                    {slot.startTime} · {slot.room || 'Hall'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Quick Explore Strip: Shown below timeline on desktop, below daily updates on mobile */}
      <div className="flex flex-col gap-5">
        <motion.section
          aria-label="Quick access spaces"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.16, ease: EASE }}
          className="order-2 md:order-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
        >
          {QUICK_SPACES.map(({ id, label, hint, icon: Icon, accent }) => (
            <motion.button
              key={id}
              type="button"
              whileHover={{ y: -3, scale: 1.015 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onNavigate(id)}
              className="group glass-panel glass-panel-hover rounded-2xl p-3.5 text-left flex flex-col gap-2 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center group-hover:scale-105 transition-transform">
                <Icon className={`w-4 h-4 ${accent}`} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F7F4EF] truncate">{label}</p>
                <p className="text-[10px] text-[#9398AC] truncate mt-0.5">{hint}</p>
              </div>
            </motion.button>
          ))}
        </motion.section>

        {/* Balanced Two-Column All-in-One Workspace (FIRST on mobile after glance cards!) */}
        <div className="order-1 md:order-2 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Today's Classes + Quick Class Updates */}
          <div className="lg:col-span-7 space-y-5">
            <SpotlightCard
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.2, ease: EASE }}
              className="rounded-3xl"
            >
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    className="text-2xl font-normal text-[#F7F4EF] leading-none"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Today&apos;s <span className="italic text-[#FFE3C2]">classes.</span>
                  </h2>
                  <p className="text-xs text-[#9398AC] mt-1">
                    {dayLabel}, {formatFriendlyDate(selectedDate)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => shiftDate(-1)}
                    aria-label="Previous day"
                    className="p-2 border border-white/[0.1] rounded-xl text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </motion.button>
                  <input
                    type="date"
                    aria-label="Select attendance date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) onChangeDate(e.target.value);
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono border border-white/[0.1] rounded-xl text-[#F7F4EF] bg-[#0B0D16]/75 focus:outline-none focus:border-[#F2A65A]/60"
                  />
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => shiftDate(1)}
                    aria-label="Next day"
                    className="p-2 border border-white/[0.1] rounded-xl text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {dailyOccurrences.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-base font-medium text-[#F7F4EF]">
                    Free day — no classes scheduled
                  </p>
                  <p className="text-xs text-[#9398AC] mt-1.5">
                    Enjoy the break or start a calm timer session above.
                  </p>
                  <button
                    type="button"
                    onClick={() => shiftDate(dow === 0 ? 1 : -1)}
                    className="mt-4 px-4 py-2 text-xs font-semibold text-[#F2A65A] border border-[#F2A65A]/40 rounded-xl hover:bg-[#F2A65A]/12 transition-colors cursor-pointer"
                  >
                    {dow === 0 ? 'Jump to Monday' : 'View Previous Day'}
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {dailyOccurrences.map(({ slot, subject, cancellation, record, isExtra }) => {
                    const isCancelled = Boolean(cancellation);
                    const status = record?.status ?? null;
                    return (
                      <li
                        key={slot.id}
                        className={`px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          isCancelled ? 'bg-black/20' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#9398AC] tabular-nums">
                            <span className="font-mono text-[11px]">
                              {slot.startTime}–{slot.endTime}
                            </span>
                            {slot.room && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{slot.room}</span>
                              </>
                            )}
                            {isExtra && (
                              <span className="text-[#F2A65A] font-medium">· Extra class</span>
                            )}
                          </div>
                          <p
                            className={`text-sm font-semibold mt-1 truncate ${
                              isCancelled ? 'text-[#9398AC] line-through' : 'text-[#F7F4EF]'
                            }`}
                          >
                            {subject.name}
                          </p>
                          {cancellation && (
                            <p className="text-xs text-[#F2A65A] mt-0.5">
                              {cancellation.reason === 'Mass Bunk'
                                ? 'Mass bunk happened — excluded from attendance'
                                : `Cancelled (${cancellation.reason}) — doesn't count`}
                            </p>
                          )}
                          {status === 'medical' && !isCancelled && (
                            <p className="text-xs text-[#76A9FA] mt-0.5">
                              Excused leave — doesn&apos;t count against you
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isCancelled && cancellation ? (
                            canManageClassWide ? (
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.94 }}
                                onClick={() => onRestoreCancellation(cancellation.id)}
                                className="px-3 py-1.5 text-xs font-medium text-[#F7F4EF] border border-white/[0.12] bg-white/[0.05] rounded-xl hover:bg-white/[0.1] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Restore
                              </motion.button>
                            ) : (
                              <span className="text-xs text-[#9398AC]">Cancelled</span>
                            )
                          ) : (
                            <>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.88 }}
                                onClick={() =>
                                  onMarkAttendance(
                                    selectedDate,
                                    slot.id,
                                    subject.id,
                                    status === 'present' ? null : 'present'
                                  )
                                }
                                aria-label={`Mark ${subject.name} on ${selectedDate} present`}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                                  status === 'present'
                                    ? 'bg-[#4CC9B8] border-[#4CC9B8] text-[#071312] font-semibold'
                                    : 'bg-white/[0.04] border-white/[0.1] text-[#CFD2DF] hover:border-[#4CC9B8]/60 hover:text-[#F7F4EF]'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                P
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.88 }}
                                onClick={() =>
                                  onMarkAttendance(
                                    selectedDate,
                                    slot.id,
                                    subject.id,
                                    status === 'absent' ? null : 'absent'
                                  )
                                }
                                aria-label={`Mark ${subject.name} on ${selectedDate} absent`}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                                  status === 'absent'
                                    ? 'bg-[#F28298] border-[#F28298] text-[#1D080E] font-semibold'
                                    : 'bg-white/[0.04] border-white/[0.1] text-[#CFD2DF] hover:border-[#F28298]/60 hover:text-[#F7F4EF]'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                A
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.88 }}
                                onClick={() =>
                                  onMarkAttendance(
                                    selectedDate,
                                    slot.id,
                                    subject.id,
                                    status === 'medical' ? null : 'medical'
                                  )
                                }
                                title="Medical or Duty Leave — excused"
                                aria-label={`Mark ${subject.name} on ${selectedDate} medical leave`}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                                  status === 'medical'
                                    ? 'bg-[#76A9FA] border-[#76A9FA] text-[#07101C] font-semibold'
                                    : 'bg-white/[0.04] border-white/[0.1] text-[#CFD2DF] hover:border-[#76A9FA]/60 hover:text-[#F7F4EF]'
                                }`}
                              >
                                <HeartPulse className="w-3.5 h-3.5" aria-hidden="true" />
                                ML
                              </motion.button>
                              {canManageClassWide && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.88 }}
                                  onClick={() => onOpenMassBunk(selectedDate, slot.id)}
                                  aria-label={`Mark ${subject.name} on ${selectedDate} as mass bunk`}
                                  title="Cancel / Mass Bunk"
                                  className="p-2 text-[#9398AC] border border-white/[0.1] bg-white/[0.04] rounded-xl hover:text-[#F2A65A] hover:border-[#F2A65A]/50 transition-colors cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </motion.button>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SpotlightCard>

            <SpotlightCard
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.28, ease: EASE }}
              className="rounded-3xl"
            >
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <div>
                  <h2
                    className="text-2xl font-normal text-[#F7F4EF] leading-none"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Updates <span className="italic text-[#FFBAC8]">&amp; next week.</span>
                  </h2>
                  <p className="text-xs text-[#9398AC] mt-1">
                    Upcoming deadlines, exams, and class updates for the next 7 days.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4CC9B8] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Open Chat
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              {dueAlerts.length > 0 && (
                <div className="px-5 sm:px-6 py-3.5 bg-[#F2A65A]/[0.06] border-b border-white/[0.06] space-y-2">
                  <p className="text-[11px] font-semibold text-[#F2A65A]">Due soon</p>
                  {dueAlerts.slice(0, 3).map(({ event, label }) => (
                    <div key={event.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#F7F4EF] font-medium truncate">{event.title}</span>
                      <span className="text-[#CFD2DF] font-mono tabular-nums shrink-0">{label}</span>
                    </div>
                  ))}
                </div>
              )}
              {latestAnnouncements.length === 0 ? (
                <p className="p-6 text-sm text-[#9398AC]">Nothing posted yet.</p>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {latestAnnouncements.map((ann) => (
                    <li key={ann.id} className="px-5 sm:px-6 py-4 hover:bg-white/[0.03] transition-colors">
                      <div className="flex items-center gap-2 text-xs text-[#9398AC]">
                        {ann.pinned && (
                          <Pin className="w-3 h-3 text-[#F2A65A] shrink-0" aria-hidden="true" />
                        )}
                        <span
                          className={
                            ann.priority === 'urgent' ? 'text-[#F28298] font-semibold' : ''
                          }
                        >
                          {ann.priority === 'urgent' ? 'Important' : ann.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ann.authorName}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#F7F4EF] mt-1">
                        {ann.title}
                      </p>
                      <p className="text-xs text-[#CFD2DF]/80 mt-1 line-clamp-2 leading-relaxed">
                        {ann.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </SpotlightCard>
          </div>

          {/* Right: SmartDuke Day-Notes style Checklist & Subjects */}
          <div className="lg:col-span-5 space-y-5">
            <SpotlightCard
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.24, ease: EASE }}
              className="rounded-3xl"
            >
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <h2
                    className="text-2xl font-normal text-[#F7F4EF] leading-none"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Day <span className="italic text-[#D6CCFF]">notes.</span>
                  </h2>
                  <span className="text-[11px] font-mono text-[#9398AC] tabular-nums">
                    {doneCount}/{totalTasks}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('study')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4CC9B8] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Full List
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {previewTasks.length === 0 ? (
                <p className="p-6 text-xs text-center text-[#9398AC]">All calm — nothing on your list.</p>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  <AnimatePresence initial={false}>
                    {previewTasks.map((task) => (
                      <motion.li
                        layout
                        key={task.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -12 }}
                        className="px-5 py-3.5 hover:bg-white/[0.03] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleTask(task)}
                          className="w-full flex items-start gap-2.5 text-left cursor-pointer"
                        >
                          <motion.span
                            whileTap={{ scale: 0.78 }}
                            className={`mt-0.5 w-4 h-4 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                              task.completed
                                ? 'bg-[#4CC9B8] border-[#4CC9B8] text-[#071312]'
                                : 'border-[#9398AC] hover:border-[#F2A65A]'
                            }`}
                          >
                            {task.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </motion.span>
                          <span
                            className={`text-xs leading-snug ${
                              task.completed
                                ? 'text-[#9398AC] line-through'
                                : 'text-[#F7F4EF]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}

              <form onSubmit={handleQuickTaskSubmit} className="px-4 py-3 border-t border-white/[0.06] flex gap-2">
                <input
                  type="text"
                  value={quickTask}
                  onChange={(e) => setQuickTask(e.target.value)}
                  placeholder="Jot a note or task..."
                  aria-label="Add quick task"
                  className="flex-1 min-w-0 px-3.5 py-2 text-xs border border-white/[0.1] rounded-full bg-[#0B0D16]/75 text-[#F7F4EF] placeholder:text-[#9398AC] focus:outline-none focus:border-[#A892F2]/60"
                />
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.92 }}
                  disabled={!quickTask.trim()}
                  aria-label="Add task"
                  className="w-8 h-8 rounded-full bg-[#A892F2] text-[#0E0A1D] flex items-center justify-center hover:bg-[#BAA6F7] disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </motion.button>
              </form>
            </SpotlightCard>

            <SpotlightCard
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.3, ease: EASE }}
              className="rounded-3xl"
            >
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <h2
                  className="text-2xl font-normal text-[#F7F4EF] leading-none"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Your <span className="italic text-[#89EFE0]">subjects.</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4CC9B8] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Details
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <ul className="divide-y divide-white/[0.06]">
                {subjectRows.map(({ subject, stats }, idx) => {
                  const health = statusMeta(stats.status);
                  const pctWidth = Math.min(100, Math.max(0, stats.percentage));
                  return (
                    <li key={subject.id} className="px-5 sm:px-6 py-3.5 hover:bg-white/[0.03] transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F7F4EF] truncate">
                            {subject.name}
                          </p>
                          <p className="text-xs text-[#9398AC] mt-0.5 tabular-nums">
                            {stats.present} of {stats.totalConducted} conducted
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-semibold font-mono tabular-nums text-[#F7F4EF]">
                            {stats.percentage.toFixed(0)}%
                          </p>
                          <p className={`text-[11px] font-medium ${health.cls}`}>
                            {health.text}
                          </p>
                        </div>
                      </div>
                      <div className="relative h-1.5 w-full bg-white/[0.08] rounded-full mt-2.5 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pctWidth}%` }}
                          transition={{ duration: 0.7, delay: 0.14 + idx * 0.05, ease: EASE }}
                          className={`h-full rounded-full ${health.bar}`}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </SpotlightCard>
          </div>
        </div>
      </div>
    </div>
  );
}
