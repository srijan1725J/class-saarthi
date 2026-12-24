import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Ban, Calculator, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  AttendanceStats,
  CancellationEvent,
  ClassConfig,
  ExtraClassSession,
  ScheduleSlot,
  Subject,
  SubjectBaseline,
} from '../types/domain';
import {
  calculateAttendanceMetrics,
  computeProjectedSemesterTotal,
} from '../utils/attendanceMath';
import { formatFriendlyDate } from '../utils/friendlyFormat';
import { exportAttendanceCSV } from '../utils/scheduleParser';

interface AttendanceViewProps {
  config: ClassConfig;
  subjectRows: Array<{ subject: Subject; stats: AttendanceStats }>;
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  baselines: Record<string, SubjectBaseline>;
  canManageClassWide: boolean;
  onAddSubject: () => void;
  onEditSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
  onSaveBaseline: (subjectId: string, basePresent: number, baseTotal: number) => void;
}

const TARGET_PRESETS = [75, 80, 85, 90] as const;

function CircularRing({
  percentage,
  status,
  size = 112,
}: {
  percentage: number;
  status: AttendanceStats['status'];
  size?: number;
}) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, percentage));
  const dashOffset = c * (1 - clamped / 100);

  const ringColor =
    status === 'critical'
      ? '#F28298'
      : status === 'warning'
      ? '#F2A65A'
      : status === 'no-classes'
      ? '#6E748B'
      : '#4CC9B8';

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className="text-2xl font-normal text-[#F7F4EF] leading-none tabular-nums"
          style={{ fontFamily: 'var(--font-editorial)' }}
        >
          {percentage.toFixed(0)}%
        </span>
        <span className="text-[10px] font-medium mt-1" style={{ color: ringColor }}>
          {status === 'safe'
            ? 'Safe'
            : status === 'warning'
            ? 'Close'
            : status === 'critical'
            ? 'Low'
            : 'No data'}
        </span>
      </div>
    </div>
  );
}

