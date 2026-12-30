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

  if (!open || !canManageClassWide) return null;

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
      className="fixed inset-0 z-50 bg-black/68 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mass-bunk-title"
      onClick={onClose}
    >
      <div
        className="f-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl"
        style={{ background: 'var(--card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-start justify-between gap-4 pb-3.5 mb-4"
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          <div>
            <h2
              id="mass-bunk-title"
              className="text-lg font-semibold"
              style={{ color: 'var(--ink)' }}
            >
              Log Mass Bunk or Cancellation
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--mute)' }}>
              Cancelled classes are excluded from total conducted classes so attendance stays accurate.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mass bunk modal"
            className="f-ic !w-9 !h-9 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-3.5">
            <label className="block">
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Date
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="f-input sm:w-52 text-sm"
              />
            </label>

            <div>
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Reason
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cancellation reason">
                {REASONS.map((r) => {
                  const active = reason === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setReason(r)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--mute)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Cancellation Scope
            </span>
            <div className="f-seg w-full grid grid-cols-3" role="group" aria-label="Cancellation scope">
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
                  aria-pressed={scope === item.id}
                  onClick={() => setScope(item.id)}
                  className="whitespace-nowrap"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {scope === 'slot' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                Scheduled Class on {date}
              </span>
              {daySlots.length === 0 ? (
                <p className="text-xs py-2" style={{ color: 'var(--mute)' }}>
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
                        aria-pressed={active}
                        onClick={() => setSlotId(slot.id)}
                        className="w-full text-left px-3 py-2 text-xs rounded-xl transition-colors cursor-pointer"
                        style={{
                          background: active
                            ? 'color-mix(in srgb, var(--sun) 18%, var(--well))'
                            : 'var(--well)',
                          border: active
                            ? '1px solid var(--sun)'
                            : '1px solid var(--line)',
                          color: 'var(--ink)',
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        <span className="font-mono mr-2" style={{ color: 'var(--mute)' }}>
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
              <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                Subject
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Subject">
                {subjects.map((sub) => {
                  const active = subjectId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSubjectId(sub.id)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--mute)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Note (optional)
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="e.g. Unanimous batch mass bunk agreed in class group."
              className="f-input text-sm resize-none"
            />
          </label>

          {error && (
            <p className="text-xs font-medium text-[#F87171]" role="alert">
              {error}
            </p>
          )}

          <div
            className="flex items-center justify-end gap-2 pt-3"
            style={{ borderTop: '1px solid var(--line)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="f-btn !min-h-[38px] text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !canManageClassWide}
              className="f-btn f-btn-hot !min-h-[38px] text-xs disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
