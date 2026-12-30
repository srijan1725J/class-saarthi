import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Subject, SubjectColorKey } from '../types/domain';
import { slugifySafeId } from '../utils/attendanceMath';

interface SubjectModalProps {
  open: boolean;
  editing: Subject | null;
  onClose: () => void;
  onSave: (subject: Subject) => Promise<void> | void;
}

const COLOR_OPTIONS: Array<{ id: SubjectColorKey; label: string; swatch: string }> = [
  { id: 'teal', label: 'Sage', swatch: 'bg-[#38B2A3]' },
  { id: 'blue', label: 'Cobalt', swatch: 'bg-sky-400' },
  { id: 'amber', label: 'Amber', swatch: 'bg-[#E5A952]' },
  { id: 'emerald', label: 'Moss', swatch: 'bg-emerald-400' },
  { id: 'slate', label: 'Mist', swatch: 'bg-slate-400' },
  { id: 'rose', label: 'Clay', swatch: 'bg-rose-400' },
  { id: 'violet', label: 'Iris', swatch: 'bg-violet-400' },
];

export function SubjectModal({ open, editing, onClose, onSave }: SubjectModalProps) {
  const [name, setName] = useState('');
  const [faculty, setFaculty] = useState('');
  const [credits, setCredits] = useState('3');
  const [colorKey, setColorKey] = useState<SubjectColorKey>('teal');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) {
      setName(editing.name);
      setFaculty(editing.faculty);
      setCredits(String(editing.credits));
      setColorKey(editing.colorKey);
    } else {
      setName('');
      setFaculty('');
      setCredits('3');
      setColorKey('teal');
    }
    setError('');
  }, [editing, open]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    const numCredits = Number(credits);

    if (cleanName.length < 2 || cleanName.length > 120) {
      setError('Subject name must be at least 2 characters.');
      return;
    }

    const derivedFromName = cleanName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 12);
    const cleanCode =
      editing?.code && editing.code.trim().length >= 2
        ? editing.code.trim().toUpperCase().slice(0, 20)
        : derivedFromName.length >= 2
        ? derivedFromName
        : `SUB${Date.now().toString(36).toUpperCase()}`.slice(0, 20);
    if (!Number.isFinite(numCredits) || numCredits < 0 || numCredits > 10) {
      setError('Credits must be between 0 and 10.');
      return;
    }

    const id = editing?.id || `sub-${slugifySafeId(cleanName) || Date.now().toString(36)}`;
    setSaving(true);
    try {
      await onSave({
        id,
        code: cleanCode,
        name: cleanName,
        faculty: faculty.trim().slice(0, 100),
        credits: numCredits,
        colorKey,
        createdBy: editing?.createdBy || 'local',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save subject.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/68 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subject-modal-title"
      onClick={onClose}
    >
      <div
        className="f-card w-full max-w-md p-5 sm:p-6 shadow-2xl"
        style={{ background: 'var(--card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between gap-4 pb-3.5 mb-4"
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          <h2 id="subject-modal-title" className="text-lg font-semibold" style={{ color: 'var(--ink)' }}>
            {editing ? 'Edit Subject' : 'Add Subject'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subject modal"
            className="f-ic !w-9 !h-9 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Subject Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Physics I"
              maxLength={120}
              required
              className="f-input text-sm"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-2 block">
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Faculty (optional)
              </span>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                placeholder="Dr. P. Kulkarni"
                maxLength={100}
                className="f-input text-sm"
              />
            </label>
            <label className="col-span-1 block">
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Credits
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="f-input text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          <div>
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Color Accent
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Color accent">
              {COLOR_OPTIONS.map((opt) => {
                const active = colorKey === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setColorKey(opt.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer"
                    style={{
                      background: active ? 'var(--grad)' : 'var(--well)',
                      color: active ? 'var(--on)' : 'var(--mute)',
                      border: active ? '1px solid transparent' : '1px solid var(--line)',
                    }}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${opt.swatch}`} aria-hidden="true" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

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
              disabled={saving}
              className="f-btn f-btn-hot !min-h-[38px] text-xs disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Subject'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
