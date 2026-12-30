import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  BarChart2,
  Bell,
  BellOff,
  Clock,
  Lock,
  Megaphone,
  MessageCircle,
  Pin,
  PinOff,
  Plus,
  Search,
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
import { playDone, playTap } from '../utils/focusFeedback';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  chatMessages: ChatMessage[];
  polls: Poll[];
  pollVotes: PollVote[];
  subjects: Subject[];
  slots: ScheduleSlot[];
  todayStr: string;
  groupTitle?: string;
  memberCount?: number;
  currentRole: UserRole;
  currentUserId: string;
  canPostAnnouncements: boolean;
  chatRetentionDays?: number;
  onUpdateChatRetention?: (days: number) => Promise<void> | void;
  browserNotifEnabled: boolean;
  onToggleBrowserNotif: () => void;
  onCreateAnnouncement?: (ann: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    category: AnnouncementCategory;
    pinned: boolean;
  }) => Promise<void> | void;
  onTogglePinAnnouncement?: (id: string, pinned: boolean) => void;
  onDeleteAnnouncement?: (id: string) => void;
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

const RETENTION_OPTIONS = [
  { days: 1, label: '1d' },
  { days: 3, label: '3d' },
  { days: 7, label: '7d' },
  { days: 14, label: '14d' },
  { days: 30, label: '30d' },
  { days: 0, label: 'Off' },
];

const ANN_CATEGORIES: AnnouncementCategory[] = ['General', 'Mass Bunk', 'Schedule', 'Exam', 'Assignment'];

function formatRetentionLabel(days: number): string {
  if (days <= 0) return 'Messages kept forever';
  if (days === 1) return 'Disappears after 1 day';
  if (days === 7) return 'Disappears after 7 days';
  if (days === 14) return 'Disappears after 2 weeks';
  if (days === 30) return 'Disappears after 30 days';
  return `Disappears after ${days} days`;
}

function formatClockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}

