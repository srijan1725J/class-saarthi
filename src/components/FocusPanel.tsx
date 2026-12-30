import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CloudRain,
  Coffee,
  Disc3,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PomodoroMode, Subject } from '../types/domain';
import {
  AmbientAudioEngine,
  type AmbientChannel,
  type AmbientLevels,
} from '../utils/ambientAudio';
import { getFirstName } from '../utils/friendlyFormat';
import { formatTimerSeconds } from '../utils/studentTools';
import { STUDY_SCENES, type StudySceneId } from './AmbientBackdrop';
import { SunriseCanvas } from './SunriseCanvas';
import { playTap, playUndo } from '../utils/focusFeedback';

type PanelTab = 'timer' | 'ambience' | 'lengths' | 'vibe';

interface FocusPanelProps {
  userName?: string;
  subjects: Subject[];
  mode: PomodoroMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  soundEnabled: boolean;
  completedSessions: number;
  focusSubjectId: string;
  customMinutes: Record<PomodoroMode, number>;
  onSelectMode: (mode: PomodoroMode) => void;
  onToggleRun: () => void;
  onResetTimer: () => void;
  onToggleSound: () => void;
  onChangeFocusSubject: (subjectId: string) => void;
  onChangeCustomMinutes: (mode: PomodoroMode, mins: number) => void;
  sceneId: StudySceneId;
  onChangeScene: (sceneId: StudySceneId) => void;
  showParticles: boolean;
  onToggleParticles: () => void;
}

const MODE_META: Record<PomodoroMode, { label: string; shortLabel: string; hint: string }> = {
  focus: { label: 'Focus', shortLabel: 'Focus', hint: 'One calm block, no distractions' },
  short: { label: 'Short Break', shortLabel: 'Short', hint: 'Stretch, sip water, rest your eyes' },
  long: { label: 'Long Break', shortLabel: 'Long', hint: 'Step away and recharge properly' },
};

const CHANNELS: Array<{ id: AmbientChannel; label: string; icon: typeof CloudRain }> = [
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'cafe', label: 'Café', icon: Coffee },
  { id: 'lofi', label: 'Lo-Fi', icon: Music },
  { id: 'vinyl', label: 'Vinyl', icon: Disc3 },
];

