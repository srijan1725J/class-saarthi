import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Inbox, Lightbulb, Send, X } from 'lucide-react';
import type { AdminRequestCategory } from '../types/domain';

interface FeatureRequestModalProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  openCount?: number;
  onOpenInbox: () => void;
  onSubmit: (payload: {
    category: AdminRequestCategory;
    subject: string;
    message: string;
  }) => Promise<void> | void;
}

const REQUEST_CATEGORIES: AdminRequestCategory[] = [
  'Feature Request',
  'Subject / Vault',
  'Schedule Issue',
  'Attendance Help',
  'Role / CR Access',
  'General',
];

const QUICK_IDEAS = [
  'WhatsApp / email due-date alerts',
  'Lab batch attendance split',
  'Dark PDF highlighter in Notes',
  'Exam hall & seat finder',
];

export function FeatureRequestModal({
  open,
  onClose,
  isAdmin,
  openCount = 0,
  onOpenInbox,
  onSubmit,
}: FeatureRequestModalProps) {
  const [category, setCategory] = useState<AdminRequestCategory>('Feature Request');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCategory('Feature Request');
      setSubject('');
      setMessage('');
      setError('');
      setSent(false);
      const t = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 2) {
      setError('Give your idea a short title (at least 2 characters).');
      return;
    }
    if (cleanMessage.length < 4) {
      setError('Tell us briefly what you need or how it would help.');
      return;
    }
    setSending(true);
    try {
      await onSubmit({
        category,
        subject: cleanSubject,
        message: cleanMessage,
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="feature-req-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 bg-black/68 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Request a feature"
          onClick={onClose}
        >
          <motion.div
            key="feature-req-panel"
            initial={{ opacity: 0, y: 18, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: 12, scale: 0.97, filter: 'blur(4px)' }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="w-full max-w-lg glass-panel-strong rounded-3xl overflow-hidden shadow-[0_32px_90px_-16px_rgba(0,0,0,0.92)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 sm:px-6 border-b border-white/[0.08] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-2xl bg-[#F2A65A]/18 border border-[#F2A65A]/35 text-[#F2A65A] flex items-center justify-center shrink-0">
                  <Lightbulb className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-[#F7F4EF]">
                    Request a Feature
                  </h2>
                  <p className="text-xs text-[#9398AC] mt-0.5">
                    Share what would make ChemDesk more useful — goes straight to the admin inbox.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close request a feature modal"
                className="p-1.5 rounded-xl text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sent ? (
              <div className="p-7 text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#4CC9B8]/18 border border-[#4CC9B8]/35 text-[#4CC9B8] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#F7F4EF]">
                    Idea sent to admin
                  </h3>
                  <p className="text-xs text-[#9398AC] mt-1 max-w-sm mx-auto">
                    Thanks for the feedback! You can check status updates and replies anytime under Settings → Request to Admin.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInbox();
                    }}
                    className="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-[#F7F4EF] transition-colors cursor-pointer"
                  >
                    {isAdmin ? 'Open Inbox' : 'View My Requests'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[#F2A65A] hover:bg-[#F5B777] text-xs font-semibold text-[#17110A] transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInbox();
                    }}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F2A65A]/12 hover:bg-[#F2A65A]/18 border border-[#F2A65A]/30 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[#F7F4EF]">
                      <Inbox className="w-3.5 h-3.5 text-[#F2A65A]" aria-hidden="true" />
                      Open Admin Request Inbox
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#F2A65A]">
                      {openCount} open →
                    </span>
                  </button>
                )}

                {/* Quick idea starters */}
                <div>
                  <p className="text-[11px] font-medium text-[#9398AC] mb-2">
                    Quick starters (optional)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_IDEAS.map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        onClick={() => {
                          setCategory('Feature Request');
                          setSubject(idea);
                          if (!message.trim()) {
                            setMessage(`Would love to have: ${idea}. `);
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl text-[11px] bg-white/[0.05] hover:bg-[#F2A65A]/15 border border-white/[0.08] hover:border-[#F2A65A]/35 text-[#CFD2DF] hover:text-[#F2A65A] transition-colors cursor-pointer"
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="block text-xs text-[#9398AC] mb-1">Type</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as AdminRequestCategory)}
                      className="w-full px-3 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] focus:outline-none focus:border-[#F2A65A]"
                    >
                      {REQUEST_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="block text-xs text-[#9398AC] mb-1">Short title</span>
                    <input
                      ref={inputRef}
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      maxLength={140}
                      required
                      placeholder="e.g. Add lab batch attendance toggle"
                      className="w-full px-3 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#6E748B] focus:outline-none focus:border-[#F2A65A]"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="block text-xs text-[#9398AC] mb-1">
                    What do you need &amp; why would it help?
                  </span>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    required
                    placeholder="Describe the feature, problem, or idea so the admin can build it right..."
                    className="w-full px-3 py-2.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF] placeholder:text-[#6E748B] focus:outline-none focus:border-[#F2A65A] resize-none"
                  />
                </label>

                {error && <p className="text-xs text-[#F87171]">{error}</p>}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F2A65A] text-[#17110A] hover:bg-[#F5B777] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    {sending ? 'Sending...' : 'Send Request'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
