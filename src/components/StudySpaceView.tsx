import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckSquare,
  CloudRain,
  Coffee,
  Disc3,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ChecklistTask,
  Subject,
  TaskPriority,
} from '../types/domain';
import {
  AmbientAudioEngine,
  type AmbientChannel,
  type AmbientLevels,
} from '../utils/ambientAudio';
import { getFirstName } from '../utils/friendlyFormat';
import { formatTimerSeconds } from '../utils/studentTools';
import {
  AmbientBackdrop,
  STUDY_SCENES,
  type StudySceneId,
} from './AmbientBackdrop';

export type PomodoroMode = 'focus' | 'short' | 'long';
type RoomScreen = 'timer' | 'mixer' | 'checklist';

interface StudySpaceViewProps {
  userName?: string;
  subjects: Subject[];
  todayStr: string;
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
  tasks: ChecklistTask[];
  onAddTask: (task: {
    title: string;
    subjectId: string;
    dueDate: string;
    priority: TaskPriority;
  }) => Promise<void> | void;
  onToggleTask: (task: ChecklistTask) => Promise<void> | void;
  onDeleteTask: (taskId: string) => Promise<void> | void;
  onClearCompletedTasks: () => Promise<void> | void;
  sceneId: StudySceneId;
  onChangeScene: (sceneId: StudySceneId) => void;
  showParticles: boolean;
  onToggleParticles: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
}

const MODE_META: Record<PomodoroMode, { label: string; hint: string }> = {
  focus: { label: 'Focus', hint: 'One calm block, no distractions' },
  short: { label: 'Short Break', hint: 'Stretch, sip water, rest your eyes' },
  long: { label: 'Long Break', hint: 'Step away and recharge properly' },
};

const CHANNELS: Array<{ id: AmbientChannel; label: string; icon: typeof CloudRain }> = [
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'cafe', label: 'Café', icon: Coffee },
  { id: 'lofi', label: 'Lo-Fi Hum', icon: Music },
  { id: 'vinyl', label: 'Vinyl', icon: Disc3 },
];

const SCREEN_ORDER: RoomScreen[] = ['timer', 'mixer', 'checklist'];

function formatClockParts(nowMs: number) {
  const d = new Date(nowMs);
  const timeStr = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const [time, meridiem] = timeStr.split(' ');
  const dateLine = d.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return { time, meridiem, dateLine };
}