export function FocusPanel({
  userName = '',
  subjects,
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  soundEnabled,
  completedSessions,
  focusSubjectId,
  customMinutes,
  onSelectMode,
  onToggleRun,
  onResetTimer,
  onToggleSound,
  onChangeFocusSubject,
  onChangeCustomMinutes,
  sceneId,
  onChangeScene,
  showParticles,
  onToggleParticles,
}: FocusPanelProps) {
  const [subTab, setSubTab] = useState<PanelTab>('timer');
  const [zenOpen, setZenOpen] = useState(false);

  // Ambient Audio Engine preserved continuously across sub-tab switches
  const engineRef = useRef<AmbientAudioEngine | null>(null);
  const [ambientOn, setAmbientOn] = useState(false);
  const [activePreset, setActivePreset] = useState<'rainy' | 'cafe' | 'deep' | null>(null);
  const [masterVol, setMasterVol] = useState(65);
  const [levels, setLevels] = useState<AmbientLevels>({
    rain: 55,
    cafe: 25,
    lofi: 30,
    vinyl: 15,
  });

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!zenOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZenOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zenOpen]);

  const ensureEngine = () => {
    if (!engineRef.current) engineRef.current = new AmbientAudioEngine();
    return engineRef.current;
  };

  useEffect(() => {
    if (!ambientOn && !engineRef.current) return;
    ensureEngine().sync(ambientOn, masterVol, levels);
  }, [ambientOn, masterVol, levels]);

  const toggleAmbient = () => {
    playTap();
    const next = !ambientOn;
    ensureEngine().sync(next, masterVol, levels);
    setAmbientOn(next);
  };

  const applyPreset = (preset: 'rainy' | 'cafe' | 'deep') => {
    playTap();
    const nextLevels: AmbientLevels =
      preset === 'rainy'
        ? { rain: 70, cafe: 0, lofi: 35, vinyl: 20 }
        : preset === 'cafe'
        ? { rain: 20, cafe: 65, lofi: 25, vinyl: 15 }
        : { rain: 35, cafe: 10, lofi: 55, vinyl: 0 };
    ensureEngine().sync(true, masterVol, nextLevels);
    setLevels(nextLevels);
    setActivePreset(preset);
    setAmbientOn(true);
  };

  const toggleFullscreenZen = () => {
    playTap();
    const entering = !zenOpen;
    setZenOpen(entering);
    try {
      if (entering) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => undefined);
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => undefined);
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  };

  const firstName = getFirstName(userName);
  const activeScene = STUDY_SCENES.find((s) => s.id === sceneId) ?? STUDY_SCENES[0];
  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds)) : 0;

  const sideRadius = 86;
  const sideCirc = 2 * Math.PI * sideRadius;
  const sideOffset = sideCirc * (1 - progress);

  const zenRadius = 118;
  const zenCirc = 2 * Math.PI * zenRadius;
  const zenOffset = zenCirc * (1 - progress);

  return (
    <>
      <section
        aria-label="Focus"
        className="f-card !p-4 sm:!p-5 space-y-3.5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              className="text-[26px] font-bold leading-none"
              style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
            >
              Focus
            </h2>
            <p className="text-[12.5px] mt-1 truncate" style={{ color: 'var(--mute)' }}>
              {completedSessions} done today
              {ambientOn ? ' · Sound playing' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playTap();
                onToggleSound();
              }}
              aria-label={soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
              title={soundEnabled ? 'Chime on' : 'Chime muted'}
              className="f-ic !w-9 !h-9"
              style={
                soundEnabled
                  ? { background: 'var(--well)', color: 'var(--ink)' }
                  : { background: 'var(--well)', color: 'var(--mute)' }
              }
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreenZen}
              aria-label="Open fullscreen Focus"
              title="Fullscreen Focus"
              className="f-ic !w-9 !h-9"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Segmented Toggle */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-full"
          style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
        >
          {(['focus', 'short', 'long'] as const).map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  playTap();
                  onSelectMode(m);
                }}
                aria-pressed={active}
                className="py-1.5 px-2 rounded-full text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                style={
                  active
                    ? { background: 'var(--grad)', color: 'var(--on)' }
                    : { color: 'var(--mute)' }
                }
              >
                {MODE_META[m].shortLabel}
              </button>
            );
          })}
        </div>

        {/* Panel Sub-Tabs */}
        <div
          className="grid grid-cols-4 gap-1 pb-2.5"
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          {(
            [
              { id: 'timer', label: 'Timer', icon: Timer },
              { id: 'ambience', label: 'Sound', icon: CloudRain },
              { id: 'lengths', label: 'Times', icon: SlidersHorizontal },
              { id: 'vibe', label: 'Vibe', icon: ImageIcon },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  playTap();
                  setSubTab(id);
                }}
                aria-pressed={active}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-[11.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                style={
                  active
                    ? {
                        background: 'var(--well)',
                        color: 'var(--sun)',
                        border: '1px solid var(--line)',
                      }
                    : { color: 'var(--mute)', border: '1px solid transparent' }
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Sub-Tab Content */}
        {subTab === 'timer' && (
          <div className="space-y-3.5">
            {/* Compact Sunrise Dial */}
            <div className="flex flex-col items-center text-center pt-1">
              <div className="relative w-[196px] h-[196px] flex items-center justify-center select-none">
                <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="100"
                    cy="100"
                    r={sideRadius}
                    fill="var(--well)"
                    stroke="var(--rb)"
                    strokeWidth="5"
                  />
                  <motion.circle
                    cx="100"
                    cy="100"
                    r={sideRadius}
                    fill="none"
                    stroke="var(--sun)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={sideCirc}
                    initial={false}
                    animate={{ strokeDashoffset: sideOffset }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center px-3">
                  <span
                    className="text-[48px] font-bold tabular-nums leading-none tracking-tight"
                    style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                  >
                    {formatTimerSeconds(secondsLeft)}
                  </span>
                  <span className="text-[11.5px] mt-1.5 leading-snug" style={{ color: 'var(--mute)' }}>
                    {isRunning
                      ? mode === 'focus'
                        ? `Stay with it, ${firstName}`
                        : 'Breathe & rest'
                      : MODE_META[mode].hint}
                  </span>
                </div>
              </div>
            </div>

            {/* Play / Reset */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  playTap();
                  onToggleRun();
                }}
                className="f-btn f-btn-hot !min-h-[42px] flex-1 text-[14px]"
              >
                {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {isRunning ? 'Pause' : secondsLeft < totalSeconds ? 'Resume' : 'Start Focus'}
              </button>
              <button
                type="button"
                aria-label="Reset timer"
                onClick={() => {
                  playUndo();
                  onResetTimer();
                }}
                className="f-ic !w-[42px] !h-[42px]"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Subject Tag Chips (for weekly study hours log) */}
            {subjects.length > 0 && (
              <div className="space-y-1.5 pt-1" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="flex items-center justify-between text-[11.5px]" style={{ color: 'var(--mute)' }}>
                  <span>Log session under</span>
                  <span className="truncate max-w-[160px] font-medium" style={{ color: 'var(--ink)' }}>
                    {focusSubjectId
                      ? subjects.find((s) => s.id === focusSubjectId)?.name ?? 'General'
                      : 'General'}
                  </span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => onChangeFocusSubject('')}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                    style={
                      !focusSubjectId
                        ? { background: 'var(--grad)', color: 'var(--on)' }
                        : { background: 'var(--well)', color: 'var(--mute)' }
                    }
                  >
                    General
                  </button>
                  {subjects.map((sub) => {
                    const selected = focusSubjectId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => onChangeFocusSubject(sub.id)}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                        style={
                          selected
                            ? { background: 'var(--grad)', color: 'var(--on)' }
                            : { background: 'var(--well)', color: 'var(--mute)' }
                        }
                      >
                        {sub.code || sub.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Ambience Strip */}
            <div
              className="pt-2.5 flex items-center justify-between gap-2"
              style={{ borderTop: '1px solid var(--line)' }}
            >
              <button
                type="button"
                onClick={toggleAmbient}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer shrink-0 transition-colors"
                style={
                  ambientOn
                    ? { background: 'var(--grad)', color: 'var(--on)' }
                    : { background: 'var(--well)', color: 'var(--ink)' }
                }
              >
                {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {ambientOn ? 'Sound on' : 'Ambience'}
              </button>
              <div className="flex items-center gap-1">
                {(
                  [
                    ['rainy', 'Rainy'],
                    ['cafe', 'Café'],
                    ['deep', 'Deep'],
                  ] as const
                ).map(([id, label]) => {
                  const selected = ambientOn && activePreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyPreset(id)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors"
                      style={
                        selected
                          ? { background: 'var(--well)', color: 'var(--sun)', border: '1px solid var(--sun)' }
                          : { background: 'var(--well)', color: 'var(--mute)', border: '1px solid transparent' }
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {subTab === 'ambience' && (
          <div className="space-y-3.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs" style={{ color: 'var(--mute)' }}>
                Offline soundscape
              </span>
              <button
                type="button"
                onClick={toggleAmbient}
                className="f-btn !min-h-[34px] !px-3.5 text-xs"
                style={ambientOn ? { background: 'var(--grad)', color: 'var(--on)' } : undefined}
              >
                {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {ambientOn ? 'Playing' : 'Play'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['rainy', 'Rainy'],
                  ['cafe', 'Café'],
                  ['deep', 'Deep'],
                ] as const
              ).map(([id, label]) => {
                const selected = ambientOn && activePreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyPreset(id)}
                    className="py-1.5 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                    style={
                      selected
                        ? { background: 'var(--grad)', color: 'var(--on)', border: '1px solid transparent' }
                        : { background: 'var(--well)', color: 'var(--ink)', border: '1px solid var(--line)' }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              {CHANNELS.map(({ id, label, icon: Icon }) => (
                <label key={id} className="block space-y-1">
                  <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink)' }}>
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} />
                      {label}
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--mute)' }}>
                      {levels[id]}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={levels[id]}
                    onChange={(e) => {
                      setActivePreset(null);
                      setLevels((prev) => ({ ...prev, [id]: Number(e.target.value) }));
                    }}
                    className="w-full h-1.5 rounded-full cursor-pointer accent-[var(--sun)]"
                  />
                </label>
              ))}
            </div>

            <label
              className="block pt-2.5 space-y-1"
              style={{ borderTop: '1px solid var(--line)' }}
            >
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink)' }}>
                <span>Master volume</span>
                <span className="font-mono tabular-nums" style={{ color: 'var(--mute)' }}>
                  {masterVol}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={masterVol}
                onChange={(e) => setMasterVol(Number(e.target.value))}
                className="w-full h-1.5 rounded-full cursor-pointer accent-[var(--accent-teal)]"
              />
            </label>
          </div>
        )}

        {subTab === 'lengths' && (
          <div className="space-y-3 pt-1">
            <p className="text-xs" style={{ color: 'var(--mute)' }}>
              Set session lengths in minutes.
            </p>
            {(['focus', 'short', 'long'] as const).map((m) => (
              <label key={m} className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                  {MODE_META[m].label}
                </span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={customMinutes[m]}
                  onChange={(e) =>
                    onChangeCustomMinutes(
                      m,
                      Math.max(1, Math.min(90, Number(e.target.value) || 1))
                    )
                  }
                  className="f-input !min-h-[36px] !w-20 text-right font-mono text-xs tabular-nums"
                />
              </label>
            ))}

            <div
              className="pt-2.5 flex items-center justify-between gap-3"
              style={{ borderTop: '1px solid var(--line)' }}
            >
              <span className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                Zen sky sparkles
              </span>
              <button
                type="button"
                onClick={() => {
                  playTap();
                  onToggleParticles();
                }}
                aria-pressed={showParticles}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                style={
                  showParticles
                    ? { background: 'var(--grad)', color: 'var(--on)' }
                    : { background: 'var(--well)', color: 'var(--mute)' }
                }
              >
                <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
                {showParticles ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        )}

        {subTab === 'vibe' && (
          <div className="space-y-2 pt-1 max-h-[280px] overflow-y-auto pr-0.5">
            {STUDY_SCENES.map((scene) => {
              const active = scene.id === sceneId;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    playTap();
                    onChangeScene(scene.id);
                  }}
                  className="w-full rounded-2xl overflow-hidden flex items-center gap-3 p-1.5 text-left cursor-pointer border transition-colors"
                  style={{
                    borderColor: active ? 'var(--sun)' : 'var(--line)',
                    background: active ? 'var(--well)' : 'transparent',
                  }}
                >
                  <div
                    className={`relative w-12 h-9 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br ${scene.gradient}`}
                  >
                    {scene.image && (
                      <img
                        src={scene.image}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate" style={{ color: 'var(--ink)' }}>
                      {scene.label}
                    </span>
                    <span className="block text-[11px] truncate" style={{ color: 'var(--mute)' }}>
                      {scene.mood}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Optional Fullscreen Zen Overlay launched right from the side Focus Panel */}
      <AnimatePresence>
        {zenOpen && (
          <motion.section
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            aria-label="Fullscreen Focus"
            className="fixed inset-0 z-[70] w-screen h-[100dvh] overflow-hidden flex flex-col justify-between"
          >
            <SunriseCanvas
              progress={
                totalSeconds > 0
                  ? Math.max(0.08, Math.min(1, 1 - secondsLeft / totalSeconds))
                  : 0.42
              }
              mood={isRunning ? 5 : 3}
              water={0.52}
              birds={isRunning}
              focusActive={isRunning}
              stars={!isRunning}
              seed={22}
              live
              parallax
              className="absolute inset-0 w-full h-full block"
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: isRunning
                  ? 'radial-gradient(circle at 50% 46%, rgba(255,220,145,0.08), rgba(9,11,8,0.16) 44%, rgba(9,11,8,0.58) 100%)'
                  : 'linear-gradient(180deg, rgba(9,11,8,0.42), rgba(9,11,8,0.14) 45%, rgba(9,11,8,0.56))',
              }}
            />

            {showParticles && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {[...Array(10)].map((_, idx) => (
                  <motion.span
                    key={idx}
                    initial={{ opacity: 0.15, y: 0 }}
                    animate={{
                      opacity: [0.1, 0.45, 0.1],
                      y: [-14, -48, -14],
                      x: [0, idx % 2 === 0 ? 12 : -12, 0],
                    }}
                    transition={{
                      duration: 6 + idx * 0.9,
                      repeat: Infinity,
                      ease: 'easeInOut',
                      delay: idx * 0.4,
                    }}
                    className="absolute rounded-full"
                    style={{
                      width: idx % 3 === 0 ? 4 : 2.5,
                      height: idx % 3 === 0 ? 4 : 2.5,
                      left: `${8 + idx * 9}%`,
                      top: `${28 + ((idx * 17) % 52)}%`,
                      background: 'rgba(255, 245, 215, 0.75)',
                    }}
                  />
                ))}
              </div>
            )}

            <div className="relative z-10 px-6 pt-5 flex items-start justify-between gap-4">
              <div>
                <h2
                  className="text-2xl sm:text-3xl font-bold leading-none text-white drop-shadow"
                  style={{ fontFamily: 'var(--num)' }}
                >
                  Focus
                </h2>
                <p className="text-xs text-white/75 mt-1">
                  {activeScene.label} · {completedSessions} done today
                  {ambientOn ? ' · Audio playing' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleAmbient}
                  aria-label={ambientOn ? 'Pause ambience' : 'Play ambience'}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 hover:bg-black/50 border border-white/15 text-white cursor-pointer"
                >
                  <CloudRain className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Mute chime' : 'Enable chime'}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 hover:bg-black/50 border border-white/15 text-white cursor-pointer"
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreenZen}
                  aria-label="Exit fullscreen Focus"
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 hover:bg-black/50 border border-white/15 text-white cursor-pointer"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 text-center select-none">
              <div className="flex items-center gap-1 p-1 rounded-full bg-black/30 border border-white/15 mb-4">
                {(['focus', 'short', 'long'] as const).map((m) => {
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onSelectMode(m)}
                      className="px-3.5 py-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'transparent',
                        color: active ? 'var(--on)' : 'rgba(255,255,255,0.82)',
                      }}
                    >
                      {MODE_META[m].label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-[264px] h-[264px] sm:w-[300px] sm:h-[300px] flex items-center justify-center">
                <svg viewBox="0 0 260 260" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="130"
                    cy="130"
                    r={zenRadius}
                    fill="rgba(9,11,8,0.14)"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="3.5"
                  />
                  <motion.circle
                    cx="130"
                    cy="130"
                    r={zenRadius}
                    fill="none"
                    stroke="var(--sun)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={zenCirc}
                    initial={false}
                    animate={{ strokeDashoffset: zenOffset }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
                  <span
                    className="text-[64px] sm:text-[78px] font-bold tabular-nums leading-none tracking-tight text-white"
                    style={{
                      fontFamily: 'var(--num)',
                      textShadow: '0 6px 32px rgba(0,0,0,0.52)',
                    }}
                  >
                    {formatTimerSeconds(secondsLeft)}
                  </span>
                  <span className="text-xs text-white/80 mt-2 font-medium drop-shadow">
                    {isRunning
                      ? mode === 'focus'
                        ? `Stay with it, ${firstName}`
                        : 'Breathe & rest'
                      : MODE_META[mode].hint}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 mt-5">
                <button
                  type="button"
                  onClick={onToggleRun}
                  className="f-btn f-btn-hot px-7 min-h-[46px] text-sm shadow-lg"
                >
                  {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isRunning ? 'Pause' : secondsLeft < totalSeconds ? 'Resume' : 'Start Focus'}
                </button>
                <button
                  type="button"
                  onClick={onResetTimer}
                  aria-label="Reset timer"
                  className="w-[46px] h-[46px] rounded-full flex items-center justify-center bg-black/35 hover:bg-black/50 border border-white/15 text-white cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative z-10 px-6 pb-5 text-center text-xs text-white/70">
              Press Esc to return to Overview
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
