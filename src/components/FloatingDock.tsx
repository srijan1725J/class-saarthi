import { useRef, useState, type ReactNode } from 'react';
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
  Bell,
  LogOut,
  MoreHorizontal,
  Palette,
  Search,
  Sparkles,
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
  sceneId?: StudySceneId;
  onChangeScene?: (sceneId: StudySceneId) => void;
  canManageClassWide?: boolean;
  onOpenMassBunk?: () => void;
  onOpenSearch?: () => void;
  onOpenAssistant?: () => void;
  bellCount?: number;
  notifOpen?: boolean;
  onToggleNotif?: () => void;
  notifPanel?: ReactNode;
  userName?: string;
  userSubtitle?: string;
  userPhotoUrl?: string | null;
  onSignOut?: () => void;
}

interface DockIconButtonProps {
  item: DockItemConfig;
  mouseY: MotionValue<number>;
  active: boolean;
  badge: number;
  isFocusRunning: boolean;
  timerText: string;
  onSelect: () => void;
}

function DockIconButton({
  item,
  mouseY,
  active,
  badge,
  isFocusRunning,
  timerText,
  onSelect,
}: DockIconButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseY, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { top: 0, height: 0 };
    return val - bounds.top - bounds.height / 2;
  });

  // Gentle macOS-style spring magnification on pointer proximity (desktop vertical rail)
  const sizeSync = useTransform(distance, [-110, 0, 110], [38, 48, 38]);
  const nudgeSync = useTransform(distance, [-110, 0, 110], [0, 5, 0]);
  const size = useSpring(sizeSync, { mass: 0.14, stiffness: 260, damping: 18 });
  const x = useSpring(nudgeSync, { mass: 0.14, stiffness: 260, damping: 18 });

  const Icon = item.icon;

  return (
    <div className="relative flex items-center justify-center shrink-0">
      {active && (
        <motion.span
          layoutId="dock-active-dot"
          transition={{ type: 'spring', stiffness: 460, damping: 32 }}
          className="absolute -left-2 w-1 h-4 rounded-full bg-[#F2A65A] shadow-[0_0_10px_rgba(242,166,90,0.9)] pointer-events-none"
        />
      )}

      <AnimatePresence>
        {hovered && (
          <motion.span
            initial={{ opacity: 0, x: -6, scale: 0.92 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -4, scale: 0.94 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none inline-flex items-center gap-1.5 absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-xl text-[11px] font-medium whitespace-nowrap shadow-xl z-50"
            style={{
              background: 'var(--card)',
              border: '1px solid var(--line)',
              color: 'var(--ink)',
            }}
          >
            {item.label}
            {isFocusRunning && (
              <span className="font-mono tabular-nums" style={{ color: 'var(--sun)' }}>
                {timerText}
              </span>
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
        style={{
          width: size,
          height: size,
          x,
          background: active ? 'var(--grad)' : 'var(--well)',
          color: active ? 'var(--on)' : 'var(--ink)',
          borderColor: active ? 'transparent' : 'var(--line)',
        }}
        whileTap={{ scale: 0.88 }}
        className="relative flex items-center justify-center rounded-2xl border transition-colors cursor-pointer"
      >
        {isFocusRunning && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl ring-2 ring-[#F2A65A]/45 animate-pulse pointer-events-none"
          />
        )}

        {item.id === 'overview' ? (
          <img
            src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
            alt=""
            className="w-[82%] h-[82%] object-contain"
          />
        ) : (
          <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
        )}

        {badge > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center tabular-nums shadow-md"
            style={{
              background: item.id === 'settings' || item.id === 'admin' ? 'var(--sun)' : 'var(--accent-teal)',
              color: 'var(--on)',
            }}
          >
            {badge}
          </span>
        )}
      </motion.button>
    </div>
  );
}

// Primary mobile tabs prioritize updates & attendance first
const MOBILE_PRIMARY_ORDER: NavTab[] = ['overview', 'attendance', 'announcements', 'documents'];
const MOBILE_SHORT_LABELS: Partial<Record<NavTab, string>> = {
  overview: 'Home',
  attendance: 'Attend',
  announcements: 'Chat',
  documents: 'Notes',
  calendar: 'Planner',
  schedule: 'Schedule',
  settings: 'Profile',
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
  onOpenSearch,
  onOpenAssistant,
  bellCount = 0,
  notifOpen = false,
  onToggleNotif,
  notifPanel,
  userName,
  userSubtitle,
  userPhotoUrl,
  onSignOut,
}: FloatingDockProps) {
  const mouseY = useMotionValue(Infinity);
  const [moreOpen, setMoreOpen] = useState(false);
  const timerText = formatTimerSeconds(pomoSecondsLeft);
  const userInitial = (userName?.trim()?.[0] || 'U').toUpperCase();

  const itemMap = new Map(items.map((i) => [i.id, i]));
  const mobilePrimaryItems = MOBILE_PRIMARY_ORDER.map((id) => itemMap.get(id)).filter(
    Boolean
  ) as DockItemConfig[];
  const mobileMoreItems = items.filter((i) => !MOBILE_PRIMARY_ORDER.includes(i.id));
  const isMoreActive = mobileMoreItems.some((i) => i.id === activeTab);
  const moreBadge = openAdminReqCount > 0 || bellCount > 0 ? 1 : 0;

  return (
    <>
      {/* Click-outside backdrop when alerts popover is open */}
      <AnimatePresence>
        {notifOpen && onToggleNotif && (
          <motion.div
            key="notif-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onToggleNotif}
            className="fixed inset-0 z-30 bg-black/20 sm:bg-transparent"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Mobile upward alerts panel */}
      <AnimatePresence>
        {notifOpen && notifPanel && (
          <div className="sm:hidden fixed bottom-20 inset-x-3 z-40 flex justify-center">
            {notifPanel}
          </div>
        )}
      </AnimatePresence>

      {/* Desktop / Tablet: Vertical Left Magnifying Floating Glass Rail */}
      <div className="pointer-events-none hidden sm:flex fixed left-3 inset-y-0 z-40 items-center">
        <motion.nav
          aria-label="Primary navigation dock"
          onMouseMove={(e) => mouseY.set(e.clientY)}
          onMouseLeave={() => mouseY.set(Infinity)}
          initial={{ x: -32, opacity: 0, scale: 0.94 }}
          animate={{ x: 0, opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28, delay: 0.12 }}
          className="pointer-events-auto glass-dock rounded-[22px] px-2 py-2.5 flex flex-col items-center gap-1 max-h-[calc(100vh-16px)] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9)]"
        >
          {items.map((item) => {
            const badge =
              item.id === 'announcements'
                ? unreadAnnCount
                : item.id === 'admin'
                ? openAdminReqCount
                : 0;
            return (
              <DockIconButton
                key={item.id}
                item={item}
                mouseY={mouseY}
                active={activeTab === item.id}
                badge={badge}
                isFocusRunning={item.id === 'overview' && pomoRunning}
                timerText={timerText}
                onSelect={() => onSelect(item.id)}
              />
            );
          })}

          {(onOpenAssistant || onOpenSearch || onToggleNotif || (canManageClassWide && onOpenMassBunk)) && (
            <>
              <div
                className="h-px w-6 bg-white/[0.12] my-1 shrink-0"
                aria-hidden="true"
              />
              <div className="flex flex-col items-center gap-1 shrink-0">
                {onOpenAssistant && (
                  <button
                    type="button"
                    onClick={onOpenAssistant}
                    title="Sarthi Assistant (Chat & Voice)"
                    aria-label="Open Sarthi Assistant"
                    className="w-[34px] h-[34px] rounded-xl flex items-center justify-center bg-[#F2A65A]/15 hover:bg-[#F2A65A]/26 border border-[#F2A65A]/40 text-[#FFD09B] transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}

                {onOpenSearch && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    title="Quick jump (⌘K)"
                    aria-label="Open quick jump palette"
                    className="f-rail-util"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}

                {onToggleNotif && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={onToggleNotif}
                      title="Alerts & notices"
                      aria-label={`Notifications (${bellCount})`}
                      className="f-rail-util"
                      style={
                        notifOpen ? { background: 'var(--grad)', color: 'var(--on)' } : undefined
                      }
                    >
                      <Bell className="w-4 h-4" aria-hidden="true" />
                      {bellCount > 0 && (
                        <span
                          className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 text-[9px] font-mono font-bold rounded-full flex items-center justify-center tabular-nums shadow-md"
                          style={{ background: 'var(--sun)', color: 'var(--on)' }}
                        >
                          {bellCount}
                        </span>
                      )}
                    </button>

                    <AnimatePresence>
                      {notifOpen && notifPanel && (
                        <div className="hidden sm:block absolute left-full bottom-0 ml-3 z-50">
                          {notifPanel}
                        </div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {canManageClassWide && onOpenMassBunk && (
                  <button
                    type="button"
                    onClick={onOpenMassBunk}
                    title="Log mass bunk / cancel class (CR & Admin)"
                    aria-label="Log mass bunk or cancel class (CR and Admin)"
                    className="f-rail-util"
                    style={{ background: 'var(--grad)', color: 'var(--on)' }}
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </>
          )}
        </motion.nav>
      </div>

      {/* Mobile: Clean Thumb-Friendly Bottom Tab Bar with Labels (Attendance & Feed first) */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        style={{ background: 'var(--card)', borderTop: '1px solid var(--line)' }}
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
                className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl transition-colors cursor-pointer"
                style={{
                  background: active ? 'var(--well)' : 'transparent',
                  color: active ? 'var(--sun)' : 'var(--mute)',
                }}
              >
                <span className="relative flex items-center justify-center">
                  {item.id === 'overview' ? (
                    <img
                      src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
                      alt=""
                      className={`w-[22px] h-[22px] object-contain ${
                        active ? 'opacity-100' : 'opacity-90'
                      }`}
                    />
                  ) : (
                    <Icon className="w-[19px] h-[19px]" aria-hidden="true" />
                  )}
                  {badge > 0 && (
                    <span
                      className="absolute -top-1.5 -right-2 min-w-[14px] h-3.5 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center"
                      style={{ background: 'var(--sun)', color: 'var(--on)' }}
                    >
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

          {/* More Menu (Focus mini, Planner, Timetable, Settings, Alerts, Search, Cancel Class, Vibes) */}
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
              className="w-full rounded-t-3xl p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4"
              style={{
                background: 'var(--card)',
                borderTop: '1px solid var(--line)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
                    More Spaces
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--mute)' }}>
                    Quick access to tools &amp; vibes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more menu"
                  className="f-ic !w-9 !h-9"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {mobileMoreItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const showTimer = item.id === 'overview' && pomoRunning;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setMoreOpen(false);
                      }}
                      className="p-3.5 rounded-2xl flex items-center gap-3 text-left transition-colors"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--ink)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      <Icon
                        className="w-4 h-4 shrink-0"
                        style={{ color: active ? 'var(--on)' : 'var(--sun)' }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {MOBILE_SHORT_LABELS[item.id] ?? item.label}
                        </p>
                        {showTimer && (
                          <p
                            className="text-[10px] font-mono"
                            style={{ color: active ? 'var(--on)' : 'var(--sun)' }}
                          >
                            {timerText}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {onOpenAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenAssistant();
                  }}
                  className="f-btn w-full text-xs"
                  style={{ border: '1px solid var(--line)' }}
                >
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--sun)' }} />
                  Sarthi Assistant (Chat &amp; Voice)
                </button>
              )}

              {(onOpenSearch || onToggleNotif) && (
                <div className="grid grid-cols-2 gap-2.5">
                  {onOpenSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onOpenSearch();
                      }}
                      className="f-btn text-xs"
                      style={{ border: '1px solid var(--line)' }}
                    >
                      <Search className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} />
                      Quick Jump
                    </button>
                  )}
                  {onToggleNotif && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onToggleNotif();
                      }}
                      className="f-btn text-xs"
                      style={{ border: '1px solid var(--line)' }}
                    >
                      <Bell className="w-3.5 h-3.5" style={{ color: 'var(--accent-teal)' }} />
                      Alerts{bellCount > 0 ? ` (${bellCount})` : ''}
                    </button>
                  )}
                </div>
              )}

              {canManageClassWide && onOpenMassBunk && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenMassBunk();
                  }}
                  className="f-btn f-btn-hot w-full text-xs"
                >
                  <Ban className="w-4 h-4" />
                  Log Mass Bunk / Cancel Class (CR &amp; Admin)
                </button>
              )}

              {onChangeScene && (
                <div className="pt-2" style={{ borderTop: '1px solid var(--line)' }}>
                  <p
                    className="text-[11px] font-medium mb-2 inline-flex items-center gap-1.5"
                    style={{ color: 'var(--mute)' }}
                  >
                    <Palette className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} />
                    Theme Vibe
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {STUDY_SCENES.map((scene) => {
                      const selected = scene.id === sceneId;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => onChangeScene(scene.id)}
                          className="px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors"
                          style={{
                            background: selected ? 'var(--grad)' : 'var(--well)',
                            color: selected ? 'var(--on)' : 'var(--mute)',
                            border: selected ? '1px solid transparent' : '1px solid var(--line)',
                          }}
                        >
                          {scene.label.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {userName && onSignOut && (
                <div
                  className="pt-3 flex items-center justify-between gap-3"
                  style={{ borderTop: '1px solid var(--line)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-full overflow-hidden text-xs font-semibold flex items-center justify-center shrink-0"
                      style={{
                        background: 'var(--well)',
                        border: '1px solid var(--line)',
                        color: 'var(--sun)',
                      }}
                    >
                      {userPhotoUrl ? (
                        <img
                          src={userPhotoUrl}
                          alt={userName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        userInitial
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate" style={{ color: 'var(--ink)' }}>
                        {userName}
                      </p>
                      {userSubtitle && (
                        <p className="text-[11px] truncate" style={{ color: 'var(--mute)' }}>
                          {userSubtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onSignOut();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#F28298]/12 border border-[#F28298]/30 text-[#F28298] text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