function formatRelative(ms: number): string {
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function AnnouncementsView({
  announcements,
  chatMessages,
  polls,
  pollVotes,
  subjects,
  slots,
  todayStr,
  groupTitle = 'Class Chat',
  memberCount,
  currentRole,
  currentUserId,
  canPostAnnouncements,
  chatRetentionDays = 7,
  onUpdateChatRetention,
  browserNotifEnabled,
  onToggleBrowserNotif,
  onCreateAnnouncement,
  onTogglePinAnnouncement,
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
  const [mobileTab, setMobileTab] = useState<'chat' | 'announcements'>('chat');
  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [retentionMenuOpen, setRetentionMenuOpen] = useState(false);

  // Poll composer modal
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [isMassBunkPoll, setIsMassBunkPoll] = useState(false);
  const [bunkDate, setBunkDate] = useState(todayStr);
  const [bunkSlotId, setBunkSlotId] = useState('');

  // Announcement composer
  const [annOpen, setAnnOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('General');
  const [annPriority, setAnnPriority] = useState<AnnouncementPriority>('normal');
  const [annPinned, setAnnPinned] = useState(false);
  const [annSubmitting, setAnnSubmitting] = useState(false);

  const feedEndRef = useRef<HTMLDivElement>(null);
  const canDeleteAny = canPostAnnouncements || currentRole === 'cr' || currentRole === 'admin';
  const showRetentionAdmin = currentRole === 'admin';

  // Filter disappearing messages according to chatRetentionDays (default 7 days)
  const visibleMessages = useMemo(() => {
    const cutoffMs = chatRetentionDays > 0 ? Date.now() - chatRetentionDays * 86400_000 : 0;
    const q = searchQuery.trim().toLowerCase();
    return chatMessages.filter((m) => {
      if (cutoffMs > 0 && m.createdAtMs < cutoffMs) return false;
      if (q && !m.body.toLowerCase().includes(q) && !m.authorName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [chatMessages, chatRetentionDays, searchQuery]);

  const hiddenExpiredCount = useMemo(() => {
    if (chatRetentionDays <= 0) return 0;
    const cutoffMs = Date.now() - chatRetentionDays * 86400_000;
    return chatMessages.filter((m) => m.createdAtMs < cutoffMs).length;
  }, [chatMessages, chatRetentionDays]);

  const pinnedMessages = useMemo(
    () => visibleMessages.filter((m) => m.pinned),
    [visibleMessages]
  );

  // Combine messages and polls chronologically
  const timeline = useMemo(() => {
    const items: Array<
      | { kind: 'msg'; id: string; ms: number; msg: ChatMessage }
      | { kind: 'poll'; id: string; ms: number; poll: Poll }
    > = [];
    for (const m of visibleMessages) items.push({ kind: 'msg', id: `m-${m.id}`, ms: m.createdAtMs, msg: m });
    for (const p of polls) items.push({ kind: 'poll', id: `p-${p.id}`, ms: p.createdAtMs, poll: p });
    return items.sort((a, b) => a.ms - b.ms);
  }, [visibleMessages, polls]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [timeline.length]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const slotsForBunkDate = useMemo(() => {
    const dow = getScheduleDayOfWeek(bunkDate);
    return slots.filter((s) => s.dayOfWeek === dow);
  }, [slots, bunkDate]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await onSendChatMessage(clean);
      setChatText('');
      playTap();
    } finally {
      setSending(false);
    }
  }

  async function handleCreatePollSubmit(e: FormEvent) {
    e.preventDefault();
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (q.length < 3 || opts.length < 2) return;

    let linkedMassBunk: LinkedMassBunkTarget | null = null;
    if (isMassBunkPoll && bunkSlotId) {
      const slot = slots.find((s) => s.id === bunkSlotId);
      const sub = slot ? subjectMap.get(slot.subjectId) : null;
      if (slot) {
        const dow = getScheduleDayOfWeek(bunkDate);
        linkedMassBunk = {
          subjectId: slot.subjectId,
          date: bunkDate,
          slotId: slot.id,
          label: `${sub?.name ?? 'Class'} · ${DAY_NAMES[dow] ?? ''} ${bunkDate} (${slot.startTime}–${slot.endTime})`,
        };
      }
    }

    await onCreatePoll({ question: q, options: opts, allowMultiple: pollAllowMultiple, linkedMassBunk });
    playDone(1);
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollAllowMultiple(false);
    setIsMassBunkPoll(false);
    setPollOpen(false);
  }

  async function handleCreateAnnouncementSubmit(e: FormEvent) {
    e.preventDefault();
    if (!onCreateAnnouncement || annTitle.trim().length < 2 || annBody.trim().length < 2) return;
    setAnnSubmitting(true);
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
      setAnnOpen(false);
      playDone(2);
    } finally {
      setAnnSubmitting(false);
    }
  }

  const chatPane = (
    <section className="f-card flex flex-col flex-1 min-h-0 h-full !p-0 overflow-hidden">
      {/* Chat Header */}
      <header
        className="px-4 py-3 flex items-center justify-between gap-2 shrink-0"
        style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}
      >
        <div className="min-w-0">
          <h2 className="text-[20px] font-bold leading-none truncate" style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}>
            {groupTitle}
          </h2>
          <p className="text-[12px] mt-1 flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--mute)' }}>
            {memberCount ? <span>{memberCount} members ·</span> : null}
            <Clock className="w-3 h-3" style={{ color: 'var(--sun)' }} />
            <span>{formatRetentionLabel(chatRetentionDays)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showRetentionAdmin && onUpdateChatRetention && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setRetentionMenuOpen((v) => !v)}
                className="f-btn !min-h-[34px] !px-2.5 text-[12px]"
                title="Disappearing messages duration"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{chatRetentionDays > 0 ? `${chatRetentionDays}d` : 'Off'}</span>
              </button>
              {retentionMenuOpen && (
                <div
                  className="absolute right-0 mt-1.5 p-2 rounded-2xl shadow-2xl z-30 w-[210px] space-y-1.5"
                  style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                >
                  <p className="text-[11px] font-semibold px-1.5" style={{ color: 'var(--mute)' }}>
                    Keep chat messages for
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {RETENTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={async () => {
                          playTap();
                          await onUpdateChatRetention(opt.days);
                          setRetentionMenuOpen(false);
                        }}
                        className="min-h-[32px] rounded-xl text-[12px] font-semibold cursor-pointer"
                        style={
                          chatRetentionDays === opt.days
                            ? { background: 'var(--grad)', color: 'var(--on)' }
                            : { background: 'var(--well)', color: 'var(--ink)' }
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search chat"
            className="f-ic !w-9 !h-9"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleBrowserNotif}
            aria-label={browserNotifEnabled ? 'Mute notifications' : 'Enable notifications'}
            className="f-ic !w-9 !h-9"
            style={browserNotifEnabled ? { color: 'var(--sun)' } : undefined}
          >
            {browserNotifEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Search Bar */}
      {searchOpen && (
        <div className="px-4 py-2 flex items-center gap-2 shrink-0" style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages…"
            autoFocus
            className="f-input !py-1.5 text-[13px]"
            style={{ background: 'var(--card)' }}
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            className="f-ic !w-8 !h-8"
            aria-label="Close search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pinned message strip */}
      {pinnedMessages.length > 0 && (
        <div
          className="px-4 py-2 flex items-center gap-2 text-[12.5px] shrink-0"
          style={{ borderBottom: '1px solid var(--line)', background: 'color-mix(in srgb, var(--sun) 9%, var(--card))' }}
        >
          <Pin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sun)' }} />
          <span className="truncate flex-1" style={{ color: 'var(--ink)' }}>
            <strong>{pinnedMessages[0].authorName}:</strong> {pinnedMessages[0].body}
          </span>
        </div>
      )}

      {/* Messages & Polls Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-5 py-4 space-y-3" style={{ background: 'var(--bg)' }}>
        {hiddenExpiredCount > 0 && (
          <p className="text-center text-[11.5px] py-1" style={{ color: 'var(--mute)' }}>
            {hiddenExpiredCount} older message{hiddenExpiredCount === 1 ? '' : 's'} hidden (older than {chatRetentionDays}d)
          </p>
        )}

        {timeline.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
            <MessageCircle className="w-9 h-9 mb-2 opacity-40" style={{ color: 'var(--mute)' }} />
            <p className="text-[14px] font-medium" style={{ color: 'var(--ink)' }}>No messages yet</p>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--mute)' }}>
              Start a class conversation or create a poll below.
            </p>
          </div>
        ) : (
          timeline.map((item) => {
            if (item.kind === 'poll') {
              const { poll } = item;
              const votesForPoll = pollVotes.filter((v) => v.pollId === poll.id);
              const myVote = votesForPoll.find((v) => v.userId === currentUserId);
              const myIndexes = myVote?.selectedIndexes ?? [];
              const { counts, totalVoters } = tallyPollVotes(poll, votesForPoll);
              const canManagePoll = canDeleteAny || poll.authorId === currentUserId;
              const massBunkEval = poll.linkedMassBunk
                ? evaluateMassBunkPoll(poll, votesForPoll)
                : null;

              return (
                <div
                  key={item.id}
                  className="mx-auto max-w-[460px] rounded-2xl p-4 space-y-2.5"
                  style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--sun)' }}>
                        {poll.linkedMassBunk ? 'Mass bunk poll' : 'Poll'} · {poll.authorName}
                      </span>
                      <p className="text-[14.5px] font-semibold mt-0.5 leading-snug" style={{ color: 'var(--ink)' }}>
                        {poll.question}
                      </p>
                      {poll.linkedMassBunk && (
                        <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--mute)' }}>
                          {poll.linkedMassBunk.label}
                        </p>
                      )}
                    </div>
                    {poll.closed && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0" style={{ background: 'var(--well)', color: 'var(--mute)' }}>
                        Closed
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {poll.options.map((opt, idx) => {
                      const count = counts[idx] ?? 0;
                      const pct = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
                      const selected = myIndexes.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={poll.closed}
                          onClick={() => {
                            const next = poll.allowMultiple
                              ? selected
                                ? myIndexes.filter((x) => x !== idx)
                                : [...myIndexes, idx]
                              : [idx];
                            void onVotePoll(poll, next);
                          }}
                          className="w-full relative overflow-hidden rounded-xl px-3 py-2 text-left text-[13px] font-medium cursor-pointer disabled:cursor-default"
                          style={{
                            background: 'var(--well)',
                            border: selected ? '1px solid var(--sun)' : '1px solid var(--line)',
                            color: 'var(--ink)',
                          }}
                        >
                          <span
                            className="absolute inset-y-0 left-0 opacity-20 transition-all"
                            style={{ width: `${pct}%`, background: 'var(--sun)' }}
                          />
                          <span className="relative flex items-center justify-between gap-2">
                            <span>{opt}</span>
                            <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--mute)' }}>
                              {count} ({pct}%)
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px]" style={{ color: 'var(--mute)' }}>
                    <span>{totalVoters} vote{totalVoters === 1 ? '' : 's'}</span>
                    <div className="flex items-center gap-1.5">
                      {canPostAnnouncements && poll.linkedMassBunk && !poll.appliedCancellationId && massBunkEval?.shouldCancel && (
                        <button
                          type="button"
                          onClick={() => void onCloseAndApplyMassBunk(poll)}
                          className="f-btn f-btn-hot !min-h-[28px] !px-2.5 text-[11px]"
                        >
                          <Ban className="w-3 h-3" /> Apply Bunk
                        </button>
                      )}
                      {canManagePoll && (
                        <>
                          <button
                            type="button"
                            onClick={() => void onTogglePollClosed(poll.id, !poll.closed)}
                            className="f-btn !min-h-[28px] !px-2.5 text-[11px]"
                          >
                            {poll.closed ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            {poll.closed ? 'Reopen' : 'Close'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeletePoll(poll.id)}
                            aria-label="Delete poll"
                            className="p-1.5 rounded-lg cursor-pointer"
                            style={{ color: '#ff8ea0' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            const { msg } = item;
            const isMine = msg.authorId === currentUserId;
            const canDeleteThis = canDeleteAny || isMine;

            return (
              <div key={item.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className="max-w-[85%] sm:max-w-[74%] rounded-2xl px-3.5 py-2.5 space-y-1"
                  style={
                    isMine
                      ? { background: 'var(--grad)', color: 'var(--on)' }
                      : { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)' }
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className="text-[11.5px] font-bold flex items-center gap-1.5"
                      style={{ color: isMine ? 'inherit' : 'var(--sun)', opacity: isMine ? 0.85 : 1 }}
                    >
                      {msg.authorName}
                      {msg.authorRole !== 'student' && (
                        <span
                          className="text-[9.5px] uppercase tracking-wider px-1.5 py-0.2 rounded-full"
                          style={{ background: 'rgba(0,0,0,0.18)' }}
                        >
                          {msg.authorRole}
                        </span>
                      )}
                    </span>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {canDeleteAny && (
                        <button
                          type="button"
                          onClick={() => void onTogglePinChatMessage(msg.id, !msg.pinned)}
                          aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                          className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          {msg.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {canDeleteThis && (
                        <button
                          type="button"
                          onClick={() => onDeleteChatMessage(msg.id)}
                          aria-label="Delete message"
                          title="Delete message"
                          className="p-1 rounded-md opacity-75 hover:opacity-100 cursor-pointer"
                          style={{ color: isMine ? 'inherit' : '#ff8ea0' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>

                  <p className="text-[10px] text-right opacity-70 tabular-nums">
                    {msg.pinned ? 'Pinned · ' : ''}
                    {formatClockTime(msg.createdAtMs)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 flex items-center gap-2 shrink-0"
        style={{ borderTop: '1px solid var(--line)', background: 'var(--card)' }}
      >
        <button
          type="button"
          onClick={() => setPollOpen(true)}
          aria-label="Create poll"
          title="Create poll"
          className="f-ic shrink-0"
        >
          <BarChart2 className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={chatText}
          onChange={(e) => setChatText(e.target.value)}
          placeholder="Message the class…"
          maxLength={1000}
          className="f-input rounded-full px-4"
        />
        <button
          type="submit"
          disabled={!chatText.trim() || sending}
          aria-label="Send message"
          className="f-ic shrink-0 disabled:opacity-40"
          style={{ background: 'var(--grad)', color: 'var(--on)' }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </section>
  );

  const announcementsPane = (
    <section className="f-card flex flex-col flex-1 min-h-0 h-full !p-0 overflow-hidden">
      <header
        className="px-4 py-3 flex items-center justify-between gap-2 shrink-0"
        style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}
      >
        <div>
          <h2 className="text-[20px] font-bold leading-none flex items-center gap-2" style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}>
            <Megaphone className="w-4.5 h-4.5" style={{ color: 'var(--sun)' }} />
            Announcements
          </h2>
          <p className="text-[12px] mt-1" style={{ color: 'var(--mute)' }}>
            Official updates from CR &amp; Admin
          </p>
        </div>

        {canPostAnnouncements && onCreateAnnouncement && (
          <button
            type="button"
            onClick={() => setAnnOpen((v) => !v)}
            className="f-btn f-btn-hot !min-h-[34px] !px-3 text-[12.5px]"
          >
            {annOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {annOpen ? 'Close' : 'Post'}
          </button>
        )}
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3" style={{ background: 'var(--bg)' }}>
        {annOpen && canPostAnnouncements && onCreateAnnouncement && (
          <form
            onSubmit={handleCreateAnnouncementSubmit}
            className="rounded-2xl p-3.5 space-y-2.5"
            style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
          >
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Headline"
              required
              className="f-input"
            />
            <textarea
              rows={3}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Details for the whole class…"
              required
              className="f-input resize-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {ANN_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAnnCategory(c)}
                  className="f-btn !min-h-[28px] !px-2.5 text-[11px]"
                  style={annCategory === c ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAnnPriority((p) => (p === 'urgent' ? 'normal' : 'urgent'))}
                  className="f-btn !min-h-[30px] !px-2.5 text-[11.5px]"
                  style={annPriority === 'urgent' ? { background: 'rgba(242,130,152,0.2)', color: '#ffb8c6' } : undefined}
                >
                  {annPriority === 'urgent' ? 'Urgent' : 'Normal'}
                </button>
                <button
                  type="button"
                  onClick={() => setAnnPinned((p) => !p)}
                  className="f-btn !min-h-[30px] !px-2.5 text-[11.5px]"
                  style={annPinned ? { color: 'var(--sun)' } : undefined}
                >
                  <Pin className="w-3 h-3" /> {annPinned ? 'Pinned' : 'Pin'}
                </button>
              </div>
              <button type="submit" disabled={annSubmitting} className="f-btn f-btn-hot !min-h-[32px] !px-3.5 text-[12px]">
                {annSubmitting ? 'Posting…' : 'Publish'}
              </button>
            </div>
          </form>
        )}

        {announcements.length === 0 ? (
          <div className="text-center py-12 px-4">
            <Megaphone className="w-8 h-8 mx-auto mb-2 opacity-40" style={{ color: 'var(--mute)' }} />
            <p className="text-[13.5px]" style={{ color: 'var(--mute)' }}>No announcements yet.</p>
          </div>
        ) : (
          announcements.map((ann) => (
            <article
              key={ann.id}
              className="rounded-2xl p-3.5 space-y-1.5"
              style={{
                background: 'var(--card)',
                border: ann.priority === 'urgent'
                  ? '1px solid rgba(242, 130, 152, 0.4)'
                  : '1px solid var(--line)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {ann.pinned && <Pin className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} />}
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                    style={
                      ann.priority === 'urgent'
                        ? { background: 'rgba(242,130,152,0.18)', color: '#ffb8c6' }
                        : { background: 'var(--well)', color: 'var(--mute)' }
                    }
                  >
                    {ann.priority === 'urgent' ? 'Urgent' : ann.category}
                  </span>
                </div>
                {canPostAnnouncements && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {onTogglePinAnnouncement && (
                      <button
                        type="button"
                        onClick={() => onTogglePinAnnouncement(ann.id, !ann.pinned)}
                        className="p-1 rounded-md cursor-pointer"
                        style={{ color: ann.pinned ? 'var(--sun)' : 'var(--mute)' }}
                        aria-label="Pin announcement"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onDeleteAnnouncement && (
                      <button
                        type="button"
                        onClick={() => onDeleteAnnouncement(ann.id)}
                        className="p-1 rounded-md cursor-pointer"
                        style={{ color: '#ff8ea0' }}
                        aria-label="Delete announcement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <h3 className="text-[14.5px] font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
                {ann.title}
              </h3>
              <p className="text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--mute)' }}>
                {ann.body}
              </p>
              <p className="text-[11px] pt-0.5" style={{ color: 'var(--mute)' }}>
                {ann.authorName} · {formatRelative(ann.createdAtMs)}
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full gap-2.5">
      {/* Mobile-only top switcher: Chat | Announcements */}
      <div className="md:hidden shrink-0">
        <div className="f-seg w-full" role="tablist" aria-label="Chat sections">
          <button
            type="button"
            role="tab"
            aria-pressed={mobileTab === 'chat'}
            onClick={() => {
              playTap();
              setMobileTab('chat');
            }}
            className="flex-1 flex items-center justify-center gap-1.5"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-pressed={mobileTab === 'announcements'}
            onClick={() => {
              playTap();
              setMobileTab('announcements');
            }}
            className="flex-1 flex items-center justify-center gap-1.5"
          >
            <Megaphone className="w-3.5 h-3.5" />
            Announcements
          </button>
        </div>
      </div>

      {/* Mobile: single active pane */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col">
        {mobileTab === 'chat' ? chatPane : announcementsPane}
      </div>

      {/* Desktop: side-by-side Chat + Announcements */}
      <div className="hidden md:grid md:grid-cols-12 gap-3.5 flex-1 min-h-0">
        <div className="md:col-span-7 lg:col-span-8 flex flex-col min-h-0 h-full">{chatPane}</div>
        <div className="md:col-span-5 lg:col-span-4 flex flex-col min-h-0 h-full">{announcementsPane}</div>
      </div>

      {/* Poll Composer Modal */}
      <AnimatePresence>
        {pollOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => setPollOpen(false)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleCreatePollSubmit}
              className="w-full max-w-md rounded-[24px] p-5 space-y-3.5"
              style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[22px] font-bold" style={{ fontFamily: 'var(--num)' }}>Create poll</h3>
                <button type="button" onClick={() => setPollOpen(false)} className="f-ic !w-9 !h-9" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question…"
                required
                className="f-input"
              />

              <div className="space-y-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex gap-1.5">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const next = [...pollOptions];
                        next[idx] = e.target.value;
                        setPollOptions(next);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      required={idx < 2}
                      className="f-input"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                        className="f-ic !w-10 !h-10 shrink-0"
                        aria-label="Remove option"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions([...pollOptions, ''])}
                    className="f-btn !min-h-[34px] !px-3 text-[12px]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add option
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPollAllowMultiple((v) => !v)}
                  className="f-btn !min-h-[32px] !px-3 text-[12px]"
                  style={pollAllowMultiple ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
                >
                  Allow multiple
                </button>
                {canPostAnnouncements && (
                  <button
                    type="button"
                    onClick={() => setIsMassBunkPoll((v) => !v)}
                    className="f-btn !min-h-[32px] !px-3 text-[12px]"
                    style={isMassBunkPoll ? { background: 'rgba(242,166,90,0.2)', color: 'var(--sun)' } : undefined}
                  >
                    Link Mass Bunk
                  </button>
                )}
              </div>

              {isMassBunkPoll && (
                <div className="space-y-2">
                  <input type="date" value={bunkDate} onChange={(e) => setBunkDate(e.target.value)} className="f-input" />
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select class for mass bunk poll">
                    {slotsForBunkDate.length === 0 ? (
                      <span className="text-xs" style={{ color: 'var(--mute)' }}>
                        No scheduled classes on {bunkDate}.
                      </span>
                    ) : (
                      slotsForBunkDate.map((s) => {
                        const active = bunkSlotId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setBunkSlotId(active ? '' : s.id)}
                            className="px-2.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer"
                            style={{
                              background: active ? 'var(--grad)' : 'var(--well)',
                              color: active ? 'var(--on)' : 'var(--mute)',
                              border: active ? '1px solid transparent' : '1px solid var(--line)',
                            }}
                          >
                            {subjectMap.get(s.subjectId)?.name ?? 'Class'} ({s.startTime})
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <button type="submit" className="f-btn f-btn-hot w-full">
                Post poll
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
