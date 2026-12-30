import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  Bell,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/domain';
import type { DockItemConfig } from './FloatingDock';
import { formatTimerSeconds } from '../utils/studentTools';
import { spawnTapRing } from '../utils/focusFeedback';

interface FocusHeaderProps {
  items: DockItemConfig[];
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  subtitle?: string;
  pomoRunning: boolean;
  pomoSecondsLeft: number;
  unreadAnnCount: number;
  openAdminReqCount: number;
  bellCount: number;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenThemes: () => void;
  onOpenSearch: () => void;
  notifOpen: boolean;
  onToggleNotif: () => void;
  notifPanel?: ReactNode;
  canManageClassWide: boolean;
  onOpenMassBunk: () => void;
}

const SHORT_LABELS: Partial<Record<NavTab, string>> = {
  overview: 'Home',
  attendance: 'Attend',
  schedule: 'Schedule',
  calendar: 'Planner',
  documents: 'Notes',
  announcements: 'Chat',
  settings: 'Profile',
  admin: 'Admin',
};

const RAIL_STORAGE_KEY = 'class-sarthi-rail-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function FocusHeader({
  items,
  activeTab,
  onSelect,
  subtitle,
  pomoRunning,
  pomoSecondsLeft,
  unreadAnnCount,
  openAdminReqCount,
  bellCount,
  soundOn,
  onToggleSound,
  onOpenThemes,
  onOpenSearch,
  notifOpen,
  onToggleNotif,
  notifPanel,
  canManageClassWide,
  onOpenMassBunk,
}: FocusHeaderProps) {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const handleNavClick = (tab: NavTab, e: MouseEvent<HTMLButtonElement>) => {
    if (e.clientX || e.clientY) spawnTapRing(e.clientX, e.clientY);
    onSelect(tab);
    setMobileOpen(false);
  };

  const renderNavItems = (isCollapsed: boolean, layoutPrefix: string) =>
    items.map((item) => {
      const Icon = item.icon;
      const active = activeTab === item.id;
      const badge =
        item.id === 'announcements'
          ? unreadAnnCount
          : item.id === 'admin' && item.label === 'Admin'
          ? openAdminReqCount
          : 0;
      const label =
        item.id === 'admin'
          ? item.label === 'Admin'
            ? 'Admin'
            : 'CR Console'
          : SHORT_LABELS[item.id] ?? item.label;
      const showTimer = item.id === 'overview' && pomoRunning;

      return (
        <button
          key={item.id}
          type="button"
          aria-current={active ? 'page' : undefined}
          title={isCollapsed ? label : undefined}
          onClick={(e) => handleNavClick(item.id, e)}
          className="f-rail-item"
        >
          {active && (
            <motion.span
              layoutId={`${layoutPrefix}-active`}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              className="f-rail-active-bg"
              aria-hidden="true"
            />
          )}
          <Icon className="w-[18px] h-[18px] shrink-0 relative z-10" aria-hidden="true" />
          {!isCollapsed && (
            <span className="relative z-10 flex-1 text-left truncate">{label}</span>
          )}
          {!isCollapsed && showTimer && (
            <span className="relative z-10 text-[11px] font-mono tabular-nums opacity-90">
              {formatTimerSeconds(pomoSecondsLeft)}
            </span>
          )}
          {badge > 0 && !active && (
            <span
              className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                isCollapsed ? 'absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] text-[9px]' : ''
              }`}
              style={{ background: 'var(--hot)', color: 'var(--on)' }}
            >
              {badge}
            </span>
          )}
        </button>
      );
    });

  return (
    <>
      <AnimatePresence>
        {notifOpen && (
          <div
            onClick={onToggleNotif}
            className="fixed inset-0 z-30"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Desktop Left Sidebar Rail (no top bar, no top tabs!) */}
      <aside
        aria-label="Primary navigation"
        className={`hidden md:flex f-rail ${collapsed ? 'is-collapsed' : ''}`}
      >
        {/* Compact Brand + Collapse Toggle */}
        <div
          className={`flex items-center gap-2 pb-3 mb-2 ${
            collapsed ? 'flex-col' : 'justify-between px-1'
          }`}
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          <button
            type="button"
            onClick={(e) => handleNavClick('overview', e)}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
            title="Class Sarthi"
          >
            <img
              src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
              alt=""
              aria-hidden="true"
              className="w-7 h-7 rounded-lg object-contain shrink-0 transition-transform duration-200 group-active:scale-90"
            />
            {!collapsed && (
              <div className="min-w-0">
                <h1
                  className="text-[22px] font-bold leading-none tracking-[-0.01em] truncate"
                  style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                >
                  Class Sarthi
                </h1>
                {subtitle && (
                  <p
                    className="text-[11px] truncate mt-0.5 leading-tight"
                    style={{ color: 'var(--mute)' }}
                  >
                    {subtitle}
                  </p>
                )}
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="f-rail-util f-rail-toggle shrink-0"
            style={{ width: 32, height: 32 }}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Vertical Nav Tabs with Spring Shared-Element Indicator */}
        <nav className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
          {renderNavItems(collapsed, 'f-rail')}
        </nav>

        {/* Bottom Compact Utility Cluster */}
        <div
          className={`pt-2.5 mt-2 flex gap-1 ${
            collapsed ? 'flex-col items-center' : 'flex-nowrap items-center justify-between'
          }`}
          style={{ borderTop: '1px solid var(--line)' }}
        >
          {canManageClassWide && (
            <button
              type="button"
              onClick={(e) => {
                spawnTapRing(e.clientX, e.clientY);
                onOpenMassBunk();
              }}
              title="Cancel class or log mass bunk"
              aria-label="Cancel class or log mass bunk"
              className="f-rail-util"
              style={{ background: 'var(--grad)', color: 'var(--on)' }}
            >
              <Ban className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              spawnTapRing(e.clientX, e.clientY);
              onOpenSearch();
            }}
            title="Quick jump (⌘K)"
            aria-label="Quick jump"
            className="f-rail-util"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                spawnTapRing(e.clientX, e.clientY);
                onToggleNotif();
              }}
              title="Alerts"
              aria-label={`Alerts (${bellCount})`}
              className="f-rail-util"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {bellCount > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9.5px] font-bold flex items-center justify-center tabular-nums"
                  style={{ background: 'var(--hot)', color: 'var(--on)' }}
                >
                  {bellCount}
                </span>
              )}
            </button>
            <AnimatePresence>
              {notifOpen && notifPanel && (
                <div className="absolute left-full bottom-0 ml-3 z-50">
                  {notifPanel}
                </div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={(e) => {
              spawnTapRing(e.clientX, e.clientY);
              onOpenThemes();
            }}
            title="Themes"
            aria-label="Themes"
            className="f-rail-util"
          >
            <Palette className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              spawnTapRing(e.clientX, e.clientY);
              onToggleSound();
            }}
            aria-pressed={soundOn}
            title={soundOn ? 'Sound on' : 'Sound off'}
            aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
            className="f-rail-util"
          >
            {soundOn ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" style={{ color: 'var(--mute)' }} aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Slim Single-Row Bar (opens Left Slide-Out Drawer) */}
      <div className="md:hidden f-mobile-bar">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="f-rail-util shrink-0"
          style={{ width: 34, height: 34 }}
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={(e) => handleNavClick('overview', e)}
          className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
        >
          <span
            className="text-[20px] font-bold leading-none truncate"
            style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
          >
            {activeTab === 'admin'
              ? items.find((i) => i.id === 'admin')?.label ?? 'Class'
              : SHORT_LABELS[activeTab] ?? 'Class Sarthi'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Quick jump"
          className="f-rail-util shrink-0"
          style={{ width: 34, height: 34 }}
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={onToggleNotif}
            aria-label={`Alerts (${bellCount})`}
            className="f-rail-util shrink-0"
            style={{ width: 34, height: 34 }}
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {bellCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums"
                style={{ background: 'var(--hot)', color: 'var(--on)' }}
              >
                {bellCount}
              </span>
            )}
          </button>
          <AnimatePresence>
            {notifOpen && notifPanel && (
              <div className="absolute right-0 top-full mt-2 z-50">
                {notifPanel}
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mobile Left Slide-Out Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileOpen(false)}
              className="md:hidden fixed inset-0 z-50 bg-black/65"
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
              className="md:hidden fixed left-0 top-0 bottom-0 z-50 w-[240px] max-w-[82vw] flex flex-col p-3.5"
              style={{
                background: 'var(--card)',
                borderRight: '1px solid var(--line)',
              }}
            >
              <div
                className="flex items-center justify-between gap-2 pb-3 mb-2"
                style={{ borderBottom: '1px solid var(--line)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
                    alt=""
                    aria-hidden="true"
                    className="w-7 h-7 rounded-lg object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <p
                      className="text-[20px] font-bold leading-none truncate"
                      style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
                    >
                      Class Sarthi
                    </p>
                    {subtitle && (
                      <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--mute)' }}>
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="f-rail-util shrink-0"
                  style={{ width: 34, height: 34 }}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <nav className="flex-1 min-h-0 overflow-y-auto space-y-1">
                {renderNavItems(false, 'f-drawer')}
              </nav>

              <div
                className="pt-2.5 mt-2 flex items-center justify-between gap-2"
                style={{ borderTop: '1px solid var(--line)' }}
              >
                {canManageClassWide && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenMassBunk();
                    }}
                    className="f-rail-util"
                    style={{ background: 'var(--grad)', color: 'var(--on)' }}
                    aria-label="Cancel class or log mass bunk"
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenThemes();
                  }}
                  className="f-rail-util"
                  aria-label="Themes"
                >
                  <Palette className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onToggleSound}
                  className="f-rail-util"
                  aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
                >
                  {soundOn ? (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4" style={{ color: 'var(--mute)' }} aria-hidden="true" />
                  )}
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
