import { useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  CalendarEventKind,
  ChecklistTask,
  Subject,
  TaskPriority,
} from '../types/domain';
import { formatDateISO, parseDateISO } from '../utils/attendanceMath';
import { formatFriendlyDate } from '../utils/friendlyFormat';
import { buildMonthGrid } from '../utils/studentTools';
import { OFFICIAL_CALENDAR_PDF_PATH } from '../data/academicCalendar2027';

interface CalendarViewProps {
  todayStr: string;
  events: CalendarEvent[];
  subjects: Subject[];
  tasks: ChecklistTask[];
  currentUserId: string;
  canManageClassWide: boolean;
  onAddEvent: (ev: {
    title: string;
    startDate: string;
    endDate: string;
    kind: CalendarEventKind;
    subjectId: string;
    description: string;
    scope: 'class' | 'personal';
  }) => Promise<void> | void;
  onDeleteEvent: (ev: CalendarEvent) => Promise<void> | void;
  onAddTask: (task: {
    title: string;
    subjectId: string;
    dueDate: string;
    priority: TaskPriority;
  }) => Promise<void> | void;
  onToggleTask: (task: ChecklistTask) => Promise<void> | void;
  onDeleteTask: (taskId: string) => Promise<void> | void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const KIND_META: Record<
  CalendarEventKind,
  { label: string; chip: string; dot: string }
> = {
  exam: { label: 'Exam', chip: 'bg-[#F28298]/22 text-[#FFBAC8] border-[#F28298]/35', dot: 'bg-[#F28298]' },
  assignment: { label: 'Assignment', chip: 'bg-[#F2A65A]/22 text-[#FFD09B] border-[#F2A65A]/35', dot: 'bg-[#F2A65A]' },
  holiday: { label: 'Holiday', chip: 'bg-[#5AD39A]/20 text-[#A2F0C8] border-[#5AD39A]/35', dot: 'bg-[#5AD39A]' },
  fest: { label: 'Fest', chip: 'bg-[#4CC9B8]/20 text-[#89EFE0] border-[#4CC9B8]/35', dot: 'bg-[#4CC9B8]' },
  academic: { label: 'College', chip: 'bg-[#A892F2]/20 text-[#D6CCFF] border-[#A892F2]/35', dot: 'bg-[#A892F2]' },
};

type CalendarMode = 'month' | 'week' | 'day';

function getWeekDates(anchorStr: string): string[] {
  const d = parseDateISO(anchorStr);
  const dow = d.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const c = new Date(d.getTime());
    c.setDate(d.getDate() + i);
    return formatDateISO(c);
  });
}

