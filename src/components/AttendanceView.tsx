import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, CheckCheck, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStats,
  AttendanceStatus,
  CancellationEvent,
  ClassConfig,
  ExtraClassSession,
  ScheduleSlot,
  SessionType,
  Subject,
  SubjectBaseline,
} from '../types/domain';
import {
  calculateAttendanceMetrics,
  computeProjectedSemesterTotal,
  findMatchingCancellation,
  formatDateISO,
  getScheduleDayOfWeek,
  isLabSubject,
  parseDateISO,
} from '../utils/attendanceMath';
import { formatFriendlyDate } from '../utils/friendlyFormat';

interface AttendanceViewProps {
  config: ClassConfig;
  subjectRows: Array<{ subject: Subject; stats: AttendanceStats }>;
  records?: AttendanceRecord[];
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  baselines: Record<string, SubjectBaseline>;
  canManageClassWide: boolean;
  onAddSubject: () => void;
  onEditSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
  onMarkAttendance?: (
    date: string,
    slotId: string,
    subjectId: string,
    status: AttendanceStatus | null
  ) => void;
  onMarkAttendanceBatch?: (
    items: Array<{
      date: string;
      slotId: string;
      subjectId: string;
      status: AttendanceStatus;
    }>,
    toastLabel?: string
  ) => Promise<void> | void;
  onLoadDefaultLabs?: () => Promise<void> | void;
}

interface SemesterClassBox {
  key: string;
  date: string;
  slotId: string;
  startTime: string;
  sessionType: SessionType;
  isExtra: boolean;
  cancelledReason: string | null;
  status: AttendanceStatus | null;
}

function getNextAttendanceStatus(current: AttendanceStatus | null): AttendanceStatus | null {
  if (current === null) return 'present';
  if (current === 'present') return 'absent';
  return null;
}

type TargetSelection = 'normal' | 75 | 80 | 85 | 90 | 'custom';

const PRESET_TARGETS = [75, 80, 85, 90] as const;
const PREF_MODE_KEY = 'sarthi_pref_attendance_mode';
const PREF_CUSTOM_KEY = 'sarthi_pref_attendance_custom';

function readStoredMode(): TargetSelection {
  try {
    const raw = window.localStorage.getItem(PREF_MODE_KEY);
    if (raw === 'normal' || raw === 'custom') return raw;
    if (raw === '75' || raw === '80' || raw === '85' || raw === '90') {
      return Number(raw) as TargetSelection;
    }
  } catch {
    // ignore storage errors
  }
  return 'normal';
}

function readStoredCustom(): string {
  try {
    const raw = window.localStorage.getItem(PREF_CUSTOM_KEY);
    if (raw && raw.trim()) return raw;
  } catch {
    // ignore storage errors
  }
  return '82';
}

