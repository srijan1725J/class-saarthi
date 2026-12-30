import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  ExternalLink,
  Globe,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  X,
  Zap,
} from 'lucide-react';

type AssistantMode = 'chat' | 'voice';
type ChatModel = 'gemini-helium' | 'gemini-3.5-flash-lite';
type AssistantRole = 'tutor' | 'exam' | 'campus';

interface SourceLink {
  url: string;
  title: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  sources?: SourceLink[];
}

interface TranscriptEntry {
  id: string;
  speaker: 'you' | 'tutor';
  text: string;
}

interface StudyAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  semesterName: string;
  attendanceSummary: string;
  subjectNames: string[];
}

const ROLE_OPTIONS: Array<{ id: AssistantRole; label: string; hint: string }> = [
  { id: 'tutor', label: 'Study Tutor', hint: 'Concept breakdowns & derivations' },
  { id: 'exam', label: 'Exam Coach', hint: 'High-yield revision & PYQ tips' },
  { id: 'campus', label: 'Class Helper', hint: 'Attendance math & planning' },
];

const QUICK_PROMPTS = [
  'Explain Reynolds number vs Nusselt number simply',
  'Give me a 3-day mid-sem revision plan',
  'Latest NIT Raipur academic updates',
];

function floatToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

function renderSafeFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    const isBullet = /^[-*•]\s+/.test(trimmed);
    const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : trimmed;
    const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const rendered = parts.map((part, idx) => {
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
    if (isBullet) {
      return (
        <p key={i} className="flex gap-2 leading-relaxed">
          <span className="shrink-0" style={{ color: 'var(--accent-teal)' }}>•</span>
          <span>{rendered}</span>
        </p>
      );
    }
    return (
      <p key={i} className="leading-relaxed">
        {rendered}
      </p>
    );
  });
}

