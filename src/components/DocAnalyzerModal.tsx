import { useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, FileText, Sparkles, Upload, X } from 'lucide-react';

interface DocAnalyzerModalProps {
  open: boolean;
  onClose: () => void;
}

const ACCEPTED_TYPES = '.pdf,.docx,.xlsx,.pptx';

const PRESET_QUESTIONS = [
  'Summarize key points & formulas for exams',
  'Extract all dates, deadlines, and action items',
  'Create 5 practice quiz questions with short answers',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderSafeAnalysis(text: string) {
  return text.split('\n').map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    const isHeading = /^#{1,3}\s+/.test(trimmed);
    const isBullet = /^[-*•]\s+/.test(trimmed);
    const clean = isHeading
      ? trimmed.replace(/^#{1,3}\s+/, '')
      : isBullet
      ? trimmed.replace(/^[-*•]\s+/, '')
      : trimmed;
    const parts = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold" style={{ color: 'var(--ink)' }}>
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="px-1 py-0.5 rounded font-mono text-[11px]"
            style={{ background: 'var(--well)', color: 'var(--sun)' }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });

    if (isHeading) {
      return (
        <h3 key={i} className="text-xs font-semibold pt-1" style={{ color: 'var(--sun)' }}>
          {parts}
        </h3>
      );
    }
    if (isBullet) {
      return (
        <p key={i} className="flex gap-2 text-xs leading-relaxed" style={{ color: 'var(--ink)' }}>
          <span className="shrink-0" style={{ color: 'var(--accent-teal)' }}>•</span>
          <span>{parts}</span>
        </p>
      );
    }
    return (
      <p key={i} className="text-xs leading-relaxed" style={{ color: 'var(--ink)' }}>
        {parts}
      </p>
    );
  });
}

export function DocAnalyzerModal({ open, onClose }: DocAnalyzerModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [analyzedName, setAnalyzedName] = useState('');
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Select a PDF, DOCX, XLSX, or PPTX file first.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('File exceeds 15 MB limit.');
      return;
    }
    setError('');
    setLoading(true);
    setAnalysis('');

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (question.trim()) {
        formData.append('question', question.trim());
      }

      const resp = await fetch('/api/gemini/analyze-doc', {
        method: 'POST',
        body: formData,
      });
      const data = (await resp.json()) as {
        analysis?: string;
        fileName?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `Analysis failed (${resp.status})`);
      }
      setAnalysis(data.analysis || '');
      setAnalyzedName(data.fileName || file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!analysis) return;
    navigator.clipboard?.writeText(analysis).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="doc-analyzer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="doc-analyzer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Analyze Document"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="f-card !p-0 w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden shadow-2xl"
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
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                    Analyze File (PDF, Word, Excel, PPT)
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                    Extract summaries, formulas, dates, or quiz questions grounded in your file.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document analyzer"
                className="f-ic !w-8 !h-8 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-5 space-y-3 shrink-0"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  setFile(picked);
                  setError('');
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="w-full px-4 py-3.5 rounded-2xl border border-dashed transition-colors flex items-center justify-center gap-3 text-xs cursor-pointer"
                style={{
                  background: 'var(--well)',
                  borderColor: 'var(--line)',
                  color: 'var(--mute)',
                }}
              >
                {file ? (
                  <>
                    <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-teal)' }} />
                    <span className="truncate font-medium" style={{ color: 'var(--ink)' }}>
                      {file.name}
                    </span>
                    <span className="font-mono shrink-0" style={{ color: 'var(--mute)' }}>
                      {formatBytes(file.size)}
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 shrink-0" style={{ color: 'var(--sun)' }} />
                    <span>Choose .pdf, .docx, .xlsx, or .pptx (max 15 MB)</span>
                  </>
                )}
              </button>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_QUESTIONS.map((preset) => {
                  const active = question === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuestion(preset)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--mute)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={1500}
                  placeholder="Ask a specific question about this file (optional)..."
                  className="f-input !min-h-[38px] text-xs flex-1 min-w-0"
                />
                <button
                  type="submit"
                  disabled={loading || !file}
                  className="f-btn f-btn-hot !min-h-[38px] text-xs whitespace-nowrap shrink-0 disabled:opacity-45"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {loading ? 'Analyzing...' : 'Analyze File'}
                </button>
              </div>

              {error && (
                <p className="text-xs text-[#FCA5A5]" role="alert">
                  {error}
                </p>
              )}
            </form>

            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              {loading ? (
                <div className="py-10 text-center text-xs animate-pulse" style={{ color: 'var(--mute)' }}>
                  Reading {file?.name} and extracting grounded insights...
                </div>
              ) : analysis ? (
                <div className="space-y-2">
                  <div
                    className="flex items-center justify-between gap-2 pb-2"
                    style={{ borderBottom: '1px solid var(--line)' }}
                  >
                    <span className="text-[11px] font-mono truncate" style={{ color: 'var(--mute)' }}>
                      Source: {analyzedName}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="f-btn !min-h-[30px] !px-2.5 text-[11px]"
                    >
                      {copied ? <Check className="w-3 h-3 text-[#4ADE80]" /> : <Copy className="w-3 h-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="space-y-1.5 pt-1">{renderSafeAnalysis(analysis)}</div>
                </div>
              ) : (
                <p className="py-10 text-center text-xs" style={{ color: 'var(--mute)' }}>
                  Upload lecture notes, PYQs, spreadsheets, or slide decks to get an instant summary or ask targeted questions.
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
