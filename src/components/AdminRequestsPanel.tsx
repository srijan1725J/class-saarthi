import { useState, type FormEvent } from 'react';
import { Inbox, Lightbulb, Send, Trash2 } from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  UserRole,
} from '../types/domain';

interface AdminRequestsPanelProps {
  requests: AdminRequest[];
  currentRole: UserRole;
  currentUserId: string;
  onCreateRequest: (payload: {
    category: AdminRequestCategory;
    subject: string;
    message: string;
  }) => Promise<void> | void;
  onUpdateRequest: (
    requestId: string,
    status: AdminRequestStatus,
    adminReply: string
  ) => Promise<void> | void;
  onDeleteRequest: (requestId: string) => Promise<void> | void;
}

const CATEGORIES: Array<{ id: AdminRequestCategory; label: string }> = [
  { id: 'General', label: 'General' },
  { id: 'Role / CR Access', label: 'CR Access' },
  { id: 'Feature Request', label: 'Feature' },
  { id: 'Schedule Issue', label: 'Schedule' },
  { id: 'Subject / Vault', label: 'Notes' },
  { id: 'Attendance Help', label: 'Attendance' },
];

const STATUS_LABEL: Record<AdminRequestStatus, { text: string; color: string }> = {
  open: { text: 'Open', color: 'var(--sun)' },
  reviewed: { text: 'Seen', color: 'var(--accent-teal)' },
  resolved: { text: 'Done', color: 'var(--accent-teal)' },
};

