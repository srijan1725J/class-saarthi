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

const REQUEST_CATEGORIES: Array<{ id: AdminRequestCategory; label: string }> = [
  { id: 'General', label: 'General' },
  { id: 'Feature Request', label: 'Feature' },
  { id: 'Role / CR Access', label: 'CR Access' },
  { id: 'Schedule Issue', label: 'Schedule' },
  { id: 'Subject / Vault', label: 'Notes' },
  { id: 'Attendance Help', label: 'Attendance' },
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
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setCategory('Feature Request');
      setMessage('');
      setError('');
      setSent(false);
      const t = window.setTimeout(() => areaRef.current?.focus(), 60);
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
    const cleanMessage = message.trim();
    if (cleanMessage.length < 4) {
      setError('Please write a short note first.');
      return;
    }
    const autoSubject =
      cleanMessage.length > 60
        ? `${cleanMessage.slice(0, 57).trimEnd()}...`
        : cleanMessage;

    setSending(true);
    try {
      await onSubmit({
        category,
        subject: autoSubject,
        message: cleanMessage,
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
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
          className="fixed inset-0 z-50 bg-black/68 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send message to admin"
          onClick={onClose}
        >
          <motion.div
            key="feature-req-panel"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="f-card w-full max-w-md overflow-hidden shadow-2xl"
            style={{ background: 'var(--card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="px-5 py-4 flex items-start justify-between gap-3"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div className="flex items-start gap-3">
                <span
                  className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ background: 'var(--well)', color: 'var(--sun)' }}
                >
                  <Lightbulb className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
                    Message Admin
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                    Share an idea or ask for help.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 rounded-xl cursor-pointer shrink-0"
                style={{ color: 'var(--mute)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sent ? (
              <div className="p-6 text-center space-y-4">
                <div
                  className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
                  style={{ background: 'var(--well)', color: 'var(--accent-teal)' }}
                >
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
                    Sent to admin
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--mute)' }}>
                    You can view replies anytime in Profile.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInbox();
                    }}
                    className="f-btn text-xs"
                  >
                    {isAdmin ? 'Open Inbox' : 'View Messages'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="f-btn f-btn-hot text-xs"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInbox();
                    }}
                    className="w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-left cursor-pointer"
                    style={{
                      background: 'var(--well)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <span
                      className="inline-flex items-center gap-2 text-xs font-medium"
                      style={{ color: 'var(--ink)' }}
                    >
                      <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                      Open Admin Inbox
                    </span>
                    <span
                      className="text-[11px] font-semibold tabular-nums"
                      style={{ color: 'var(--sun)' }}
                    >
                      {openCount} open
                    </span>
                  </button>
                )}

                <div className="space-y-2">
                  <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                    Topic
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Message topic">
                    {REQUEST_CATEGORIES.map((c) => {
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
                </div>

                <label className="block">
                  <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                    Message
                  </span>
                  <textarea
                    ref={areaRef}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    required
                    placeholder="Write your message for the admin..."
                    className="f-input w-full resize-none"
                  />
                </label>

                {error && (
                  <p className="text-xs" style={{ color: 'var(--hot)' }}>
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="f-btn text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="f-btn f-btn-hot inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    {sending ? 'Sending...' : 'Send'}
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
