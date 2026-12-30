import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  CalendarEventKind,
  Subject,
} from '../types/domain';
import { formatDateISO, parseDateISO } from '../utils/attendanceMath';
import { formatFriendlyDate } from '../utils/friendlyFormat';
import { playDone, playTap } from '../utils/focusFeedback';
import { buildMonthGrid } from '../utils/studentTools';
import { OFFICIAL_CALENDAR_PDF_PATH } from '../data/academicCalendar2027';
import type { GoogleCalendarEventItem } from '../utils/googleWorkspace';

export interface CalendarViewProps {
  todayStr: string;
  events: CalendarEvent[];
  subjects: Subject[];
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
  onUpdateEvent?: (ev: CalendarEvent) => Promise<void> | void;
  onDeleteEvent: (ev: CalendarEvent) => Promise<void> | void;
  googleAllowed?: boolean;
  googleConnected?: boolean;
  googleLoading?: boolean;
  googleError?: string | null;
  googleEvents?: GoogleCalendarEventItem[];
  onConnectGoogle?: () => Promise<void> | void;
  onRefreshGoogle?: () => Promise<void> | void;
  onAddGoogleEvent?: (ev: {
    summary: string;
    startDate: string;
    endDate: string;
    description?: string;
  }) => Promise<void> | void;
  onDeleteGoogleEvent?: (eventId: string) => Promise<void> | void;
  embedded?: boolean;
  displayMode?: 'month' | 'timeline';
  headerRight?: React.ReactNode;
}

type UnifiedCalendarEvent =
  | (CalendarEvent & { isGoogle?: false })
  | {
      id: string;
      title: string;
      startDate: string;
      endDate: string;
      kind: CalendarEventKind;
      subjectId: string;
      description: string;
      ownerId: string;
      scope: 'personal';
      source: 'google';
      isGoogle: true;
      googleEventId: string;
      htmlLink?: string;
    };

