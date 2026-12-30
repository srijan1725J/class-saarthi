import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Camera, Check, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { ParsedScheduleResult } from '../utils/scheduleParser';
import { FULL_DAY_NAMES } from '../utils/attendanceMath';

interface TimetableScanModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (parsed: ParsedScheduleResult, replaceExisting: boolean) => Promise<void> | void;
}

const ACCEPTED = '.png,.jpg,.jpeg,.webp,.pdf';

export function TimetableScanModal({ open, onClose, onImport }: TimetableScanModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ParsedScheduleResult | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(true);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  async function handleScan(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Pick a timetable screenshot, photo, or PDF first.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds 10 MB limit.');
      return;
    }
    setError('');
    setScanning(true);
    setParsed(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch('/api/gemini/parse-timetable', {
        method: 'POST',
        body: formData,
      });
      const data = (await resp.json()) as ParsedScheduleResult & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || `Scan failed (${resp.status})`);
      }
      setParsed({
        subjects: Array.isArray(data.subjects) ? data.subjects : [],
        slots: Array.isArray(data.slots) ? data.slots : [],
        errors: Array.isArray(data.errors) ? data.errors : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read timetable file.');
    } finally {
      setScanning(false);
    }
  }

  function removeParsedSlot(idx: number) {
    setParsed((prev) => {
      if (!prev) return null;
      const nextSlots = prev.slots.filter((_, i) => i !== idx);
      const usedCodes = new Set(nextSlots.map((s) => s.subjectCode));
      return {
        ...prev,
        slots: nextSlots,
        subjects: prev.subjects.filter((sub) => usedCodes.has(sub.code)),
      };
    });
  }

  async function handleConfirmImport() {
    if (!parsed || parsed.slots.length === 0) return;
    setImporting(true);
    setError('');
    try {
      await onImport(parsed, replaceExisting);
      setParsed(null);
      setFile(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import timetable.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="scan-tt-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="scan-tt-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Scan timetable photo"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="f-card !p-0 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            style={{ background: 'var(--card)' }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between gap-3 shrink-0"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'var(--well)', border: '1px solid var(--line)', color: 'var(--sun)' }}
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                    Scan Timetable Photo or PDF
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                    Upload a photo/screenshot of your schedule — review detected slots before importing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close timetable scanner"
                className="f-ic !w-8 !h-8 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleScan}
              className="p-5 space-y-3 shrink-0"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              {/* Guided 3-step flow */}
              <div className="grid grid-cols-3 gap-2 text-[10.5px]">
                {[
                  { step: '1', label: 'Take clear photo', active: !file },
                  { step: '2', label: 'Scan schedule', active: Boolean(file && !parsed) },
                  { step: '3', label: 'Review & import', active: Boolean(parsed) },
                ].map((s) => (
                  <div
                    key={s.step}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl"
                    style={{
                      background: s.active
                        ? 'color-mix(in srgb, var(--sun) 16%, var(--well))'
                        : 'var(--well)',
                      border: s.active ? '1px solid var(--sun)' : '1px solid var(--line)',
                      color: s.active ? 'var(--ink)' : 'var(--mute)',
                      fontWeight: s.active ? 600 : 500,
                    }}
                  >
                    <span
                      className="w-4 h-4 rounded-full text-[10px] font-mono flex items-center justify-center shrink-0"
                      style={{
                        background: s.active ? 'var(--grad)' : 'var(--card)',
                        color: s.active ? 'var(--on)' : 'var(--mute)',
                      }}
                    >
                      {s.step}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]" style={{ color: 'var(--mute)' }}>
                <span>• Keep the full week (Mon–Sat) straight-on &amp; well lit</span>
                <span>• Crop out extra margins so subject names stay sharp</span>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED}
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  setFile(picked);
                  setParsed(null);
                  setError('');
                }}
                className="hidden"
              />

              <div className="flex flex-col sm:flex-row items-stretch gap-3">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex-1 px-4 py-3 rounded-2xl border border-dashed transition-colors flex items-center justify-center gap-2.5 text-xs cursor-pointer min-w-0"
                  style={{
                    background: 'var(--well)',
                    borderColor: 'var(--line)',
                    color: 'var(--mute)',
                  }}
                >
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Selected timetable"
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                      style={{ border: '1px solid var(--line)' }}
                    />
                  ) : (
                    <Upload className="w-4 h-4 shrink-0" style={{ color: 'var(--sun)' }} />
                  )}
                  <span className="truncate font-medium" style={{ color: 'var(--ink)' }}>
                    {file ? file.name : 'Choose PNG, JPG, WebP, or PDF (max 10 MB)'}
                  </span>
                </button>
                <button
                  type="submit"
                  disabled={scanning || !file}
                  className="f-btn f-btn-hot text-xs whitespace-nowrap shrink-0 disabled:opacity-45"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {scanning ? 'Scanning...' : 'Read Schedule'}
                </button>
              </div>

              {error && (
                <p className="text-xs text-[#FCA5A5] inline-flex items-center gap-1.5" role="alert">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {error}
                </p>
              )}
            </form>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3">
              {scanning ? (
                <div className="py-10 text-center text-xs animate-pulse" style={{ color: 'var(--mute)' }}>
                  Reading days, timings, rooms, and subjects from {file?.name}...
                </div>
              ) : parsed ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                      Detected {parsed.slots.length} slot{parsed.slots.length === 1 ? '' : 's'} across{' '}
                      {parsed.subjects.length} subject{parsed.subjects.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      aria-pressed={replaceExisting}
                      onClick={() => setReplaceExisting((v) => !v)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        background: replaceExisting ? 'var(--grad)' : 'var(--well)',
                        color: replaceExisting ? 'var(--on)' : 'var(--mute)',
                        border: replaceExisting ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {replaceExisting ? 'Replace existing timetable' : 'Append to timetable'}
                    </button>
                  </div>

                  {parsed.errors.length > 0 && (
                    <div
                      className="p-3 rounded-xl text-[11px] space-y-0.5"
                      style={{
                        background: 'color-mix(in srgb, var(--sun) 12%, var(--well))',
                        border: '1px solid var(--sun)',
                        color: 'var(--ink)',
                      }}
                    >
                      {parsed.errors.map((w, i) => (
                        <p key={i}>• {w}</p>
                      ))}
                    </div>
                  )}

                  {parsed.slots.length === 0 ? (
                    <p className="py-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                      All detected slots were removed. Scan another image to try again.
                    </p>
                  ) : (
                    <ul
                      className="rounded-2xl overflow-hidden"
                      style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                    >
                      {parsed.slots.map((slot, idx) => {
                        const sub = parsed.subjects.find((s) => s.code === slot.subjectCode);
                        return (
                          <li
                            key={`${slot.dayOfWeek}-${slot.startTime}-${slot.subjectCode}-${idx}`}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                            style={idx > 0 ? { borderTop: '1px solid var(--line)' } : undefined}
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate" style={{ color: 'var(--ink)' }}>
                                {sub?.name || slot.subjectCode}
                              </p>
                              <p
                                className="text-[11px] font-mono tabular-nums mt-0.5"
                                style={{ color: 'var(--mute)' }}
                              >
                                {FULL_DAY_NAMES[slot.dayOfWeek]} · {slot.startTime}–{slot.endTime} ·{' '}
                                {slot.sessionType}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeParsedSlot(idx)}
                              aria-label={`Remove ${sub?.name || slot.subjectCode} slot`}
                              className="p-1.5 rounded-lg hover:text-[#F87171] cursor-pointer shrink-0"
                              style={{ color: 'var(--mute)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              ) : (
                <p className="py-10 text-center text-xs" style={{ color: 'var(--mute)' }}>
                  Works best with a bright, straight-on photo or screenshot of your weekly class timetable.
                </p>
              )}
            </div>

            {parsed && parsed.slots.length > 0 && (
              <div
                className="px-5 py-3.5 flex items-center justify-end gap-2 shrink-0"
                style={{ borderTop: '1px solid var(--line)', background: 'var(--well)' }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  className="f-btn !min-h-[36px] text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleConfirmImport()}
                  className="f-btn f-btn-hot !min-h-[36px] text-xs disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {importing
                    ? 'Importing...'
                    : replaceExisting
                    ? `Replace with ${parsed.slots.length} Slots`
                    : `Import ${parsed.slots.length} Slots`}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
