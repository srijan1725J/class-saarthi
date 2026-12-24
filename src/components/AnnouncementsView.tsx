import { useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  BarChart2,
  Bell,
  Check,
  Lock,
  Pin,
  PinOff,
  Plus,
  Send,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AnnouncementCategory,
  AnnouncementPriority,
  ChatMessage,
  LinkedMassBunkTarget,
  Poll,
  PollVote,
  ScheduleSlot,
  Subject,
  UserRole,
} from '../types/domain';
import { DAY_NAMES, getScheduleDayOfWeek } from '../utils/attendanceMath';
import { evaluateMassBunkPoll, tallyPollVotes } from '../utils/studentTools';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  chatMessages: ChatMessage[];
  polls: Poll[];
  pollVotes: PollVote[];
  subjects: Subject[];
  slots: ScheduleSlot[];
  todayStr: string;
  currentRole: UserRole;
  currentUserId: string;
  canPostAnnouncements: boolean;
  browserNotifEnabled: boolean;
  onToggleBrowserNotif: () => void;
  onCreateAnnouncement: (ann: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    category: AnnouncementCategory;
    pinned: boolean;
  }) => Promise<void> | void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onDeleteAnnouncement: (id: string) => void;
  onSendChatMessage: (body: string) => Promise<void> | void;
  onTogglePinChatMessage: (id: string, pinned: boolean) => Promise<void> | void;
  onDeleteChatMessage: (id: string) => void;
  onCreatePoll: (poll: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    linkedMassBunk?: LinkedMassBunkTarget | null;
  }) => Promise<void> | void;
  onVotePoll: (poll: Poll, selectedIndexes: number[]) => Promise<void> | void;
  onTogglePollClosed: (pollId: string, closed: boolean) => Promise<void> | void;
  onCloseAndApplyMassBunk: (poll: Poll) => Promise<void> | void;
  onDeletePoll: (pollId: string) => Promise<void> | void;
}

const CATEGORIES: AnnouncementCategory[] = [
  'General',
  'Mass Bunk',
  'Schedule',
  'Exam',
  'Assignment',
];

