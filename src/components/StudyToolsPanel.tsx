import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calculator,
  CloudRain,
  Coffee,
  Disc3,
  Music,
  Plus,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  GradeSelectionMap,
  NitGradeCode,
  StudyLogEntry,
  Subject,
} from '../types/domain';
import {
  AmbientAudioEngine,
  type AmbientChannel,
  type AmbientLevels,
} from '../utils/ambientAudio';
import {
  NITRR_GRADE_POINTS,
  aggregateWeeklyStudyHours,
  calculateSgpa,
  solveTargetGradePoint,
} from '../utils/studentTools';

const GRADE_OPTIONS: Array<{ code: NitGradeCode; pts: number }> = [
  { code: 'O', pts: 10 },
  { code: 'A+', pts: 9 },
  { code: 'A', pts: 8 },
  { code: 'B+', pts: 7 },
  { code: 'B', pts: 6 },
  { code: 'C', pts: 5 },
  { code: 'P', pts: 4 },
  { code: 'F', pts: 0 },
];

const CHANNELS: Array<{
  id: AmbientChannel;
  label: string;
  icon: typeof CloudRain;
}> = [
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'cafe', label: 'Café', icon: Coffee },
  { id: 'lofi', label: 'Lo-Fi Hum', icon: Music },
  { id: 'vinyl', label: 'Vinyl', icon: Disc3 },
];

const BAR_COLORS: Record<string, string> = {
  teal: 'bg-[#4CC9B8]',
  blue: 'bg-[#76A9FA]',
  amber: 'bg-[#F2A65A]',
  emerald: 'bg-[#5AD39A]',
  slate: 'bg-[#9CA3B8]',
  rose: 'bg-[#F28298]',
  violet: 'bg-[#A892F2]',
};

const EASE_SOFT = [0.22, 1, 0.36, 1] as const;

interface StudyToolsPanelProps {
  subjects: Subject[];
  todayStr: string;
  studyLogs: StudyLogEntry[];
  onQuickLogStudy: (subjectId: string, minutes: number) => void;
  grades: GradeSelectionMap;
  onUpdateGrade: (subjectId: string, credits: number, grade: NitGradeCode | '') => void;
  ambienceSectionId?: string;
  statsSectionId?: string;
  onAmbientStatusChange?: (playing: boolean) => void;
}

