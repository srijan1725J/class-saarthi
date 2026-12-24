import { useRef, useState, type ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

interface SpotlightCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: ReactNode;
  glowColor?: string;
  className?: string;
}

export function SpotlightCard({
  children,
  glowColor = 'rgba(242, 166, 90, 0.14)',
  className = '',
  onMouseMove,
  onMouseLeave,
  ...rest
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0, active: false });

  return (
    <motion.div
      ref={ref}
      onMouseMove={(e) => {
        const rect = ref.current?.getBoundingClientRect();
        if (rect) {
          setPos({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            active: true,
          });
        }
        onMouseMove?.(e);
      }}
      onMouseLeave={(e) => {
        setPos((p) => ({ ...p, active: false }));
        onMouseLeave?.(e);
      }}
      className={`relative overflow-hidden glass-panel glass-panel-hover ${className}`}
      {...rest}
    >
      {/* Subtle cursor-tracking warm spotlight glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(340px circle at ${pos.x}px ${pos.y}px, ${glowColor}, transparent 68%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