export function AttendanceView({
  config,
  subjectRows,
  slots,
  extraClasses,
  cancellations,
  baselines,
  canManageClassWide,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onSaveBaseline,
}: AttendanceViewProps) {
  const [simSubjectId, setSimSubjectId] = useState(subjectRows[0]?.subject.id || '');
  const [targetMode, setTargetMode] = useState<number | 'custom'>(config.thresholdPercent || 75);
  const [customTargetInput, setCustomTargetInput] = useState('82');
  const [editingBaselineId, setEditingBaselineId] = useState<string | null>(null);
  const [basePresentInput, setBasePresentInput] = useState('0');
  const [baseTotalInput, setBaseTotalInput] = useState('0');

  const subjectMap = useMemo(
    () => new Map(subjectRows.map((r) => [r.subject.id, r.subject])),
    [subjectRows]
  );

  // Precompute semester-wide projected totals per subject
  const projectedMap = useMemo(() => {
    const map = new Map<string, { totalPossible: number; remainingScheduled: number }>();
    for (const { subject } of subjectRows) {
      const baseTotal = baselines[subject.id]?.baseTotal ?? 0;
      map.set(
        subject.id,
        computeProjectedSemesterTotal(
          subject,
          slots,
          cancellations,
          config.startDate,
          config.endDate,
          extraClasses,
          baseTotal
        )
      );
    }
    return map;
  }, [subjectRows, slots, cancellations, config.startDate, config.endDate, extraClasses, baselines]);

  const targetPercent = useMemo(() => {
    if (targetMode === 'custom') {
      const parsed = Number(customTargetInput);
      return Number.isFinite(parsed) ? Math.min(95, Math.max(50, parsed)) : 75;
    }
    return targetMode;
  }, [targetMode, customTargetInput]);

  const simTarget =
    subjectRows.find((r) => r.subject.id === simSubjectId) || subjectRows[0];

  const simMetrics = useMemo(() => {
    if (!simTarget) return null;
    const proj = projectedMap.get(simTarget.subject.id) ?? {
      totalPossible: simTarget.stats.totalConducted,
      remainingScheduled: 0,
    };
    const current = calculateAttendanceMetrics(
      simTarget.stats.present,
      simTarget.stats.totalConducted,
      targetPercent
    );
    // Across the full semester, minimum classes needed to attend overall:
    const minRequiredInSem = Math.ceil((targetPercent / 100) * proj.totalPossible);
    const maxCanMissInSem = Math.max(0, proj.totalPossible - minRequiredInSem);
    const alreadyMissed = simTarget.stats.absent;
    const remainingSkipsInSem = Math.max(0, maxCanMissInSem - alreadyMissed);
    const needToAttendOfRemaining = Math.max(0, minRequiredInSem - simTarget.stats.present);
    const achievable = simTarget.stats.present + proj.remainingScheduled >= minRequiredInSem;

    return {
      current,
      proj,
      minRequiredInSem,
      remainingSkipsInSem,
      needToAttendOfRemaining,
      achievable,
    };
  }, [simTarget, projectedMap, targetPercent]);

  // Mass bunk / cancelled days list shown inside Attendance instead of Timetable
  const massBunkDays = useMemo(() => {
    return [...cancellations]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  }, [cancellations]);

  function handleExportCSV() {
    const csv = exportAttendanceCSV(subjectRows, config.thresholdPercent);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${config.semesterName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function startBaselineEdit(subjectId: string) {
    const existing = baselines[subjectId];
    setBasePresentInput(String(existing?.basePresent ?? 0));
    setBaseTotalInput(String(existing?.baseTotal ?? 0));
    setEditingBaselineId(subjectId);
  }

  function commitBaseline(subjectId: string) {
    const total = Math.max(0, Math.round(Number(baseTotalInput) || 0));
    const present = Math.max(0, Math.min(total, Math.round(Number(basePresentInput) || 0)));
    onSaveBaseline(subjectId, present, total);
    setEditingBaselineId(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-normal italic text-[#F7F4EF] tracking-tight leading-tight"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Attendance.
          </h1>
          <p className="text-xs sm:text-sm text-[#9398AC] mt-1">
            Conducted classes vs projected full-semester classes, with a button-based bunk planner.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F7F4EF] bg-white/[0.05] border border-white/[0.1] rounded-xl hover:bg-white/[0.08] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
          {canManageClassWide && (
            <button
              type="button"
              onClick={onAddSubject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#071312] bg-[#4CC9B8] rounded-xl hover:bg-[#5FD6C6] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Subject
            </button>
          )}
        </div>
      </div>

      {/* Circular Ring Grid for Every Subject */}
      <section aria-label="Subject attendance rings" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {subjectRows.map(({ subject, stats }) => {
          const proj = projectedMap.get(subject.id) ?? {
            totalPossible: stats.totalConducted,
            remainingScheduled: 0,
          };
          const isEditingBase = editingBaselineId === subject.id;
          const subjectBunks = cancellations.filter(
            (c) =>
              c.scope === 'day' ||
              (c.scope === 'subject' && c.subjectId === subject.id) ||
              (c.scope === 'slot' && c.subjectId === subject.id)
          );

          return (
            <article
              key={subject.id}
              className="glass-panel rounded-3xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center gap-4">
                <CircularRing percentage={stats.percentage} status={stats.status} size={108} />
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-base font-semibold text-[#F7F4EF] leading-snug">
                    {subject.name}
                  </h2>
                  <p className="text-xs text-[#CFD2DF] font-mono tabular-nums">
                    {stats.present} / {stats.totalConducted} conducted
                  </p>
                  <p className="text-[11px] text-[#9398AC] font-mono tabular-nums">
                    ~{proj.totalPossible} possible in sem
                  </p>
                  <p
                    className={`text-xs font-medium pt-0.5 ${
                      stats.classesNeeded > 0
                        ? 'text-[#F28298]'
                        : stats.safeToMiss > 0
                        ? 'text-[#4CC9B8]'
                        : 'text-[#F2A65A]'
                    }`}
                  >
                    {stats.status === 'no-classes'
                      ? 'Mark classes to calculate'
                      : stats.classesNeeded > 0
                      ? `Attend next ${stats.classesNeeded}`
                      : stats.safeToMiss > 0
                      ? `Can skip ${stats.safeToMiss} right now`
                      : `Right on ${config.thresholdPercent}%`}
                  </p>
                </div>
              </div>

              {/* Quiet inline notes for Medical Leave & Mass Bunk */}
              {(stats.medicalLeaveCount > 0 || subjectBunks.length > 0 || stats.extraClassCount > 0) && (
                <div className="text-[11px] text-[#9398AC] flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-2 border-t border-white/[0.06]">
                  {stats.extraClassCount > 0 && (
                    <span className="text-[#F2A65A]">+{stats.extraClassCount} extra class{stats.extraClassCount === 1 ? '' : 'es'}</span>
                  )}
                  {stats.medicalLeaveCount > 0 && (
                    <span className="text-[#76A9FA]">{stats.medicalLeaveCount} ML excused</span>
                  )}
                  {subjectBunks.length > 0 && (
                    <span className="text-[#F2A65A]">
                      Mass bunk: {subjectBunks.slice(0, 2).map((b) => formatFriendlyDate(b.date)).join(', ')}
                    </span>
                  )}
                </div>
              )}

              {/* Actions / Baseline Offset */}
              <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                {isEditingBase ? (
                  <div className="flex items-center gap-1.5 flex-wrap w-full">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      aria-label="Baseline attended"
                      value={basePresentInput}
                      onChange={(e) => setBasePresentInput(e.target.value)}
                      className="w-14 px-2 py-1 text-xs font-mono border border-white/[0.1] bg-[#0B0D16] text-[#F7F4EF] rounded-lg"
                      placeholder="P"
                    />
                    <span className="text-xs text-[#8B90A3]">/</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      aria-label="Baseline total"
                      value={baseTotalInput}
                      onChange={(e) => setBaseTotalInput(e.target.value)}
                      className="w-14 px-2 py-1 text-xs font-mono border border-white/[0.1] bg-[#0B0D16] text-[#F7F4EF] rounded-lg"
                      placeholder="T"
                    />
                    <button
                      type="button"
                      onClick={() => commitBaseline(subject.id)}
                      className="px-2.5 py-1 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-lg cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBaselineId(null)}
                      className="px-2 py-1 text-xs text-[#9398AC] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => startBaselineEdit(subject.id)}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#CFD2DF] bg-white/[0.04] border border-white/[0.08] rounded-lg hover:bg-white/[0.08] cursor-pointer"
                    >
                      Edit Prior Count
                    </button>
                    {canManageClassWide && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditSubject(subject)}
                          aria-label={`Edit ${subject.name}`}
                          className="p-1.5 text-[#9398AC] hover:text-[#F7F4EF] rounded-lg hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSubject(subject.id)}
                          aria-label={`Delete ${subject.name}`}
                          className="p-1.5 text-[#9398AC] hover:text-[#F87171] rounded-lg hover:bg-[#F87171]/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Button-Based What-If Bunk Simulator (NO dropdowns, full subject names, 75/80/85/90 + Custom) */}
      {simTarget && simMetrics && (
        <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#F7F4EF] inline-flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#4CC9B8]" aria-hidden="true" />
              What-If Bunk Simulator
            </h2>
            <p className="text-xs text-[#9398AC] mt-1">
              Tap a subject and pick the attendance percentage you want to maintain.
            </p>
          </div>

          {/* Step 1: Which class to choose */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#CFD2DF]">
              1. Which class to choose?
            </span>
            <div className="flex flex-wrap gap-2">
              {subjectRows.map(({ subject, stats }) => {
                const active = simTarget.subject.id === subject.id;
                return (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => setSimSubjectId(subject.id)}
                    className={`px-3.5 py-2 text-xs rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/60 text-[#F7F4EF] font-semibold'
                        : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#CFD2DF] hover:border-white/[0.25]'
                    }`}
                  >
                    {subject.name}{' '}
                    <span className="font-mono text-[11px] opacity-75 ml-1">
                      {stats.percentage.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Target Attendance % */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#CFD2DF]">
              2. Attendance you want to maintain
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {TARGET_PRESETS.map((pct) => {
                const active = targetMode === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetMode(pct)}
                    className={`px-4 py-2 text-xs font-mono font-semibold rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F2A65A] border-[#F2A65A] text-[#17110A]'
                        : 'bg-[#0B0D16]/75 border-white/[0.1] text-[#CFD2DF] hover:border-[#F2A65A]/50'
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setTargetMode('custom')}
                className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                  targetMode === 'custom'
                    ? 'bg-[#A892F2]/25 border-[#A892F2]/60 text-[#F7F4EF]'
                    : 'bg-[#0B0D16]/75 border-white/[0.1] text-[#CFD2DF] hover:border-[#A892F2]/50'
                }`}
              >
                Custom
              </button>
              {targetMode === 'custom' && (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    min={50}
                    max={95}
                    aria-label="Custom target attendance percentage"
                    value={customTargetInput}
                    onChange={(e) => setCustomTargetInput(e.target.value)}
                    className="w-16 px-2.5 py-1.5 text-xs font-mono border border-[#A892F2]/50 rounded-xl bg-[#0B0D16] text-[#F7F4EF] text-center"
                  />
                  <span className="text-xs text-[#9398AC]">%</span>
                </div>
              )}
            </div>
          </div>

          {/* Instant Answer */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-white/[0.08]">
            <div className="rounded-2xl bg-[#0B0D16]/65 border border-white/[0.08] p-4">
              <p className="text-xs text-[#9398AC]">Right now (if you skip consecutive classes)</p>
              <p
                className={`text-3xl font-normal mt-1 tabular-nums ${
                  simMetrics.current.safeToMiss > 0 ? 'text-[#4CC9B8]' : 'text-[#F28298]'
                }`}
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {simMetrics.current.safeToMiss > 0
                  ? `Skip ${simMetrics.current.safeToMiss} class${simMetrics.current.safeToMiss === 1 ? '' : 'es'}`
                  : `Attend next ${simMetrics.current.classesNeeded}`}
              </p>
              <p className="text-[11px] text-[#9398AC] mt-1">
                Currently {simTarget.stats.present} / {simTarget.stats.totalConducted} ({simTarget.stats.percentage.toFixed(1)}%) against {targetPercent}%.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0B0D16]/65 border border-white/[0.08] p-4">
              <p className="text-xs text-[#9398AC]">
                Across full semester (~{simMetrics.proj.totalPossible} possible classes)
              </p>
              <p
                className={`text-3xl font-normal mt-1 tabular-nums ${
                  simMetrics.achievable ? 'text-[#F2A65A]' : 'text-[#F28298]'
                }`}
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {simMetrics.achievable
                  ? `Skip up to ${simMetrics.remainingSkipsInSem} left`
                  : 'Target unreachable'}
              </p>
              <p className="text-[11px] text-[#9398AC] mt-1">
                {simMetrics.achievable
                  ? `Need ${simMetrics.needToAttendOfRemaining} of ${simMetrics.proj.remainingScheduled} remaining classes to finish at ${targetPercent}%.`
                  : `Even attending all ${simMetrics.proj.remainingScheduled} remaining classes falls short of ${targetPercent}%.`}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Mass Bunk Dates (inline in Attendance instead of a separate Timetable log) */}
      {massBunkDays.length > 0 && (
        <section className="glass-panel rounded-3xl p-5 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#F2A65A] inline-flex items-center gap-1.5">
            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
            Mass Bunk &amp; Cancelled Days Recorded
          </h2>
          <div className="flex flex-wrap gap-2">
            {massBunkDays.map((ev) => {
              const label =
                ev.scope === 'day'
                  ? 'Full Day'
                  : subjectMap.get(ev.subjectId)?.name ?? 'Class';
              return (
                <span
                  key={ev.id}
                  className="text-xs text-[#CFD2DF] bg-[#0B0D16]/65 border border-white/[0.08] rounded-xl px-3 py-1.5"
                >
                  <span className="font-mono text-[#F2A65A] mr-1.5">
                    {formatFriendlyDate(ev.date)}
                  </span>
                  {label} — {ev.reason}
                </span>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