export function StudyToolsPanel({
  subjects,
  todayStr,
  studyLogs,
  onQuickLogStudy,
  grades,
  onUpdateGrade,
  ambienceSectionId = 'study-ambience',
  statsSectionId = 'study-stats',
  onAmbientStatusChange,
}: StudyToolsPanelProps) {
  // Ambient audio mixer (pure Web Audio API — no external downloads)
  const engineRef = useRef<AmbientAudioEngine | null>(null);
  const [ambientOn, setAmbientOn] = useState(false);
  const [mobileSlidersOpen, setMobileSlidersOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<'rainy' | 'cafe' | 'deep' | null>(null);
  const [masterVol, setMasterVol] = useState(65);
  const [levels, setLevels] = useState<AmbientLevels>({
    rain: 55,
    cafe: 25,
    lofi: 30,
    vinyl: 15,
  });

  // Quick manual study log state
  const [logSubId, setLogSubId] = useState(subjects[0]?.id || '');

  // SGPA Target Solver
  const [targetSgpa, setTargetSgpa] = useState('8.5');

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const ensureEngine = () => {
    if (!engineRef.current) {
      engineRef.current = new AmbientAudioEngine();
    }
    return engineRef.current;
  };

  useEffect(() => {
    if (!ambientOn && !engineRef.current) return;
    ensureEngine().sync(ambientOn, masterVol, levels);
  }, [ambientOn, masterVol, levels]);

  useEffect(() => {
    onAmbientStatusChange?.(ambientOn);
  }, [ambientOn, onAmbientStatusChange]);

  const weekly = useMemo(
    () => aggregateWeeklyStudyHours(studyLogs, todayStr),
    [studyLogs, todayStr]
  );

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const maxSubjectMins = useMemo(
    () => Math.max(30, ...weekly.bySubject.map((b) => b.minutes)),
    [weekly.bySubject]
  );

  const maxDayMins = useMemo(
    () => Math.max(30, ...weekly.byDay.map((d) => d.minutes)),
    [weekly.byDay]
  );

  const sgpaEntries = useMemo(
    () =>
      subjects.map((s) => {
        const entry = grades[s.id];
        const cr = entry?.credits ?? s.credits;
        const gCode = entry?.grade ?? '';
        const gp = gCode ? NITRR_GRADE_POINTS[gCode] : null;
        return { subject: s, credits: cr, grade: gCode, gradePoint: gp };
      }),
    [subjects, grades]
  );

  const sgpaSummary = useMemo(
    () => calculateSgpa(sgpaEntries.map((e) => ({ credits: e.credits, gradePoint: e.gradePoint }))),
    [sgpaEntries]
  );

  const targetNum = Math.max(4, Math.min(10, Number(targetSgpa) || 8.5));
  const solver = useMemo(
    () =>
      solveTargetGradePoint(
        sgpaEntries.map((e) => ({ credits: e.credits, gradePoint: e.gradePoint })),
        targetNum
      ),
    [sgpaEntries, targetNum]
  );

  const toggleAmbient = () => {
    const next = !ambientOn;
    ensureEngine().sync(next, masterVol, levels);
    setAmbientOn(next);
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

  const activeChannelNames = CHANNELS.filter((c) => levels[c.id] > 0).map((c) => c.label);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Ambient Rain & Café Lo-Fi Mixer */}
      <motion.section
        id={ambienceSectionId}
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.4, ease: EASE_SOFT }}
        className="lg:col-span-4 glass-panel glass-panel-hover rounded-3xl p-5 flex flex-col scroll-mt-20"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#F7F4EF] inline-flex items-center gap-2">
              Ambient Sound Mixer
              {ambientOn && (
                <span
                  className="w-2 h-2 rounded-full bg-[#F2A65A] animate-pulse shrink-0"
                  aria-hidden="true"
                />
              )}
            </h2>
            <p className="text-xs text-[#9398AC] truncate mt-0.5" aria-live="polite">
              {ambientOn
                ? activeChannelNames.length > 0
                  ? `Playing ${activeChannelNames.join(' · ')}`
                  : 'Playing — nudge a slider up'
                : 'Cozy rain, café & lo-fi offline'}
            </p>
          </div>
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={toggleAmbient}
            aria-pressed={ambientOn}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              ambientOn
                ? 'bg-[#F2A65A] border-[#F2A65A] text-[#17110A]'
                : 'bg-white/[0.05] border-white/[0.12] text-[#CFD2DF] hover:text-[#F7F4EF] hover:border-[#F2A65A]/50'
            }`}
          >
            {ambientOn ? (
              <>
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                Playing
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                Play
              </>
            )}
          </motion.button>
        </div>

        <div className="flex items-center gap-1.5 my-3.5">
          {([
            ['rainy', 'Rainy Study'],
            ['cafe', 'Late Café'],
            ['deep', 'Deep Lo-Fi'],
          ] as const).map(([id, label]) => {
            const isSelected = ambientOn && activePreset === id;
            return (
              <motion.button
                whileTap={{ scale: 0.95 }}
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                aria-pressed={isSelected}
                className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-[#F2A65A]/18 border-[#F2A65A]/55 text-[#F2A65A]'
                    : 'border-white/[0.08] bg-white/[0.04] text-[#CFD2DF] hover:text-[#F7F4EF] hover:border-white/[0.2]'
                }`}
              >
                {label}
              </motion.button>
            );
          })}
        </div>

        <div className={`${mobileSlidersOpen ? 'block' : 'hidden'} md:block space-y-3.5 flex-1`}>
          {CHANNELS.map(({ id, label, icon: Icon }) => (
            <label key={id} className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#E5E3EC]">
                  <Icon
                    className={`w-3.5 h-3.5 transition-colors ${
                      ambientOn && levels[id] > 0 ? 'text-[#F2A65A]' : 'text-[#9398AC]'
                    }`}
                    aria-hidden="true"
                  />
                  {label}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-[#9398AC]">
                  {levels[id]}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={levels[id]}
                aria-label={`${label} volume`}
                onChange={(e) => {
                  setActivePreset(null);
                  setLevels((prev) => ({ ...prev, [id]: Number(e.target.value) }));
                }}
                className="w-full accent-[#F2A65A] h-1.5 bg-white/[0.09] rounded-full cursor-pointer"
              />
            </label>
          ))}
        </div>

        <label className={`${mobileSlidersOpen ? 'block' : 'hidden'} md:block mt-4 pt-3 border-t border-white/[0.08] space-y-1.5`}>
          <div className="flex items-center justify-between text-[11px] text-[#CFD2DF]">
            <span>Master Volume</span>
            <span className="font-mono tabular-nums">{masterVol}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={masterVol}
            aria-label="Master ambient volume"
            onChange={(e) => setMasterVol(Number(e.target.value))}
            className="w-full accent-[#4CC9B8] h-1.5 bg-white/[0.09] rounded-full cursor-pointer"
          />
        </label>

        {/* Compact mobile expand toggle so phones aren't flooded with sliders */}
        <button
          type="button"
          onClick={() => setMobileSlidersOpen((v) => !v)}
          className="md:hidden mt-1 w-full py-1.5 px-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] font-medium text-[#CFD2DF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <SlidersHorizontal className="w-3 h-3 text-[#F2A65A]" aria-hidden="true" />
          {mobileSlidersOpen ? 'Hide sliders' : 'Fine-tune mix'}
        </button>
      </motion.section>

      {/* Weekly Study Hours Chart per Subject */}
      <motion.section
        id={statsSectionId}
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.4, delay: 0.05, ease: EASE_SOFT }}
        className="lg:col-span-4 glass-panel glass-panel-hover rounded-3xl p-5 flex flex-col scroll-mt-20"
      >
        <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#F7F4EF]">Weekly Study Hours</h2>
            <p className="text-xs text-[#9398AC] mt-0.5">Last 7 days · auto-saved from timer</p>
          </div>
          <span className="text-xl font-semibold font-mono tabular-nums text-[#F2A65A]">
            {(weekly.totalMinutes / 60).toFixed(1)}h
          </span>
        </div>

        {/* 7-day animated bar strip */}
        <div className="grid grid-cols-7 gap-2 items-end h-16 mt-4 mb-4 px-1">
          {weekly.byDay.map((d, idx) => {
            const pct = d.minutes > 0 ? Math.max(14, Math.round((d.minutes / maxDayMins) * 100)) : 8;
            const dayChar = new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', {
              weekday: 'narrow',
            });
            const isToday = d.date === todayStr;
            return (
              <div key={d.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full h-full flex items-end">
                  <motion.div
                    initial={{ scaleY: 0 }}
                    whileInView={{ scaleY: 1 }}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.55,
                      delay: idx * 0.04,
                      ease: EASE_SOFT,
                    }}
                    title={`${d.date}: ${d.minutes}m`}
                    className={`w-full rounded-md origin-bottom ${
                      d.minutes > 0
                        ? isToday
                          ? 'bg-[#F2A65A]'
                          : 'bg-[#4CC9B8]/80'
                        : 'bg-white/[0.08]'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span
                  className={`text-[10px] font-mono ${
                    isToday ? 'text-[#F2A65A] font-semibold' : 'text-[#9398AC]'
                  }`}
                >
                  {dayChar}
                </span>
              </div>
            );
          })}
        </div>

        {/* Animated per-subject breakdown bars */}
        <div className="space-y-2.5 flex-1">
          {weekly.bySubject.length === 0 ? (
            <p className="text-xs text-[#9398AC] py-4 text-center">
              Finish a timer session or tap a quick log button below.
            </p>
          ) : (
            weekly.bySubject.slice(0, 5).map(({ subjectId, minutes }, idx) => {
              const sub = subjectId ? subjectMap.get(subjectId) : null;
              const pct = Math.max(6, Math.round((minutes / maxSubjectMins) * 100));
              const barCls = sub ? BAR_COLORS[sub.colorKey] ?? 'bg-[#4CC9B8]' : 'bg-[#9398AC]';
              return (
                <div key={subjectId || 'general'} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#E5E3EC] truncate">
                      {sub ? (
                        <>
                          <span className="font-mono text-[#F7F4EF] mr-1.5">{sub.code}</span>
                          <span className="text-[#9398AC]">{sub.name}</span>
                        </>
                      ) : (
                        'General Study'
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-[#CFD2DF] shrink-0 ml-2">
                      {(minutes / 60).toFixed(1)}h
                    </span>
                  </div>
                  <div className="h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${pct}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.6, delay: idx * 0.05, ease: EASE_SOFT }}
                      className={`h-full rounded-full ${barCls}`}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center gap-1.5">
          <select
            aria-label="Subject to log study time"
            value={logSubId}
            onChange={(e) => setLogSubId(e.target.value)}
            className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
              </option>
            ))}
            <option value="">General</option>
          </select>
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={() => onQuickLogStudy(logSubId, 25)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium bg-white/[0.06] border border-white/[0.1] text-[#F7F4EF] rounded-xl hover:border-[#F2A65A]/55 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            25m
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={() => onQuickLogStudy(logSubId, 60)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium bg-white/[0.06] border border-white/[0.1] text-[#F7F4EF] rounded-xl hover:border-[#F2A65A]/55 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            1h
          </motion.button>
        </div>
      </motion.section>

      {/* SGPA & Grade Helper */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.4, delay: 0.1, ease: EASE_SOFT }}
        className="lg:col-span-4 glass-panel glass-panel-hover rounded-3xl p-5 flex flex-col"
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#F7F4EF] inline-flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-[#F2A65A]" aria-hidden="true" />
              Grade Helper
            </h2>
            <p className="text-xs text-[#9398AC] mt-0.5">Plan your NITRR SGPA easily</p>
          </div>
          <div className="text-right">
            <span className="text-xl font-semibold font-mono tabular-nums text-[#F7F4EF]">
              {sgpaSummary.completedCredits > 0 ? sgpaSummary.sgpa.toFixed(2) : '—'}
            </span>
            <p className="text-[10px] text-[#9398AC] font-mono tabular-nums">
              {sgpaSummary.completedCredits}/{sgpaSummary.totalCredits} cr
            </p>
          </div>
        </div>

        <ul className="divide-y divide-white/[0.06] flex-1 my-1">
          {sgpaEntries.map(({ subject, credits, grade }) => (
            <li key={subject.id} className="py-2 flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">
                <span className="font-mono text-[#4CC9B8] mr-1.5">{subject.code}</span>
                <span className="text-[#9398AC]">{credits} cr</span>
              </span>
              <select
                aria-label={`Expected grade for ${subject.code}`}
                value={grade}
                onChange={(e) =>
                  onUpdateGrade(subject.id, credits, e.target.value as NitGradeCode | '')
                }
                className="px-2.5 py-1 text-[11px] font-mono border border-white/[0.1] rounded-lg bg-[#0B0D16]/80 text-[#F7F4EF]"
              >
                <option value="">Pending</option>
                {GRADE_OPTIONS.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.code} ({g.pts})
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>

        <div className="mt-2 pt-3 border-t border-white/[0.08] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="target-sgpa-input" className="text-[#CFD2DF]">
              My goal SGPA
            </label>
            <input
              id="target-sgpa-input"
              type="number"
              step="0.1"
              min="4"
              max="10"
              value={targetSgpa}
              onChange={(e) => setTargetSgpa(e.target.value)}
              className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right border border-white/[0.12] rounded-lg bg-[#0B0D16]/80 text-[#F7F4EF]"
            />
          </div>
          <p className="text-[11px] leading-snug">
            {sgpaSummary.remainingCredits === 0 ? (
              solver.achievable ? (
                <span className="text-[#5AD39A]">
                  Goal hit at {sgpaSummary.sgpa.toFixed(2)} SGPA!
                </span>
              ) : (
                <span className="text-[#F87171]">
                  Current SGPA is {sgpaSummary.sgpa.toFixed(2)} (under {targetNum.toFixed(1)}).
                </span>
              )
            ) : solver.achievable ? (
              <span className="text-[#CFD2DF]">
                Aim for avg{' '}
                <span className="font-mono font-semibold text-[#F2A65A]">
                  {solver.requiredAvg.toFixed(2)}
                </span>{' '}
                pts across {sgpaSummary.remainingCredits} left (max{' '}
                <span className="font-mono">{solver.maxPossible.toFixed(2)}</span>).
              </span>
            ) : (
              <span className="text-[#F87171]">
                A little steep — best possible is{' '}
                <span className="font-mono font-semibold">{solver.maxPossible.toFixed(2)}</span>.
              </span>
            )}
          </p>
        </div>
      </motion.section>
    </div>
  );
}
