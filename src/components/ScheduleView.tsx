import { useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Ban, CalendarPlus, Plus, Trash2, X } from 'lucide-react';
import type {
  CancellationEvent,
  ExtraClassSession,
  ScheduleSlot,
  SessionType,
  Subject,
} from '../types/domain';
import { FULL_DAY_NAMES } from '../utils/attendanceMath';

interface ScheduleViewProps {
  todayStr: string;
  subjects: Subject[];
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  canManageClassWide: boolean;
  onAddSlot: (slot: Omit<ScheduleSlot, 'id' | 'createdBy'>) => Promise<void> | void;
  onDeleteSlot: (slotId: string) => void;
  onAddExtraClass: (
    extra: Omit<ExtraClassSession, 'id' | 'createdBy' | 'createdByName' | 'createdAtMs'>
  ) => Promise<void> | void;
  onDeleteExtraClass: (extraId: string) => Promise<void> | void;
  onOpenMassBunk: (date: string, slotId?: string) => void;
  onRestoreCancellation: (cancelId: string) => void;
}

const WEEK_DAYS = [1, 2, 3, 4, 5, 6] as const; // Mon..Sat
const DAY_SHORT: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

const COLOR_STYLES: Record<string, { box: string; text: string; dot: string }> = {
  teal: { box: 'bg-[#4CC9B8]/18 border-[#4CC9B8]/40 hover:bg-[#4CC9B8]/26', text: 'text-[#89EFE0]', dot: 'bg-[#4CC9B8]' },
  amber: { box: 'bg-[#F2A65A]/18 border-[#F2A65A]/40 hover:bg-[#F2A65A]/26', text: 'text-[#FFD09B]', dot: 'bg-[#F2A65A]' },
  violet: { box: 'bg-[#A892F2]/20 border-[#A892F2]/40 hover:bg-[#A892F2]/28', text: 'text-[#D6CCFF]', dot: 'bg-[#A892F2]' },
  blue: { box: 'bg-[#76A9FA]/20 border-[#76A9FA]/40 hover:bg-[#76A9FA]/28', text: 'text-[#BDD7FF]', dot: 'bg-[#76A9FA]' },
  rose: { box: 'bg-[#F28298]/20 border-[#F28298]/40 hover:bg-[#F28298]/28', text: 'text-[#FFBAC8]', dot: 'bg-[#F28298]' },
  emerald: { box: 'bg-[#5AD39A]/18 border-[#5AD39A]/40 hover:bg-[#5AD39A]/26', text: 'text-[#A2F0C8]', dot: 'bg-[#5AD39A]' },
  slate: { box: 'bg-white/[0.08] border-white/[0.16] hover:bg-white/[0.12]', text: 'text-[#E5E7F0]', dot: 'bg-[#9398AC]' },
};

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

const HOUR_HEIGHT = 78; // px per hour

