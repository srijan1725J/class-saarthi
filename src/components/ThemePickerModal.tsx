import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import {
  FOCUS_THEMES,
  type FocusThemeId,
} from '../utils/focusTheme';
import { SunriseCanvas } from './SunriseCanvas';

interface ThemePickerModalProps {
  open: boolean;
  activeThemeId: FocusThemeId;
  onSelect: (id: FocusThemeId, origin: { clientX: number; clientY: number }) => void;
  onClose: () => void;
}

export function ThemePickerModal({
  open,
  activeThemeId,
  onSelect,
  onClose,
}: ThemePickerModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Themes"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] max-h-[88vh] overflow-y-auto rounded-[26px] p-5 space-y-4"
            style={{
              background: 'var(--card)',
              color: 'var(--ink)',
              border: '1px solid var(--line)',
            }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3
                  className="text-[28px] font-bold leading-none"
                  style={{ fontFamily: 'var(--num)' }}
                >
                  Themes
                </h3>
                <p className="text-sm mt-1" style={{ color: 'var(--mute)' }}>
                  Every sunrise repaints the whole app.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close themes"
                className="f-ic"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {FOCUS_THEMES.map((theme, idx) => {
                const selected = theme.id === activeThemeId;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={(e) => {
                      onSelect(theme.id, { clientX: e.clientX, clientY: e.clientY });
                    }}
                    className={`group rounded-[18px] overflow-hidden text-left transition-transform active:scale-[0.97] cursor-pointer ${
                      idx === 0 ? 'col-span-2 sm:col-span-3' : ''
                    }`}
                    style={{
                      background: 'var(--well)',
                      outline: selected ? '3px solid var(--sun)' : '1px solid var(--line)',
                      outlineOffset: selected ? '0px' : '-1px',
                    }}
                  >
                    <SunriseCanvas
                      themeId={theme.id}
                      live={false}
                      progress={0.62}
                      mood={4}
                      water={0.55}
                      seed={11 + idx * 3}
                      className={`w-full block ${idx === 0 ? 'h-[118px]' : 'h-[86px]'}`}
                    />
                    <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <span
                        className="text-[15px] font-semibold truncate"
                        style={{ color: 'var(--ink)' }}
                      >
                        {theme.name}
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <i
                          className="w-3 h-3 rounded-full"
                          style={{ background: theme.v.hot }}
                        />
                        {theme.light && (
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: 'var(--mute)' }}
                          >
                            Light
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