export function StudyAssistantDrawer({
  open,
  onClose,
  semesterName,
  attendanceSummary,
  subjectNames,
}: StudyAssistantDrawerProps) {
  const [mode, setMode] = useState<AssistantMode>('chat');
  const [model, setModel] = useState<ChatModel>('gemini-helium');
  const [role, setRole] = useState<AssistantRole>('tutor');
  const [useWebSearch, setUseWebSearch] = useState(true);

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'model',
      model: 'gemini-helium',
      text: 'Hi! Ask me about any Chemical Engineering topic, exam prep, or live web info. Switch to **Voice** anytime for a real-time spoken study session.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  // Live Voice state
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef<boolean>(false);
  mutedRef.current = muted;
  const speakingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, transcripts, sending]);

  function stopVoicePlayback() {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
    setSpeaking(false);
  }

  function disconnectVoice() {
    stopVoicePlayback();
    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setVoiceStatus('idle');
    setMuted(false);
  }

  useEffect(() => {
    if (!open && voiceStatus !== 'idle') {
      disconnectVoice();
    }
    return () => {
      // Cleanup on unmount only via separate effect below
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => disconnectVoice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function appendTranscript(speaker: 'you' | 'tutor', delta: string) {
    const clean = delta.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && last.text.length < 280) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${clean}`.trim() }];
      }
      return [...prev.slice(-24), { id: `${speaker}-${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  }

  function playPcm24kChunk(base64Data: string) {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const samples = base64Pcm16ToFloat32(base64Data);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };

    setSpeaking(true);
    if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
    const delayMs = Math.max(250, (nextStartTimeRef.current - now) * 1000 + 120);
    speakingTimerRef.current = window.setTimeout(() => setSpeaking(false), delayMs);
  }

  async function startVoiceSession() {
    setVoiceError('');
    setTranscripts([]);
    setVoiceStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/gemini/live`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            error?: string;
          };
          if (msg.type === 'ready') {
            setVoiceStatus('live');
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;
            source.connect(processor);
            processor.connect(inputCtx.destination);
            processor.onaudioprocess = (e) => {
              if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
              const base64 = floatToPcm16Base64(e.inputBuffer.getChannelData(0));
              ws.send(JSON.stringify({ type: 'audio', data: base64 }));
            };
          } else if (msg.type === 'audio' && msg.data) {
            playPcm24kChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript('you', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTranscript('tutor', msg.text);
          } else if (msg.type === 'interrupted') {
            stopVoicePlayback();
          } else if (msg.type === 'error') {
            setVoiceError(msg.error || 'Voice session error.');
            setVoiceStatus('error');
          }
        } catch {
          // Ignore invalid frame
        }
      };

      ws.onerror = () => {
        setVoiceError('Unable to connect to the live voice server.');
        setVoiceStatus('error');
      };

      ws.onclose = () => {
        setVoiceStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      disconnectVoice();
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Microphone access is required for real-time voice chat.'
      );
      setVoiceStatus('error');
    }
  }

  async function sendChatMessage(overrideText?: string) {
    const prompt = (overrideText ?? input).trim();
    if (!prompt || sending) return;

    setChatError('');
    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
    };
    const nextHistory = [...messages.filter((m) => m.id !== 'welcome'), userTurn].slice(-12);

    setMessages((prev) => [...prev, userTurn]);
    setInput('');
    setSending(true);

    try {
      const resp = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          model,
          role,
          useWebSearch: model === 'gemini-helium' && useWebSearch,
          history: nextHistory.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
          context: {
            semesterName,
            attendanceSummary,
            subjects: subjectNames,
          },
        }),
      });
      const data = (await resp.json()) as {
        reply?: string;
        model?: string;
        sources?: SourceLink[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `Request failed (${resp.status})`);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          model: data.model || model,
          text: data.reply || 'No response received.',
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach study assistant.');
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendChatMessage();
  }

  function handleResetChat() {
    setChatError('');
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        model,
        text: 'Fresh thread started! Ask anything about your subjects, PYQs, or study schedule.',
      },
    ]);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="assistant-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <motion.aside
            key="assistant-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Sarthi Study Assistant"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] h-full flex flex-col shadow-2xl"
            style={{ background: 'var(--card)', borderLeft: '1px solid var(--line)' }}
          >
            {/* Header */}
            <div
              className="px-4 py-3.5 flex items-center justify-between gap-2 shrink-0"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
                    alt="Class-Sarthi"
                    className="w-8 h-8 object-contain"
                  />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                    Sarthi Assistant
                  </h2>
                  <p className="text-[11px] truncate" style={{ color: 'var(--mute)' }}>
                    {mode === 'chat'
                      ? model === 'gemini-3.5-flash-lite'
                        ? 'Fast answers · Lite'
                        : useWebSearch
                        ? 'Balanced + Web Search'
                        : 'Balanced tutor'
                      : voiceStatus === 'live'
                      ? speaking
                        ? 'Speaking live...'
                        : 'Listening...'
                      : 'Real-time voice tutor'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mode === 'chat' && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="Clear conversation"
                    aria-label="Clear conversation"
                    className="f-ic !w-8 !h-8"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close assistant"
                  className="f-ic !w-8 !h-8"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Mode Switcher */}
            <div
              className="px-4 py-2.5 flex items-center justify-between gap-2 shrink-0"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div className="f-seg">
                <button
                  type="button"
                  aria-pressed={mode === 'chat'}
                  onClick={() => {
                    disconnectVoice();
                    setMode('chat');
                  }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Chat
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'voice'}
                  onClick={() => setMode('voice')}
                  className="inline-flex items-center gap-1.5"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Voice
                </button>
              </div>

              {mode === 'chat' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setModel((m) =>
                        m === 'gemini-helium' ? 'gemini-3.5-flash-lite' : 'gemini-helium'
                      )
                    }
                    title="Switch between balanced and fast model"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                    style={{
                      background: model === 'gemini-3.5-flash-lite' ? 'var(--grad)' : 'var(--well)',
                      color: model === 'gemini-3.5-flash-lite' ? 'var(--on)' : 'var(--mute)',
                      border: model === 'gemini-3.5-flash-lite' ? '1px solid transparent' : '1px solid var(--line)',
                    }}
                  >
                    <Zap className="w-3 h-3" />
                    {model === 'gemini-3.5-flash-lite' ? 'Fast' : 'Balanced'}
                  </button>

                  {model === 'gemini-helium' && (
                    <button
                      type="button"
                      onClick={() => setUseWebSearch((v) => !v)}
                      title="Toggle live Google Search grounding"
                      aria-pressed={useWebSearch}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        background: useWebSearch ? 'var(--grad)' : 'var(--well)',
                        color: useWebSearch ? 'var(--on)' : 'var(--mute)',
                        border: useWebSearch ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      <Globe className="w-3 h-3" />
                      Web
                    </button>
                  )}
                </div>
              )}
            </div>

            {mode === 'chat' ? (
              <>
                {/* Role selector strip */}
                <div
                  className="px-4 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0"
                  style={{ borderBottom: '1px solid var(--line)' }}
                >
                  {ROLE_OPTIONS.map((opt) => {
                    const active = role === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.hint}
                        aria-pressed={active}
                        onClick={() => setRole(opt.id)}
                        className="px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer"
                        style={{
                          background: active ? 'var(--grad)' : 'var(--well)',
                          color: active ? 'var(--on)' : 'var(--mute)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable chat messages */}
                <div
                  ref={scrollRef}
                  className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3"
                >
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className="max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5"
                        style={
                          msg.role === 'user'
                            ? {
                                background: 'color-mix(in srgb, var(--sun) 18%, var(--well))',
                                border: '1px solid var(--sun)',
                                color: 'var(--ink)',
                              }
                            : {
                                background: 'var(--well)',
                                border: '1px solid var(--line)',
                                color: 'var(--ink)',
                              }
                        }
                      >
                        {renderSafeFormattedText(msg.text)}
                      </div>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[92%]">
                          {msg.sources.slice(0, 4).map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] max-w-[200px] truncate"
                              style={{
                                background: 'var(--well)',
                                border: '1px solid var(--line)',
                                color: 'var(--sun)',
                              }}
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                  {sending && (
                    <div className="flex items-start">
                      <div
                        className="rounded-2xl px-3.5 py-2.5 text-xs animate-pulse"
                        style={{ background: 'var(--well)', border: '1px solid var(--line)', color: 'var(--mute)' }}
                      >
                        Thinking...
                      </div>
                    </div>
                  )}

                  {messages.length === 1 && !sending && (
                    <div className="pt-2 space-y-1.5">
                      <p className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--mute)' }}>
                        Try asking
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_PROMPTS.map((qp) => (
                          <button
                            key={qp}
                            type="button"
                            onClick={() => void sendChatMessage(qp)}
                            className="text-left px-2.5 py-1.5 rounded-xl text-[11px] transition-colors cursor-pointer"
                            style={{
                              background: 'var(--well)',
                              border: '1px solid var(--line)',
                              color: 'var(--ink)',
                            }}
                          >
                            {qp}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {chatError && (
                  <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-[#F87171]/12 border border-[#F87171]/35 text-[11px] text-[#FCA5A5]">
                    {chatError}
                  </div>
                )}

                <form
                  onSubmit={handleFormSubmit}
                  className="p-3 flex items-center gap-2 shrink-0"
                  style={{ borderTop: '1px solid var(--line)', background: 'var(--bg)' }}
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask anything about your subjects..."
                    maxLength={4000}
                    className="f-input !min-h-[38px] text-xs flex-1 min-w-0"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className="f-btn f-btn-hot !min-h-[38px] !w-10 !p-0 shrink-0 disabled:opacity-45"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              /* Real-time Voice Tutor Tab */
              <div className="flex-1 min-h-0 flex flex-col p-5 justify-between gap-4">
                <div className="flex flex-col items-center text-center pt-4 gap-4">
                  <div
                    className={`w-24 h-24 rounded-full flex items-center justify-center transition-all ${
                      voiceStatus === 'live' && speaking ? 'scale-105' : ''
                    } ${voiceStatus === 'connecting' ? 'animate-pulse' : ''}`}
                    style={{
                      background:
                        voiceStatus === 'live'
                          ? 'color-mix(in srgb, var(--sun) 20%, var(--well))'
                          : 'var(--well)',
                      border:
                        voiceStatus === 'live'
                          ? '1.5px solid var(--sun)'
                          : '1px solid var(--line)',
                      color: voiceStatus === 'live' ? 'var(--sun)' : 'var(--ink)',
                    }}
                  >
                    {speaking ? (
                      <Volume2 className="w-9 h-9 animate-pulse" />
                    ) : muted && voiceStatus === 'live' ? (
                      <MicOff className="w-9 h-9" style={{ color: 'var(--mute)' }} />
                    ) : (
                      <Mic className="w-9 h-9" />
                    )}
                  </div>

                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      {voiceStatus === 'idle' && 'Start a live voice study session'}
                      {voiceStatus === 'connecting' && 'Connecting to voice tutor...'}
                      {voiceStatus === 'live' && (speaking ? 'Sarthi is speaking' : muted ? 'Mic muted' : 'Listening — speak naturally')}
                      {voiceStatus === 'error' && 'Voice session unavailable'}
                    </p>
                    <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--mute)' }}>
                      Talk through formulas, quiz yourself aloud, or interrupt anytime mid-sentence.
                    </p>
                  </div>
                </div>

                {/* Live transcript feed */}
                <div
                  ref={scrollRef}
                  className="flex-1 min-h-0 overflow-y-auto rounded-2xl p-3 space-y-2"
                  style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
                >
                  {transcripts.length === 0 ? (
                    <p className="text-[11px] text-center py-6" style={{ color: 'var(--mute)' }}>
                      Live conversation transcripts appear here once you connect.
                    </p>
                  ) : (
                    transcripts.map((entry) => (
                      <div
                        key={entry.id}
                        className={`text-xs rounded-xl px-3 py-2 ${
                          entry.speaker === 'you' ? 'ml-6' : 'mr-6'
                        }`}
                        style={{
                          background:
                            entry.speaker === 'you'
                              ? 'color-mix(in srgb, var(--sun) 16%, var(--card))'
                              : 'var(--card)',
                          color: 'var(--ink)',
                        }}
                      >
                        <span
                          className="block text-[9px] uppercase tracking-wider mb-0.5"
                          style={{ color: 'var(--mute)' }}
                        >
                          {entry.speaker === 'you' ? 'You' : 'Sarthi'}
                        </span>
                        {entry.text}
                      </div>
                    ))
                  )}
                </div>

                {voiceError && (
                  <div className="px-3 py-2 rounded-xl bg-[#F87171]/12 border border-[#F87171]/35 text-[11px] text-[#FCA5A5]">
                    {voiceError}
                  </div>
                )}

                <div className="flex items-center justify-center gap-3 shrink-0 pb-1">
                  {voiceStatus === 'idle' || voiceStatus === 'error' ? (
                    <button
                      type="button"
                      onClick={() => void startVoiceSession()}
                      className="f-btn f-btn-hot text-xs"
                    >
                      <Mic className="w-4 h-4" />
                      Start Voice Chat
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={voiceStatus !== 'live'}
                        onClick={() => setMuted((m) => !m)}
                        className={`f-btn text-xs disabled:opacity-50 ${!muted ? 'f-btn-hot' : ''}`}
                      >
                        {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        {muted ? 'Unmute' : 'Mute'}
                      </button>
                      <button
                        type="button"
                        onClick={disconnectVoice}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#F87171]/20 border border-[#F87171]/45 text-[#FCA5A5] text-xs font-semibold hover:bg-[#F87171]/30 cursor-pointer"
                      >
                        <PhoneOff className="w-4 h-4" />
                        End
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
