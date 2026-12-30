import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Ban, CalendarDays, Camera, ChevronLeft, ChevronRight, Plus, Trash2, Undo2, X } from 'lucide-react';
import type {
  CalendarEvent,
  CalendarEventKind,
  CancellationEvent,
  ChecklistTask,
  ExtraClassSession,
  PersonalTimeBlock,
  ScheduleSlot,
  SessionType,
  Subject,
} from '../types/domain';
import { FULL_DAY_NAMES, formatDateISO, parseDateISO } from '../utils/attendanceMath';
import type { ParsedScheduleResult } from '../utils/scheduleParser';
import { playTap, playUndo, playDone, spawnTapRing } from '../utils/focusFeedback';
import type { GoogleCalendarEventItem } from '../utils/googleWorkspace';
import { TimetableScanModal } from './TimetableScanModal';
import { CalendarView } from './CalendarView';

interface ScheduleViewProps {
  todayStr: string;
  viewMode: 'week' | 'month' | 'timeline';
  onViewModeChange: (mode: 'week' | 'month' | 'timeline') => void;
  subjects: Subject[];
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  personalBlocks: PersonalTimeBlock[];
  calendarEvents: CalendarEvent[];
  tasks: ChecklistTask[];
  currentUserId: string;
  canManageClassWide: boolean;
  onAddSlot: (slot: Omit<ScheduleSlot, 'id' | 'createdBy'>) => Promise<void> | void;
  onUpdateSlot?: (slot: ScheduleSlot) => Promise<void> | void;
  onDeleteSlot: (slotId: string) => void;
  onAddExtraClass: (
    extra: Omit<ExtraClassSession, 'id' | 'createdBy' | 'createdByName' | 'createdAtMs'>
  ) => Promise<void> | void;
  onDeleteExtraClass: (extraId: string) => Promise<void> | void;
  onAddPersonalBlock: (block: Omit<PersonalTimeBlock, 'id' | 'userId' | 'createdAtMs'>) => Promise<void> | void;
  onUpdatePersonalBlock: (block: PersonalTimeBlock) => Promise<void> | void;
  onDeletePersonalBlock: (blockId: string) => Promise<void> | void;
  onOpenMassBunk: (date: string, slotId?: string) => void;
  onRestoreCancellation: (cancelId: string) => void;
  onImportSchedule?: (parsed: ParsedScheduleResult, replaceExisting: boolean) => Promise<void> | void;
  // Calendar props for embedded Month view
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
}

const DAY_SHORT: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

const HEADER_ESTIMATE_PX = 36;
const ALLDAY_ESTIMATE_PX = 28;

const ALL_DAY_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  holiday: { bg: 'rgba(90, 211, 154, 0.16)', color: '#9df0c6', border: 'rgba(90, 211, 154, 0.35)' },
  exam: { bg: 'rgba(242, 130, 152, 0.18)', color: '#ffb8c6', border: 'rgba(242, 130, 152, 0.38)' },
  assignment: { bg: 'rgba(242, 166, 90, 0.18)', color: '#ffd09b', border: 'rgba(242, 166, 90, 0.38)' },
  fest: { bg: 'rgba(76, 201, 184, 0.18)', color: '#89efe0', border: 'rgba(76, 201, 184, 0.35)' },
  academic: { bg: 'rgba(168, 146, 242, 0.18)', color: '#d6ccff', border: 'rgba(168, 146, 242, 0.35)' },
  google: { bg: 'rgba(66, 133, 244, 0.2)', color: '#bfdbfe', border: 'rgba(66, 133, 244, 0.42)' },
  task: { bg: 'color-mix(in srgb, var(--sun) 18%, transparent)', color: 'var(--ink)', border: 'color-mix(in srgb, var(--sun) 42%, transparent)' },
};

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12(totalMin: number): string {
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

function getMondayISO(dateISO: string): string {
  const d = parseDateISO(dateISO);
  const dow = d.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diff);
  return formatDateISO(d);
}

