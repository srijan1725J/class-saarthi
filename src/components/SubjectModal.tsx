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
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [faculty, setFaculty] = useState('');
  const [credits, setCredits] = useState('3');
  const [colorKey, setColorKey] = useState<SubjectColorKey>('teal');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) {
      setCode(editing.code);
      setName(editing.name);
      setFaculty(editing.faculty);
      setCredits(String(editing.credits));
      setColorKey(editing.colorKey);
    } else {
      setCode('');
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
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    const numCredits = Number(credits);

    if (cleanCode.length < 2 || cleanCode.length > 20) {
      setError('Subject code must be 2 to 20 characters (e.g. CH104).');
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 120) {
      setError('Subject name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(numCredits) || numCredits < 0 || numCredits > 10) {
      setError('Credits must be between 0 and 10.');
      return;
    }

    const id = editing?.id || `sub-${slugifySafeId(cleanCode) || Date.now().toString(36)}`;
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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subject-modal-title"
    >
      <div className="glass-panel-strong rounded-3xl w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 id="subject-modal-title" className="text-lg font-semibold text-[#F7F4EF]">
            {editing ? 'Edit Subject' : 'Add Subject'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subject modal"
            className="p-2 text-[#9398AC] hover:text-[#F7F4EF] rounded-lg hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-1 block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">Code</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CH104"
                maxLength={20}
                required
                className="w-full px-3 py-2 text-sm font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>
            <label className="col-span-2 block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Subject Name
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Fluid Mechanics"
                maxLength={120}
                required
                className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-2 block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Faculty (optional)
              </span>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                placeholder="Dr. P. Kulkarni"
                maxLength={100}
                className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>
            <label className="col-span-1 block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">Credits</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              />
            </label>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Color Accent
            </span>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColorKey(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    colorKey === opt.id
                      ? 'border-[#38B2A3] bg-[#38B2A3]/15 text-[#F7F4EF]'
                      : 'border-white/[0.08] text-[#9398AC] hover:bg-white/[0.07]'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-sm ${opt.swatch}`} aria-hidden="true" />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-[#F87171]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.07] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-[#071312] bg-[#38B2A3] rounded-lg hover:bg-[#49C2B3] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Subject'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