export function ScheduleView({
  todayStr,
  subjects,
  slots,
  cancellations,
  canManageClassWide,
  onAddSlot,
  onDeleteSlot,
  onAddExtraClass,
  onOpenMassBunk,
}: ScheduleViewProps) {
  const [modalMode, setModalMode] = useState<'none' | 'slot' | 'extra'>('none');
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('LH-204');
  const [sessionType, setSessionType] = useState<SessionType>('Lecture');
  const [extraDate, setExtraDate] = useState(todayStr);
  const [extraNote, setExtraNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // Dynamic hour range covering every slot neatly (default 08:00–17:00)
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 17;
    for (const s of slots) {
      const sh = Math.floor(timeToMinutes(s.startTime) / 60);
      const eh = Math.ceil(timeToMinutes(s.endTime) / 60);
      if (sh < minH) minH = Math.max(6, sh);
      if (eh > maxH) maxH = Math.min(22, eh);
    }
    return { startHour: minH, endHour: maxH };
  }, [slots]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const todayDow = useMemo(() => {
    const d = new Date(`${todayStr}T12:00:00`).getDay();
    return d >= 1 && d <= 6 ? d : -1;
  }, [todayStr]);

  const slotsByDay = useMemo(() => {
    const map = new Map<number, ScheduleSlot[]>();
    for (const d of WEEK_DAYS) {
      map.set(
        d,
        slots
          .filter((s) => s.dayOfWeek === d)
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
      );
    }
    return map;
  }, [slots]);

  const gridHeight = (endHour - startHour) * HOUR_HEIGHT;

  function openAddSlot(day?: number, hour?: number) {
    setFormError('');
    setSelectedDay(day ?? (todayDow > 0 ? todayDow : 1));
    setSubjectId(subjects[0]?.id || '');
    const sh = hour ?? 9;
    setStartTime(`${String(sh).padStart(2, '0')}:00`);
    setEndTime(`${String(Math.min(22, sh + 1)).padStart(2, '0')}:00`);
    setRoom('LH-204');
    setSessionType('Lecture');
    setModalMode('slot');
  }

  function openAddExtra() {
    setFormError('');
    setSubjectId(subjects[0]?.id || '');
    setExtraDate(todayStr);
    setStartTime('10:00');
    setEndTime('11:00');
    setRoom('LH-204');
    setSessionType('Lecture');
    setExtraNote('');
    setModalMode('extra');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const resolvedSub = subjectId || subjects[0]?.id || '';
    if (!resolvedSub) {
      setFormError('Add a subject first.');
      return;
    }
    if (startTime >= endTime) {
      setFormError('Start time must be before end time.');
      return;
    }
    setSubmitting(true);
    try {
      if (modalMode === 'slot') {
        await onAddSlot({
          dayOfWeek: selectedDay,
          startTime,
          endTime,
          subjectId: resolvedSub,
          room: room.trim().slice(0, 40),
          sessionType,
        });
      } else {
        await onAddExtraClass({
          date: extraDate,
          startTime,
          endTime,
          subjectId: resolvedSub,
          room: room.trim().slice(0, 40),
          sessionType,
          note: extraNote.trim().slice(0, 140),
        });
      }
      setModalMode('none');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save class.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-normal italic text-[#F7F4EF] tracking-tight leading-tight"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Weekly Timetable.
          </h1>
          <p className="text-xs sm:text-sm text-[#9398AC] mt-1">
            Your entire week at a glance — no clicking day by day.
          </p>
        </div>

        {canManageClassWide && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAddExtra}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F2A65A]/15 border border-[#F2A65A]/45 text-[#F2A65A] rounded-xl hover:bg-[#F2A65A] hover:text-[#17110A] transition-colors whitespace-nowrap cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Extra Class
            </button>
            <button
              type="button"
              onClick={() => openAddSlot()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Class
            </button>
          </div>
        )}
      </div>

      {/* Full-Week Visual Time-Box Grid */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Sticky Day Headers */}
            <div className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] border-b border-white/[0.08] bg-[#0B0D16]/70">
              <div className="py-3 px-2 text-center text-[10px] font-mono text-[#6E748B]">
                Time
              </div>
              {WEEK_DAYS.map((dow) => {
                const isToday = dow === todayDow;
                const count = slotsByDay.get(dow)?.length ?? 0;
                return (
                  <div
                    key={dow}
                    className={`py-3 px-3 border-l border-white/[0.06] flex items-center justify-between gap-1 ${
                      isToday ? 'bg-[#4CC9B8]/[0.08]' : ''
                    }`}
                  >
                    <span
                      className={`text-xs font-semibold ${
                        isToday ? 'text-[#4CC9B8]' : 'text-[#F7F4EF]'
                      }`}
                    >
                      <span className="hidden xl:inline">{FULL_DAY_NAMES[dow]}</span>
                      <span className="xl:hidden">{DAY_SHORT[dow]}</span>
                    </span>
                    <span className="text-[10px] font-mono text-[#8B90A3] tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Hourly Body */}
            <div
              className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] relative"
              style={{ height: `${gridHeight}px` }}
            >
              {/* Time labels column */}
              <div className="relative bg-[#0B0D16]/40">
                {hours.slice(0, -1).map((hr) => (
                  <div
                    key={hr}
                    className="absolute inset-x-0 px-2 pt-1 text-right text-[10px] font-mono text-[#6E748B] tabular-nums"
                    style={{ top: `${(hr - startHour) * HOUR_HEIGHT}px` }}
                  >
                    {String(hr).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* Day Columns with Time Boxes */}
              {WEEK_DAYS.map((dow) => {
                const daySlots = slotsByDay.get(dow) ?? [];
                const isToday = dow === todayDow;
                return (
                  <div
                    key={dow}
                    className={`relative border-l border-white/[0.06] ${
                      isToday ? 'bg-[#4CC9B8]/[0.03]' : ''
                    }`}
                  >
                    {/* Horizontal hour lines (clickable for CR/Admin to quick-add) */}
                    {hours.slice(0, -1).map((hr) => (
                      <div
                        key={hr}
                        onClick={() => {
                          if (canManageClassWide) openAddSlot(dow, hr);
                        }}
                        className={`absolute inset-x-0 border-t border-white/[0.05] ${
                          canManageClassWide ? 'hover:bg-white/[0.03] cursor-pointer' : ''
                        }`}
                        style={{
                          top: `${(hr - startHour) * HOUR_HEIGHT}px`,
                          height: `${HOUR_HEIGHT}px`,
                        }}
                      />
                    ))}

                    {/* Class time boxes */}
                    {daySlots.map((slot) => {
                      const sub = subjectMap.get(slot.subjectId);
                      const style = COLOR_STYLES[sub?.colorKey ?? 'teal'] ?? COLOR_STYLES.teal;
                      const startMin = timeToMinutes(slot.startTime);
                      const endMin = timeToMinutes(slot.endTime);
                      const topPx = ((startMin - startHour * 60) / 60) * HOUR_HEIGHT + 2;
                      const heightPx = Math.max(44, ((endMin - startMin) / 60) * HOUR_HEIGHT - 4);
                      const cancelledToday =
                        isToday &&
                        cancellations.some(
                          (c) =>
                            c.date === todayStr &&
                            (c.scope === 'day' ||
                              (c.scope === 'slot' && c.slotId === slot.id) ||
                              (c.scope === 'subject' && c.subjectId === slot.subjectId))
                        );

                      return (
                        <div
                          key={slot.id}
                          style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                          className={`group absolute inset-x-1.5 rounded-2xl border px-2.5 py-2 flex flex-col justify-between overflow-hidden transition-colors ${
                            cancelledToday
                              ? 'bg-white/[0.03] border-dashed border-white/[0.15] opacity-65'
                              : style.box
                          }`}
                        >
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-semibold leading-tight truncate ${
                                cancelledToday ? 'line-through text-[#9398AC]' : style.text
                              }`}
                              title={sub?.name ?? 'Class'}
                            >
                              {sub?.name ?? 'Class'}
                            </p>
                            <p className="text-[10px] font-mono text-[#F7F4EF]/75 truncate mt-1 tabular-nums">
                              {slot.startTime}–{slot.endTime}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-1 text-[10px] text-[#CFD2DF]/80 min-w-0">
                            <span className="truncate">
                              {cancelledToday
                                ? 'Mass bunk'
                                : [slot.sessionType, slot.room].filter(Boolean).join(' · ')}
                            </span>
                            {canManageClassWide && (
                              <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                {isToday && !cancelledToday && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenMassBunk(todayStr, slot.id);
                                    }}
                                    title="Mark mass bunk"
                                    aria-label={`Mark ${sub?.name ?? 'class'} mass bunk`}
                                    className="p-0.5 rounded hover:bg-black/30 text-[#F2A65A] cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSlot(slot.id);
                                  }}
                                  title="Remove slot"
                                  aria-label={`Remove ${sub?.name ?? 'class'} on ${FULL_DAY_NAMES[dow]}`}
                                  className="p-0.5 rounded hover:bg-black/30 text-[#F87171] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Quiet Legend */}
        <div className="px-5 py-3 border-t border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#9398AC]">
          {subjects.map((sub) => {
            const st = COLOR_STYLES[sub.colorKey] ?? COLOR_STYLES.teal;
            return (
              <span key={sub.id} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${st.dot}`} aria-hidden="true" />
                {sub.name}
              </span>
            );
          })}
          {canManageClassWide && (
            <span className="ml-auto text-[11px] text-[#8B90A3]">
              Tap any empty hour to add a class · Extra classes sync to everyone&apos;s attendance automatically
            </span>
          )}
        </div>
      </section>

      {/* CR / Admin Modal for Weekly Class or One-Off Extra Class */}
      <AnimatePresence>
        {modalMode !== 'none' && canManageClassWide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setModalMode('none')}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmit}
              className="w-full max-w-lg glass-panel-strong rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#F7F4EF]">
                    {modalMode === 'slot' ? 'Add Weekly Class' : 'Add Extra Class for Everyone'}
                  </h2>
                  <p className="text-xs text-[#9398AC] mt-0.5">
                    {modalMode === 'slot'
                      ? 'Repeats every week on the timetable.'
                      : 'Automatically added to attendance for the entire class.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  aria-label="Close"
                  className="p-1.5 text-[#9398AC] hover:text-[#F7F4EF] rounded-xl hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Subject button list (no dropdown!) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#CFD2DF]">Subject</span>
                <div className="flex flex-wrap gap-1.5">
                  {subjects.map((s) => {
                    const active = (subjectId || subjects[0]?.id) === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSubjectId(s.id)}
                        className={`px-3 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/60 text-[#F7F4EF] font-medium'
                            : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Day buttons (weekly slot) or Date (extra class) */}
              {modalMode === 'slot' ? (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#CFD2DF]">Day</span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {WEEK_DAYS.map((dow) => (
                      <button
                        key={dow}
                        type="button"
                        onClick={() => setSelectedDay(dow)}
                        className={`py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                          selectedDay === dow
                            ? 'bg-[#4CC9B8] border-[#4CC9B8] text-[#071312]'
                            : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#CFD2DF] hover:border-white/[0.25]'
                        }`}
                      >
                        {DAY_SHORT[dow]}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <label className="block">
                  <span className="block text-xs font-medium text-[#CFD2DF] mb-1">Date</span>
                  <input
                    type="date"
                    value={extraDate}
                    onChange={(e) => setExtraDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                  />
                </label>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="block text-xs font-medium text-[#CFD2DF] mb-1">Start</span>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                    className="w-full px-2.5 py-2 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-[#CFD2DF] mb-1">End</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                    className="w-full px-2.5 py-2 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-[#CFD2DF] mb-1">Room</span>
                  <input
                    type="text"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="LH-204"
                    maxLength={40}
                    className="w-full px-2.5 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                  />
                </label>
              </div>

              {/* Type button list (no dropdown!) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#CFD2DF]">Type</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['Lecture', 'Tutorial', 'Lab'] as SessionType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSessionType(t)}
                      className={`py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                        sessionType === t
                          ? 'bg-[#A892F2]/20 border-[#A892F2]/60 text-[#F7F4EF]'
                          : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {modalMode === 'extra' && (
                <label className="block">
                  <span className="block text-xs font-medium text-[#CFD2DF] mb-1">
                    Note (optional)
                  </span>
                  <input
                    type="text"
                    value={extraNote}
                    onChange={(e) => setExtraNote(e.target.value)}
                    placeholder="e.g. Saturday makeup lecture"
                    maxLength={140}
                    className="w-full px-3 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                  />
                </label>
              )}

              {formError && (
                <p className="text-xs font-medium text-[#F87171]" role="alert">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  className="px-3.5 py-2 text-xs text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#4CC9B8] text-[#071312] hover:bg-[#5FD6C6] disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : modalMode === 'slot'
                    ? 'Save Class'
                    : 'Add Extra Class'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