export function CalendarView({
  todayStr,
  events,
  subjects,
  tasks,
  currentUserId,
  canManageClassWide,
  onAddEvent,
  onDeleteEvent,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}: CalendarViewProps) {
  const initialDate = new Date(`${todayStr}T12:00:00`);
  const [mode, setMode] = useState<CalendarMode>('month');
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [anchorDate, setAnchorDate] = useState(todayStr);

  // Add event modal (Google Calendar click-any-day style)
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [kind, setKind] = useState<CalendarEventKind>('assignment');
  const [subjectId, setSubjectId] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'class' | 'personal'>('personal');
  const [formError, setFormError] = useState('');

  // Excel-style Personal Reminders inline add row
  const [remSubjectId, setRemSubjectId] = useState('');
  const [remText, setRemText] = useState('');
  const [remDueDate, setRemDueDate] = useState(todayStr);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const gridCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);

  function openAddForDate(dateStr: string) {
    setStartDate(dateStr);
    setEndDate(dateStr);
    setTitle('');
    setDescription('');
    setFormError('');
    setScope(canManageClassWide ? 'class' : 'personal');
    setModalOpen(true);
  }

  function shiftView(delta: number) {
    if (mode === 'month') {
      const d = new Date(viewYear, viewMonth + delta, 1);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    } else if (mode === 'week') {
      const d = parseDateISO(anchorDate);
      d.setDate(d.getDate() + delta * 7);
      setAnchorDate(formatDateISO(d));
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    } else {
      const d = parseDateISO(anchorDate);
      d.setDate(d.getDate() + delta);
      setAnchorDate(formatDateISO(d));
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
  }

  function jumpToDate(dateStr: string) {
    const d = parseDateISO(dateStr);
    setAnchorDate(dateStr);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  async function handleEventSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 2) {
      setFormError('Title must be at least 2 characters.');
      return;
    }
    const resolvedEnd = endDate && endDate >= startDate ? endDate : startDate;
    await onAddEvent({
      title: title.trim(),
      startDate,
      endDate: resolvedEnd,
      kind,
      subjectId,
      description: description.trim(),
      scope: canManageClassWide ? scope : 'personal',
    });
    setModalOpen(false);
    jumpToDate(startDate);
  }

  async function handleAddReminderRow(e: FormEvent) {
    e.preventDefault();
    if (!remText.trim()) return;
    await onAddTask({
      title: remText.trim(),
      subjectId: remSubjectId,
      dueDate: remDueDate,
      priority: 'normal',
    });
    setRemText('');
  }

  const eventsOnDate = (dateStr: string) =>
    events.filter((ev) => dateStr >= ev.startDate && dateStr <= (ev.endDate || ev.startDate));

  const sortedTasks = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      }),
    [tasks]
  );

  const headerLabel =
    mode === 'month'
      ? `${MONTH_NAMES[viewMonth]} ${viewYear}`
      : mode === 'week'
      ? `${formatFriendlyDate(weekDates[0])} – ${formatFriendlyDate(weekDates[6])}`
      : formatFriendlyDate(anchorDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-normal italic text-[#F7F4EF] tracking-tight leading-tight"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Planner.
          </h1>
          <p className="text-xs sm:text-sm text-[#9398AC] mt-1">
            Tap any date to add your own task, reminder, or plan — college exams &amp; assignments appear automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={OFFICIAL_CALENDAR_PDF_PATH}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CFD2DF] bg-white/[0.05] border border-white/[0.1] rounded-xl hover:text-[#F7F4EF] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#4CC9B8]" aria-hidden="true" />
            Academic PDF
          </a>
          <button
            type="button"
            onClick={() => openAddForDate(anchorDate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Create
          </button>
        </div>
      </div>

      {/* Full-Width Google Calendar Style View (NO Today box, NO Upcoming Milestones box) */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToDate(todayStr)}
              className="px-3 py-1.5 text-xs font-medium border border-white/[0.12] rounded-xl text-[#F7F4EF] hover:bg-white/[0.07] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftView(-1)}
              aria-label="Previous"
              className="p-1.5 rounded-xl border border-white/[0.1] text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.07] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => shiftView(1)}
              aria-label="Next"
              className="p-1.5 rounded-xl border border-white/[0.1] text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.07] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h2 className="text-base font-semibold text-[#F7F4EF] ml-1 whitespace-nowrap">
              {headerLabel}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToDate('2027-03-09')}
              className="px-2.5 py-1 text-xs rounded-lg border border-[#F28298]/30 text-[#FFBAC8] hover:bg-[#F28298]/10 cursor-pointer"
            >
              Midsems
            </button>
            <button
              type="button"
              onClick={() => jumpToDate('2027-04-26')}
              className="px-2.5 py-1 text-xs rounded-lg border border-[#F2A65A]/30 text-[#FFD09B] hover:bg-[#F2A65A]/10 cursor-pointer"
            >
              Endsems
            </button>
            <div className="flex items-center gap-0.5 p-1 bg-[#0B0D16]/75 border border-white/[0.1] rounded-xl">
              {(['month', 'week', 'day'] as CalendarMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-1 text-xs font-medium capitalize rounded-lg transition-colors cursor-pointer ${
                    mode === m
                      ? 'bg-[#4CC9B8] text-[#071312] font-semibold'
                      : 'text-[#9398AC] hover:text-[#F7F4EF]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MONTH VIEW */}
        {mode === 'month' && (
          <>
            <div className="grid grid-cols-7 border-b border-white/[0.08] bg-[#0B0D16]/50">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="py-2.5 text-center text-[11px] font-semibold text-[#9398AC]">
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-white/[0.06]">
              {gridCells.map((cell) => {
                const dayEvents = eventsOnDate(cell.dateStr);
                const isToday = cell.dateStr === todayStr;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => openAddForDate(cell.dateStr)}
                    className={`min-h-[82px] sm:min-h-[108px] p-1.5 sm:p-2 text-left flex flex-col gap-1 hover:bg-white/[0.04] transition-colors cursor-pointer ${
                      !cell.inCurrentMonth ? 'opacity-35' : ''
                    }`}
                  >
                    <span
                      className={`text-xs font-mono tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-[#4CC9B8] text-[#071312] font-bold'
                          : 'text-[#CFD2DF]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="space-y-1 w-full overflow-hidden">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-0.5 rounded-md border text-[10px] leading-tight truncate ${KIND_META[ev.kind].chip}`}
                        >
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 3 && (
                        <span className="block text-[10px] font-mono text-[#9398AC] px-1">
                          +{dayEvents.length - 3} more
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* WEEK VIEW */}
        {mode === 'week' && (
          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 min-w-[760px] divide-x divide-white/[0.06]">
              {weekDates.map((dStr, idx) => {
                const dayEvents = eventsOnDate(dStr);
                const isToday = dStr === todayStr;
                const dNum = parseDateISO(dStr).getDate();
                return (
                  <div
                    key={dStr}
                    onClick={() => openAddForDate(dStr)}
                    className={`min-h-[260px] p-3 flex flex-col gap-2 hover:bg-white/[0.03] cursor-pointer ${
                      isToday ? 'bg-[#4CC9B8]/[0.05]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                      <span className="text-[11px] font-medium text-[#9398AC]">{WEEKDAYS[idx]}</span>
                      <span
                        className={`text-xs font-mono w-6 h-6 rounded-full flex items-center justify-center ${
                          isToday ? 'bg-[#4CC9B8] text-[#071312] font-bold' : 'text-[#F7F4EF]'
                        }`}
                      >
                        {dNum}
                      </span>
                    </div>
                    <div className="space-y-1.5 flex-1">
                      {dayEvents.map((ev) => {
                        const sub = ev.subjectId ? subjectMap.get(ev.subjectId) : null;
                        return (
                          <div
                            key={ev.id}
                            className={`p-2 rounded-xl border text-[11px] space-y-0.5 ${KIND_META[ev.kind].chip}`}
                          >
                            <p className="font-semibold leading-snug">{ev.title}</p>
                            {sub && <p className="opacity-80 text-[10px]">{sub.name}</p>}
                          </div>
                        );
                      })}
                      {dayEvents.length === 0 && (
                        <p className="text-[10px] text-[#6E748B] pt-2">Tap to add</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DAY VIEW */}
        {mode === 'day' && (
          <div className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-[#CFD2DF]">
                {eventsOnDate(anchorDate).length} event{eventsOnDate(anchorDate).length === 1 ? '' : 's'} on {formatFriendlyDate(anchorDate)}
              </p>
              <button
                type="button"
                onClick={() => openAddForDate(anchorDate)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#4CC9B8]/15 border border-[#4CC9B8]/40 text-[#4CC9B8] rounded-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add to this day
              </button>
            </div>
            {eventsOnDate(anchorDate).length === 0 ? (
              <p className="py-10 text-center text-xs text-[#9398AC]">
                Open day — tap Add to drop a personal task, study block, or reminder.
              </p>
            ) : (
              <ul className="space-y-2">
                {eventsOnDate(anchorDate).map((ev) => {
                  const sub = ev.subjectId ? subjectMap.get(ev.subjectId) : null;
                  const canDelete =
                    ev.source !== 'official-pdf' &&
                    ((ev.scope === 'personal' && ev.ownerId === currentUserId) ||
                      (ev.scope === 'class' && canManageClassWide));
                  return (
                    <li
                      key={ev.id}
                      className={`rounded-2xl border p-4 flex items-start justify-between gap-3 ${KIND_META[ev.kind].chip}`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs opacity-85">
                          {KIND_META[ev.kind].label}
                          {sub ? ` · ${sub.name}` : ''}
                          {ev.scope === 'personal' ? ' · Personal' : ' · College'}
                        </p>
                        <p className="text-sm font-semibold text-[#F7F4EF] mt-0.5">{ev.title}</p>
                        {ev.description && (
                          <p className="text-xs opacity-85 mt-1">{ev.description}</p>
                        )}
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev)}
                          aria-label={`Delete ${ev.title}`}
                          className="p-1.5 rounded-lg hover:bg-black/25 text-[#F87171] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Quiet color legend */}
        <div className="px-5 py-3 border-t border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9398AC]">
          {(Object.keys(KIND_META) as CalendarEventKind[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${KIND_META[k].dot}`} aria-hidden="true" />
              {KIND_META[k].label}
            </span>
          ))}
        </div>
      </section>

      {/* Excel-Style Personal Reminders Sheet: Subject | What It Is | Due Date | Review */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#F7F4EF]">Personal Reminders</h2>
            <p className="text-xs text-[#9398AC] mt-0.5">
              Simple spreadsheet view — Subject, what needs to be done, due date, and review tick.
            </p>
          </div>
          <span className="text-xs font-mono text-[#9398AC] tabular-nums">
            {sortedTasks.filter((t) => !t.completed).length} pending
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-[#0B0D16]/70 border-b border-white/[0.1] text-xs font-semibold text-[#CFD2DF]">
                <th className="py-2.5 px-4 border-r border-white/[0.06] w-[28%]">Subject</th>
                <th className="py-2.5 px-4 border-r border-white/[0.06] w-[38%]">What it is</th>
                <th className="py-2.5 px-4 border-r border-white/[0.06] w-[18%]">Due date</th>
                <th className="py-2.5 px-4 w-[16%] text-center">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {sortedTasks.map((task) => {
                const subName = task.subjectId
                  ? subjectMap.get(task.subjectId)?.name ?? 'General'
                  : 'General';
                return (
                  <tr
                    key={task.id}
                    className={`hover:bg-white/[0.03] transition-colors ${
                      task.completed ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 border-r border-white/[0.06] text-[#CFD2DF] font-medium">
                      {subName}
                    </td>
                    <td
                      className={`py-2.5 px-4 border-r border-white/[0.06] text-[#F7F4EF] ${
                        task.completed ? 'line-through text-[#9398AC]' : ''
                      }`}
                    >
                      {task.title}
                    </td>
                    <td className="py-2.5 px-4 border-r border-white/[0.06] font-mono tabular-nums text-[#9398AC]">
                      {task.dueDate ? formatFriendlyDate(task.dueDate) : '—'}
                    </td>
                    <td className="py-2 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleTask(task)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                            task.completed
                              ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/50 text-[#4CC9B8]'
                              : 'border-white/[0.12] text-[#CFD2DF] hover:border-[#F2A65A]/50'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {task.completed ? 'Done' : 'Pending'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1 text-[#8B90A3] hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sortedTasks.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#8B90A3]">
                    No reminders yet — add one right in the row below.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Inline Add Reminder Row (button list for subject, zero dropdowns!) */}
        <form onSubmit={handleAddReminderRow} className="p-4 border-t border-white/[0.08] bg-[#0B0D16]/45 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRemSubjectId('')}
              className={`px-2.5 py-1 text-[11px] rounded-lg border cursor-pointer ${
                remSubjectId === ''
                  ? 'bg-[#A892F2]/25 border-[#A892F2]/60 text-[#F7F4EF] font-medium'
                  : 'border-white/[0.08] text-[#9398AC]'
              }`}
            >
              General
            </button>
            {subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setRemSubjectId(s.id)}
                className={`px-2.5 py-1 text-[11px] rounded-lg border cursor-pointer ${
                  remSubjectId === s.id
                    ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/55 text-[#F7F4EF] font-medium'
                    : 'border-white/[0.08] text-[#9398AC]'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={remText}
              onChange={(e) => setRemText(e.target.value)}
              placeholder="What do you need to remember?"
              className="flex-1 min-w-0 px-3 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#8B90A3]"
            />
            <input
              type="date"
              value={remDueDate}
              onChange={(e) => setRemDueDate(e.target.value)}
              className="px-3 py-2 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
            />
            <button
              type="submit"
              disabled={!remText.trim()}
              className="inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-semibold bg-[#F2A65A] text-[#17110A] rounded-xl hover:bg-[#F5B777] disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>
          </div>
        </form>
      </section>

      {/* Google Calendar Style Create Event Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setModalOpen(false)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleEventSubmit}
              className="w-full max-w-lg glass-panel-strong rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#F7F4EF]">
                    Add to Calendar
                  </h2>
                  <p className="text-xs text-[#9398AC]">
                    {formatFriendlyDate(startDate)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close"
                  className="p-1.5 text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                autoFocus
                placeholder="Add title (task, reminder, exam, assignment...)"
                className="w-full px-3.5 py-2.5 text-sm border border-white/[0.12] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="block text-[11px] text-[#9398AC] mb-1">Start date</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (endDate < e.target.value) setEndDate(e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-[#9398AC] mb-1">End date</span>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] text-[#9398AC]">Type</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(KIND_META) as CalendarEventKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      className={`px-3 py-1 text-xs rounded-xl border cursor-pointer ${
                        kind === k
                          ? KIND_META[k].chip + ' font-semibold'
                          : 'border-white/[0.08] text-[#9398AC]'
                      }`}
                    >
                      {KIND_META[k].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] text-[#9398AC]">Subject (optional)</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubjectId('')}
                    className={`px-2.5 py-1 text-[11px] rounded-xl border cursor-pointer ${
                      subjectId === ''
                        ? 'bg-white/[0.14] border-white/[0.3] text-[#F7F4EF] font-medium'
                        : 'border-white/[0.08] text-[#9398AC]'
                    }`}
                  >
                    General
                  </button>
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSubjectId(s.id)}
                      className={`px-2.5 py-1 text-[11px] rounded-xl border cursor-pointer ${
                        subjectId === s.id
                          ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/55 text-[#F7F4EF] font-medium'
                          : 'border-white/[0.08] text-[#9398AC]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes, room, or submission details (optional)"
                className="w-full px-3 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
              />

              {canManageClassWide && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScope('personal')}
                    className={`flex-1 py-1.5 text-xs rounded-xl border cursor-pointer ${
                      scope === 'personal'
                        ? 'bg-[#A892F2]/20 border-[#A892F2]/55 text-[#F7F4EF] font-medium'
                        : 'border-white/[0.08] text-[#9398AC]'
                    }`}
                  >
                    Only me
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('class')}
                    className={`flex-1 py-1.5 text-xs rounded-xl border cursor-pointer ${
                      scope === 'class'
                        ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/55 text-[#F7F4EF] font-medium'
                        : 'border-white/[0.08] text-[#9398AC]'
                    }`}
                  >
                    Whole class
                  </button>
                </div>
              )}

              {formError && <p className="text-xs text-[#F87171]">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 text-xs text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] cursor-pointer"
                >
                  Save
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
