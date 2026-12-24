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

const CATEGORIES: AdminRequestCategory[] = [
  'Feature Request',
  'General',
  'Role / CR Access',
  'Schedule Issue',
  'Subject / Vault',
  'Attendance Help',
];

const STATUS_STYLE: Record<AdminRequestStatus, string> = {
  open: 'text-[#E5A952]',
  reviewed: 'text-[#38B2A3]',
  resolved: 'text-[#4ADE80]',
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

  // Composer state for Students & CRs
  const [category, setCategory] = useState<AdminRequestCategory>('Feature Request');
  const [subject, setSubject] = useState('');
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
    if (subject.trim().length < 2) {
      setFormErr('Please enter a short subject line.');
      return;
    }
    if (message.trim().length < 4) {
      setFormErr('Please write a brief message describing your request.');
      return;
    }
    setSending(true);
    try {
      await onCreateRequest({
        category,
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubject('');
      setMessage('');
      setFormMsg('Sent directly to the Admin inbox.');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setSending(false);
    }
  }

  const scopedRequests = isAdmin
    ? requests
    : requests.filter((r) => r.authorId === currentUserId);
  const featureCount = scopedRequests.filter((r) => r.category === 'Feature Request').length;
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
    <section className="glass-panel rounded-3xl overflow-hidden">
      <div className="p-5 sm:px-6 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#F7F4EF] flex items-center gap-2">
            <Inbox className="w-4 h-4 text-[#E5A952]" aria-hidden="true" />
            {isAdmin ? 'Admin Request Inbox' : 'Request to Admin'}
          </h2>
          <p className="text-xs text-[#9398AC] mt-0.5">
            {isAdmin
              ? 'Messages submitted by students and CRs arrive directly in your login here.'
              : 'Send a direct message to the site admin for CR access, timetable fixes, or vault updates.'}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${requests.length})` },
                { id: 'features', label: `Features (${featureCount})` },
                {
                  id: 'open',
                  label: `Open (${requests.filter((r) => r.status === 'open').length})`,
                },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                  filter === chip.id
                    ? 'bg-[#F2A65A]/20 border-[#F2A65A]/45 text-[#F2A65A]'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Composer for non-admins */}
      {!isAdmin && (
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:px-6 border-b border-white/[0.08] space-y-3 bg-[#0B0D16]/75/40"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs text-[#9398AC] mb-1">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdminRequestCategory)}
                className="w-full px-3 py-2 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs text-[#9398AC] mb-1">Subject</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={140}
                required
                placeholder="e.g. Requesting CR access for 2nd Sem Chem Engg"
                className="w-full px-3 py-2 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={2000}
            rows={3}
            required
            placeholder="Write your message for the admin..."
            className="w-full px-3 py-2 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3] resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs">
              {formErr && <span className="text-[#F87171]">{formErr}</span>}
              {formMsg && <span className="text-[#4ADE80]">{formMsg}</span>}
            </span>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#38B2A3] text-[#071312] rounded-lg hover:bg-[#49C2B3] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send to Admin'}
            </button>
          </div>
        </form>
      )}

      {/* Request List */}
      {visibleRequests.length === 0 ? (
        <p className="p-8 text-center text-xs text-[#8B90A3]">
          {isAdmin
            ? 'No incoming requests from students or CRs yet.'
            : 'You have not sent any requests to the admin yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-white/[0.06]/70">
          {visibleRequests.map((req) => {
            const draft = replyDrafts[req.id] ?? req.adminReply ?? '';
            return (
              <li key={req.id} className="p-5 sm:px-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[#8B90A3]">
                      <span className={`font-semibold uppercase ${STATUS_STYLE[req.status]}`}>
                        {req.status}
                      </span>
                      {' · '}
                      <span
                        className={
                          req.category === 'Feature Request'
                            ? 'text-[#F2A65A] font-medium inline-flex items-center gap-1'
                            : ''
                        }
                      >
                        {req.category === 'Feature Request' && (
                          <Lightbulb className="w-3 h-3 inline -mt-0.5" aria-hidden="true" />
                        )}
                        {req.category}
                      </span>
                      {' · '}
                      <span className="font-sans text-[#9398AC]">
                        {req.authorName} ({req.authorRole.toUpperCase()})
                      </span>
                      {req.branch && (
                        <>
                          {' · '}
                          <span className="font-sans">
                            {req.branch}
                            {req.year ? `, ${req.year}` : ''}
                          </span>
                        </>
                      )}
                    </p>
                    <h3 className="text-sm font-semibold text-[#F7F4EF] mt-1">
                      {req.subject}
                    </h3>
                    <p className="text-xs text-[#9398AC] mt-1 leading-relaxed whitespace-pre-wrap">
                      {req.message}
                    </p>
                    {isAdmin && (
                      <p className="text-[11px] font-mono text-[#8B90A3] mt-1">
                        From: {req.authorEmail}
                      </p>
                    )}
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(req.id)}
                      aria-label={`Delete request ${req.subject}`}
                      className="p-1.5 text-[#8B90A3] hover:text-[#F87171] hover:bg-[#F87171]/10 rounded-lg cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Admin Reply Controls vs Student Read-only Reply */}
                {isAdmin ? (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Write reply visible to sender..."
                      maxLength={1000}
                      className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Status for ${req.subject}`}
                        value={req.status}
                        onChange={(e) =>
                          onUpdateRequest(req.id, e.target.value as AdminRequestStatus, draft)
                        }
                        className="px-2.5 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF]"
                      >
                        <option value="open">Open</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onUpdateRequest(req.id, 'resolved', draft)}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#38B2A3] text-[#071312] rounded-lg hover:bg-[#49C2B3] whitespace-nowrap cursor-pointer"
                      >
                        Reply & Resolve
                      </button>
                    </div>
                  </div>
                ) : (
                  req.adminReply && (
                    <div className="p-3 rounded-lg bg-[#0B0D16]/75 border border-white/[0.08] text-xs">
                      <p className="text-[#38B2A3] font-medium mb-0.5">Admin Reply</p>
                      <p className="text-[#F7F4EF]">{req.adminReply}</p>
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
