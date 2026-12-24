import { useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import {
  Ban,
  Lightbulb,
  MoreHorizontal,
  Palette,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { NavTab } from '../types/domain';
import { formatTimerSeconds } from '../utils/studentTools';
import { STUDY_SCENES, type StudySceneId } from './AmbientBackdrop';

export interface DockItemConfig {
  id: NavTab;
  label: string;
  icon: LucideIcon;
}

interface FloatingDockProps {
  items: DockItemConfig[];
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  pomoRunning: boolean;
  pomoSecondsLeft: number;
  unreadAnnCount: number;
  openAdminReqCount: number;
  // Mobile "More" sheet extras
  sceneId?: StudySceneId;
  onChangeScene?: (sceneId: StudySceneId) => void;
  canManageClassWide?: boolean;
  onOpenMassBunk?: () => void;
  onOpenFeatureRequest?: () => void;
}

interface DockIconButtonProps {
  item: DockItemConfig;
  mouseX: MotionValue<number>;
  active: boolean;
  badge: number;
  isFocusRunning: boolean;
  timerText: string;
  onSelect: () => void;
}

function DockIconButton({
  item,
  mouseX,
  active,
  badge,
  isFocusRunning,
  timerText,
  onSelect,
}: DockIconButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  // Gentle macOS-style spring magnification on pointer proximity (desktop)
  const widthSync = useTransform(distance, [-120, 0, 120], [44, 58, 44]);
  const liftSync = useTransform(distance, [-120, 0, 120], [0, -8, 0]);
  const width = useSpring(widthSync, { mass: 0.14, stiffness: 260, damping: 18 });
  const y = useSpring(liftSync, { mass: 0.14, stiffness: 260, damping: 18 });

  const Icon = item.icon;

  return (
    <div className="relative flex flex-col items-center shrink-0">
      <AnimatePresence>
        {hovered && (
          <motion.span
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.94 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none inline-flex items-center gap-1.5 absolute -top-9 px-2.5 py-1 rounded-xl bg-[#0D101B]/92 backdrop-blur-md border border-white/[0.12] text-[11px] font-medium text-[#F7F4EF] whitespace-nowrap shadow-xl"
          >
            {item.label}
            {isFocusRunning && (
              <span className="font-mono text-[#F2A65A] tabular-nums">{timerText}</span>
            )}
          </motion.span>
        )}
      </AnimatePresence>

      <motion.button
        ref={ref}
        type="button"
        onClick={onSelect}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label={
          isFocusRunning ? `${item.label} (${timerText})` : badge > 0 ? `${item.label} (${badge})` : item.label
        }
        aria-current={active ? 'page' : undefined}
        style={{ width, height: width, y }}
        whileTap={{ scale: 0.88 }}
        className={`relative flex items-center justify-center rounded-2xl border transition-colors cursor-pointer ${
          active
            ? 'bg-gradient-to-b from-[#F2A65A]/28 to-[#F2A65A]/12 border-[#F2A65A]/45 text-[#F2A65A] shadow-[0_8px_28px_-8px_rgba(242,166,90,0.45)]'
            : isFocusRunning
            ? 'bg-[#F2A65A]/15 border-[#F2A65A]/40 text-[#F2A65A]'
            : 'bg-white/[0.05] border-white/[0.08] text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.12] hover:border-white/[0.2]'
        }`}
      >
        {isFocusRunning && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl ring-2 ring-[#F2A65A]/45 animate-pulse pointer-events-none"
          />
        )}

        <Icon className="w-[20px] h-[20px]" aria-hidden="true" />

        {badge > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center tabular-nums shadow-md ${
              item.id === 'settings'
                ? 'bg-[#F2A65A] text-[#17110A]'
                : 'bg-[#4CC9B8] text-[#071312]'
            }`}
          >
            {badge}
          </span>
        )}
      </motion.button>

      <div className="h-1.5 mt-1 flex items-center justify-center">
        {active && (
          <motion.span
            layoutId="dock-active-dot"
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="w-1.5 h-1.5 rounded-full bg-[#F2A65A] shadow-[0_0_10px_rgba(242,166,90,0.9)]"
          />
        )}
      </div>
    </div>
  );
}

// Primary mobile tabs prioritize updates & attendance first
const MOBILE_PRIMARY_ORDER: NavTab[] = ['overview', 'attendance', 'announcements', 'documents'];
const MOBILE_SHORT_LABELS: Partial<Record<NavTab, string>> = {
  overview: 'Home',
  attendance: 'Attend',
  announcements: 'Feed',
  documents: 'Notes',
  study: 'Focus',
  calendar: 'Planner',
  schedule: 'Schedule',
  settings: 'Settings',
};

export function FloatingDock({
  items,
  activeTab,
  onSelect,
  pomoRunning,
  pomoSecondsLeft,
  unreadAnnCount,
  openAdminReqCount,
  sceneId = 'twilight',
  onChangeScene,
  canManageClassWide = false,
  onOpenMassBunk,
  onOpenFeatureRequest,
}: FloatingDockProps) {
  const mouseX = useMotionValue(Infinity);
  const [moreOpen, setMoreOpen] = useState(false);
  const timerText = formatTimerSeconds(pomoSecondsLeft);

  const itemMap = new Map(items.map((i) => [i.id, i]));
  const mobilePrimaryItems = MOBILE_PRIMARY_ORDER.map((id) => itemMap.get(id)).filter(
    Boolean
  ) as DockItemConfig[];
  const mobileMoreItems = items.filter((i) => !MOBILE_PRIMARY_ORDER.includes(i.id));
  const isMoreActive = mobileMoreItems.some((i) => i.id === activeTab);
  const moreBadge = (openAdminReqCount > 0 ? 1 : 0);

  return (
    <>
      {/* Desktop / Tablet: macOS-style Magnifying Floating Glass Dock */}
      <div className="pointer-events-none hidden sm:flex fixed bottom-5 inset-x-0 z-40 justify-center px-3">
        <motion.nav
          aria-label="Primary navigation dock"
          onMouseMove={(e) => mouseX.set(e.pageX)}
          onMouseLeave={() => mouseX.set(Infinity)}
          initial={{ y: 36, opacity: 0, scale: 0.94 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28, delay: 0.12 }}
          className="pointer-events-auto glass-dock rounded-[26px] px-3.5 pt-2.5 pb-1.5 flex items-end gap-2 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9)]"
        >
          {items.map((item) => {
            const badge =
              item.id === 'announcements'
                ? unreadAnnCount
                : item.id === 'settings'
                ? openAdminReqCount
                : 0;
            return (
              <DockIconButton
                key={item.id}
                item={item}
                mouseX={mouseX}
                active={activeTab === item.id}
                badge={badge}
                isFocusRunning={item.id === 'study' && pomoRunning}
                timerText={timerText}
                onSelect={() => onSelect(item.id)}
              />
            );
          })}
        </motion.nav>
      </div>

      {/* Mobile: Clean Thumb-Friendly Bottom Tab Bar with Labels (Attendance & Feed first) */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B0D16]/90 backdrop-blur-2xl border-t border-white/[0.1] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1">
          {mobilePrimaryItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = item.id === 'announcements' ? unreadAnnCount : 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                  setMoreOpen(false);
                  onSelect(item.id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl transition-colors cursor-pointer ${
                  active ? 'text-[#F2A65A] bg-[#F2A65A]/12' : 'text-[#9398AC]'
                }`}
              >
                <span className="relative">
                  <Icon className="w-[19px] h-[19px]" aria-hidden="true" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-[#4CC9B8] text-[#071312] text-[9px] font-mono font-bold flex items-center justify-center">
                      {badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-tight">
                  {MOBILE_SHORT_LABELS[item.id] ?? item.label}
                </span>
              </motion.button>
            );
          })}

          {/* More Menu (Focus mini, Planner, Timetable, Settings, Cancel Class, Vibes) */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-label="More options"
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl transition-colors cursor-pointer ${
              moreOpen || isMoreActive ? 'text-[#F2A65A] bg-[#F2A65A]/12' : 'text-[#9398AC]'
            }`}
          >
            <span className="relative">
              <MoreHorizontal className="w-[19px] h-[19px]" aria-hidden="true" />
              {pomoRunning ? (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#F2A65A] animate-pulse" />
              ) : moreBadge > 0 ? (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#F2A65A]" />
              ) : null}
            </span>
            <span className="text-[10px] font-medium leading-tight">More</span>
          </motion.button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet for secondary tools (Focus, Planner, Timetable, Settings, Vibes) */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            key="mobile-more-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="sm:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end"
            onClick={() => setMoreOpen(false)}
          >
            <motion.div
              key="mobile-more-sheet"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="w-full glass-panel-strong rounded-t-3xl p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 border-b-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#F7F4EF]">More Spaces</h2>
                  <p className="text-xs text-[#9398AC]">Quick access to tools &amp; vibes</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more menu"
                  className="p-2 rounded-xl bg-white/[0.06] text-[#CFD2DF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {mobileMoreItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const showTimer = item.id === 'study' && pomoRunning;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setMoreOpen(false);
                      }}
                      className={`p-3.5 rounded-2xl border flex items-center gap-3 text-left transition-colors ${
                        active
                          ? 'bg-[#F2A65A]/16 border-[#F2A65A]/45 text-[#F2A65A]'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#F7F4EF]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0 text-[#F2A65A]" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {MOBILE_SHORT_LABELS[item.id] ?? item.label}
                        </p>
                        {showTimer && (
                          <p className="text-[10px] font-mono text-[#F2A65A]">{timerText}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {canManageClassWide && onOpenMassBunk && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenMassBunk();
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-[#4CC9B8] text-[#071312] text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Ban className="w-4 h-4" />
                  Log Cancelled Class / Mass Bunk
                </button>
              )}

              {onOpenFeatureRequest && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenFeatureRequest();
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-[#F2A65A]/15 hover:bg-[#F2A65A]/22 border border-[#F2A65A]/35 text-[#F2A65A] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lightbulb className="w-4 h-4" />
                  Request a Feature
                </button>
              )}

              {onChangeScene && (
                <div className="pt-2 border-t border-white/[0.08]">
                  <p className="text-[11px] font-medium text-[#9398AC] mb-2 inline-flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-[#F2A65A]" />
                    Theme Vibe
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STUDY_SCENES.map((scene) => {
                      const selected = scene.id === sceneId;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => onChangeScene(scene.id)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                            selected
                              ? 'bg-[#F2A65A]/20 border-[#F2A65A]/55 text-[#F2A65A]'
                              : 'bg-white/[0.04] border-white/[0.1] text-[#CFD2DF]'
                          }`}
                        >
                          {scene.label.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