function GoogleLogoIcon() {
  return (
    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const KIND_META: Record<CalendarEventKind, { label: string; bg: string; color: string; dot: string }> = {
  exam: { label: 'Exam', bg: 'rgba(242, 130, 152, 0.18)', color: '#ffb8c6', dot: '#f28298' },
  assignment: { label: 'Assignment', bg: 'rgba(242, 166, 90, 0.18)', color: '#ffd09b', dot: '#f2a65a' },
  holiday: { label: 'Holiday', bg: 'rgba(90, 211, 154, 0.18)', color: '#a2f0c8', dot: '#5ad39a' },
  fest: { label: 'Fest', bg: 'rgba(76, 201, 184, 0.18)', color: '#89efe0', dot: '#4cc9b8' },
  academic: { label: 'College', bg: 'rgba(168, 146, 242, 0.18)', color: '#d6ccff', dot: '#a892f2' },
};

export function CalendarView({
  todayStr,
  events,
  subjects,
  currentUserId,
  canManageClassWide,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
  googleAllowed = false,
  googleConnected = false,
  googleLoading = false,
  googleError = null,
  googleEvents = [],
  onConnectGoogle,
  onRefreshGoogle,
  onAddGoogleEvent,
  onDeleteGoogleEvent,
  embedded = false,
  displayMode = 'month',
  headerRight,
}: CalendarViewProps) {
  const initialDate = new Date(`${todayStr}T12:00:00`);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [timelineKindFilter, setTimelineKindFilter] = useState<'all' | CalendarEventKind | 'google'>('all');
  const [selectedDayEvents, setSelectedDayEvents] = useState<{ dateStr: string; items: UnifiedCalendarEvent[] } | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollKeyRef = useRef<string | null>(null);

  // Add / Edit event modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [kind, setKind] = useState<CalendarEventKind>('assignment');
  const [subjectId, setSubjectId] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'class' | 'personal'>('personal');
  const [formError, setFormError] = useState('');

  // Confirm delete for Google Calendar event
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string; dateLabel: string } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const isGoogleActive = googleAllowed && googleConnected;
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const gridCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const canEditEvent = (ev: UnifiedCalendarEvent): ev is CalendarEvent & { isGoogle?: false } =>
    !ev.isGoogle &&
    Boolean(onUpdateEvent) &&
    ev.source !== 'official-pdf' &&
    ((ev.scope === 'personal' && ev.ownerId === currentUserId) ||
      (ev.scope === 'class' && canManageClassWide));

  function openAddForDate(dateStr: string) {
    playTap();
    setEditingEvent(null);
    setStartDate(dateStr);
    setEndDate(dateStr);
    setKind('assignment');
    setSubjectId('');
    setTitle('');
    setDescription('');
    setFormError('');
    setScope(canManageClassWide ? 'class' : 'personal');
    setModalOpen(true);
  }

  function openEditForEvent(ev: CalendarEvent) {
    playTap();
    setSelectedDayEvents(null);
    setEditingEvent(ev);
    setTitle(ev.title);
    setStartDate(ev.startDate);
    setEndDate(ev.endDate || ev.startDate);
    setKind(ev.kind);
    setSubjectId(ev.subjectId || '');
    setDescription(ev.description || '');
    setScope(ev.scope);
    setFormError('');
    setModalOpen(true);
  }

  function shiftMonth(delta: number) {
    playTap();
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    if (displayMode === 'timeline') {
      pendingScrollKeyRef.current = `month-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
  }

  function jumpToDate(dateStr: string) {
    playTap();
    const d = parseDateISO(dateStr);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    if (displayMode === 'timeline') {
      pendingScrollKeyRef.current = `date-${dateStr}`;
    }
  }

  async function handleEventSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 2) {
      setFormError('Title must be at least 2 characters.');
      return;
    }
    const resolvedEnd = endDate && endDate >= startDate ? endDate : startDate;
    if (editingEvent && onUpdateEvent) {
      await onUpdateEvent({
        ...editingEvent,
        title: title.trim(),
        startDate,
        endDate: resolvedEnd,
        kind,
        subjectId,
        description: description.trim(),
      });
      playDone(1);
      setEditingEvent(null);
      setModalOpen(false);
      jumpToDate(startDate);
      return;
    }
    const effectiveScope = canManageClassWide ? scope : 'personal';
    if (effectiveScope === 'personal' && isGoogleActive && onAddGoogleEvent) {
      await onAddGoogleEvent({
        summary: title.trim(),
        startDate,
        endDate: resolvedEnd,
        description: description.trim(),
      });
    } else {
      await onAddEvent({
        title: title.trim(),
        startDate,
        endDate: resolvedEnd,
        kind,
        subjectId,
        description: description.trim(),
        scope: effectiveScope,
      });
    }
    playDone(1);
    setModalOpen(false);
    jumpToDate(startDate);
  }

  async function handleConfirmDeleteAction() {
    if (!confirmDelete) return;
    setConfirmBusy(true);
    try {
      await onDeleteGoogleEvent?.(confirmDelete.id);
      setConfirmDelete(null);
      setSelectedDayEvents(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  const unifiedEvents = useMemo<UnifiedCalendarEvent[]>(() => {
    const mappedGoogle: UnifiedCalendarEvent[] = googleAllowed
      ? googleEvents.map((ev) => ({
          id: `gcal_${ev.id}`,
          googleEventId: ev.id,
          title: ev.summary,
          startDate: ev.startDate,
          endDate: ev.endDate || ev.startDate,
          kind: 'academic',
          subjectId: '',
          description: ev.description,
          ownerId: currentUserId,
          scope: 'personal',
          source: 'google',
          isGoogle: true,
          htmlLink: ev.htmlLink,
        }))
      : [];
    return [...events.map((e) => ({ ...e, isGoogle: false as const })), ...mappedGoogle];
  }, [events, googleEvents, currentUserId, googleAllowed]);

  const eventsOnDate = (dateStr: string) =>
    unifiedEvents.filter((ev) => dateStr >= ev.startDate && dateStr <= (ev.endDate || ev.startDate));

  const timelineCounts = useMemo(() => {
    const counts: Record<'all' | CalendarEventKind | 'google', number> = {
      all: unifiedEvents.length,
      exam: 0,
      assignment: 0,
      holiday: 0,
      fest: 0,
      academic: 0,
      google: 0,
    };
    for (const ev of unifiedEvents) {
      if (ev.isGoogle) counts.google += 1;
      else counts[ev.kind] += 1;
    }
    return counts;
  }, [unifiedEvents]);

  // Build Google Calendar-style chronological timeline containing ONLY days with events
  const timelineMonths = useMemo(() => {
    const filteredEvents = unifiedEvents.filter((ev) => {
      if (timelineKindFilter === 'all') return true;
      if (timelineKindFilter === 'google') return Boolean(ev.isGoogle);
      return !ev.isGoogle && ev.kind === timelineKindFilter;
    });
    const byDate = new Map<string, UnifiedCalendarEvent[]>();
    const addToDate = (dStr: string, ev: UnifiedCalendarEvent) => {
      const list = byDate.get(dStr);
      if (list) {
        if (!list.some((x) => x.id === ev.id)) list.push(ev);
      } else {
        byDate.set(dStr, [ev]);
      }
    };

    const sorted = [...filteredEvents].sort(
      (a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)
    );

    for (const ev of sorted) {
      addToDate(ev.startDate, ev);
      // If a multi-day event is actively ongoing today, surface it under Today as well
      const end = ev.endDate || ev.startDate;
      if (end > ev.startDate && todayStr > ev.startDate && todayStr <= end) {
        addToDate(todayStr, ev);
      }
    }

    const datesSorted = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    const groups: Array<{
      monthKey: string;
      monthLabel: string;
      year: number;
      month: number;
      days: Array<{
        dateStr: string;
        dayNum: number;
        weekdayShort: string;
        monthShort: string;
        isToday: boolean;
        items: UnifiedCalendarEvent[];
      }>;
    }> = [];

    const wdFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
    const monFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });

    for (const dateStr of datesSorted) {
      const d = parseDateISO(dateStr);
      const y = d.getFullYear();
      const m = d.getMonth();
      const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
      const items = (byDate.get(dateStr) ?? []).sort((a, b) => a.title.localeCompare(b.title));
      let group = groups[groups.length - 1];
      if (!group || group.monthKey !== monthKey) {
        group = {
          monthKey,
          monthLabel: `${MONTH_NAMES[m]} ${y}`,
          year: y,
          month: m,
          days: [],
        };
        groups.push(group);
      }
      group.days.push({
        dateStr,
        dayNum: d.getDate(),
        weekdayShort: wdFmt.format(d).toUpperCase(),
        monthShort: monFmt.format(d).toUpperCase(),
        isToday: dateStr === todayStr,
        items,
      });
    }

    return groups;
  }, [unifiedEvents, timelineKindFilter, todayStr]);

  useEffect(() => {
    if (displayMode !== 'timeline') return;
    const container = timelineScrollRef.current;
    if (!container) return;

    const targetKey = pendingScrollKeyRef.current;
    pendingScrollKeyRef.current = null;

    let el: HTMLElement | null = null;
    if (targetKey) {
      if (targetKey.startsWith('date-')) {
        const dStr = targetKey.slice(5);
        el = container.querySelector<HTMLElement>(`[data-tl-date="${dStr}"]`);
        if (!el) {
          const mKey = dStr.slice(0, 7);
          el = container.querySelector<HTMLElement>(`[data-tl-month="${mKey}"]`);
        }
      } else if (targetKey.startsWith('month-')) {
        const mKey = targetKey.slice(6);
        el = container.querySelector<HTMLElement>(`[data-tl-month="${mKey}"]`);
      }
    } else {
      const currentMonthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
      el =
        container.querySelector<HTMLElement>(`[data-tl-date="${todayStr}"]`) ||
        container.querySelector<HTMLElement>(`[data-tl-month="${currentMonthKey}"]`);
    }

    if (el) {
      el.scrollIntoView({ behavior: targetKey ? 'smooth' : 'auto', block: 'start' });
    }
  }, [displayMode, viewYear, viewMonth, todayStr, timelineMonths]);

  const formatSpanMeta = (ev: UnifiedCalendarEvent, currentDayStr: string) => {
    const end = ev.endDate || ev.startDate;
    if (end <= ev.startDate) return null;
    const startMs = parseDateISO(ev.startDate).getTime();
    const endMs = parseDateISO(end).getTime();
    const daysCount = Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1);
    const shortStart = formatFriendlyDate(ev.startDate);
    const shortEnd = formatFriendlyDate(end);
    if (currentDayStr > ev.startDate && currentDayStr <= end) {
      return `Ongoing · ${shortStart} – ${shortEnd} (${daysCount}d)`;
    }
    return `${shortStart} – ${shortEnd} (${daysCount} days)`;
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full">
      <section className={`f-card flex flex-col flex-1 min-h-0 overflow-hidden ${embedded ? '!p-0 !border-0 !bg-transparent !shadow-none gap-2.5' : '!p-3 sm:!p-4 gap-2.5'}`}>
        {/* Month Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2
              className="text-[22px] sm:text-[26px] font-bold leading-none whitespace-nowrap"
              style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
            >
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <button
              type="button"
              onClick={() => jumpToDate(todayStr)}
              className="text-[12.5px] font-semibold underline underline-offset-4 cursor-pointer"
              style={{ color: 'var(--sun)' }}
            >
              Today
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {headerRight}

            <button
              type="button"
              onClick={() => jumpToDate('2027-03-09')}
              className="f-btn !min-h-[34px] !px-2.5 text-[12px]"
            >
              Midsems
            </button>
            <button
              type="button"
              onClick={() => jumpToDate('2027-04-26')}
              className="f-btn !min-h-[34px] !px-2.5 text-[12px]"
            >
              Endsems
            </button>

            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="f-ic !w-9 !h-9"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="f-ic !w-9 !h-9"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {googleAllowed && (!googleConnected && onConnectGoogle ? (
              <button
                type="button"
                onClick={onConnectGoogle}
                className="inline-flex items-center gap-1.5 px-3 min-h-[34px] text-[12px] font-semibold bg-white text-[#1F1F1F] rounded-full hover:bg-[#F3F4F6] cursor-pointer"
              >
                <GoogleLogoIcon />
                Connect
              </button>
            ) : googleConnected ? (
              <button
                type="button"
                onClick={onRefreshGoogle}
                disabled={googleLoading}
                className="f-btn !min-h-[34px] !px-3 text-[12px]"
                title="Sync Google Calendar"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${googleLoading ? 'animate-spin' : ''}`} />
                Synced
              </button>
            ) : null)}

            <a
              href={OFFICIAL_CALENDAR_PDF_PATH}
              target="_blank"
              rel="noopener noreferrer"
              className="f-btn !min-h-[34px] !px-3 text-[12px]"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">PDF</span>
            </a>

            <button
              type="button"
              onClick={() => openAddForDate(formatDateISO(new Date(`${todayStr}T12:00:00`)))}
              className="f-btn f-btn-hot !min-h-[36px] !px-3.5 text-[13px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Event
            </button>
          </div>
        </div>

        {googleAllowed && googleError && (
          <div
            className="px-3 py-1.5 rounded-xl text-[12px] flex items-center justify-between gap-2 shrink-0"
            style={{ background: 'rgba(242, 130, 152, 0.14)', color: '#ffb8c6', border: '1px solid rgba(242, 130, 152, 0.3)' }}
          >
            <span className="truncate">{googleError}</span>
            {onConnectGoogle && (
              <button
                type="button"
                onClick={onConnectGoogle}
                className="px-2.5 py-0.5 rounded-full bg-white text-[#1F1F1F] font-semibold text-[11px] shrink-0 cursor-pointer"
              >
                Reconnect
              </button>
            )}
          </div>
        )}

        {displayMode === 'timeline' ? (
          /* Google Calendar-style Timeline View (Only Days With Events + Category Filter Chips) */
          <div className="flex flex-col flex-1 min-h-0 gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playTap();
                  setTimelineKindFilter('all');
                }}
                className="f-btn !min-h-[30px] !px-2.5 text-[11.5px] shrink-0"
                style={
                  timelineKindFilter === 'all'
                    ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                    : undefined
                }
              >
                All · {timelineCounts.all}
              </button>
              {(Object.keys(KIND_META) as CalendarEventKind[]).map((k) => {
                const active = timelineKindFilter === k;
                const count = timelineCounts[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      playTap();
                      setTimelineKindFilter(k);
                    }}
                    className="f-btn !min-h-[30px] !px-2.5 text-[11.5px] shrink-0"
                    style={
                      active
                        ? {
                            background: KIND_META[k].bg,
                            color: KIND_META[k].color,
                            borderColor: KIND_META[k].dot,
                          }
                        : undefined
                    }
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: KIND_META[k].dot }} />
                    {KIND_META[k].label} · {count}
                  </button>
                );
              })}
              {isGoogleActive && (
                <button
                  type="button"
                  onClick={() => {
                    playTap();
                    setTimelineKindFilter('google');
                  }}
                  className="f-btn !min-h-[30px] !px-2.5 text-[11.5px] shrink-0"
                  style={
                    timelineKindFilter === 'google'
                      ? { background: 'rgba(66, 133, 244, 0.2)', color: '#bfdbfe', borderColor: '#4285F4' }
                      : undefined
                  }
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4285F4] shrink-0" />
                  Google · {timelineCounts.google}
                </button>
              )}
            </div>

            <div
              ref={timelineScrollRef}
              className="flex flex-col flex-1 min-h-0 rounded-2xl overflow-y-auto"
              style={{ border: '1px solid var(--line)', background: 'var(--card)' }}
            >
              {timelineMonths.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-10 text-center">
                  <p className="text-[14px]" style={{ color: 'var(--mute)' }}>
                    {timelineKindFilter === 'all'
                      ? 'No events scheduled yet.'
                      : `No ${timelineKindFilter === 'google' ? 'Google' : KIND_META[timelineKindFilter].label.toLowerCase()} events found.`}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {timelineKindFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setTimelineKindFilter('all')}
                        className="f-btn !min-h-[36px] !px-4 text-[13px]"
                      >
                        Reset filter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddForDate(todayStr)}
                      className="f-btn f-btn-hot !min-h-[36px] !px-4 text-[13px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add event
                    </button>
                  </div>
                </div>
              ) : (
              timelineMonths.map((group) => (
                <div key={group.monthKey} data-tl-month={group.monthKey} className="scroll-mt-0">
                  <div
                    className="sticky top-0 z-10 px-4 py-2 text-[11.5px] font-bold uppercase tracking-[0.08em] backdrop-blur-sm flex items-center justify-between"
                    style={{
                      background: 'color-mix(in srgb, var(--well) 92%, transparent)',
                      borderBottom: '1px solid var(--line)',
                      color: 'var(--mute)',
                    }}
                  >
                    <span>{group.monthLabel}</span>
                    <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                      {group.days.reduce((sum, d) => sum + d.items.length, 0)} event
                      {group.days.reduce((sum, d) => sum + d.items.length, 0) === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                    {group.days.map((day) => (
                      <div
                        key={day.dateStr}
                        data-tl-date={day.dateStr}
                        className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 px-3.5 sm:px-4 py-2.5 scroll-mt-10"
                        style={{
                          borderColor: 'var(--line)',
                          background: day.isToday
                            ? 'color-mix(in srgb, var(--hot) 7%, transparent)'
                            : 'transparent',
                        }}
                      >
                        {/* Date badge column */}
                        <button
                          type="button"
                          onClick={() => openAddForDate(day.dateStr)}
                          title={`Add event on ${formatFriendlyDate(day.dateStr)}`}
                          className="flex items-center gap-2 sm:w-[116px] shrink-0 text-left cursor-pointer group"
                        >
                          <span
                            className="w-9 h-9 rounded-full flex items-center justify-center text-[17px] font-bold tabular-nums leading-none shrink-0 transition-transform group-hover:scale-105"
                            style={
                              day.isToday
                                ? { background: 'var(--grad)', color: 'var(--on)', fontFamily: 'var(--num)' }
                                : { color: 'var(--ink)', fontFamily: 'var(--num)' }
                            }
                          >
                            {day.dayNum}
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wide leading-tight" style={{ color: day.isToday ? 'var(--sun)' : 'var(--mute)' }}>
                            {day.monthShort}, {day.weekdayShort}
                          </span>
                        </button>

                        {/* Events column */}
                        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                          {day.items.map((ev) => {
                            const sub = ev.subjectId ? subjectMap.get(ev.subjectId) : null;
                            const spanLabel = formatSpanMeta(ev, day.dateStr);
                            const canDelete = ev.isGoogle
                              ? Boolean(onDeleteGoogleEvent)
                              : ev.source !== 'official-pdf' &&
                                ((ev.scope === 'personal' && ev.ownerId === currentUserId) ||
                                  (ev.scope === 'class' && canManageClassWide));
                            const dotColor = ev.isGoogle ? '#4285F4' : KIND_META[ev.kind].dot;
                            const pillBg = ev.isGoogle ? 'rgba(66, 133, 244, 0.16)' : KIND_META[ev.kind].bg;
                            const pillColor = ev.isGoogle ? '#bfdbfe' : KIND_META[ev.kind].color;
                            const editable = canEditEvent(ev);
                            return (
                              <div
                                key={`${day.dateStr}_${ev.id}`}
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  if (editable) {
                                    openEditForEvent(ev);
                                  } else {
                                    playTap();
                                    setSelectedDayEvents({ dateStr: day.dateStr, items: day.items });
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (editable) {
                                      openEditForEvent(ev);
                                    } else {
                                      playTap();
                                      setSelectedDayEvents({ dateStr: day.dateStr, items: day.items });
                                    }
                                  }
                                }}
                                className="flex items-start gap-2.5 px-3 py-2 rounded-xl transition-colors cursor-pointer hover:brightness-110"
                                style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 mt-[5px]"
                                  style={{ background: dotColor }}
                                  aria-hidden="true"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="text-[13.5px] font-semibold leading-snug whitespace-normal break-words" style={{ color: 'var(--ink)' }}>
                                      {ev.title}
                                    </span>
                                    <span
                                      className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full shrink-0"
                                      style={{ background: pillBg, color: pillColor }}
                                    >
                                      {ev.isGoogle ? 'Google' : KIND_META[ev.kind].label}
                                    </span>
                                  </div>
                                  {(spanLabel || sub || ev.description) && (
                                    <p className="text-[11.5px] mt-0.5 leading-snug whitespace-normal break-words" style={{ color: 'var(--mute)' }}>
                                      {[spanLabel, sub?.name, ev.description].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {editable && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEditForEvent(ev);
                                      }}
                                      aria-label={`Edit ${ev.title}`}
                                      className="f-ic !w-7 !h-7 opacity-75 hover:opacity-100"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (ev.isGoogle) {
                                          setConfirmDelete({
                                            id: ev.googleEventId,
                                            title: ev.title,
                                            dateLabel: formatFriendlyDate(ev.startDate),
                                          });
                                        } else {
                                          void onDeleteEvent(ev);
                                        }
                                      }}
                                      aria-label={`Delete ${ev.title}`}
                                      className="f-ic !w-7 !h-7 opacity-70 hover:opacity-100"
                                      style={{ color: '#ff8ea0' }}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
              )}
            </div>
          </div>
        ) : (
          /* Full-Width Month Grid (full wrapped event text, scrollable when weeks expand) */
          <div
            className="flex flex-col flex-1 min-h-0 rounded-2xl overflow-y-auto overflow-x-hidden"
            style={{ border: '1px solid var(--line)', background: 'var(--card)' }}
          >
            <div
              className="grid grid-cols-7 shrink-0 sticky top-0 z-10 backdrop-blur-sm"
              style={{ borderBottom: '1px solid var(--line)', background: 'color-mix(in srgb, var(--well) 95%, transparent)' }}
            >
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--mute)' }}
                >
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 flex-1 auto-rows-[minmax(92px,1fr)]">
              {gridCells.map((cell) => {
                const dayEvents = eventsOnDate(cell.dateStr);
                const isToday = cell.dateStr === todayStr;
                return (
                  <div
                    key={cell.dateStr}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (dayEvents.length > 0) {
                        playTap();
                        setSelectedDayEvents({ dateStr: cell.dateStr, items: dayEvents });
                      } else {
                        openAddForDate(cell.dateStr);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (dayEvents.length > 0) {
                          playTap();
                          setSelectedDayEvents({ dateStr: cell.dateStr, items: dayEvents });
                        } else {
                          openAddForDate(cell.dateStr);
                        }
                      }
                    }}
                    className={`min-h-[92px] p-1.5 sm:p-2 text-left flex flex-col gap-1 transition-colors cursor-pointer hover:brightness-110 ${
                      !cell.inCurrentMonth ? 'opacity-35' : ''
                    }`}
                    style={{
                      borderRight: '1px solid var(--line)',
                      borderBottom: '1px solid var(--line)',
                      background: isToday
                        ? 'color-mix(in srgb, var(--hot) 8%, var(--card))'
                        : 'transparent',
                    }}
                  >
                    <span
                      className="text-[12px] font-bold tabular-nums w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                      style={
                        isToday
                          ? { background: 'var(--grad)', color: 'var(--on)' }
                          : { color: 'var(--ink)' }
                      }
                    >
                      {cell.dayNum}
                    </span>
                    <div className="space-y-1 w-full min-w-0">
                      {dayEvents.slice(0, 4).map((ev) => {
                        const editable = canEditEvent(ev);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (editable) {
                                openEditForEvent(ev);
                              } else {
                                playTap();
                                setSelectedDayEvents({ dateStr: cell.dateStr, items: dayEvents });
                              }
                            }}
                            title={editable ? `Click to edit ${ev.title}` : ev.title}
                            className="w-full text-left px-1.5 py-[3px] rounded-md text-[10px] sm:text-[10.5px] font-semibold leading-[1.22] whitespace-normal break-words cursor-pointer hover:brightness-110"
                            style={
                              ev.isGoogle
                                ? { background: 'rgba(66, 133, 244, 0.2)', color: '#bfdbfe' }
                                : { background: KIND_META[ev.kind].bg, color: KIND_META[ev.kind].color }
                            }
                          >
                            {ev.title}
                          </button>
                        );
                      })}
                      {dayEvents.length > 4 && (
                        <span className="block text-[10px] font-semibold px-1" style={{ color: 'var(--mute)' }}>
                          +{dayEvents.length - 4} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] shrink-0 px-1" style={{ color: 'var(--mute)' }}>
          {(Object.keys(KIND_META) as CalendarEventKind[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: KIND_META[k].dot }} />
              {KIND_META[k].label}
            </span>
          ))}
          {isGoogleActive && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#4285F4]" />
              Google
            </span>
          )}
        </div>
      </section>

      {/* Day Events Inspector Modal */}
      <AnimatePresence>
        {selectedDayEvents && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => setSelectedDayEvents(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-[24px] p-5 space-y-4"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[22px] font-bold leading-none" style={{ fontFamily: 'var(--num)' }}>
                    {formatFriendlyDate(selectedDayEvents.dateStr)}
                  </h3>
                  <p className="text-[12.5px] mt-1" style={{ color: 'var(--mute)' }}>
                    {selectedDayEvents.items.length} planned item{selectedDayEvents.items.length === 1 ? '' : 's'}
                  </p>
                </div>
                <button type="button" onClick={() => setSelectedDayEvents(null)} className="f-ic !w-9 !h-9" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ul className="space-y-2 max-h-[50vh] overflow-y-auto">
                {selectedDayEvents.items.map((ev) => {
                  const sub = ev.subjectId ? subjectMap.get(ev.subjectId) : null;
                  const canDelete = ev.isGoogle
                    ? Boolean(onDeleteGoogleEvent)
                    : ev.source !== 'official-pdf' &&
                      ((ev.scope === 'personal' && ev.ownerId === currentUserId) ||
                        (ev.scope === 'class' && canManageClassWide));
                  const editable = canEditEvent(ev);
                  return (
                    <li
                      key={ev.id}
                      className="rounded-2xl p-3 flex items-start justify-between gap-2"
                      style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                    >
                      <div className="min-w-0">
                        <span
                          className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full mb-1"
                          style={
                            ev.isGoogle
                              ? { background: 'rgba(66, 133, 244, 0.2)', color: '#bfdbfe' }
                              : { background: KIND_META[ev.kind].bg, color: KIND_META[ev.kind].color }
                          }
                        >
                          {ev.isGoogle ? 'Google' : KIND_META[ev.kind].label}
                        </span>
                        <p className="text-[14px] font-semibold leading-snug">{ev.title}</p>
                        {sub && (
                          <p className="text-[12px] mt-0.5" style={{ color: 'var(--mute)' }}>
                            {sub.name}
                          </p>
                        )}
                        {ev.description && (
                          <p className="text-[12px] mt-1 opacity-85" style={{ color: 'var(--mute)' }}>
                            {ev.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {editable && (
                          <button
                            type="button"
                            onClick={() => openEditForEvent(ev)}
                            aria-label={`Edit ${ev.title}`}
                            className="f-ic !w-8 !h-8 shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              if (ev.isGoogle) {
                                setConfirmDelete({
                                  id: ev.googleEventId,
                                  title: ev.title,
                                  dateLabel: formatFriendlyDate(ev.startDate),
                                });
                              } else {
                                void onDeleteEvent(ev);
                                setSelectedDayEvents((prev) =>
                                  prev ? { ...prev, items: prev.items.filter((x) => x.id !== ev.id) } : null
                                );
                              }
                            }}
                            aria-label={`Delete ${ev.title}`}
                            className="f-ic !w-8 !h-8 shrink-0"
                            style={{ color: '#ff8ea0' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <button
                type="button"
                onClick={() => {
                  const d = selectedDayEvents.dateStr;
                  setSelectedDayEvents(null);
                  openAddForDate(d);
                }}
                className="f-btn f-btn-hot w-full"
              >
                <Plus className="w-4 h-4" />
                Add event on this day
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Event Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => {
              setEditingEvent(null);
              setModalOpen(false);
            }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleEventSubmit}
              className="w-full max-w-md rounded-[24px] p-5 sm:p-6 space-y-4"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[24px] font-bold leading-none" style={{ fontFamily: 'var(--num)' }}>
                    {editingEvent ? 'Edit event' : 'Add event'}
                  </h2>
                  <p className="text-[13px] mt-1" style={{ color: 'var(--mute)' }}>
                    {formatFriendlyDate(startDate)}
                    {editingEvent
                      ? ` · ${editingEvent.scope === 'class' ? 'Class event' : 'Personal event'}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setModalOpen(false);
                  }}
                  aria-label="Close"
                  className="f-ic !w-9 !h-9"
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
                placeholder="Holiday, exam, fest, or assignment..."
                className="f-input"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[12px]" style={{ color: 'var(--mute)' }}>Start date</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (endDate < e.target.value) setEndDate(e.target.value);
                    }}
                    className="f-input"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px]" style={{ color: 'var(--mute)' }}>End date</span>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="f-input"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-[12px]" style={{ color: 'var(--mute)' }}>Type</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(KIND_META) as CalendarEventKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      className="f-btn !min-h-[34px] !px-3 text-[12.5px]"
                      style={
                        kind === k
                          ? { background: KIND_META[k].bg, color: KIND_META[k].color, borderColor: KIND_META[k].dot }
                          : undefined
                      }
                    >
                      {KIND_META[k].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[12px]" style={{ color: 'var(--mute)' }}>Subject (optional)</span>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => setSubjectId('')}
                    className="f-btn !min-h-[32px] !px-2.5 text-[12px]"
                    style={subjectId === '' ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
                  >
                    General
                  </button>
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSubjectId(s.id)}
                      className="f-btn !min-h-[32px] !px-2.5 text-[12px]"
                      style={subjectId === s.id ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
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
                placeholder="Notes or location (optional)"
                className="f-input"
              />

              {!editingEvent && canManageClassWide && (
                <div className="f-seg w-full">
                  <button
                    type="button"
                    aria-pressed={scope === 'personal'}
                    onClick={() => setScope('personal')}
                    className="flex-1"
                  >
                    Only me
                  </button>
                  <button
                    type="button"
                    aria-pressed={scope === 'class'}
                    onClick={() => setScope('class')}
                    className="flex-1"
                  >
                    Whole class
                  </button>
                </div>
              )}

              {formError && <p className="text-[12.5px]" style={{ color: '#ff8ea0' }}>{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setModalOpen(false);
                  }}
                  className="f-btn"
                >
                  Cancel
                </button>
                <button type="submit" className="f-btn f-btn-hot flex-1">
                  {editingEvent ? 'Update event' : 'Save event'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Delete Google Event */}
      <AnimatePresence>
        {confirmDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => !confirmBusy && setConfirmDelete(null)}
          >
            <motion.div
              role="alertdialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[24px] p-5 space-y-4"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div>
                <h2 className="text-[20px] font-bold" style={{ fontFamily: 'var(--num)' }}>
                  Delete from Google Calendar?
                </h2>
                <p className="text-[13px] mt-1.5" style={{ color: 'var(--mute)' }}>
                  Remove <strong>&ldquo;{confirmDelete.title}&rdquo;</strong> on {confirmDelete.dateLabel}?
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" disabled={confirmBusy} onClick={() => setConfirmDelete(null)} className="f-btn">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={handleConfirmDeleteAction}
                  className="f-btn"
                  style={{ background: 'rgba(242, 130, 152, 0.2)', color: '#ffb8c6' }}
                >
                  {confirmBusy ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