function formatRelativeTime(ms: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

type StreamItem =
  | { kind: 'message'; id: string; createdAtMs: number; message: ChatMessage }
  | { kind: 'poll'; id: string; createdAtMs: number; poll: Poll };

export function AnnouncementsView({
  announcements,
  chatMessages,
  polls,
  pollVotes,
  subjects,
  slots,
  todayStr,
  currentRole,
  currentUserId,
  canPostAnnouncements,
  browserNotifEnabled,
  onToggleBrowserNotif,
  onCreateAnnouncement,
  onTogglePin,
  onDeleteAnnouncement,
  onSendChatMessage,
  onTogglePinChatMessage,
  onDeleteChatMessage,
  onCreatePoll,
  onVotePoll,
  onTogglePollClosed,
  onCloseAndApplyMassBunk,
  onDeletePoll,
}: AnnouncementsViewProps) {
  // Announcement side composer (collapsed by default for fewer clicks & cleaner notice board)
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('General');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [pinned, setPinned] = useState(false);
  const [annError, setAnnError] = useState('');
  const [posting, setPosting] = useState(false);

  // Chat composer + WhatsApp-style inline Poll sheet
  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [pollSheetOpen, setPollSheetOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(true);
  const [linkEnabled, setLinkEnabled] = useState(false);
  const [linkDate, setLinkDate] = useState('2027-01-22');
  const [linkSlotId, setLinkSlotId] = useState('');
  const [pollError, setPollError] = useState('');
  const [creatingPoll, setCreatingPoll] = useState(false);

  // Pinned chat comment cycling & jump highlight
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const chatItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const slotsOnLinkDate = useMemo(() => {
    const dow = getScheduleDayOfWeek(linkDate || todayStr);
    return slots
      .filter((s) => s.dayOfWeek === dow)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [slots, linkDate, todayStr]);

  // Unified chronological chat stream (messages + WhatsApp-style poll bubbles)
  const chatStream = useMemo<StreamItem[]>(() => {
    const items: StreamItem[] = [
      ...chatMessages.map((message) => ({
        kind: 'message' as const,
        id: message.id,
        createdAtMs: message.createdAtMs,
        message,
      })),
      ...polls.map((poll) => ({
        kind: 'poll' as const,
        id: poll.id,
        createdAtMs: poll.createdAtMs,
        poll,
      })),
    ];
    return items.sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [chatMessages, polls]);

  const pinnedMessages = useMemo(
    () =>
      chatMessages
        .filter((m) => m.pinned)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [chatMessages]
  );

  const activePinned =
    pinnedMessages.length > 0
      ? pinnedMessages[pinnedIdx % pinnedMessages.length]
      : null;

  function jumpToPinned() {
    if (!activePinned) return;
    const el = chatItemRefs.current[activePinned.id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(activePinned.id);
      window.setTimeout(() => setHighlightedId(null), 1600);
    }
    if (pinnedMessages.length > 1) {
      setPinnedIdx((i) => (i + 1) % pinnedMessages.length);
    }
  }

  async function handlePostAnnouncement(e: FormEvent) {
    e.preventDefault();
    setAnnError('');
    if (title.trim().length < 2) {
      setAnnError('Announcement title must be at least 2 characters.');
      return;
    }
    if (body.trim().length < 2) {
      setAnnError('Announcement message cannot be empty.');
      return;
    }
    setPosting(true);
    try {
      await onCreateAnnouncement({
        title: title.trim(),
        body: body.trim(),
        category,
        priority,
        pinned,
      });
      setTitle('');
      setBody('');
      setPriority('normal');
      setPinned(false);
      setComposerOpen(false);
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : 'Unable to post announcement.');
    } finally {
      setPosting(false);
    }
  }

  async function handleSendChat(e: FormEvent) {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    setSending(true);
    try {
      await onSendChatMessage(clean);
      setChatText('');
    } finally {
      setSending(false);
    }
  }

  function applyMassBunkPreset() {
    setPollQuestion('Mass bunk Friday 11:15 AM lecture?');
    setPollOptions(['Yes — cancel class', 'No — attend regularly']);
    setPollAllowMultiple(false);
    if (canPostAnnouncements) {
      setLinkEnabled(true);
    }
    setPollError('');
  }

  async function handleLaunchPoll(e: FormEvent) {
    e.preventDefault();
    setPollError('');
    const cleanQ = pollQuestion.trim();
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (cleanQ.length < 3) {
      setPollError('Ask a question (at least 3 characters).');
      return;
    }
    if (cleanOpts.length < 2) {
      setPollError('Add at least 2 options.');
      return;
    }

    let linkedMassBunk: LinkedMassBunkTarget | null = null;
    if (canPostAnnouncements && linkEnabled) {
      const targetSlot =
        slotsOnLinkDate.find((s) => s.id === linkSlotId) || slotsOnLinkDate[0];
      if (!targetSlot) {
        setPollError('Pick a weekday date with scheduled classes to link auto-cancel.');
        return;
      }
      const sub = subjectMap.get(targetSlot.subjectId);
      const dow = getScheduleDayOfWeek(linkDate);
      linkedMassBunk = {
        subjectId: targetSlot.subjectId,
        date: linkDate,
        slotId: targetSlot.id,
        label: `${sub?.name ?? 'Class'} · ${DAY_NAMES[dow] ?? ''} ${linkDate} (${targetSlot.startTime}–${targetSlot.endTime})`,
      };
    }

    setCreatingPoll(true);
    try {
      await onCreatePoll({
        question: cleanQ,
        options: cleanOpts.slice(0, 6),
        allowMultiple: pollAllowMultiple,
        linkedMassBunk,
      });
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(true);
      setLinkEnabled(false);
      setPollSheetOpen(false);
    } catch (err) {
      setPollError(err instanceof Error ? err.message : 'Unable to send poll.');
    } finally {
      setCreatingPoll(false);
    }
  }

  function handleOptionToggle(poll: Poll, idx: number, currentSelected: number[]) {
    if (poll.closed) return;
    if (poll.allowMultiple) {
      const next = currentSelected.includes(idx)
        ? currentSelected.filter((i) => i !== idx)
        : [...currentSelected, idx].sort((a, b) => a - b);
      onVotePoll(poll, next);
    } else {
      const next = currentSelected.includes(idx) ? [] : [idx];
      onVotePoll(poll, next);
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
            Class Chat &amp; Notices.
          </h1>
          <p className="text-xs sm:text-sm text-[#9398AC] mt-1">
            Live class discussion with inline polls and pinned updates — official notices sit beside it.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleBrowserNotif}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            browserNotifEnabled
              ? 'bg-[#4CC9B8]/15 border-[#4CC9B8]/40 text-[#4CC9B8]'
              : 'bg-white/[0.05] border-white/[0.1] text-[#CFD2DF] hover:text-[#F7F4EF]'
          }`}
        >
          <Bell className="w-3.5 h-3.5" aria-hidden="true" />
          {browserNotifEnabled ? 'Alerts On' : 'Enable Alerts'}
        </button>
      </div>

      {/* Main Column: Live Class Chat (8 cols) | Side Column: Official Notice Board (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-8 glass-panel rounded-3xl flex flex-col h-[calc(100vh-285px)] min-h-[460px] max-h-[680px] overflow-hidden relative">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-base font-semibold text-[#F7F4EF]">Class Chat</h2>
              <p className="text-[11px] text-[#9398AC]">
                Messages, pinned updates &amp; live polls in one stream
              </p>
            </div>
            <span className="text-[11px] font-mono text-[#4CC9B8] tabular-nums">
              {polls.filter((p) => !p.closed).length > 0
                ? `${polls.filter((p) => !p.closed).length} active poll${polls.filter((p) => !p.closed).length === 1 ? '' : 's'}`
                : `${chatMessages.length} msgs`}
            </span>
          </div>

          {/* WhatsApp/Telegram-style Pinned Comment Banner */}
          <AnimatePresence>
            {activePinned && (
              <motion.div
                key={`pinned-${activePinned.id}`}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="shrink-0 bg-[#F2A65A]/[0.1] border-b border-[#F2A65A]/25 px-4 py-2.5 flex items-center justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={jumpToPinned}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-xl bg-[#F2A65A]/20 text-[#F2A65A] flex items-center justify-center shrink-0">
                    <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F2A65A]">
                      Pinned by CR / Admin
                      {pinnedMessages.length > 1
                        ? ` · ${(pinnedIdx % pinnedMessages.length) + 1}/${pinnedMessages.length}`
                        : ''}
                    </p>
                    <p className="text-xs text-[#F7F4EF] truncate">
                      <span className="font-medium text-[#CFD2DF]">{activePinned.authorName}:</span>{' '}
                      {activePinned.body}
                    </p>
                  </div>
                </button>
                {canPostAnnouncements && (
                  <button
                    type="button"
                    onClick={() => onTogglePinChatMessage(activePinned.id, false)}
                    aria-label="Unpin comment"
                    title="Unpin comment"
                    className="p-1.5 rounded-lg text-[#F2A65A] hover:bg-[#F2A65A]/20 cursor-pointer shrink-0"
                  >
                    <PinOff className="w-3.5 h-3.5" />
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Unified Stream: Messages + Inline Poll Bubbles */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {chatStream.length === 0 ? (
              <p className="text-center text-sm text-[#8B90A3] py-12">
                No messages or polls yet. Say hi or drop a quick poll below!
              </p>
            ) : (
              chatStream.map((entry) => {
                if (entry.kind === 'message') {
                  const msg = entry.message;
                  const isOwn = msg.authorId === currentUserId;
                  const canDelete = isOwn || canPostAnnouncements;
                  const isHighlighted = highlightedId === msg.id;

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        chatItemRefs.current[msg.id] = el;
                      }}
                      className={`flex flex-col transition-all duration-500 rounded-2xl ${
                        isOwn ? 'items-end' : 'items-start'
                      } ${isHighlighted ? 'ring-2 ring-[#F2A65A]/70 bg-[#F2A65A]/[0.08] p-1.5 -m-1.5' : ''}`}
                    >
                      <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[#8B90A3] mb-1 px-0.5">
                        <span className="font-medium text-[#CFD2DF]">{msg.authorName}</span>
                        {msg.authorRole !== 'student' && (
                          <span className="text-[#4CC9B8] font-semibold">
                            · {msg.authorRole.toUpperCase()}
                          </span>
                        )}
                        {msg.pinned && (
                          <span className="inline-flex items-center gap-0.5 text-[#F2A65A] font-medium">
                            <Pin className="w-2.5 h-2.5" aria-hidden="true" />
                            Pinned
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatRelativeTime(msg.createdAtMs)}
                        </span>

                        {canPostAnnouncements && (
                          <button
                            type="button"
                            onClick={() => onTogglePinChatMessage(msg.id, !msg.pinned)}
                            aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                            title={msg.pinned ? 'Unpin message' : 'Pin message (CR/Admin)'}
                            className={`ml-0.5 p-0.5 rounded transition-colors cursor-pointer ${
                              msg.pinned
                                ? 'text-[#F2A65A] hover:text-[#F5B777]'
                                : 'text-[#8B90A3] hover:text-[#F2A65A]'
                            }`}
                          >
                            {msg.pinned ? (
                              <PinOff className="w-3 h-3" />
                            ) : (
                              <Pin className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteChatMessage(msg.id)}
                            aria-label="Delete message"
                            className="p-0.5 text-[#8B90A3] hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                          isOwn
                            ? 'bg-[#4CC9B8] text-[#071312] font-medium rounded-tr-md'
                            : msg.pinned
                            ? 'bg-[#F2A65A]/[0.12] border border-[#F2A65A]/35 text-[#F7F4EF] rounded-tl-md'
                            : 'bg-white/[0.07] border border-white/[0.08] text-[#F7F4EF] rounded-tl-md'
                        }`}
                      >
                        {msg.body}
                      </p>
                    </div>
                  );
                }

                // Inline WhatsApp-style Poll Bubble
                const poll = entry.poll;
                const isOwnPoll = poll.authorId === currentUserId;
                const tally = tallyPollVotes(poll, pollVotes);
                const mbEval = evaluateMassBunkPoll(poll, pollVotes);
                const myVote = pollVotes.find(
                  (v) => v.pollId === poll.id && v.userId === currentUserId
                );
                const mySelected = myVote?.selectedIndexes ?? [];
                const canControl = canPostAnnouncements || isOwnPoll;

                return (
                  <div
                    key={poll.id}
                    className={`flex flex-col ${isOwnPoll ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[#8B90A3] mb-1 px-0.5">
                      <span className="inline-flex items-center gap-1 text-[#A892F2] font-semibold">
                        <BarChart2 className="w-3 h-3" aria-hidden="true" />
                        Poll
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#CFD2DF]">{poll.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatRelativeTime(poll.createdAtMs)}
                      </span>
                    </div>

                    <article className="w-full max-w-[460px] rounded-2xl bg-[#141928]/95 border border-[#A892F2]/28 p-4 space-y-2.5 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.7)]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#F7F4EF] leading-snug">
                            {poll.question}
                          </h3>
                          <p className="text-[11px] text-[#9398AC] mt-0.5">
                            {poll.closed ? (
                              <span className="text-[#F28298] font-medium">Closed</span>
                            ) : poll.allowMultiple ? (
                              'Select one or more'
                            ) : (
                              'Select one'
                            )}
                            {' · '}
                            <span className="tabular-nums">
                              {tally.totalVoters} vote{tally.totalVoters === 1 ? '' : 's'}
                            </span>
                          </p>
                          {poll.linkedMassBunk && (
                            <p className="text-[11px] text-[#F2A65A] mt-1 inline-flex items-center gap-1">
                              <Ban className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{poll.linkedMassBunk.label}</span>
                              {poll.appliedCancellationId && (
                                <span className="text-[#5AD39A] shrink-0">· Mass Bunk Logged</span>
                              )}
                            </p>
                          )}
                        </div>
                        {canControl && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onTogglePollClosed(poll.id, !poll.closed)}
                              aria-label={poll.closed ? 'Reopen poll' : 'Close poll'}
                              className="p-1 text-[#8B90A3] hover:text-[#F7F4EF] rounded-lg cursor-pointer"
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
                              className="p-1 text-[#8B90A3] hover:text-[#F87171] rounded-lg cursor-pointer"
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
                              className={`relative w-full text-left rounded-xl px-3 py-2 overflow-hidden transition-colors cursor-pointer disabled:cursor-default border ${
                                selected
                                  ? 'border-[#4CC9B8]/70 bg-[#4CC9B8]/10'
                                  : 'border-white/[0.08] bg-[#0B0D16]/70 hover:border-[#4CC9B8]/40'
                              }`}
                            >
                              <div
                                aria-hidden="true"
                                className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                  selected ? 'bg-[#4CC9B8]/25' : 'bg-white/[0.07]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                              <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-4 h-4 flex items-center justify-center border shrink-0 ${
                                      poll.allowMultiple ? 'rounded-md' : 'rounded-full'
                                    } ${
                                      selected
                                        ? 'bg-[#4CC9B8] border-[#4CC9B8] text-[#071312]'
                                        : 'border-[#6E7B84]'
                                    }`}
                                  >
                                    {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </span>
                                  <span className="text-[#F7F4EF] font-medium truncate">
                                    {opt}
                                  </span>
                                </span>
                                <span className="font-mono tabular-nums text-[#CFD2DF] shrink-0 text-[11px]">
                                  {count} · {pct}%
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {canPostAnnouncements && mbEval.canApply && poll.linkedMassBunk && (
                        <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#F2A65A]">
                            Leads {mbEval.yesVotes}–{mbEval.nextHighest}
                          </span>
                          <button
                            type="button"
                            onClick={() => onCloseAndApplyMassBunk(poll)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#F2A65A] text-[#17110A] rounded-lg hover:bg-[#F5B777] cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            Mark Mass Bunk
                          </button>
                        </div>
                      )}
                    </article>
                  </div>
                );
              })
            )}
          </div>

          {/* WhatsApp-style Inline Poll Composer Sheet right above input bar */}
          <AnimatePresence>
            {pollSheetOpen && (
              <motion.form
                key="chat-poll-sheet"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 14 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                onSubmit={handleLaunchPoll}
                className="shrink-0 border-t border-[#A892F2]/30 bg-[#0E1220]/96 backdrop-blur-xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F7F4EF] inline-flex items-center gap-1.5">
                    <BarChart2 className="w-3.5 h-3.5 text-[#A892F2]" />
                    New Poll in Chat
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={applyMassBunkPreset}
                      className="text-[11px] font-medium text-[#F2A65A] hover:underline cursor-pointer"
                    >
                      Mass Bunk Preset
                    </button>
                    <button
                      type="button"
                      onClick={() => setPollSheetOpen(false)}
                      aria-label="Close poll composer"
                      className="p-1 text-[#9398AC] hover:text-[#F7F4EF] rounded-lg cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  maxLength={240}
                  required
                  placeholder="Ask a question..."
                  className="w-full px-3 py-1.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#8B90A3] focus:outline-none focus:border-[#A892F2]"
                />

                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((o, i) => (i === idx ? e.target.value : o))
                          )
                        }
                        maxLength={100}
                        placeholder={`Option ${idx + 1}`}
                        aria-label={`Poll option ${idx + 1}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#8B90A3]"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove option ${idx + 1}`}
                          className="p-1 text-[#8B90A3] hover:text-[#F87171] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {pollOptions.length < 6 ? (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 font-medium text-[#4CC9B8] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add option
                    </button>
                  ) : (
                    <span />
                  )}
                  <label className="inline-flex items-center gap-1.5 text-[#CFD2DF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pollAllowMultiple}
                      onChange={(e) => setPollAllowMultiple(e.target.checked)}
                      className="rounded border-white/[0.15] bg-[#0B0D16] text-[#4CC9B8]"
                    />
                    Allow multiple
                  </label>
                </div>

                {canPostAnnouncements && (
                  <div className="space-y-2 pt-1.5 border-t border-white/[0.08]">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#F2A65A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linkEnabled}
                        onChange={(e) => {
                          setLinkEnabled(e.target.checked);
                          if (e.target.checked) setPollAllowMultiple(false);
                        }}
                        className="rounded border-white/[0.15] bg-[#0B0D16] text-[#F2A65A]"
                      />
                      Auto-mark mass bunk if option 1 wins
                    </label>
                    {linkEnabled && (
                      <div className="space-y-1.5">
                        <input
                          type="date"
                          value={linkDate}
                          onChange={(e) => {
                            setLinkDate(e.target.value);
                            setLinkSlotId('');
                          }}
                          className="px-2.5 py-1 text-[11px] font-mono border border-white/[0.1] rounded-lg bg-[#0B0D16] text-[#F7F4EF]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {slotsOnLinkDate.length === 0 ? (
                            <span className="text-[11px] text-[#8B90A3]">No classes on this day</span>
                          ) : (
                            slotsOnLinkDate.map((s) => {
                              const active = (linkSlotId || slotsOnLinkDate[0]?.id) === s.id;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => setLinkSlotId(s.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#F2A65A]/20 border-[#F2A65A]/60 text-[#F2A65A] font-medium'
                                      : 'bg-[#0B0D16] border-white/[0.1] text-[#CFD2DF] hover:border-white/[0.25]'
                                  }`}
                                >
                                  {subjectMap.get(s.subjectId)?.name ?? 'Class'} · {s.startTime}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {pollError && <p className="text-[11px] text-[#F87171]">{pollError}</p>}

                <button
                  type="submit"
                  disabled={creatingPoll}
                  className="w-full py-2 text-xs font-semibold rounded-xl bg-[#A892F2] text-[#0E0A1D] hover:bg-[#BAA6F7] disabled:opacity-50 cursor-pointer"
                >
                  {creatingPoll ? 'Posting Poll...' : 'Send Poll to Chat'}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Composer bar with built-in WhatsApp-style Poll button */}
          <form
            onSubmit={handleSendChat}
            className="shrink-0 p-3.5 border-t border-white/[0.08] flex items-center gap-2 bg-[#0B0D16]/45"
          >
            <button
              type="button"
              onClick={() => setPollSheetOpen((v) => !v)}
              aria-label="Create poll in chat"
              title="Create poll in chat"
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                pollSheetOpen
                  ? 'bg-[#A892F2]/25 border-[#A892F2]/55 text-[#A892F2]'
                  : 'bg-white/[0.05] border-white/[0.1] text-[#CFD2DF] hover:text-[#A892F2] hover:border-[#A892F2]/40'
              }`}
            >
              <BarChart2 className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Write a message to the class..."
              maxLength={1000}
              aria-label="Class chat message"
              className="flex-1 min-w-0 px-3.5 py-2 text-sm border border-white/[0.1] rounded-xl bg-[#0B0D16]/75 text-[#F7F4EF] placeholder:text-[#8B90A3] focus:outline-none focus:border-[#4CC9B8]"
            />
            <button
              type="submit"
              disabled={sending || !chatText.trim()}
              aria-label="Send message"
              className="p-2.5 bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Side Column: Compact Official Notice Board */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="glass-panel rounded-3xl overflow-hidden max-h-[680px] flex flex-col">
            <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#F7F4EF]">
                  Notice Board
                </h2>
                <p className="text-[11px] text-[#9398AC] tabular-nums">
                  {announcements.length} official notice{announcements.length === 1 ? '' : 's'}
                </p>
              </div>
              {canPostAnnouncements && (
                <button
                  type="button"
                  onClick={() => setComposerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#071312] bg-[#4CC9B8] rounded-xl hover:bg-[#5FD6C6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {composerOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                  {composerOpen ? 'Close' : 'Post'}
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {canPostAnnouncements && composerOpen && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handlePostAnnouncement}
                  className="overflow-hidden border-b border-white/[0.08] bg-[#0B0D16]/55"
                >
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#F7F4EF]">New Notice</span>
                      <span className="text-[10px] font-mono text-[#4CC9B8]">
                        {currentRole.toUpperCase()}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Headline (e.g. Applied Physics shifted to LH-105)"
                      maxLength={140}
                      required
                      className="w-full px-3 py-1.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#8B90A3] focus:outline-none focus:border-[#4CC9B8]"
                    />
                    <textarea
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Details, deadline, or venue..."
                      maxLength={2000}
                      rows={2}
                      required
                      className="w-full px-3 py-1.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#8B90A3] focus:outline-none focus:border-[#4CC9B8] resize-none"
                    />
                    <div className="flex flex-wrap gap-1">
                      {CATEGORIES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCategory(c)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer ${
                            category === c
                              ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/50 text-[#4CC9B8]'
                              : 'bg-white/[0.03] border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPriority((p) => (p === 'urgent' ? 'normal' : 'urgent'))
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer ${
                            priority === 'urgent'
                              ? 'bg-[#F28298]/20 border-[#F28298]/50 text-[#F28298]'
                              : 'border-white/[0.08] text-[#9398AC]'
                          }`}
                        >
                          Urgent
                        </button>
                        <button
                          type="button"
                          onClick={() => setPinned((p) => !p)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer ${
                            pinned
                              ? 'bg-[#F2A65A]/20 border-[#F2A65A]/50 text-[#F2A65A]'
                              : 'border-white/[0.08] text-[#9398AC]'
                          }`}
                        >
                          Pin
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={posting}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-[#071312] bg-[#4CC9B8] rounded-xl hover:bg-[#5FD6C6] disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                        {posting ? 'Saving...' : 'Publish'}
                      </button>
                    </div>
                    {annError && (
                      <p className="text-[11px] text-[#F87171]" role="alert">
                        {annError}
                      </p>
                    )}
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            <div className="divide-y divide-white/[0.06] overflow-y-auto flex-1">
              {announcements.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#8B90A3]">
                  No notices posted yet.
                </p>
              ) : (
                announcements.map((ann) => (
                  <article key={ann.id} className="p-4 hover:bg-white/[0.02] transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#8B90A3]">
                          {ann.pinned && (
                            <Pin className="w-3 h-3 text-[#F2A65A]" aria-hidden="true" />
                          )}
                          <span
                            className={
                              ann.priority === 'urgent'
                                ? 'text-[#F28298] font-semibold'
                                : 'font-medium text-[#9398AC]'
                            }
                          >
                            {ann.priority === 'urgent' ? 'Urgent' : ann.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ann.authorName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatRelativeTime(ann.createdAtMs)}
                          </span>
                        </div>
                        <h3 className="text-xs sm:text-[13px] font-semibold text-[#F7F4EF] mt-1 leading-snug">
                          {ann.title}
                        </h3>
                        <p className="text-xs text-[#C8D0D5]/85 mt-1 leading-relaxed whitespace-pre-wrap">
                          {ann.body}
                        </p>
                      </div>
                      {canPostAnnouncements && (
                        <div className="flex flex-col gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onTogglePin(ann.id, !ann.pinned)}
                            aria-label={ann.pinned ? `Unpin ${ann.title}` : `Pin ${ann.title}`}
                            className={`p-1 rounded-lg transition-colors cursor-pointer ${
                              ann.pinned
                                ? 'text-[#F2A65A] bg-[#F2A65A]/15'
                                : 'text-[#8B90A3] hover:text-[#F7F4EF] hover:bg-white/[0.07]'
                            }`}
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAnnouncement(ann.id)}
                            aria-label={`Delete ${ann.title}`}
                            className="p-1 text-[#8B90A3] hover:text-[#F87171] hover:bg-[#F87171]/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
