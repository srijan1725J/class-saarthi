import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  Lightbulb,
  Palette,
  Pause,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/domain';
import { STUDY_SCENES, type StudySceneId } from './AmbientBackdrop';
import type { DockItemConfig } from './FloatingDock';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: DockItemConfig[];
  onNavigate: (tab: NavTab) => void;
  sceneId: StudySceneId;
  onChangeScene: (sceneId: StudySceneId) => void;
  pomoRunning: boolean;
  onTogglePomoRun: () => void;
  canManageClassWide: boolean;
  onOpenMassBunk: () => void;
  onOpenFeatureRequest?: () => void;
}

interface PaletteAction {
  id: string;
  group: 'Spaces' | 'Vibes' | 'Quick Actions';
  label: string;
  hint: string;
  icon: typeof Search;
  active?: boolean;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  navItems,
  onNavigate,
  sceneId,
  onChangeScene,
  pomoRunning,
  onTogglePomoRun,
  canManageClassWide,
  onOpenMassBunk,
  onOpenFeatureRequest,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      {
        id: 'act-timer',
        group: 'Quick Actions',
        label: pomoRunning ? 'Pause Focus Timer' : 'Start Focus Timer',
        hint: pomoRunning ? 'Timer is ticking' : 'Jump into a calm block',
        icon: pomoRunning ? Pause : Play,
        run: () => {
          onTogglePomoRun();
          onClose();
        },
      },
      ...(canManageClassWide
        ? [
            {
              id: 'act-cancel',
              group: 'Quick Actions' as const,
              label: 'Log Cancelled Class / Mass Bunk',
              hint: 'Excludes from total count',
              icon: Ban,
              run: () => {
                onClose();
                onOpenMassBunk();
              },
            },
          ]
        : []),
      ...(onOpenFeatureRequest
        ? [
            {
              id: 'act-feature-request',
              group: 'Quick Actions' as const,
              label: 'Request a Feature',
              hint: 'Tell the admin what you need next',
              icon: Lightbulb,
              run: () => {
                onClose();
                onOpenFeatureRequest();
              },
            },
          ]
        : []),
      ...navItems.map((item) => ({
        id: `nav-${item.id}`,
        group: 'Spaces' as const,
        label: item.label,
        hint: `Open ${item.label}`,
        icon: item.icon,
        run: () => {
          onNavigate(item.id);
          onClose();
        },
      })),
      ...STUDY_SCENES.map((scene) => ({
        id: `scene-${scene.id}`,
        group: 'Vibes' as const,
        label: scene.label,
        hint: scene.mood,
        icon: Palette,
        active: scene.id === sceneId,
        run: () => {
          onChangeScene(scene.id);
          onClose();
        },
      })),
    ];
    return list;
  }, [
    navItems,
    pomoRunning,
    canManageClassWide,
    sceneId,
    onClose,
    onNavigate,
    onChangeScene,
    onTogglePomoRun,
    onOpenMassBunk,
    onOpenFeatureRequest,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
    );
  }, [actions, query]);

  const groups = ['Quick Actions', 'Spaces', 'Vibes'] as const;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-start justify-center pt-[12vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick jump palette"
          onClick={onClose}
        >
          <motion.div
            key="cmd-panel"
            initial={{ opacity: 0, y: -16, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, scale: 0.97, filter: 'blur(4px)' }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="w-full max-w-lg glass-panel-strong rounded-3xl overflow-hidden shadow-[0_32px_90px_-16px_rgba(0,0,0,0.92)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center gap-3">
              <Search className="w-4 h-4 text-[#F2A65A] shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filtered[0]) {
                    filtered[0].run();
                  }
                }}
                placeholder="Jump to a space, switch vibe, or start timer..."
                className="flex-1 bg-transparent text-sm text-[#F7F4EF] placeholder:text-[#9398AC] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick jump"
                className="p-1.5 rounded-xl text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[52vh] overflow-y-auto p-2.5 space-y-3">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#9398AC]">
                  Nothing matches &ldquo;{query}&rdquo;.
                </p>
              ) : (
                groups.map((group) => {
                  const groupItems = filtered.filter((a) => a.group === group);
                  if (groupItems.length === 0) return null;
                  return (
                    <div key={group}>
                      <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9398AC]">
                        {group}
                      </p>
                      <div className="space-y-0.5">
                        {groupItems.map((action) => {
                          const Icon = action.icon;
                          return (
                            <motion.button
                              key={action.id}
                              type="button"
                              whileHover={{ x: 3 }}
                              whileTap={{ scale: 0.985 }}
                              onClick={action.run}
                              className="w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left hover:bg-white/[0.08] transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${
                                    action.active
                                      ? 'bg-[#F2A65A]/20 border-[#F2A65A]/40 text-[#F2A65A]'
                                      : 'bg-white/[0.05] border-white/[0.08] text-[#CFD2DF]'
                                  }`}
                                >
                                  <Icon className="w-4 h-4" aria-hidden="true" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-[#F7F4EF] truncate">
                                    {action.label}
                                  </span>
                                  <span className="block text-[11px] text-[#9398AC] truncate">
                                    {action.hint}
                                  </span>
                                </span>
                              </span>
                              {action.active && (
                                <Sparkles className="w-3.5 h-3.5 text-[#F2A65A] shrink-0" />
                              )}
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