function addDaysISO(dateISO: string, days: number): string {
  const d = parseDateISO(dateISO);
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

function formatShortDate(dateISO: string): string {
  const d = parseDateISO(dateISO);
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

interface AllDayChipItem {
  id: string;
  dateISO: string;
  title: string;
  kindLabel: string;
  styleKey: string;
  description?: string;
}

interface PositionedBlock {
  id: string;
  kind: 'slot' | 'extra' | 'personal';
  slot?: ScheduleSlot;
  extra?: ExtraClassSession;
  personal?: PersonalTimeBlock;
  dateISO: string;
  dayIdx: number; // 0..6 (Mon..Sun)
  subjectId: string;
  title: string;
  room: string;
  sessionType: SessionType;
  startMin: number;
  endMin: number;
  colorIndex: number;
  cancelled?: CancellationEvent;
  col: number;
  cols: number;
}

function layoutOverlaps(items: PositionedBlock[]): PositionedBlock[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  let ends: number[] = [];
  let group: PositionedBlock[] = [];
  let till = -1;

  const flush = () => {
    const n = Math.max(1, ends.length);
    for (const b of group) b.cols = n;
    ends = [];
    group = [];
  };

  for (const b of sorted) {
    if (b.startMin >= till && group.length) {
      flush();
      till = -1;
    }
    let k = ends.findIndex((e) => e <= b.startMin);
    if (k < 0) k = ends.length;
    ends[k] = Math.max(b.endMin, b.startMin + 30);
    b.col = k;
    group.push(b);
    till = Math.max(till, b.endMin, b.startMin + 30);
  }
  if (group.length) flush();
  return sorted;
}

function cleanSubjectLabel(name: string, code?: string): string {
  const trimmedCode = code?.trim();
  if (!trimmedCode) return name;
  const escaped = trimmedCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    name
      .replace(new RegExp(`^${escaped}\\s*[-–:|·]\\s*`, 'i'), '')
      .replace(new RegExp(`\\s*\\(${escaped}\\)\\s*$`, 'i'), '')
      .replace(new RegExp(`\\s*[-–:|·]\\s*${escaped}$`, 'i'), '')
      .trim() || name
  );
}

interface DragMoveState {
  slot: ScheduleSlot;
  pointerId: number;
  originX: number;
  originY: number;
  origDayIdx: number;
  origStartMin: number;
  durationMin: number;
  curDayIdx: number;
  curStartMin: number;
  moved: boolean;
}

interface DragCreateState {
  dateISO: string;
  dayIdx: number;
  pointerId: number;
  anchorMin: number;
  curMin: number;
  rectTop: number;
}

export function ScheduleView({
  todayStr,
  viewMode,
  onViewModeChange,
  subjects,
  slots,
  extraClasses,
  cancellations,
  personalBlocks,
  calendarEvents,
  tasks,
  currentUserId,
  canManageClassWide,
  onAddSlot,
  onUpdateSlot,
  onDeleteSlot,
  onAddExtraClass,
  onDeleteExtraClass,
  onAddPersonalBlock,
  onUpdatePersonalBlock,
  onDeletePersonalBlock,
  onOpenMassBunk,
  onRestoreCancellation,
  onImportSchedule,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
  googleAllowed,
  googleConnected,
  googleLoading,
  googleError,
  googleEvents = [],
  onConnectGoogle,
  onRefreshGoogle,
  onAddGoogleEvent,
  onDeleteGoogleEvent,
}: ScheduleViewProps) {
  const [weekStart, setWeekStart] = useState(() => getMondayISO(todayStr));
  const [scanOpen, setScanOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [lastMovedPrev, setLastMovedPrev] = useState<ScheduleSlot | null>(null);
  const [calSize, setCalSize] = useState<{ height: number; headerHeight: number; allDayHeight: number }>({
    height: 0,
    headerHeight: HEADER_ESTIMATE_PX,
    allDayHeight: ALLDAY_ESTIMATE_PX,
  });

  // Modal state: personal block, class slot, edit slot, edit personal, extra class, inspect block
  const [modalMode, setModalMode] = useState<'none' | 'create' | 'edit' | 'editPersonal' | 'extra' | 'inspect'>('none');
  const [createKind, setCreateKind] = useState<'personal' | 'class'>('personal');
  const [activeBlock, setActiveBlock] = useState<PositionedBlock | null>(null);
  const [activeAllDay, setActiveAllDay] = useState<AllDayChipItem | null>(null);

  // Class form fields
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('SN-3');
  const [sessionType, setSessionType] = useState<SessionType>('Lecture');
  const [extraDate, setExtraDate] = useState(todayStr);
  const [extraNote, setExtraNote] = useState('');

  // Personal block form fields
  const [personalTitle, setPersonalTitle] = useState('');
  const [personalDate, setPersonalDate] = useState(todayStr);
  const [personalNote, setPersonalNote] = useState('');

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Drag-move (CR/Admin moving existing class slot) & Drag-create (Google Calendar style for everyone)
  const [dragMove, setDragMove] = useState<DragMoveState | null>(null);
  const [dragCreate, setDragCreate] = useState<DragCreateState | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headCornerRef = useRef<HTMLDivElement>(null);
  const allDayRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => {
      window.clearInterval(id);
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || viewMode !== 'week') return;
    const measure = () => {
      if (window.innerWidth < 768) {
        setCalSize((prev) =>
          prev.height === 0 ? prev : { height: 0, headerHeight: HEADER_ESTIMATE_PX, allDayHeight: ALLDAY_ESTIMATE_PX }
        );
        return;
      }
      const h = el.clientHeight;
      const hd = headCornerRef.current?.offsetHeight || HEADER_ESTIMATE_PX;
      const ad = allDayRef.current?.offsetHeight || 0;
      if (h > 0) {
        setCalSize((prev) =>
          Math.abs(prev.height - h) > 1 || Math.abs(prev.headerHeight - hd) > 1 || Math.abs(prev.allDayHeight - ad) > 1
            ? { height: h, headerHeight: hd, allDayHeight: ad }
            : prev
        );
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (headCornerRef.current) ro.observe(headCornerRef.current);
    if (allDayRef.current) ro.observe(allDayRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [viewMode]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const subjectColorMap = useMemo(() => {
    const map = new Map<string, number>();
    subjects.forEach((s, i) => map.set(s.id, i % 5));
    return map;
  }, [subjects]);

  // Always 7 days (Mon..Sun)
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i)),
    [weekStart]
  );

  // Deduplicated "All day" row items for each day in the week
  const { allDayByDate, hasAnyAllDay } = useMemo(() => {
    const map = new Map<string, AllDayChipItem[]>();
    let any = false;

    for (const dateISO of weekDates) {
      const seen = new Set<string>();
      const chips: AllDayChipItem[] = [];
      const pushUnique = (item: AllDayChipItem) => {
        const key = item.title.trim().toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        chips.push(item);
      };

      for (const ev of calendarEvents) {
        if (dateISO >= ev.startDate && dateISO <= (ev.endDate || ev.startDate)) {
          pushUnique({
            id: `ev-${ev.id}-${dateISO}`,
            dateISO,
            title: ev.title,
            kindLabel: ev.kind.charAt(0).toUpperCase() + ev.kind.slice(1),
            styleKey: ev.kind,
            description: ev.description,
          });
        }
      }

      if (googleAllowed) {
        for (const ev of googleEvents) {
          if (dateISO >= ev.startDate && dateISO <= (ev.endDate || ev.startDate)) {
            pushUnique({
              id: `gev-${ev.id}-${dateISO}`,
              dateISO,
              title: ev.summary,
              kindLabel: 'Google Calendar',
              styleKey: 'google',
              description: ev.description,
            });
          }
        }
      }

      for (const c of cancellations) {
        if (c.date === dateISO && c.scope === 'day') {
          const title = c.note || c.reason;
          pushUnique({
            id: `can-${c.id}`,
            dateISO,
            title,
            kindLabel: c.reason,
            styleKey: c.reason === 'Institute Holiday' ? 'holiday' : 'academic',
          });
        }
      }

      for (const t of tasks) {
        if (!t.completed && t.dueDate === dateISO && !t.scheduledTime) {
          pushUnique({
            id: `tsk-${t.id}`,
            dateISO,
            title: t.title,
            kindLabel: 'Task due',
            styleKey: 'task',
          });
        }
      }

      if (chips.length > 0) any = true;
      map.set(dateISO, chips);
    }

    return { allDayByDate: map, hasAnyAllDay: any };
  }, [weekDates, calendarEvents, googleEvents, googleAllowed, cancellations, tasks]);

  // Build blocks for all 7 days (class slots + extra classes + personal time blocks)
  const { blocksByDay, subjectMinutes, extraMinutes, totalMinutes } = useMemo(() => {
    const byDay: PositionedBlock[][] = Array.from({ length: 7 }, () => []);
    const subMin = new Map<string, number>();
    let extMin = 0;

    weekDates.forEach((dateISO, dayIdx) => {
      const dow = dayIdx + 1;
      const dayItems: PositionedBlock[] = [];

      const findCancel = (slotId: string, subId: string) =>
        cancellations.find(
          (c) =>
            c.date === dateISO &&
            (c.scope === 'day' ||
              (c.scope === 'slot' && c.slotId === slotId) ||
              (c.scope === 'subject' && c.subjectId === subId))
        );

      if (dow <= 6) {
        for (const slot of slots) {
          if (slot.dayOfWeek !== dow) continue;
          const sub = subjectMap.get(slot.subjectId);
          const sMin = timeToMinutes(slot.startTime);
          const eMin = timeToMinutes(slot.endTime);
          const dur = Math.max(30, eMin - sMin);
          const cancelled = findCancel(slot.id, slot.subjectId);
          dayItems.push({
            id: slot.id,
            kind: 'slot',
            slot,
            dateISO,
            dayIdx,
            subjectId: slot.subjectId,
            title: cleanSubjectLabel(sub?.name ?? 'Class', sub?.code),
            room: slot.room,
            sessionType: slot.sessionType,
            startMin: sMin,
            endMin: Math.max(eMin, sMin + 30),
            colorIndex: subjectColorMap.get(slot.subjectId) ?? 0,
            cancelled,
            col: 0,
            cols: 1,
          });
          if (!cancelled) {
            subMin.set(slot.subjectId, (subMin.get(slot.subjectId) ?? 0) + dur);
          }
        }
      }

      for (const extra of extraClasses) {
        if (extra.date !== dateISO) continue;
        const sub = subjectMap.get(extra.subjectId);
        const sMin = timeToMinutes(extra.startTime);
        const eMin = timeToMinutes(extra.endTime);
        const dur = Math.max(30, eMin - sMin);
        const cancelled = findCancel(extra.id, extra.subjectId);
        dayItems.push({
          id: extra.id,
          kind: 'extra',
          extra,
          dateISO,
          dayIdx,
          subjectId: extra.subjectId,
          title: cleanSubjectLabel(sub?.name ?? 'Extra Class', sub?.code),
          room: extra.room,
          sessionType: extra.sessionType,
          startMin: sMin,
          endMin: Math.max(eMin, sMin + 30),
          colorIndex: subjectColorMap.get(extra.subjectId) ?? 0,
          cancelled,
          col: 0,
          cols: 1,
        });
        if (!cancelled) extMin += dur;
      }

      for (const pb of personalBlocks) {
        if (pb.date !== dateISO) continue;
        const sMin = timeToMinutes(pb.startTime);
        const eMin = timeToMinutes(pb.endTime);
        dayItems.push({
          id: `pb-${pb.id}`,
          kind: 'personal',
          personal: pb,
          dateISO,
          dayIdx,
          subjectId: '',
          title: pb.title,
          room: pb.note ? pb.note.slice(0, 28) : 'Personal',
          sessionType: 'Lecture',
          startMin: sMin,
          endMin: Math.max(eMin, sMin + 15),
          colorIndex: pb.colorIndex % 5,
          col: 0,
          cols: 1,
        });
      }

      byDay[dayIdx] = layoutOverlaps(dayItems);
    });

    const total = Array.from(subMin.values()).reduce((a, b) => a + b, 0) + extMin;
    return { blocksByDay: byDay, subjectMinutes: subMin, extraMinutes: extMin, totalMinutes: total };
  }, [weekDates, slots, extraClasses, cancellations, personalBlocks, subjectMap, subjectColorMap]);

  const { displayStartHour, displayEndHour } = useMemo(() => {
    let minMin = 9 * 60;
    let maxMin = 18 * 60;
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      for (const b of blocksByDay[dayIdx] ?? []) {
        if (b.startMin < minMin) minMin = b.startMin;
        if (b.endMin > maxMin) maxMin = b.endMin;
      }
    }
    const startHr = Math.max(6, Math.min(9, Math.floor(minMin / 60)));
    const endHr = Math.min(22, Math.max(startHr + 7, Math.ceil(maxMin / 60)));
    return { displayStartHour: startHr, displayEndHour: endHr };
  }, [blocksByDay]);

  const hourCount = Math.max(1, displayEndHour - displayStartHour);
  const pxPerHour =
    calSize.height > 140
      ? Math.min(82, Math.max(44, Math.floor((calSize.height - calSize.headerHeight - calSize.allDayHeight) / hourCount)))
      : 54;
  const pxPerMin = pxPerHour / 60;
  const gridHeight = hourCount * pxPerHour;

  const nowMinutes = nowTick.getHours() * 60 + nowTick.getMinutes();
  const nowLineTop = Math.max(0, Math.min(gridHeight, (nowMinutes - displayStartHour * 60) * pxPerMin));
  const showNowLine = nowMinutes >= displayStartHour * 60 && nowMinutes <= displayEndHour * 60;

  function openCreateModal(dateISO: string, dayIdx: number, startMin: number, endMin: number, preferKind: 'personal' | 'class' = 'personal') {
    playTap();
    setFormError('');
    setActiveBlock(null);
    const clampedStart = Math.max(6 * 60, Math.min(22 * 60 - 15, startMin));
    const clampedEnd = Math.max(clampedStart + 15, Math.min(23 * 60, endMin));
    setCreateKind(canManageClassWide ? preferKind : 'personal');
    setSelectedDay(Math.min(6, dayIdx + 1));
    setPersonalDate(dateISO);
    setPersonalTitle('');
    setPersonalNote('');
    setSubjectId(subjects[0]?.id || '');
    setStartTime(minutesToTime(clampedStart));
    setEndTime(minutesToTime(clampedEnd));
    setRoom('SN-3');
    setSessionType('Lecture');
    setModalMode('create');
  }

  function openAddExtra() {
    playTap();
    setFormError('');
    setActiveBlock(null);
    setSubjectId(subjects[0]?.id || '');
    setExtraDate(todayStr);
    setStartTime('10:00');
    setEndTime('11:00');
    setRoom('SN-3');
    setSessionType('Lecture');
    setExtraNote('');
    setModalMode('extra');
  }

  function openBlock(block: PositionedBlock) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    playTap();
    setActiveBlock(block);
    setFormError('');
    if (block.kind === 'personal' && block.personal) {
      setPersonalTitle(block.personal.title);
      setPersonalDate(block.personal.date);
      setPersonalNote(block.personal.note);
      setStartTime(block.personal.startTime);
      setEndTime(block.personal.endTime);
      setModalMode('editPersonal');
    } else if (block.kind === 'slot' && block.slot && canManageClassWide) {
      setSelectedDay(block.slot.dayOfWeek);
      setSubjectId(block.slot.subjectId);
      setStartTime(block.slot.startTime);
      setEndTime(block.slot.endTime);
      setRoom(block.slot.room);
      setSessionType(block.slot.sessionType);
      setModalMode('edit');
    } else {
      setModalMode('inspect');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (startTime >= endTime) {
      setFormError('Start time must be before end time.');
      return;
    }
    setSubmitting(true);
    try {
      if (modalMode === 'create' && createKind === 'personal') {
        if (!personalTitle.trim()) {
          setFormError('Give your time block a title.');
          return;
        }
        await onAddPersonalBlock({
          title: personalTitle.trim(),
          date: personalDate,
          startTime,
          endTime,
          note: personalNote.trim(),
          colorIndex: personalBlocks.length % 5,
        });
        playDone(1);
      } else if (modalMode === 'editPersonal' && activeBlock?.personal) {
        if (!personalTitle.trim()) {
          setFormError('Give your time block a title.');
          return;
        }
        await onUpdatePersonalBlock({
          ...activeBlock.personal,
          title: personalTitle.trim(),
          date: personalDate,
          startTime,
          endTime,
          note: personalNote.trim(),
        });
        playDone(1);
      } else if (modalMode === 'edit' && activeBlock?.slot && onUpdateSlot) {
        await onUpdateSlot({
          ...activeBlock.slot,
          dayOfWeek: selectedDay,
          startTime,
          endTime,
          subjectId: subjectId || subjects[0]?.id || '',
          room: room.trim().slice(0, 40),
          sessionType,
        });
        playDone(2);
      } else if (modalMode === 'create' && createKind === 'class' && canManageClassWide) {
        const resolvedSub = subjectId || subjects[0]?.id || '';
        if (!resolvedSub) {
          setFormError('Add a subject first.');
          return;
        }
        await onAddSlot({
          dayOfWeek: selectedDay,
          startTime,
          endTime,
          subjectId: resolvedSub,
          room: room.trim().slice(0, 40),
          sessionType,
        });
        playDone(1);
      } else if (modalMode === 'extra' && canManageClassWide) {
        const resolvedSub = subjectId || subjects[0]?.id || '';
        if (!resolvedSub) {
          setFormError('Add a subject first.');
          return;
        }
        await onAddExtraClass({
          date: extraDate,
          startTime,
          endTime,
          subjectId: resolvedSub,
          room: room.trim().slice(0, 40),
          sessionType,
          note: extraNote.trim().slice(0, 140),
        });
        playDone(2);
      }
      setModalMode('none');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save block.');
    } finally {
      setSubmitting(false);
    }
  }

  // Google Calendar click-and-drag-down to create a time block (for everyone)
  function handleColumnPointerDown(dateISO: string, dayIdx: number, e: ReactPointerEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const y = Math.max(0, Math.min(gridHeight, e.clientY - rect.top));
    const snappedMin = Math.round((displayStartHour * 60 + y / Math.max(0.4, pxPerMin)) / 15) * 15;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragCreate({
      dateISO,
      dayIdx,
      pointerId: e.pointerId,
      anchorMin: snappedMin,
      curMin: snappedMin + 60,
      rectTop: rect.top,
    });
  }

  function handleColumnPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragCreate || e.pointerId !== dragCreate.pointerId) return;
    const y = Math.max(0, Math.min(gridHeight, e.clientY - dragCreate.rectTop));
    const snappedMin = Math.round((displayStartHour * 60 + y / Math.max(0.4, pxPerMin)) / 15) * 15;
    setDragCreate((prev) => (prev ? { ...prev, curMin: snappedMin } : null));
  }

  function handleColumnPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragCreate || e.pointerId !== dragCreate.pointerId) return;
    const current = dragCreate;
    setDragCreate(null);
    const startMin = Math.min(current.anchorMin, current.curMin);
    const rawEnd = Math.max(current.anchorMin, current.curMin);
    const endMin = rawEnd - startMin < 15 ? startMin + 60 : rawEnd;
    spawnTapRing(e.clientX, e.clientY);
    openCreateModal(current.dateISO, current.dayIdx, startMin, endMin, 'personal');
  }

  // Existing class slot drag-move (CR / Admin only)
  function handleBlockPointerDown(block: PositionedBlock, e: ReactPointerEvent<HTMLButtonElement>) {
    if (!canManageClassWide || !onUpdateSlot || block.kind !== 'slot' || !block.slot) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    if (e.pointerType === 'mouse') {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setSaveError('');
    setDragMove({
      slot: block.slot,
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      origDayIdx: block.dayIdx,
      origStartMin: block.startMin,
      durationMin: Math.max(30, block.endMin - block.startMin),
      curDayIdx: block.dayIdx,
      curStartMin: block.startMin,
      moved: false,
    });
  }

  function handleBlockPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragMove || e.pointerId !== dragMove.pointerId) return;
    const dx = e.clientX - dragMove.originX;
    const dy = e.clientY - dragMove.originY;
    const moved = dragMove.moved || Math.hypot(dx, dy) > 6;
    if (!moved) return;

    if (!dragMove.moved && e.pointerType !== 'mouse') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture issues on touch browsers
      }
    }

    const colWidth = gridRef.current ? Math.max(80, (gridRef.current.clientWidth - 48) / 7) : 140;
    const dayShift = Math.round(dx / colWidth);
    const nextDayIdx = Math.max(0, Math.min(5, dragMove.origDayIdx + dayShift));
    const deltaMin = dy / Math.max(0.4, pxPerMin);
    const snappedMin = Math.round((dragMove.origStartMin + deltaMin) / 15) * 15;
    const nextStartMin = Math.max(
      displayStartHour * 60,
      Math.min(displayEndHour * 60 - dragMove.durationMin, snappedMin)
    );

    setDragMove({ ...dragMove, moved: true, curDayIdx: nextDayIdx, curStartMin: nextStartMin });
  }

  async function handleBlockPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragMove || e.pointerId !== dragMove.pointerId) return;
    const current = dragMove;
    setDragMove(null);
    if (!current.moved) return;

    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 150);

    spawnTapRing(e.clientX, e.clientY);
    const nextDow = current.curDayIdx + 1;
    const nextStart = minutesToTime(current.curStartMin);
    const nextEnd = minutesToTime(current.curStartMin + current.durationMin);
    if (nextDow !== current.slot.dayOfWeek || nextStart !== current.slot.startTime) {
      if (onUpdateSlot) {
        try {
          await onUpdateSlot({ ...current.slot, dayOfWeek: nextDow, startTime: nextStart, endTime: nextEnd });
          setLastMovedPrev(current.slot);
          setSaveError('');
          playDone(1);
        } catch (err) {
          setLastMovedPrev(null);
          setSaveError('Could not save that move. Check permissions or try again.');
          console.error('Could not move class slot:', err);
        }
      }
    }
  }

  async function handleUndoMove() {
    if (!lastMovedPrev || !onUpdateSlot) return;
    playUndo();
    const restore = lastMovedPrev;
    setLastMovedPrev(null);
    try {
      await onUpdateSlot(restore);
      setSaveError('');
    } catch {
      setSaveError('Could not undo that move.');
    }
  }

  const formatHours = (mins: number) => {
    const h = mins / 60;
    return mins % 60 === 0 ? `${h} h` : `${h.toFixed(1)} h`;
  };

  const modeSwitcher = (
    <div className="f-seg" role="group" aria-label="Schedule view mode">
      <button
        type="button"
        aria-pressed={viewMode === 'week'}
        onClick={() => {
          playTap();
          onViewModeChange('week');
        }}
      >
        7 days
      </button>
      <button
        type="button"
        aria-pressed={viewMode === 'month'}
        onClick={() => {
          playTap();
          onViewModeChange('month');
        }}
      >
        Month
      </button>
      <button
        type="button"
        aria-pressed={viewMode === 'timeline'}
        onClick={() => {
          playTap();
          onViewModeChange('timeline');
        }}
      >
        Timeline
      </button>
    </div>
  );

  if (viewMode === 'month' || viewMode === 'timeline') {
    return (
      <div className="flex flex-col flex-1 min-h-0 h-full">
        <section className="f-card flex flex-col flex-1 min-h-0 !p-3 sm:!p-4 overflow-hidden">
          <CalendarView
            embedded
            displayMode={viewMode === 'timeline' ? 'timeline' : 'month'}
            headerRight={modeSwitcher}
            todayStr={todayStr}
            events={calendarEvents}
            subjects={subjects}
            currentUserId={currentUserId}
            canManageClassWide={canManageClassWide}
            onAddEvent={onAddEvent}
            onUpdateEvent={onUpdateEvent}
            onDeleteEvent={onDeleteEvent}
            googleAllowed={googleAllowed}
            googleConnected={googleConnected}
            googleLoading={googleLoading}
            googleError={googleError}
            googleEvents={googleEvents}
            onConnectGoogle={onConnectGoogle}
            onRefreshGoogle={onRefreshGoogle}
            onAddGoogleEvent={onAddGoogleEvent}
            onDeleteGoogleEvent={onDeleteGoogleEvent}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full">
      <section className="f-card flex flex-col flex-1 min-h-0 !p-3 sm:!p-4 gap-2 overflow-hidden">
        {/* Compact Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <h2
              className="text-[22px] sm:text-[26px] font-bold leading-none whitespace-nowrap"
              style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
            >
              {formatShortDate(weekDates[0])} – {formatShortDate(weekDates[6])}
            </h2>
            {weekStart !== getMondayISO(todayStr) && (
              <button
                type="button"
                onClick={() => {
                  playTap();
                  setWeekStart(getMondayISO(todayStr));
                }}
                className="text-[12.5px] font-semibold underline underline-offset-4 cursor-pointer"
                style={{ color: 'var(--sun)' }}
              >
                This week
              </button>
            )}
            {lastMovedPrev && canManageClassWide && onUpdateSlot && (
              <button type="button" onClick={handleUndoMove} className="f-btn !min-h-[30px] !px-3 text-[12px]">
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {modeSwitcher}

            <button
              type="button"
              aria-label="Previous week"
              onClick={(e) => {
                spawnTapRing(e.clientX, e.clientY);
                playTap();
                setWeekStart((w) => addDaysISO(w, -7));
              }}
              className="f-ic !w-9 !h-9"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Next week"
              onClick={(e) => {
                spawnTapRing(e.clientX, e.clientY);
                playTap();
                setWeekStart((w) => addDaysISO(w, 7));
              }}
              className="f-ic !w-9 !h-9"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openCreateModal(todayStr, Math.max(0, new Date(`${todayStr}T12:00:00`).getDay() - 1), 18 * 60, 19 * 60, 'personal')}
              className="f-btn !min-h-[36px] !px-3 text-[13px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Block
            </button>

            {canManageClassWide && (
              <>
                {onImportSchedule && (
                  <button type="button" onClick={() => setScanOpen(true)} className="f-btn !min-h-[36px] !px-3 text-[13px]">
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Scan</span>
                  </button>
                )}
                <button type="button" onClick={openAddExtra} className="f-btn !min-h-[36px] !px-3 text-[13px]">
                  Extra
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal(todayStr, 0, 9 * 60, 10 * 60, 'class')}
                  className="f-btn f-btn-hot !min-h-[36px] !px-3.5 text-[13px]"
                >
                  + Class
                </button>
              </>
            )}
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-[12.5px] font-medium shrink-0"
            style={{ background: 'rgba(239, 68, 68, 0.14)', color: '#ff9aab', border: '1px solid rgba(239, 68, 68, 0.3)' }}
          >
            <span>{saveError}</span>
            <button type="button" onClick={() => setSaveError('')} aria-label="Dismiss error" className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Slim Subject Split Bar */}
        {totalMinutes > 0 && (
          <div className="space-y-1 shrink-0">
            <div className="f-spl !h-[6px]" role="img" aria-label="Weekly subject distribution">
              {subjects.map((sub, i) => {
                const mins = subjectMinutes.get(sub.id) ?? 0;
                if (!mins) return null;
                return (
                  <i
                    key={sub.id}
                    style={{ flex: mins, background: `var(--k${i % 5})` }}
                    title={`${cleanSubjectLabel(sub.name, sub.code)}: ${formatHours(mins)}`}
                  />
                );
              })}
              {extraMinutes > 0 && <i style={{ flex: extraMinutes, background: 'var(--hot)' }} title={`Extra: ${formatHours(extraMinutes)}`} />}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--mute)' }}>
              <span className="truncate">
                Drag down on any empty time slot to add a personal block
              </span>
              <span className="shrink-0 tabular-nums font-semibold">{formatHours(totalMinutes)} classes</span>
            </div>
          </div>
        )}

        {/* 7-Day Time-Boxing Grid with Dedicated All-Day Row */}
        <div ref={scrollRef} className="f-cal" tabIndex={0} aria-label="7-day time-boxing schedule">
          <div
            ref={gridRef}
            className="f-ct"
            style={{ '--days': 7, '--hr-px': `${pxPerHour}px` } as React.CSSProperties}
          >
            {/* Top-left corner */}
            <div ref={headCornerRef} className="f-hd" />

            {/* Clean Day Headers (NO event chips inside headers) */}
            {weekDates.map((dateISO, i) => {
              const isToday = dateISO === todayStr;
              const dObj = parseDateISO(dateISO);
              return (
                <div key={dateISO} className={`f-hd ${isToday ? 'is-now' : ''}`}>
                  <span>
                    {DAY_SHORT[i + 1]} {dObj.getDate()}
                  </span>
                </div>
              );
            })}

            {/* Dedicated All-Day Row ABOVE Time Boxes */}
            {hasAnyAllDay && (
              <>
                <div ref={allDayRef} className="f-allday-lbl">
                  All day
                </div>
                {weekDates.map((dateISO) => {
                  const isToday = dateISO === todayStr;
                  const chips = allDayByDate.get(dateISO) ?? [];
                  return (
                    <div key={`ad-${dateISO}`} className={`f-allday-cell ${isToday ? 'is-today' : ''}`}>
                      {chips.slice(0, 2).map((chip) => {
                        const st = ALL_DAY_STYLE[chip.styleKey] ?? ALL_DAY_STYLE.academic;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => {
                              playTap();
                              setActiveAllDay(chip);
                            }}
                            title={`${chip.kindLabel}: ${chip.title}`}
                            className="f-allday-chip"
                            style={{ background: st.bg, color: st.color, borderColor: st.border }}
                          >
                            {chip.title}
                          </button>
                        );
                      })}
                      {chips.length > 2 && (
                        <button
                          type="button"
                          onClick={() => onViewModeChange('month')}
                          className="text-[10px] font-semibold text-left px-1 cursor-pointer"
                          style={{ color: 'var(--mute)' }}
                        >
                          +{chips.length - 2} more
                        </button>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            {/* Left Hour Labels */}
            <div className="f-hrs" style={{ height: gridHeight }}>
              {Array.from({ length: hourCount }, (_, i) => {
                const hr = displayStartHour + i;
                return (
                  <span key={hr} style={{ height: pxPerHour }}>
                    {i === 0 ? '' : format12(hr * 60)}
                  </span>
                );
              })}
            </div>

            {/* 7 Day Columns with Click-and-Drag-to-Create */}
            {weekDates.map((dateISO, dayIdx) => {
              const isToday = dateISO === todayStr;
              const isDropTarget = Boolean(dragMove?.moved && dragMove.curDayIdx === dayIdx);
              const dayBlocks = blocksByDay[dayIdx] ?? [];
              const previewStart =
                dragCreate && dragCreate.dayIdx === dayIdx ? Math.min(dragCreate.anchorMin, dragCreate.curMin) : null;
              const previewEnd =
                dragCreate && dragCreate.dayIdx === dayIdx
                  ? Math.max(dragCreate.anchorMin, dragCreate.curMin)
                  : null;

              return (
                <div
                  key={dateISO}
                  className={`f-col ${isToday ? 'is-today' : ''} ${isDropTarget ? 'is-drop-target' : ''}`}
                  style={{ height: gridHeight, cursor: 'crosshair' }}
                  onPointerDown={(e) => handleColumnPointerDown(dateISO, dayIdx, e)}
                  onPointerMove={handleColumnPointerMove}
                  onPointerUp={handleColumnPointerUp}
                  onPointerCancel={() => setDragCreate(null)}
                >
                  {isToday && showNowLine && (
                    <span className="f-nowl" style={{ top: nowLineTop }} aria-hidden="true" />
                  )}

                  {previewStart !== null && previewEnd !== null && (
                    <div
                      className="f-drag-preview"
                      style={{
                        top: Math.max(0, (previewStart - displayStartHour * 60) * pxPerMin),
                        height: Math.max(20, (Math.max(previewEnd, previewStart + 15) - previewStart) * pxPerMin),
                      }}
                    >
                      <span>
                        {format12(previewStart)} – {format12(Math.max(previewEnd, previewStart + 15))}
                      </span>
                    </div>
                  )}

                  {dayBlocks.map((block) => {
                    const isDragging = dragMove?.moved && dragMove.slot.id === block.id;
                    const renderStartMin = isDragging ? dragMove.curStartMin : block.startMin;
                    const renderEndMin = isDragging ? dragMove.curStartMin + dragMove.durationMin : block.endMin;
                    const colOffsetPct = isDragging
                      ? (dragMove.curDayIdx - dayIdx) * 100
                      : (block.col / block.cols) * 100;

                    const top = Math.max(0, (renderStartMin - displayStartHour * 60) * pxPerMin);
                    const height = Math.max(
                      22,
                      (Math.min(renderEndMin, displayEndHour * 60) - Math.max(displayStartHour * 60, renderStartMin)) * pxPerMin - 2
                    );
                    const showMeta = height >= 32;
                    const maxTitleLines = showMeta ? Math.max(1, Math.min(3, Math.floor((height - 18) / 14))) : 1;
                    const isExtra = block.kind === 'extra';
                    const isPersonal = block.kind === 'personal';
                    const isCancelled = Boolean(block.cancelled);

                    return (
                      <button
                        key={block.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.clientX || e.clientY) spawnTapRing(e.clientX, e.clientY);
                          openBlock(block);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          handleBlockPointerDown(block, e);
                        }}
                        onPointerMove={handleBlockPointerMove}
                        onPointerUp={handleBlockPointerUp}
                        onPointerCancel={() => setDragMove(null)}
                        className={`f-blk ${isExtra ? 'is-ext' : ''} ${isPersonal ? 'is-personal' : ''} ${
                          isCancelled ? 'is-cancelled' : ''
                        } ${canManageClassWide && block.kind === 'slot' && onUpdateSlot ? 'is-draggable' : ''} ${
                          isDragging ? 'is-dragging' : ''
                        }`}
                        style={{
                          top,
                          height,
                          left: isDragging ? `calc(${colOffsetPct}% + 2px)` : `calc(${colOffsetPct}% + 1px)`,
                          width: isDragging ? 'calc(100% - 4px)' : `calc(${100 / block.cols}% - 3px)`,
                          background:
                            !isExtra && !isPersonal && !isCancelled ? `var(--k${block.colorIndex})` : undefined,
                        }}
                      >
                        <span className="bt" style={{ WebkitLineClamp: maxTitleLines }}>
                          {block.title}
                        </span>
                        {showMeta && (
                          <span className="tm">
                            {isDragging
                              ? `${format12(renderStartMin)} – ${format12(renderEndMin)}`
                              : isCancelled
                              ? block.cancelled?.reason === 'Institute Holiday'
                                ? 'Holiday'
                                : block.cancelled?.reason ?? 'Cancelled'
                              : `${format12(renderStartMin)}${block.room ? ` · ${block.room}` : ''}`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* All-Day Event Detail Modal */}
      <AnimatePresence>
        {activeAllDay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => setActiveAllDay(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[24px] p-5 space-y-3"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--sun)' }}>
                    {activeAllDay.kindLabel} · {formatShortDate(activeAllDay.dateISO)}
                  </p>
                  <h3 className="text-[20px] font-bold mt-1 leading-snug">{activeAllDay.title}</h3>
                </div>
                <button type="button" onClick={() => setActiveAllDay(null)} className="f-ic !w-9 !h-9" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {activeAllDay.description && (
                <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--mute)' }}>
                  {activeAllDay.description}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveAllDay(null);
                  onViewModeChange('month');
                }}
                className="f-btn w-full"
              >
                <CalendarDays className="w-4 h-4" />
                Open Month view
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit / Inspect Block Modal */}
      <AnimatePresence>
        {modalMode !== 'none' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => setModalMode('none')}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] max-h-[90vh] overflow-y-auto rounded-[24px] p-5 sm:p-6 space-y-4"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[24px] font-bold leading-none" style={{ fontFamily: 'var(--num)' }}>
                    {modalMode === 'edit'
                      ? 'Edit class'
                      : modalMode === 'editPersonal'
                      ? 'Edit personal block'
                      : modalMode === 'extra'
                      ? 'Add extra class'
                      : modalMode === 'inspect'
                      ? activeBlock?.title ?? 'Class details'
                      : createKind === 'class'
                      ? 'Add class'
                      : 'Add time block'}
                  </h3>
                  <p className="text-[13px] mt-1" style={{ color: 'var(--mute)' }}>
                    {modalMode === 'inspect' && activeBlock
                      ? `${formatShortDate(activeBlock.dateISO)} · ${format12(activeBlock.startMin)} – ${format12(activeBlock.endMin)}`
                      : modalMode === 'extra'
                      ? 'One-off class added to attendance.'
                      : modalMode === 'editPersonal' || (modalMode === 'create' && createKind === 'personal')
                      ? 'Private to you — group call, study session, or meeting.'
                      : 'Repeats every week on the class timetable.'}
                  </p>
                </div>
                <button type="button" onClick={() => setModalMode('none')} aria-label="Close" className="f-ic !w-9 !h-9">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {modalMode === 'inspect' && activeBlock ? (
                <div className="space-y-4">
                  <div className="f-well p-4 space-y-2 text-[14px]">
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mute)' }}>Type</span>
                      <span className="font-semibold">{activeBlock.sessionType}</span>
                    </div>
                    {activeBlock.room && (
                      <div className="flex justify-between gap-2">
                        <span style={{ color: 'var(--mute)' }}>Room</span>
                        <span className="font-semibold">{activeBlock.room}</span>
                      </div>
                    )}
                    {activeBlock.cancelled && (
                      <div className="flex justify-between gap-2">
                        <span style={{ color: 'var(--mute)' }}>Status</span>
                        <span className="font-semibold" style={{ color: 'var(--sun)' }}>
                          {activeBlock.cancelled.reason}
                        </span>
                      </div>
                    )}
                  </div>

                  {canManageClassWide && (
                    <div className="flex flex-wrap gap-2">
                      {!activeBlock.cancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            const d = activeBlock.dateISO;
                            const sid = activeBlock.slot?.id;
                            setModalMode('none');
                            onOpenMassBunk(d, sid);
                          }}
                          className="f-btn flex-1"
                        >
                          <Ban className="w-4 h-4" />
                          Cancel / Bunk
                        </button>
                      )}
                      {activeBlock.cancelled && !activeBlock.cancelled.id.startsWith('auto-hol-') && (
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreCancellation(activeBlock.cancelled!.id);
                            setModalMode('none');
                          }}
                          className="f-btn f-btn-hot flex-1"
                        >
                          Restore
                        </button>
                      )}
                      {activeBlock.kind === 'extra' && activeBlock.extra && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteExtraClass(activeBlock.extra!.id);
                            setModalMode('none');
                          }}
                          className="f-btn"
                          style={{ color: '#ff8ea0' }}
                        >
                          <Trash2 className="w-4 h-4" />
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* CR/Admin can switch between Personal vs Class when creating */}
                  {modalMode === 'create' && canManageClassWide && (
                    <div className="f-seg w-full">
                      <button
                        type="button"
                        aria-pressed={createKind === 'personal'}
                        onClick={() => setCreateKind('personal')}
                        className="flex-1"
                      >
                        Personal block
                      </button>
                      <button
                        type="button"
                        aria-pressed={createKind === 'class'}
                        onClick={() => setCreateKind('class')}
                        className="flex-1"
                      >
                        + Class (shared)
                      </button>
                    </div>
                  )}

                  {modalMode === 'editPersonal' || (modalMode === 'create' && createKind === 'personal') ? (
                    <>
                      <label className="block space-y-1">
                        <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Title</span>
                        <input
                          type="text"
                          value={personalTitle}
                          onChange={(e) => setPersonalTitle(e.target.value)}
                          placeholder="Group meeting, lab prep, study block..."
                          required
                          autoFocus
                          maxLength={120}
                          className="f-input"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Date</span>
                        <input
                          type="date"
                          value={personalDate}
                          onChange={(e) => setPersonalDate(e.target.value)}
                          required
                          className="f-input"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Start</span>
                          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required className="f-input" />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>End</span>
                          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required className="f-input" />
                        </label>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Note (optional)</span>
                        <input
                          type="text"
                          value={personalNote}
                          onChange={(e) => setPersonalNote(e.target.value)}
                          placeholder="Library, Google Meet, room..."
                          maxLength={400}
                          className="f-input"
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Subject</span>
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                          {subjects.map((s) => {
                            const active = (subjectId || subjects[0]?.id) === s.id;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setSubjectId(s.id)}
                                className="f-btn !min-h-[34px] !px-3 text-[12.5px]"
                                style={active ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
                              >
                                {cleanSubjectLabel(s.name, s.code)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {modalMode === 'extra' ? (
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Date</span>
                          <input type="date" value={extraDate} onChange={(e) => setExtraDate(e.target.value)} required className="f-input" />
                        </label>
                      ) : (
                        <div className="space-y-1.5">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Day</span>
                          <div className="grid grid-cols-6 gap-1.5">
                            {[1, 2, 3, 4, 5, 6].map((dow) => (
                              <button
                                key={dow}
                                type="button"
                                onClick={() => setSelectedDay(dow)}
                                className="min-h-[38px] rounded-full text-[13px] font-semibold cursor-pointer"
                                style={
                                  selectedDay === dow
                                    ? { background: 'var(--grad)', color: 'var(--on)' }
                                    : { background: 'var(--well)', color: 'var(--ink)' }
                                }
                              >
                                {DAY_SHORT[dow]}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Start</span>
                          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required className="f-input" />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>End</span>
                          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required className="f-input" />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Room</span>
                          <input type="text" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="SN-3" maxLength={40} className="f-input" />
                        </label>
                        <div className="space-y-1">
                          <span className="text-[12.5px] block" style={{ color: 'var(--mute)' }}>Type</span>
                          <div className="f-seg w-full justify-between">
                            {(['Lecture', 'Tutorial', 'Lab'] as SessionType[]).map((t) => (
                              <button
                                key={t}
                                type="button"
                                aria-pressed={sessionType === t}
                                onClick={() => setSessionType(t)}
                                className="flex-1 px-2 text-[12px]"
                              >
                                {t === 'Tutorial' ? 'Tut' : t}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {modalMode === 'extra' && (
                        <label className="block space-y-1">
                          <span className="text-[12.5px]" style={{ color: 'var(--mute)' }}>Note (optional)</span>
                          <input type="text" value={extraNote} onChange={(e) => setExtraNote(e.target.value)} placeholder="Makeup class" maxLength={140} className="f-input" />
                        </label>
                      )}
                    </>
                  )}

                  {formError && (
                    <p className="text-[12.5px] font-medium" style={{ color: '#ff8ea0' }} role="alert">
                      {formError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    {modalMode === 'editPersonal' && activeBlock?.personal && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeletePersonalBlock(activeBlock.personal!.id);
                          setModalMode('none');
                        }}
                        className="f-btn px-3.5"
                        style={{ color: '#ff8ea0' }}
                        aria-label="Delete personal block"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    {modalMode === 'edit' && activeBlock?.slot && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const d = activeBlock.dateISO;
                            const sid = activeBlock.slot!.id;
                            setModalMode('none');
                            onOpenMassBunk(d, sid);
                          }}
                          className="f-btn px-3.5"
                          title={`Cancel ${FULL_DAY_NAMES[selectedDay]} class`}
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete class slot"
                          onClick={() => {
                            onDeleteSlot(activeBlock.slot!.id);
                            setModalMode('none');
                          }}
                          className="f-btn px-3.5"
                          style={{ color: '#ff8ea0' }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button type="submit" disabled={submitting} className="f-btn f-btn-hot flex-1 ml-auto">
                      {submitting
                        ? 'Saving…'
                        : modalMode === 'edit' || modalMode === 'editPersonal'
                        ? 'Save changes'
                        : modalMode === 'extra'
                        ? 'Add extra class'
                        : createKind === 'class'
                        ? 'Save class'
                        : 'Save block'}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {canManageClassWide && onImportSchedule && (
        <TimetableScanModal open={scanOpen} onClose={() => setScanOpen(false)} onImport={onImportSchedule} />
      )}
    </div>
  );
}