function CircularRing({
  percentage,
  status,
  size = 86,
}: {
  percentage: number;
  status: AttendanceStats['status'];
  size?: number;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, percentage));
  const dashOffset = c * (1 - clamped / 100);

  const ringColor =
    status === 'critical'
      ? '#ef6b7e'
      : status === 'warning'
      ? 'var(--sun)'
      : status === 'no-classes'
      ? 'var(--mute)'
      : 'var(--accent-teal)';

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--rb)"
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
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">
        <span
          className="text-[24px] font-bold leading-none tabular-nums"
          style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
        >
          {percentage.toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

export function AttendanceView({
  config,
  subjectRows,
  records = [],
  slots,
  extraClasses,
  cancellations,
  baselines,
  canManageClassWide,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onMarkAttendance,
  onMarkAttendanceBatch,
  onLoadDefaultLabs,
}: AttendanceViewProps) {
  const [targetSelection, setTargetSelection] = useState<TargetSelection>(readStoredMode);
  const [customTargetInput, setCustomTargetInput] = useState<string>(readStoredCustom);
  const [subjectFilter, setSubjectFilter] = useState<'all' | 'classes' | 'labs'>('all');
  const [hoveredBoxKey, setHoveredBoxKey] = useState<string | null>(null);
  const todayStr = useMemo(() => formatDateISO(new Date()), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREF_MODE_KEY, String(targetSelection));
    } catch {
      // ignore storage errors
    }
  }, [targetSelection]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREF_CUSTOM_KEY, customTargetInput);
    } catch {
      // ignore storage errors
    }
  }, [customTargetInput]);

  const normalPercent = config.thresholdPercent || 75;

  const targetPercent = useMemo(() => {
    if (targetSelection === 'normal') return normalPercent;
    if (targetSelection === 'custom') {
      const parsed = Number(customTargetInput);
      return Number.isFinite(parsed) ? Math.min(100, Math.max(1, parsed)) : normalPercent;
    }
    return targetSelection;
  }, [targetSelection, customTargetInput, normalPercent]);

  const enrichedRows = useMemo(() => {
    return subjectRows.map(({ subject, stats }) => {
      const baseTotal = baselines[subject.id]?.baseTotal ?? 0;
      const proj = computeProjectedSemesterTotal(
        subject,
        slots,
        cancellations,
        config.startDate,
        config.endDate,
        extraClasses,
        baseTotal,
        stats.totalConducted
      );
      const targetMetrics = calculateAttendanceMetrics(
        stats.present,
        stats.totalConducted,
        targetPercent
      );

      const minRequiredInSem = Math.ceil((targetPercent / 100) * proj.totalPossible - 1e-9);
      const maxCanMissInSem = Math.max(0, proj.totalPossible - minRequiredInSem);
      const remainingSkipsInSem = Math.max(0, maxCanMissInSem - stats.absent);
      const needToAttendOfRemaining = Math.max(0, minRequiredInSem - stats.present);
      const achievable = stats.present + proj.remainingScheduled >= minRequiredInSem;

      return {
        subject,
        stats,
        isLab: isLabSubject(subject, slots),
        targetMetrics,
        proj,
        minRequiredInSem,
        maxCanMissInSem,
        remainingSkipsInSem,
        needToAttendOfRemaining,
        achievable,
      };
    });
  }, [
    subjectRows,
    baselines,
    slots,
    cancellations,
    config.startDate,
    config.endDate,
    extraClasses,
    targetPercent,
  ]);

  const subjectSessionsMap = useMemo(() => {
    const map = new Map<string, SemesterClassBox[]>();
    const recordByKey = new Map<string, AttendanceStatus>();
    for (const r of records) {
      recordByKey.set(`${r.date}_${r.slotId}`, r.status);
    }

    const startStr = config.startDate;
    const endStr = config.endDate;
    const hasValidRange = Boolean(startStr && endStr && startStr <= endStr);

    const start = hasValidRange ? parseDateISO(startStr) : null;
    const end = hasValidRange ? parseDateISO(endStr) : null;

    for (const { subject } of subjectRows) {
      const items: SemesterClassBox[] = [];
      const subjectSlots = slots.filter((s) => s.subjectId === subject.id);

      if (start && end) {
        const cursor = new Date(start.getTime());
        let steps = 0;
        while (cursor <= end && steps < 240) {
          steps += 1;
          const dow = cursor.getDay();
          if (dow >= 1 && dow <= 6) {
            const dateStr = formatDateISO(cursor);
            for (const slot of subjectSlots) {
              if (slot.dayOfWeek !== dow) continue;
              const cancellation = findMatchingCancellation(cancellations, dateStr, slot);
              items.push({
                key: `${dateStr}_${slot.id}`,
                date: dateStr,
                slotId: slot.id,
                startTime: slot.startTime,
                sessionType: slot.sessionType,
                isExtra: false,
                cancelledReason: cancellation?.reason ?? null,
                status: recordByKey.get(`${dateStr}_${slot.id}`) ?? null,
              });
            }
          }
          cursor.setDate(cursor.getDate() + 1);
        }
      }

      const subjectExtras = extraClasses.filter(
        (ex) =>
          ex.subjectId === subject.id &&
          hasValidRange &&
          ex.date >= startStr &&
          ex.date <= endStr
      );
      for (const ex of subjectExtras) {
        const syntheticSlot: ScheduleSlot = {
          id: ex.id,
          dayOfWeek: getScheduleDayOfWeek(ex.date) || 1,
          startTime: ex.startTime,
          endTime: ex.endTime,
          subjectId: ex.subjectId,
          room: ex.room,
          sessionType: ex.sessionType,
          createdBy: ex.createdBy,
        };
        const cancellation = findMatchingCancellation(cancellations, ex.date, syntheticSlot);
        items.push({
          key: `${ex.date}_${ex.id}`,
          date: ex.date,
          slotId: ex.id,
          startTime: ex.startTime,
          sessionType: ex.sessionType,
          isExtra: true,
          cancelledReason: cancellation?.reason ?? null,
          status: recordByKey.get(`${ex.date}_${ex.id}`) ?? null,
        });
      }

      items.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
      map.set(subject.id, items);
    }

    return map;
  }, [subjectRows, slots, extraClasses, cancellations, records, config.startDate, config.endDate]);

  const classRows = useMemo(() => enrichedRows.filter((r) => !r.isLab), [enrichedRows]);
  const labRows = useMemo(() => enrichedRows.filter((r) => r.isLab), [enrichedRows]);

  const { pairedGroups, standaloneLabs } = useMemo(() => {
    const usedLabIds = new Set<string>();
    const groups = classRows.map((classRow) => {
      const baseCode = classRow.subject.code.replace(/P$/i, '').toLowerCase();
      const baseId = classRow.subject.id.replace(/-lab$/i, '').toLowerCase();
      const baseName = classRow.subject.name.toLowerCase().trim();
      const matched = labRows.find((lr) => {
        if (usedLabIds.has(lr.subject.id)) return false;
        const lCode = lr.subject.code.replace(/P$/i, '').toLowerCase();
        const lId = lr.subject.id.replace(/-lab$/i, '').toLowerCase();
        const lName = lr.subject.name.toLowerCase().replace(/\blab\b/gi, '').trim();
        return (
          (baseCode && lCode === baseCode) ||
          (baseId && lId === baseId) ||
          (baseName && lName === baseName)
        );
      });
      if (matched) usedLabIds.add(matched.subject.id);
      return { classRow, labRow: matched ?? null };
    });
    const standalone = labRows.filter((lr) => !usedLabIds.has(lr.subject.id));
    return { pairedGroups: groups, standaloneLabs: standalone };
  }, [classRows, labRows]);

  const showPairedSections = subjectFilter === 'all' && classRows.length > 0;
  const visibleRows =
    subjectFilter === 'classes' ? classRows : subjectFilter === 'labs' ? labRows : enrichedRows;

  const getBoxInlineStyle = (box: SemesterClassBox, isToday: boolean) => {
    if (box.cancelledReason) {
      return {
        borderStyle: 'dashed',
        borderColor: 'var(--line)',
        background: 'transparent',
        opacity: 0.4,
      };
    }
    if (box.status === 'present') {
      return {
        background: 'rgba(34, 197, 94, 0.18)',
        borderColor: 'rgba(74, 222, 128, 0.55)',
        color: '#4ADE80',
      };
    }
    if (box.status === 'absent') {
      return {
        background: 'rgba(239, 107, 126, 0.18)',
        borderColor: 'rgba(239, 107, 126, 0.55)',
        color: '#ef6b7e',
      };
    }
    if (box.status === 'medical') {
      return {
        background: 'rgba(87, 201, 186, 0.18)',
        borderColor: 'var(--accent-teal)',
        color: 'var(--accent-teal)',
      };
    }
    if (isToday) {
      return {
        background: 'color-mix(in srgb, var(--sun) 16%, transparent)',
        borderColor: 'var(--sun)',
        color: 'var(--sun)',
      };
    }
    return {
      background: 'var(--well)',
      borderColor: 'var(--line)',
      color: 'var(--mute)',
      opacity: box.date > todayStr ? 0.5 : 0.9,
    };
  };

  // Compact single-line Lab Attendance strip rendered directly beneath its theory class
  const renderLabLine = (labRow: (typeof enrichedRows)[number]) => {
    const { subject, stats, targetMetrics, remainingSkipsInSem, achievable } = labRow;
    const sessionBoxes = subjectSessionsMap.get(subject.id) ?? [];
    const pctColor =
      targetMetrics.status === 'critical'
        ? '#ef6b7e'
        : targetMetrics.status === 'warning'
        ? 'var(--sun)'
        : targetMetrics.status === 'no-classes'
        ? 'var(--mute)'
        : 'var(--accent-teal)';

    return (
      <div
        key={subject.id}
        className="f-well flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-3.5 py-2.5 rounded-2xl"
      >
        <div className="flex items-center gap-2.5 sm:w-[295px] xl:w-[315px] shrink-0 min-w-0">
          <span
            className="text-[13px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-lg shrink-0"
            style={{ background: 'var(--card)', color: pctColor, border: '1px solid var(--line)' }}
          >
            {targetMetrics.percentage.toFixed(0)}%
          </span>
          <span
            className="text-[13px] font-semibold truncate"
            style={{ color: 'var(--ink)' }}
            title={subject.name}
          >
            {subject.name}
          </span>
          <span
            className="text-[11px] font-mono shrink-0 tabular-nums"
            style={{ color: 'var(--mute)' }}
          >
            {stats.present}/{stats.totalConducted}
          </span>
          <span
            className="hidden md:inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
            style={
              !achievable
                ? { background: 'rgba(239, 107, 126, 0.16)', color: '#ef6b7e' }
                : remainingSkipsInSem > 0
                ? { background: 'color-mix(in srgb, var(--accent-teal) 15%, transparent)', color: 'var(--accent-teal)' }
                : { background: 'color-mix(in srgb, var(--sun) 16%, transparent)', color: 'var(--sun)' }
            }
          >
            {!achievable ? 'Low' : remainingSkipsInSem > 0 ? `+${remainingSkipsInSem} bunk` : '0 left'}
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto sm:flex-1 min-w-0 py-0.5">
          {sessionBoxes.length === 0 ? (
            <span className="text-[11px]" style={{ color: 'var(--mute)' }}>
              No lab scheduled
            </span>
          ) : (
            sessionBoxes.map((box) => {
              const dateLabel = formatFriendlyDate(box.date);
              const isToday = box.date === todayStr;
              const isFuture = box.date > todayStr;
              const nextStatus = getNextAttendanceStatus(box.status);
              const canEdit = Boolean(onMarkAttendance) && !isFuture && !box.cancelledReason;

              return (
                <button
                  key={box.key}
                  type="button"
                  disabled={!canEdit}
                  title={`${subject.name} · ${dateLabel}${box.cancelledReason ? ` (${box.cancelledReason})` : ''}`}
                  onClick={() => canEdit && onMarkAttendance?.(box.date, box.slotId, subject.id, nextStatus)}
                  aria-label={`${subject.name} on ${dateLabel}`}
                  className={`w-[22px] h-[22px] rounded-[6px] border shrink-0 flex items-center justify-center transition-colors ${
                    canEdit ? 'cursor-pointer hover:brightness-125' : 'cursor-not-allowed'
                  }`}
                  style={getBoxInlineStyle(box, isToday)}
                >
                  {box.status === 'present' && <Check className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />}
                  {box.status === 'absent' && <X className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />}
                  {box.status === 'medical' && <span className="text-[9px] font-bold leading-none">M</span>}
                </button>
              );
            })
          )}
        </div>
        {canManageClassWide && (
          <div className="flex items-center gap-1 shrink-0 sm:ml-auto">
            <button
              type="button"
              onClick={() => onEditSubject(subject)}
              aria-label={`Edit ${subject.name}`}
              className="f-ic !w-7 !h-7"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteSubject(subject.id)}
              aria-label={`Delete ${subject.name}`}
              className="f-ic !w-7 !h-7"
              style={{ color: '#ef6b7e' }}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderSubjectCard = ({
    subject,
    stats,
    isLab,
    targetMetrics,
    proj,
    remainingSkipsInSem,
    achievable,
  }: (typeof enrichedRows)[number]) => {
    const sessionBoxes = subjectSessionsMap.get(subject.id) ?? [];
    const activeBoxes = sessionBoxes.filter((b) => !b.cancelledReason);
    const markedBoxCount = activeBoxes.filter((b) => b.status !== null).length;
    const unitSingular = isLab ? 'lab' : 'class';
    const unitPlural = isLab ? 'labs' : 'classes';

    return (
      <article
        key={subject.id}
        className="f-card !p-4 flex flex-col lg:flex-row gap-3.5 lg:gap-4"
      >
        {/* Left: Ring, Name & Compact Can Bunk Badge */}
        <div className="lg:w-[295px] xl:w-[315px] shrink-0 flex items-center gap-3.5">
          <CircularRing
            percentage={targetMetrics.percentage}
            status={targetMetrics.status}
            size={86}
          />
          <div className="min-w-0 flex-1 flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-1.5">
              <div className="min-w-0 flex items-center gap-1.5">
                <h2
                  className="text-[14.5px] font-bold leading-snug truncate"
                  style={{ color: 'var(--ink)' }}
                  title={subject.name}
                >
                  {subject.name}
                </h2>
                {isLab && (
                  <span
                    className="shrink-0 text-[9.5px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md"
                    style={{
                      background: 'color-mix(in srgb, var(--accent-teal) 14%, transparent)',
                      color: 'var(--accent-teal)',
                      border: '1px solid color-mix(in srgb, var(--accent-teal) 30%, transparent)',
                    }}
                  >
                    Lab
                  </span>
                )}
              </div>
              {canManageClassWide && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditSubject(subject)}
                    aria-label={`Edit ${subject.name}`}
                    className="f-ic !w-7 !h-7"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSubject(subject.id)}
                    aria-label={`Delete ${subject.name}`}
                    className="f-ic !w-7 !h-7"
                    style={{ color: '#ef6b7e' }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <p className="text-[11.5px] font-mono tabular-nums" style={{ color: 'var(--mute)' }}>
              {stats.present} / {stats.totalConducted} conducted
            </p>

            {/* Can Bunk Box */}
            <div
              className="w-full flex flex-col justify-center gap-0.5 rounded-xl border px-3 py-1.5 leading-tight"
              style={
                !achievable
                  ? {
                      background: 'rgba(239, 107, 126, 0.1)',
                      borderColor: 'rgba(239, 107, 126, 0.3)',
                      color: '#ef6b7e',
                    }
                  : remainingSkipsInSem > 0
                  ? {
                      background: 'color-mix(in srgb, var(--accent-teal) 10%, transparent)',
                      borderColor: 'color-mix(in srgb, var(--accent-teal) 30%, transparent)',
                      color: 'var(--accent-teal)',
                    }
                  : {
                      background: 'color-mix(in srgb, var(--sun) 10%, transparent)',
                      borderColor: 'color-mix(in srgb, var(--sun) 30%, transparent)',
                      color: 'var(--sun)',
                    }
              }
            >
              <span className="text-[10.5px] font-mono tabular-nums opacity-80">
                ~{proj.totalPossible} total {unitPlural}
              </span>
              <span className="text-[12px] font-semibold">
                {!achievable
                  ? 'Target unreachable'
                  : remainingSkipsInSem > 0
                  ? `Can bunk ${remainingSkipsInSem} ${
                      remainingSkipsInSem === 1 ? unitSingular : unitPlural
                    }`
                  : 'No bunks left'}
              </span>
            </div>
          </div>
        </div>

        {/* Right (Sideways): Clickable Semester Class Boxes */}
        <div
          className="flex-1 min-w-0 border-t pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-4 flex flex-col gap-2.5"
          style={{ borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--mute)' }}>
                {markedBoxCount}/{activeBoxes.length} marked
              </span>
              {(onMarkAttendanceBatch || onMarkAttendance) && (() => {
                const unmarkedPast = sessionBoxes.filter(
                  (b) => !b.cancelledReason && b.date <= todayStr && b.status === null
                );
                if (unmarkedPast.length === 0) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const batchItems = unmarkedPast.map((b) => ({
                        date: b.date,
                        slotId: b.slotId,
                        subjectId: subject.id,
                        status: 'present' as const,
                      }));
                      if (onMarkAttendanceBatch) {
                        void onMarkAttendanceBatch(
                          batchItems,
                          `Marked ${unmarkedPast.length} ${subject.name} ${unmarkedPast.length === 1 ? unitSingular : unitPlural} present.`
                        );
                      } else {
                        for (const item of batchItems) {
                          onMarkAttendance?.(item.date, item.slotId, item.subjectId, 'present');
                        }
                      }
                    }}
                    className="f-btn !min-h-[28px] !px-2.5 text-[11px] whitespace-nowrap"
                    style={{
                      background: 'color-mix(in srgb, var(--accent-teal) 14%, transparent)',
                      color: 'var(--accent-teal)',
                      borderColor: 'color-mix(in srgb, var(--accent-teal) 32%, transparent)',
                    }}
                  >
                    <CheckCheck className="w-3 h-3" aria-hidden="true" />
                    All present ({unmarkedPast.length})
                  </button>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[10.5px]" style={{ color: 'var(--mute)' }}>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className="w-3.5 h-3.5 rounded-[4px] border inline-flex items-center justify-center"
                  style={{
                    background: 'rgba(34, 197, 94, 0.18)',
                    borderColor: 'rgba(74, 222, 128, 0.55)',
                    color: '#4ADE80',
                  }}
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                </span>
                Attended
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className="w-3.5 h-3.5 rounded-[4px] border inline-flex items-center justify-center"
                  style={{
                    background: 'rgba(239, 107, 126, 0.18)',
                    borderColor: 'rgba(239, 107, 126, 0.5)',
                    color: '#ef6b7e',
                  }}
                >
                  <X className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                </span>
                Missed
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className="w-3.5 h-3.5 rounded-[4px] border inline-block"
                  style={{ background: 'var(--well)', borderColor: 'var(--line)' }}
                />
                Upcoming
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap" style={{ color: 'var(--sun)' }}>
                <span
                  className="w-3.5 h-3.5 rounded-[4px] border-2 inline-block"
                  style={{
                    background: 'color-mix(in srgb, var(--sun) 16%, transparent)',
                    borderColor: 'var(--sun)',
                  }}
                />
                Today
              </span>
            </div>
          </div>

          {sessionBoxes.length === 0 ? (
            <p className="text-[11.5px] py-3" style={{ color: 'var(--mute)' }}>
              No scheduled {unitPlural} found in this semester range.
            </p>
          ) : (
            <div
              className="flex flex-wrap gap-1.5 content-start pt-1.5"
              role="group"
              aria-label={`${subject.name} attendance boxes`}
            >
              {sessionBoxes.map((box) => {
                const dateLabel = formatFriendlyDate(box.date);
                const isToday = box.date === todayStr;
                const isFuture = box.date > todayStr;
                const boxId = `${subject.id}_${box.key}`;
                const isHovered = hoveredBoxKey === boxId;

                const todayHighlight = isToday
                  ? 'ring-2 ring-[var(--sun)] ring-offset-1 ring-offset-[var(--card)]'
                  : '';

                const dateTooltip = isHovered ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold whitespace-nowrap leading-tight shadow-lg z-50"
                    style={{ background: 'var(--ink)', color: 'var(--bg)' }}
                  >
                    {isToday ? `Today · ${dateLabel}` : dateLabel}
                  </span>
                ) : null;

                if (box.cancelledReason) {
                  return (
                    <span
                      key={box.key}
                      onMouseEnter={() => setHoveredBoxKey(boxId)}
                      onMouseLeave={() => setHoveredBoxKey((cur) => (cur === boxId ? null : cur))}
                      className={`relative inline-flex shrink-0 transition-transform duration-150 ease-out ${
                        isHovered ? 'scale-[1.32] z-40' : 'z-0'
                      }`}
                    >
                      <button
                        type="button"
                        disabled
                        aria-label={`${subject.name} on ${dateLabel}, cancelled`}
                        className={`w-[26px] h-[26px] rounded-[7px] border cursor-not-allowed flex items-center justify-center shrink-0 ${todayHighlight}`}
                        style={getBoxInlineStyle(box, isToday)}
                      />
                      {dateTooltip}
                    </span>
                  );
                }

                const nextStatus = getNextAttendanceStatus(box.status);
                const statusLabel =
                  box.status === 'present'
                    ? 'Attended'
                    : box.status === 'absent'
                    ? 'Missed'
                    : box.status === 'medical'
                    ? 'Medical Leave'
                    : isFuture
                    ? 'Upcoming'
                    : 'Unmarked';
                const nextActionLabel = isFuture
                  ? 'Locked until class day'
                  : nextStatus === 'present'
                  ? 'Click to mark attended'
                  : nextStatus === 'absent'
                  ? 'Click to mark missed'
                  : 'Click to clear';

                const canEditThisBox = Boolean(onMarkAttendance) && !isFuture;

                return (
                  <span
                    key={box.key}
                    onMouseEnter={() => setHoveredBoxKey(boxId)}
                    onMouseLeave={() => setHoveredBoxKey((cur) => (cur === boxId ? null : cur))}
                    className={`relative inline-flex shrink-0 transition-transform duration-150 ease-out ${
                      isHovered ? 'scale-[1.32] z-40' : 'z-0'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canEditThisBox}
                      onFocus={() => setHoveredBoxKey(boxId)}
                      onBlur={() => setHoveredBoxKey((cur) => (cur === boxId ? null : cur))}
                      onClick={() => {
                        if (!canEditThisBox) return;
                        onMarkAttendance?.(box.date, box.slotId, subject.id, nextStatus);
                      }}
                      aria-label={`${subject.name} on ${dateLabel}, ${statusLabel}. ${nextActionLabel}.`}
                      className={`w-[26px] h-[26px] rounded-[7px] border transition-colors flex items-center justify-center shrink-0 ${todayHighlight} ${
                        canEditThisBox
                          ? 'cursor-pointer hover:brightness-125'
                          : 'cursor-not-allowed'
                      }`}
                      style={getBoxInlineStyle(box, isToday)}
                    >
                      {box.status === 'present' && (
                        <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                      )}
                      {box.status === 'absent' && (
                        <X className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                      )}
                      {box.status === 'medical' && (
                        <span className="text-[10px] font-bold leading-none">M</span>
                      )}
                    </button>
                    {dateTooltip}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-3 lg:space-y-0 lg:h-full lg:min-h-0 lg:flex lg:flex-col lg:gap-3">
      {/* Topmost: Preferred Attendance Heading + Sideways Toggle */}
      <section
        aria-label="Preferred attendance target"
        className="f-card !px-4 !py-3 sm:!px-5 sm:!py-3.5 shrink-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <span
            className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--sun) 15%, transparent)',
              borderColor: 'color-mix(in srgb, var(--sun) 35%, transparent)',
            }}
          >
            <Target className="w-4 h-4" style={{ color: 'var(--sun)' }} aria-hidden="true" />
          </span>
          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight leading-tight min-w-0"
            style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
          >
            Target attendance
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
          {PRESET_TARGETS.map((pct) => {
            const active = targetSelection === pct;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => setTargetSelection(pct)}
                className="f-btn !min-h-[34px] !px-3 text-xs font-mono font-semibold"
                style={
                  active
                    ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                    : undefined
                }
              >
                {pct}%
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setTargetSelection('custom')}
            className="f-btn !min-h-[34px] !px-3 text-xs"
            style={
              targetSelection === 'custom'
                ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                : undefined
            }
          >
            Custom
          </button>

          {targetSelection === 'custom' && (
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={100}
                aria-label="Custom preferred attendance percentage"
                value={customTargetInput}
                onChange={(e) => setCustomTargetInput(e.target.value)}
                className="f-input !w-16 !min-h-[34px] !py-1 !px-2 text-xs font-mono text-center"
              />
              <span className="text-xs" style={{ color: 'var(--mute)' }}>%</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setTargetSelection('normal')}
            className="f-btn !min-h-[34px] !px-3 text-xs"
            style={
              targetSelection === 'normal'
                ? {
                    background: 'color-mix(in srgb, var(--accent-teal) 18%, transparent)',
                    color: 'var(--accent-teal)',
                    borderColor: 'color-mix(in srgb, var(--accent-teal) 45%, transparent)',
                  }
                : undefined
            }
          >
            Default ({normalPercent}%)
          </button>

          {canManageClassWide && (
            <button
              type="button"
              onClick={onAddSubject}
              className="f-btn f-btn-hot !min-h-[34px] !px-3.5 text-xs whitespace-nowrap lg:ml-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Subject
            </button>
          )}
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 px-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="f-seg" role="group" aria-label="Filter classes and labs">
            <button
              type="button"
              aria-pressed={subjectFilter === 'all'}
              onClick={() => setSubjectFilter('all')}
            >
              All ({enrichedRows.length})
            </button>
            <button
              type="button"
              aria-pressed={subjectFilter === 'classes'}
              onClick={() => setSubjectFilter('classes')}
            >
              Classes ({classRows.length})
            </button>
            <button
              type="button"
              aria-pressed={subjectFilter === 'labs'}
              onClick={() => setSubjectFilter('labs')}
            >
              Labs ({labRows.length})
            </button>
          </div>

          {canManageClassWide && labRows.length === 0 && onLoadDefaultLabs && (
            <button
              type="button"
              onClick={() => void onLoadDefaultLabs()}
              className="f-btn !min-h-[34px] !px-3 text-xs whitespace-nowrap"
              style={{
                background: 'color-mix(in srgb, var(--accent-teal) 14%, transparent)',
                color: 'var(--accent-teal)',
                borderColor: 'color-mix(in srgb, var(--accent-teal) 35%, transparent)',
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Labs
            </button>
          )}

          {(onMarkAttendanceBatch || onMarkAttendance) && (() => {
            const targetRows =
              subjectFilter === 'classes'
                ? classRows
                : subjectFilter === 'labs'
                ? labRows
                : enrichedRows;
            const unmarkedItems: Array<{
              date: string;
              slotId: string;
              subjectId: string;
              status: AttendanceStatus;
            }> = [];
            for (const row of targetRows) {
              const boxes = subjectSessionsMap.get(row.subject.id) ?? [];
              for (const b of boxes) {
                if (!b.cancelledReason && b.date <= todayStr && b.status === null) {
                  unmarkedItems.push({
                    date: b.date,
                    slotId: b.slotId,
                    subjectId: row.subject.id,
                    status: 'present',
                  });
                }
              }
            }
            if (unmarkedItems.length === 0) return null;
            return (
              <button
                type="button"
                onClick={() => {
                  if (onMarkAttendanceBatch) {
                    void onMarkAttendanceBatch(
                      unmarkedItems,
                      `Marked ${unmarkedItems.length} session${unmarkedItems.length === 1 ? '' : 's'} present.`
                    );
                  } else {
                    for (const item of unmarkedItems) {
                      onMarkAttendance?.(item.date, item.slotId, item.subjectId, 'present');
                    }
                  }
                }}
                className="f-btn f-btn-hot !min-h-[34px] !px-3 text-xs whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Mark all present ({unmarkedItems.length})
              </button>
            );
          })()}
        </div>
        <p className="text-[11px] font-mono" style={{ color: 'var(--mute)' }}>
          Each lab sits in one line directly below its class.
        </p>
      </div>

      {/* Paired Subject + Lab Attendance Rows */}
      <section
        aria-label="Subject attendance and semester bunk allowance"
        className="flex flex-col gap-3 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1"
      >
        {enrichedRows.length === 0 ? (
          <p className="f-card p-8 text-center text-xs" style={{ color: 'var(--mute)' }}>
            No subjects added yet.
          </p>
        ) : showPairedSections ? (
          <>
            {pairedGroups.map(({ classRow, labRow }) => (
              <div key={classRow.subject.id} className="flex flex-col gap-1.5">
                {renderSubjectCard(classRow)}
                {labRow && renderLabLine(labRow)}
              </div>
            ))}

            {standaloneLabs.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-2">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h2
                    className="text-[16px] font-bold tracking-tight"
                    style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                  >
                    Other Labs
                  </h2>
                  <span className="text-[11px] font-mono" style={{ color: 'var(--mute)' }}>
                    {standaloneLabs.length} weekly labs
                  </span>
                </div>
                {standaloneLabs.map(renderLabLine)}
              </div>
            )}
          </>
        ) : subjectFilter === 'labs' ? (
          labRows.length === 0 ? (
            <div className="f-card p-8 text-center text-xs flex flex-col items-center gap-3" style={{ color: 'var(--mute)' }}>
              <p>No labs added yet.</p>
              {canManageClassWide && onLoadDefaultLabs && (
                <button
                  type="button"
                  onClick={() => void onLoadDefaultLabs()}
                  className="f-btn f-btn-hot !min-h-[34px] !px-4 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Standard Labs
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">{labRows.map(renderLabLine)}</div>
          )
        ) : (
          visibleRows.map(renderSubjectCard)
        )}
      </section>
    </div>
  );
}
