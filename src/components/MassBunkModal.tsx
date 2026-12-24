import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  CancellationEvent,
  CancellationReason,
  CancellationScope,
  ScheduleSlot,
  Subject,
} from '../types/domain';
import { getScheduleDayOfWeek } from '../utils/attendanceMath';

interface MassBunkModalProps {
  open: boolean;
  defaultDate: string;
  defaultSlotId?: string;
  subjects: Subject[];
  slots: ScheduleSlot[];
  canManageClassWide: boolean;
  onClose: () => void;
  onSubmit: (event: {
    date: string;
    scope: CancellationScope;
    slotId: string;
    subjectId: string;
    reason: CancellationReason;
    note: string;
  }) => Promise<void> | void;
  existingCancellations: CancellationEvent[];
}

const REASONS: CancellationReason[] = [
  'Mass Bunk',
  'Faculty Cancelled',
  'Institute Holiday',
  'Event / Exam',
];

export function MassBunkModal({
  open,
  defaultDate,
  defaultSlotId,
  subjects,
  slots,
  canManageClassWide,
  onClose,
  onSubmit,
}: MassBunkModalProps) {
  const [date, setDate] = useState(defaultDate);
  const [scope, setScope] = useState<CancellationScope>('slot');
  const [slotId, setSlotId] = useState(defaultSlotId || '');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [reason, setReason] = useState<CancellationReason>('Mass Bunk');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate);
    setScope('slot');
    setSlotId(defaultSlotId || '');
    setSubjectId(subjects[0]?.id || '');
    setReason('Mass Bunk');
    setNote('');
    setError('');
  }, [open, defaultDate, defaultSlotId, subjects]);

  const daySlots = useMemo(() => {
    const dow = getScheduleDayOfWeek(date);
    return slots
      .filter((s) => s.dayOfWeek === dow)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [date, slots]);

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  if (!open) return null;

  const effectiveSlotId =
    slotId && daySlots.some((s) => s.id === slotId) ? slotId : daySlots[0]?.id || '';

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Please pick a valid date.');
      return;
    }
    if (scope === 'slot' && !effectiveSlotId) {
      setError('No scheduled class found on this date. Choose "Entire Day" or pick another date.');
      return;
    }
    if (scope === 'subject' && !subjectId) {
      setError('Please select a subject.');
      return;
    }

    const chosenSlot = daySlots.find((s) => s.id === effectiveSlotId);
    setSaving(true);
    try {
      await onSubmit({
        date,
        scope,
        slotId: scope === 'slot' ? effectiveSlotId : '',
        subjectId:
          scope === 'slot'
            ? chosenSlot?.subjectId || ''
            : scope === 'subject'
            ? subjectId
            : '',
        reason,
        note: note.trim(),
      });
      setNote('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log cancellation.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mass-bunk-title"
    >
      <div className="glass-panel-strong rounded-3xl w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2
              id="mass-bunk-title"
              className="text-lg font-semibold text-[#F7F4EF]"
            >
              Log Mass Bunk or Cancellation
            </h2>
            <p className="text-sm text-[#9398AC] mt-1">
              Cancelled classes are excluded from total conducted classes so attendance percentages stay accurate.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mass bunk modal"
            className="p-2 text-[#9398AC] hover:text-[#F7F4EF] rounded-lg hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!canManageClassWide && (
          <div className="mb-4 p-3 rounded-lg bg-[#E5A952]/10 border border-[#E5A952]/30 text-xs text-[#E5A952]">
            Only CR or Admin can publish class-wide cancellations when signed in. Ask your CR to log this event.
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Date
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full sm:w-52 px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>

            <div>
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Reason
              </span>
              <div className="flex flex-wrap gap-1.5">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      reason === r
                        ? 'bg-[#F2A65A]/20 border-[#F2A65A]/60 text-[#F7F4EF]'
                        : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF] hover:border-white/[0.2]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Cancellation Scope
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D16]/75 border border-white/[0.08] rounded-lg">
              {(
                [
                  { id: 'slot', label: 'Single Class' },
                  { id: 'subject', label: 'Subject All Day' },
                  { id: 'day', label: 'Entire Day' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScope(item.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scope === item.id
                      ? 'bg-[#1C2327] text-[#F7F4EF]'
                      : 'text-[#8B90A3] hover:text-[#F7F4EF]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {scope === 'slot' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#9398AC]">
                Scheduled Class on {date}
              </span>
              {daySlots.length === 0 ? (
                <p className="text-xs text-[#8B90A3] py-2">
                  No classes scheduled on this date (Sunday or empty schedule day).
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {daySlots.map((slot) => {
                    const sub = subjectMap.get(slot.subjectId);
                    const active = effectiveSlotId === slot.id;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSlotId(slot.id)}
                        className={`w-full text-left px-3 py-2 text-xs rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#38B2A3]/20 border-[#38B2A3]/60 text-[#F7F4EF] font-medium'
                            : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#CFD2DF] hover:border-white/[0.2]'
                        }`}
                      >
                        <span className="font-mono text-[#9398AC] mr-2">
                          {slot.startTime}–{slot.endTime}
                        </span>
                        {sub?.name ?? 'Class'} · {slot.sessionType}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {scope === 'subject' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#9398AC]">
                Subject
              </span>
              <div className="flex flex-wrap gap-1.5">
                {subjects.map((sub) => {
                  const active = subjectId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSubjectId(sub.id)}
                      className={`px-3 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#38B2A3]/20 border-[#38B2A3]/60 text-[#F7F4EF] font-medium'
                          : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#CFD2DF] hover:border-white/[0.2]'
                      }`}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Note (optional)
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="e.g. Unanimous batch mass bunk agreed in class group."
              className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3] resize-none"
            />
          </label>

          {error && (
            <p className="text-xs font-medium text-[#F87171]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !canManageClassWide}
              className="px-4 py-2 text-sm font-semibold text-[#071312] bg-[#38B2A3] rounded-lg hover:bg-[#49C2B3] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Saving...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
