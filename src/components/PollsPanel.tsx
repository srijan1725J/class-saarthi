import { useMemo, useState, type FormEvent } from 'react';
import { Ban, Check, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import type {
  LinkedMassBunkTarget,
  Poll,
  PollVote,
  ScheduleSlot,
  Subject,
} from '../types/domain';
import { DAY_NAMES, getScheduleDayOfWeek } from '../utils/attendanceMath';
import { evaluateMassBunkPoll, tallyPollVotes } from '../utils/studentTools';

interface PollsPanelProps {
  polls: Poll[];
  votes: PollVote[];
  subjects: Subject[];
  slots: ScheduleSlot[];
  todayStr: string;
  currentUserId: string;
  canManageClassWide: boolean;
  onCreatePoll: (poll: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    linkedMassBunk?: LinkedMassBunkTarget | null;
  }) => Promise<void> | void;
  onVote: (poll: Poll, selectedIndexes: number[]) => Promise<void> | void;
  onToggleClosed: (pollId: string, closed: boolean) => Promise<void> | void;
  onCloseAndApplyMassBunk: (poll: Poll) => Promise<void> | void;
  onDeletePoll: (pollId: string) => Promise<void> | void;
}

export function PollsPanel({
  polls,
  votes,
  subjects,
  slots,
  todayStr,
  currentUserId,
  canManageClassWide,
  onCreatePoll,
  onVote,
  onToggleClosed,
  onCloseAndApplyMassBunk,
  onDeletePoll,
}: PollsPanelProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(true);
  const [linkEnabled, setLinkEnabled] = useState(false);
  const [linkDate, setLinkDate] = useState('2027-01-22');
  const [linkSlotId, setLinkSlotId] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const slotsOnLinkDate = useMemo(() => {
    const dow = getScheduleDayOfWeek(linkDate || todayStr);
    return slots
      .filter((s) => s.dayOfWeek === dow)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [slots, linkDate, todayStr]);

  function applyMassBunkPreset() {
    setQuestion('Mass bunk Friday 11:15 AM lecture?');
    setOptions(['Yes — cancel class', 'No — attend regularly']);
    setAllowMultiple(false);
    if (canManageClassWide) {
      setLinkEnabled(true);
    }
    setError('');
  }

  function updateOption(idx: number, val: string) {
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  }

  function addOptionField() {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  }

  function removeOptionField(idx: number) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (cleanQ.length < 3) {
      setError('Poll question must be at least 3 characters.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('Provide at least 2 options.');
      return;
    }

    let linkedMassBunk: LinkedMassBunkTarget | null = null;
    if (canManageClassWide && linkEnabled) {
      const targetSlot =
        slotsOnLinkDate.find((s) => s.id === linkSlotId) || slotsOnLinkDate[0];
      if (!targetSlot) {
        setError('Pick a weekday date with scheduled classes to link auto-cancel.');
        return;
      }
      const sub = subjectMap.get(targetSlot.subjectId);
      const dow = getScheduleDayOfWeek(linkDate);
      linkedMassBunk = {
        subjectId: targetSlot.subjectId,
        date: linkDate,
        slotId: targetSlot.id,
        label: `${sub?.code ?? 'Class'} · ${DAY_NAMES[dow] ?? ''} ${linkDate} (${targetSlot.startTime}–${targetSlot.endTime})`,
      };
    }

    setCreating(true);
    try {
      await onCreatePoll({
        question: cleanQ,
        options: cleanOpts.slice(0, 6),
        allowMultiple,
        linkedMassBunk,
      });
      setQuestion('');
      setOptions(['', '']);
      setAllowMultiple(true);
      setLinkEnabled(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    } finally {
      setCreating(false);
    }
  }

  function handleOptionToggle(poll: Poll, idx: number, currentSelected: number[]) {
    if (poll.closed) return;
    if (poll.allowMultiple) {
      const next = currentSelected.includes(idx)
        ? currentSelected.filter((i) => i !== idx)
        : [...currentSelected, idx].sort((a, b) => a - b);
      onVote(poll, next);
    } else {
      const next = currentSelected.includes(idx) ? [] : [idx];
      onVote(poll, next);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Create Poll Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 glass-panel rounded-3xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F7F4EF]">Create Class Poll</h2>
          <button
            type="button"
            onClick={applyMassBunkPreset}
            className="text-xs font-medium text-[#E5A952] hover:underline cursor-pointer"
          >
            Mass Bunk Preset
          </button>
        </div>

        <label className="block">
          <span className="block text-[11px] text-[#9398AC] mb-1">Question</span>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={240}
            required
            placeholder="e.g. Best slot for weekend PYQ discussion?"
            className="w-full px-3 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] placeholder:text-[#8B90A3]"
          />
        </label>

        <div className="space-y-1.5">
          <span className="block text-[11px] text-[#9398AC]">Options (2–6)</span>
          {options.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={opt}
                onChange={(e) => updateOption(idx, e.target.value)}
                maxLength={100}
                placeholder={`Option ${idx + 1}${idx === 0 && linkEnabled ? ' (Yes — cancels class)' : ''}`}
                aria-label={`Poll option ${idx + 1}`}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] placeholder:text-[#8B90A3]"
              />
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeOptionField(idx)}
                  aria-label={`Remove option ${idx + 1}`}
                  className="p-1.5 text-[#8B90A3] hover:text-[#F87171] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button
              type="button"
              onClick={addOptionField}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#38B2A3] hover:underline pt-0.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add option
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#9398AC] cursor-pointer">
          <input
            type="checkbox"
            checked={allowMultiple}
            onChange={(e) => setAllowMultiple(e.target.checked)}
            className="rounded border-white/[0.08] bg-[#0B0D16]/75 text-[#38B2A3]"
          />
          Allow multiple selections
        </label>

        {canManageClassWide && (
          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#E5A952] cursor-pointer">
              <input
                type="checkbox"
                checked={linkEnabled}
                onChange={(e) => {
                  setLinkEnabled(e.target.checked);
                  if (e.target.checked) setAllowMultiple(false);
                }}
                className="rounded border-white/[0.08] bg-[#0B0D16]/75 text-[#E5A952]"
              />
              Link class to auto-cancel if option 1 wins
            </label>
            {linkEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="date"
                  value={linkDate}
                  onChange={(e) => {
                    setLinkDate(e.target.value);
                    setLinkSlotId('');
                  }}
                  aria-label="Mass bunk date"
                  className="px-2 py-1.5 text-xs font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF]"
                />
                <select
                  aria-label="Class slot to cancel"
                  value={linkSlotId || slotsOnLinkDate[0]?.id || ''}
                  onChange={(e) => setLinkSlotId(e.target.value)}
                  className="px-2 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF]"
                >
                  {slotsOnLinkDate.length === 0 ? (
                    <option value="">No classes on day</option>
                  ) : (
                    slotsOnLinkDate.map((s) => (
                      <option key={s.id} value={s.id}>
                        {subjectMap.get(s.subjectId)?.code ?? 'SUB'} · {s.startTime}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="text-xs font-medium text-[#F87171]" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={creating}
          className="w-full py-2 text-xs font-semibold bg-[#38B2A3] text-[#071312] rounded-lg hover:bg-[#49C2B3] disabled:opacity-50 cursor-pointer"
        >
          {creating ? 'Publishing Poll...' : 'Launch Poll'}
        </button>
      </form>

      {/* Active & Closed Polls */}
      <div className="lg:col-span-7 space-y-3">
        {polls.length === 0 ? (
          <div className="glass-panel rounded-3xl p-8 text-center text-xs text-[#9398AC]">
            No polls yet. Start one on the left to gather quick votes from the class.
          </div>
        ) : (
          polls.map((poll) => {
            const tally = tallyPollVotes(poll, votes);
            const mbEval = evaluateMassBunkPoll(poll, votes);
            const myVote = votes.find(
              (v) => v.pollId === poll.id && v.userId === currentUserId
            );
            const mySelected = myVote?.selectedIndexes ?? [];
            const canControl = canManageClassWide || poll.authorId === currentUserId;

            return (
              <article
                key={poll.id}
                className="glass-panel rounded-3xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[#8B90A3]">
                      <span className={poll.closed ? 'text-[#F87171]' : 'text-[#38B2A3]'}>
                        {poll.closed ? 'Closed' : 'Open'}
                      </span>
                      {' · '}
                      {poll.allowMultiple ? 'Multiple choice' : 'Single choice'}
                      {' · '}
                      {tally.totalVoters} voter{tally.totalVoters === 1 ? '' : 's'}
                      {' · '}
                      <span className="font-sans">by {poll.authorName}</span>
                    </p>
                    <h3 className="text-sm font-semibold text-[#F7F4EF] mt-0.5">
                      {poll.question}
                    </h3>
                    {poll.linkedMassBunk && (
                      <p className="text-[11px] text-[#E5A952] mt-1 inline-flex items-center gap-1">
                        <Ban className="w-3 h-3 shrink-0" aria-hidden="true" />
                        Linked: {poll.linkedMassBunk.label}
                        {poll.appliedCancellationId && (
                          <span className="text-[#4ADE80] ml-1">· Applied (class cancelled)</span>
                        )}
                      </p>
                    )}
                  </div>

                  {canControl && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleClosed(poll.id, !poll.closed)}
                        aria-label={poll.closed ? 'Reopen poll' : 'Close poll'}
                        className="p-1.5 text-[#8B90A3] hover:text-[#F7F4EF] hover:bg-white/[0.07] rounded-lg cursor-pointer"
                      >
                        {poll.closed ? (
                          <Unlock className="w-3.5 h-3.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePoll(poll.id)}
                        aria-label={`Delete poll ${poll.question}`}
                        className="p-1.5 text-[#8B90A3] hover:text-[#F87171] hover:bg-[#F87171]/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  {poll.options.map((opt, idx) => {
                    const selected = mySelected.includes(idx);
                    const pct = tally.percentages[idx] ?? 0;
                    const count = tally.counts[idx] ?? 0;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={poll.closed}
                        onClick={() => handleOptionToggle(poll, idx, mySelected)}
                        className={`relative w-full text-left rounded-xl border px-3 py-2 overflow-hidden transition-colors cursor-pointer disabled:cursor-default ${
                          selected
                            ? 'border-[#38B2A3] bg-[#38B2A3]/10'
                            : 'border-white/[0.08] bg-[#0B0D16]/75 hover:border-[#38B2A3]/50'
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                            selected ? 'bg-[#38B2A3]/20' : 'bg-[#1C2327]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-3.5 h-3.5 flex items-center justify-center border shrink-0 ${
                                poll.allowMultiple ? 'rounded' : 'rounded-full'
                              } ${
                                selected
                                  ? 'bg-[#38B2A3] border-[#38B2A3] text-[#071312]'
                                  : 'border-[#6E7B84]'
                              }`}
                            >
                              {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                            <span className="text-[#F7F4EF] font-medium truncate">
                              {opt}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[#9398AC] shrink-0">
                            {count} ({pct}%)
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {canManageClassWide && mbEval.canApply && poll.linkedMassBunk && (
                  <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#E5A952]">
                      &ldquo;{poll.options[0]}&rdquo; leads {mbEval.yesVotes}–{mbEval.nextHighest}.
                    </span>
                    <button
                      type="button"
                      onClick={() => onCloseAndApplyMassBunk(poll)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#E5A952] text-[#141008] rounded-lg hover:bg-[#EDB769] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                      Close & Cancel Class
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