export function AdminRequestsPanel({
  requests,
  currentRole,
  currentUserId,
  onCreateRequest,
  onUpdateRequest,
  onDeleteRequest,
}: AdminRequestsPanelProps) {
  const isAdmin = currentRole === 'admin';

  // Simple student / CR composer
  const [category, setCategory] = useState<AdminRequestCategory>('General');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const [formErr, setFormErr] = useState('');
  const [filter, setFilter] = useState<'all' | 'features' | 'open'>('all');

  // Reply drafts per request (Admin)
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormErr('');
    setFormMsg('');
    const cleanMsg = message.trim();
    if (cleanMsg.length < 4) {
      setFormErr('Please write a short message first.');
      return;
    }
    const autoSubject =
      cleanMsg.length > 60 ? `${cleanMsg.slice(0, 57).trimEnd()}...` : cleanMsg;

    setSending(true);
    try {
      await onCreateRequest({
        category,
        subject: autoSubject,
        message: cleanMsg,
      });
      setMessage('');
      setFormMsg('Message sent to the admin.');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  const scopedRequests = isAdmin
    ? requests
    : requests.filter((r) => r.authorId === currentUserId);
  const featureCount = scopedRequests.filter((r) => r.category === 'Feature Request').length;
  const openCount = scopedRequests.filter((r) => r.status === 'open').length;
  const visibleRequests = isAdmin
    ? scopedRequests.filter((r) =>
        filter === 'features'
          ? r.category === 'Feature Request'
          : filter === 'open'
          ? r.status === 'open'
          : true
      )
    : scopedRequests;

  return (
    <section className="f-card overflow-hidden">
      <div
        className="p-5 sm:px-6 flex flex-wrap items-center justify-between gap-2.5"
        style={{ borderBottom: '1px solid var(--line)' }}
      >
        <div>
          <h2
            className="text-base font-semibold flex items-center gap-2"
            style={{ color: 'var(--ink)' }}
          >
            <Inbox className="w-4 h-4" style={{ color: 'var(--sun)' }} aria-hidden="true" />
            {isAdmin ? 'Admin Inbox' : 'Message Admin'}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
            {isAdmin
              ? 'Messages from students and CRs.'
              : 'Pick a topic and send a quick note.'}
          </p>
        </div>

        {isAdmin && (
          <div className="f-seg" role="group" aria-label="Filter requests">
            {(
              [
                { id: 'all', label: `All (${requests.length})` },
                { id: 'features', label: `Ideas (${featureCount})` },
                { id: 'open', label: `Open (${openCount})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={filter === chip.id}
                onClick={() => setFilter(chip.id)}
                className="text-[11.5px] px-2.5 min-h-[30px]"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Simple Composer for Students & CRs (button topics, NO dropdowns) */}
      {!isAdmin && (
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:px-6 space-y-3"
          style={{
            borderBottom: '1px solid var(--line)',
            background: 'color-mix(in srgb, var(--well) 55%, transparent)',
          }}
        >
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Message topic">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(c.id)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    background: active ? 'var(--grad)' : 'var(--well)',
                    color: active ? 'var(--on)' : 'var(--mute)',
                    border: active ? '1px solid transparent' : '1px solid var(--line)',
                  }}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={2000}
            rows={3}
            required
            placeholder="Write your message for the admin..."
            aria-label="Message for the admin"
            className="f-input w-full resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs min-h-[16px]">
              {formErr && <span style={{ color: 'var(--hot)' }}>{formErr}</span>}
              {formMsg && <span style={{ color: 'var(--accent-teal)' }}>{formMsg}</span>}
            </span>
            <button
              type="submit"
              disabled={sending}
              className="f-btn f-btn-hot inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send Message'}
            </button>
          </div>
        </form>
      )}

      {/* Request List */}
      {visibleRequests.length === 0 ? (
        <p className="p-8 text-center text-xs" style={{ color: 'var(--mute)' }}>
          {isAdmin
            ? 'No messages waiting right now.'
            : 'No messages sent yet.'}
        </p>
      ) : (
        <ul>
          {visibleRequests.map((req, idx) => {
            const draft = replyDrafts[req.id] ?? req.adminReply ?? '';
            const statusMeta = STATUS_LABEL[req.status];
            return (
              <li
                key={req.id}
                className="p-5 sm:px-6 space-y-2.5"
                style={{ borderTop: idx > 0 ? '1px solid var(--line)' : 'none' }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div
                      className="flex flex-wrap items-center gap-2 text-[11px] font-medium"
                      style={{ color: 'var(--mute)' }}
                    >
                      <span
                        className="font-semibold uppercase tracking-wide"
                        style={{ color: statusMeta.color }}
                      >
                        {statusMeta.text}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1" style={{ color: req.category === 'Feature Request' ? 'var(--sun)' : 'var(--mute)' }}>
                        {req.category === 'Feature Request' && (
                          <Lightbulb className="w-3 h-3" aria-hidden="true" />
                        )}
                        {req.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: 'var(--ink)' }}>
                        {req.authorName}
                      </span>
                      {isAdmin && req.authorRole !== 'student' && (
                        <span className="uppercase text-[10px] opacity-80">
                          ({req.authorRole})
                        </span>
                      )}
                    </div>
                    <p
                      className="text-sm mt-1.5 leading-relaxed whitespace-pre-wrap"
                      style={{ color: 'var(--ink)' }}
                    >
                      {req.message}
                    </p>
                    {isAdmin && req.authorEmail && (
                      <p className="text-[11px] mt-1" style={{ color: 'var(--mute)' }}>
                        {req.authorEmail}
                        {req.branch ? ` · ${req.branch}` : ''}
                        {req.year ? `, ${req.year}` : ''}
                      </p>
                    )}
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(req.id)}
                      aria-label="Delete message"
                      className="p-2 rounded-xl transition-colors cursor-pointer shrink-0"
                      style={{ color: 'var(--mute)', background: 'var(--well)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {isAdmin ? (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Write a reply..."
                      maxLength={1000}
                      className="f-input flex-1 min-w-0 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <div className="f-seg" role="group" aria-label="Status">
                        {(['open', 'reviewed', 'resolved'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={req.status === st}
                            onClick={() => onUpdateRequest(req.id, st, draft)}
                            className="px-2.5 min-h-[30px] text-[11px]"
                          >
                            {STATUS_LABEL[st].text}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateRequest(req.id, 'resolved', draft)}
                        className="f-btn f-btn-hot text-xs py-1.5 px-3 whitespace-nowrap"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                ) : (
                  req.adminReply && (
                    <div
                      className="p-3 rounded-xl text-xs"
                      style={{
                        background: 'var(--well)',
                        border: '1px solid var(--line)',
                      }}
                    >
                      <p className="font-semibold mb-0.5" style={{ color: 'var(--accent-teal)' }}>
                        Admin reply
                      </p>
                      <p style={{ color: 'var(--ink)' }}>{req.adminReply}</p>
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