export function StudySpaceView({
  userName = '',
  subjects,
  todayStr,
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
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onClearCompletedTasks,
  sceneId,
  onChangeScene,
  showParticles,
  onToggleParticles,
  zenMode,
  onToggleZenMode,
}: StudySpaceViewProps) {
  const [screen, setScreen] = useState<RoomScreen>('timer');
  const [direction, setDirection] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [scenePickerOpen, setScenePickerOpen] = useState(false);
  const [timerSettingsOpen, setTimerSettingsOpen] = useState(false);

  // Simple SmartDuke-style Checklist state (zero dropdowns!)
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubjectId, setTaskSubjectId] = useState('');

  // Ambient Audio Engine kept alive across screen switches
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
    const t = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const ensureEngine = () => {
    if (!engineRef.current) engineRef.current = new AmbientAudioEngine();
    return engineRef.current;
  };

  useEffect(() => {
    if (!ambientOn && !engineRef.current) return;
    ensureEngine().sync(ambientOn, masterVol, levels);
  }, [ambientOn, masterVol, levels]);

  const switchScreen = (next: RoomScreen) => {
    if (next === screen) return;
    const prevIdx = SCREEN_ORDER.indexOf(screen);
    const nextIdx = SCREEN_ORDER.indexOf(next);
    setDirection(nextIdx > prevIdx ? 1 : -1);
    setScenePickerOpen(false);
    setScreen(next);
  };

  const applyPreset = (preset: 'rainy' | 'cafe' | 'deep') => {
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

  const toggleAmbient = () => {
    const next = !ambientOn;
    ensureEngine().sync(next, masterVol, levels);
    setAmbientOn(next);
  };

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const clock = formatClockParts(nowMs);
  const firstName = getFirstName(userName);
  const activeScene = STUDY_SCENES.find((s) => s.id === sceneId) ?? STUDY_SCENES[0];
  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds)) : 0;
  const completedCount = tasks.filter((t) => t.completed).length;

  async function handleQuickTaskSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = taskTitle.trim();
    if (!clean) return;
    await onAddTask({
      title: clean,
      subjectId: taskSubjectId,
      dueDate: todayStr,
      priority: 'normal',
    });
    setTaskTitle('');
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      aria-label="Focus Room"
      className={`relative rounded-[30px] overflow-hidden border border-white/[0.12] flex flex-col justify-between shadow-[0_32px_88px_-28px_rgba(0,0,0,0.85)] ${
        zenMode ? 'min-h-[calc(100vh-2rem)]' : 'min-h-[600px] lg:min-h-[680px]'
      }`}
    >
      <AmbientBackdrop sceneId={sceneId} showParticles={showParticles} />

      {/* Top Bar: Title Left · Live Clock + Fullscreen Right */}
      <div className="relative z-10 px-6 pt-6 md:px-8 flex items-start justify-between gap-4">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-normal italic text-[#F7F4EF] leading-none"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Focus Room.
          </h1>
          <p className="text-xs text-[#E5E3EC]/85 mt-1.5">
            {activeScene.label} · {completedSessions} session{completedSessions === 1 ? '' : 's'} today
            {ambientOn ? ' · Audio on' : ''}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:block text-right">
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#F7F4EF] leading-none">
              {clock.time}{' '}
              <span className="text-xs font-sans text-[#CFD2DF] uppercase">{clock.meridiem}</span>
            </p>
            <p className="text-[11px] text-[#CFD2DF]/80 mt-0.5">{clock.dateLine}</p>
          </div>
          <button
            type="button"
            onClick={onToggleZenMode}
            aria-label={zenMode ? 'Exit fullscreen' : 'Fullscreen focus'}
            className="p-2.5 rounded-xl bg-[#0B0D16]/60 backdrop-blur-md border border-white/[0.14] text-[#F7F4EF] hover:text-[#F2A65A] cursor-pointer"
          >
            {zenMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Swipeable Single-Screen Center Stage (NO Scrolling Down!) */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 overflow-hidden">
        <AnimatePresence mode="wait" custom={direction}>
          {screen === 'timer' && (
            <motion.div
              key="screen-timer"
              custom={direction}
              initial={{ opacity: 0, x: direction * 64 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -64 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[440px] flex flex-col items-center"
            >
              <p className="text-xs text-[#F7F4EF]/85 mb-3">
                {isRunning
                  ? mode === 'focus'
                    ? `Stay with it, ${firstName}.`
                    : 'Slow breath, stretch your shoulders.'
                  : `Ready for a calm session, ${firstName}?`}
              </p>

              <div className="w-full glass-panel-strong rounded-[32px] p-6 sm:p-7 flex flex-col items-center text-center">
                <div className="w-full flex items-center justify-between mb-4">
                  <button
                    type="button"
                    onClick={onToggleSound}
                    aria-label={soundEnabled ? 'Mute chime' : 'Enable chime'}
                    className="p-2 rounded-xl text-[#CFD2DF] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.08]">
                    {(['focus', 'short', 'long'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSelectMode(m)}
                        className={`px-3 py-1 text-xs font-medium rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                          mode === m
                            ? m === 'focus'
                              ? 'bg-[#F2A65A]/22 text-[#F2A65A]'
                              : 'bg-[#4CC9B8]/22 text-[#4CC9B8]'
                            : 'text-[#CFD2DF] hover:text-[#F7F4EF]'
                        }`}
                      >
                        {MODE_META[m].label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTimerSettingsOpen((o) => !o)}
                    aria-label="Timer settings"
                    className={`p-2 rounded-xl cursor-pointer ${
                      timerSettingsOpen ? 'bg-[#F2A65A]/20 text-[#F2A65A]' : 'text-[#CFD2DF] hover:bg-white/[0.08]'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-6xl sm:text-[76px] font-semibold font-mono tabular-nums text-[#F7F4EF] leading-none tracking-tight mt-2">
                  {formatTimerSeconds(secondsLeft)}
                </div>
                <p className="text-xs text-[#9398AC] mt-2">{MODE_META[mode].hint}</p>

                <div className="h-1 w-full bg-white/[0.09] rounded-full overflow-hidden mt-5 mb-5">
                  <motion.div
                    initial={false}
                    animate={{ width: `${Math.round(progress * 100)}%` }}
                    className={`h-full rounded-full ${mode === 'focus' ? 'bg-[#F2A65A]' : 'bg-[#4CC9B8]'}`}
                  />
                </div>

                <div className="w-full flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onToggleRun}
                    className={`flex-1 inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold rounded-2xl border transition-colors cursor-pointer ${
                      isRunning
                        ? 'bg-[#F2A65A] border-[#F2A65A] text-[#17110A]'
                        : 'bg-[#F2A65A]/15 border-[#F2A65A]/65 text-[#F7F4EF] hover:bg-[#F2A65A] hover:text-[#17110A]'
                    }`}
                  >
                    {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {isRunning ? 'Pause' : secondsLeft < totalSeconds ? 'Resume' : 'Start Timer'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetTimer}
                    aria-label="Reset timer"
                    className="p-3 rounded-2xl border border-white/[0.12] bg-white/[0.05] text-[#CFD2DF] hover:text-[#F7F4EF] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>

                {/* Clickable Subject List Buttons (NO dropdown, NO subject codes) */}
                <div className="w-full mt-4 pt-4 border-t border-white/[0.08] flex flex-wrap justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeFocusSubject('')}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border cursor-pointer ${
                      focusSubjectId === ''
                        ? 'bg-white/[0.14] border-white/[0.3] text-[#F7F4EF] font-medium'
                        : 'border-white/[0.08] text-[#9398AC]'
                    }`}
                  >
                    Free study
                  </button>
                  {subjects.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onChangeFocusSubject(sub.id)}
                      className={`px-2.5 py-1 text-[11px] rounded-lg border cursor-pointer ${
                        focusSubjectId === sub.id
                          ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/55 text-[#F7F4EF] font-medium'
                          : 'border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                      }`}
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>

                <AnimatePresence initial={false}>
                  {timerSettingsOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="w-full overflow-hidden"
                    >
                      <div className="grid grid-cols-3 gap-2 pt-3 mt-3 border-t border-white/[0.08] text-left">
                        {(['focus', 'short', 'long'] as const).map((m) => (
                          <label key={m} className="block">
                            <span className="block text-[10px] text-[#9398AC] mb-1">
                              {MODE_META[m].label} (m)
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
                              className="w-full px-2.5 py-1.5 text-xs font-mono border border-white/[0.12] rounded-xl bg-[#0B0D16]/85 text-[#F7F4EF]"
                            />
                          </label>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {screen === 'mixer' && (
            <motion.div
              key="screen-mixer"
              custom={direction}
              initial={{ opacity: 0, x: direction * 64 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -64 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[460px] glass-panel-strong rounded-[32px] p-6 sm:p-7 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-[#F7F4EF]">Ambient Sound Mixer</h2>
                  <p className="text-xs text-[#9398AC]">Offline rain, café &amp; lo-fi warmth</p>
                </div>
                <button
                  type="button"
                  onClick={toggleAmbient}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                    ambientOn
                      ? 'bg-[#F2A65A] border-[#F2A65A] text-[#17110A]'
                      : 'bg-white/[0.06] border-white/[0.14] text-[#F7F4EF]'
                  }`}
                >
                  {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  {ambientOn ? 'Playing' : 'Play'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  ['rainy', 'Rainy Study'],
                  ['cafe', 'Late Café'],
                  ['deep', 'Deep Lo-Fi'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyPreset(id)}
                    className={`py-2 text-xs font-medium rounded-xl border cursor-pointer ${
                      ambientOn && activePreset === id
                        ? 'bg-[#F2A65A]/20 border-[#F2A65A]/55 text-[#F2A65A]'
                        : 'bg-white/[0.04] border-white/[0.08] text-[#CFD2DF] hover:text-[#F7F4EF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-4">
                {CHANNELS.map(({ id, label, icon: Icon }) => (
                  <label key={id} className="block space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 text-[#F7F4EF]">
                        <Icon className="w-4 h-4 text-[#F2A65A]" />
                        {label}
                      </span>
                      <span className="font-mono text-[#9398AC] tabular-nums">{levels[id]}%</span>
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
                      className="w-full accent-[#F2A65A] h-1.5 bg-white/[0.1] rounded-full cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <label className="block pt-4 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#CFD2DF]">
                  <span>Master Volume</span>
                  <span className="font-mono tabular-nums">{masterVol}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={masterVol}
                  onChange={(e) => setMasterVol(Number(e.target.value))}
                  className="w-full accent-[#4CC9B8] h-1.5 bg-white/[0.1] rounded-full cursor-pointer"
                />
              </label>
            </motion.div>
          )}

          {screen === 'checklist' && (
            <motion.div
              key="screen-checklist"
              custom={direction}
              initial={{ opacity: 0, x: direction * 64 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -64 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[520px] glass-panel-strong rounded-[32px] p-5 sm:p-6 flex flex-col max-h-[460px]"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                <div>
                  <h2
                    className="text-2xl font-normal text-[#F7F4EF] leading-none"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Day <span className="italic text-[#D6CCFF]">notes.</span>
                  </h2>
                  <p className="text-[11px] text-[#9398AC] mt-1 tabular-nums">
                    {completedCount} of {tasks.length} done
                  </p>
                </div>
                {completedCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearCompletedTasks}
                    className="text-xs text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                  >
                    Clear done
                  </button>
                )}
              </div>

              <ul className="divide-y divide-white/[0.06] overflow-y-auto flex-1 my-1 pr-1">
                {tasks.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#9398AC]">
                    Clean slate — add something to tick off below.
                  </p>
                ) : (
                  tasks.map((task) => {
                    const subName = task.subjectId
                      ? subjectMap.get(task.subjectId)?.name
                      : null;
                    return (
                      <li
                        key={task.id}
                        className="py-3 flex items-center justify-between gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleTask(task)}
                          className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              task.completed
                                ? 'bg-[#4CC9B8] border-[#4CC9B8] text-[#071312]'
                                : 'border-[#9398AC]'
                            }`}
                          >
                            {task.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <span className="min-w-0">
                            <span
                              className={`block text-sm truncate ${
                                task.completed ? 'line-through text-[#9398AC]' : 'text-[#F7F4EF]'
                              }`}
                            >
                              {task.title}
                            </span>
                            {subName && (
                              <span className="block text-[10px] text-[#9398AC]">{subName}</span>
                            )}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1.5 text-[#8B90A3] hover:text-[#F87171] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>

              {/* Super Simple SmartDuke-style Quick Add + Optional Subject Chips */}
              <form onSubmit={handleQuickTaskSubmit} className="pt-3 border-t border-white/[0.08] space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Jot a quick task..."
                    className="flex-1 min-w-0 px-3.5 py-2 text-xs border border-white/[0.12] rounded-full bg-[#0B0D16]/80 text-[#F7F4EF] placeholder:text-[#9398AC]"
                  />
                  <button
                    type="submit"
                    disabled={!taskTitle.trim()}
                    aria-label="Add task"
                    className="w-9 h-9 rounded-full bg-[#A892F2] text-[#0E0A1D] flex items-center justify-center hover:bg-[#BAA6F7] disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setTaskSubjectId('')}
                    className={`px-2 py-0.5 text-[10px] rounded-lg border cursor-pointer ${
                      taskSubjectId === ''
                        ? 'bg-white/[0.14] border-white/[0.3] text-[#F7F4EF]'
                        : 'border-white/[0.06] text-[#9398AC]'
                    }`}
                  >
                    Personal
                  </button>
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setTaskSubjectId(s.id)}
                      className={`px-2 py-0.5 text-[10px] rounded-lg border cursor-pointer ${
                        taskSubjectId === s.id
                          ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/55 text-[#F7F4EF]'
                          : 'border-white/[0.06] text-[#9398AC]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Dock: Switches Screen Directly (Timer | Sound Mixer | Checklist | Scenes | Sparkles) */}
      <div className="relative z-10 px-4 pb-6 flex flex-col items-center gap-3">
        <AnimatePresence>
          {scenePickerOpen && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              className="glass-panel-strong rounded-3xl p-3.5 w-full max-w-[620px]"
            >
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-xs font-semibold text-[#F7F4EF]">Pick Your Vibe</span>
                <button
                  type="button"
                  onClick={() => setScenePickerOpen(false)}
                  aria-label="Close"
                  className="p-1 text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {STUDY_SCENES.map((scene) => (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      onChangeScene(scene.id);
                      setScenePickerOpen(false);
                    }}
                    className={`rounded-2xl overflow-hidden border text-left cursor-pointer ${
                      scene.id === sceneId ? 'border-[#F2A65A]' : 'border-white/[0.1]'
                    }`}
                  >
                    <div className={`relative h-12 w-full bg-gradient-to-br ${scene.gradient}`}>
                      {scene.image && (
                        <img
                          src={scene.image}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <p className="px-2 py-1 text-[10px] font-medium text-[#F7F4EF] bg-[#0B0D16]/90 truncate">
                      {scene.label}
                    </p>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <nav
          aria-label="Focus Room screens"
          className="glass-dock rounded-2xl px-1.5 sm:px-2.5 py-1.5 flex items-center justify-center flex-wrap gap-0.5 sm:gap-1 max-w-full"
        >
          {([
            { id: 'timer', label: 'Timer', icon: Timer },
            { id: 'mixer', label: 'Ambience', icon: CloudRain },
            { id: 'checklist', label: 'Checklist', icon: CheckSquare },
          ] as const).map(({ id, label, icon: Icon }) => {
            const active = screen === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchScreen(id)}
                className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F2A65A]/22 text-[#F2A65A] border border-[#F2A65A]/40'
                    : 'text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {label}
              </button>
            );
          })}

          <div className="hidden sm:block w-px h-6 bg-white/[0.1] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setScenePickerOpen((v) => !v)}
            aria-label="Switch vibe"
            className="flex items-center gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-xs font-medium text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.06] whitespace-nowrap cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden sm:inline">Vibe</span>
          </button>

          <button
            type="button"
            onClick={onToggleParticles}
            aria-label="Toggle sparkles"
            className={`p-2 rounded-xl cursor-pointer ${
              showParticles ? 'text-[#F7F4EF] bg-white/[0.1]' : 'text-[#9398AC]'
            }`}
          >
            <Snowflake className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </nav>
      </div>
    </motion.section>
  );
}
